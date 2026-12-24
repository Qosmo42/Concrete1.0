import { z } from "zod";
import { MusicError, spotifyCall, musicArtwork, type MusicDB } from "./music-spotify.server";
import { candidateKey } from "./music";
import { rememberMusicSource, generateMusic, syncMusic, controlMusic, readMusicPreferences, selectedMusicSchema } from "./music.server";

async function privileged() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

export async function deliverAutomaticMix(db: MusicDB, owner: string, mixId: string) {
  return syncMusic(db, owner, { mix_id: mixId, separate: false, auto_delivery: true });
}

async function disableRadioShuffle(owner: string, deviceId?: string) {
  const query = new URLSearchParams({ state: "false", ...(deviceId ? { device_id: deviceId } : {}) });
  try { await spotifyCall(owner, `/me/player/shuffle?${query}`, { method: "PUT" }); }
  catch { /* Supermix playback must continue if Spotify cannot change shuffle */ }
}

export async function startLiveMusic(db: MusicDB, owner: string, input: { station_id?: string | undefined; device_id?: string | undefined }) {
  let station = input.station_id;
  if (!station) {
    const preferences = await readMusicPreferences(db, owner);
    const r = await db.from("music_stations").upsert({ user_id: owner, preset: "supermix", name: "My Supermix", description: "An evolving mix shaped by your explicit favorites and feedback", config: preferences }, { onConflict: "user_id,preset" }).select("id").single();
    if (r.error) throw new MusicError(503, "storage_failed", "Your Supermix could not be prepared.");
    station = r.data.id;
  }
  // Switching devices: if the Supermix is already playing elsewhere, hand it over at the same spot (Spotify stops the old device).
  if (input.device_id) {
    const current = await db.from("music_playlist_mappings").select("spotify_playlist_id,mix_id").eq("user_id", owner).eq("radio_enabled", true).maybeSingle();
    const state = z.object({ context: z.object({ uri: z.string() }).nullable().optional(), device: z.object({ id: z.string().nullable() }).optional() }).nullable()
      .parse(await spotifyCall(owner, "/me/player").catch(() => null));
    if (current.data?.spotify_playlist_id && current.data.mix_id && state?.context?.uri === `spotify:playlist:${current.data.spotify_playlist_id}`) {
      await disableRadioShuffle(owner, input.device_id);
      await spotifyCall(owner, "/me/player", { method: "PUT", body: JSON.stringify({ device_ids: [input.device_id], play: true }) });
      await rememberMusicSource(db, owner);
      return { ok: true, mix_id: current.data.mix_id };
    }
  }
  const mix = await generateMusic(db, owner, { station_id: station, ready_only: true });
  await syncMusic(db, owner, { mix_id: mix.id, separate: false });
  await disableRadioShuffle(owner, input.device_id);
  await controlMusic(db, owner, { command: "play", mix_id: mix.id, ...(input.device_id ? { device_id: input.device_id } : {}) });
  const active = await db.rpc("music_radio_activate", { p_user: owner, p_mix: mix.id });
  if (active.error) throw new MusicError(503, "live_status_unconfirmed", "Spotify started, but the live lineup status could not be confirmed. Check playback before trying again.");
  return { ok: true, mix_id: mix.id };
}

// Spotify often plays a relinked or remastered copy, so match the stored song by base title and artist when the ID differs.
const baseTitle = (t: string) => t.toLowerCase().replace(/\s+-\s+.*$/, "").replace(/\s*[([].*?[)\]]/g, "").trim();
// Album art per Spotify track ID; best-effort per worker instance so repeated playback reads skip Spotify.
const artworkCache = new Map<string, string | null>();
const artworkTrackSchema = z.object({ tracks: z.array(z.object({ id: z.string(), album: z.object({ images: z.array(z.object({ url: z.string() })) }) }).nullable()) });
export async function withArtwork<T extends { id: string }>(db: MusicDB, owner: string, tracks: T[]) {
  const ids = new Map<string, string>();
  try {
    if (tracks.length) {
      const rows = await db.from("music_candidates").select("id,spotify_id").eq("user_id", owner).in("id", tracks.map((t) => t.id).slice(0, 200));
      for (const r of rows.data ?? []) if (r.spotify_id) ids.set(r.id, r.spotify_id);
      const missing = [...new Set(ids.values())].filter((id) => !artworkCache.has(id));
      for (let i = 0; i < missing.length; i += 50) {
        const batch = missing.slice(i, i + 50);
        const parsed = artworkTrackSchema.safeParse(await spotifyCall(owner, `/tracks?ids=${batch.join(",")}`));
        if (!parsed.success) break;
        for (const id of batch) artworkCache.set(id, null);
        for (const t of parsed.data.tracks) if (t) artworkCache.set(t.id, musicArtwork(t.album.images[0]?.url));
      }
      if (artworkCache.size > 5000) artworkCache.clear();
    }
  } catch { /* artwork is optional; never fail a playback read */ }
  return tracks.map((t) => { const sid = ids.get(t.id); return { ...t, artwork_url: sid ? artworkCache.get(sid) ?? null : null }; });
}

