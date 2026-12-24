// Server-side helpers shared by the signudoc-* Edge Functions (Deno).
// No secret is hardcoded here: everything comes from Supabase Function Secrets.
//
// Required secrets (Dashboard -> Edge Functions -> Secrets, or `supabase secrets set`):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (injected automatically by Supabase)
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (same secrets send-welcome-email already reads)
// Optional:
//   SIGNUDOC_SITE_URL  (falls back to SITE_URL, then https://admin.waruwenjo.com)
//   SIGNUDOC_FROM      (falls back to SMTP_USER)

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'npm:pdf-lib@1.17.1';
import {
  activeSigners,
  buildSigningLink,
  buildVerifyLink,
  escapeHtml,
  fromBase64,
  generateToken,
  sha256Hex,
  toBase64,
  toHex,
  type CoreField,
  type CoreSigner,
} from './signudoc-core.ts';

export const BUCKET = 'signudoc';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region, accept, accept-profile, content-profile, prefer',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const serviceClient = (): SupabaseClient => {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new HttpError(500, 'Supabase service configuration is missing.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
};

export const siteUrl = (): string =>
  Deno.env.get('SIGNUDOC_SITE_URL') || Deno.env.get('SITE_URL') || 'https://admin.waruwenjo.com';

// ───────────────────────────── database row shapes ─────────────────────────────
export interface DocRow {
  id: string;
  title: string;
  doc_type: string;
  description: string | null;
  message: string | null;
  status: string;
  signing_mode: 'sequential' | 'parallel';
  original_path: string | null;
  original_sha256: string | null;
  final_path: string | null;
  final_sha256: string | null;
  verification_code: string;
  expires_at: string | null;
  created_by: string;
  created_at: string;
  sent_at: string | null;
  completed_at: string | null;
}

export interface SignerRow extends CoreSigner {
  document_id: string;
  name: string;
  email: string;
  role_label: string | null;
  token_hash: string | null;
  otp_hash: string | null;
  otp_expires_at: string | null;
  otp_attempts: number;
  otp_last_sent_at: string | null;
  otp_verified_at: string | null;
  viewed_at: string | null;
  signed_at: string | null;
  signature_type: string | null;
  signature_path: string | null;
  signature_sha256: string | null;
  signed_ip: string | null;
  decline_reason: string | null;
}

export interface FieldRow extends CoreField {
  document_id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string | null;
  value: string | null;
}

export const loadDocument = async (sb: SupabaseClient, id: string): Promise<DocRow> => {
  const { data, error } = await sb.from('signudoc_documents').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Document not found.');
  return data as DocRow;
};

export const loadSigners = async (sb: SupabaseClient, documentId: string): Promise<SignerRow[]> => {
  const { data, error } = await sb.from('signudoc_signers').select('*').eq('document_id', documentId).order('sign_order').order('created_at');
  if (error) throw new HttpError(500, error.message);
  return (data ?? []) as SignerRow[];
};

export const loadFields = async (sb: SupabaseClient, documentId: string): Promise<FieldRow[]> => {
  const { data, error } = await sb.from('signudoc_fields').select('*').eq('document_id', documentId);
  if (error) throw new HttpError(500, error.message);
  return (data ?? []) as FieldRow[];
};

// ───────────────────────────── audit trail ─────────────────────────────
export interface AuditInput {
  documentId: string;
  signerId?: string | null;
  eventType: string;
  actorType: 'user' | 'signer' | 'system';
  actorLabel?: string;
  ip?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
}

/** seq / prev_hash / event_hash are computed by the database trigger. */
export const audit = async (sb: SupabaseClient, e: AuditInput): Promise<void> => {
  const { error } = await sb.from('signudoc_audit_events').insert({
    document_id: e.documentId,
    signer_id: e.signerId ?? null,
    event_type: e.eventType,
    actor_type: e.actorType,
    actor_label: e.actorLabel ?? null,
    ip: e.ip ?? null,
    user_agent: e.userAgent?.slice(0, 300) ?? null,
    details: e.details ?? {},
  });
  if (error) throw new HttpError(500, `Audit write failed: ${error.message}`);
};

