// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() }, preparation: vi.fn(), dailyMix: vi.fn(), prepareStation: vi.fn(), remake: vi.fn(), walkRead: vi.fn(), walkPositions: vi.fn(), walkStart: vi.fn(), walkRemember: vi.fn(), walkSave: vi.fn(), wav: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("@/lib/radio-preparation.server", () => ({ readPreparation: mock.preparation }));
vi.mock("@/lib/daily-mix.server", () => ({ prepareDailyMix: mock.dailyMix }));
vi.mock("@/lib/station-programs.server", () => ({ prepareStationProgram: mock.prepareStation, remakeStationEpisode: mock.remake }));
vi.mock("@/lib/chapter-walk.server", async original => ({ ChapterWalkError: (await original<typeof import("@/lib/chapter-walk.server")>()).ChapterWalkError, readChapterWalk: mock.walkRead, readChapterWalkBookPositions: mock.walkPositions, startChapterWalkBook: mock.walkStart, saveChapterWalkBookPosition: mock.walkRemember, saveChapterWalkRecording: mock.walkSave, wavDuration: mock.wav }));
import { handleListener } from "@/lib/listener.server";
import { handleListenerHome, type ListenerHomeAction } from "@/lib/listener-home.server";
import { ChapterWalkError } from "@/lib/chapter-walk.server";
import { automaticPreparation, listenNowPick, runPreparation, stationPreparation } from "@/lib/listener-home";
import { dailyMixDay, dailyMixEpisodeId } from "@/lib/daily-mix";
import { stationEpisodeId } from "@/lib/station-programs";
import { remakeEpisodeId } from "@/lib/radio-editorial";

