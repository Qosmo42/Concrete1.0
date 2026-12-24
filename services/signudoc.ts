// SignuDoc service layer. Drafts are edited through Supabase directly (protected by RLS and
// column grants, see supabase/migrations/20261201000000_signudoc.sql). Everything that changes a
// document after it leaves draft goes through the signudoc-* Edge Functions.
import { supabase } from '../integrations/supabase/client';
import { friendlyMessage, isMissingSchemaMessage } from '../lib/signudocErrors';

export type SignuDocStatus = 'draft' | 'sent' | 'in_progress' | 'completed' | 'declined' | 'cancelled' | 'expired';
export type SignuDocType = 'mou' | 'vendor_contract' | 'employment' | 'business_agreement' | 'other';
export type SigningMode = 'sequential' | 'parallel';
export type SignerStatus = 'pending' | 'notified' | 'viewed' | 'signed' | 'declined';
export type SignerKind = 'signer' | 'cc';
export type FieldType = 'signature' | 'date' | 'name' | 'text';

export const SIGNUDOC_BUCKET = 'signudoc';
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export const DOC_TYPE_LABELS: Record<SignuDocType, string> = {
  mou: 'MOU / Stakeholder agreement',
  vendor_contract: 'Vendor contract',
  employment: 'Employment agreement',
  business_agreement: 'Business agreement',
  other: 'Other',
};

export const STATUS_LABELS: Record<SignuDocStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  in_progress: 'In progress',
  completed: 'Completed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export interface SignuDocDocument {
  id: string;
  title: string;
  doc_type: SignuDocType;
  description: string | null;
  message: string | null;
  source: 'upload' | 'editor';
  content_text: string | null;
  signing_mode: SigningMode;
  status: SignuDocStatus;
  original_path: string | null;
  original_sha256: string | null;
  final_path: string | null;
  final_sha256: string | null;
  page_count: number | null;
  verification_code: string;
  reference_type: string | null;
  reference_id: string | null;
  expires_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
  completed_at: string | null;
}

export interface SignuDocSigner {
  id: string;
  document_id: string;
  name: string;
  email: string;
  role_label: string | null;
  kind: SignerKind;
  sign_order: number;
  status: SignerStatus;
  viewed_at: string | null;
  signed_at: string | null;
  signature_type: 'typed' | 'drawn' | 'uploaded' | null;
  decline_reason: string | null;
  last_notified_at: string | null;
  created_at: string;
}

export interface SignuDocField {
  id: string;
  document_id: string;
  signer_id: string;
  field_type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  label: string | null;
}

export interface SignuDocAuditEvent {
  id: number;
  document_id: string;
  seq: number;
  signer_id: string | null;
  event_type: string;
  actor_type: 'user' | 'signer' | 'system';
  actor_label: string | null;
  ip: string | null;
  details: Record<string, unknown>;
  event_hash: string;
  created_at: string;
}

export interface SignuDocListItem extends SignuDocDocument {
  signers: Pick<SignuDocSigner, 'id' | 'name' | 'email' | 'status' | 'kind'>[];
}

export const newId = (): string => crypto.randomUUID();

// ───────────────────────────── Edge Function calls ─────────────────────────────
export class SignuDocApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  /** 'unreachable' = the Edge Function is not deployed / blocked (network or CORS failure). */
  code?: 'unreachable';
  constructor(message: string, status: number, retryAfterSeconds?: number, code?: 'unreachable') {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.code = code;
  }
}

const dbError = (error: { message: string }): Error => new Error(friendlyMessage(error.message));

const invoke = async <T>(fn: string, body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    let message = error.message || 'Request failed';
    let status = 500;
    let retry: number | undefined;
    const ctx = (error as { context?: Response }).context;
    // No HTTP response at all (undeployed function, blocked preflight, offline): not a server answer.
    if (error.name === 'FunctionsFetchError' || !ctx || typeof ctx.json !== 'function') {
      throw new SignuDocApiError(friendlyMessage(message), 0, undefined, 'unreachable');
    }
    if (ctx && typeof ctx.json === 'function') {
      status = ctx.status;
      try {
        const payload = await ctx.json();
        if (status === 404 && (payload?.code === 'NOT_FOUND' || /function was not found/i.test(String(payload?.message ?? '')))) {
          // Supabase gateway answer for a function that has not been deployed
          throw new SignuDocApiError(friendlyMessage('Failed to send a request to the Edge Function'), 404, undefined, 'unreachable');
        }
        if (payload?.error) message = String(payload.error);
        if (typeof payload?.retryAfterSeconds === 'number') retry = payload.retryAfterSeconds;
      } catch (inner) {
        if (inner instanceof SignuDocApiError) throw inner;
        /* keep the generic message */
      }
    }
    throw new SignuDocApiError(friendlyMessage(message), status, retry);
  }
  return data as T;
};