// ───────────────────────────── mail ─────────────────────────────
interface MailAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
}

export interface MailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
}

export const mailConfigured = (): boolean =>
  !!(Deno.env.get('SMTP_HOST') && Deno.env.get('SMTP_USER') && Deno.env.get('SMTP_PASS'));

/** Reuses the SMTP secrets and the denomailer client the CRM's send-welcome-email already uses. */
export const sendMail = async (mail: MailInput): Promise<void> => {
  const host = Deno.env.get('SMTP_HOST');
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  const port = parseInt(Deno.env.get('SMTP_PORT') ?? '465');
  if (!host || !user || !pass) {
    throw new HttpError(503, 'Email is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS as Supabase secrets.');
  }
  const from = Deno.env.get('SIGNUDOC_FROM') || user;
  const { SMTPClient } = await import('https://deno.land/x/denomailer@1.6.0/mod.ts');
  const client = new SMTPClient({
    connection: { hostname: host, port, tls: port === 465, auth: { username: user, password: pass } },
  });
  try {
    await client.send({
      from: `WaruWenJo SignuDoc <${from}>`,
      to: mail.to,
      subject: mail.subject,
      content: mail.text,
      html: mail.html,
      attachments: mail.attachments?.map((a) => ({
        filename: a.filename,
        content: a.contentBase64,
        encoding: 'base64',
        contentType: a.contentType,
      })),
    });
  } finally {
    await client.close();
  }
};

const shell = (title: string, bodyHtml: string): string => `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
<div style="background:#0f766e;color:#fff;padding:18px 24px;font-weight:700;letter-spacing:.3px">WaruWenJo &middot; SignuDoc</div>
<div style="padding:24px"><h2 style="margin:0 0 12px;font-size:20px">${escapeHtml(title)}</h2>${bodyHtml}</div>
<div style="padding:14px 24px;background:#f8fafc;color:#64748b;font-size:12px">This is an automated message about an electronic signature request. If you were not expecting it, you can ignore this email.</div>
</div></body></html>`;

const button = (href: string, label: string): string =>
  `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="background:#0f766e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;display:inline-block">${escapeHtml(label)}</a></p>`;

export const invitationEmail = (doc: DocRow, signer: SignerRow, link: string, senderName: string): MailInput => {
  const note = doc.message ? `<p style="background:#f8fafc;border-left:3px solid #0f766e;padding:10px 14px;margin:14px 0">${escapeHtml(doc.message)}</p>` : '';
  const expiry = doc.expires_at ? `<p style="color:#64748b;font-size:13px">This request expires on ${escapeHtml(new Date(doc.expires_at).toUTCString())}.</p>` : '';
  const html = shell(
    `Please sign: ${doc.title}`,
    `<p>Hello ${escapeHtml(signer.name)},</p>
<p>${escapeHtml(senderName)} has asked you to review and electronically sign <strong>${escapeHtml(doc.title)}</strong>${signer.role_label ? ` as <strong>${escapeHtml(signer.role_label)}</strong>` : ''}.</p>${note}
${button(link, 'Review & sign')}
<p style="font-size:13px;color:#475569">You will be asked to confirm a one-time code sent to this email address before the document opens.</p>${expiry}
<p style="font-size:12px;color:#94a3b8;word-break:break-all">If the button does not work, copy this link: ${escapeHtml(link)}</p>`,
  );
  const text = `Hello ${signer.name},\n\n${senderName} has asked you to review and sign "${doc.title}".\n\nOpen: ${link}\n\nYou will confirm a one-time code sent to this email before the document opens.`;
  return { to: signer.email, subject: `Signature requested: ${doc.title}`, html, text };
};

export const otpEmail = (doc: DocRow, signer: SignerRow, code: string): MailInput => ({
  to: signer.email,
  subject: `Your verification code: ${code}`,
  html: shell(
    'Your verification code',
    `<p>Hello ${escapeHtml(signer.name)}, use this code to open <strong>${escapeHtml(doc.title)}</strong>:</p>
<p style="font-size:30px;letter-spacing:8px;font-weight:800;background:#f1f5f9;border-radius:10px;padding:14px;text-align:center">${escapeHtml(code)}</p>
<p style="color:#64748b;font-size:13px">The code is valid for 10 minutes. Never share it with anyone.</p>`,
  ),
  text: `Your verification code for "${doc.title}" is ${code}. It is valid for 10 minutes.`,
});