const owner = "00000000-0000-4000-8000-000000000001", stranger = "00000000-0000-4000-8000-000000000002", device = "00000000-0000-4000-8000-000000000003";
const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b", DRIVE = "00000000-0000-4000-8000-00000000000d", FOREIGN = "00000000-0000-4000-8000-00000000000f", SAMPLE = "00000000-0000-4000-8000-00000000000e", PODCAST = "00000000-0000-4000-8000-0000000000c0";
const REQUEST = "00000000-0000-4000-8000-0000000000aa";
const token = `rml_${"a".repeat(64)}`, base = "http://localhost:8080/api/public/listener/v1/";
const day = dailyMixDay(), today = new Date().toISOString();
function req(method = "GET", body?: unknown, auth = true) {
  return new Request(base + "x", { method, headers: { ...(auth ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
const episode = (id: string, extra: Record<string, unknown> = {}) => ({ id, user_id: owner, is_sample: false, title: `Episode ${id.slice(-1)}`, description: "Fixture", station_id: "curiosity", publisher: null as string | null, artwork_url: null, duration_seconds: 100, created_at: today, audio_status: "ready", audio_url: "https://example.com/audio.mp3" as string | null, audio_path: null, published_at: null, inbox_state: "new", ...extra });
type Row = Record<string, unknown>;
type Call = { table: string; op: string; filters: Row; ids: string[] | null; inKey: string; payload: unknown; single: boolean };
let calls: Call[], tables: Record<string, Row[]>, rpcResults: Record<string, unknown>;
function respond(c: Call) {
  const rows = (tables[c.table] ?? []).filter(r => Object.entries(c.filters).every(([k, v]) => !(k in r) || r[k] === v) && (!c.ids || c.ids.includes(String(r[c.inKey]))));
  if (c.op === "delete") tables[c.table] = (tables[c.table] ?? []).filter(r => !rows.includes(r));
  if (c.op === "upsert") tables[c.table] = [...(tables[c.table] ?? []).filter(r => !(r["episode_id"] === (c.payload as Row)["episode_id"] && r["dimension"] === (c.payload as Row)["dimension"])), c.payload as Row];
  if (c.op !== "select") return { data: null, error: null };
  return { data: c.single ? rows[0] ?? null : rows, error: null };
}
function from(table: string) {
  const c: Call = { table, op: "select", filters: {}, ids: null, inKey: "id", payload: null, single: false }; calls.push(c);
  const write = (op: string) => (payload?: unknown) => { c.op = op; c.payload = payload ?? null; return q; };
  const q: Record<string, unknown> = {
    select: () => q, upsert: write("upsert"), update: write("update"), delete: write("delete"),
    eq: (k: string, v: unknown) => { c.filters[k] = v; return q; }, is: (k: string, v: unknown) => { c.filters[k] = v; return q; },
    in: (k: string, ids: string[]) => { c.ids = ids; c.inKey = k; return q; }, order: () => q, limit: () => q,
    maybeSingle: () => { c.single = true; return q; }, single: () => { c.single = true; return q; },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(respond(c)).then(resolve),
  };
  return q;
}
const writes = () => calls.filter(c => c.op !== "select");
const run = (id: string, station_id: string, extra: Row = {}) => ({ id, station_id, state: "ready", error_code: null, updated_at: today, hasAudio: false, audioState: "waiting", seconds: 0, jobState: "queued" as string | null, ...extra });
let prep: { day: string; minutes: number[]; paused: boolean; workerLastSeen: string | null; feedback: Row[]; books: Row[]; runs: ReturnType<typeof run>[] };
let mixId: string, brainId: string;
const helpers = () => [mock.preparation, mock.dailyMix, mock.prepareStation, mock.remake, mock.walkRead, mock.walkPositions, mock.walkStart, mock.walkRemember, mock.walkSave, mock.wav];
beforeEach(async () => {
  vi.clearAllMocks(); calls = []; rpcResults = {};
  mixId = await dailyMixEpisodeId(owner, day); brainId = await stationEpisodeId(owner, day, "brain");
  tables = {
    episodes: [episode(A), episode(B, { station_id: "brain" }), episode(DRIVE, { title: "20-Minute Drive", station_id: "morning", duration_seconds: 1200 }), episode(PODCAST, { publisher: "A show" }), episode(FOREIGN, { user_id: stranger }), episode(SAMPLE, { is_sample: true })],
    playback_progress: [], saved_episodes: [], radio_content_feedback: [], radio_generation_runs: [], audio_jobs: [],
    listening_states: [{ user_id: owner, episode_id: null, queue_ids: [B, FOREIGN], last_source: "episodes" }], profiles: [{ id: owner, worker_paused: false, playback_speed: 1, podcast_playback_speed: 1.25 }],
  };
  prep = { day, minutes: [20], paused: false, workerLastSeen: "2026-12-20T09:00:00Z", feedback: [], books: [{ book_slug: "luke", chapter_number: 6, mode: "normal" }], runs: [run(DRIVE, "drive:20:Daily Mix", { hasAudio: true, seconds: 1200, jobState: null })] };
  mock.from.mockImplementation(from); mock.preparation.mockImplementation(async () => prep);
  mock.rpc.mockImplementation(async (name: string) => ({ data: name === "listener_authenticate" ? { id: device, user_id: owner, name: "Phone" } : rpcResults[name] ?? null, error: null }));
  mock.walkPositions.mockResolvedValue([{ book_slug: "luke", chapter_number: 6, mode: "deep" }]); mock.walkRemember.mockResolvedValue(undefined);
});

describe("Home and station endpoints: authentication", () => {
  const actions: [ListenerHomeAction, string, string][] = [["home", "GET", ""], ["daily-mix", "POST", ""], ["station-prepare", "POST", "brain"], ["feedback", "POST", A], ["remake", "POST", A], ["cw-books", "GET", ""], ["cw-book", "GET", "luke"], ["cw-book-start", "POST", "luke"], ["cw-lineup", "GET", ""], ["cw-chapter", "GET", "12"], ["cw-import", "POST", "12"]];
  it.each(actions)("%s answers 401 without a linked-device credential and touches no data", async (action, method, id) => {
    const r = await handleListenerHome(req(method, method === "GET" ? undefined : {}, false), action, id || undefined);
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" }); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled();
    for (const helper of helpers()) expect(helper).not.toHaveBeenCalled();
  });
  it.each(actions)("%s answers 401 for a revoked device before any read or write", async (action, method, id) => {
    mock.rpc.mockResolvedValue({ data: null, error: null });
    expect((await handleListenerHome(req(method, method === "GET" ? undefined : {}), action, id || undefined)).status).toBe(401);
    expect(mock.from).not.toHaveBeenCalled(); for (const helper of helpers()) expect(helper).not.toHaveBeenCalled();
  });
});

describe("Preparation status rules", () => {
  it("maps the web's readiness to ready, preparing, failed and paused", () => {
    expect(runPreparation({ state: "ready", hasAudio: true, jobState: null }, false)).toEqual({ status: "ready", message: "Ready to listen" });
    expect(runPreparation({ state: "generating", hasAudio: false, jobState: null }, false)).toEqual({ status: "preparing", message: "Writing your program" });
    expect(runPreparation({ state: "ready", hasAudio: false, jobState: "leased" }, false)).toEqual({ status: "preparing", message: "Home PC is recording" });
    expect(runPreparation({ state: "ready", hasAudio: false, jobState: "failed" }, false)).toEqual({ status: "failed", message: "Recording failed · retry available" });
    expect(runPreparation({ state: "failed", hasAudio: false, jobState: null }, false).status).toBe("failed");
    expect(runPreparation({ state: "uncertain", hasAudio: false, jobState: null }, false)).toEqual({ status: "failed", message: "Preparation interrupted · review before retrying" });
    expect(runPreparation({ state: "blocked", hasAudio: false, jobState: null }, false)).toEqual({ status: "paused", message: "Preparation paused · check AI access or credits" });
    expect(runPreparation({ state: null, hasAudio: false, jobState: null, audioState: "failed" }, false).status).toBe("failed");
  });
  it("reports a paused home PC only for work that is still waiting", () => {
    expect(runPreparation({ state: "ready", hasAudio: false, jobState: "queued" }, true)).toEqual({ status: "paused", message: "Home PC preparation is paused in Settings." });
    expect(runPreparation({ state: "ready", hasAudio: true, jobState: null }, true).status).toBe("ready");
  });
  it("explains why automatic preparation is paused", () => {
    expect(automaticPreparation(false, null)).toEqual({ paused: false, message: null });
    expect(automaticPreparation(true, null)).toEqual({ paused: true, message: "Home PC preparation is paused in Settings." });
    expect(automaticPreparation(false, { station_id: "brain", error_code: "payment_required", day: "2026-12-17" })).toEqual({ paused: true, message: "Automatic preparation is paused because the AI credits ran out while preparing Brain Gym on 2026-12-17. Prepare that station again to resume." });
    expect(stationPreparation(null, automaticPreparation(false, null), false, true)).toBeNull();
    expect(stationPreparation(null, automaticPreparation(true, null), true, true)?.status).toBe("paused");
  });
  it("picks in the web's Listen now order", () => {
    const e = (id: string, audio = true, completed = false) => ({ id, audio_url: audio ? "https://example.com/a.mp3" : null, completed, station_name: "Brain Gym" });
    const all = { lastSource: "episodes", current: e("current"), drives: [{ minutes: 20, episode: e("drive") }], queueFirst: e("queue"), fresh: [e("fresh")] };
    expect(listenNowPick({ ...all, lastSource: "music" })).toEqual({ source: "music", episode: null, reason: "Resume My Supermix." });
    expect(listenNowPick(all)).toMatchObject({ episode: { id: "current" }, reason: "Pick up where you left off." });
    expect(listenNowPick({ ...all, current: e("current", true, true) })).toMatchObject({ episode: { id: "drive" }, reason: "Your prepared 20-minute drive is ready." });
    expect(listenNowPick({ ...all, current: null, drives: [{ minutes: 20, episode: e("drive", false) }] })).toMatchObject({ episode: { id: "queue" }, reason: "First in your queue." });
    expect(listenNowPick({ ...all, current: null, drives: [], queueFirst: null })).toMatchObject({ episode: { id: "fresh" }, reason: "Fresh today from Brain Gym." });
    expect(listenNowPick({ lastSource: null, current: null, drives: [], queueFirst: null, fresh: [] })).toMatchObject({ source: null, episode: null });
  });
});

describe("GET /home", () => {
  it("returns the pick, statuses, drives, queue and fresh recordings for the device owner only", async () => {
    prep.runs.push(run(brainId, "brain", { state: "generating", jobState: null }));
    const r = await handleListenerHome(req(), "home"); const body = await r.json();
    expect(r.status).toBe(200); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.preparation).toHaveBeenCalledExactlyOnceWith(mock, owner);
    expect(body).toMatchObject({
      ok: true, day, listen_now: { source: "episode", episode: { id: DRIVE }, reason: "Your prepared 20-minute drive is ready." },
      automatic_preparation: { paused: false, message: null }, home_pc: { paused: false, last_seen_at: "2026-12-20T09:00:00Z" },
      drives: [{ minutes: 20, preparation: { status: "ready" }, duration_seconds: 1200, episode: { id: DRIVE, rating: null, difficulty: null } }],
      chapter_walk: [{ book_slug: "luke", chapter: 6, mode: "normal" }], queue: { count: 1, first: { id: B } }, daily_mix: null,
    });
    expect(body.stations.find((s: Row) => s["station_id"] === "brain").preparation).toEqual({ status: "preparing", message: "Writing your program" });
    expect(body.stations.find((s: Row) => s["station_id"] === "chapter").preparation).toBeNull();
    // Fresh: today's finished recordings without drives, podcasts, samples or another owner's episodes.
    expect(body.fresh.map((e: Row) => e["id"]).sort()).toEqual([A, B]);
    expect(JSON.stringify(body)).not.toContain(FOREIGN); expect(JSON.stringify(body)).not.toContain(SAMPLE);
    for (const c of calls.filter(c => c.table !== "profiles")) expect(c.filters["user_id"]).toBe(owner);
    expect(writes()).toEqual([]);
  });
  it("includes today's Daily Mix and explains a pause on stations with nothing prepared", async () => {
    tables["episodes"]!.push(episode(mixId, { title: `Daily Mix · ${day}`, station_id: "morning", audio_url: null, audio_status: "waiting", duration_seconds: 0 }));
    tables["audio_jobs"] = [{ user_id: owner, episode_id: mixId, state: "leased" }];
    tables["radio_generation_runs"] = [{ user_id: owner, station_id: "brain", state: "blocked", error_code: "payment_required", day: "2026-12-17" }];
    const body = await (await handleListenerHome(req(), "home")).json();
    expect(body.daily_mix).toMatchObject({ title: `Daily Mix · ${day}`, total_seconds: 0, preparation: { status: "preparing", message: "Home PC is recording" }, episodes: [{ id: mixId, audio_url: null }] });
    expect(body.automatic_preparation.paused).toBe(true); expect(body.automatic_preparation.message).toContain("AI credits ran out");
    expect(body.stations.find((s: Row) => s["station_id"] === "spanish").preparation).toEqual({ status: "paused", message: body.automatic_preparation.message });
    expect(body.stations.find((s: Row) => s["station_id"] === "morning").preparation.status).toBe("preparing");
  });
  it("answers 503 when preparation cannot be read", async () => {
    mock.preparation.mockRejectedValue(new Error("private detail"));
    const r = await handleListenerHome(req(), "home"); expect(r.status).toBe(503); expect(JSON.stringify(await r.json())).not.toContain("private detail");
  });
  it("adds each station's preparation to GET /stations", async () => {
    rpcResults["listener_station_counts"] = [];
    prep.runs.push(run(brainId, "brain", { hasAudio: true }));
    const body = await (await handleListener(req(), "stations")).json();
    expect(body.stations.find((s: Row) => s["id"] === "brain").preparation).toEqual({ status: "ready", message: "Ready to listen" });
    expect(body.stations.find((s: Row) => s["id"] === "podcasts").preparation).toBeNull();
  });
});

describe("POST /daily-mix", () => {
  it("builds through the web's helper for the device owner and returns the Home shape", async () => {
    mock.dailyMix.mockImplementation(async () => { tables["episodes"]!.push(episode(mixId, { title: `Daily Mix · ${day}`, station_id: "morning", audio_url: null, audio_status: "waiting", duration_seconds: 0 })); return { episodeIds: [mixId], warnings: ["Weather was left out."], day }; });
    const r = await handleListenerHome(req("POST"), "daily-mix"); const body = await r.json();
    expect(r.status).toBe(200); expect(mock.dailyMix).toHaveBeenCalledExactlyOnceWith(mock, owner, undefined, true);
    expect(body).toMatchObject({ ok: true, warnings: ["Weather was left out."], daily_mix: { title: `Daily Mix · ${day}`, total_seconds: 0, preparation: { status: "preparing" }, episodes: [{ id: mixId }] } });
  });
  it("answers 409 while today's mix is already being recorded and starts nothing", async () => {
    tables["episodes"]!.push(episode(mixId, { audio_url: null, audio_status: "making" })); tables["audio_jobs"] = [{ user_id: owner, episode_id: mixId, state: "leased" }];
    const r = await handleListenerHome(req("POST"), "daily-mix");
    expect(r.status).toBe(409); expect(await r.json()).toEqual({ ok: false, error: "Today's Daily Mix is already being prepared." }); expect(mock.dailyMix).not.toHaveBeenCalled();
  });
  it("answers 503 with the plain reason when nothing could be prepared", async () => {
    mock.dailyMix.mockResolvedValue({ episodeIds: [], warnings: ["The daily mix could not be prepared. Try building it again."], day });
    const r = await handleListenerHome(req("POST"), "daily-mix");
    expect(r.status).toBe(503); expect((await r.json()).error).toBe("The daily mix could not be prepared. Try building it again.");
  });
});

describe("POST /stations/{id}/prepare", () => {
  it("prepares today's edition through the web's helper", async () => {
    mock.prepareStation.mockImplementation(async () => { tables["episodes"]!.push(episode(brainId, { audio_url: null, audio_status: "waiting" })); tables["audio_jobs"] = [{ user_id: owner, episode_id: brainId, state: "queued" }]; tables["radio_generation_runs"] = [{ id: brainId, user_id: owner, state: "ready" }]; return { episodeId: brainId, reason: null }; });
    const r = await handleListenerHome(req("POST"), "station-prepare", "brain");
    expect(mock.prepareStation).toHaveBeenCalledExactlyOnceWith(mock, owner, "brain", false, "now", undefined, true);
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, status: "preparing", message: "Waiting for home PC", episode_id: brainId });
  });
  it("answers 409 while the edition is already being written", async () => {
    tables["radio_generation_runs"] = [{ id: brainId, user_id: owner, state: "generating" }];
    mock.prepareStation.mockResolvedValue({ episodeId: null, reason: "Script preparation is currently running. Check Listen now for its status." });
    const r = await handleListenerHome(req("POST"), "station-prepare", "brain");
    expect(r.status).toBe(409); expect(await r.json()).toEqual({ ok: false, error: "This station's edition is already being written." });
  });
  it("reports a failed or paused attempt truthfully instead of an error page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    tables["radio_generation_runs"] = [{ id: brainId, user_id: owner, state: "blocked" }];
    mock.prepareStation.mockRejectedValue(new Error("private provider detail"));
    const r = await handleListenerHome(req("POST"), "station-prepare", "brain"); const text = JSON.stringify(await r.clone().json());
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, status: "paused", message: "Preparation paused · check AI access or credits", episode_id: null });
    expect(text).not.toContain("private provider detail");
  });
  it("passes on the web's own explanation and answers 503 when nothing was recorded", async () => {
    tables["radio_generation_runs"] = [{ id: brainId, user_id: owner, state: "failed" }];
    mock.prepareStation.mockResolvedValue({ episodeId: null, reason: "Add interests in Settings or send a curiosity question." });
    expect(await (await handleListenerHome(req("POST"), "station-prepare", "brain")).json()).toMatchObject({ status: "failed", message: "Add interests in Settings or send a curiosity question." });
    tables["radio_generation_runs"] = []; mock.prepareStation.mockRejectedValue(new Error("down"));
    expect((await handleListenerHome(req("POST"), "station-prepare", "brain")).status).toBe(503);
  });
  it.each(["morning", "chapter", "podcasts", "unknown", "../brain"])("answers 404 for %s, which has no edition to prepare", async id => {
    const r = await handleListenerHome(req("POST"), "station-prepare", id); expect(r.status).toBe(404); expect(mock.prepareStation).not.toHaveBeenCalled();
  });
});

