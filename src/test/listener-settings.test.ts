// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), deliver: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("@/lib/mickeynotes-delivery.server", () => ({ deliverStoredVoiceNote: mock.deliver }));
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { handleListenerSettings, type ListenerSettingsAction } from "@/lib/listener-settings.server";
import { createNarration } from "@/lib/generation.server";
import { saveWorkerPreference } from "@/lib/worker-settings.server";
import { saveProfilePreferences } from "@/lib/profile.server";
import { createEpisodeInput, createLimits, createPrivacyChoices, createStations } from "@/lib/generation";
import { profilePreferencesInput } from "@/lib/profile";
import { workerPreloadChoices, workerStatusText } from "@/lib/worker-settings";
import { voiceDeliveryMessage } from "@/lib/voice-notes";
import { stations } from "@/lib/radio";
import { spanishLevels } from "@/lib/station-programs";

const owner = "00000000-0000-4000-8000-000000000001", stranger = "00000000-0000-4000-8000-000000000002", device = "00000000-0000-4000-8000-000000000003";
const NOTE = "00000000-0000-4000-8000-00000000000a", SENT = "00000000-0000-4000-8000-00000000000b", FOREIGN = "00000000-0000-4000-8000-00000000000f", EPISODE = "00000000-0000-4000-8000-0000000000e1", REQUEST = "00000000-0000-4000-8000-0000000000aa";
const token = `rml_${"a".repeat(64)}`, base = "http://localhost:8080/api/public/listener/v1/";
function req(method = "GET", body?: unknown, auth = true, query = "") {
  return new Request(base + "x" + query, { method, headers: { ...(auth ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
type Row = Record<string, unknown>;
type Call = { table: string; op: string; filters: Row; payload: unknown; single: boolean; limit: number | null };
let calls: Call[], tables: Record<string, Row[]>, rpcCalls: { name: string; args: unknown }[], rpcErrors: Record<string, { code?: string; message: string }>, failing: string[];
function respond(c: Call) {
  if (failing.includes(`${c.table}:${c.op}`)) return { data: null, error: { message: "unavailable" } };
  const rows = (tables[c.table] ?? []).filter(r => Object.entries(c.filters).every(([k, v]) => r[k] === v));
  if (c.op === "update") { for (const r of rows) Object.assign(r, c.payload); return { data: null, error: null }; }
  const picked = c.limit ? rows.slice(0, c.limit) : rows;
  return { data: c.single ? picked[0] ?? null : picked, error: null };
}
function from(table: string) {
  const c: Call = { table, op: "select", filters: {}, payload: null, single: false, limit: null }; calls.push(c);
  const q: Record<string, unknown> = {
    select: () => q, update: (payload: unknown) => { c.op = "update"; c.payload = payload; return q; },
    eq: (k: string, v: unknown) => { c.filters[k] = v; return q; }, is: (k: string, v: unknown) => { c.filters[k] = v; return q; },
    order: () => q, limit: (n: number) => { c.limit = n; return q; },
    maybeSingle: () => { c.single = true; return q; }, single: () => { c.single = true; return q; },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(respond(c)).then(resolve),
  };
  return q;
}
const writes = () => calls.filter(c => c.op !== "select");
const rpc = (name: string) => rpcCalls.filter(c => c.name === name);
const note = (id: string, extra: Row = {}) => ({ id, user_id: owner, created_at: "2026-12-20T10:00:00Z", transcript: `Note ${id.slice(-1)}`, delivery_status: "pending", last_delivery_error: null, delivery_lease_until: null, revoked_at: null, ...extra });
const script = { title: "  A walk idea ", script: "This is a script that is long enough to be spoken aloud.", station_id: "curiosity", privacy: "personal" };
const db = mock as unknown as SupabaseClient<Database>;

beforeEach(() => {
  vi.clearAllMocks(); calls = []; rpcCalls = []; rpcErrors = {}; failing = [];
  tables = {
    profiles: [
      { id: owner, display_name: "Mickey", interests: "History", spanish_level: "elementary", worker_paused: false, worker_preload_count: 3 },
      { id: stranger, display_name: "Someone else", interests: "Secret", spanish_level: "advanced", worker_paused: true, worker_preload_count: 9 },
    ],
    worker_tokens: [{ id: "t1", user_id: owner, revoked_at: null, last_seen_at: "2026-12-20T09:00:00Z", token_hash: "do-not-return" }, { id: "t2", user_id: stranger, revoked_at: null, last_seen_at: "2026-01-01T00:00:00Z", token_hash: "stranger" }],
    voice_note_drafts: [note(NOTE), note(SENT, { delivery_status: "sent" }), note(FOREIGN, { user_id: stranger, transcript: "Stranger's note" })],
  };
  mock.from.mockImplementation(from);
  mock.rpc.mockImplementation(async (name: string, args: unknown) => {
    rpcCalls.push({ name, args });
    if (rpcErrors[name]) return { data: null, error: rpcErrors[name] };
    return { data: name === "listener_authenticate" ? { id: device, user_id: owner, name: "Phone" } : name.startsWith("worker_finalize_script") ? EPISODE : null, error: null };
  });
  mock.deliver.mockImplementation(async () => { const row = tables["voice_note_drafts"]?.find(r => r["id"] === NOTE); if (row) row["delivery_status"] = "sent"; return { transcript: "Note a", delivery: "sent", delivered: true, message: "Saved as a private note in MickeyNotes." }; });
});

const actions: [ListenerSettingsAction, string, string][] = [["create", "POST", ""], ["create-options", "GET", ""], ["profile", "GET", ""], ["profile-save", "PATCH", ""], ["worker", "GET", ""], ["worker-save", "PATCH", ""], ["voice-list", "GET", ""], ["voice-retry", "POST", NOTE]];
describe("Create, Settings and voice-note endpoints: authentication", () => {
  it.each(actions)("%s answers 401 without a linked-device credential and touches no data", async (action, method, id) => {
    const r = await handleListenerSettings(req(method, method === "GET" ? undefined : {}, false), action, id || undefined);
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" }); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled(); expect(mock.deliver).not.toHaveBeenCalled();
  });
  it.each(actions)("%s answers 401 for a revoked device before any read or write", async (action, method, id) => {
    mock.rpc.mockResolvedValue({ data: null, error: null });
    expect((await handleListenerSettings(req(method, method === "GET" ? undefined : {}), action, id || undefined)).status).toBe(401);
    expect(mock.from).not.toHaveBeenCalled(); expect(mock.deliver).not.toHaveBeenCalled();
  });
});

describe("POST /create and GET /create/options", () => {
  it("returns the Create page's stations, privacy labels and limits", async () => {
    const body = await (await handleListenerSettings(req(), "create-options")).json();
    expect(body).toEqual({ ok: true, stations: stations.map(s => ({ id: s.id, name: s.name })), privacy: [{ value: "general", label: "General" }, { value: "personal", label: "Personal — only for me" }, { value: "confidential", label: "Confidential — sensitive information" }], limits: { title: { min: 1, max: 120 }, script: { min: 20, max: 1800 } } });
    expect(createStations()).toHaveLength(7); expect(createPrivacyChoices).toHaveLength(3); expect(createLimits.script.max).toBe(1800);
  });
  it("saves the script for the device owner with the request ID and queues it for the home PC", async () => {
    const r = await handleListenerSettings(req("POST", { ...script, request_id: REQUEST }), "create");
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, message: "Your script is saved and waiting for your home PC. Open your library to Play now.", episode_id: EPISODE });
    expect(rpc("worker_finalize_script_internal")).toEqual([{ name: "worker_finalize_script_internal", args: { u: owner, p_title: "A walk idea", p_script: script.script, p_station: "curiosity", p_privacy: "personal", p_request: REQUEST } }]);
    expect(rpc("worker_finalize_script")).toHaveLength(0);
  });
  it("sends the same request ID again on a retry, so the database returns the first episode", async () => {
    const first = await (await handleListenerSettings(req("POST", { ...script, request_id: REQUEST }), "create")).json();
    const second = await (await handleListenerSettings(req("POST", { ...script, request_id: REQUEST }), "create")).json();
    expect(second).toEqual(first); expect(rpc("worker_finalize_script_internal").map(c => (c.args as Row)["p_request"])).toEqual([REQUEST, REQUEST]);
  });
  it("creates without a request ID when none is sent", async () => {
    expect((await handleListenerSettings(req("POST", script), "create")).status).toBe(200);
    expect(rpc("worker_finalize_script_internal")[0]?.args).not.toHaveProperty("p_request");
  });
  it("answers 409 when a request ID is reused for a different episode", async () => {
    rpcErrors["worker_finalize_script_internal"] = { code: "RM409", message: "Request already used" };
    const r = await handleListenerSettings(req("POST", { ...script, request_id: REQUEST }), "create");
    expect(r.status).toBe(409); expect((await r.json()).ok).toBe(false);
  });
  it("answers 503 when the script could not be queued", async () => {
    rpcErrors["worker_finalize_script_internal"] = { message: "down" };
    expect((await handleListenerSettings(req("POST", script), "create")).status).toBe(503);
  });
  it("answers 400 with the web's message when the script has nothing to speak", async () => {
    const r = await handleListenerSettings(req("POST", { ...script, script: "[music] (pause) [applause] [intro] [outro]" }), "create");
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ ok: false, error: "Add at least 20 characters of spoken text to your script.", message: "Add at least 20 characters of spoken text to your script.", episode_id: null });
    expect(rpc("worker_finalize_script_internal")).toHaveLength(0);
  });
  it.each([
    ["an empty title", { title: "   " }], ["a title over 120 characters", { title: "t".repeat(121) }], ["a script under 20 characters", { script: "Too short." }],
    ["a script over 1,800 characters", { script: "s".repeat(1801) }], ["an unknown station", { station_id: "podcasts" }], ["an unknown privacy", { privacy: "public" }],
    ["a malformed request ID", { request_id: "abc" }], ["a caller-chosen owner", { user_id: stranger }], ["a missing title", { title: undefined }],
  ])("rejects %s with 400 before saving anything", async (_name, change) => {
    const r = await handleListenerSettings(req("POST", { ...script, ...change }), "create");
    expect(r.status).toBe(400); expect(rpc("worker_finalize_script_internal")).toHaveLength(0); expect(writes()).toHaveLength(0);
  });
  it("accepts the web's exact limits", () => {
    expect(createEpisodeInput.safeParse({ title: "t".repeat(120), script: "s".repeat(1800), stationId: "morning", privacy: "confidential" }).success).toBe(true);
  });
  it("rejects a body that is not JSON with 415", async () => {
    const r = await handleListenerSettings(new Request(base + "x", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "title=x" }), "create");
    expect(r.status).toBe(415);
  });
  it("keeps the web on its own signed-in save", async () => {
    await createNarration(db, owner, { title: "A", script: script.script, stationId: "curiosity", privacy: "general" });
    expect(rpc("worker_finalize_script")).toEqual([{ name: "worker_finalize_script", args: { p_title: "A", p_script: script.script, p_station: "curiosity", p_privacy: "general" } }]);
    expect(rpc("worker_finalize_script_internal")).toHaveLength(0);
  });
});

