// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() }, clipPage: vi.fn(), editClip: vi.fn(), deleteClip: vi.fn(), feeds: vi.fn(), subscribe: vi.fn(), refresh: vi.fn(), remove: vi.fn(), inbox: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("@/lib/listening-clips.server", () => ({ readClipPage: mock.clipPage, editClip: mock.editClip, deleteClip: mock.deleteClip }));
vi.mock("@/lib/podcast-player.server", async original => ({ ...await original<typeof import("@/lib/podcast-player.server")>(), listPodcastSubscriptions: mock.feeds, subscribePodcast: mock.subscribe, refreshPodcastSubscription: mock.refresh, removePodcastSubscription: mock.remove, podcastInboxRows: mock.inbox }));
import { handleListener } from "@/lib/listener.server";
import { handleListenerLibrary, type ListenerLibraryAction } from "@/lib/listener-library.server";
import { PodcastFeedInvalid, PodcastNotFound } from "@/lib/podcast-player.server";

const owner = "00000000-0000-4000-8000-000000000001", stranger = "00000000-0000-4000-8000-000000000002", device = "00000000-0000-4000-8000-000000000003";
const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b", C = "00000000-0000-4000-8000-00000000000c", FOREIGN = "00000000-0000-4000-8000-00000000000f", SAMPLE = "00000000-0000-4000-8000-00000000000e";
const token = `rml_${"a".repeat(64)}`, base = "http://localhost:8080/api/public/listener/v1/";
function req(path: string, method = "GET", body?: unknown, auth = true) {
  return new Request(base + path, { method, headers: { ...(auth ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
}
const episode = (id: string, extra: Record<string, unknown> = {}) => ({ id, user_id: owner, is_sample: false, title: `Episode ${id.slice(-1)}`, description: "Fixture", station_id: "curiosity", publisher: null as string | null, artwork_url: null, duration_seconds: 100, created_at: `2026-12-0${id.slice(-1) === "a" ? 1 : id.slice(-1) === "b" ? 2 : 3}T00:00:00Z`, audio_status: "ready", audio_url: "https://example.com/audio.mp3", audio_path: null, published_at: null, inbox_state: "new", ...extra });
type Call = { table: string; op: string; filters: Record<string, unknown>; ids: string[] | null; payload: unknown; or: string[]; single: boolean };
let calls: Call[], episodes: ReturnType<typeof episode>[], progress: { user_id: string; episode_id: string; position_seconds: number; completed: boolean }[], saved: { user_id: string; episode_id: string }[], state: { queue_ids: string[]; episode_id: string | null; updated_at: string; queue_updated_at: string } | null;
function respond(c: Call) {
  const match = <T extends Record<string, unknown>>(rows: T[]) => rows.filter(r => Object.entries(c.filters).every(([k, v]) => !(k in r) || r[k] === v) && (!c.ids || c.ids.includes(String(r["id"] ?? r["episode_id"]))));
  if (c.op !== "select") {
    if (c.table === "listening_states" && c.op === "update" && state) state = { ...state, ...(c.payload as object) };
    return { data: null, error: null };
  }
  const rows = c.table === "episodes" ? match(episodes) : c.table === "playback_progress" ? match(progress) : c.table === "saved_episodes" ? match(saved) : c.table === "radio_content_feedback" ? [] : c.table === "listening_states" ? state : { playback_speed: 1.3, podcast_playback_speed: 1.5 };
  return { data: c.single && Array.isArray(rows) ? rows[0] ?? null : rows, error: null };
}
function from(table: string) {
  const c: Call = { table, op: "select", filters: {}, ids: null, payload: null, or: [], single: false }; calls.push(c);
  const write = (op: string) => (payload?: unknown) => { c.op = op; c.payload = payload ?? null; return q; };
  const q: Record<string, unknown> = {
    select: () => q, upsert: write("upsert"), update: write("update"), delete: write("delete"), insert: write("insert"),
    eq: (k: string, v: unknown) => { c.filters[k] = v; return q; }, in: (_k: string, ids: string[]) => { c.ids = ids; return q; },
    or: (text: string) => { c.or.push(text); return q; }, gt: () => q, is: () => q, order: () => q, limit: () => q, range: () => q,
    maybeSingle: () => { c.single = true; return q; }, single: () => { c.single = true; return q; },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(respond(c)).then(resolve),
  };
  return q;
}
const writes = () => calls.filter(c => c.op !== "select");
let rpcResults: Record<string, unknown>;
beforeEach(() => {
  vi.clearAllMocks(); calls = []; rpcResults = {};
  episodes = [episode(A), episode(B), episode(C), episode(FOREIGN, { user_id: stranger }), episode(SAMPLE, { is_sample: true })];
  progress = []; saved = []; state = { queue_ids: [A, B], episode_id: A, updated_at: "2026-12-20T10:00:00.5+00:00", queue_updated_at: "2026-12-20T09:00:00.25+00:00" };
  mock.from.mockImplementation(from);
  mock.deleteClip.mockResolvedValue(undefined); mock.remove.mockResolvedValue(undefined);
  mock.rpc.mockImplementation(async (name: string) => ({ data: name === "listener_authenticate" ? { id: device, user_id: owner, name: "Phone" } : rpcResults[name] ?? null, error: null }));
});
const rpcCall = (name: string) => mock.rpc.mock.calls.find(([n]) => n === name)?.[1];

describe("Listener library endpoints: authentication", () => {
  const library: [ListenerLibraryAction, string, string][] = [["listened", "POST", A], ["saved", "POST", A], ["recent", "GET", ""], ["clips-list", "GET", ""], ["clip-edit", "PATCH", A], ["clip-delete", "DELETE", A], ["inbox", "GET", ""], ["curate", "POST", A], ["feeds", "GET", ""], ["feed-add", "POST", ""], ["feed-refresh", "POST", A], ["feed-delete", "DELETE", A]];
  it.each(library)("%s answers 401 without a linked-device credential and touches no data", async (action, method, id) => {
    const r = await handleListenerLibrary(req("x", method, method === "GET" || method === "DELETE" ? undefined : {}, false), action, id || undefined);
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" }); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled();
    for (const helper of [mock.clipPage, mock.editClip, mock.deleteClip, mock.feeds, mock.subscribe, mock.refresh, mock.remove, mock.inbox]) expect(helper).not.toHaveBeenCalled();
  });
  it("answers 401 for a revoked device and for PUT /queue without a credential", async () => {
    expect((await handleListener(req("queue", "PUT", { queue_ids: [] }, false), "queue-save")).status).toBe(401); expect(mock.rpc).not.toHaveBeenCalled();
    mock.rpc.mockResolvedValue({ data: null, error: null });
    expect((await handleListenerLibrary(req("recent"), "recent")).status).toBe(401); expect(mock.from).not.toHaveBeenCalled();
  });
});

describe("PUT /queue", () => {
  it("saves the order for the linked device and returns the /queue body", async () => {
    rpcResults["listener_queue_save"] = "saved";
    const r = await handleListener(req("queue", "PUT", { queue_ids: [B, A], base_updated_at: "2026-12-20T09:00:00.25+00:00" }), "queue-save");
    expect(r.status).toBe(200); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(rpcCall("listener_queue_save")).toEqual({ p_device: device, p_queue: [B, A], p_base: "2026-12-20T09:00:00.25+00:00" });
    const body = await r.json(), read = await (await handleListener(req("queue"), "queue")).json();
    expect(body).toEqual(read); expect(body).toMatchObject({ ok: true, queue_ids: [A, B], current_episode_id: A, queue_updated_at: "2026-12-20T09:00:00.25+00:00" });
    expect(writes()).toEqual([]);
  });
  it("answers 409 for a stale base without reading or writing anything else", async () => {
    rpcResults["listener_queue_save"] = "conflict";
    const r = await handleListener(req("queue", "PUT", { queue_ids: [B], base_updated_at: "2026-12-01T00:00:00Z" }), "queue-save");
    expect(r.status).toBe(409); expect(await r.json()).toEqual({ ok: false, error: "The queue changed on another device. Refresh the queue and try again." });
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("omits the base when none is sent, which also clears the queue", async () => {
    rpcResults["listener_queue_save"] = "saved";
    expect((await handleListener(req("queue", "PUT", { queue_ids: [] }), "queue-save")).status).toBe(200);
    expect(rpcCall("listener_queue_save")).toEqual({ p_device: device, p_queue: [] });
  });
  it.each([
    ["a non-UUID ID", { queue_ids: ["nope"] }], ["more than 500 IDs", { queue_ids: Array.from({ length: 501 }, () => A) }], ["a missing list", {}],
    ["a caller-chosen owner", { queue_ids: [A], user_id: stranger }], ["a current episode change", { queue_ids: [A], current_episode_id: B }], ["a malformed base", { queue_ids: [A], base_updated_at: "yesterday" }],
  ])("rejects %s with 400 before saving", async (_name, body) => {
    const r = await handleListener(req("queue", "PUT", body), "queue-save");
    expect(r.status).toBe(400); expect(rpcCall("listener_queue_save")).toBeUndefined(); expect(mock.from).not.toHaveBeenCalled();
  });
  it("rejects non-JSON bodies with 415 and a failed save with 503", async () => {
    expect((await handleListener(new Request(base + "queue", { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/plain" }, body: "[]" }), "queue-save")).status).toBe(415);
    mock.rpc.mockImplementation(async (name: string) => name === "listener_authenticate" ? { data: { id: device, user_id: owner, name: "Phone" }, error: null } : { data: null, error: { message: "private detail" } });
    const r = await handleListener(req("queue", "PUT", { queue_ids: [A] }), "queue-save");
    expect(r.status).toBe(503); expect(JSON.stringify(await r.json())).not.toContain("private detail");
  });
});

describe("Listened, recent and bookmarks", () => {
  it("marks an owned episode completed at its full length and removes it from the queue", async () => {
    const r = await handleListenerLibrary(req(`episodes/${A}/listened`, "POST"), "listened", A);
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, episode_id: A, completed: true });
    const write = writes().find(c => c.table === "playback_progress");
    expect(write?.payload).toMatchObject({ user_id: owner, episode_id: A, position_seconds: 100, completed: true });
    expect(state?.queue_ids).toEqual([B]);
    expect(calls.find(c => c.table === "episodes")?.filters).toMatchObject({ id: A, user_id: owner, is_sample: false });
  });
  it.each([["another owner's", FOREIGN], ["a sample", SAMPLE], ["an unknown", "00000000-0000-4000-8000-0000000000aa"]])("answers 404 for %s episode and writes nothing", async (_name, id) => {
    for (const [action, body] of [["listened", undefined], ["saved", { saved: true }]] as const) {
      const r = await handleListenerLibrary(req("x", "POST", body), action, id); expect(r.status).toBe(404);
    }
    expect(writes()).toEqual([]); expect(state?.queue_ids).toEqual([A, B]);
  });
  it("rejects malformed episode IDs with 400", async () => {
    expect((await handleListenerLibrary(req("x", "POST"), "listened", "not-a-uuid")).status).toBe(400); expect(mock.from).not.toHaveBeenCalled();
  });
  it("saves and removes a bookmark for the device owner only", async () => {
    const on = await handleListenerLibrary(req("x", "POST", { saved: true }), "saved", A); expect(await on.json()).toEqual({ ok: true, saved: true });
    const off = await handleListenerLibrary(req("x", "POST", { saved: false }), "saved", A); expect(await off.json()).toEqual({ ok: true, saved: false });
    const [add, remove] = writes().filter(c => c.table === "saved_episodes");
    expect(add).toMatchObject({ op: "upsert", payload: { user_id: owner, episode_id: A } }); expect(remove).toMatchObject({ op: "delete", filters: { user_id: owner, episode_id: A } });
  });
  it.each([{}, { saved: "yes" }, { saved: true, user_id: stranger }])("rejects bookmark body %j with 400", async body => {
    expect((await handleListenerLibrary(req("x", "POST", body), "saved", A)).status).toBe(400); expect(writes()).toEqual([]);
  });
  it("lists completed episodes newest first, leaving out the queue, other owners and samples", async () => {
    progress = [C, A, FOREIGN, SAMPLE, "sample-brain-1"].map(episode_id => ({ user_id: owner, episode_id, position_seconds: 100, completed: true }));
    progress.push({ user_id: owner, episode_id: B, position_seconds: 5, completed: false });
    state = { ...state!, queue_ids: [A] };
    const r = await handleListenerLibrary(req("recent"), "recent"); const body = await r.json();
    expect(r.status).toBe(200); expect(body.episodes.map((e: { id: string }) => e.id)).toEqual([C]);
    expect(body.episodes[0]).toMatchObject({ completed: true, position_seconds: 100, audio_url: "https://example.com/audio.mp3" });
    expect(calls.filter(c => c.table === "episodes").every(c => c.filters["user_id"] === owner && c.filters["is_sample"] === false)).toBe(true);
    expect(calls.find(c => c.table === "playback_progress")?.filters).toMatchObject({ user_id: owner, completed: true });
  });
  it.each(["0", "51", "many"])("rejects recent limit %s with 400", async limit => {
    expect((await handleListenerLibrary(req(`recent?limit=${limit}`), "recent")).status).toBe(400);
  });
});

describe("GET /episodes search and views", () => {
  it("leaves the existing read unchanged when q and view are absent", async () => {
    const body = await (await handleListener(req("episodes"), "episodes")).json();
    expect(body.episodes.map((e: { id: string }) => e.id)).toEqual([A, B, C]); expect(calls.every(c => c.or.length === 0)).toBe(true);
  });
  it("searches title and description in the database with literal wildcards", async () => {
    await handleListener(req(`episodes?q=${encodeURIComponent('100% "real"')}`), "episodes");
    expect(calls.find(c => c.table === "episodes")?.or).toEqual(['title.ilike."%100\\\\% \\"real\\"%",description.ilike."%100\\\\% \\"real\\"%"']);
  });
  it("returns only bookmarked episodes for view=saved", async () => {
    saved = [{ user_id: owner, episode_id: B }, { user_id: owner, episode_id: FOREIGN }, { user_id: owner, episode_id: "sample-brain-1" }];
    const body = await (await handleListener(req("episodes?view=saved"), "episodes")).json();
    expect(body.episodes.map((e: { id: string }) => e.id)).toEqual([B]); expect(body.episodes[0].saved).toBe(true);
  });
  it("returns started episodes under 95% for view=unfinished, newest first, paged after filtering", async () => {
    progress = [{ user_id: owner, episode_id: A, position_seconds: 10, completed: false }, { user_id: owner, episode_id: B, position_seconds: 96, completed: false }, { user_id: owner, episode_id: C, position_seconds: 94, completed: false }];
    const body = await (await handleListener(req("episodes?view=unfinished"), "episodes")).json();
    expect(body.episodes.map((e: { id: string }) => e.id)).toEqual([C, A]);
    const paged = await (await handleListener(req("episodes?view=unfinished&limit=1&offset=1"), "episodes")).json();
    expect(paged.episodes.map((e: { id: string }) => e.id)).toEqual([A]);
  });
  it.each(["view=mine", "q=", `q=${"x".repeat(101)}`])("rejects %s with 400", async query => {
    expect((await handleListener(req(`episodes?${query}`), "episodes")).status).toBe(400);
  });
});

describe("POST /episodes/{id}/make-audio remake", () => {
  it("keeps the existing request when no body is sent", async () => {
    const r = await handleListener(req("x", "POST"), "make-audio", A); expect(r.status).toBe(200);
    expect(rpcCall("listener_enqueue")).toEqual({ p_device: device, p_episode: A }); expect(rpcCall("worker_enqueue_internal")).toBeUndefined();
  });
  it("queues a background remake for the device owner", async () => {
    const r = await handleListener(req("x", "POST", { remake: true }), "make-audio", A); expect(r.status).toBe(200);
    expect(rpcCall("worker_enqueue_internal")).toEqual({ u: owner, eid: A, p_priority: "preload", p_remake: true }); expect(rpcCall("listener_enqueue")).toBeUndefined();
  });
  it.each([{ remake: "yes" }, { remake: true, priority: "now" }, "{"])("rejects body %j with 400", async body => {
    expect((await handleListener(req("x", "POST", body), "make-audio", A)).status).toBe(400); expect(rpcCall("worker_enqueue_internal")).toBeUndefined();
  });
});

describe("Clips", () => {
  const clip = { id: C, episode_id: A, position_seconds: 12.5, note: "Idea", context_text: "…said…", created_at: "2026-12-10T00:00:00Z", archived_at: null, phrases: [{ text: "said", start: 10, end: 15 }] };
  it("lists the owner's page with phrases and the shared episode DTO", async () => {
    mock.clipPage.mockResolvedValue({ clips: [clip, { ...clip, id: B, episode_id: FOREIGN, archived_at: "2026-12-11T00:00:00Z" }], episodes: [episodes[0], episodes[4]], count: 31 });
    const r = await handleListenerLibrary(req("clips?page=2&archived=true"), "clips-list"); const body = await r.json();
    expect(mock.clipPage).toHaveBeenCalledExactlyOnceWith(mock, owner, { page: 1, archived: true });
    expect(body.count).toBe(31); expect(Object.keys(body.clips[0])).toEqual(["id", "episode_id", "position_seconds", "note", "context_text", "phrases", "created_at", "archived", "episode"]);
    expect(body.clips[0]).toMatchObject({ id: C, archived: false, phrases: clip.phrases, episode: { id: A, audio_url: "https://example.com/audio.mp3" } });
    expect(body.clips[1]).toMatchObject({ archived: true, episode: null });
    const queue = await (await handleListener(req("queue"), "queue")).json();
    expect(body.clips[0].episode).toEqual(queue.episodes.find((e: { id: string }) => e.id === A));
  });
  it("defaults to the first active page and rejects bad paging", async () => {
    mock.clipPage.mockResolvedValue({ clips: [], episodes: [], count: 0 });
    await handleListenerLibrary(req("clips"), "clips-list"); expect(mock.clipPage).toHaveBeenCalledWith(mock, owner, { page: 0, archived: false });
    for (const query of ["page=0", "page=x", "archived=maybe"]) expect((await handleListenerLibrary(req(`clips?${query}`), "clips-list")).status).toBe(400);
  });
  it("edits only through the device owner and reports a clip that is not theirs as 404", async () => {
    mock.editClip.mockResolvedValueOnce({ id: C, note: "New", archived_at: "2026-12-12T00:00:00Z" }).mockResolvedValueOnce(null);
    const r = await handleListenerLibrary(req("x", "PATCH", { note: "New", archived: true }), "clip-edit", C);
    expect(await r.json()).toEqual({ ok: true, clip: { id: C, note: "New", archived: true } }); expect(mock.editClip).toHaveBeenCalledWith(mock, owner, C, { note: "New", archived: true });
    expect((await handleListenerLibrary(req("x", "PATCH", { archived: false }), "clip-edit", B)).status).toBe(404);
  });
  it.each([{}, { note: "x".repeat(4001) }, { archived: "no" }, { note: "ok", user_id: stranger }])("rejects clip edit %j with 400", async body => {
    expect((await handleListenerLibrary(req("x", "PATCH", body), "clip-edit", C)).status).toBe(400); expect(mock.editClip).not.toHaveBeenCalled();
  });
  it("deletes within the device owner's clips", async () => {
    const r = await handleListenerLibrary(req("x", "DELETE"), "clip-delete", C); expect(await r.json()).toEqual({ ok: true });
    expect(mock.deleteClip).toHaveBeenCalledExactlyOnceWith(mock, owner, C);
    expect((await handleListenerLibrary(req("x", "DELETE"), "clip-delete", "nope")).status).toBe(400);
  });
});

describe("Podcasts", () => {
  const feed = { id: B, title: "Planet Money", url: "https://feeds.npr.org/510289/podcast.xml", artwork: "https://example.com/art.jpg", last_refreshed_at: "2026-12-20T11:00:00Z" };
  const dto = { id: B, title: "Planet Money", url: feed.url, artwork_url: "https://example.com/art.jpg", last_checked_at: "2026-12-20T11:00:00Z" };
  it("returns the inbox page as shared episode DTOs", async () => {
    mock.inbox.mockResolvedValue({ rows: [episode(C, { publisher: "NPR", inbox_state: "queued", published_at: "2026-12-19T00:00:00Z" })], count: 42 });
    const body = await (await handleListenerLibrary(req("podcasts/inbox?state=queued&page=3"), "inbox")).json();
    expect(mock.inbox).toHaveBeenCalledExactlyOnceWith(mock, owner, { state: "queued", page: 2 });
    expect(body).toMatchObject({ ok: true, count: 42, episodes: [{ id: C, publisher: "NPR", inbox_state: "queued", published_at: "2026-12-19T00:00:00Z", playback_speed_kind: "podcast" }] });
    for (const query of ["state=later", "page=0"]) expect((await handleListenerLibrary(req(`podcasts/inbox?${query}`), "inbox")).status).toBe(400);
  });
  it("curates through the linked device and reports episodes outside it as 404", async () => {
    rpcResults["listener_curate_podcast"] = "queued";
    const r = await handleListenerLibrary(req("x", "POST", { action: "queued" }), "curate", C); expect(await r.json()).toEqual({ ok: true, id: C, state: "queued" });
    expect(rpcCall("listener_curate_podcast")).toEqual({ p_device: device, p_episode: C, p_action: "queued" });
    rpcResults["listener_curate_podcast"] = "unavailable";
    expect((await handleListenerLibrary(req("x", "POST", { action: "archived" }), "curate", FOREIGN)).status).toBe(404);
    for (const body of [{}, { action: "delete" }, { action: "new", user_id: stranger }]) expect((await handleListenerLibrary(req("x", "POST", body), "curate", C)).status).toBe(400);
  });
  it("lists subscriptions for the device owner", async () => {
    mock.feeds.mockResolvedValue([feed, { ...feed, id: C, artwork: "http://insecure.example/a.jpg", last_refreshed_at: null }]);
    const body = await (await handleListenerLibrary(req("podcasts/feeds"), "feeds")).json();
    expect(mock.feeds).toHaveBeenCalledExactlyOnceWith(mock, owner); expect(body.feeds).toEqual([dto, { ...dto, id: C, artwork_url: null, last_checked_at: null }]);
  });
  it("subscribes by reading the feed on the server", async () => {
    mock.subscribe.mockResolvedValue({ added: 4, message: "4 new episodes added to your inbox.", feedId: B }); mock.feeds.mockResolvedValue([feed]);
    const r = await handleListenerLibrary(req("podcasts/feeds", "POST", { url: `${feed.url}#top` }), "feed-add");
    expect(await r.json()).toEqual({ ok: true, feed: dto, added: 4 }); expect(mock.subscribe).toHaveBeenCalledExactlyOnceWith(mock, owner, feed.url);
  });
  it.each(["http://feeds.npr.org/x.xml", "https://127.0.0.1/feed", "https://localhost/feed", "https://user:pass@example.com/feed", "not a url"])("rejects feed address %s with 400 before any read", async url => {
    expect((await handleListenerLibrary(req("podcasts/feeds", "POST", { url }), "feed-add")).status).toBe(400); expect(mock.subscribe).not.toHaveBeenCalled();
  });
  it("rejects extra subscribe fields, including a caller-supplied reader snapshot", async () => {
    expect((await handleListenerLibrary(req("podcasts/feeds", "POST", { url: feed.url, readerResponse: "{}" }), "feed-add")).status).toBe(400); expect(mock.subscribe).not.toHaveBeenCalled();
  });
  it("maps reader outages to 503, unplayable feeds to 422 and hides storage details", async () => {
    mock.subscribe.mockResolvedValueOnce({ requiresBrowserRead: true, url: feed.url }).mockRejectedValueOnce(new PodcastFeedInvalid("No playable episodes were found in this feed.")).mockRejectedValueOnce(new Error("private database detail"));
    const down = await handleListenerLibrary(req("podcasts/feeds", "POST", { url: feed.url }), "feed-add"); expect(down.status).toBe(503);
    const invalid = await handleListenerLibrary(req("podcasts/feeds", "POST", { url: feed.url }), "feed-add"); expect(invalid.status).toBe(422); expect(await invalid.json()).toEqual({ ok: false, error: "No playable episodes were found in this feed." });
    const failed = await handleListenerLibrary(req("podcasts/feeds", "POST", { url: feed.url }), "feed-add"); expect(failed.status).toBe(503); expect(JSON.stringify(await failed.json())).not.toContain("private");
  });
  it("refreshes and removes only the device owner's subscription", async () => {
    mock.refresh.mockResolvedValueOnce({ added: 2, message: "" }).mockRejectedValueOnce(new PodcastNotFound("This subscription could not be found."));
    expect(await (await handleListenerLibrary(req("x", "POST"), "feed-refresh", B)).json()).toEqual({ ok: true, added: 2 }); expect(mock.refresh).toHaveBeenCalledWith(mock, owner, B);
    expect((await handleListenerLibrary(req("x", "POST"), "feed-refresh", C)).status).toBe(404);
    expect(await (await handleListenerLibrary(req("x", "DELETE"), "feed-delete", B)).json()).toEqual({ ok: true }); expect(mock.remove).toHaveBeenCalledExactlyOnceWith(mock, owner, B);
    expect((await handleListenerLibrary(req("x", "DELETE"), "feed-delete", "nope")).status).toBe(400);
  });
});
