// signudoc-sign: public signer API (no CRM login). Authority comes from a 256-bit
// one-time token that was emailed to the signer; only its SHA-256 is stored.
// Actions: open, request_otp, verify_otp, submit, decline.
//
// Security notes
//  * Every failure for a bad/expired/revoked token returns the same generic message.
//  * The PDF is withheld until the signer verifies a one-time code sent to their email.
//  * Signing requires: valid token + verified OTP session + the signer's turn + open document.
//  * Service-role access happens only here; signers have no direct table access.

import {
  audit,
  BUCKET,
  creatorName,
  declinedEmail,
  finalizeDocument,
  handle,
  HttpError,
  json,
  loadDocument,
  loadFields,
  loadSigners,
  mailConfigured,
  notifyActiveSigners,
  otpEmail,
  sendMail,
  serviceClient,
  shareFinalCopy,
  type DocRow,
  type SignerRow,
} from '../_shared/signudoc-server.ts';
import {
  OTP_TTL_MS,
  canSignNow,
  checkOtp,
  clientIpFrom,
  generateOtp,
  isExpired,
  otpCooldownRemainingMs,
  otpSessionValid,
  parsePngDataUrl,
  sha256Hex,
  statusAfterSign,
  validateFieldValues,
  type FieldValues,
} from '../_shared/signudoc-core.ts';

const INVALID = 'This signing link is invalid, expired or no longer active.';

const resolve = async (sb: ReturnType<typeof serviceClient>, token: unknown): Promise<{ signer: SignerRow; doc: DocRow }> => {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new HttpError(404, INVALID);
  const hash = await sha256Hex(token);
  const { data, error } = await sb.from('signudoc_signers').select('*').eq('token_hash', hash).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, INVALID);
  const signer = data as SignerRow;
  if (signer.kind !== 'signer') throw new HttpError(404, INVALID);
  const doc = await loadDocument(sb, signer.document_id);
  if (['draft', 'cancelled'].includes(doc.status)) throw new HttpError(404, INVALID);
  return { signer, doc };
};

/** Lazily expires the document if its deadline passed. Returns the fresh status. */
const ensureNotExpired = async (sb: ReturnType<typeof serviceClient>, doc: DocRow): Promise<string> => {
  if (['sent', 'in_progress'].includes(doc.status) && isExpired(doc.expires_at)) {
    const { data } = await sb.from('signudoc_documents').update({ status: 'expired' }).eq('id', doc.id).in('status', ['sent', 'in_progress']).select('id');
    if (data?.length) await audit(sb, { documentId: doc.id, eventType: 'document_expired', actorType: 'system', actorLabel: 'SignuDoc' });
    return 'expired';
  }
  return doc.status;
};

const stateFor = (doc: DocRow, status: string, signer: SignerRow, signers: SignerRow[]): string => {
  if (status === 'expired') return 'expired';
  if (status === 'declined') return signer.status === 'declined' ? 'declined' : 'closed';
  if (status === 'completed') return 'completed';
  if (signer.status === 'signed') return 'signed';
  if (signer.status === 'declined') return 'declined';
  if (!canSignNow(doc.signing_mode, signers, signer.id)) return 'waiting';
  return otpSessionValid(signer.otp_verified_at) ? 'ready' : 'verify';
};

