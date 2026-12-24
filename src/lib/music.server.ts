import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import {
  musicConfigSchema,
  candidateInput,
  candidateKey,
  presetConfigs,
  selectMusic,
  excludedReason,
  playableRecording,
  normalizeMusic,
  type MusicCandidate,
  type MusicConfig,
  type SelectedMusic,
} from "./music";
import {
  MusicError,
  musicConnection,
  spotifyCall,
  spotifyTrackSchema,
  musicArtwork,
  type MusicDB,
} from "./music-spotify.server";
export const selectedMusicSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  artist: z.string(),
  category: z.enum(["favorite", "familiar", "forgotten", "discovery", "wildcard"]),
  reason: z.string(),
  relaxed: z.array(z.string()),
  duration_ms: z.number().nullable(),
  duration_source: z.enum(["independent", "spotify", "unknown"]).default("unknown"),
});
export function combinedMusicConfig(global: MusicConfig, station: MusicConfig) {
  return {
    ...station,
    blocked_artists: [...new Set([...global.blocked_artists, ...station.blocked_artists])],
    blocked_genres: [...new Set([...global.blocked_genres, ...station.blocked_genres])],
    favorite_artists: [...new Set([...global.favorite_artists, ...station.favorite_artists])],
    allow_explicit: global.allow_explicit && station.allow_explicit,
  };
}
export async function readMusicPreferences(db: MusicDB, owner: string) {
  const r = await db.from("music_preferences").select("config").eq("user_id", owner).maybeSingle();
  if (r.error)
    throw new MusicError(503, "storage_failed", "Your music preferences could not be loaded.");
  return musicConfigSchema.parse(r.data?.config ?? {});
}
export async function readMusic(
  db: MusicDB,
  owner: string,
  input: { q: string; page: number; filter: string; mix?: string | undefined },
) {
  const query = normalizeMusic(input.q).slice(0, 100);
  let request = db.from("music_candidates").select("*", { count: "exact" }).eq("user_id", owner);
  if (query) request = request.ilike("normalized_key", `%${query}%`);
  if (input.filter === "favorites")
    request = request.eq("category", "favorite").eq("excluded", false);
  if (input.filter === "excluded")
    request = request.or("excluded.eq.true,snoozed_until.not.is.null");
  if (input.filter === "discovery")
    request = request.in("category", ["discovery", "wildcard"]).eq("excluded", false);
  const [preferences, candidates, stations, mixes, connection] = await Promise.all([
    readMusicPreferences(db, owner),
    request
      .order("created_at", { ascending: false })
      .range((input.page - 1) * 50, input.page * 50 - 1),
    db.from("music_stations").select("*").eq("user_id", owner).order("created_at").limit(50),
    db
      .from("music_mixes")
      .select("*")
      .eq("user_id", owner)
      .order("created_at", { ascending: false })
      .limit(10),
    musicConnection(owner),
  ]);
  if (candidates.error || stations.error || mixes.error)
    throw new MusicError(503, "storage_failed", "Your music collection could not be loaded.");
  let mix = mixes.data?.find((m) => m.id === input.mix) ?? (!input.mix ? mixes.data?.[0] : null);
  if (input.mix && !mix) {
    const r = await db
      .from("music_mixes")
      .select("*")
      .eq("user_id", owner)
      .eq("id", input.mix)
      .maybeSingle();
    if (r.error) throw new MusicError(503, "storage_failed", "The mix could not be loaded.");
    mix = r.data;
  }
  const total = await db
    .from("music_candidates")
    .select("id", { count: "exact", head: true })
    .eq("user_id", owner);
  if (total.error) throw new MusicError(503, "storage_failed", "Music totals could not be loaded.");
  return {
    preferences,
    candidates: candidates.data ?? [],
    count: candidates.count ?? 0,
    total: total.count ?? 0,
    stations: (stations.data ?? []).map((s) => ({
      ...s,
      config: musicConfigSchema.parse(s.config),
    })),
    mixes: (mixes.data ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      created_at: m.created_at,
      duration_ms: m.duration_ms,
    })),
    mix: mix ? { ...mix, tracks: z.array(selectedMusicSchema).parse(mix.tracks) } : null,
    connection,
  };
}
// Same filters as readMusic's sections; keep the two together.
export async function musicSectionCounts(db: MusicDB, owner: string) {
  const count = () => db.from("music_candidates").select("id", { count: "exact", head: true }).eq("user_id", owner);
  const [total, favorites, excluded, discovery] = await Promise.all([
    count(),
    count().eq("category", "favorite").eq("excluded", false),
    count().or("excluded.eq.true,snoozed_until.not.is.null"),
    count().in("category", ["discovery", "wildcard"]).eq("excluded", false),
  ]);
  if (total.error || favorites.error || excluded.error || discovery.error)
    throw new MusicError(503, "storage_failed", "Music totals could not be loaded.");
  return { total: total.count ?? 0, favorites: favorites.count ?? 0, excluded: excluded.count ?? 0, discovery: discovery.count ?? 0 };
}
export async function initializeMusic(db: MusicDB, owner: string) {
  const prefs = await readMusicPreferences(db, owner);
  const result = await db.from("music_stations").upsert(
    presetConfigs.map(([preset, name, description, distribution]) => ({
      user_id: owner,
      preset,
      name,
      description,
      config: musicConfigSchema.parse({
        ...prefs,
        distribution,
        ...(preset === "high-energy"
          ? { moods: ["energetic"] }
          : preset === "evening"
            ? { moods: ["relaxed"] }
            : preset === "surprise"
              ? { variety: "maximum" }
              : {}),
      }),
    })),
    { onConflict: "user_id,preset", ignoreDuplicates: true },
  );
  if (result.error)
    throw new MusicError(503, "storage_failed", "Starter stations could not be created.");
  return { created: true };
}
export async function addMusic(db: MusicDB, owner: string, input: z.infer<typeof candidateInput>) {
  const r = await db
    .from("music_candidates")
    .upsert(
      { ...input, user_id: owner, normalized_key: candidateKey(input.title, input.artist) },
      { onConflict: "user_id,normalized_key", ignoreDuplicates: true },
    )
    .select("id");
  if (r.error) throw new MusicError(503, "storage_failed", "The song could not be saved.");
  return { added: r.data?.length ?? 0 };
}
export async function generateMusic(
  db: MusicDB,
  owner: string,
  input: { station_id?: string | undefined; minutes?: number | undefined; ready_only?: boolean; current_spotify_id?: string },
) {
  const preferences = await readMusicPreferences(db, owner);
  let config = preferences;
  let name = "My Supermix";
  if (input.station_id) {
    const station = await db
      .from("music_stations")
      .select("config,name")
      .eq("id", input.station_id)
      .eq("user_id", owner)
      .maybeSingle();
    if (station.error || !station.data)
      throw new MusicError(404, "not_found", "Station not found.");
    config = combinedMusicConfig(preferences, musicConfigSchema.parse(station.data.config));
    name = station.data.name ?? "Music station";
  }
  const pool = await db
    .from("music_candidates")
    .select("*")
    .eq("user_id", owner)
    .order("selected_count")
    .order("last_selected_at", { ascending: true, nullsFirst: true })
    .limit(1000);
  if (pool.error)
    throw new MusicError(503, "storage_failed", "Music candidates could not be loaded.");
  const candidates = (pool.data ?? []).filter((c) => !input.ready_only || playableRecording(c)).map((c) => ({
    ...c,
    duration_ms: c.duration_ms ?? c.spotify_duration_ms,
    duration_source: c.duration_ms ? "independent" : c.spotify_duration_ms ? "spotify" : "unknown",
    explicit_content: c.spotify_explicit ?? c.explicit_content,
  })) as MusicCandidate[];
  const selected = selectMusic(candidates, config, {
    now: Date.now(),
    random: Math.random,
    ...(input.minutes ? { minutes: input.minutes } : {}),
  });
  const current = input.current_spotify_id ? candidates.find((c) => c.spotify_id === input.current_spotify_id && !excludedReason(c, config, Date.now())) : null;
  if (current) {
    selected.tracks = [{ id: current.id, title: current.title, artist: current.artist, category: current.category, reason: "Currently playing · future songs adapt to your feedback", relaxed: [], duration_ms: current.duration_ms, duration_source: current.duration_source ?? "unknown" }, ...selected.tracks.filter((t) => t.id !== current.id)].slice(0, 300);
    selected.duration_ms = selected.tracks.reduce((sum, t) => sum + (t.duration_ms ?? 0), 0);
    selected.diagnostics.actual = { favorite: 0, familiar: 0, forgotten: 0, discovery: 0, wildcard: 0 };
    for (const track of selected.tracks) selected.diagnostics.actual[track.category]++;
  }
  if (!selected.tracks.length)
    throw new MusicError(
      409,
      "empty_pool",
      "No eligible music yet. Add songs, confirm their explicit-content status, and review station filters. Duration mixes also require known song lengths.",
    );
  const saved = await db.rpc("music_save_mix", {
    p_user: owner,
    ...(input.station_id ? { p_station: input.station_id } : {}),
    p_name: input.minutes ? `${name} · ${input.minutes} minutes` : name,
    p_tracks: selected.tracks as unknown as Json,
    p_diagnostics: selected.diagnostics as unknown as Json,
    p_duration: selected.duration_ms,
  });
  if (saved.error || !saved.data)
    throw new MusicError(503, "storage_failed", "The mix could not be saved.");
  return { id: saved.data, ...selected };
}
async function currentMixTracks(db: MusicDB, owner: string, mixId: string) {
  const result = await db
    .from("music_mixes")
    .select("*")
    .eq("id", mixId)
    .eq("user_id", owner)
    .maybeSingle();
  if (result.error || !result.data) throw new MusicError(404, "not_found", "Mix not found.");
  const tracks = z.array(selectedMusicSchema).parse(result.data.tracks);
  const preferences = await readMusicPreferences(db, owner);
  let config = preferences;
  if (result.data.station_id) {
    const station = await db
      .from("music_stations")
      .select("config")
      .eq("id", result.data.station_id)
      .eq("user_id", owner)
      .maybeSingle();
    if (station.error)
      throw new MusicError(503, "storage_failed", "Station settings are unavailable.");
    if (station.data)
      config = combinedMusicConfig(preferences, musicConfigSchema.parse(station.data.config));
  }
  const rows = await db
    .from("music_candidates")
    .select("*")
    .eq("user_id", owner)
    .in(
      "id",
      tracks.map((t) => t.id),
    );
  if (rows.error)
    throw new MusicError(
      503,
      "storage_failed",
      "The current music collection could not be checked.",
    );
  const candidates = rows.data ?? [];
  const uris: string[] = [];
  for (const track of tracks) {
    const c = candidates.find((c) => c.id === track.id);
    if (!c)
      throw new MusicError(
        409,
        "changed_collection",
        "A song was removed after this mix was generated. Generate a new mix.",
      );
    const mapped = {
      ...c,
      explicit_content: c.spotify_explicit ?? c.explicit_content,
    } as MusicCandidate;
    if (excludedReason(mapped, config, Date.now()))
      throw new MusicError(
        409,
        "changed_preferences",
        "This mix includes music you have since excluded or snoozed. Generate a new mix.",
      );
    if (!playableRecording(c))
      throw new MusicError(
        409,
        "unresolved_tracks",
        "Match every song to Spotify before publishing or playing.",
      );
    uris.push(`spotify:track:${c.spotify_id}`);
  }
  return { mix: result.data, tracks, uris };
}
export async function syncMusic(
  db: MusicDB,
  owner: string,
  input: { mix_id: string; separate: boolean; auto_delivery?: boolean; claimed?: { id: string; claim_id: string } },
) {
  const { mix, uris } = await currentMixTracks(db, owner, input.mix_id);
  const admin = (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  let mapping = null;
  if (input.claimed) {
    const r = await admin.from("music_playlist_mappings").select("*").eq("user_id", owner).eq("id", input.claimed.id).eq("radio_claim_id", input.claimed.claim_id).eq("sync_status", "syncing").maybeSingle();
    if (r.error || !r.data || r.data.station_id !== mix.station_id) throw new MusicError(409, "sync_busy", "This live update no longer owns its claim.");
    mapping = r.data;
    const updated = await admin.from("music_playlist_mappings").update({ mix_id: mix.id }).eq("user_id", owner).eq("id", mapping.id).eq("radio_claim_id", input.claimed.claim_id);
    if (updated.error) throw new MusicError(503, "storage_failed", "Live lineup could not be saved.");
  } else if (!input.separate && mix.station_id) {
    const r = await admin
      .from("music_playlist_mappings")
      .select("*")
      .eq("user_id", owner)
      .eq("station_id", mix.station_id)
      .maybeSingle();
    if (r.error) throw new MusicError(503, "storage_failed", "Playlist mapping is unavailable.");
    mapping = r.data;
  } else if (!input.separate && input.auto_delivery) {
    const r = await admin.from("music_playlist_mappings").select("*").eq("user_id", owner).eq("mix_id", mix.id).eq("auto_delivery", true).maybeSingle();
    if (r.error) throw new MusicError(503, "storage_failed", "Automatic delivery status is unavailable.");
    mapping = r.data;
  }
  if (!mapping) {
    const r = await admin
      .from("music_playlist_mappings")
      .insert({
        user_id: owner,
        station_id: input.separate ? null : mix.station_id,
        mix_id: mix.id,
        sync_status: "syncing",
        auto_delivery: input.auto_delivery ?? false,
      })
      .select("*")
      .single();
    if (r.error)
      throw new MusicError(409, "sync_busy", "This station is already being synchronized.");
    mapping = r.data;
  } else if (!input.claimed) {
    const lock = await admin
      .from("music_playlist_mappings")
      .update({ sync_status: "syncing", mix_id: mix.id })
      .eq("id", mapping.id)
      .eq("user_id", owner)
      // An existing mapped playlist is fully replaced (after an ownership check), so an unconfirmed earlier write is safe to redo.
      .in("sync_status", mapping.spotify_playlist_id ? ["ready", "failed", "uncertain"] : ["ready", "failed"])
      .select("id")
      .maybeSingle();
    if (lock.error || !lock.data)
      throw new MusicError(
        409,
        "sync_uncertain",
        "This playlist is already syncing or an earlier outcome is unconfirmed. Check it in Spotify before trying another playlist.",
      );
  }
  try {
    let id = mapping.spotify_playlist_id;
    if (!id) {
      const response = z.object({ id: z.string() }).parse(
        await spotifyCall(owner, "/me/playlists", {
          method: "POST",
          body: JSON.stringify({
            name: mix.name,
            public: false,
            collaborative: false,
            description: `Created by MickeyRadio · ${mapping.id}`,
          }),
        }),
      );
      id = response.id;
      const stored = await admin
        .from("music_playlist_mappings")
        .update({ spotify_playlist_id: id })
        .eq("id", mapping.id)
        .eq("user_id", owner);
      if (stored.error)
        throw new MusicError(
          503,
          "provider_uncertain",
          "Playlist was created, but its mapping could not be saved. Check Spotify before repeating.",
        );
    } else {
      const playlist = z
        .object({ owner: z.object({ id: z.string() }), public: z.boolean().nullable().optional() })
        .parse(await spotifyCall(owner, `/playlists/${id}`));
      const connection = await admin
        .from("music_connections")
        .select("spotify_user_id")
        .eq("user_id", owner)
        .maybeSingle();
      if (playlist.owner.id !== connection.data?.spotify_user_id)
        throw new MusicError(
          403,
          "not_owned",
          "MickeyRadio will not modify a playlist you do not own.",
        );
      if (playlist.public !== false)
        await spotifyCall(owner, `/playlists/${id}`, {
          method: "PUT",
          body: JSON.stringify({ public: false }),
        });
    }
    await spotifyCall(owner, `/playlists/${id}/items`, {
      method: "PUT",
      body: JSON.stringify({ uris: uris.slice(0, 100) }),
    });
    for (let i = 100; i < uris.length; i += 100)
      await spotifyCall(owner, `/playlists/${id}/items`, {
        method: "POST",
        body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
      });
    const stored = await admin
      .from("music_playlist_mappings")
      .update({ sync_status: "ready", synced_at: new Date().toISOString(), radio_claim_id: null, radio_claim_revision: null, radio_applied_revision: mapping.radio_claim_revision ?? mapping.radio_revision, radio_error: null })
      .eq("id", mapping.id)
      .eq("user_id", owner);
    if (stored.error)
      throw new MusicError(
        503,
        "provider_uncertain",
        "Spotify was updated, but confirmation could not be saved.",
      );
    return { playlist_id: id, url: `https://open.spotify.com/playlist/${id}`, tracks: uris.length };
  } catch (error) {
    await admin
      .from("music_playlist_mappings")
      .update({
        sync_status:
          error instanceof MusicError && error.status < 500 && error.code !== "provider_uncertain"
            ? "failed"
            : "uncertain",
        radio_error: "delivery_needs_attention",
      })
      .eq("id", mapping.id)
      .eq("user_id", owner);
    throw error;
  }
}
const upcomingTrackSchema = z.object({
  id: z.string(), name: z.string(), duration_ms: z.number(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ images: z.array(z.object({ url: z.string() })).default([]) }),
});
async function spotifyUpNext(owner: string) {
  try {
    const response = z.object({ queue: z.array(z.unknown()) }).parse(await spotifyCall(owner, "/me/player/queue"));
    const tracks = response.queue.slice(0, 3).flatMap((item) => {
      const parsed = upcomingTrackSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
    const candidates = new Map<string, string>();
    if (tracks.length) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const rows = await supabaseAdmin.from("music_candidates").select("id,spotify_id")
          .eq("user_id", owner).in("spotify_id", [...new Set(tracks.map((t) => t.id))]).order("id").limit(200);
        if (!rows.error) for (const row of rows.data ?? []) {
          if (row.spotify_id && !candidates.has(row.spotify_id)) candidates.set(row.spotify_id, row.id);
        }
      } catch { /* candidate matching is optional */ }
    }
    return tracks.map((track) => ({
      spotify_id: track.id, candidate_id: candidates.get(track.id) ?? null,
      title: track.name, artist: track.artists.map((a) => a.name).join(", "),
      duration_ms: track.duration_ms,
      artwork_url: (() => {
        try { const url = new URL(track.album.images[0]?.url ?? ""); return url.protocol === "https:" ? url.href : null; }
        catch { return null; }
      })(),
    }));
  } catch { return []; /* Spotify's queue must never fail playback reads */ }
}
export async function musicPlayback(owner: string) {
  const [state, devices, up_next] = await Promise.all([
    spotifyCall(owner, "/me/player"),
    spotifyCall(owner, "/me/player/devices"),
    spotifyUpNext(owner),
  ]);
  const deviceSchema = z.object({
    id: z.string().nullable(),
    name: z.string(),
    is_active: z.boolean(),
    is_restricted: z.boolean(),
  });
  const parsed = z
    .object({
      is_playing: z.boolean(),
      shuffle_state: z.boolean().optional(),
      progress_ms: z.number().nullable(),
      context: z.object({ uri: z.string() }).nullable().optional(),
      device: deviceSchema.optional(),
      item: spotifyTrackSchema.nullable().optional(),
    })
    .nullable()
    .parse(state);
  const deviceList = z.object({ devices: z.array(deviceSchema) }).parse(devices);
  const radio = await (await import("./music-live.server")).readLiveMusic(owner, parsed?.item?.id ?? null, parsed?.context?.uri ?? null, parsed?.is_playing ?? false, parsed?.item ? { name: parsed.item.name, artist: parsed.item.artists[0]?.name ?? "", album: parsed.item.album.name } : null);
  return {
    radio,
    up_next,
    state: parsed
      ? {
          ...parsed,
          item: parsed.item
            ? { ...parsed.item, artwork: musicArtwork(parsed.item.album.images[0]?.url) }
            : null,
        }
      : null,
    devices: deviceList.devices,
  };
}
// Only confirmed playback commands select music; preserve the episode queue and position.
export async function rememberMusicSource(db: MusicDB, owner: string) {
  const at = new Date().toISOString();
  const saved = await db.from("listening_states").upsert({ user_id: owner, last_source: "music", last_source_at: at, updated_at: at, playback_writer: crypto.randomUUID() }, { onConflict: "user_id" });
  if (saved.error) throw new MusicError(503, "listening_state_failed", "Spotify started, but the listening mode could not be saved.");
}

