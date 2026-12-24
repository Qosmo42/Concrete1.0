import { z } from "zod";
import { stations } from "./radio";
import { absoluteHttps } from "./listener";

const countRow = z.object({ station_id: z.string(), podcast: z.boolean(), episode_count: z.coerce.number().int().nonnegative(), playable_count: z.coerce.number().int().nonnegative(), latest_episode_at: z.string().nullable() });
export const listenerStationCounts = z.array(countRow);
export type ListenerStationCount = z.infer<typeof countRow>;
export function listenerStationMetadata(id: string) {
  const station = stations.find(s => s.id === id);
  return { id, name: station?.name ?? id.replace(/[-_\s]+/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()), tag: station?.tag ?? null, description: station?.description ?? null, artwork_url: absoluteHttps(station?.art) };
}
export function buildListenerStations(counts: ListenerStationCount[]) {
  const ids: string[] = stations.map(s => s.id);
  for (const row of counts) if (!ids.includes(row.station_id) && row.station_id !== "podcasts") ids.push(row.station_id);
  // Publisher episodes have a dedicated inbox in the web app. Keep this entry
  // visible when empty too; station IDs on existing episode DTOs stay unchanged.
  if (!ids.includes("podcasts")) ids.push("podcasts");
  return ids.map(id => {
    const matching = counts.filter(row => id === "podcasts" ? row.podcast || row.station_id === "podcasts" : row.station_id === id && !row.podcast);
    const metadata = id === "podcasts" ? { id, name: "Podcasts", tag: null, description: null, artwork_url: null } : listenerStationMetadata(id);
    return { ...metadata, episode_count: matching.reduce((n, r) => n + r.episode_count, 0), playable_count: matching.reduce((n, r) => n + r.playable_count, 0), latest_episode_at: matching.reduce<string | null>((latest, r) => r.latest_episode_at && (!latest || r.latest_episode_at > latest) ? r.latest_episode_at : latest, null) };
  });
}
export const listenerEpisodeQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(60),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
  station_id: z.string().optional(),
  q: z.string().trim().min(1).max(100).optional(),
  view: z.enum(["all", "saved", "unfinished"]).default("all"),
});