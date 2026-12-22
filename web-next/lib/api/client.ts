// Fog Mode API client with a built-in fallback to embedded fixtures.
//
// Real endpoints are used when the API answers `GET /api/meta` and
// `GET /api/demo` with JSON. Otherwise (no backend, static host answering
// /api/* with HTML, CORS/network failure, timeout) the app switches to
// the deterministic mock layer in ./mock.ts so every preset stays demoable.
// Client-only module: never import it from a server component.

import type {
  ApiErrorBody,
  BackendKind,
  CreateTripInput,
  CreateTripResponse,
  Decision,
  DemoPreset,
  DemoResponse,
  MetaResponse,
  OpenedTrip,
  ReplayResponse,
  TimelineEvent,
  TripInfo,
  TripResponse,
} from "../types";
import { ApiError, UnavailableError } from "./errors";
import { createMockTrip, getMockDemo, getMockMeta, getMockScenario } from "./mock";

// NEXT_PUBLIC_API_BASE is inlined at build time; empty means same-origin /api/*.
const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").trim().replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 4000;

let backend: BackendKind = "mock";
let uidCounter = 0;

function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}

export function getBackend(): BackendKind {
  return backend;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/* ---------- low-level fetch ---------- */

async function fetchJson<T>(path: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.body != null ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new UnavailableError("Could not reach the Fog Mode API");
  } finally {
    window.clearTimeout(timer);
  }

  let text = "";
  try {
    text = await response.text();
  } catch {
    throw new UnavailableError("Could not read the Fog Mode API response");
  }

  let data: unknown = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      // Static hosts (and the Next dev server) answer unknown paths with HTML (200, text/html).
      throw new UnavailableError("Fog Mode API returned a non-JSON response");
    }
  }

  if (!response.ok) {
    const body: Partial<ApiErrorBody> = isRecord(data) ? (data as Partial<ApiErrorBody>) : {};
    const code = typeof body.code === "string" && body.code ? body.code : `HTTP_${response.status}`;
    const message =
      typeof body.message === "string" && body.message ? body.message : `Request failed (${response.status})`;
    const errorBody: ApiErrorBody = { code, message };
    if (typeof body.field === "string" && body.field) errorBody.field = body.field;
    throw new ApiError(response.status, errorBody);
  }

  return data as T;
}

/* ---------- shallow validation / normalisation ---------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDecisionLike(value: unknown): value is Decision {
  return (
    isRecord(value) &&
    typeof value.state === "string" &&
    typeof value.pMake === "number" &&
    typeof value.slackSec === "number" &&
    isRecord(value.provenance)
  );
}

function normalizePreset(raw: unknown): DemoPreset | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || raw.id === "") return null;
  const preset: DemoPreset = {
    id: raw.id,
    title: typeof raw.title === "string" && raw.title ? raw.title : raw.id,
    blurb: typeof raw.blurb === "string" ? raw.blurb : "",
  };
  if (typeof raw.tripId === "string" && raw.tripId) preset.tripId = raw.tripId;
  if (typeof raw.token === "string" && raw.token) preset.token = raw.token;
  if (typeof raw.dataAgeHint === "string" && raw.dataAgeHint) preset.dataAgeHint = raw.dataAgeHint;
  if (typeof raw.tag === "string" && raw.tag) preset.tag = raw.tag;
  return preset;
}

function normalizeMeta(raw: unknown): MetaResponse {
  if (!isRecord(raw) || !Array.isArray(raw.presets) || !Array.isArray(raw.honesty)) {
    throw new UnavailableError("Unexpected /api/meta response");
  }
  const presets = raw.presets.map(normalizePreset).filter((preset): preset is DemoPreset => preset !== null);
  if (presets.length === 0 && raw.honesty.length === 0) {
    throw new UnavailableError("Empty /api/meta response");
  }
  return {
    region: typeof raw.region === "string" && raw.region ? raw.region : "ap-south-1",
    fogSeason: typeof raw.fogSeason === "string" && raw.fogSeason ? raw.fogSeason : "Dec 1 – Feb 28",
    presets: presets.map(({ id, title, blurb }) => ({ id, title, blurb })),
    honesty: Array.isArray(raw.honesty) ? (raw.honesty as MetaResponse["honesty"]) : [],
  };
}

function normalizeDemo(raw: unknown, meta: MetaResponse): DemoResponse {
  if (!isRecord(raw) || !Array.isArray(raw.presets)) {
    throw new UnavailableError("Unexpected /api/demo response");
  }
  const presets = raw.presets.map(normalizePreset).filter((preset): preset is DemoPreset => preset !== null);
  return {
    presets,
    honesty: Array.isArray(raw.honesty) ? (raw.honesty as DemoResponse["honesty"]) : meta.honesty,
  };
}

/* ---------- lifecycle ---------- */