export async function readLiveMusic(owner: string, spotifyId: string | null, context: string | null, playing: boolean, track?: { name: string; artist: string; album?: string } | null) {
  const db = await privileged();
  const r = await db.from("music_playlist_mappings").select("*").eq("user_id", owner).eq("radio_enabled", true).maybeSingle();
  if (r.error) throw new MusicError(503, "storage_failed", "Live lineup status is unavailable.");
  let candidate_id: string | null = null;
  let liked = false;
  if (spotifyId) {
    const candidate = await db.from("music_candidates").select("id,category,loved").eq("user_id", owner).eq("spotify_id", spotifyId).limit(1).maybeSingle();
    let row = candidate.data;
    if (!candidate.error && !row && track) {
      const named = await db.from("music_candidates").select("id,category,loved,title,artist").eq("user_id", owner).ilike("artist", track.artist).limit(200);
      row = named.data?.find((c) => baseTitle(c.title) === baseTitle(track.name)) ?? null;
    }
    // Every played song is tracked in the library (as familiar, Spotify-provided) so it can always get feedback.
    if (!candidate.error && !row && track?.name && track.artist) {
      const title = track.name.slice(0, 300), artist = track.artist.slice(0, 300);
      await db.from("music_candidates").upsert(
        { user_id: owner, title, artist, album: (track.album ?? "").slice(0, 300), category: "familiar", source: "spotify_library", source_id: spotifyId, spotify_id: spotifyId, resolution_status: "matched", resolved_at: new Date().toISOString(), normalized_key: candidateKey(title, artist) },
        { onConflict: "user_id,normalized_key", ignoreDuplicates: true },
      );
      const added = await db.from("music_candidates").select("id,category,loved").eq("user_id", owner).eq("normalized_key", candidateKey(title, artist)).maybeSingle();
      row = added.data ?? null;
    }
    if (!candidate.error) { candidate.data = row; candidate_id = candidate.data?.id ?? null; liked = !!candidate.data && (candidate.data.category === "favorite" || candidate.data.loved); }
  }
  if (!r.data) return { enabled: false, mix_id: null, candidate_id, liked, playlist_url: null as string | null, should_refresh: false, status: "idle", tracks: [] as (z.infer<typeof selectedMusicSchema> & { artwork_url: string | null })[], error: null };
  const mapping = r.data;
  const mix = mapping.mix_id ? await db.from("music_mixes").select("tracks,name").eq("user_id", owner).eq("id", mapping.mix_id).maybeSingle() : null;
  const tracks = await withArtwork(db, owner, z.array(selectedMusicSchema).parse(mix?.data?.tracks ?? []));
  const index = tracks.findIndex((t) => t.id === candidate_id);
  const sameContext = context === `spotify:playlist:${mapping.spotify_playlist_id}`;
  const nearEnd = playing && sameContext && index >= 0 && tracks.length - index <= 3 && spotifyId !== mapping.radio_tail_track;
  return { enabled: true, mix_id: mapping.mix_id, candidate_id, liked, playlist_url: mapping.spotify_playlist_id ? `https://open.spotify.com/playlist/${mapping.spotify_playlist_id}` : null, status: mapping.sync_status, error: mapping.radio_error, tracks,
    should_refresh: mapping.sync_status === "ready" && (mapping.radio_revision > mapping.radio_applied_revision || nearEnd) };
}