export const adminAction = {
  send: (documentId: string) => invoke<{ ok: true; notified: string[] }>('signudoc-admin', { action: 'send', documentId }),
  resend: (documentId: string, signerId: string) => invoke<{ ok: true }>('signudoc-admin', { action: 'resend', documentId, signerId }),
  cancel: (documentId: string, reason?: string) => invoke<{ ok: true }>('signudoc-admin', { action: 'cancel', documentId, reason }),
  download: (documentId: string, kind: 'original' | 'final') => invoke<{ url: string }>('signudoc-admin', { action: 'download', documentId, kind }),
  verifyChain: (documentId: string) => invoke<{ valid: boolean; events: number; brokenAt: number | null }>('signudoc-admin', { action: 'verify_chain', documentId }),
  regenerateFinal: (documentId: string) => invoke<{ ok: true; sha256: string; delivered: string[] }>('signudoc-admin', { action: 'regenerate_final', documentId }),
  sweep: () => invoke<{ expired: number }>('signudoc-admin', { action: 'sweep' }),
};

// public (no CRM login) signer API
export interface SignPageField {
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  type: FieldType;
  required: boolean;
  label: string | null;
}

export type SignPageState = 'verify' | 'ready' | 'signed' | 'declined' | 'waiting' | 'expired' | 'completed' | 'closed';

export interface SignPageData {
  state: SignPageState;
  document: { title: string; docType: SignuDocType; message: string | null; expiresAt: string | null; verificationCode: string };
  signer: { name: string; email: string; roleLabel: string | null };
  fields?: SignPageField[];
  pdfUrl?: string | null;
}

export const signApi = {
  open: (token: string) => invoke<SignPageData>('signudoc-sign', { action: 'open', token }),
  requestOtp: (token: string) => invoke<{ ok: true; expiresInSeconds: number }>('signudoc-sign', { action: 'request_otp', token }),
  verifyOtp: (token: string, code: string) => invoke<{ ok: true }>('signudoc-sign', { action: 'verify_otp', token, code }),
  submit: (token: string, payload: { signatureType: 'typed' | 'drawn' | 'uploaded'; signatureDataUrl: string; fieldValues: Record<string, string>; consent: true }) =>
    invoke<{ ok: true; state: string; completed: boolean }>('signudoc-sign', { action: 'submit', token, ...payload }),
  decline: (token: string, reason: string) => invoke<{ ok: true }>('signudoc-sign', { action: 'decline', token, reason }),
};

export interface VerifyResult {
  found: boolean;
  title?: string;
  docType?: SignuDocType;
  status?: SignuDocStatus;
  sentAt?: string | null;
  completedAt?: string | null;
  originalSha256?: string | null;
  finalSha256?: string | null;
  signers?: { name: string; roleLabel: string | null; status: SignerStatus; signedAt: string | null }[];
  auditChain?: { valid: boolean; events: number };
}

export const verifyApi = (code: string) => invoke<VerifyResult>('signudoc-verify', { code });

// ───────────────────────────── drafts & lists (direct, RLS protected) ─────────────────────────────
export const listDocuments = async (): Promise<SignuDocListItem[]> => {
  const { data, error } = await supabase
    .from('signudoc_documents')
    .select('*, signers:signudoc_signers(id,name,email,status,kind)')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw dbError(error);
  return (data ?? []) as unknown as SignuDocListItem[];
};

export interface DocumentBundle {
  document: SignuDocDocument;
  signers: SignuDocSigner[];
  fields: SignuDocField[];
}

const SIGNER_COLUMNS = 'id,document_id,name,email,role_label,kind,sign_order,status,viewed_at,signed_at,signature_type,decline_reason,last_notified_at,created_at';

