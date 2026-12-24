// signudoc-admin: authenticated CRM staff API for SignuDoc.
// Actions: send, resend, cancel, download, sweep, verify_chain, regenerate_final.
// The caller's JWT is validated here and document access is checked in the database
// (signudoc_can_access), so patients (who are also Supabase users) cannot use it.

import {
  audit,
  cancelledEmail,
  creatorName,
  finalizeDocument,
  handle,
  HttpError,
  invitationEmail,
  issueToken,
  json,
  loadDocument,
  loadFields,
  loadSigners,
  mailConfigured,
  notifyActiveSigners,
  sendMail,
  serviceClient,
  shareFinalCopy,
  siteUrl,
  sha256OfStorageObject,
  BUCKET,
} from '../_shared/signudoc-server.ts';
import { buildSigningLink, canSignNow, clientIpFrom, validateDraftForSend } from '../_shared/signudoc-core.ts';

interface Caller {
  id: string;
  email: string;
}

const authenticate = async (req: Request, sb: ReturnType<typeof serviceClient>): Promise<Caller> => {
  const header = req.headers.get('Authorization') ?? '';
  const jwt = header.replace(/^Bearer\s+/i, '');
  if (!jwt) throw new HttpError(401, 'Sign in to the CRM first.');
  const { data, error } = await sb.auth.getUser(jwt);
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Please sign in again.');
  return { id: data.user.id, email: data.user.email ?? '' };
};

const requireAccess = async (sb: ReturnType<typeof serviceClient>, documentId: string, caller: Caller): Promise<void> => {
  const { data, error } = await sb.rpc('signudoc_can_access', { _doc: documentId, _uid: caller.id });
  if (error) throw new HttpError(500, error.message);
  if (data !== true) throw new HttpError(403, 'You do not have access to this document.');
};

const requireWrite = async (sb: ReturnType<typeof serviceClient>, caller: Caller): Promise<void> => {
  const { data, error } = await sb.rpc('signudoc_has_permission', { _uid: caller.id, _perm: 'signudoc.write' });
  if (error) throw new HttpError(500, error.message);
  if (data !== true) throw new HttpError(403, 'Your CRM role cannot manage SignuDoc documents.');
};