Deno.serve(
  handle(async (req) => {
    const sb = serviceClient();
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');
    const ip = clientIpFrom(req.headers);
    const ua = req.headers.get('user-agent') ?? '';
    const { signer, doc: loaded } = await resolve(sb, body.token);
    const status = await ensureNotExpired(sb, loaded);
    const doc = { ...loaded, status };
    const signers = await loadSigners(sb, doc.id);
    const me = signers.find((s) => s.id === signer.id)!;
    const state = stateFor(doc, status, me, signers);
    const actor = { documentId: doc.id, signerId: me.id, actorType: 'signer' as const, actorLabel: me.email, ip, userAgent: ua };

    switch (action) {
      case 'open': {
        if (!me.viewed_at && ['verify', 'ready'].includes(state)) {
          await sb.from('signudoc_signers').update({ viewed_at: new Date().toISOString(), status: me.status === 'notified' || me.status === 'pending' ? 'viewed' : me.status }).eq('id', me.id);
          await audit(sb, { ...actor, eventType: 'signer_viewed' });
        }
        const out: Record<string, unknown> = {
          state,
          document: { title: doc.title, docType: doc.doc_type, message: doc.message, expiresAt: doc.expires_at, verificationCode: doc.verification_code },
          signer: { name: me.name, email: me.email, roleLabel: me.role_label },
        };
        const sessionOk = otpSessionValid(me.otp_verified_at);
        if (state === 'ready') {
          const fields = (await loadFields(sb, doc.id)).filter((f) => f.signer_id === me.id);
          out.fields = fields.map((f) => ({ id: f.id, page: f.page, x: Number(f.x), y: Number(f.y), width: Number(f.width), height: Number(f.height), type: f.field_type, required: f.required, label: f.label }));
          const url = doc.original_path ? await sb.storage.from(BUCKET).createSignedUrl(doc.original_path, 900) : null;
          out.pdfUrl = url?.data?.signedUrl ?? null;
        } else if (state === 'completed' && sessionOk && doc.final_path) {
          const url = await sb.storage.from(BUCKET).createSignedUrl(doc.final_path, 900);
          out.pdfUrl = url.data?.signedUrl ?? null;
        }
        return json(out);
      }

      case 'request_otp': {
        if (!['verify', 'ready', 'completed'].includes(state)) throw new HttpError(409, 'A code is not needed for this document right now.');
        const wait = otpCooldownRemainingMs(me.otp_last_sent_at);
        if (wait > 0) return json({ error: `Please wait ${Math.ceil(wait / 1000)} seconds before requesting another code.`, retryAfterSeconds: Math.ceil(wait / 1000) }, 429);
        if (!mailConfigured()) throw new HttpError(503, 'Email is not configured on the server, so a verification code cannot be sent.');
        const code = generateOtp();
        const { error } = await sb.from('signudoc_signers').update({
          otp_hash: await sha256Hex(`${me.id}:${code}`),
          otp_expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
          otp_attempts: 0,
          otp_last_sent_at: new Date().toISOString(),
          otp_verified_at: null,
        }).eq('id', me.id);
        if (error) throw new HttpError(500, error.message);
        await sendMail(otpEmail(doc, me, code));
        await audit(sb, { ...actor, eventType: 'otp_sent' });
        return json({ ok: true, expiresInSeconds: OTP_TTL_MS / 1000 });
      }

      case 'verify_otp': {
        if (!['verify', 'ready', 'completed'].includes(state)) throw new HttpError(409, 'A code is not needed for this document right now.');
        const code = String(body.code ?? '').trim();
        if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code.');
        const result = checkOtp({ hash: me.otp_hash, expiresAt: me.otp_expires_at, attempts: me.otp_attempts }, await sha256Hex(`${me.id}:${code}`));
        if (!result.ok) {
          if (result.reason === 'mismatch') {
            await sb.from('signudoc_signers').update({ otp_attempts: me.otp_attempts + 1 }).eq('id', me.id);
            await audit(sb, { ...actor, eventType: 'otp_failed', details: { attemptsLeft: result.attemptsLeft } });
            throw new HttpError(401, `That code is not correct. ${result.attemptsLeft} attempt(s) left.`);
          }
          const msg = { no_code: 'Request a verification code first.', expired: 'That code has expired. Request a new one.', locked: 'Too many wrong attempts. Request a new code.' }[result.reason];
          throw new HttpError(401, msg);
        }
        await sb.from('signudoc_signers').update({ otp_verified_at: new Date().toISOString(), otp_hash: null, otp_expires_at: null, otp_attempts: 0 }).eq('id', me.id);
        await audit(sb, { ...actor, eventType: 'otp_verified' });
        return json({ ok: true });
      }

      case 'submit': {
        if (state !== 'ready') throw new HttpError(409, state === 'verify' ? 'Verify your email code before signing.' : state === 'waiting' ? 'It is not your turn to sign yet.' : 'This document can no longer be signed.');
        if (body.consent !== true) throw new HttpError(400, 'You must agree to sign electronically.');
        const type = String(body.signatureType ?? '');
        if (!['typed', 'drawn', 'uploaded'].includes(type)) throw new HttpError(400, 'Choose a signature type.');
        const png = parsePngDataUrl(String(body.signatureDataUrl ?? ''));
        if ('error' in png) throw new HttpError(400, png.error);
        const fields = (await loadFields(sb, doc.id)).filter((f) => f.signer_id === me.id);
        const values: FieldValues = typeof body.fieldValues === 'object' && body.fieldValues ? body.fieldValues as FieldValues : {};
        const check = validateFieldValues(fields, me.id, values);
        if (!check.ok) throw new HttpError(422, check.errors.join(' '));

        const sigHash = await sha256Hex(png.bytes);
        const sigPath = `signatures/${doc.id}/${me.id}.png`;
        const up = await sb.storage.from(BUCKET).upload(sigPath, png.bytes, { contentType: 'image/png', upsert: true });
        if (up.error) throw new HttpError(500, `Could not store the signature: ${up.error.message}`);

        const signedAt = new Date().toISOString();
        const { data: marked, error: markError } = await sb.from('signudoc_signers').update({
          status: 'signed', signed_at: signedAt, signature_type: type, signature_path: sigPath, signature_sha256: sigHash,
          signed_ip: ip, signed_user_agent: ua.slice(0, 300), otp_verified_at: me.otp_verified_at,
        }).eq('id', me.id).neq('status', 'signed').select('id');
        if (markError) throw new HttpError(500, markError.message);
        if (!marked?.length) throw new HttpError(409, 'You have already signed this document.');

        // Field values: dates are server-stamped so they cannot be back-dated by the client.
        for (const f of fields.filter((x) => x.field_type !== 'signature')) {
          const value = f.field_type === 'date' ? signedAt.slice(0, 10) : f.field_type === 'name' ? (String(values[f.id] ?? '').trim() || me.name) : String(values[f.id] ?? '').trim();
          await sb.from('signudoc_fields').update({ value, filled_at: signedAt }).eq('id', f.id);
        }
        await audit(sb, { ...actor, eventType: 'signer_signed', details: { signature_type: type, signature_sha256: sigHash, consent: 'electronic_signature', fields: fields.length } });

        const fresh = await loadSigners(sb, doc.id);
        const next = statusAfterSign(fresh);
        if (next === 'in_progress') {
          await sb.from('signudoc_documents').update({ status: 'in_progress' }).eq('id', doc.id).eq('status', 'sent');
          const owner = await creatorName(sb, doc.created_by);
          try {
            await notifyActiveSigners(sb, { ...doc, status: 'in_progress' }, fresh, owner.name, { label: 'SignuDoc' });
          } catch (err) {
            console.error('SignuDoc: could not notify next signer', err instanceof Error ? err.message : err);
            await audit(sb, { documentId: doc.id, eventType: 'next_signer_notification_failed', actorType: 'system', actorLabel: 'SignuDoc' });
          }
          return json({ ok: true, state: 'signed', completed: false });
        }

        // Everyone signed. Only one concurrent request wins the claim and finalises.
        const { data: claim } = await sb.from('signudoc_documents').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', doc.id).in('status', ['sent', 'in_progress']).select('*');
        if (!claim?.length) return json({ ok: true, state: 'signed', completed: true });
        await audit(sb, { documentId: doc.id, eventType: 'document_completed', actorType: 'system', actorLabel: 'SignuDoc' });
        const done = { ...doc, ...claim[0] } as DocRow;
        try {
          const fieldsAll = await loadFields(sb, doc.id);
          const final = await finalizeDocument(sb, done, fresh, fieldsAll);
          const delivered = await shareFinalCopy(sb, done, fresh, final);
          await audit(sb, { documentId: doc.id, eventType: 'final_copy_shared', actorType: 'system', actorLabel: 'SignuDoc', details: { recipients: delivered.length } });
        } catch (err) {
          // The signatures are safely recorded; staff can run "regenerate_final" from the CRM.
          console.error('SignuDoc: finalisation failed', err instanceof Error ? err.message : err);
          await audit(sb, { documentId: doc.id, eventType: 'finalization_failed', actorType: 'system', actorLabel: 'SignuDoc', details: { reason: err instanceof Error ? err.message.slice(0, 200) : 'unknown' } });
        }
        return json({ ok: true, state: 'signed', completed: true });
      }

      case 'decline': {
        if (!['verify', 'ready', 'waiting'].includes(state) || !otpSessionValid(me.otp_verified_at)) throw new HttpError(409, 'Verify your email code first, or this document can no longer be declined.');
        const reason = String(body.reason ?? '').trim().slice(0, 500);
        const { data: closed } = await sb.from('signudoc_documents').update({ status: 'declined' }).eq('id', doc.id).in('status', ['sent', 'in_progress']).select('id');
        if (!closed?.length) throw new HttpError(409, 'This document can no longer be declined.');
        await sb.from('signudoc_signers').update({ status: 'declined', decline_reason: reason, token_hash: null }).eq('id', me.id);
        // other signers' links stop working: the document is closed
        await sb.from('signudoc_signers').update({ token_hash: null }).eq('document_id', doc.id).neq('id', me.id);
        await audit(sb, { ...actor, eventType: 'signer_declined', details: { reason } });
        if (mailConfigured()) {
          const owner = await creatorName(sb, doc.created_by);
          if (owner.email) {
            const mail = declinedEmail(doc, me, reason);
            mail.to = owner.email;
            try { await sendMail(mail); } catch (err) { console.error('decline email failed', err instanceof Error ? err.message : err); }
          }
        }
        return json({ ok: true, state: 'declined' });
      }

      default:
        throw new HttpError(400, 'Unknown action.');
    }
  }),
);