describe("GET and PATCH /profile", () => {
  const levels = spanishLevels.map(l => ({ value: l.id, label: l.label }));
  it("returns only the device owner's profile and the web's Spanish levels", async () => {
    const r = await handleListenerSettings(req(), "profile");
    expect(await r.json()).toEqual({ ok: true, display_name: "Mickey", interests: "History", spanish_level: "elementary", spanish_levels: levels });
    expect(calls.every(c => c.filters["id"] === owner)).toBe(true);
  });
  it("saves only the fields sent, on the owner's row, and returns the profile", async () => {
    const r = await handleListenerSettings(req("PATCH", { interests: "Space" }), "profile-save");
    expect(await r.json()).toEqual({ ok: true, display_name: "Mickey", interests: "Space", spanish_level: "elementary", spanish_levels: levels });
    expect(writes()).toEqual([expect.objectContaining({ table: "profiles", op: "update", payload: { interests: "Space" }, filters: { id: owner } })]);
    expect(tables["profiles"]?.[1]).toMatchObject({ display_name: "Someone else", interests: "Secret" });
  });
  it("saves all three fields together", async () => {
    await handleListenerSettings(req("PATCH", { display_name: "", interests: "", spanish_level: "advanced" }), "profile-save");
    expect(writes()[0]?.payload).toEqual({ display_name: "", interests: "", spanish_level: "advanced" });
  });
  it.each([
    ["an empty change", {}], ["an unknown Spanish level", { spanish_level: "fluent" }], ["a display name over 120 characters", { display_name: "n".repeat(121) }],
    ["interests over 4,000 characters", { interests: "i".repeat(4001) }], ["a field the page does not have", { worker_paused: true }], ["a caller-chosen owner", { id: stranger, interests: "x" }], ["a non-text name", { display_name: 5 }],
  ])("rejects %s with 400 and writes nothing", async (_name, body) => {
    expect((await handleListenerSettings(req("PATCH", body), "profile-save")).status).toBe(400); expect(writes()).toHaveLength(0);
  });
  it("answers 503 when the profile cannot be read or saved", async () => {
    failing = ["profiles:select"]; expect((await handleListenerSettings(req(), "profile")).status).toBe(503);
    failing = ["profiles:update"]; expect((await handleListenerSettings(req("PATCH", { interests: "x" }), "profile-save")).status).toBe(503);
  });
  it("uses the same validation for the web's Save preferences", async () => {
    expect(profilePreferencesInput.safeParse({ display_name: "Mickey", interests: "History", spanish_level: "beginner" }).success).toBe(true);
    expect(profilePreferencesInput.safeParse({ display_name: "Mickey", interests: "History", spanish_level: "fluent" }).success).toBe(false);
    await saveProfilePreferences(db, owner, { display_name: "M", interests: "I", spanish_level: "beginner" });
    expect(writes()).toEqual([expect.objectContaining({ payload: { display_name: "M", interests: "I", spanish_level: "beginner" }, filters: { id: owner } })]);
  });
});

