// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { musicPlayback } from "@/lib/music.server";
import { handleMusicListener } from "@/lib/music-listener.server";
import { spotifyCall } from "@/lib/music-spotify.server";

const mocks = vi.hoisted(() => ({ from: vi.fn(), eq: vi.fn(), ids: vi.fn(), authenticate: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/music-live.server", () => ({ readLiveMusic: vi.fn(async () => ({ enabled: true, tracks: [] })) }));
vi.mock("@/lib/listener.server", () => ({ authenticateListener: mocks.authenticate }));
vi.mock("@/lib/music-spotify.server", async original => ({ ...await original<typeof import("@/lib/music-spotify.server")>(), spotifyCall: vi.fn() }));

const owner = "00000000-0000-4000-8000-000000000001";
const song = (id: string, images = [{ url: `https://i.scdn.co/image/${id}` }]) => ({
  id, name: `Song ${id}`, uri: `spotify:track:${id}`, duration_ms: 123000, explicit: false,
  artists: [{ name: "Artist" }, { name: "Guest" }], album: { name: "Album", images },
});
let queue: unknown;
let state: unknown;
let lookupError: boolean;
beforeEach(() => {
  vi.clearAllMocks();
  queue = { queue: [song("third"), song("first"), song("third"), song("ignored")] };
  state = { is_playing: true, shuffle_state: true, progress_ms: 42, item: song("current") };
  lookupError = false;
  const q = { select: () => q, eq: mocks.eq.mockImplementation(() => q),
    in: mocks.ids.mockImplementation(() => q), order: () => q,
    limit: async () => ({ data: [{ id: "candidate-third", spotify_id: "third" }], error: lookupError ? {} : null }) };
  mocks.from.mockReturnValue(q);
  mocks.authenticate.mockResolvedValue({ device: { user_id: owner }, db: {} });
  vi.mocked(spotifyCall).mockImplementation(async (_owner, path) => {
    if (path === "/me/player/queue") return queue;
    if (path === "/me/player/devices") return { devices: [] };
    return state;
  });
});
describe("Spotify actual upcoming queue", () => {
  it("keeps Spotify order and duplicates, caps at three, and batch-matches only this owner's candidates", async () => {
    const out = await musicPlayback(owner);
    expect(out.up_next).toEqual([
      { spotify_id: "third", candidate_id: "candidate-third", title: "Song third", artist: "Artist, Guest", duration_ms: 123000, artwork_url: "https://i.scdn.co/image/third" },
      { spotify_id: "first", candidate_id: null, title: "Song first", artist: "Artist, Guest", duration_ms: 123000, artwork_url: "https://i.scdn.co/image/first" },
      { spotify_id: "third", candidate_id: "candidate-third", title: "Song third", artist: "Artist, Guest", duration_ms: 123000, artwork_url: "https://i.scdn.co/image/third" },
    ]);
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("music_candidates");
    expect(mocks.eq).toHaveBeenCalledExactlyOnceWith("user_id", owner);
    expect(mocks.ids).toHaveBeenCalledExactlyOnceWith("spotify_id", ["third", "first"]);
    expect(out.state?.shuffle_state).toBe(true);
  });
  it.each([{ images: [] }, { images: [{ url: "http://i.scdn.co/image/a" }] }, { images: [{ url: "invalid" }, { url: "https://i.scdn.co/image/b" }] }])("returns null artwork for missing or non-HTTPS first images: %j", async ({ images }) => {
    queue = { queue: [song("a", images)] };
    expect((await musicPlayback(owner)).up_next[0]?.artwork_url).toBeNull();
  });
  it("uses the first HTTPS album image, not a later one", async () => {
    queue = { queue: [song("a", [{ url: "https://i.scdn.co/image/a" }, { url: "https://i.scdn.co/image/b" }])] };
    expect((await musicPlayback(owner)).up_next[0]?.artwork_url).toBe("https://i.scdn.co/image/a");
  });
  it.each([null, {}, { queue: [] }])("keeps playback available when the queue is absent or empty: %j", async value => {
    queue = value;
    const out = await musicPlayback(owner);
    expect(out.up_next).toEqual([]); expect(out.state?.is_playing).toBe(true);
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("keeps playback available when Spotify queue requests fail", async () => {
    vi.mocked(spotifyCall).mockImplementation(async (_owner, path) => {
      if (path === "/me/player/queue") throw new Error("Queue unavailable");
      return path === "/me/player/devices" ? { devices: [] } : state;
    });
    expect(await musicPlayback(owner)).toMatchObject({ up_next: [], state: { is_playing: true } });
  });
  it("keeps song metadata with null candidate IDs if storage lookup fails", async () => {
    lookupError = true;
    expect((await musicPlayback(owner)).up_next.map(t => t.candidate_id)).toEqual([null, null, null]);
  });
  it("skips unsupported items without pulling later songs into the first three", async () => {
    queue = { queue: [null, song("first"), {}, song("ignored")] };
    expect((await musicPlayback(owner)).up_next.map(t => t.spotify_id)).toEqual(["first"]);
  });
  it("passes false shuffle through and does not invent it for missing state", async () => {
    state = { is_playing: true, progress_ms: 0, shuffle_state: false };
    expect((await musicPlayback(owner)).state?.shuffle_state).toBe(false);
    state = { is_playing: true, progress_ms: 0 };
    expect((await musicPlayback(owner)).state).not.toHaveProperty("shuffle_state");
    state = null;
    expect((await musicPlayback(owner)).state).toBeNull();
  });
  it("returns the shared playback fields inside the authenticated Android response", async () => {
    const response = await handleMusicListener(new Request("https://mickeyradio.com/api/public/listener/v1/music/playback"), "playback");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ ok: true, data: { up_next: [expect.objectContaining({ spotify_id: "third" }), expect.anything(), expect.anything()], state: { shuffle_state: true } } });
  });
});