export async function controlMusic(
  db: MusicDB,
  owner: string,
  input: {
    command: string;
    mix_id?: string | undefined;
    device_id?: string | undefined;
    position_ms?: number | undefined;
    station_id?: string | undefined;
    play?: boolean | undefined;
  },
) {
  const qs = input.device_id ? `?${new URLSearchParams({ device_id: input.device_id })}` : "";
  if (input.command === "radio") {
    return (await import("./music-live.server")).startLiveMusic(db, owner, input);
  } else if (input.command === "transfer") {
    if (!input.device_id) throw new MusicError(400, "device_required", "Choose a Spotify device.");
    await spotifyCall(owner, "/me/player", {
      method: "PUT",
      body: JSON.stringify({ device_ids: [input.device_id], play: input.play === true }),
    });
  } else if (input.command === "play") {
    let body: { uris?: string[]; context_uri?: string } = {};
    if (input.mix_id) {
      const { uris } = await currentMixTracks(db, owner, input.mix_id);
      const mapped = await db
        .from("music_playlist_mappings")
        .select("spotify_playlist_id")
        .eq("user_id", owner)
        .eq("mix_id", input.mix_id)
        .eq("sync_status", "ready")
        .limit(1)
        .maybeSingle();
      if (mapped.error)
        throw new MusicError(503, "storage_failed", "Playlist destination could not be read.");
      if (mapped.data?.spotify_playlist_id)
        body = { context_uri: `spotify:playlist:${mapped.data.spotify_playlist_id}` };
      else if (uris.length > 100)
        body = { context_uri: `spotify:playlist:${(await (await import("./music-live.server")).deliverAutomaticMix(db, owner, input.mix_id)).playlist_id}` };
      else body = { uris };
    }
    // A just-started device often gets 502/404 from Spotify briefly; starting the same context again is safe.
    for (let attempt = 0; ; attempt++) {
      try {
        await spotifyCall(owner, `/me/player/play${qs}`, { method: "PUT", body: JSON.stringify(body) });
        break;
      } catch (e) {
        const status = e instanceof MusicError ? e.status : 0;
        if (attempt >= 3 || ![502, 503, 404].includes(status)) throw e;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  } else if (input.command === "seek") {
    if (input.position_ms === undefined)
      throw new MusicError(400, "position_required", "Choose a song position.");
    await spotifyCall(
      owner,
      `/me/player/seek?${new URLSearchParams({ position_ms: String(input.position_ms), ...(input.device_id ? { device_id: input.device_id } : {}) })}`,
      { method: "PUT" },
    );
  } else if (input.command === "pause") {
    // With no active device nothing is playing, so the pause has already happened.
    try { await spotifyCall(owner, `/me/player/pause${qs}`, { method: "PUT" }); }
    catch (e) { if (!(e instanceof MusicError && e.status === 404)) throw e; }
  } else if (["next", "previous"].includes(input.command)) {
    await spotifyCall(owner, `/me/player/${input.command}${qs}`, {
      method: input.command === "pause" ? "PUT" : "POST",
    });
  } else throw new MusicError(400, "invalid_command", "Unsupported music action.");
  if (["play", "next", "previous"].includes(input.command) || (input.command === "transfer" && input.play === true)) await rememberMusicSource(db, owner);
  return { ok: true };
}
export async function exportMusicPage(db: MusicDB, owner: string, page: number) {
  const r = await db
    .from("music_candidates")
    .select(
      "title,artist,album,genres,decade,moods,category,loved,excluded,snoozed_until,explicit_content,duration_ms,source,source_id",
    )
    .eq("user_id", owner)
    .neq("source", "spotify_library")
    .order("id")
    .range(page * 200, page * 200 + 199);
  if (r.error)
    throw new MusicError(503, "export_failed", "Independent music could not be exported.");
  return { candidates: r.data ?? [], complete: (r.data?.length ?? 0) < 200 };
}

export async function refreshScheduledMusic(db: MusicDB, owner: string) {
  const claimed = await db.rpc("music_claim_refresh", { p_user: owner });
  if (claimed.error)
    throw new MusicError(503, "refresh_claim_failed", "Music refresh could not be claimed.");
  if (!claimed.data) return { skipped: true };
  const stationId = claimed.data;
  const station = await db
    .from("music_stations")
    .select("refresh_days")
    .eq("id", stationId)
    .eq("user_id", owner)
    .single();
  try {
    if (station.error || !station.data.refresh_days)
      throw new MusicError(409, "refresh_disabled", "Station refresh is unavailable.");
    const mix = await generateMusic(db, owner, { station_id: stationId });
    await syncMusic(db, owner, { mix_id: mix.id, separate: false });
    const saved = await db
      .from("music_stations")
      .update({
        refresh_status: "ready",
        refresh_error: null,
        last_refresh_at: new Date().toISOString(),
        next_refresh_at: new Date(Date.now() + station.data.refresh_days * 86400000).toISOString(),
        refresh_lock_until: null,
      })
      .eq("id", stationId)
      .eq("user_id", owner);
    if (saved.error)
      throw new MusicError(503, "storage_failed", "Refresh confirmation could not be saved.");
    return { refreshed: stationId };
  } catch (e) {
    await db
      .from("music_stations")
      .update({
        refresh_status: "needs_attention",
        refresh_error: e instanceof MusicError ? e.code : "refresh_failed",
        next_refresh_at: null,
        refresh_lock_until: null,
      })
      .eq("id", stationId)
      .eq("user_id", owner);
    console.error("Music refresh stopped", {
      code: e instanceof MusicError ? e.code : "refresh_failed",
    });
    return { stopped: stationId };
  }
}
export async function searchMusicDiscoveries(db: MusicDB, owner: string, q: string) {
  const results = await (await import("./music-metadata.server")).musicBrainzSearch(q);
  const decisions = await db
    .from("music_discovery_decisions")
    .select("source_id")
    .eq("user_id", owner)
    .in(
      "source_id",
      results.map((r) => r.source_id),
    );
  if (decisions.error)
    throw new MusicError(503, "storage_failed", "Discovery choices could not be checked.");
  const hidden = new Set((decisions.data ?? []).map((r) => r.source_id));
  return results.filter((r) => !hidden.has(r.source_id));
}
