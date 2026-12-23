/**
 * Centralised, typed client for the MYRIAD APIXTRACT FastAPI backend.
 *
 * Every function maps 1:1 to a route in backend/api/*.py. Nothing here invents
 * endpoints or reshapes responses: the backend payloads are the source of truth.
 */

export const MASK = "••••••••";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface Health {
  status: string;
  name: string;
  company: string;
  version: string;
  tagline: string;
}

export interface Settings {
  allow_private_network: boolean;
  request_timeout: number;
  max_response_bytes: number;
}

export interface SettingsPatch {
  allow_private_network?: boolean;
  request_timeout?: number;
  max_response_bytes?: number;
  confirm_private_network?: boolean;
}

export interface SettingsResponse {
  settings: Settings;
  changed?: string[];
}

export interface Source {
  id: number;
  kind: string;
  name: string;
  filename: string;
  imported_at: string;
  item_count: number;
  meta: Record<string, unknown>;
}

export interface ImportResult {
  source: Source;
  kind: string;
  imported: number;
  requests: number;
  endpoint_ids: number[];
  hosts: string[];
  warnings: string[];
}

export type ImportKind = "auto" | "har" | "postman" | "openapi" | "curl" | "json";

export interface HistoryItem {
  id: number;
  method: string;
  url: string;
  status_code: number | null;
  duration_ms: number;
  size_bytes: number;
  error: string | null;
  created_at: string;
  ok: boolean;
}

export interface HistoryDetail extends HistoryItem {
  request: {
    headers?: KeyValue[];
    query?: KeyValue[];
    body?: string;
    body_type?: BodyType;
    auth?: Partial<AuthConfig>;
  };
  response_headers: KeyValue[];
  response_body: string;
  response_content_type: string;
}

export interface Dashboard {
  counts: {
    endpoints: number;
    hosts: number;
    saved_endpoints: number;
    imports: number;
    collections: number;
    saved_requests: number;
    history: number;
  };
  has_data: boolean;
  methods: { method: string; count: number }[];
  hosts: { host: string; count: number }[];
  auth_schemes: { scheme: string; count: number }[];
  recent_imports: Source[];
  recent_history: HistoryItem[];
  settings: Settings;
}

export interface KeyValue {
  key: string;
  value: string;
  enabled?: boolean;
  masked?: boolean;
}

export type BodyType = "none" | "json" | "form" | "raw";
export type AuthType = "none" | "bearer" | "basic" | "api_key";

export interface AuthConfig {
  type: AuthType;
  token: string;
  username: string;
  password: string;
  api_key_name: string;
  api_key_value: string;
  api_key_in: "header" | "query";
}

export interface RequestPayload {
  name?: string;
  method: string;
  url: string;
  headers?: KeyValue[];
  query?: KeyValue[];
  body?: string;
  body_type?: BodyType;
  auth?: Partial<AuthConfig>;
}

export interface ExecutionResult {
  method: string;
  url: string;
  status_code: number;
  headers: KeyValue[];
  body: string;
  json_body: unknown;
  content_type: string;
  duration_ms: number;
  size_bytes: number;
  truncated: boolean;
  received_at: string;
  history_id: number | null;
}

export interface ShapeNode {
  type?: string;
  format?: string;
  properties?: Record<string, ShapeNode>;
  items?: ShapeNode;
  required?: string[];
  anyOf?: ShapeNode[];
  nullable?: boolean;
  enum?: unknown[];
  description?: string;
  example?: unknown;
  [key: string]: unknown;
}

export interface AuthInfo {
  scheme: string;
  location: string;
  name: string;
  description: string;
}

export interface EndpointSummary {
  id: number;
  source_id: number;
  source_kind: string | null;
  source_name: string | null;
  host: string;
  method: string;
  path: string;
  url: string;
  summary: string;
  description: string;
  tag: string;
  saved: boolean;
  occurrences: number;
  status_code: number | null;
  response_content_type: string;
  auth_scheme: string;
  has_response: boolean;
  response_size: number;
  created_at: string;
}

export interface EndpointDetail extends EndpointSummary {
  raw_path: string;
  query: KeyValue[];
  headers: KeyValue[];
  body: string;
  body_type: BodyType;
  request_json: unknown;
  response_headers: KeyValue[];
  response_body: string;
  response_json: unknown;
  auth: AuthInfo;
  request_shape: ShapeNode | null;
  response_shape: ShapeNode | null;
}

