import { beforeEach, describe, expect, it, vi } from "vitest";
import { musicConnection, spotifyCall } from "@/lib/music-spotify.server";
import { readLikedSongs, importLikedSongs } from "@/lib/music-library.server";
import { exportMusicPage } from "@/lib/music.server";
import { MUSIC_SCOPES, candidateKey } from "@/lib/music";
import { likedSongsImportInput } from "@/lib/music-library";

vi.mock("@/lib/music-spotify.server", async (original) => ({
  ...await original<typeof import("@/lib/music-spotify.server")>(),
  musicConnection: vi.fn(), spotifyCall: vi.fn(),
}));
const owner = "00000000-0000-4000-8000-000000000001";
const id = "a".repeat(22);
const secondId = "b".repeat(22);
const track = { id, uri: `spotify:track:${id}`, name: "All Too Well (10 Minute Version) (Taylor's Version)",
  artists: [{ name: "Taylor Swift" }], album: { name: "Fixture album", images: [] }, duration_ms: 613000, explicit: true };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(musicConnection).mockResolvedValue({ connected: true, scopes: ["user-library-read"], last_error: null } as never);
  vi.mocked(spotifyCall).mockResolvedValue({ items: [{ track }], total: 1 });
});
function database(existing: Record<string, unknown>[] = []) {
  const stored = [...existing];
  const upsert = vi.fn((rows: Record<string, unknown>[], options: { ignoreDuplicates: boolean }) => ({ select: async () => {
    const inserted = rows.filter((r) => !stored.some((old) => old["normalized_key"] === r["normalized_key"]));
    if (!options.ignoreDuplicates) throw new Error("Fixture requires preservation");
    stored.push(...inserted);
    return { data: inserted.map((_, i) => ({ id: String(i) })), error: null };
  } }));
  return { stored, upsert, db: { from: vi.fn(() => ({ upsert })) } };
}
describe("explicit Spotify Liked Songs import", () => {
  it("requests library read permission without writing to the library", () => {
    expect(MUSIC_SCOPES).toContain("user-library-read");
    expect(MUSIC_SCOPES).not.toContain("user-library-modify");
  });
  it("reviews a bounded page without importing or inspecting listening history", async () => {
    vi.mocked(spotifyCall).mockResolvedValue({ items: Array.from({ length: 50 }, () => ({ track })), total: 100 });
    const page = await readLikedSongs(owner, 0);
    expect(page.nextOffset).toBe(50);
    expect(spotifyCall).toHaveBeenCalledExactlyOnceWith(owner, "/me/tracks?limit=50&offset=0");
  });
  it("requires reconnect when library access was not granted", async () => {
    vi.mocked(musicConnection).mockResolvedValue({ connected: true, scopes: [], last_error: null } as never);
    await expect(readLikedSongs(owner, 0)).rejects.toMatchObject({ code: "library_permission_required" });
    expect(spotifyCall).not.toHaveBeenCalled();
  });
  it("imports only the explicitly selected exact recording, retaining provider provenance", async () => {
    vi.mocked(spotifyCall).mockResolvedValue({ items: [{ track }, { track: { ...track, id: secondId, name: "Unselected song" } }], total: 2 });
    const fixture = database();
    expect(await importLikedSongs(fixture.db as never, owner, { offset: 0, ids: [id] })).toEqual({ imported: 1, preserved: 0 });
    expect(fixture.stored).toHaveLength(1);
    expect(fixture.stored[0]).toMatchObject({ title: track.name, spotify_id: id, source: "spotify_library", category: "favorite", loved: true, resolution_status: "matched", spotify_duration_ms: 613000, duration_ms: null, spotify_explicit: true, explicit_content: null, user_id: owner });
    expect(spotifyCall).toHaveBeenCalledExactlyOnceWith(owner, "/me/tracks?limit=50&offset=0");
  });
  it("preserves an existing excluded/snoozed song and remains duplicate-safe on retry", async () => {
    const previous = { normalized_key: candidateKey(track.name, "Taylor Swift"), excluded: true, snoozed_until: "2030-01-01T00:00:00Z", category: "familiar", spotify_id: secondId };
    const fixture = database([previous]);
    expect(await importLikedSongs(fixture.db as never, owner, { offset: 0, ids: [id] })).toEqual({ imported: 0, preserved: 1 });
    expect(fixture.stored).toEqual([previous]);
    const fresh = database();
    await importLikedSongs(fresh.db as never, owner, { offset: 0, ids: [id] });
    expect(await importLikedSongs(fresh.db as never, owner, { offset: 0, ids: [id] })).toEqual({ imported: 0, preserved: 1 });
    expect(fresh.stored).toHaveLength(1);
  });
  it("rejects IDs not present on the freshly reread owner page", async () => {
    const fixture = database();
    await expect(importLikedSongs(fixture.db as never, owner, { offset: 0, ids: [secondId] })).rejects.toMatchObject({ code: "library_changed" });
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
  it("skips local, missing and unavailable recordings", async () => {
    vi.mocked(spotifyCall).mockResolvedValue({ items: [{ track: null }, { track: { ...track, is_local: true } }, { track: { ...track, is_playable: false } }], total: 3 });
    expect(await readLikedSongs(owner, 0)).toMatchObject({ tracks: [], skipped: 3, nextOffset: null });
  });
  it("bounds selection to 50 IDs and rejects empty selections", () => {
    expect(likedSongsImportInput.safeParse({ ids: [], offset: 0 }).success).toBe(false);
    expect(likedSongsImportInput.safeParse({ ids: Array(51).fill(id), offset: 0 }).success).toBe(false);
  });
  it("keeps Spotify-sourced collection rows out of independent exports", async () => {
    const neq = vi.fn(); const eq = vi.fn();
    const q = { select: () => q, eq: (...args: unknown[]) => { eq(...args); return q; }, neq: (...args: unknown[]) => { neq(...args); return q; }, order: () => q, range: async () => ({ data: [], error: null }) };
    await exportMusicPage({ from: () => q } as never, owner, 0);
    expect(neq).toHaveBeenCalledWith("source", "spotify_library");
    expect(eq).toHaveBeenCalledWith("user_id", owner);
  });
});