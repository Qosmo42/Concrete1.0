// SignuDoc core logic. Pure functions only (WebCrypto is the single dependency),
// so the same file runs in Supabase Edge Functions (Deno) and in Vitest (Node).

export type SigningMode = 'sequential' | 'parallel';
export type DocStatus = 'draft' | 'sent' | 'in_progress' | 'completed' | 'declined' | 'cancelled' | 'expired';
export type SignerStatus = 'pending' | 'notified' | 'viewed' | 'signed' | 'declined';
export type FieldType = 'signature' | 'date' | 'name' | 'text';

export interface CoreSigner {
  id: string;
  kind: 'signer' | 'cc';
  sign_order: number;
  status: SignerStatus;
}

export interface CoreField {
  id: string;
  signer_id: string;
  field_type: FieldType;
  required: boolean;
}

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_SESSION_MS = 30 * 60 * 1000;
export const MAX_SIGNATURE_BYTES = 600 * 1024;
export const MAX_TEXT_FIELD_LENGTH = 500;

const encoder = new TextEncoder();

export const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export const toBase64Url = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Chunked so multi-MB PDFs do not allocate a giant intermediate array. */
export const toBase64 = (bytes: Uint8Array): string => {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
};

export const fromBase64 = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export const sha256Hex = async (data: string | Uint8Array): Promise<string> => {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data;
  // copy into a plain ArrayBuffer-backed view so the type works in every runtime
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return toHex(new Uint8Array(digest));
};

/** 256-bit random, URL-safe. Only its sha256 is ever stored. */
export const generateToken = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** Uniform 6-digit code (rejection sampling avoids modulo bias). */
export const generateOtp = (): string => {
  const limit = 4294967296 - (4294967296 % 1000000);
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return String(buf[0] % 1000000).padStart(6, '0');
};

export const timingSafeEqual = (a: string, b: string): boolean => {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const isValidEmail = (value: string): boolean => EMAIL_RE.test(value) && value.length <= 254;
export const normalizeEmail = (value: string): string => value.trim().toLowerCase();

export const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const isExpired = (expiresAt: string | null | undefined, now: Date = new Date()): boolean =>
  !!expiresAt && new Date(expiresAt).getTime() < now.getTime();

/** `?go=` form survives mail clients / link trackers that drop the #fragment (same trick as the patient links). */
export const buildSigningLink = (siteUrl: string, token: string): string =>
  `${siteUrl.replace(/\/+$/, '')}/?go=/signudoc-sign/${encodeURIComponent(token)}`;

export const buildVerifyLink = (siteUrl: string, code: string): string =>
  `${siteUrl.replace(/\/+$/, '')}/?go=/signudoc-verify/${encodeURIComponent(code)}`;

/**
 * Who may be asked to sign right now.
 *  - parallel: every signer who has not signed yet.
 *  - sequential: only the lowest unsigned sign_order group (equal orders sign together).
 * CC recipients never sign.
 */
export const activeSigners = <T extends CoreSigner>(mode: SigningMode, signers: T[]): T[] => {
  const open = signers.filter((s) => s.kind === 'signer' && s.status !== 'signed' && s.status !== 'declined');
  if (mode === 'parallel' || open.length === 0) return open;
  const first = Math.min(...open.map((s) => s.sign_order));
  return open.filter((s) => s.sign_order === first);
};

export const canSignNow = (mode: SigningMode, signers: CoreSigner[], signerId: string): boolean =>
  activeSigners(mode, signers).some((s) => s.id === signerId);

export const allSigned = (signers: CoreSigner[]): boolean => {
  const required = signers.filter((s) => s.kind === 'signer');
  return required.length > 0 && required.every((s) => s.status === 'signed');
};

export interface DraftValidation {
  ok: boolean;
  errors: string[];
}

/** Checks a draft is complete enough to send. */
export const validateDraftForSend = (
  doc: { title: string; original_path: string | null },
  signers: Array<CoreSigner & { name: string; email: string }>,
  fields: CoreField[],
): DraftValidation => {
  const errors: string[] = [];
  if (!doc.title?.trim()) errors.push('Document title is required.');
  if (!doc.original_path) errors.push('Upload a PDF or generate one from the editor first.');
  const real = signers.filter((s) => s.kind === 'signer');
  if (real.length === 0) errors.push('Add at least one signer.');
  const emails = new Set<string>();
  for (const s of signers) {
    if (!s.name?.trim()) errors.push('Every recipient needs a name.');
    if (!isValidEmail(s.email)) errors.push(`Invalid email address: ${s.email}`);
    const key = normalizeEmail(s.email);
    if (emails.has(key)) errors.push(`Duplicate recipient: ${s.email}`);
    emails.add(key);
  }
  for (const s of real) {
    const hasSignature = fields.some((f) => f.signer_id === s.id && f.field_type === 'signature' && f.required);
    if (!hasSignature) errors.push(`${s.name || s.email} needs at least one required signature field.`);
  }
  return { ok: errors.length === 0, errors };
};

export interface FieldValues {
  [fieldId: string]: string;
}

/**
 * Validates what a signer submitted for THEIR fields. Signature fields are satisfied by the
 * signature image itself; date/name/text need a value when required.
 */
export const validateFieldValues = (
  fields: CoreField[],
  signerId: string,
  values: FieldValues,
): DraftValidation => {
  const errors: string[] = [];
  const mine = fields.filter((f) => f.signer_id === signerId);
  const mineIds = new Set(mine.map((f) => f.id));
  for (const id of Object.keys(values)) {
    if (!mineIds.has(id)) errors.push('A submitted field does not belong to this signer.');
  }
  for (const f of mine) {
    if (f.field_type === 'signature') continue;
    const v = (values[f.id] ?? '').trim();
    if (f.required && !v) errors.push(`A required ${f.field_type} field is empty.`);
    if (v.length > MAX_TEXT_FIELD_LENGTH) errors.push(`A ${f.field_type} field is too long.`);
    if (f.field_type === 'date' && v && Number.isNaN(Date.parse(v))) errors.push('A date field is not a valid date.');
  }
  return { ok: errors.length === 0, errors };
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Accepts only a real PNG data URL within the size limit. Returns the raw bytes. */
export const parsePngDataUrl = (dataUrl: string): { bytes: Uint8Array } | { error: string } => {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { error: 'Signature must be a PNG image.' };
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(m[1]);
  } catch {
    return { error: 'Signature image is not valid base64.' };
  }
  if (bytes.length === 0 || bytes.length > MAX_SIGNATURE_BYTES) return { error: 'Signature image is empty or too large.' };
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (bytes[i] !== PNG_MAGIC[i]) return { error: 'Signature image is not a valid PNG.' };
  }
  return { bytes };
};