describe("GET and PATCH /worker", () => {
  it("returns the owner's home PC settings without any token", async () => {
    const r = await handleListenerSettings(req(), "worker"); const body = await r.json();
    expect(body).toEqual({ ok: true, paused: false, preload_count: 3, preload_choices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], last_seen_at: "2026-12-20T09:00:00Z", status_message: "Worker token active", heartbeat_message: null });
    expect(JSON.stringify(body)).not.toContain("do-not-return");
    expect(calls.find(c => c.table === "worker_tokens")?.filters).toEqual({ user_id: owner, revoked_at: null });
  });
  it("uses the web's wording when no worker has been set up", async () => {
    tables["worker_tokens"] = tables["worker_tokens"]?.filter(t => t["user_id"] !== owner) ?? [];
    expect(await (await handleListenerSettings(req(), "worker")).json()).toMatchObject({ last_seen_at: null, status_message: "No worker token yet", heartbeat_message: "Home PC has not checked in yet." });
    expect(workerStatusText(true, "today")).toEqual({ title: "Worker token active", detail: "Last heartbeat: today" });
  });
  it("pauses the worker for the owner, then refreshes preloads as the web does", async () => {
    const r = await handleListenerSettings(req("PATCH", { paused: true }), "worker-save");
    expect(await r.json()).toMatchObject({ ok: true, paused: true, preload_count: 3 });
    expect(writes()).toEqual([expect.objectContaining({ table: "profiles", payload: { worker_paused: true }, filters: { id: owner } })]);
    expect(rpc("worker_preload_internal")).toEqual([{ name: "worker_preload_internal", args: { u: owner } }]); expect(rpc("worker_preload")).toHaveLength(0);
    expect(tables["profiles"]?.[1]).toMatchObject({ worker_paused: true, worker_preload_count: 9 });
    expect(writes().some(c => c.table === "worker_tokens")).toBe(false);
  });
  it.each([...workerPreloadChoices])("accepts the web's preload choice %i", async n => {
    expect(await (await handleListenerSettings(req("PATCH", { preload_count: n }), "worker-save")).json()).toMatchObject({ preload_count: n });
    expect(rpc("worker_preload_internal")).toHaveLength(1);
  });
  it.each([
    ["an empty change", {}], ["a preload count the web does not offer", { preload_count: 11 }], ["a negative count", { preload_count: -1 }], ["a fractional count", { preload_count: 2.5 }],
    ["a non-boolean pause", { paused: "yes" }], ["a token request", { paused: true, token: "new" }], ["a caller-chosen owner", { paused: true, user_id: stranger }],
  ])("rejects %s with 400 and changes nothing", async (_name, body) => {
    expect((await handleListenerSettings(req("PATCH", body), "worker-save")).status).toBe(400);
    expect(writes()).toHaveLength(0); expect(rpc("worker_preload_internal")).toHaveLength(0);
  });
  it("answers 503 when the setting or the preload refresh fails", async () => {
    failing = ["profiles:update"]; expect((await handleListenerSettings(req("PATCH", { paused: true }), "worker-save")).status).toBe(503);
    failing = []; rpcErrors["worker_preload_internal"] = { message: "down" };
    expect((await handleListenerSettings(req("PATCH", { paused: true }), "worker-save")).status).toBe(503);
  });
  it("keeps the web on its own signed-in preload refresh", async () => {
    await saveWorkerPreference(db, owner, { worker_preload_count: 5 });
    expect(rpc("worker_preload")).toHaveLength(1); expect(rpc("worker_preload_internal")).toHaveLength(0);
    expect(writes()[0]).toMatchObject({ payload: { worker_preload_count: 5 }, filters: { id: owner } });
  });
});