export async function refreshLiveMusic(db: MusicDB, owner: string) {
  const claimed = await db.rpc("music_radio_claim", { p_user: owner });
  if (claimed.error) throw new MusicError(503, "live_claim_failed", "The live lineup update could not be claimed.");
  if (!claimed.data) return { status: "inactive_or_busy" };
  const mapping = z.object({ id: z.string().uuid(), station_id: z.string().uuid(), radio_claim_id: z.string().uuid(), spotify_playlist_id: z.string(), mix_id: z.string().uuid().nullable() }).parse(claimed.data);
  const admin = await privileged();
  try {
    const state = z.object({ context: z.object({ uri: z.string() }).nullable().optional(), item: z.object({ id: z.string() }).nullable().optional(), is_playing: z.boolean() }).nullable().parse(await spotifyCall(owner, "/me/player"));
    const current = state?.context?.uri === `spotify:playlist:${mapping.spotify_playlist_id}` ? state.item?.id : undefined;
    const mix = await generateMusic(db, owner, { station_id: mapping.station_id, ready_only: true, ...(current ? { current_spotify_id: current } : {}) });
    // Playlist contents only: never send Play/Resume/Seek for a feedback-driven rebuild.
    await syncMusic(db, owner, { mix_id: mix.id, separate: false, claimed: { id: mapping.id, claim_id: mapping.radio_claim_id } });
    await admin.from("music_playlist_mappings").update({ radio_tail_track: current ?? null }).eq("user_id", owner).eq("id", mapping.id).eq("mix_id", mix.id);
    return { status: "updated", mix_id: mix.id };
  } catch (error) {
    // A prior delivery helper may already have marked the outcome uncertain; never reopen it.
    await admin.from("music_playlist_mappings").update({ sync_status: "failed", radio_error: error instanceof MusicError ? error.code : "live_update_failed" }).eq("user_id", owner).eq("id", mapping.id).eq("sync_status", "syncing");
    return { status: "needs_attention" };
  }
}

// Feedback rebuilds run after the response; the music_radio_claim inside refreshLiveMusic prevents overlap.
const pendingRebuilds = new Set<Promise<unknown>>();
async function inBackground(work: Promise<unknown>) {
  const tracked = work.catch(() => { console.error("Live Supermix rebuild unavailable"); }).finally(() => pendingRebuilds.delete(tracked));
  pendingRebuilds.add(tracked);
  const runtimeBuiltin = "cloudflare:workers";
  try { (await import(/* @vite-ignore */ runtimeBuiltin) as typeof import("cloudflare:workers")).waitUntil(tracked); } catch { /* Node development keeps the promise alive itself. */ }
}
/** Test helper: wait for background rebuilds started by feedback. */
export async function settleLiveRebuilds() { while (pendingRebuilds.size) await Promise.all([...pendingRebuilds]); }

export async function applyLiveFeedback(db: MusicDB, owner: string, input: { id: string; action: string; days: number }) {
  const saved = await db.rpc("music_apply_feedback", { p_user: owner, p_candidate: input.id, p_action: input.action, p_days: input.days });
  if (saved.error) throw new MusicError(503, "feedback_failed", "Music preference could not be saved.");
  if (input.action === "skip") return { saved: true, radio_status: "unchanged" };
  try {
    const dirty = await db.rpc("music_radio_dirty", { p_user: owner });
    if (dirty.error) return { saved: true, radio_status: "needs_attention" };
    let status = "updating";
    if (["down", "exclude", "snooze"].includes(input.action) && (await readMusicPreferences(db, owner)).skip_disliked) {
      const state = z.object({ context: z.object({ uri: z.string() }).nullable().optional(), item: z.object({ id: z.string(), name: z.string().optional(), artists: z.array(z.object({ name: z.string() })).optional() }).nullable().optional(), is_playing: z.boolean(), device: z.object({ id: z.string().nullable() }).optional() }).nullable().parse(await spotifyCall(owner, "/me/player"));
      const radio = await readLiveMusic(owner, state?.item?.id ?? null, state?.context?.uri ?? null, false, state?.item?.name ? { name: state.item.name, artist: state.item.artists?.[0]?.name ?? "" } : null);
      const active = await db.from("music_playlist_mappings").select("spotify_playlist_id").eq("user_id", owner).eq("radio_enabled", true).maybeSingle();
      const device = state?.device?.id ?? undefined;
      if (!!state?.is_playing && radio.candidate_id === input.id && state.context?.uri === `spotify:playlist:${active.data?.spotify_playlist_id}`) {
        try { await controlMusic(db, owner, { command: "next", ...(device ? { device_id: device } : {}) }); }
        catch { status = "skip_unconfirmed"; }
      }
    }
    await inBackground(refreshLiveMusic(db, owner));
    return { saved: true, radio_status: status };
  } catch { return { saved: true, radio_status: "needs_attention" }; }
}