export const clientIpFrom = (headers: { get(name: string): string | null }): string => {
  const fwd = headers.get('x-forwarded-for') || headers.get('cf-connecting-ip') || headers.get('x-real-ip') || '';
  return fwd.split(',')[0].trim().slice(0, 64) || 'unknown';
};

export type OtpCheck =
  | { ok: true }
  | { ok: false; reason: 'no_code' | 'expired' | 'locked' | 'mismatch'; attemptsLeft?: number };

/** Pure OTP decision. Caller persists the attempt counter. */
export const checkOtp = (
  stored: { hash: string | null; expiresAt: string | null; attempts: number },
  submittedHash: string,
  now: Date = new Date(),
): OtpCheck => {
  if (!stored.hash || !stored.expiresAt) return { ok: false, reason: 'no_code' };
  if (stored.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: 'locked' };
  if (new Date(stored.expiresAt).getTime() < now.getTime()) return { ok: false, reason: 'expired' };
  if (!timingSafeEqual(stored.hash, submittedHash)) {
    return { ok: false, reason: 'mismatch', attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - stored.attempts - 1) };
  }
  return { ok: true };
};

export const otpSessionValid = (verifiedAt: string | null | undefined, now: Date = new Date()): boolean =>
  !!verifiedAt && now.getTime() - new Date(verifiedAt).getTime() <= OTP_SESSION_MS;

export const otpCooldownRemainingMs = (lastSentAt: string | null | undefined, now: Date = new Date()): number => {
  if (!lastSentAt) return 0;
  return Math.max(0, OTP_RESEND_COOLDOWN_MS - (now.getTime() - new Date(lastSentAt).getTime()));
};

/** Status a document should have after one more signer signs. */
export const statusAfterSign = (signers: CoreSigner[]): DocStatus => (allSigned(signers) ? 'completed' : 'in_progress');

/** The viewer-facing, minimal masking used on the public verification page. */
export const maskEmail = (email: string): string => {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const head = local.slice(0, 1);
  return `${head}${'*'.repeat(Math.max(2, local.length - 1))}@${domain}`;
};
