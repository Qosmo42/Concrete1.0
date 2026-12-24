import { z } from "zod";
import { fetchSourceResponse } from "./source-fetch.server";
import { MusicError } from "./music-spotify.server";
const credit = z.object({
  name: z.string(),
  artist: z.object({ id: z.string(), name: z.string() }),
});
const recording = z.object({
  id: z.string().uuid(),
  title: z.string(),
  length: z.number().nullable().optional(),
  "artist-credit": z.array(credit),
  "first-release-date": z.string().optional(),
});
async function readMusicBrainz(path: string) {
  const response = await fetchSourceResponse(`https://musicbrainz.org/ws/2/${path}`, {
    headers: {
      "User-Agent": "MickeyRadio/1.0 (https://mickeyradio.com)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new MusicError(
      response.status,
      "metadata_unavailable",
      response.status === 503
        ? "MusicBrainz is busy. Please wait before another search."
        : "MusicBrainz metadata is unavailable.",
    );
  const body = await response.text();
  if (body.length > 1500000)
    throw new MusicError(
      503,
      "metadata_too_large",
      "MusicBrainz returned too much data. Try a more specific search.",
    );
  return JSON.parse(body) as unknown;
}
function mapRecording(r: z.infer<typeof recording>) {
  return {
    source_id: r.id,
    title: r.title,
    artist: r["artist-credit"].map((c) => c.name).join(" & "),
    duration_ms: r.length ?? null,
    decade: r["first-release-date"]
      ? Math.floor(Number(r["first-release-date"].slice(0, 4)) / 10) * 10
      : null,
    source: "musicbrainz" as const,
  };
}
export async function musicBrainzSearch(query: string) {
  const results = z
    .object({ recordings: z.array(recording) })
    .parse(
      await readMusicBrainz(
        `recording?${new URLSearchParams({ query, fmt: "json", limit: "20" })}`,
      ),
    );
  return results.recordings.map(mapRecording);
}
export async function musicBrainzRecording(id: string) {
  return mapRecording(
    recording.parse(await readMusicBrainz(`recording/${id}?inc=artist-credits&fmt=json`)),
  );
}
