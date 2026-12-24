import type { z } from "zod";
import { candidateKey, musicConfigSchema, type candidateInput, type MusicConfig, type stationInput } from "./music";
import { MusicError, type MusicDB } from "./music-spotify.server";
import { readMusicPreferences } from "./music.server";

// One writer for the web's Music screen and the phone's music routes; callers have already verified the owner.
async function refreshRadio(db: MusicDB, owner: string) {
  const dirty = await db.rpc("music_radio_dirty", { p_user: owner });
  if (dirty.error) return "needs_attention";
  return (await (await import("./music-live.server")).refreshLiveMusic(db, owner)).status;
}

export async function saveMusicPreferences(db: MusicDB, owner: string, config: MusicConfig) {
  const result = await db
    .from("music_preferences")
    .upsert({ user_id: owner, config, updated_at: new Date().toISOString() });
  if (result.error) throw new MusicError(503, "storage_failed", "Music preferences could not be saved.");
  return { saved: true, radio_status: await refreshRadio(db, owner) };
}

export async function editMusicCandidate(db: MusicDB, owner: string, data: z.infer<typeof candidateInput> & { id: string }) {
  const { id, source: _source, source_id: _sourceId, ...fields } = data;
  const original = await db.from("music_candidates").select("source,source_id").eq("id", id).eq("user_id", owner).maybeSingle();
  if (original.error) throw new MusicError(503, "storage_failed", "Music entry could not be loaded.");
  if (!original.data) throw new MusicError(404, "not_found", "Music entry could not be found.");
  const result = await db
    .from("music_candidates")
    .update({
      ...fields,
      // The caller never chooses provenance: a reviewed Liked Song keeps its origin, anything else becomes the owner's own entry.
      source: original.data.source === "spotify_library" ? "spotify_library" : "user_input",
      source_id: original.data.source === "spotify_library" ? original.data.source_id : null,
      normalized_key: candidateKey(fields.title, fields.artist),
      spotify_id: null,
      spotify_duration_ms: null,
      spotify_explicit: null,
      resolved_at: null,
      resolution_status: "unresolved",
    })
    .eq("id", id)
    .eq("user_id", owner)
    .select("id")
    .maybeSingle();
  if (result.error) {
    const duplicate = result.error.code === "23505";
    throw new MusicError(duplicate ? 409 : 503, duplicate ? "duplicate" : "storage_failed", "Music entry could not be edited; check for a duplicate song.");
  }
  if (!result.data) throw new MusicError(404, "not_found", "Music entry could not be found.");
  return { saved: true };
}

export async function editMusicArtistPreference(db: MusicDB, owner: string, data: { id: string; action: "block" | "prefer" }) {
  const candidate = await db.from("music_candidates").select("artist").eq("id", data.id).eq("user_id", owner).maybeSingle();
  if (candidate.error) throw new MusicError(503, "storage_failed", "Music entry could not be loaded.");
  if (!candidate.data) throw new MusicError(404, "not_found", "Music entry could not be found.");
  const preferences = await readMusicPreferences(db, owner);
  const key = data.action === "block" ? "blocked_artists" : "favorite_artists";
  const config = musicConfigSchema.parse({ ...preferences, [key]: [...new Set([...preferences[key], candidate.data.artist])] });
  const result = await db.from("music_preferences").upsert({ user_id: owner, config });
  if (result.error) throw new MusicError(503, "storage_failed", "Artist preference could not be saved.");
  return { saved: true, radio_status: await refreshRadio(db, owner), artist: candidate.data.artist };
}

export async function dismissMusicDiscovery(db: MusicDB, owner: string, data: { id: string; restore: boolean }) {
  const result = data.restore
    ? await db.from("music_discovery_decisions").delete().eq("user_id", owner).eq("source_id", data.id)
    : await db.from("music_discovery_decisions").upsert({ user_id: owner, source_id: data.id, decision: "dismissed" });
  if (result.error) throw new MusicError(503, "storage_failed", "Discovery choice could not be saved.");
  return { saved: true };
}

/** `newId` lets a caller without a browser session retry a create: the same ID returns the station it already made. */
export async function saveMusicStation(db: MusicDB, owner: string, data: z.infer<typeof stationInput>, newId?: string) {
  const { id, ...fields } = data;
  if (data.refresh_days) {
    if (!id) throw new MusicError(409, "station_not_published", "Save and publish the station first, then enable refresh.");
    const mapped = await db
      .from("music_playlist_mappings")
      .select("id")
      .eq("user_id", owner)
      .eq("station_id", id)
      .eq("sync_status", "ready")
      .not("spotify_playlist_id", "is", null)
      .maybeSingle();
    if (mapped.error || !mapped.data)
      throw new MusicError(409, "station_not_published", "Publish this station’s private Spotify playlist before enabling automatic refresh.");
  }
  const schedule = {
    next_refresh_at: data.refresh_days ? new Date(Date.now() + data.refresh_days * 86400000).toISOString() : null,
    refresh_status: data.refresh_days ? "scheduled" : "manual",
    refresh_error: null,
  };
  if (id) {
    const r = await db.from("music_stations").update({ ...fields, ...schedule }).eq("user_id", owner).eq("id", id).select("id").maybeSingle();
    if (r.error) throw new MusicError(503, "storage_failed", "Station could not be saved.");
    if (!r.data) throw new MusicError(404, "not_found", "Station not found.");
    return { id: r.data.id, created: false };
  }
  if (newId) {
    const existing = await db.from("music_stations").select("id").eq("user_id", owner).eq("id", newId).maybeSingle();
    if (existing.error) throw new MusicError(503, "storage_failed", "Station could not be saved.");
    if (existing.data) return { id: existing.data.id, created: false };
  }
  const r = await db.from("music_stations").insert({ ...fields, ...schedule, user_id: owner, ...(newId ? { id: newId } : {}) }).select("id").single();
  if (r.error) {
    if (r.error.code === "23505") throw new MusicError(409, "duplicate", "That station request was already used.");
    throw new MusicError(503, "storage_failed", "Station could not be saved.");
  }
  return { id: r.data.id, created: true };
}

export async function deleteMusicStation(db: MusicDB, owner: string, id: string) {
  const r = await db.from("music_stations").delete().eq("user_id", owner).eq("id", id).select("id");
  if (r.error) throw new MusicError(503, "storage_failed", "Station could not be deleted.");
  return { deleted: (r.data?.length ?? 0) > 0 };
}
