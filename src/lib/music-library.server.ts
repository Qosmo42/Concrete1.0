import { z } from "zod";
import { candidateInput, candidateKey } from "./music";
import { MusicError, musicConnection, spotifyCall, spotifyTrackSchema, type MusicDB } from "./music-spotify.server";
import type { likedSongsImportInput } from "./music-library";

const pageSchema = z.object({
  items: z.array(z.object({ track: z.unknown() })).max(50),
  total: z.number().int().nonnegative(),
});

export async function readLikedSongs(owner: string, offset: number) {
  const connection = await musicConnection(owner);
  if (!connection.connected) throw new MusicError(409, "not_connected", "Connect Spotify first.");
  if (!connection.scopes.includes("user-library-read"))
    throw new MusicError(403, "library_permission_required", "Reconnect Spotify to allow access to your Liked Songs, then try again.");
  const page = pageSchema.parse(await spotifyCall(owner, `/me/tracks?limit=50&offset=${offset}`));
  const tracks = page.items.flatMap(({ track }) => {
    const parsed = spotifyTrackSchema.extend({ is_local: z.boolean().optional(), is_playable: z.boolean().optional() }).safeParse(track);
    if (!parsed.success || parsed.data.is_local || parsed.data.is_playable === false || !/^[a-zA-Z0-9]{22}$/.test(parsed.data.id)) return [];
    const t = parsed.data;
    const artist = t.artists.map((a) => a.name).join(", ");
    if (!candidateInput.safeParse({ title: t.name, artist, album: t.album.name }).success) return [];
    return [{ id: t.id, title: t.name, artist, album: t.album.name, duration_ms: t.duration_ms, explicit: t.explicit }];
  });
  return { tracks, offset, total: page.total, skipped: page.items.length - tracks.length,
    nextOffset: offset + page.items.length < page.total && page.items.length > 0 ? offset + page.items.length : null };
}

export async function importLikedSongs(db: MusicDB, owner: string, input: z.infer<typeof likedSongsImportInput>) {
  // Re-read the owner's actual page: the browser supplies IDs only, never trusted metadata.
  const page = await readLikedSongs(owner, input.offset);
  const ids = new Set(input.ids);
  const selected = page.tracks.filter((t) => ids.has(t.id));
  if (new Set(selected.map((t) => t.id)).size !== ids.size)
    throw new MusicError(409, "library_changed", "Your Liked Songs changed or a recording is unavailable. Reload this page and select again.");
  const now = new Date().toISOString();
  const rows = selected.map((t) => ({
    ...candidateInput.parse({ title: t.title, artist: t.artist, album: t.album, category: "favorite", source: "spotify_library", source_id: t.id }),
    user_id: owner, normalized_key: candidateKey(t.title, t.artist),
    spotify_id: t.id, spotify_duration_ms: t.duration_ms, spotify_explicit: t.explicit,
    resolved_at: now, resolution_status: "matched", loved: true,
  }));
  const unique = [...new Map(rows.map((r) => [r.normalized_key, r])).values()];
  const result = await db.from("music_candidates").upsert(unique, { onConflict: "user_id,normalized_key", ignoreDuplicates: true }).select("id");
  if (result.error) throw new MusicError(503, "storage_failed", "Favorites could not be saved. Retrying will not duplicate or overwrite existing songs.");
  const imported = result.data?.length ?? 0;
  return { imported, preserved: ids.size - imported };
}