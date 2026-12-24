/**
 * SignuDoc core logic (shared with the Supabase Edge Functions).
 * Covers tokens/OTP, signing order, draft + field validation, PNG checks, XSS escaping.
 */
import { describe, it, expect } from 'vitest';
import {
  OTP_MAX_ATTEMPTS,
  OTP_SESSION_MS,
  activeSigners,
  allSigned,
  buildSigningLink,
  canSignNow,
  checkOtp,
  clientIpFrom,
  escapeHtml,
  generateOtp,
  generateToken,
  isExpired,
  isValidEmail,
  maskEmail,
  otpCooldownRemainingMs,
  otpSessionValid,
  parsePngDataUrl,
  sha256Hex,
  statusAfterSign,
  timingSafeEqual,
  toBase64,
  validateDraftForSend,
  validateFieldValues,
  type CoreField,
  type CoreSigner,
} from '../../supabase/functions/_shared/signudoc-core';

const signer = (id: string, order: number, status: CoreSigner['status'] = 'pending', kind: CoreSigner['kind'] = 'signer'): CoreSigner => ({ id, sign_order: order, status, kind });

describe('tokens and hashing', () => {
  it('generates unique URL-safe 256-bit tokens', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it('sha256Hex matches the known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('sha256Hex hashes bytes the same as the equivalent string', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(await sha256Hex('abc'));
  });
  it('generates 6-digit OTPs with leading zeros preserved', () => {
    for (let i = 0; i < 200; i++) expect(generateOtp()).toMatch(/^\d{6}$/);
  });
  it('timingSafeEqual compares correctly', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
  it('base64 helper handles large arrays without stack overflow', () => {
    const big = new Uint8Array(500_000).fill(65);
    expect(toBase64(big).length).toBeGreaterThan(600_000);
  });
});

describe('signing order', () => {
  it('parallel mode asks every unsigned signer', () => {
    const s = [signer('a', 1), signer('b', 2), signer('c', 3, 'signed')];
    expect(activeSigners('parallel', s).map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('sequential mode asks only the lowest unsigned order', () => {
    const s = [signer('a', 1, 'signed'), signer('b', 2), signer('c', 3)];
    expect(activeSigners('sequential', s).map((x) => x.id)).toEqual(['b']);
    expect(canSignNow('sequential', s, 'b')).toBe(true);
    expect(canSignNow('sequential', s, 'c')).toBe(false);
  });
  it('equal sign_order signs together in sequential mode', () => {
    const s = [signer('a', 1), signer('b', 1), signer('c', 2)];
    expect(activeSigners('sequential', s).map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('cc recipients never sign and never block completion', () => {
    const s = [signer('a', 1, 'signed'), signer('cc', 1, 'pending', 'cc')];
    expect(activeSigners('sequential', s)).toEqual([]);
    expect(allSigned(s)).toBe(true);
    expect(statusAfterSign(s)).toBe('completed');
  });
  it('a declined signer is not asked again', () => {
    expect(activeSigners('parallel', [signer('a', 1, 'declined')])).toEqual([]);
  });
  it('document is in_progress until every signer has signed', () => {
    expect(statusAfterSign([signer('a', 1, 'signed'), signer('b', 2)])).toBe('in_progress');
    expect(allSigned([])).toBe(false);
  });
});

describe('validateDraftForSend', () => {
  const doc = { title: 'MOU', original_path: 'originals/u/x.pdf' };
  const s1 = { ...signer('s1', 1), name: 'Asha', email: 'asha@example.com' };
  const sigField: CoreField = { id: 'f1', signer_id: 's1', field_type: 'signature', required: true };
  it('accepts a complete draft', () => {
    expect(validateDraftForSend(doc, [s1], [sigField]).ok).toBe(true);
  });
  it('rejects missing PDF, no signers, no signature field', () => {
    expect(validateDraftForSend({ title: 'x', original_path: null }, [s1], [sigField]).ok).toBe(false);
    expect(validateDraftForSend(doc, [], []).errors.join(' ')).toMatch(/at least one signer/);
    expect(validateDraftForSend(doc, [s1], []).errors.join(' ')).toMatch(/signature field/);
  });
  it('a non-required or non-signature field does not satisfy the signature rule', () => {
    expect(validateDraftForSend(doc, [s1], [{ ...sigField, required: false }]).ok).toBe(false);
    expect(validateDraftForSend(doc, [s1], [{ ...sigField, field_type: 'date' }]).ok).toBe(false);
  });
  it('rejects bad and duplicate emails (case-insensitive)', () => {
    const bad = { ...s1, email: 'nope' };
    expect(validateDraftForSend(doc, [bad], [sigField]).errors.join(' ')).toMatch(/Invalid email/);
    const dup = { ...signer('s2', 2), name: 'B', email: 'ASHA@example.com' };
    expect(validateDraftForSend(doc, [s1, dup], [sigField, { ...sigField, id: 'f2', signer_id: 's2' }]).errors.join(' ')).toMatch(/Duplicate/);
  });
  it('cc recipients need no signature field', () => {
    const cc = { ...signer('cc1', 1, 'pending', 'cc'), name: 'Legal', email: 'legal@example.com' };
    expect(validateDraftForSend(doc, [s1, cc], [sigField]).ok).toBe(true);
  });
});

describe('validateFieldValues', () => {
  const fields: CoreField[] = [
    { id: 'sig', signer_id: 's1', field_type: 'signature', required: true },
    { id: 'dt', signer_id: 's1', field_type: 'date', required: true },
    { id: 'tx', signer_id: 's1', field_type: 'text', required: true },
    { id: 'other', signer_id: 's2', field_type: 'text', required: true },
  ];
  it('passes when required non-signature fields are filled', () => {
    expect(validateFieldValues(fields, 's1', { dt: '2026-12-17', tx: 'Director' }).ok).toBe(true);
  });
  it('fails when a required field is empty or whitespace', () => {
    expect(validateFieldValues(fields, 's1', { dt: '2026-12-17', tx: '   ' }).ok).toBe(false);
  });
  it('rejects values for fields that belong to another signer', () => {
    const r = validateFieldValues(fields, 's1', { dt: '2026-12-17', tx: 'x', other: 'hack' });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/does not belong/);
  });
  it('rejects invalid dates and oversize text', () => {
    expect(validateFieldValues(fields, 's1', { dt: 'not-a-date', tx: 'x' }).ok).toBe(false);
    expect(validateFieldValues(fields, 's1', { dt: '2026-12-17', tx: 'x'.repeat(501) }).ok).toBe(false);
  });
});

describe('parsePngDataUrl', () => {
  const pngHead = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
  const url = (bytes: number[]) => `data:image/png;base64,${toBase64(new Uint8Array(bytes))}`;
  it('accepts a PNG', () => {
    const r = parsePngDataUrl(url(pngHead));
    expect('bytes' in r && r.bytes.length).toBe(12);
  });
  it('rejects jpeg, svg and non-data URLs', () => {
    expect('error' in parsePngDataUrl('data:image/jpeg;base64,AAAA')).toBe(true);
    expect('error' in parsePngDataUrl('data:image/svg+xml;base64,AAAA')).toBe(true);
    expect('error' in parsePngDataUrl('https://evil.example/x.png')).toBe(true);
  });
  it('rejects a mislabeled file whose bytes are not PNG', () => {
    expect('error' in parsePngDataUrl(url([0x25, 0x50, 0x44, 0x46, 1, 2, 3, 4, 5, 6, 7, 8]))).toBe(true);
  });
  it('rejects oversize images', () => {
    expect('error' in parsePngDataUrl(url([...pngHead, ...new Array(700 * 1024).fill(0)]))).toBe(true);
  });
});

describe('OTP rules', () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  it('accepts the right code', async () => {
    const hash = await sha256Hex('id:123456');
    expect(checkOtp({ hash, expiresAt: future, attempts: 0 }, hash)).toEqual({ ok: true });
  });
  it('rejects wrong code and reports remaining attempts', async () => {
    const hash = await sha256Hex('id:123456');
    const r = checkOtp({ hash, expiresAt: future, attempts: 1 }, await sha256Hex('id:000000'));
    expect(r).toEqual({ ok: false, reason: 'mismatch', attemptsLeft: OTP_MAX_ATTEMPTS - 2 });
  });
  it('locks after max attempts even with the right code', async () => {
    const hash = await sha256Hex('id:123456');
    expect(checkOtp({ hash, expiresAt: future, attempts: OTP_MAX_ATTEMPTS }, hash)).toMatchObject({ ok: false, reason: 'locked' });
  });
  it('rejects expired and missing codes', async () => {
    const hash = await sha256Hex('id:123456');
    expect(checkOtp({ hash, expiresAt: past, attempts: 0 }, hash)).toMatchObject({ reason: 'expired' });
    expect(checkOtp({ hash: null, expiresAt: null, attempts: 0 }, hash)).toMatchObject({ reason: 'no_code' });
  });
  it('OTP session expires after 30 minutes', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    expect(otpSessionValid(new Date(now.getTime() - OTP_SESSION_MS + 1000).toISOString(), now)).toBe(true);
    expect(otpSessionValid(new Date(now.getTime() - OTP_SESSION_MS - 1000).toISOString(), now)).toBe(false);
    expect(otpSessionValid(null, now)).toBe(false);
  });
  it('enforces a resend cooldown', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    expect(otpCooldownRemainingMs(new Date(now.getTime() - 10_000).toISOString(), now)).toBe(50_000);
    expect(otpCooldownRemainingMs(new Date(now.getTime() - 120_000).toISOString(), now)).toBe(0);
    expect(otpCooldownRemainingMs(null, now)).toBe(0);
  });
});

describe('misc helpers', () => {
  it('escapes HTML so recipient-supplied names cannot inject markup into emails', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>"&\'')).toBe('&lt;img src=x onerror=alert(1)&gt;&quot;&amp;&#39;');
  });
  it('validates emails', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('a b@c.co')).toBe(false);
    expect(isValidEmail('plain')).toBe(false);
  });
  it('detects expiry', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    expect(isExpired('2026-12-16T00:00:00Z', now)).toBe(true);
    expect(isExpired('2026-12-18T00:00:00Z', now)).toBe(false);
    expect(isExpired(null, now)).toBe(false);
  });
  it('builds ?go= links that survive fragment-stripping mail clients', () => {
    expect(buildSigningLink('https://admin.example.com/', 'tok_en-1')).toBe('https://admin.example.com/?go=/signudoc-sign/tok_en-1');
  });
  it('takes the first forwarded IP', () => {
    const h = { get: (n: string) => (n === 'x-forwarded-for' ? '203.0.113.5, 10.0.0.1' : null) };
    expect(clientIpFrom(h)).toBe('203.0.113.5');
    expect(clientIpFrom({ get: () => null })).toBe('unknown');
  });
  it('masks emails', () => {
    expect(maskEmail('alice@example.com')).toBe('a****@example.com');
  });
});
