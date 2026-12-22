import crypto from 'node:crypto';
import type { RemoteRunCallbackPayload } from './types.js';

export const CALLBACK_SIGNATURE_HEADER = 'X-SlopWatcher-Signature';

/**
 * Returns the lowercase hex HMAC-SHA256 digest of the serialized JSON body.
 */
export function signCallbackPayload(bodyJson: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(bodyJson, 'utf8').digest('hex');
}

export function buildSignatureHeader(bodyJson: string, secret: string): string {
  return `sha256=${signCallbackPayload(bodyJson, secret)}`;
}

/**
 * Constant-time HMAC-SHA256 verification helper exported for tests and Forge consumers.
 */
export function verifyCallbackSignature(
  bodyJson: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  const trimmed = signatureHeader.trim();
  const providedHex = trimmed.startsWith('sha256=') ? trimmed.slice('sha256='.length) : trimmed;
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }
  const expectedHex = signCallbackPayload(bodyJson, secret);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export interface SendCallbackOptions {
  url: string;
  payload: RemoteRunCallbackPayload;
  secret: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface SendCallbackResult {
  ok: boolean;
  status: number | null;
  error?: string;
}

export async function sendSignedCallback(
  options: SendCallbackOptions
): Promise<SendCallbackResult> {
  const fetchImpl = options.fetchFn ?? fetch;
  const bodyJson = JSON.stringify(options.payload);
  const signatureHeader = buildSignatureHeader(bodyJson, options.secret);

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 15_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(options.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [CALLBACK_SIGNATURE_HEADER]: signatureHeader,
      },
      body: bodyJson,
      signal: controller.signal,
    });

    return {
      ok: response.ok,
      status: response.status,
      error: response.ok ? undefined : `Callback HTTP ${response.status}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Callback delivery failed';
    return {
      ok: false,
      status: null,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
