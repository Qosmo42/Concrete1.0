import { z } from "zod";
import {
  candidateInput, candidateKey, categories, categoryNames, generateInput, mixPresets, musicConfigSchema,
  musicPreferenceLabels, musicSourceNames, normalizeMusic, playableRecording, stationInput, varietyNames,
  type MusicCategory, type MusicConfig,
} from "./music";
import { likedSongsImportInput } from "./music-library";
import { importLikedSongs, readLikedSongs } from "./music-library.server";
import { refreshLiveMusic, withArtwork } from "./music-live.server";
import * as manage from "./music-manage.server";
import { MusicError, confirmRecording, musicArtwork, resolveCandidate, spotifyCatalogSearch, type MusicDB, type SpotifyTrack } from "./music-spotify.server";
import { addMusic, generateMusic, initializeMusic, musicSectionCounts, readMusic, readMusicPreferences, selectedMusicSchema, syncMusic } from "./music.server";

// Phone versions of the web's Music screen. Every write goes through the helper the web calls;
// the owner always comes from the verified linked device, never from the request.
export type MusicManageRequest = { db: MusicDB; owner: string; method: string; action: string; id?: string | undefined; url: URL; body: () => Promise<unknown> };
type Handled = { handled: true; data: unknown } | { handled: false };

const uuid = z.string().uuid();
const spotifyId = z.string().regex(/^[a-zA-Z0-9]{22}$/);
const invalid = (message: string) => new MusicError(400, "invalid_input", message);
const uri = (id: string | null) => (id ? `spotify:track:${id}` : null);
const label = (category: string) => categoryNames[category as MusicCategory] ?? category;
const pageSize = 50;

export function musicPreferenceOptions() {
  return {
    labels: musicPreferenceLabels,
    categories: categories.map((id) => ({ id, label: categoryNames[id] })),
    variety: Object.entries(varietyNames).map(([id, name]) => ({ id, label: name })),
    presets: Object.entries(mixPresets).map(([name, distribution]) => ({ label: name, distribution })),
    limits: {
      track_count: { min: 1, max: 300 }, artist_gap: { min: 0, max: 30 }, percent: { min: 0, max: 100, total: 100 },
      decade: { min: 1900, max: 2030, max_items: 14 }, names: { max_items: 100, max_length: 100 },
    },
    note: "With explicit songs off, songs with unknown explicit status are also excluded until confirmed.",
  };
}

export function artistPreference(artist: string, config: MusicConfig) {
  const name = normalizeMusic(artist);
  if (config.blocked_artists.some((a) => normalizeMusic(a) === name)) return "blocked" as const;
  if (config.favorite_artists.some((a) => normalizeMusic(a) === name)) return "favorite" as const;
  return null;
}

type CandidateRow = Awaited<ReturnType<typeof readMusic>>["candidates"][number];
function candidateDto(c: CandidateRow, config: MusicConfig, artwork: string | null) {
  return {
    id: c.id, title: c.title, artist: c.artist, album: c.album, artwork_url: artwork, spotify_uri: uri(c.spotify_id),
    genres: c.genres, decade: c.decade, moods: c.moods, category: c.category, category_label: label(c.category),
    explicit_content: c.explicit_content, duration_ms: c.duration_ms ?? c.spotify_duration_ms,
    source: c.source, source_label: musicSourceNames[c.source] ?? "Explicit user input", source_id: c.source_id, created_at: c.created_at,
    state: { liked: c.category === "favorite" || c.loved, loved: c.loved, excluded: c.excluded, snoozed_until: c.snoozed_until },
    spotify_status: c.resolution_status, artist_preference: artistPreference(c.artist, config),
  };
}
async function candidates(db: MusicDB, owner: string, rows: CandidateRow[], config?: MusicConfig) {
  const [art, preferences] = await Promise.all([withArtwork(db, owner, rows), config ?? readMusicPreferences(db, owner)]);
  return art.map((c) => candidateDto(c, preferences, c.artwork_url));
}
async function ownCandidate(db: MusicDB, owner: string, id: string) {
  const row = await db.from("music_candidates").select("*").eq("user_id", owner).eq("id", id).maybeSingle();
  if (row.error) throw new MusicError(503, "storage_failed", "Music entry could not be loaded.");
  if (!row.data) throw new MusicError(404, "not_found", "Music entry could not be found.");
  return row.data;
}
const recording = (t: SpotifyTrack) => ({
  spotify_id: t.id, title: t.name, artist: t.artists.map((a) => a.name).join(", "), album: t.album.name,
  artwork_url: musicArtwork(t.album.images[0]?.url), spotify_uri: uri(t.id), duration_ms: t.duration_ms, explicit: t.explicit,
});

