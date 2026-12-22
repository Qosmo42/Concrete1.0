import crypto from 'node:crypto';
import { createForgeSqlExecutor } from '../db/sqlClient';
import type { RemoteRunCallbackPayload } from '../shared/types';
import { createForgeJiraClient } from '../services/jiraClient';
import { createForgeRemoteClient } from '../services/remoteClient';
import { finalizeAgentRunFromRemote, type AppDependencies } from '../services/runService';

export const CALLBACK_SIGNATURE_HEADER = 'X-SlopWatcher-Signature';

export interface WebtriggerRequest {
  body?: string;
  headers?: Record<string, string | string[] | undefined>;
}

export interface WebtriggerResponse {
  statusCode: number;
  headers: Record<string, string[]>;
  body: string;
}

export interface CallbackHandlerOptions {
  secret?: string;
}

function jsonResponse(statusCode: number, payload: Record<string, unknown>): WebtriggerResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': ['application/json'],
    },
    body: JSON.stringify(payload),
  };
}

function getHeaderCaseInsensitive(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      if (Array.isArray(value)) return value[0];
      return value;
    }
  }
  return undefined;
}

/**
 * Constant-time HMAC-SHA256 verification matching `remote/src/callback.ts` (`sha256=<hex>`).
 * Never logs or exposes secret values.
 */
export function verifyCallbackSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string | undefined
): boolean {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }
  const trimmed = signatureHeader.trim();
  const providedHex = trimmed.startsWith('sha256=') ? trimmed.slice('sha256='.length) : trimmed;
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Builds a testable Forge webtrigger handler for signed Forge Remote completion callbacks.
 */
export function createCallbackHandler(
  deps: AppDependencies,
  options: CallbackHandlerOptions = {}
): (req?: WebtriggerRequest) => Promise<WebtriggerResponse> {
  return async (req?: WebtriggerRequest): Promise<WebtriggerResponse> => {
    const rawBody = typeof req?.body === 'string' ? req.body : '';
    const signatureHeader = getHeaderCaseInsensitive(req?.headers, CALLBACK_SIGNATURE_HEADER);
    const secret = options.secret ?? process.env.CALLBACK_HMAC_SECRET;

    if (!secret || !verifyCallbackSignature(rawBody, signatureHeader, secret)) {
      return jsonResponse(401, {
        ok: false,
        error: 'Invalid or missing callback signature.',
      });
    }

    let payload: RemoteRunCallbackPayload;
    try {
      payload = JSON.parse(rawBody) as RemoteRunCallbackPayload;
    } catch {
      return jsonResponse(400, {
        ok: false,
        error: 'Invalid JSON callback payload.',
      });
    }

    const result = await finalizeAgentRunFromRemote(deps, payload);
    if (!result.ok) {
      return jsonResponse(404, {
        ok: false,
        alreadyFinalized: false,
        error: result.error ?? 'Failed to finalize Agent Run.',
      });
    }

    return jsonResponse(200, {
      ok: true,
      alreadyFinalized: result.alreadyFinalized,
      runId: result.run?.id ?? payload.runId,
      status: result.run?.status ?? payload.status,
    });
  };
}

let cachedDefaultHandler: ((req?: WebtriggerRequest) => Promise<WebtriggerResponse>) | null = null;

function getDefaultCallbackHandler() {
  if (!cachedDefaultHandler) {
    const deps: AppDependencies = {
      db: createForgeSqlExecutor(),
      jira: createForgeJiraClient(),
      remoteClient: createForgeRemoteClient(),
    };
    cachedDefaultHandler = createCallbackHandler(deps);
  }
  return cachedDefaultHandler;
}

/**
 * Production Forge webtrigger export.
 */
export async function callbackHandler(req?: WebtriggerRequest): Promise<WebtriggerResponse> {
  return getDefaultCallbackHandler()(req);
}