export interface BootstrapResult {
  meta: MetaResponse;
  demo: DemoResponse;
  backend: BackendKind;
}

/**
 * Loads /api/meta and /api/demo. If either fails, both come from the embedded
 * fixtures so the honesty table and preset list never mix sources.
 */
export async function bootstrap(): Promise<BootstrapResult> {
  try {
    const [metaRaw, demoRaw] = await Promise.all([
      fetchJson<unknown>("/api/meta", {}, PROBE_TIMEOUT_MS),
      fetchJson<unknown>("/api/demo", {}, PROBE_TIMEOUT_MS),
    ]);
    const meta = normalizeMeta(metaRaw);
    const demo = normalizeDemo(demoRaw, meta);
    backend = "api";
    return { meta, demo, backend };
  } catch {
    backend = "mock";
    return { meta: getMockMeta(), demo: getMockDemo(), backend: "mock" };
  }
}

/* ---------- opening trips ---------- */

function openMockTripInternal(scenarioId: string, presetTitle?: string, note?: string): OpenedTrip {
  const scenario = getMockScenario(scenarioId) ?? getMockScenario("fog-morning-ndls");
  if (!scenario) throw new Error("No embedded mock scenarios are available");
  const ticks = scenario.timeline.map((event) => event.decision);
  const opened: OpenedTrip = {
    uid: nextUid(`mock-${scenario.id}`),
    id: `mock:${scenario.id}`,
    token: "",
    title: presetTitle ?? scenario.title,
    scenarioId: scenario.id,
    backend: "mock",
    createdLive: false,
    ticks,
    tickAt: scenario.timeline.map((event) => event.atSec),
    trip: ticks[ticks.length - 1]?.trip ?? null,
  };
  if (note) opened.note = note;
  return opened;
}

/** Opens an embedded scenario directly (used for fallback and offline demo). */
export function openMockScenario(scenarioId: string, note?: string): OpenedTrip {
  return openMockTripInternal(scenarioId, undefined, note);
}

function openedFromApi(input: {
  id: string;
  token: string;
  title: string;
  scenarioId: string;
  createdLive: boolean;
  trip?: TripInfo;
  timeline: TimelineEvent[];
  latest: Decision;
}): OpenedTrip {
  const events = input.timeline
    .filter((event) => event && isDecisionLike(event.decision))
    .slice()
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  let ticks = events.map((event) => event.decision);
  const tickAt: Array<number | null> = events.map((event) => (typeof event.atSec === "number" ? event.atSec : null));

  if (ticks.length === 0) {
    ticks = [input.latest];
    tickAt.push(null);
  } else if (JSON.stringify(ticks[ticks.length - 1]) !== JSON.stringify(input.latest)) {
    // Timeline can lag the latest decision; keep the newest snapshot as the last tick.
    ticks.push(input.latest);
    tickAt.push(null);
  }

  return {
    uid: nextUid(`api-${input.scenarioId}`),
    id: input.id,
    token: input.token,
    title: input.title,
    scenarioId: input.scenarioId,
    backend: "api",
    createdLive: input.createdLive,
    ticks,
    tickAt,
    trip: input.trip ?? input.latest.trip ?? null,
  };
}

async function apiGetTrip(id: string, token: string): Promise<TripResponse> {
  const raw = await fetchJson<unknown>(
    `/api/trips/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`
  );
  if (isRecord(raw)) {
    if (isRecord(raw.decision) && isDecisionLike(raw.decision)) {
      const trip = isRecord(raw.trip) ? (raw.trip as unknown as TripInfo) : undefined;
      return { trip, decision: raw.decision };
    }
    if (isDecisionLike(raw)) {
      return { trip: isRecord(raw.trip) ? (raw.trip as unknown as TripInfo) : undefined, decision: raw };
    }
    if (isRecord(raw.trip) && isDecisionLike(raw.trip)) {
      return { trip: raw.trip as unknown as TripInfo, decision: raw.trip };
    }
  }
  throw new UnavailableError("Unexpected /api/trips response");
}

async function fetchTimelineSafe(id: string, token: string): Promise<TimelineEvent[]> {
  try {
    const raw = await fetchJson<unknown>(
      `/api/trips/${encodeURIComponent(id)}/timeline?token=${encodeURIComponent(token)}`
    );
    if (isRecord(raw) && Array.isArray(raw.events)) {
      return (raw.events as TimelineEvent[]).filter((event) => event && isDecisionLike(event.decision));
    }
    return [];
  } catch {
    return [];
  }
}