export const completedEmail = (doc: DocRow, name: string, verifyLink: string, finalSha: string, pdfBase64: string): MailInput | null => {
  return {
    to: '',
    subject: `Fully signed: ${doc.title}`,
    html: shell(
      'Document fully signed',
      `<p>Hello ${escapeHtml(name)},</p><p>Every party has signed <strong>${escapeHtml(doc.title)}</strong>. The signed copy, including a certificate of completion, is attached.</p>
<p style="font-size:13px;color:#475569">Document fingerprint (SHA-256):<br><code style="word-break:break-all">${escapeHtml(finalSha)}</code></p>
${button(verifyLink, 'Verify this document')}`,
    ),
    text: `Every party has signed "${doc.title}". The signed copy is attached.\nSHA-256: ${finalSha}\nVerify: ${verifyLink}`,
    attachments: [{ filename: `${doc.title.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'document'}-signed.pdf`, contentBase64: pdfBase64, contentType: 'application/pdf' }],
  };
};

export const declinedEmail = (doc: DocRow, signer: SignerRow, reason: string): MailInput => ({
  to: '',
  subject: `Declined: ${doc.title}`,
  html: shell(
    'A signer declined',
    `<p><strong>${escapeHtml(signer.name)}</strong> (${escapeHtml(signer.email)}) declined to sign <strong>${escapeHtml(doc.title)}</strong>.</p>
${reason ? `<p style="background:#fef2f2;border-left:3px solid #dc2626;padding:10px 14px">${escapeHtml(reason)}</p>` : ''}
<p>The document is now closed. Open it in the CRM to review the audit trail.</p>`,
  ),
  text: `${signer.name} (${signer.email}) declined to sign "${doc.title}". ${reason}`,
});

export const cancelledEmail = (doc: DocRow, signer: SignerRow): MailInput => ({
  to: signer.email,
  subject: `Cancelled: ${doc.title}`,
  html: shell('Signature request cancelled', `<p>Hello ${escapeHtml(signer.name)}, the request to sign <strong>${escapeHtml(doc.title)}</strong> was cancelled by the sender. You do not need to take any action; the previous link no longer works.</p>`),
  text: `The request to sign "${doc.title}" was cancelled. The previous link no longer works.`,
});

// ───────────────────────────── tokens & notifications ─────────────────────────────
/** Issues a fresh token for a signer (the old link stops working) and returns the raw token once. */
export const issueToken = async (sb: SupabaseClient, signer: SignerRow): Promise<string> => {
  const token = generateToken();
  const hash = await sha256Hex(token);
  const patch: Record<string, unknown> = {
    token_hash: hash,
    token_issued_at: new Date().toISOString(),
    last_notified_at: new Date().toISOString(),
    otp_hash: null,
    otp_expires_at: null,
    otp_attempts: 0,
    otp_verified_at: null,
  };
  if (signer.status === 'pending') patch.status = 'notified';
  const { error } = await sb.from('signudoc_signers').update(patch).eq('id', signer.id);
  if (error) throw new HttpError(500, error.message);
  return token;
};

export const creatorName = async (sb: SupabaseClient, userId: string): Promise<{ name: string; email: string }> => {
  const { data } = await sb.from('crm_user_profiles').select('full_name,email').eq('user_id', userId).maybeSingle();
  if (data?.email) return { name: data.full_name || data.email, email: data.email };
  const res = await sb.auth.admin.getUserById(userId);
  const email = res.data?.user?.email ?? '';
  return { name: email || 'A WaruWenJo team member', email };
};