export const loadBundle = async (id: string): Promise<DocumentBundle> => {
  const [d, s, f] = await Promise.all([
    supabase.from('signudoc_documents').select('*').eq('id', id).maybeSingle(),
    supabase.from('signudoc_signers').select(SIGNER_COLUMNS).eq('document_id', id).order('sign_order').order('created_at'),
    supabase.from('signudoc_fields').select('*').eq('document_id', id),
  ]);
  if (d.error) throw dbError(d.error);
  if (!d.data) throw new Error('Document not found or you do not have access.');
  if (s.error) throw dbError(s.error);
  if (f.error) throw dbError(f.error);
  return {
    document: d.data as unknown as SignuDocDocument,
    signers: (s.data ?? []) as unknown as SignuDocSigner[],
    fields: ((f.data ?? []) as unknown as SignuDocField[]).map((x) => ({ ...x, x: Number(x.x), y: Number(x.y), width: Number(x.width), height: Number(x.height) })),
  };
};

export const loadAudit = async (id: string): Promise<SignuDocAuditEvent[]> => {
  const { data, error } = await supabase
    .from('signudoc_audit_events')
    .select('id,document_id,seq,signer_id,event_type,actor_type,actor_label,ip,details,event_hash,created_at')
    .eq('document_id', id)
    .order('seq');
  if (error) throw dbError(error);
  return (data ?? []) as unknown as SignuDocAuditEvent[];
};

export interface DraftDetails {
  title: string;
  doc_type: SignuDocType;
  description: string | null;
  message: string | null;
  source: 'upload' | 'editor';
  content_text: string | null;
  signing_mode: SigningMode;
  expires_at: string | null;
  original_path: string | null;
  page_count: number | null;
  reference_type?: string | null;
  reference_id?: string | null;
}

export const createDraft = async (id: string, userId: string, d: DraftDetails): Promise<void> => {
  const { error } = await supabase.from('signudoc_documents').insert({ id, created_by: userId, status: 'draft', ...d });
  if (error) throw dbError(error);
};

export const updateDraft = async (id: string, d: DraftDetails): Promise<void> => {
  const { data, error } = await supabase.from('signudoc_documents').update(d).eq('id', id).select('id');
  if (error) throw dbError(error);
  // RLS filters silently: zero rows means "not a draft any more" or "not yours".
  if (!data?.length) throw new Error('This document can no longer be edited (it was already sent or you lack access).');
};

export const deleteDraft = async (id: string): Promise<void> => {
  const { data, error } = await supabase.from('signudoc_documents').delete().eq('id', id).select('id');
  if (error) throw dbError(error);
  if (!data?.length) throw new Error('Only drafts can be deleted.');
};

export type DraftSigner = Pick<SignuDocSigner, 'id' | 'name' | 'email' | 'role_label' | 'kind' | 'sign_order'>;
export type DraftField = Pick<SignuDocField, 'id' | 'signer_id' | 'field_type' | 'page' | 'x' | 'y' | 'width' | 'height' | 'required' | 'label'>;

/** Replaces the draft's signers and fields with the given lists (explicit insert/update/delete, no upsert). */
export const saveSignersAndFields = async (documentId: string, signers: DraftSigner[], fields: DraftField[]): Promise<void> => {
  const [existingSigners, existingFields] = await Promise.all([
    supabase.from('signudoc_signers').select('id').eq('document_id', documentId),
    supabase.from('signudoc_fields').select('id').eq('document_id', documentId),
  ]);
  if (existingSigners.error) throw dbError(existingSigners.error);
  if (existingFields.error) throw dbError(existingFields.error);

  const keepSigner = new Set(signers.map((s) => s.id));
  const keepField = new Set(fields.map((f) => f.id));
  const haveSigner = new Set((existingSigners.data ?? []).map((r: { id: string }) => r.id));
  const haveField = new Set((existingFields.data ?? []).map((r: { id: string }) => r.id));

  const delFields = [...haveField].filter((id) => !keepField.has(id));
  if (delFields.length) {
    const { error } = await supabase.from('signudoc_fields').delete().in('id', delFields);
    if (error) throw dbError(error);
  }
  const delSigners = [...haveSigner].filter((id) => !keepSigner.has(id));
  if (delSigners.length) {
    const { error } = await supabase.from('signudoc_signers').delete().in('id', delSigners);
    if (error) throw dbError(error);
  }

  const newSigners = signers.filter((s) => !haveSigner.has(s.id)).map((s) => ({ ...s, document_id: documentId }));
  if (newSigners.length) {
    const { error } = await supabase.from('signudoc_signers').insert(newSigners);
    if (error) throw dbError(error);
  }
  for (const s of signers.filter((x) => haveSigner.has(x.id))) {
    const { error } = await supabase.from('signudoc_signers').update({ name: s.name, email: s.email, role_label: s.role_label, kind: s.kind, sign_order: s.sign_order }).eq('id', s.id);
    if (error) throw dbError(error);
  }

  const newFields = fields.filter((f) => !haveField.has(f.id)).map((f) => ({ ...f, document_id: documentId }));
  if (newFields.length) {
    const { error } = await supabase.from('signudoc_fields').insert(newFields);
    if (error) throw dbError(error);
  }
  for (const f of fields.filter((x) => haveField.has(x.id))) {
    const { error } = await supabase.from('signudoc_fields').update({ signer_id: f.signer_id, field_type: f.field_type, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height, required: f.required, label: f.label }).eq('id', f.id);
    if (error) throw dbError(error);
  }
};