describe("POST /episodes/{id}/feedback", () => {
  const post = (body: unknown, id = A) => handleListenerHome(req("POST", body), "feedback", id);
  it("saves thumbs as the web's More/Less for the device owner", async () => {
    const r = await post({ rating: "up" }); expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, rating: "up", difficulty: null });
    expect(writes()[0]).toMatchObject({ table: "radio_content_feedback", op: "upsert", payload: { user_id: owner, episode_id: A, station_id: "curiosity", dimension: "preference", value: "more" } });
    expect(await (await post({ rating: "down", difficulty: "too_hard" })).json()).toEqual({ ok: true, rating: "down", difficulty: "too_hard" });
    expect(tables["radio_content_feedback"]).toHaveLength(2);
  });
  it("clears one answer with null and leaves the other", async () => {
    await post({ rating: "up", difficulty: "too_easy" });
    expect(await (await post({ rating: null })).json()).toEqual({ ok: true, rating: null, difficulty: "too_easy" });
    expect(writes().at(-1)).toMatchObject({ op: "delete", filters: { user_id: owner, episode_id: A, dimension: "preference" } });
  });
  it("shows the saved answers on every episode object", async () => {
    await post({ rating: "down" }, B);
    const body = await (await handleListener(req(), "queue")).json();
    expect(body.episodes.find((e: Row) => e["id"] === B)).toMatchObject({ rating: "down", difficulty: null });
  });
  it.each([["another owner's", FOREIGN], ["a sample", SAMPLE], ["a podcast", PODCAST], ["an unknown", REQUEST]])("answers 404 for %s episode and writes nothing", async (_name, id) => {
    expect((await post({ rating: "up" }, id)).status).toBe(404); expect(writes()).toEqual([]);
  });
  it.each([["an empty body", {}], ["an unknown rating", { rating: "meh" }], ["a reason, which the web does not keep", { rating: "up", reason: "too long" }], ["a caller-chosen owner", { rating: "up", user_id: stranger }], ["an unknown difficulty", { difficulty: "hard" }]])("rejects %s with 400 before saving", async (_name, body) => {
    expect((await post(body)).status).toBe(400); expect(writes()).toEqual([]);
  });
  it("rejects a malformed episode ID with 400", async () => { expect((await post({ rating: "up" }, "nope")).status).toBe(400); expect(mock.from).not.toHaveBeenCalled(); });
});