export interface Facet {
  value: string;
  count: number;
}

export interface EndpointList {
  items: EndpointSummary[];
  total: number;
  limit: number;
  offset: number;
  facets: {
    hosts: Facet[];
    methods: Facet[];
    auth_schemes: Facet[];
  };
}

export interface EndpointQuery {
  search?: string;
  host?: string;
  method?: string;
  auth?: string;
  saved?: boolean;
  source_id?: number;
  tag?: string;
  limit?: number;
  offset?: number;
}

export interface EndpointPatch {
  saved?: boolean;
  summary?: string;
  description?: string;
  tag?: string;
}

export interface Collection {
  id: number;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  request_count: number;
}

export interface SavedRequest {
  id: number;
  collection_id: number;
  name: string;
  method: string;
  url: string;
  headers: KeyValue[];
  query: KeyValue[];
  body: string;
  body_type: BodyType;
  auth: Partial<AuthConfig> & { type?: string };
  created_at: string;
  updated_at: string;
}

export interface CollectionDetail extends Collection {
  requests: SavedRequest[];
}

export interface SavedRequestInput extends RequestPayload {
  name: string;
  from_endpoint_id?: number;
}

export interface DocsInput {
  title: string;
  version: string;
  description?: string;
  format: "openapi" | "markdown";
  host?: string | null;
  endpoint_ids?: number[] | null;
}

export interface DocsResult {
  format: "openapi" | "markdown";
  filename: string;
  content: string;
  endpoint_count: number;
  warnings: string[];
}

export type CodeLanguage = "javascript" | "typescript" | "python" | "curl";

export interface CodegenInput {
  language: CodeLanguage;
  name: string;
  mode: "snippet" | "client";
  requests: RequestPayload[];
}

export interface CodegenResult {
  language: CodeLanguage;
  mode: "snippet" | "client";
  filename: string;
  content: string;
}

export type DiffKind = "added" | "removed" | "changed" | "type_changed";

export interface DiffEntry {
  path: string;
  kind: DiffKind;
  left: unknown;
  right: unknown;
}

export interface CompareResult {
  mode: "json" | "text";
  identical: boolean;
  diffs: DiffEntry[];
  truncated: boolean;
  summary: {
    total: number;
    added: number;
    removed: number;
    changed: number;
    type_changed: number;
  };
  left_type: string;
  right_type: string;
  unified_diff: string;
  note?: string;
}

export interface ReaStatus {
  available: boolean;
  command: string;
  command_path: string;
  configured_by_env: boolean;
  rea_repo: string;
  rae_repo: string;
  notes: string;
}

export interface ReaExportResult {
  directory: string;
  files: string[];
  entries: number;
  har: Record<string, unknown>;
  manifest: Record<string, unknown>;
}