type StationRow = Awaited<ReturnType<typeof readMusic>>["stations"][number];
const stationDto = (s: StationRow) => ({
  id: s.id, name: s.name, description: s.description, preset: s.preset, favorite: s.favorite, track_count: s.config.track_count,
  refresh_days: s.refresh_days, refresh_status: s.refresh_status, next_refresh_at: s.next_refresh_at, config: s.config,
});
async function stations(db: MusicDB, owner: string) {
  const rows = await db.from("music_stations").select("*").eq("user_id", owner).order("created_at").limit(50);
  if (rows.error) throw new MusicError(503, "storage_failed", "Stations could not be loaded.");
  return (rows.data ?? []).map((s) => stationDto({ ...s, config: musicConfigSchema.parse(s.config) }));
}

type MixRow = { id: string; name: string; created_at: string; duration_ms: number; station_id: string | null; tracks: unknown };
/** The selection the web previews: the owner's saved mix with each song's album, artwork and Spotify link. */
async function selection(db: MusicDB, owner: string, mix: MixRow | null) {
  if (!mix) return null;
  const tracks = await withArtwork(db, owner, z.array(selectedMusicSchema).parse(mix.tracks));
  const details = new Map<string, { album: string; spotify_id: string | null }>();
  for (let i = 0; i < tracks.length; i += 150) {
    const rows = await db.from("music_candidates").select("id,album,spotify_id").eq("user_id", owner).in("id", tracks.slice(i, i + 150).map((t) => t.id));
    if (rows.error) throw new MusicError(503, "storage_failed", "The selection could not be loaded.");
    for (const r of rows.data ?? []) details.set(r.id, r);
  }
  return {
    id: mix.id, name: mix.name, created_at: mix.created_at, duration_ms: mix.duration_ms, station_id: mix.station_id,
    tracks: tracks.map((t) => ({
      id: t.id, title: t.title, artist: t.artist, album: details.get(t.id)?.album ?? "", artwork_url: t.artwork_url,
      spotify_uri: uri(details.get(t.id)?.spotify_id ?? null), category: t.category, category_label: label(t.category),
      reason: t.reason, relaxed: t.relaxed, duration_ms: t.duration_ms,
    })),
  };
}
async function savedMix(db: MusicDB, owner: string, id?: string) {
  const query = db.from("music_mixes").select("*").eq("user_id", owner);
  const row = await (id ? query.eq("id", id) : query.order("created_at", { ascending: false }).limit(1)).maybeSingle();
  if (row.error) throw new MusicError(503, "storage_failed", "The selection could not be loaded.");
  return selection(db, owner, row.data);
}

async function overview(db: MusicDB, owner: string, mixId: string | null) {
  const mix = mixId ? uuid.parse(mixId) : undefined;
  const [data, counts] = await Promise.all([
    readMusic(db, owner, { q: "", page: 1, filter: "all", ...(mix ? { mix } : {}) }),
    musicSectionCounts(db, owner),
  ]);
  if (mix && !data.mix) throw new MusicError(404, "not_found", "Mix not found.");
  return {
    connection: {
      connected: data.connection.connected,
      needs_reconnect: data.connection.last_error === "reconnect_required",
      liked_songs_allowed: data.connection.scopes.includes("user-library-read"),
    },
    initialized: data.stations.some((s) => !!s.preset),
    counts,
    preferences: { config: data.preferences, options: musicPreferenceOptions() },
    stations: data.stations.map(stationDto),
    upcoming: await selection(db, owner, data.mix),
    history: data.mixes,
  };
}