describe("POST /episodes/{id}/remake", () => {
  it("starts the web's separate remade edition and returns the request ID to reuse on retry", async () => {
    const remadeId = await remakeEpisodeId(owner, A, REQUEST);
    mock.remake.mockImplementation(async () => { tables["episodes"]!.push(episode(remadeId, { audio_url: null, audio_status: "waiting" })); tables["radio_generation_runs"] = [{ id: remadeId, user_id: owner, state: "ready" }]; return { id: remadeId, station: "curiosity", result: { episodeId: remadeId, reason: null } }; });
    const r = await handleListenerHome(req("POST", { request_id: REQUEST }), "remake", A);
    expect(mock.remake).toHaveBeenCalledExactlyOnceWith(mock, owner, A, REQUEST, true);
    expect(r.status).toBe(200); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await r.json()).toEqual({ ok: true, status: "preparing", message: "Script ready · narration request pending", episode_id: remadeId, request_id: REQUEST });
  });
  it("answers 404 for episodes the web cannot rewrite", async () => {
    mock.remake.mockResolvedValue(null);
    const r = await handleListenerHome(req("POST"), "remake", PODCAST); expect(r.status).toBe(404);
    expect(mock.remake.mock.calls[0]?.slice(0, 3)).toEqual([mock, owner, PODCAST]);
  });
  it("answers 409 while the same remake is still being written", async () => {
    tables["radio_generation_runs"] = [{ id: await remakeEpisodeId(owner, A, REQUEST), user_id: owner, state: "generating" }];
    mock.remake.mockResolvedValue({ id: "x", station: "curiosity", result: { episodeId: null, reason: "Script preparation is currently running. Check Listen now for its status." } });
    const r = await handleListenerHome(req("POST", { request_id: REQUEST }), "remake", A);
    expect(r.status).toBe(409); expect(await r.json()).toEqual({ ok: false, error: "This remake is already being written." });
  });
  it.each([["instructions, which the web does not take", { instructions: "shorter" }], ["a malformed request ID", { request_id: "again" }]])("rejects %s with 400 before starting", async (_name, body) => {
    expect((await handleListenerHome(req("POST", body), "remake", A)).status).toBe(400); expect(mock.remake).not.toHaveBeenCalled();
  });
});

