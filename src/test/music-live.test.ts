import { beforeEach, describe, expect, it, vi } from "vitest";
import { startLiveMusic, refreshLiveMusic, applyLiveFeedback, readLiveMusic, settleLiveRebuilds } from "@/lib/music-live.server";
import { generateMusic, syncMusic, controlMusic, rememberMusicSource, readMusicPreferences } from "@/lib/music.server";
import { spotifyCall, MusicError } from "@/lib/music-spotify.server";
import { musicConfigSchema } from "@/lib/music";

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return mocks.admin; } }));
vi.mock("@/lib/music.server", async (original) => ({ ...await original<typeof import("@/lib/music.server")>(), generateMusic: vi.fn(), syncMusic: vi.fn(), controlMusic: vi.fn(), rememberMusicSource: vi.fn(), readMusicPreferences: vi.fn() }));
vi.mock("@/lib/music-spotify.server", async (original) => ({ ...await original<typeof import("@/lib/music-spotify.server")>(), spotifyCall: vi.fn() }));
const owner = "00000000-0000-4000-8000-000000000001";
const station = "00000000-0000-4000-8000-000000000002";
const mixId = "00000000-0000-4000-8000-000000000003";
const candidateId = "00000000-0000-4000-8000-000000000004";
const mappingId = "00000000-0000-4000-8000-000000000005";
const claimId = "00000000-0000-4000-8000-000000000006";
const spotifyId = "a".repeat(22);
const selected = { id: candidateId, title: "Fixture song", artist: "Fixture artist", category: "favorite" as const, reason: "Explicit favorite", relaxed: [], duration_ms: 180000, duration_source: "spotify" as const };
function fixture() {
  const mapping: Record<string, unknown> = { id: mappingId, user_id: owner, station_id: station, mix_id: mixId, spotify_playlist_id: "fixture-playlist", sync_status: "ready", radio_enabled: true, radio_revision: 0, radio_applied_revision: 0, radio_claim_id: claimId, radio_tail_track: null, radio_error: null };
  const eq = vi.fn();
  const rpc = vi.fn(async (name: string) => {
    if (name === "music_radio_claim") { if (mapping["sync_status"] !== "ready") return { data: null, error: null }; mapping["sync_status"] = "syncing"; return { data: { ...mapping }, error: null }; }
    return { data: null, error: null };
  });
  const db = { rpc, from: (table: string) => {
    const row: Record<string, unknown> = table === "music_playlist_mappings" ? mapping : table === "music_candidates" ? { id: candidateId, user_id: owner, spotify_id: spotifyId } : table === "music_mixes" ? { id: mixId, user_id: owner, tracks: [selected] } : { id: station, user_id: owner };
    const filters: [string, unknown][] = []; let changes: Record<string, unknown> | null = null;
    const run = async () => { const matches = filters.every(([key, value]) => row[key] === value); if (matches && changes) Object.assign(row, changes); return { data: matches ? row : null, error: null }; };
    const q = { select: () => q, eq: (key: string, value: unknown) => { eq(key, value); filters.push([key, value]); return q; }, limit: () => q, upsert: () => q, update: (fields: Record<string, unknown>) => { changes = fields; return q; }, single: run, maybeSingle: run, then: (resolve: (value: unknown) => unknown) => run().then(resolve) };
    return q;
  } };
  return { db, rpc, mapping, eq };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readMusicPreferences).mockResolvedValue(musicConfigSchema.parse({}));
  vi.mocked(generateMusic).mockResolvedValue({ id: mixId, tracks: [selected], duration_ms: 180000 } as never);
  vi.mocked(syncMusic).mockResolvedValue({ playlist_id: "fixture-playlist", url: "https://open.spotify.com/playlist/fixture-playlist", tracks: 1 });
  vi.mocked(controlMusic).mockResolvedValue({ ok: true });
  vi.mocked(spotifyCall).mockResolvedValue({ context: { uri: "spotify:playlist:fixture-playlist" }, item: { id: spotifyId }, is_playing: true, device: { id: "fixture-device" } });
});
describe("one-step evolving music", () => {
  it("handles generation and delivery before Play, using the stable owner station", async () => {
    const f = fixture(); mocks.admin = f.db;
    await startLiveMusic(f.db as never, owner, {});
    expect(generateMusic).toHaveBeenCalledWith(f.db, owner, { station_id: station, ready_only: true });
    expect(syncMusic).toHaveBeenCalledWith(f.db, owner, { mix_id: mixId, separate: false });
    expect(vi.mocked(syncMusic).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(controlMusic).mock.invocationCallOrder[0]!);
    expect(f.rpc).toHaveBeenCalledWith("music_radio_activate", { p_user: owner, p_mix: mixId });
  });
  it("disables shuffle before starting a freshly prepared radio mix", async () => {
    const f = fixture(); mocks.admin = f.db;
    await startLiveMusic(f.db as never, owner, {});
    expect(spotifyCall).toHaveBeenCalledWith(owner, "/me/player/shuffle?state=false", { method: "PUT" });
    expect(vi.mocked(spotifyCall).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(controlMusic).mock.invocationCallOrder[0]!);
  });
  it("targets the chosen device before fresh radio playback", async () => {
    const f = fixture(); mocks.admin = f.db;
    vi.mocked(spotifyCall).mockResolvedValue({ context: null });
    await startLiveMusic(f.db as never, owner, { station_id: station, device_id: "new-device" });
    expect(spotifyCall).toHaveBeenCalledWith(owner, "/me/player/shuffle?state=false&device_id=new-device", { method: "PUT" });
    expect(vi.mocked(spotifyCall).mock.invocationCallOrder.at(-1)).toBeLessThan(vi.mocked(controlMusic).mock.invocationCallOrder[0]!);
  });
  it.each([false, true])("continues radio playback after shuffle fails (handoff: %s)", async handoff => {
    const f = fixture(); mocks.admin = f.db;
    vi.mocked(spotifyCall).mockImplementation(async (_owner, path) => {
      if (path.startsWith("/me/player/shuffle?")) throw new MusicError(503, "unavailable", "Shuffle unavailable");
      return { context: { uri: "spotify:playlist:fixture-playlist" } };
    });
    expect(await startLiveMusic(f.db as never, owner, { station_id: station, ...(handoff ? { device_id: "new-device" } : {}) })).toEqual({ ok: true, mix_id: mixId });
    if (handoff) expect(spotifyCall).toHaveBeenCalledWith(owner, "/me/player", { method: "PUT", body: JSON.stringify({ device_ids: ["new-device"], play: true }) });
    else expect(controlMusic).toHaveBeenCalled();
  });
  it("records music after handing an already-playing Supermix to another device", async () => {
    const f = fixture(); mocks.admin = f.db;
    await startLiveMusic(f.db as never, owner, { station_id: station, device_id: "new-device" });
    expect(rememberMusicSource).toHaveBeenCalledWith(f.db, owner);
    expect(vi.mocked(spotifyCall).mock.invocationCallOrder.at(-1)).toBeLessThan(vi.mocked(rememberMusicSource).mock.invocationCallOrder[0]!);
    expect(generateMusic).not.toHaveBeenCalled();
    expect(spotifyCall).toHaveBeenNthCalledWith(2, owner, "/me/player/shuffle?state=false&device_id=new-device", { method: "PUT" });
    expect(spotifyCall).toHaveBeenNthCalledWith(3, owner, "/me/player", { method: "PUT", body: JSON.stringify({ device_ids: ["new-device"], play: true }) });
  });
  it("likes rebuild future choices without any Play, Seek or Next command", async () => {
    const f = fixture(); mocks.admin = f.db;
    expect(await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "up", days: 30 })).toMatchObject({ saved: true, radio_status: "updating" });
    await settleLiveRebuilds();
    expect(generateMusic).toHaveBeenCalledWith(f.db, owner, expect.objectContaining({ current_spotify_id: spotifyId, ready_only: true }));
    expect(syncMusic).toHaveBeenCalledWith(f.db, owner, expect.objectContaining({ claimed: { id: mappingId, claim_id: claimId } }));
    expect(controlMusic).not.toHaveBeenCalled();
    expect(spotifyCall).toHaveBeenCalledExactlyOnceWith(owner, "/me/player");
  });
  it("can skip a disliked current song only on this app's active playlist and device", async () => {
    const f = fixture(); mocks.admin = f.db;
    await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "down", days: 30 });
    expect(controlMusic).toHaveBeenCalledExactlyOnceWith(f.db, owner, { command: "next", device_id: "fixture-device" });
  });
  it("finishes the current song when immediate dislike skipping is off", async () => {
    const f = fixture(); mocks.admin = f.db;
    vi.mocked(readMusicPreferences).mockResolvedValue(musicConfigSchema.parse({ skip_disliked: false }));
    await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "down", days: 30 });
    expect(controlMusic).not.toHaveBeenCalled();
  });
  it("never skips or takes over an unrelated Spotify context", async () => {
    const f = fixture(); mocks.admin = f.db;
    vi.mocked(spotifyCall).mockResolvedValue({ context: { uri: "spotify:playlist:unrelated" }, item: { id: spotifyId }, is_playing: true });
    await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "down", days: 30 });
    await settleLiveRebuilds();
    expect(controlMusic).not.toHaveBeenCalled();
    expect(generateMusic).toHaveBeenCalledWith(f.db, owner, { station_id: station, ready_only: true });
  });
  it("does not turn Skip into a preference or live rebuild", async () => {
    const f = fixture(); mocks.admin = f.db;
    await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "skip", days: 30 });
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(generateMusic).not.toHaveBeenCalled();
  });
  it("preserves uncertain delivery and saved feedback without replaying mutations", async () => {
    const f = fixture(); mocks.admin = f.db;
    vi.mocked(syncMusic).mockImplementation(async () => { f.mapping["sync_status"] = "uncertain"; throw new MusicError(503, "provider_uncertain", "Unconfirmed fixture"); });
    expect(await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "up", days: 30 })).toMatchObject({ saved: true, radio_status: "updating" });
    await settleLiveRebuilds();
    expect(f.mapping["sync_status"]).toBe("uncertain");
    expect(await refreshLiveMusic(f.db as never, owner)).toEqual({ status: "inactive_or_busy" });
    expect(syncMusic).toHaveBeenCalledTimes(1);
  });
  it("refills near the end only in the active context and does not repeatedly refill the same tail", async () => {
    const f = fixture(); mocks.admin = f.db;
    expect((await readLiveMusic(owner, spotifyId, "spotify:playlist:fixture-playlist", true)).should_refresh).toBe(true);
    expect((await readLiveMusic(owner, spotifyId, "spotify:playlist:unrelated", true)).should_refresh).toBe(false);
    f.mapping["radio_tail_track"] = spotifyId;
    expect((await readLiveMusic(owner, spotifyId, "spotify:playlist:fixture-playlist", true)).should_refresh).toBe(false);
    expect(f.eq).toHaveBeenCalledWith("user_id", owner);
  });
  it("responds to feedback before the playlist rebuild finishes", async () => {
    const f = fixture(); mocks.admin = f.db;
    let release!: () => void;
    vi.mocked(syncMusic).mockImplementation(() => new Promise((resolve) => { release = () => resolve({ playlist_id: "fixture-playlist", url: "", tracks: 1 }); }));
    for (const action of ["up", "unlike"]) {
      f.mapping["sync_status"] = "ready";
      expect(await applyLiveFeedback(f.db as never, owner, { id: candidateId, action, days: 30 })).toEqual({ saved: true, radio_status: "updating" });
      await vi.waitFor(() => expect(syncMusic).toHaveBeenCalled());
      expect(f.mapping["sync_status"]).toBe("syncing");
      release(); await settleLiveRebuilds(); vi.mocked(syncMusic).mockClear();
    }
  });
  it("sends Next for a disliked current song before the rebuild starts", async () => {
    const f = fixture(); mocks.admin = f.db;
    expect(await applyLiveFeedback(f.db as never, owner, { id: candidateId, action: "down", days: 30 })).toEqual({ saved: true, radio_status: "updating" });
    expect(controlMusic).toHaveBeenCalledExactlyOnceWith(f.db, owner, { command: "next", device_id: "fixture-device" });
    await settleLiveRebuilds();
    expect(vi.mocked(controlMusic).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(generateMusic).mock.invocationCallOrder[0]!);
    expect(f.rpc.mock.calls.findIndex(([n]) => n === "music_radio_claim")).toBeGreaterThan(-1);
  });
});