Deno.serve(
  handle(async (req) => {
    const sb = serviceClient();
    const caller = await authenticate(req, sb);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');
    const ip = clientIpFrom(req.headers);
    const ua = req.headers.get('user-agent') ?? '';

    if (action === 'sweep') {
      await requireWrite(sb, caller);
      const { data, error } = await sb.rpc('signudoc_expire_due');
      if (error) throw new HttpError(500, error.message);
      return json({ expired: data ?? 0 });
    }

    const documentId = String(body.documentId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(documentId)) throw new HttpError(400, 'documentId is required.');
    await requireAccess(sb, documentId, caller);
    const doc = await loadDocument(sb, documentId);

    switch (action) {
      case 'send': {
        await requireWrite(sb, caller);
        if (!mailConfigured()) throw new HttpError(503, 'Email is not configured on the server (SMTP secrets are missing), so invitations cannot be sent.');
        if (doc.status !== 'draft') throw new HttpError(409, 'Only draft documents can be sent.');
        const signers = await loadSigners(sb, doc.id);
        const fields = await loadFields(sb, doc.id);
        const check = validateDraftForSend(doc, signers, fields);
        if (!check.ok) return json({ error: check.errors.join(' '), errors: check.errors }, 422);
        const originalSha = await sha256OfStorageObject(sb, doc.original_path!);
        const { data: claimed, error: claimError } = await sb
          .from('signudoc_documents')
          .update({ status: 'sent', sent_at: new Date().toISOString(), original_sha256: originalSha })
          .eq('id', doc.id)
          .eq('status', 'draft')
          .select('*');
        if (claimError) throw new HttpError(500, claimError.message);
        if (!claimed?.length) throw new HttpError(409, 'This document was already sent.');
        const sent = { ...doc, ...claimed[0] };
        const owner = await creatorName(sb, caller.id);
        await audit(sb, { documentId: doc.id, eventType: 'document_sent', actorType: 'user', actorLabel: caller.email, ip, userAgent: ua, details: { original_sha256: originalSha, signing_mode: doc.signing_mode, signers: signers.filter((s) => s.kind === 'signer').length } });
        try {
          const notified = await notifyActiveSigners(sb, sent, signers, owner.name, { label: caller.email, ip });
          // CC recipients only get the final copy; nothing is sent now.
          return json({ ok: true, notified });
        } catch (err) {
          // Roll back to draft so the sender can fix the mail setup and retry; the failed attempt stays in the audit trail.
          await sb.from('signudoc_documents').update({ status: 'draft', sent_at: null }).eq('id', doc.id);
          await sb.from('signudoc_signers').update({ status: 'pending', token_hash: null }).eq('document_id', doc.id);
          await audit(sb, { documentId: doc.id, eventType: 'send_failed', actorType: 'system', actorLabel: 'SignuDoc', details: { reason: err instanceof Error ? err.message.slice(0, 200) : 'unknown' } });
          throw err instanceof HttpError ? err : new HttpError(502, 'The invitation email could not be delivered. The document is back in draft; please try again.');
        }
      }

      case 'resend': {
        await requireWrite(sb, caller);
        if (!['sent', 'in_progress'].includes(doc.status)) throw new HttpError(409, 'Only documents awaiting signatures can be re-sent.');
        const signers = await loadSigners(sb, doc.id);
        const signer = signers.find((s) => s.id === String(body.signerId ?? ''));
        if (!signer || signer.kind !== 'signer') throw new HttpError(404, 'Signer not found.');
        if (signer.status === 'signed') throw new HttpError(409, 'This signer has already signed.');
        if (!canSignNow(doc.signing_mode, signers, signer.id)) throw new HttpError(409, 'It is not this signer\'s turn yet (sequential signing).');
        const owner = await creatorName(sb, caller.id);
        const token = await issueToken(sb, signer);
        await sendMail(invitationEmail(doc, signer, buildSigningLink(siteUrl(), token), owner.name));
        await audit(sb, { documentId: doc.id, signerId: signer.id, eventType: 'invitation_resent', actorType: 'user', actorLabel: caller.email, ip, userAgent: ua, details: { email: signer.email } });
        return json({ ok: true });
      }

      case 'cancel': {
        await requireWrite(sb, caller);
        if (!['sent', 'in_progress'].includes(doc.status)) throw new HttpError(409, 'Only documents awaiting signatures can be cancelled.');
        const { data: closed, error } = await sb.from('signudoc_documents').update({ status: 'cancelled' }).eq('id', doc.id).in('status', ['sent', 'in_progress']).select('id');
        if (error) throw new HttpError(500, error.message);
        if (!closed?.length) throw new HttpError(409, 'The document changed state; refresh and try again.');
        // invalidate every outstanding link
        await sb.from('signudoc_signers').update({ token_hash: null, otp_hash: null, otp_verified_at: null }).eq('document_id', doc.id);
        const signers = await loadSigners(sb, doc.id);
        await audit(sb, { documentId: doc.id, eventType: 'document_cancelled', actorType: 'user', actorLabel: caller.email, ip, userAgent: ua, details: { reason: String(body.reason ?? '').slice(0, 300) } });
        if (mailConfigured()) {
          for (const s of signers.filter((x) => x.kind === 'signer' && x.status !== 'signed' && x.status !== 'pending')) {
            try { await sendMail(cancelledEmail(doc, s)); } catch (err) { console.error('cancel email failed', err instanceof Error ? err.message : err); }
          }
        }
        return json({ ok: true });
      }

      case 'download': {
        const kind = String(body.kind ?? 'final');
        const path = kind === 'original' ? doc.original_path : doc.final_path;
        if (!path) throw new HttpError(404, kind === 'original' ? 'No original PDF is stored.' : 'The signed PDF is not available yet.');
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 300);
        if (error || !data) throw new HttpError(500, error?.message ?? 'Could not create a download link.');
        // Drafts are previewed while editing; auditing them would pin the draft (audit rows block deletion).
        if (doc.status !== 'draft') {
          await audit(sb, { documentId: doc.id, eventType: kind === 'original' ? 'original_downloaded' : 'final_downloaded', actorType: 'user', actorLabel: caller.email, ip, userAgent: ua });
        }
        return json({ url: data.signedUrl, expiresInSeconds: 300 });
      }

      case 'verify_chain': {
        const { data, error } = await sb.rpc('signudoc_verify_chain', { _doc: doc.id });
        if (error) throw new HttpError(500, error.message);
        const row = Array.isArray(data) ? data[0] : data;
        return json({ valid: !!row?.valid, events: row?.events ?? 0, brokenAt: row?.broken_at ?? null });
      }

      case 'regenerate_final': {
        await requireWrite(sb, caller);
        if (doc.status !== 'completed') throw new HttpError(409, 'Only completed documents have a signed PDF.');
        const signers = await loadSigners(sb, doc.id);
        const fields = await loadFields(sb, doc.id);
        const final = await finalizeDocument(sb, doc, signers, fields);
        const delivered = await shareFinalCopy(sb, doc, signers, final);
        return json({ ok: true, sha256: final.sha256, delivered });
      }

      default:
        throw new HttpError(400, 'Unknown action.');
    }
  }),
);
