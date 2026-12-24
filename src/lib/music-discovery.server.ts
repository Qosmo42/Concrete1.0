import { z } from "zod";
import { candidateKey, normalizeMusic, exactRecordingMatch } from "./music";
import { fetchSourceResponse } from "./source-fetch.server";
import type { MusicDB } from "./music-spotify.server";

const UA = { "User-Agent": "MickeyRadio/1.0 (https://mickeyradio.com)", Accept: "application/json" };
const TARGET_POOL = 60; // stop adding once this many undecided discoveries exist
const PER_RUN = 8;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function json(url: string) {
  const res = await fetchSourceResponse(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`discovery_http_${res.status}`);
  const body = await res.text();
  if (body.length > 1_500_000) throw new Error("discovery_too_large");
  return JSON.parse(body) as unknown;
}

const radioSchema = z.record(z.string(), z.array(z.object({ recording_mbid: z.string().uuid(), similar_artist_name: z.string() })));

/** Recordings by similar artists that are not already in the owner's library, one per artist first. */
export function freshRecordings(radio: z.infer<typeof radioSchema>, libraryArtists: Set<string>, seen: Set<string>) {
  const out: { id: string; artist: string }[] = [];
  for (const recs of Object.values(radio)) {
    const rec = recs.find((r) => !seen.has(r.recording_mbid));
    if (rec && !libraryArtists.has(normalizeMusic(rec.similar_artist_name))) out.push({ id: rec.recording_mbid, artist: rec.similar_artist_name });
  }
  return out;
}

/** Finds new songs from artists similar to the owner's explicit favorites using MusicBrainz + ListenBrainz, resolved on Spotify. */
export async function discoverNewMusic(db: MusicDB, owner: string) {
  const undecided = await db.from("music_candidates").select("id", { count: "exact", head: true }).eq("user_id", owner).in("category", ["discovery", "wildcard"]).eq("excluded", false);
  if (undecided.error) throw new Error("discovery_storage");
  if ((undecided.count ?? 0) >= TARGET_POOL) return { added: 0, skipped: true };
  const lib = await db.from("music_candidates").select("artist,category,loved,source_id").eq("user_id", owner).limit(2000);
  const dismissed = await db.from("music_discovery_decisions").select("source_id").eq("user_id", owner).limit(2000);
  if (lib.error || dismissed.error) throw new Error("discovery_storage");
  const libraryArtists = new Set((lib.data ?? []).map((r) => normalizeMusic(r.artist)));
  const seen = new Set([...(lib.data ?? []).map((r) => r.source_id ?? ""), ...(dismissed.data ?? []).map((r) => r.source_id)]);
  const favorites = [...new Set((lib.data ?? []).filter((r) => r.category === "favorite" || r.loved).map((r) => r.artist))];
  const seeds = favorites.sort(() => Math.random() - 0.5).slice(0, 3);
  const { spotifySearch } = await import("./music-spotify.server");
  let added = 0;
  for (const seed of seeds) {
    if (added >= PER_RUN) break;
    const artists = z.object({ artists: z.array(z.object({ id: z.string().uuid(), name: z.string(), score: z.number() })) })
      .parse(await json(`https://musicbrainz.org/ws/2/artist?${new URLSearchParams({ query: `artist:"${seed.replace(/"/g, "")}"`, fmt: "json", limit: "3" })}`));
    const mbid = artists.artists.find((a) => a.score >= 95 && normalizeMusic(a.name) === normalizeMusic(seed))?.id;
    await pause(1100);
    if (!mbid) continue;
    const radio = radioSchema.parse(await json(`https://api.listenbrainz.org/1/lb-radio/artist/${mbid}?mode=easy&max_similar_artists=8&max_recordings_per_artist=3&pop_begin=0&pop_end=100`));
    for (const rec of freshRecordings(radio, libraryArtists, seen).slice(0, 4)) {
      if (added >= PER_RUN) break;
      await pause(1100);
      const r = z.object({ title: z.string(), length: z.number().nullable().optional(), "first-release-date": z.string().optional(), "artist-credit": z.array(z.object({ name: z.string() })) })
        .safeParse(await json(`https://musicbrainz.org/ws/2/recording/${rec.id}?inc=artist-credits&fmt=json`).catch(() => null));
      if (!r.success) continue;
      const title = r.data.title, artist = r.data["artist-credit"].map((c) => c.name).join(" & ");
      if (/karaoke|tribute|instrumental|remix|\blive\b/i.test(title)) continue;
      const tracks = await spotifySearch(owner, `track:${title} artist:${artist}`).catch(() => []);
      const match = tracks.filter((t) => exactRecordingMatch({ title, artist }, t)).sort((a, b) => Number(a.explicit) - Number(b.explicit))[0];
      if (!match) continue;
      const year = r.data["first-release-date"]?.slice(0, 4);
      const saved = await db.from("music_candidates").upsert({
        user_id: owner, title, artist, album: match.album?.name?.slice(0, 300) ?? "", category: "discovery", source: "musicbrainz", source_id: rec.id,
        normalized_key: candidateKey(title, artist), duration_ms: r.data.length ?? null, decade: year ? Math.floor(Number(year) / 10) * 10 : null,
        spotify_id: match.id, spotify_duration_ms: match.duration_ms, spotify_explicit: match.explicit, resolution_status: "matched", resolved_at: new Date().toISOString(),
      }, { onConflict: "user_id,normalized_key", ignoreDuplicates: true }).select("id");
      if (saved.error) throw new Error("discovery_storage");
      seen.add(rec.id); libraryArtists.add(normalizeMusic(rec.artist));
      added += saved.data?.length ?? 0;
    }
  }
  if (added) await db.rpc("music_radio_dirty", { p_user: owner }); // live Supermix picks the new songs up without restarting
  return { added, skipped: false };
}