/** Sends invitations to whoever is allowed to sign now and has not been notified yet. */
export const notifyActiveSigners = async (
  sb: SupabaseClient,
  doc: DocRow,
  signers: SignerRow[],
  senderName: string,
  actor: { label: string; ip?: string },
): Promise<string[]> => {
  const targets = activeSigners(doc.signing_mode, signers).filter((s) => s.status === 'pending');
  const sent: string[] = [];
  for (const s of targets) {
    const token = await issueToken(sb, s);
    await sendMail(invitationEmail(doc, s, buildSigningLink(siteUrl(), token), senderName));
    await audit(sb, { documentId: doc.id, signerId: s.id, eventType: 'invitation_sent', actorType: 'system', actorLabel: actor.label, ip: actor.ip, details: { email: s.email, order: s.sign_order } });
    sent.push(s.email);
  }
  return sent;
};

// ───────────────────────────── final PDF ─────────────────────────────
const safeText = (font: PDFFont, input: string): string => {
  const allowed = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of input) out += allowed.has(ch.codePointAt(0)!) ? ch : '?';
  return out;
};

const wrap = (font: PDFFont, text: string, size: number, maxWidth: number): string[] => {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        line = test;
        continue;
      }
      if (line) lines.push(line);
      // very long tokens (hashes) are hard-split
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let cut = rest.length;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
};

export interface FinalizeResult {
  path: string;
  sha256: string;
  bytes: Uint8Array;
}

export const buildFinalPdf = async (
  sb: SupabaseClient,
  doc: DocRow,
  signers: SignerRow[],
  fields: FieldRow[],
  chainHead: string,
  eventCount: number,
): Promise<Uint8Array> => {
  if (!doc.original_path) throw new HttpError(409, 'Document has no original PDF.');
  const original = await sb.storage.from(BUCKET).download(doc.original_path);
  if (original.error || !original.data) throw new HttpError(500, `Could not read the original PDF: ${original.error?.message}`);
  const pdf = await PDFDocument.load(new Uint8Array(await original.data.arrayBuffer()));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const signatureImages = new Map<string, Awaited<ReturnType<typeof pdf.embedPng>>>();
  for (const s of signers) {
    if (s.kind !== 'signer' || !s.signature_path) continue;
    const dl = await sb.storage.from(BUCKET).download(s.signature_path);
    if (dl.error || !dl.data) throw new HttpError(500, `Could not read a signature image: ${dl.error?.message}`);
    signatureImages.set(s.id, await pdf.embedPng(new Uint8Array(await dl.data.arrayBuffer())));
  }

  const pageCount = pdf.getPageCount();
  for (const f of fields) {
    if (f.page < 1 || f.page > pageCount) continue;
    const page = pdf.getPage(f.page - 1);
    const { width: pw, height: ph } = page.getSize();
    const w = f.width * pw;
    const h = f.height * ph;
    const x = f.x * pw;
    const y = ph - f.y * ph - h;
    if (f.field_type === 'signature') {
      const img = signatureImages.get(f.signer_id);
      if (!img) continue;
      const scale = Math.min(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      page.drawImage(img, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh });
    } else if (f.value) {
      const size = Math.max(7, Math.min(12, h * 0.6));
      page.drawText(safeText(font, f.value), { x: x + 2, y: y + (h - size) / 2 + 1, size, font, color: rgb(0.05, 0.1, 0.2), maxWidth: w - 4 });
    }
  }

  // Certificate of completion
  const cert = pdf.addPage([595.28, 841.89]);
  const margin = 48;
  const maxW = 595.28 - margin * 2;
  let cy = 841.89 - margin;
  const put = (text: string, opts: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number } = {}) => {
    const size = opts.size ?? 10;
    const f = opts.bold ? bold : font;
    for (const line of wrap(f, safeText(f, text), size, maxW)) {
      if (cy < margin + 20) return;
      cert.drawText(line, { x: margin, y: cy - size, size, font: f, color: rgb(...(opts.color ?? [0.1, 0.13, 0.2])) });
      cy -= size + 4;
    }
    cy -= opts.gap ?? 0;
  };
  put('Certificate of Completion', { size: 20, bold: true, color: [0.06, 0.46, 0.43], gap: 8 });
  put(doc.title, { size: 13, bold: true, gap: 6 });
  put(`Verification code: ${doc.verification_code}`, { gap: 2 });
  put(`Verify at: ${buildVerifyLink(siteUrl(), doc.verification_code)}`, { gap: 2 });
  put(`Original document SHA-256: ${doc.original_sha256 ?? 'n/a'}`, { gap: 2 });
  put(`Audit trail: ${eventCount} events, chain head ${chainHead}`, { gap: 12 });
  put('Signers', { size: 12, bold: true, gap: 4 });
  for (const s of signers.filter((x) => x.kind === 'signer')) {
    put(`${s.name} <${s.email}>${s.role_label ? ` - ${s.role_label}` : ''}`, { bold: true });
    put(`Signed: ${s.signed_at ?? 'n/a'}  |  Method: ${s.signature_type ?? 'n/a'}  |  IP: ${s.signed_ip ?? 'n/a'}`);
    put(`Signature image SHA-256: ${s.signature_sha256 ?? 'n/a'}`, { gap: 8 });
  }
  put('This certificate was generated automatically by WaruWenJo SignuDoc. Each signer confirmed a one-time code sent to their email address before signing and consented to use an electronic signature. The audit trail is hash-chained: altering any recorded event breaks the chain.', { size: 8.5, color: [0.4, 0.45, 0.55] });

  return await pdf.save();
};