function openEmbeddedFallback(preset: DemoPreset, note: string): OpenedTrip {
  const match = getMockScenario(preset.id);
  if (match) return openMockTripInternal(match.id, preset.title, note);
  return openMockTripInternal("fog-morning-ndls", undefined, `${preset.title}: ${note}`);
}

/**
 * Opens a preset. On the real API this fetches the trip's latest decision and
 * timeline; any failure (or a preset without a trip attached) falls back to
 * the embedded fixtures so presets stay demoable offline.
 */
export async function openPreset(preset: DemoPreset): Promise<OpenedTrip> {
  if (backend !== "api") return openMockTripInternal(preset.id, preset.title);

  if (!preset.tripId || !preset.token) {
    return openEmbeddedFallback(preset, "The API preset has no trip attached — showing an embedded replay.");
  }

  try {
    const [tripRes, events] = await Promise.all([
      apiGetTrip(preset.tripId, preset.token),
      fetchTimelineSafe(preset.tripId, preset.token),
    ]);
    return openedFromApi({
      id: preset.tripId,
      token: preset.token,
      title: preset.title,
      scenarioId: preset.id,
      createdLive: false,
      trip: tripRes.trip,
      timeline: events,
      latest: tripRes.decision,
    });
  } catch {
    return openEmbeddedFallback(preset, "Couldn't load this preset from the API — showing an embedded replay.");
  }
}

/* ---------- creating / cancelling trips ---------- */

/**
 * POST /api/trips. In demo mode this still runs 422 validation (so inline
 * field errors can be demonstrated) and then reports DEMO_MODE.
 */
export async function createTrip(input: CreateTripInput): Promise<CreateTripResponse> {
  if (backend !== "api") {
    // Always throws: ApiError 422 for invalid input, ApiError DEMO_MODE otherwise.
    createMockTrip(input);
  }
  try {
    const raw = await fetchJson<unknown>("/api/trips", { method: "POST", body: JSON.stringify(input) });
    if (isRecord(raw) && typeof raw.id === "string" && typeof raw.token === "string") {
      return { id: raw.id, token: raw.token };
    }
    throw new UnavailableError("Unexpected POST /api/trips response");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, {
      code: "API_UNREACHABLE",
      message: "Could not reach the Fog Mode API. The presets still work offline.",
    });
  }
}

/** Loads a freshly created live trip (latest decision + timeline if present). */
export async function openCreatedTrip(created: CreateTripResponse, title: string): Promise<OpenedTrip> {
  const tripRes = await apiGetTrip(created.id, created.token);
  const events = await fetchTimelineSafe(created.id, created.token);
  return openedFromApi({
    id: created.id,
    token: created.token,
    title,
    scenarioId: "created",
    createdLive: true,
    trip: tripRes.trip,
    timeline: events,
    latest: tripRes.decision,
  });
}

/** DELETE /api/trips/{id}. Best-effort; returns whether the API confirmed it. */
export async function cancelTrip(id: string, token: string): Promise<boolean> {
  if (backend !== "api") return false;
  try {
    const response = await fetch(apiUrl(`/api/trips/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`), {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    return response.ok;
  } catch {
    return false;
  }
}

/* ---------- live refresh / replay ---------- */

/** GET /api/trips/{id}/decision. Returns null on any failure (polling is best-effort). */
export async function fetchLatestDecision(id: string, token: string): Promise<Decision | null> {
  if (backend !== "api") return null;
  try {
    const raw = await fetchJson<unknown>(
      `/api/trips/${encodeURIComponent(id)}/decision?token=${encodeURIComponent(token)}`
    );
    if (isDecisionLike(raw)) return raw;
    if (isRecord(raw) && isDecisionLike(raw.decision)) return raw.decision;
    return null;
  } catch {
    return null;
  }
}

/** POST /api/trips/{id}/replay. Best-effort: local playback continues even if this fails. */
export async function requestReplay(
  id: string,
  token: string,
  body: { scenario: string; speed: number }
): Promise<ReplayResponse | null> {
  if (backend !== "api" || !id) return null;
  try {
    const raw = await fetchJson<unknown>(
      `/api/trips/${encodeURIComponent(id)}/replay?token=${encodeURIComponent(token)}`,
      { method: "POST", body: JSON.stringify(body) }
    );
    if (isRecord(raw) && typeof raw.id === "string") {
      return {
        id: raw.id,
        scenario: typeof raw.scenario === "string" ? raw.scenario : body.scenario,
        label: typeof raw.label === "string" ? raw.label : "REPLAY",
      };
    }
    return null;
  } catch {
    return null;
  }
}
