/** Pure helpers that translate between UI request drafts and backend payloads. */

import {
  MASK,
  type AuthConfig,
  type BodyType,
  type EndpointDetail,
  type HistoryDetail,
  type KeyValue,
  type RequestPayload,
  type SavedRequest,
} from "./api";

export interface RequestDraft {
  name: string;
  method: string;
  /** Base URL without its query string; query rows are kept separately. */
  url: string;
  headers: KeyValue[];
  query: KeyValue[];
  body: string;
  bodyType: BodyType;
  auth: AuthConfig;
}

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export function emptyAuth(): AuthConfig {
  return {
    type: "none",
    token: "",
    username: "",
    password: "",
    api_key_name: "X-API-Key",
    api_key_value: "",
    api_key_in: "header",
  };
}

export function normaliseAuth(raw: Partial<AuthConfig> | null | undefined): AuthConfig {
  const base = emptyAuth();
  if (!raw || typeof raw !== "object") return base;
  const type = (raw.type || "none") as AuthConfig["type"];
  return {
    type: ["none", "bearer", "basic", "api_key"].includes(type) ? type : "none",
    token: raw.token ?? "",
    username: raw.username ?? "",
    password: raw.password ?? "",
    api_key_name: raw.api_key_name || base.api_key_name,
    api_key_value: raw.api_key_value ?? "",
    api_key_in: raw.api_key_in === "query" ? "query" : "header",
  };
}

export function splitUrlQuery(url: string): { base: string; query: KeyValue[] } {
  const raw = (url || "").trim();
  const hashIndex = raw.indexOf("#");
  const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const questionIndex = withoutHash.indexOf("?");
  if (questionIndex < 0) return { base: withoutHash, query: [] };
  const base = withoutHash.slice(0, questionIndex);
  const query: KeyValue[] = [];
  for (const pair of withoutHash.slice(questionIndex + 1).split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    const rawValue = eq >= 0 ? pair.slice(eq + 1) : "";
    query.push({ key: safeDecode(rawKey), value: safeDecode(rawValue), enabled: true });
  }
  return { base, query };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

export function cleanRows(rows: KeyValue[] | null | undefined): KeyValue[] {
  return (rows || [])
    .filter((row) => (row.key || "").trim() !== "")
    .map((row) => ({
      key: row.key,
      value: row.value ?? "",
      enabled: row.enabled !== false,
      ...(row.masked || (row.value || "").includes(MASK) ? { masked: true } : {}),
    }));
}

/** Turn a UI draft into the exact RequestSpec payload the backend expects. */
export function toRequestPayload(draft: RequestDraft): RequestPayload {
  const hasBody = draft.body.trim() !== "" && draft.bodyType !== "none";
  return {
    name: draft.name.trim(),
    method: draft.method.toUpperCase(),
    url: draft.url.trim(),
    headers: cleanRows(draft.headers),
    query: cleanRows(draft.query),
    body: hasBody ? draft.body : "",
    body_type: hasBody ? draft.bodyType : "none",
    auth: draft.auth,
  };
}

/** True when a draft holds the masked placeholder instead of a real secret. */
export function hasMaskedValues(draft: Pick<RequestDraft, "headers" | "query" | "body">): boolean {
  if ((draft.headers || []).some((row) => (row.value || "").includes(MASK) || row.key.toLowerCase() === "authorization")) {
    // Only flag Authorization when its value actually looks masked.
    if ((draft.headers || []).some((row) => (row.value || "").includes(MASK))) return true;
  }
  if ((draft.query || []).some((row) => (row.value || "").includes(MASK))) return true;
  if ((draft.body || "").includes(MASK)) return true;
  return false;
}

export function draftFromEndpoint(detail: EndpointDetail): RequestDraft {
  const split = splitUrlQuery(detail.url);
  // Prefer the structured query rows, but only when they still match the URL.
  const query = detail.query && detail.query.length > 0 ? cleanRows(detail.query) : split.query;
  return {
    name: detail.summary || `${detail.method} ${detail.path}`,
    method: detail.method,
    url: split.base,
    headers: cleanRows(detail.headers),
    query,
    body: detail.body || "",
    bodyType: (detail.body_type || "none") as BodyType,
    auth: emptyAuth(),
  };
}

export function draftFromSaved(saved: SavedRequest): RequestDraft {
  const split = splitUrlQuery(saved.url);
  const query = saved.query && saved.query.length > 0 ? cleanRows(saved.query) : split.query;
  return {
    name: saved.name,
    method: saved.method,
    url: split.base,
    headers: cleanRows(saved.headers),
    query: query.map((row) => ({ ...row, masked: row.masked || (row.value || "").includes(MASK) })),
    body: saved.body || "",
    bodyType: (saved.body_type || "none") as BodyType,
    auth: normaliseAuth(saved.auth),
  };
}

export function draftFromHistory(entry: HistoryDetail): RequestDraft {
  const snapshot = entry.request || {};
  const split = splitUrlQuery(entry.url);
  const query = snapshot.query && snapshot.query.length > 0 ? cleanRows(snapshot.query) : split.query;
  return {
    name: "",
    method: entry.method,
    url: split.base,
    headers: cleanRows(snapshot.headers),
    query,
    body: snapshot.body || "",
    bodyType: (snapshot.body_type || (snapshot.body ? "raw" : "none")) as BodyType,
    auth: normaliseAuth(snapshot.auth),
  };
}

export function emptyDraft(): RequestDraft {
  return {
    name: "",
    method: "GET",
    url: "",
    headers: [],
    query: [],
    body: "",
    bodyType: "none",
    auth: emptyAuth(),
  };
}

/** The URL that will actually be requested (base + enabled query rows). */
export function previewUrl(draft: Pick<RequestDraft, "url" | "query">): string {
  const pairs = cleanRows(draft.query)
    .filter((row) => row.enabled !== false)
    .map((row) => `${encodeURIComponent(row.key)}=${encodeURIComponent(row.value)}`);
  const base = (draft.url || "").trim();
  if (!pairs.length) return base;
  return `${base}${base.includes("?") ? "&" : "?"}${pairs.join("&")}`;
}

export function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** EndpointRequest → RequestPayload for code generation / cURL export. */
export function payloadFromEndpoint(detail: EndpointDetail): RequestPayload {
  const draft = draftFromEndpoint(detail);
  return toRequestPayload(draft);
}

export function payloadFromSaved(saved: SavedRequest): RequestPayload {
  const draft = draftFromSaved(saved);
  return toRequestPayload({ ...draft, name: saved.name });
}