// ───────────────────────────── PDF upload ─────────────────────────────
/** Reads the first bytes: the file must really be a PDF, whatever its name says. */
export const looksLikePdf = async (file: Blob): Promise<boolean> => {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const text = String.fromCharCode(...head);
  return text.includes('%PDF-');
};

export const uploadOriginalPdf = async (userId: string, file: Blob): Promise<string> => {
  if (file.size > MAX_PDF_BYTES) throw new Error('The PDF is larger than 25 MB.');
  if (!(await looksLikePdf(file))) throw new Error('That file is not a valid PDF.');
  const path = `originals/${userId}/${newId()}.pdf`;
  const { error } = await supabase.storage.from(SIGNUDOC_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (error) throw dbError(error);
  return path;
};

export const downloadViaSignedUrl = async (documentId: string, kind: 'original' | 'final'): Promise<void> => {
  const { url } = await adminAction.download(documentId, kind);
  window.open(url, '_blank', 'noopener,noreferrer');
};

// ───────────────────────────── helpers ─────────────────────────────
export const progressOf = (signers: Pick<SignuDocSigner, 'status' | 'kind'>[]): { signed: number; total: number } => {
  const real = signers.filter((s) => s.kind === 'signer');
  return { signed: real.filter((s) => s.status === 'signed').length, total: real.length };
};

export const sha256OfBlob = async (blob: Blob): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

export const EVENT_LABELS: Record<string, string> = {
  document_sent: 'Document sent for signature',
  invitation_sent: 'Invitation emailed',
  invitation_resent: 'Invitation re-sent',
  signer_viewed: 'Signer opened the document',
  otp_sent: 'Verification code emailed',
  otp_verified: 'Email verified with one-time code',
  otp_failed: 'Wrong verification code entered',
  signer_signed: 'Signer signed',
  signer_declined: 'Signer declined',
  document_completed: 'All signatures collected',
  final_pdf_generated: 'Final signed PDF generated',
  final_copy_shared: 'Signed copy emailed to all parties',
  finalization_failed: 'Signed PDF generation failed',
  document_cancelled: 'Document cancelled',
  document_expired: 'Document expired',
  original_downloaded: 'Original PDF downloaded',
  final_downloaded: 'Signed PDF downloaded',
  send_failed: 'Sending failed (returned to draft)',
  next_signer_notification_failed: 'Next signer could not be notified',
};


// ───────────────────────────── setup probe ─────────────────────────────
export interface SetupStatus {
  /** tables exist and PostgREST can see them */
  database: boolean;
  /** the signudoc-admin Edge Function answers (deployed, CORS ok) */
  functions: boolean;
  /** this CRM user may use SignuDoc (admin function accepted them) */
  access: boolean;
}

/** One cheap read plus one cheap function call, so the UI can explain what is missing instead of failing mid-task. */
export const checkSetup = async (): Promise<SetupStatus> => {
  const status: SetupStatus = { database: true, functions: true, access: true };
  const probe = await supabase.from('signudoc_documents').select('id').limit(1);
  if (probe.error && isMissingSchemaMessage(`${probe.error.code ?? ''} ${probe.error.message}`)) status.database = false;
  try {
    await adminAction.sweep();
  } catch (e) {
    if (e instanceof SignuDocApiError && e.code === 'unreachable') status.functions = false;
    else if (e instanceof SignuDocApiError && e.status === 403) status.access = false;
  }
  return status;
};