describe("Chapter Walk", () => {
  const book = { kind: "book", page: { book: { id: 3, slug: "luke", name: "Luke", chapter_count: 24 }, palace: { name: "The harbour", description: "A palace", sensory_signature: null }, chapters: [{ id: 12, number: 6, anchor: "Sabbath", summary: "Summary" }] } };
  it("lists books with the owner's remembered chapter", async () => {
    mock.walkRead.mockResolvedValue({ kind: "books", page: { books: [{ id: 3, slug: "luke", name: "Luke", chapter_count: 24, palaces: null }, { id: 4, slug: "john", name: "John", chapter_count: 21, palaces: { name: "P", description: "D" } }] } });
    const body = await (await handleListenerHome(req(), "cw-books")).json();
    expect(mock.walkPositions).toHaveBeenCalledExactlyOnceWith(mock, owner);
    expect(body).toEqual({ ok: true, books: [{ slug: "luke", name: "Luke", chapter_count: 24, palace: null, position: { chapter: 6, mode: "deep" } }, { slug: "john", name: "John", chapter_count: 21, palace: { name: "P", description: "D" }, position: null }] });
  });
  it("returns one book with its palace, chapters and position", async () => {
    mock.walkRead.mockResolvedValue(book);
    expect(await (await handleListenerHome(req(), "cw-book", "luke")).json()).toEqual({ ok: true, book: book.page.book, palace: book.page.palace, chapters: book.page.chapters, position: { chapter: 6, mode: "deep" } });
    expect(mock.walkRead).toHaveBeenCalledWith({ kind: "book", slug: "luke" });
  });
  it("maps an unshared item to 404 and any other read problem to a retryable 503", async () => {
    mock.walkRead.mockRejectedValue(new ChapterWalkError(404, "This Chapter Walk item is not shared or no longer exists."));
    const missing = await handleListenerHome(req(), "cw-book", "luke"); expect(missing.status).toBe(404); expect((await missing.json()).error).toBe("This Chapter Walk item is not shared or no longer exists.");
    mock.walkRead.mockRejectedValue(new ChapterWalkError(401, "Chapter Walk did not accept the saved sharing key."));
    const down = await handleListenerHome(req(), "cw-lineup"); expect(down.status).toBe(503); expect(await down.json()).toEqual({ ok: false, error: "Chapter Walk is temporarily unavailable. Try again." });
  });
  it("lists today's lineup without exposing recording addresses", async () => {
    mock.walkRead.mockResolvedValue({ kind: "lineup", lineup: { generatedAt: "2026-12-20T10:00:00Z", items: [{ kind: "review", book: { slug: "luke", title: "Luke" }, chapter: { id: 12, number: 6, title: "Sabbath" }, dueAt: null, audio: { normal: { available: true, url: "https://files.example.com/a.wav", contentType: "audio/wav" }, deep: { available: false, url: null } } }] } });
    const r = await handleListenerHome(req(), "cw-lineup"); const body = await r.json();
    expect(body).toEqual({ ok: true, generated_at: "2026-12-20T10:00:00Z", items: [{ kind: "review", book: { slug: "luke", title: "Luke" }, chapter: { id: 12, number: 6, title: "Sabbath" }, due_at: null, recordings: { normal: true, deep: false } }] });
  });
  it("starts a chapter, remembers it for the device owner and returns neighbours", async () => {
    mock.walkStart.mockResolvedValue({ ok: true, episode: { id: A }, session: { slug: "luke", name: "Luke", mode: "deep", chapter: 6, chapters: Array.from({ length: 24 }, (_, i) => i + 1), episodeId: A } });
    const r = await handleListenerHome(req("POST", { mode: "deep" }), "cw-book-start", "luke");
    expect(mock.walkStart).toHaveBeenCalledExactlyOnceWith(mock, owner, { slug: "luke", mode: "deep" });
    expect(mock.walkRemember).toHaveBeenCalledExactlyOnceWith(mock, owner, { slug: "luke", chapter: 6, mode: "deep" });
    expect(await r.json()).toMatchObject({ ok: true, episode: { id: A, position_seconds: 0 }, session: { slug: "luke", name: "Luke", mode: "deep", chapter: 6, chapter_count: 24, previous_chapter: 5, next_chapter: 7 } });
    await handleListenerHome(req("POST", { mode: "normal", chapter: 1 }), "cw-book-start", "luke");
    expect(mock.walkStart).toHaveBeenLastCalledWith(mock, owner, { slug: "luke", mode: "normal", chapter: 1 });
  });
  it("flags a missing recording with 404 and leaves the bookmark alone", async () => {
    mock.walkStart.mockResolvedValue({ ok: false, message: "Luke 7: the Normal recording is missing. Nothing was skipped or generated." });
    const r = await handleListenerHome(req("POST", { mode: "normal", chapter: 7 }), "cw-book-start", "luke");
    expect(r.status).toBe(404); expect((await r.json()).error).toBe("Luke 7: the Normal recording is missing. Nothing was skipped or generated."); expect(mock.walkRemember).not.toHaveBeenCalled();
  });
  it("answers 503 when the chapter cannot be remembered", async () => {
    mock.walkStart.mockResolvedValue({ ok: true, episode: { id: A }, session: { slug: "luke", name: "Luke", mode: "deep", chapter: 6, chapters: [6], episodeId: A } });
    mock.walkRemember.mockRejectedValue(new Error("down"));
    expect((await handleListenerHome(req("POST", { mode: "deep" }), "cw-book-start", "luke")).status).toBe(503);
  });
  it("shows a chapter with which recordings exist", async () => {
    mock.walkRead.mockImplementation(async (input: { kind: string; mode?: string }) => input.kind === "chapter"
      ? { kind: "chapter", detail: { chapter: { id: 12, number: 6, book: { slug: "luke", name: "Luke" } }, anchor: "Sabbath", summary: "S", quickSummary: "Q", keyVerse: "K", numberPerson: "N", locus: null, scene: "Scene", numberTie: "T" } }
      : { kind: "audio", audio: input.mode === "normal" ? { available: true, url: "https://files.example.com/a.wav" } : { available: false, url: null } });
    const body = await (await handleListenerHome(req(), "cw-chapter", "12")).json();
    expect(body).toEqual({ ok: true, chapter: { id: 12, number: 6, book: { slug: "luke", name: "Luke" }, anchor: "Sabbath", summary: "S", quick_summary: "Q", key_verse: "K", number_person: "N", locus: null, scene: "Scene", number_tie: "T" }, recordings: { normal: true, deep: false } });
  });
  it("imports an existing recording with a server-measured length and returns the episode", async () => {
    mock.walkRead.mockResolvedValue({ kind: "audio", audio: { available: true, url: "https://files.example.com/a.wav" } }); mock.wav.mockResolvedValue(321.4); mock.walkSave.mockResolvedValue({ id: A });
    const r = await handleListenerHome(req("POST", { mode: "normal" }), "cw-import", "12");
    expect(mock.wav).toHaveBeenCalledExactlyOnceWith("https://files.example.com/a.wav");
    expect(mock.walkSave).toHaveBeenCalledExactlyOnceWith(mock, owner, { id: 12, mode: "normal", duration: 321.4 });
    expect(await r.json()).toMatchObject({ ok: true, episode: { id: A } });
  });
  it("answers 404 when the recording does not exist and saves nothing", async () => {
    mock.walkRead.mockResolvedValue({ kind: "audio", audio: { available: false, url: null } });
    const r = await handleListenerHome(req("POST", { mode: "deep" }), "cw-import", "12");
    expect(r.status).toBe(404); expect(mock.walkSave).not.toHaveBeenCalled(); expect(mock.wav).not.toHaveBeenCalled();
  });
  it.each([
    ["cw-book", "GET", undefined, "Luke 1"], ["cw-book-start", "POST", { mode: "fast" }, "luke"], ["cw-book-start", "POST", { mode: "deep", chapter: 0 }, "luke"], ["cw-book-start", "POST", { mode: "deep", user_id: stranger }, "luke"],
    ["cw-chapter", "GET", undefined, "abc"], ["cw-import", "POST", { mode: "normal", duration: 5 }, "12"], ["cw-import", "POST", { mode: "normal", url: "https://evil.example/a.wav" }, "12"], ["cw-import", "POST", {}, "0"],
  ] as const)("%s rejects invalid input with 400 before contacting Chapter Walk", async (action, method, body, id) => {
    expect((await handleListenerHome(req(method, body), action, id)).status).toBe(400);
    for (const helper of [mock.walkRead, mock.walkStart, mock.walkSave, mock.walkRemember, mock.wav]) expect(helper).not.toHaveBeenCalled();
  });
});