const preferenceKeys = Object.keys(musicConfigSchema.shape);
const songKeys = ["title", "artist", "album", "genres", "decade", "moods", "category", "explicit_content", "duration_ms"] as const;
const stationBody = stationInput.omit({ id: true }).strict();
const newSong = candidateInput.omit({ source: true, source_id: true }).extend({ spotify_id: spotifyId.optional() }).strict();
const mixBody = generateInput.extend({ publish: z.boolean().default(false), separate: z.boolean().default(false) }).strict();
const failure = (error: unknown) =>
  error instanceof MusicError
    ? { code: error.code, message: error.message }
    : { code: "music_unavailable", message: "Music is temporarily unavailable." };

export async function manageMusic({ db, owner, method, action, id, url, body }: MusicManageRequest): Promise<Handled> {
  const done = (data: unknown): Handled => ({ handled: true, data });
  const route = `${method} ${action}`;
  switch (route) {
    case "GET overview":
      return done(await overview(db, owner, url.searchParams.get("mix_id")));
    case "PATCH preferences": {
      const input = z.record(z.string(), z.unknown()).parse(await body());
      const keys = Object.keys(input);
      if (!keys.length || keys.some((k) => !preferenceKeys.includes(k))) throw invalid("Send at least one music preference to change.");
      // The web saves the whole form; the phone sends only what changed, so merge it over the saved preferences first.
      const config = musicConfigSchema.parse({ ...(await readMusicPreferences(db, owner)), ...input });
      const saved = await manage.saveMusicPreferences(db, owner, config);
      return done({ preferences: { config, options: musicPreferenceOptions() }, radio_status: saved.radio_status });
    }
    case "GET candidates": {
      const section = z.enum(["favorites", "excluded", "discovery", "all"]).parse(url.searchParams.get("section"));
      const page = z.coerce.number().int().min(1).max(10000).parse(url.searchParams.get("page") ?? "1");
      const q = z.string().max(100).parse(url.searchParams.get("q") ?? "");
      const data = await readMusic(db, owner, { q, page, filter: section });
      return done({ section, page, page_size: pageSize, total: data.count, has_more: page * pageSize < data.count, candidates: await candidates(db, owner, data.candidates, data.preferences) });
    }
    case "POST candidates": {
      const { spotify_id, ...song } = newSong.parse(await body());
      const added = await addMusic(db, owner, { ...song, source: "user_input", source_id: null });
      const row = await db.from("music_candidates").select("*").eq("user_id", owner).eq("normalized_key", candidateKey(song.title, song.artist)).maybeSingle();
      if (row.error || !row.data) throw new MusicError(503, "storage_failed", "The song could not be saved.");
      let match_error: ReturnType<typeof failure> | null = null;
      // A song that already has its recording keeps it: repeating an add never re-points an existing match.
      if (spotify_id && !playableRecording(row.data)) {
        try { await confirmRecording(db, owner, row.data.id, spotify_id); } catch (error) { match_error = failure(error); }
      }
      const [candidate] = await candidates(db, owner, [match_error || !spotify_id ? row.data : await ownCandidate(db, owner, row.data.id)]);
      return done({ added: added.added, candidate, match_error });
    }
    case "PATCH candidates/id": {
      const candidateId = uuid.parse(id);
      const input = z.record(z.string(), z.unknown()).parse(await body());
      const keys = Object.keys(input);
      let match: { status: string; matches: ReturnType<typeof recording>[] } | null = null;
      if ("spotify_id" in input || "match" in input) {
        if (keys.length !== 1) throw invalid("Send spotify_id or match on its own.");
        if ("spotify_id" in input) {
          match = { status: "matched", matches: [recording(await confirmRecording(db, owner, candidateId, spotifyId.parse(input["spotify_id"])))] };
        } else {
          z.literal(true).parse(input["match"]);
          const found = await resolveCandidate(db, owner, candidateId);
          match = { status: found.status, matches: found.matches.map(recording) };
        }
      } else {
        if (!keys.length || keys.some((k) => !(songKeys as readonly string[]).includes(k))) throw invalid("Send at least one song detail to change.");
        const current = await ownCandidate(db, owner, candidateId);
        const song = candidateInput.parse({ ...Object.fromEntries(songKeys.map((k) => [k, current[k]])), ...input });
        await manage.editMusicCandidate(db, owner, { ...song, id: candidateId });
      }
      const [candidate] = await candidates(db, owner, [await ownCandidate(db, owner, candidateId)]);
      return done({ candidate, match });
    }
    case "PATCH artists": {
      const input = z.object({ id: uuid, action: z.enum(["block", "prefer"]) }).strict().parse(await body());
      const saved = await manage.editMusicArtistPreference(db, owner, input);
      return done({ saved: true, artist: saved.artist, artist_preference: input.action === "block" ? "blocked" : "favorite", radio_status: saved.radio_status });
    }
    case "POST discovery/id/dismiss": {
      const input = z.object({ restore: z.boolean().default(false) }).strict().parse(await body());
      await manage.dismissMusicDiscovery(db, owner, { id: uuid.parse(id), restore: input.restore });
      return done({ saved: true, dismissed: !input.restore });
    }
    case "GET search": {
      const q = z.string().trim().min(2).max(200).parse(url.searchParams.get("q"));
      const type = z.enum(["track", "artist", "album"]).parse(url.searchParams.get("type") ?? "track");
      return done({ type, results: await spotifyCatalogSearch(owner, q, type) });
    }
    case "POST stations": {
      const { request_id, ...station } = stationBody.extend({ request_id: uuid.optional() }).parse(await body());
      const saved = await manage.saveMusicStation(db, owner, station, request_id);
      return done({ created: saved.created, station: (await stations(db, owner)).find((s) => s.id === saved.id) ?? null });
    }
    case "PUT stations/id": {
      const saved = await manage.saveMusicStation(db, owner, { ...stationBody.parse(await body()), id: uuid.parse(id) });
      return done({ station: (await stations(db, owner)).find((s) => s.id === saved.id) ?? null });
    }
    case "DELETE stations/id": {
      const removed = await manage.deleteMusicStation(db, owner, uuid.parse(id));
      if (!removed.deleted) throw new MusicError(404, "not_found", "Station not found.");
      return done({ deleted: true });
    }
    case "POST initialize":
      await initializeMusic(db, owner);
      return done({ created: true, stations: await stations(db, owner) });
    case "POST radio/refresh": {
      const refreshed = await refreshLiveMusic(db, owner);
      return done({ status: refreshed.status, upcoming: await savedMix(db, owner, "mix_id" in refreshed ? refreshed.mix_id : undefined) });
    }
    case "POST mix": {
      const { publish, separate, ...input } = mixBody.parse(await body());
      const mix = await generateMusic(db, owner, input);
      let playlist: { url: string; tracks: number } | null = null;
      let publish_error: ReturnType<typeof failure> | null = null;
      // Rebuilding only saves the selection, as the web's Generate does; Spotify is written only when the phone asks to publish.
      if (publish) {
        try { const synced = await syncMusic(db, owner, { mix_id: mix.id, separate }); playlist = { url: synced.url, tracks: synced.tracks }; }
        catch (error) { publish_error = failure(error); }
      }
      return done({ upcoming: await savedMix(db, owner, mix.id), diagnostics: mix.diagnostics, playlist, publish_error });
    }
    case "GET liked": {
      const offset = z.coerce.number().int().min(0).max(1000000).parse(url.searchParams.get("offset") ?? "0");
      const page = await readLikedSongs(owner, offset);
      const keys = [...new Set(page.tracks.map((t) => candidateKey(t.title, t.artist)))];
      const known = keys.length ? await db.from("music_candidates").select("normalized_key").eq("user_id", owner).in("normalized_key", keys) : { data: [], error: null };
      if (known.error) throw new MusicError(503, "storage_failed", "Your music collection could not be checked.");
      const imported = new Set((known.data ?? []).map((r) => r.normalized_key));
      return done({
        offset: page.offset, total: page.total, skipped: page.skipped, next_offset: page.nextOffset,
        tracks: page.tracks.map((t) => ({ ...t, spotify_uri: uri(t.id), imported: imported.has(candidateKey(t.title, t.artist)) })),
      });
    }
    case "POST liked/import":
      return done(await importLikedSongs(db, owner, likedSongsImportInput.strict().parse(await body())));
    default:
      return { handled: false };
  }
}
