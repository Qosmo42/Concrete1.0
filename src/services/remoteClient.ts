import type {
  RemoteJobStatus,
  RemoteRunRequest,
  RemoteRunStartResponse,
} from '../shared/types';

export const REMOTE_ENDPOINT_KEY = 'slopwatcher-remote';

export interface RemoteHealthPayload {
  status: string;
  litellmConfigured: boolean;
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
}

/**
 * Abstraction for invoking the stateless Forge Remote execution service (ADR-0002).
 * Production uses `@forge/api`'s `invokeRemote`; tests inject a deterministic fake.
 */
export interface RemoteClient {
  startRun(request: RemoteRunRequest): Promise<RemoteRunStartResponse>;
  getJobStatus(remoteJobId: string): Promise<RemoteJobStatus>;
  getHealth?: () => Promise<RemoteHealthPayload>;
}

/**
 * Converts a non-OK Forge Remote HTTP response body into a concise, human-readable message.
 * Never leaks raw HTML error documents (such as Squid ERR_CANNOT_FORWARD pages) into the UI.
 */
export function summarizeRemoteError(status: number, text: string, action: string): string {
  const raw = (text ?? '').trim();

  // Check JSON error responses first.
  try {
    const parsed = JSON.parse(raw) as { error?: string; message?: string };
    const jsonMessage = (parsed.error ?? parsed.message ?? '').trim();
    if (jsonMessage) {
      return `Forge Remote ${action} failed (HTTP ${status}): ${jsonMessage.slice(0, 200)}`;
    }
  } catch {
    // Fall through to HTML/text handling.
  }

  // Detect proxy / Squid HTML error pages (e.g. unreachable placeholder URL).
  if (/ERR_CANNOT_FORWARD/i.test(raw)) {
    return `Forge Remote is unreachable (HTTP ${status}: ERR_CANNOT_FORWARD). Configure a deployed Forge Remote URL in manifest.yml or use Direct Gemini live mode.`;
  }

  if (/<!DOCTYPE|<html|<head|<body|<style/i.test(raw)) {
    const titleMatch = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    const detail = title ? `: ${title}` : '';
    return `Forge Remote ${action} failed (HTTP ${status}${detail}). Verify Forge Remote is deployed and reachable.`;
  }

  const stripped = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const capped = stripped.length > 180 ? `${stripped.slice(0, 177)}...` : stripped;
  return capped
    ? `Forge Remote ${action} failed (HTTP ${status}): ${capped}`
    : `Forge Remote ${action} failed (HTTP ${status}).`;
}

async function parseRemoteJson<T>(response: Response, action: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(summarizeRemoteError(response.status, text, action));
  }
  return JSON.parse(text) as T;
}

/**
 * Creates a Forge Remote client backed by `@forge/api` `invokeRemote`.
 * Dynamically imports `@forge/api` so unit tests never trigger Forge runtime initialization.
 */
export function createForgeRemoteClient(remoteKey: string = REMOTE_ENDPOINT_KEY): RemoteClient {
  return {
    async startRun(request: RemoteRunRequest): Promise<RemoteRunStartResponse> {
      const { invokeRemote } = await import('@forge/api');
      const response = await invokeRemote(remoteKey, {
        path: '/api/runs',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });
      return parseRemoteJson<RemoteRunStartResponse>(response as unknown as Response, 'startRun');
    },

    async getJobStatus(remoteJobId: string): Promise<RemoteJobStatus> {
      const { invokeRemote } = await import('@forge/api');
      const encodedId = encodeURIComponent(remoteJobId);
      const response = await invokeRemote(remoteKey, {
        path: `/api/runs/${encodedId}`,
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });
      return parseRemoteJson<RemoteJobStatus>(response as unknown as Response, 'getJobStatus');
    },

    async getHealth(): Promise<RemoteHealthPayload> {
      const { invokeRemote } = await import('@forge/api');
      const response = await invokeRemote(remoteKey, {
        path: '/health',
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });
      return parseRemoteJson<RemoteHealthPayload>(response as unknown as Response, 'getHealth');
    },
  };
}