/* -------------------------------------------------------------------------- */
/* Error handling                                                             */
/* -------------------------------------------------------------------------- */

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(message: string, options: { code?: string; status?: number; details?: unknown } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = options.code ?? "error";
    this.status = options.status ?? 0;
    this.details = options.details;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/* -------------------------------------------------------------------------- */
/* Core request helper                                                        */
/* -------------------------------------------------------------------------- */

const API_BASE = "";

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, signal } = options;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError("Cannot reach the APIXTRACT backend. Is the API server running?", {
      code: "network_error",
      status: 0,
    });
  }

  const contentType = response.headers.get("content-type") || "";
  let payload: unknown = null;
  if (contentType.includes("json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  } else {
    try {
      payload = await response.text();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = payload as { error?: { code?: string; message?: string; details?: unknown } } | null;
    const error = envelope && typeof envelope === "object" ? envelope.error : undefined;
    if (error && typeof error === "object" && typeof error.message === "string") {
      throw new ApiError(error.message, {
        code: error.code || "error",
        status: response.status,
        details: error.details,
      });
    }
    if (response.status === 404) {
      throw new ApiError("The requested resource was not found.", { code: "not_found", status: 404 });
    }
    throw new ApiError(`Request failed with HTTP ${response.status}.`, {
      code: "http_error",
      status: response.status,
    });
  }

  return payload as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

export const api = {
  /* System ---------------------------------------------------------------- */
  health: (signal?: AbortSignal) => request<Health>("/api/health", { signal }),
  dashboard: (signal?: AbortSignal) => request<Dashboard>("/api/dashboard", { signal }),
  getSettings: (signal?: AbortSignal) => request<SettingsResponse>("/api/settings", { signal }),
  updateSettings: (patch: SettingsPatch) =>
    request<SettingsResponse>("/api/settings", { method: "PUT", body: patch }),

  /* Imports --------------------------------------------------------------- */
  listImports: (signal?: AbortSignal) => request<{ items: Source[] }>("/api/imports", { signal }),
  createImport: (payload: { kind: ImportKind; filename: string; content: string }) =>
    request<ImportResult>("/api/imports", { method: "POST", body: payload }),
  deleteImport: (sourceId: number) =>
    request<{ deleted_source: number; deleted_endpoints: number }>(`/api/imports/${sourceId}`, {
      method: "DELETE",
    }),

  /* Endpoints ------------------------------------------------------------- */
  listEndpoints: (query: EndpointQuery = {}, signal?: AbortSignal) =>
    request<EndpointList>(`/api/endpoints${buildQuery({ ...query })}`, { signal }),
  getEndpoint: (endpointId: number, signal?: AbortSignal) =>
    request<EndpointDetail>(`/api/endpoints/${endpointId}`, { signal }),
  patchEndpoint: (endpointId: number, patch: EndpointPatch) =>
    request<EndpointDetail>(`/api/endpoints/${endpointId}`, { method: "PATCH", body: patch }),
  deleteEndpoint: (endpointId: number) =>
    request<{ deleted: number }>(`/api/endpoints/${endpointId}`, { method: "DELETE" }),

  /* Request execution & history -------------------------------------------- */
  executeRequest: (spec: RequestPayload) =>
    request<ExecutionResult>("/api/requests/execute", { method: "POST", body: spec }),
  listHistory: (limit = 50, offset = 0, signal?: AbortSignal) =>
    request<{ items: HistoryItem[]; total: number; limit: number; offset: number }>(
      `/api/history${buildQuery({ limit, offset })}`,
      { signal },
    ),
  getHistory: (historyId: number, signal?: AbortSignal) =>
    request<HistoryDetail>(`/api/history/${historyId}`, { signal }),
  deleteHistory: (historyId: number) =>
    request<{ deleted: number }>(`/api/history/${historyId}`, { method: "DELETE" }),
  clearHistory: () => request<{ deleted: number }>("/api/history", { method: "DELETE" }),

  /* Collections ------------------------------------------------------------ */
  listCollections: (signal?: AbortSignal) =>
    request<{ items: Collection[] }>("/api/collections", { signal }),
  createCollection: (payload: { name: string; description?: string }) =>
    request<Collection>("/api/collections", { method: "POST", body: payload }),
  getCollection: (collectionId: number, signal?: AbortSignal) =>
    request<CollectionDetail>(`/api/collections/${collectionId}`, { signal }),
  patchCollection: (collectionId: number, payload: { name?: string; description?: string }) =>
    request<Collection>(`/api/collections/${collectionId}`, { method: "PATCH", body: payload }),
  deleteCollection: (collectionId: number) =>
    request<{ deleted: number }>(`/api/collections/${collectionId}`, { method: "DELETE" }),
  addSavedRequest: (collectionId: number, payload: SavedRequestInput) =>
    request<SavedRequest>(`/api/collections/${collectionId}/requests`, { method: "POST", body: payload }),
  updateSavedRequest: (collectionId: number, requestId: number, payload: SavedRequestInput) =>
    request<SavedRequest>(`/api/collections/${collectionId}/requests/${requestId}`, {
      method: "PUT",
      body: payload,
    }),
  deleteSavedRequest: (collectionId: number, requestId: number) =>
    request<{ deleted: number }>(`/api/collections/${collectionId}/requests/${requestId}`, {
      method: "DELETE",
    }),

  /* Generators -------------------------------------------------------------- */
  generateDocs: (payload: DocsInput) =>
    request<DocsResult>("/api/docs/generate", { method: "POST", body: payload }),
  generateCode: (payload: CodegenInput) =>
    request<CodegenResult>("/api/codegen", { method: "POST", body: payload }),
  compare: (payload: { left: string; right: string }) =>
    request<CompareResult>("/api/compare", { method: "POST", body: payload }),

  /* REA integration --------------------------------------------------------- */
  reaStatus: (signal?: AbortSignal) => request<ReaStatus>("/api/rea/status", { signal }),
  reaExport: (payload: { host?: string | null; endpoint_ids?: number[] | null } = {}) =>
    request<ReaExportResult>("/api/rea/export", { method: "POST", body: payload }),
};
