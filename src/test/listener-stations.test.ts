// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
import { handleListener } from "@/lib/listener.server";
import { buildListenerStations, listenerStationMetadata, type ListenerStationCount } from "@/lib/listener-stations";
import { stations } from "@/lib/radio";
const owner = "00000000-0000-4000-8000-000000000001", device = "00000000-0000-4000-8000-000000000002";
const token = `rml_${"a".repeat(64)}`;
const request = (path: string, auth = token) => new Request(`http://localhost:8080/api/public/listener/v1/${path}`, { headers: { Authorization: `Bearer ${auth}` } });
const row = (station_id: string, episode_count = 2, podcast = false): ListenerStationCount => ({ station_id, podcast, episode_count, playable_count: 1, latest_episode_at: "2026-12-07T00:00:00Z" });
function query(data: unknown) {
  const q = { select: vi.fn(), eq: vi.fn(), is: vi.fn(), or: vi.fn(), in: vi.fn(), order: vi.fn(), limit: vi.fn(), range: vi.fn(), maybeSingle: vi.fn(), then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve) };
  for (const key of ["select", "eq", "is", "or", "in", "order", "limit", "range", "maybeSingle"] as const) q[key].mockReturnValue(q);
  return q;
}
describe("Listener station browsing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_authenticate" ? { id: device, user_id: owner, name: "Test car" } : [row("morning"), row("new_station"), row("curiosity", 3, true)], error: null }));
  });
  it("follows registry order and includes every zero-episode station", () => {
    const result = buildListenerStations([row("morning")]);
    expect(result.slice(0, stations.length).map(s => s.id)).toEqual(stations.map(s => s.id));
    expect(result.find(s => s.id === "chapter")).toMatchObject({ episode_count: 0, playable_count: 0, latest_episode_at: null });
    expect(result.every(s => s.artwork_url === null || s.artwork_url.startsWith("https://"))).toBe(true);
  });
  it("adds each unregistered ID once with truthful metadata after registry entries", () => {
    const result = buildListenerStations([row("new_station"), row("new_station", 1, true)]);
    expect(result[stations.length]).toEqual({ id: "new_station", name: "New Station", tag: null, description: null, artwork_url: null, episode_count: 2, playable_count: 1, latest_episode_at: "2026-12-07T00:00:00Z" });
    expect(result.filter(s => s.id === "new_station")).toHaveLength(1);
    expect(listenerStationMetadata("TECH-extra").name).toBe("Tech Extra");
  });
  it("separates publisher podcasts from station counts and appends the podcasts entry", () => {
    const result = buildListenerStations([row("curiosity", 3, true), row("morning", 1, true)]);
    expect(result.at(-1)).toMatchObject({ id: "podcasts", name: "Podcasts", episode_count: 4, playable_count: 2 });
    expect(result.find(s => s.id === "curiosity")?.episode_count).toBe(0);
    expect(buildListenerStations([]).at(-1)).toMatchObject({ id: "podcasts", episode_count: 0, latest_episode_at: null });
  });
  it("scopes catalogue aggregates to the verified device and keeps responses private", async () => {
    const r = await handleListener(request("stations?user_id=other"), "stations");
    expect(r.status).toBe(200); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.rpc).toHaveBeenCalledWith("listener_station_counts", { p_device: device });
    // Preparation is an extra: when it cannot be read, browsing still answers with no status.
    const body = await r.json() as { stations: { preparation: unknown }[] };
    expect(body.stations.length).toBeGreaterThan(0); expect(body.stations.every(s => s.preparation === null)).toBe(true);
  });
  it("denies missing, worker, revoked and non-owner credentials before reading aggregates", async () => {
    for (const auth of ["", "bad", `rmw_${"a".repeat(64)}`]) expect((await handleListener(request("stations", auth), "stations")).status).toBe(401);
    mock.rpc.mockResolvedValue({ data: null, error: null });
    expect((await handleListener(request("stations"), "stations")).status).toBe(401);
    expect(mock.rpc).not.toHaveBeenCalledWith("listener_station_counts", expect.anything());
  });
  it("filters owner station episodes before offset and preserves newest ordering", async () => {
    const queries: ReturnType<typeof query>[] = [];
    mock.from.mockImplementation(table => { const q = query(table === "profiles" ? { playback_speed: 1.3, podcast_playback_speed: 1.5 } : table === "listening_states" ? null : []); queries.push(q); return q; });
    const r = await handleListener(request("episodes?station_id=new_station&offset=5&limit=3&user_id=other"), "episodes");
    expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ episodes: [], queue_ids: [], current_episode_id: null });
    expect(queries[0]?.eq).toHaveBeenCalledWith("station_id", "new_station"); expect(queries[0]?.is).toHaveBeenCalledWith("publisher", null);
    expect(queries[0]?.range).toHaveBeenCalledWith(5, 7); expect(queries[0]?.order).toHaveBeenCalledWith("created_at", { ascending: false });
    for (const q of queries.slice(0, -1)) expect(q.eq).toHaveBeenCalledWith("user_id", owner);
    expect(queries.at(-1)?.eq).toHaveBeenCalledWith("id", owner);
    expect(queries[0]?.eq).toHaveBeenCalledWith("is_sample", false);
  });
  it("filters the synthetic podcasts group without rewriting original episode station IDs", async () => {
    const q = query([]); mock.from.mockImplementation(table => table === "profiles" ? query({ playback_speed: 1.3, podcast_playback_speed: 1.5 }) : table === "listening_states" ? query(null) : q);
    const r = await handleListener(request("episodes?station_id=podcasts"), "episodes"); expect(r.status).toBe(200);
    expect(q.or).toHaveBeenCalledWith("publisher.not.is.null,station_id.eq.podcasts");
  });
  it("returns 400 for unknown station IDs and invalid paging without querying episodes", async () => {
    for (const search of ["station_id=foreign_station", "offset=-1", "offset=1001", "offset=1.5", "limit=0", "limit=101"]) expect((await handleListener(request(`episodes?${search}`), "episodes")).status).toBe(400);
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("keeps unfiltered calls compatible and gives unregistered episodes no borrowed artwork", async () => {
    const e = { id: "unknown-episode", title: "Test episode", description: "", station_id: "new_station", publisher: null, artwork_url: null, duration_seconds: 10, created_at: "2026-12-07T00:00:00Z", audio_status: "ready", audio_url: "https://example.com/test.mp3", audio_path: null };
    const q = query([e]); mock.from.mockImplementation(table => table === "episodes" ? q : query(table === "profiles" ? { playback_speed: 1.3, podcast_playback_speed: 1.5 } : table === "listening_states" ? null : []));
    const r = await handleListener(request("episodes"), "episodes"); expect(r.status).toBe(200);
    expect((await r.json()).episodes[0]).toMatchObject({ station_id: "new_station", station_name: "New Station", station_artwork_url: null, audio_status: "ready" });
    expect(q.limit).toHaveBeenCalledWith(60); expect(q.range).not.toHaveBeenCalled(); expect(q.is).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalledWith("listener_station_counts", expect.anything());
  });
});