/**
 * Generates and stores the final signed PDF, then updates the document.
 * Safe to call again for a completed document whose final file is missing.
 */
export const finalizeDocument = async (sb: SupabaseClient, doc: DocRow, signers: SignerRow[], fields: FieldRow[]): Promise<FinalizeResult> => {
  const { data: tail } = await sb.from('signudoc_audit_events').select('event_hash,seq').eq('document_id', doc.id).order('seq', { ascending: false }).limit(1);
  const chainHead = tail?.[0]?.event_hash ?? 'none';
  const eventCount = tail?.[0]?.seq ?? 0;
  const bytes = await buildFinalPdf(sb, doc, signers, fields, chainHead, eventCount);
  const sha256 = await sha256Hex(bytes);
  const path = `final/${doc.id}/signed.pdf`;
  const up = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: true });
  if (up.error) throw new HttpError(500, `Could not store the signed PDF: ${up.error.message}`);
  const { error } = await sb.from('signudoc_documents').update({ final_path: path, final_sha256: sha256 }).eq('id', doc.id);
  if (error) throw new HttpError(500, error.message);
  await audit(sb, { documentId: doc.id, eventType: 'final_pdf_generated', actorType: 'system', actorLabel: 'SignuDoc', details: { final_sha256: sha256, bytes: bytes.length } });
  return { path, sha256, bytes };
};

/** Emails the signed copy to every signer, CC recipient and the document owner. */
export const shareFinalCopy = async (sb: SupabaseClient, doc: DocRow, signers: SignerRow[], final: FinalizeResult): Promise<string[]> => {
  const owner = await creatorName(sb, doc.created_by);
  const recipients = new Map<string, string>();
  for (const s of signers) recipients.set(s.email.toLowerCase(), s.name);
  if (owner.email) recipients.set(owner.email.toLowerCase(), owner.name);
  const b64 = toBase64(final.bytes);
  const verifyLink = buildVerifyLink(siteUrl(), doc.verification_code);
  const delivered: string[] = [];
  for (const [email, name] of recipients) {
    const mail = completedEmail(doc, name, verifyLink, final.sha256, b64);
    if (!mail) continue;
    mail.to = email;
    try {
      await sendMail(mail);
      delivered.push(email);
    } catch (err) {
      console.error('SignuDoc: could not email the signed copy', email, err instanceof Error ? err.message : err);
    }
  }
  return delivered;
};

export const sha256OfStorageObject = async (sb: SupabaseClient, path: string): Promise<string> => {
  const dl = await sb.storage.from(BUCKET).download(path);
  if (dl.error || !dl.data) throw new HttpError(500, `Could not read ${path}: ${dl.error?.message}`);
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
};

export { fromBase64 };

export const handle = (fn: (req: Request) => Promise<Response>) => async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    return await fn(req);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error('SignuDoc function error:', err instanceof Error ? err.message : err);
    return json({ error: 'Unexpected server error.' }, 500);
  }
};
