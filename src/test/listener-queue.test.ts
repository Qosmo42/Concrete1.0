// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() }, sign: vi.fn(), singleSign: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
import { handleListener } from "@/lib/listener.server";
const owner = "00000000-0000-4000-8000-000000000001", device = "00000000-0000-4000-8000-000000000002";
const request = (action: string, token = `rml_${"a".repeat(64)}`) => new Request(`http://localhost:8080/api/public/listener/v1/${action}`, { headers: { Authorization: `Bearer ${token}` } });
const episode = (id: string, audio_path: string | null = null, audio_url: string | null = "https://example.com/audio.mp3") => ({ id, user_id: owner, is_sample: false, title: id, description: "Fixture", station_id: "chapter", publisher: null, artwork_url: null, duration_seconds: 90, created_at: "2026-12-07T00:00:00Z", audio_status: "ready", audio_url, audio_path });
let rows: ReturnType<typeof episode>[], state: { episode_id: string | null; queue_ids: string[]; last_source?: string | null; last_source_at?: string | null } | null;
let queries: { table: string; filters: [string, unknown][]; ids: string[] | null; limit: ReturnType<typeof vi.fn>; range: ReturnType<typeof vi.fn> }[];
function from(table: string) {
  const record = { table, filters: [] as [string, unknown][], ids: null as string[] | null, limit: vi.fn(), range: vi.fn() }; queries.push(record);
  const q = {
    select: vi.fn(() => q), eq: vi.fn((key: string, value: unknown) => { record.filters.push([key, value]); return q; }),
    in: vi.fn((_key: string, ids: string[]) => { record.ids = ids; return q; }), order: vi.fn(() => q),
    limit: record.limit, range: record.range, maybeSingle: vi.fn(() => q),
    then: (resolve: (value: unknown) => unknown) => {
      const data = table === "profiles" ? { playback_speed: 1.3, podcast_playback_speed: 1.5 } : table === "listening_states" ? state : table === "episodes" ? rows.filter(e => (!record.ids || record.ids.includes(e.id)) && record.filters.every(([key, value]) => e[key as keyof typeof e] === value)) : table === "playback_progress" ? [{ episode_id: "b", position_seconds: 12.345, completed: true }] : [{ episode_id: "b" }];
      return Promise.resolve({ data, error: null }).then(resolve);
    },
  };
  record.limit.mockReturnValue(q); record.range.mockReturnValue(q); return q;
}
describe("Listener queue and batched audio signing", () => {
  beforeEach(() => {
    vi.clearAllMocks(); queries = []; rows = [episode("a"), episode("b"), episode("current"), episode("unrelated")]; state = { queue_ids: ["b", "a"], episode_id: "current" };
    mock.rpc.mockResolvedValue({ data: { id: device, user_id: owner, name: "Car" }, error: null }); mock.from.mockImplementation(from);
    mock.storage.from.mockReturnValue({ createSignedUrls: mock.sign, createSignedUrl: mock.singleSign });
    mock.sign.mockImplementation(async (paths: string[]) => ({ data: paths.map(path => ({ path, signedUrl: `https://example.com/${path}`, error: null })).reverse(), error: null }));
  });
  it("returns queue order, appends current once and uses the same episode DTO as episodes", async () => {
    const response = await handleListener(request("queue?limit=1&offset=1000"), "queue"); const body = await response.json();
    expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body).toMatchObject({ ok: true, playback_speed: 1.3, current_episode_id: "current", queue_ids: ["b", "a"] });
    expect(body.episodes.map((e: { id: string }) => e.id)).toEqual(["b", "a", "current"]);
    expect(body.episodes[0]).toMatchObject({ position_seconds: 12.345, completed: true, saved: true, station_id: "chapter", publisher: null, playback_speed_kind: "podcast" });
    expect(queries.find(q => q.table === "episodes")?.ids).toEqual(["b", "a", "current"]);
    for (const q of queries) { expect(q.limit).not.toHaveBeenCalled(); expect(q.range).not.toHaveBeenCalled(); }
    const all = await (await handleListener(request("episodes"), "episodes")).json();
    expect(body.episodes[0]).toEqual(all.episodes.find((e: { id: string }) => e.id === "b"));
    state = { queue_ids: ["b", "a"], episode_id: "b" };
    const current = await (await handleListener(request("queue"), "queue")).json();
    expect(current.episodes.map((e: { id: string }) => e.id)).toEqual(["b", "a"]);
    expect(current.current_queue_index).toBe(0);
  });
  it("omits deleted, foreign and sample queue episodes and invalid current IDs", async () => {
    state = { queue_ids: ["b", "deleted", "foreign", "sample", "a"], episode_id: "deleted" };
    rows.push({ ...episode("foreign"), user_id: device }, { ...episode("sample"), is_sample: true });
    const r = await handleListener(request("queue"), "queue"); expect(r.status).toBe(200);
    const body = await r.json(); expect(body.queue_ids).toEqual(["b", "a"]); expect(body.current_episode_id).toBeNull(); expect(body.episodes.map((e: { id: string }) => e.id)).toEqual(["b", "a"]);
    expect(queries.find(q => q.table === "episodes")?.filters).toContainEqual(["user_id", owner]); expect(queries.find(q => q.table === "episodes")?.filters).toContainEqual(["is_sample", false]);
  });
  it("returns empty data for missing state", async () => {
    state = null; const body = await (await handleListener(request("queue"), "queue")).json();
    expect(body).toEqual({ ok: true, playback_speed: 1.3, podcast_playback_speed: 1.5, current_episode_id: null, queue_ids: [], current_queue_index: null, playback_updated_at: null, queue_updated_at: null, last_source: null, last_source_at: null, episodes: [] }); expect(mock.sign).not.toHaveBeenCalled();
  });
  it.each(["queue/state", "queue", "episodes"])("%s returns the saved source and timestamp without mutating state", async action => {
    state = { queue_ids: ["b", "a"], episode_id: "current", last_source: "music", last_source_at: "2026-12-10T01:00:00Z" };
    const body = await (await handleListener(request(action), action === "episodes" ? "episodes" : "queue")).json();
    expect(body).toMatchObject({ last_source: "music", last_source_at: "2026-12-10T01:00:00Z", queue_ids: ["b", "a"], current_episode_id: "current" });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("rejects a missing token before any private access", async () => {
    const r = await handleListener(request("queue", ""), "queue"); expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" });
    expect(r.headers.get("Cache-Control")).toBe("private, no-store"); expect(mock.from).not.toHaveBeenCalled(); expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.sign).not.toHaveBeenCalled();
  });
  it.each(["queue", "episodes"] as const)("%s signs all private paths once for six hours, matching by path", async action => {
    rows = [episode("a", `${owner}/a.mp3`, null), episode("b", `${owner}/b.mp3`, null), episode("current", `${owner}/a.mp3`, null), episode("publisher", `${device}/ignored.mp3`)];
    state = { queue_ids: ["b", "a", "publisher"], episode_id: "current" };
    const r = await handleListener(request(action), action); expect(r.status).toBe(200); const body = await r.json();
    expect(mock.sign).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining([`${owner}/a.mp3`, `${owner}/b.mp3`]), 21600);
    expect(mock.sign.mock.calls[0]?.[0]).toHaveLength(2); expect(mock.singleSign).not.toHaveBeenCalled();
    expect(body.episodes.find((e: { id: string }) => e.id === "a").audio_url).toBe(`https://example.com/${owner}/a.mp3`);
    expect(body.episodes.find((e: { id: string }) => e.id === "publisher").audio_url).toBe("https://example.com/audio.mp3");
  });
  it.each(["queue", "episodes"] as const)("%s refuses foreign paths before signing", async action => {
    rows = [episode("b", `${device}/b.mp3`, null)]; const r = await handleListener(request(action), action);
    expect(r.status).toBe(503); expect(await r.json()).toEqual({ ok: false, error: "Audio unavailable." }); expect(mock.sign).not.toHaveBeenCalled();
  });
  it.each(["queue", "episodes"] as const)("%s rejects failed and incomplete signing batches safely", async action => {
    rows = [episode("b", `${owner}/b.mp3`, null)];
    for (const result of [{ data: null, error: { message: "private detail" } }, { data: [], error: null }, { data: [{ path: `${owner}/b.mp3`, signedUrl: "", error: "private detail" }], error: null }]) {
      mock.sign.mockResolvedValueOnce(result); const r = await handleListener(request(action), action);
      expect(r.status).toBe(503); expect(await r.json()).toEqual({ ok: false, error: "Audio unavailable." });
    }
  });
});