describe("GET /voice-notes and POST /voice-notes/{id}/retry", () => {
  it("lists only the owner's recent notes with the web's delivery state", async () => {
    tables["voice_note_drafts"]?.push(note("00000000-0000-4000-8000-00000000000c", { delivery_status: "failed", last_delivery_error: "http_401" }));
    const body = await (await handleListenerSettings(req(), "voice-list")).json();
    expect(body.notes).toEqual([
      { id: NOTE, created_at: "2026-12-20T10:00:00Z", transcript: "Note a", delivery: "pending", error: null, can_retry: true },
      { id: SENT, created_at: "2026-12-20T10:00:00Z", transcript: "Note b", delivery: "sent", error: null, can_retry: false },
      { id: "00000000-0000-4000-8000-00000000000c", created_at: "2026-12-20T10:00:00Z", transcript: "Note c", delivery: "failed", error: "MickeyNotes refused the key. Replace the separate voice-note key, then retry.", can_retry: true },
    ]);
    expect(calls.find(c => c.table === "voice_note_drafts")).toMatchObject({ filters: { user_id: owner }, limit: 20 });
    expect(JSON.stringify(body)).not.toContain("Stranger");
  });
  it("honours the limit and rejects one out of range with 400", async () => {
    await handleListenerSettings(req("GET", undefined, true, "?limit=1"), "voice-list");
    expect(calls.find(c => c.table === "voice_note_drafts")?.limit).toBe(1);
    for (const bad of ["0", "51", "abc", "1.5"]) expect((await handleListenerSettings(req("GET", undefined, true, `?limit=${bad}`), "voice-list")).status).toBe(400);
  });
  it("retries the owner's note as a manual retry and returns it", async () => {
    const r = await handleListenerSettings(req("POST", {}), "voice-retry", NOTE);
    expect(await r.json()).toEqual({ ok: true, note: { id: NOTE, created_at: "2026-12-20T10:00:00Z", transcript: "Note a", delivery: "sent", error: null, can_retry: false }, message: "Saved as a private note in MickeyNotes." });
    expect(mock.deliver).toHaveBeenCalledExactlyOnceWith(mock, owner, NOTE, true);
  });
  it("answers 404 for another account's note without delivering it", async () => {
    expect((await handleListenerSettings(req("POST", {}), "voice-retry", FOREIGN)).status).toBe(404); expect(mock.deliver).not.toHaveBeenCalled();
    expect((await handleListenerSettings(req("POST", {}), "voice-retry", "00000000-0000-4000-8000-0000000000ff")).status).toBe(404);
  });
  it("never resends a note that was already sent", async () => {
    const r = await handleListenerSettings(req("POST", {}), "voice-retry", SENT);
    expect(await r.json()).toMatchObject({ ok: true, note: { id: SENT, delivery: "sent", can_retry: false } }); expect(mock.deliver).not.toHaveBeenCalled();
  });
  it("answers 409 while the note is already being delivered", async () => {
    const row = tables["voice_note_drafts"]?.[0]; if (row) row["delivery_lease_until"] = new Date(Date.now() + 60000).toISOString();
    expect((await handleListenerSettings(req("POST", {}), "voice-retry", NOTE)).status).toBe(409); expect(mock.deliver).not.toHaveBeenCalled();
  });
  it("rejects a malformed note ID with 400 and reports a delivery outage as 503", async () => {
    expect((await handleListenerSettings(req("POST", {}), "voice-retry", "not-a-uuid")).status).toBe(400); expect(mock.from).not.toHaveBeenCalled();
    mock.deliver.mockRejectedValue(new Error("down"));
    expect((await handleListenerSettings(req("POST", {}), "voice-retry", NOTE)).status).toBe(503);
  });
  it("words each delivery outcome as the web does", () => {
    expect(voiceDeliveryMessage("sent", null)).toBe("Saved as a private note in MickeyNotes.");
    expect(voiceDeliveryMessage("pending", null)).toBe("Your note is kept privately. Delivery is pending and will retry automatically.");
    expect(voiceDeliveryMessage("failed", "retry_window_expired")).toBe("Delivery failed. Your note is kept privately; review and retry it.");
    expect(voiceDeliveryMessage("pending", "key_not_set")).toBe("MickeyNotes key not set. Your note is kept privately.");
  });
});
