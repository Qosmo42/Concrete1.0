import type {
  ConsoleErrorEntry,
  NetworkErrorEntry,
  UserStep
} from "../types/bugReport.js";

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "auth",
  "apikey",
  "api_key",
  "key",
  "secret",
  "password",
  "passwd",
  "code",
  "session",
  "sid"
]);

export type RuntimeMessage =
  | { type: "RECORD_STEP"; payload: UserStep }
  | { type: "RECORD_CONSOLE_ERROR"; payload: ConsoleErrorEntry }
  | { type: "RECORD_NETWORK_ERROR"; payload: NetworkErrorEntry }
  | { type: "GET_SESSION_DATA" }
  | { type: "CLEAR_SESSION_DATA" };

/**
 * Redacts credentials and sensitive query parameters from a URL.
 */
export function redactUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username) parsed.username = "REDACTED";
    if (parsed.password) parsed.password = "REDACTED";

    for (const [key] of parsed.searchParams) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, "REDACTED");
      }
    }
    return parsed.toString();
  } catch {
    return redactText(rawUrl);
  }
}

/**
 * Masks common secrets (Bearer tokens, JWTs, emails) in free-form strings.
 */
export function redactText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
}

export function sanitizeStep(step: UserStep): UserStep {
  return {
    timestamp: step.timestamp,
    type: step.type,
    selector: step.selector ? redactText(step.selector).slice(0, 120) : undefined,
    label: step.label ? redactText(step.label).slice(0, 60) : undefined,
    url: redactUrl(step.url)
  };
}

export function sanitizeConsoleError(entry: ConsoleErrorEntry): ConsoleErrorEntry {
  return {
    timestamp: entry.timestamp,
    message: redactText(entry.message).slice(0, 500),
    source: entry.source ? redactUrl(entry.source) : undefined
  };
}

export function sanitizeNetworkError(entry: NetworkErrorEntry): NetworkErrorEntry {
  return {
    timestamp: entry.timestamp,
    method: entry.method.toUpperCase().slice(0, 16),
    url: redactUrl(entry.url),
    status: Number.isFinite(entry.status) ? entry.status : 0,
    durationMs: Number.isFinite(entry.durationMs) ? Math.max(0, Math.round(entry.durationMs)) : 0
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Validates runtime messages before processing them in the service worker.
 */
export function isValidRuntimeMessage(message: unknown): message is RuntimeMessage {
  if (!isObject(message) || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "GET_SESSION_DATA" || message.type === "CLEAR_SESSION_DATA") {
    return true;
  }

  if (message.type === "RECORD_STEP" && isObject(message.payload)) {
    const p = message.payload;
    return (
      typeof p.timestamp === "string" &&
      (p.type === "click" || p.type === "input" || p.type === "navigation") &&
      typeof p.url === "string"
    );
  }

  if (message.type === "RECORD_CONSOLE_ERROR" && isObject(message.payload)) {
    const p = message.payload;
    return typeof p.timestamp === "string" && typeof p.message === "string";
  }

  if (message.type === "RECORD_NETWORK_ERROR" && isObject(message.payload)) {
    const p = message.payload;
    return (
      typeof p.timestamp === "string" &&
      typeof p.method === "string" &&
      typeof p.url === "string" &&
      typeof p.status === "number" &&
      typeof p.durationMs === "number"
    );
  }

  return false;
}
