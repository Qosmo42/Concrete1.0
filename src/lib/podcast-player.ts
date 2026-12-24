import { z } from "zod";
import { spokenText } from "./content-sources";
import { podcastDuration } from "./podcasts";

export function publicPodcastUrl(value: string) {
  const url = new URL(value.trim());
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
    !host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":") ||
    /(^|\.)(localhost|local|internal|home|test|invalid|onion)$/.test(host)) throw new Error("Use a public HTTPS podcast feed, without a password or private network address.");
  url.hash = "";
  return url.toString();
}
export const addFeedInput = z.object({ url: z.string().min(1).max(2000).transform(publicPodcastUrl) });
const readerSnapshot = z.string().min(1).max(3000000).optional();
export const addFeedWithReaderInput = addFeedInput.extend({ readerResponse: readerSnapshot });
export const feedIdInput = z.object({ id: z.string().uuid() });
export const refreshFeedInput = feedIdInput.extend({ readerResponse: readerSnapshot });
export const podcastActionInput = z.object({ id: z.string().uuid(), action: z.enum(["new", "queued", "archived"]) });
export const inboxInput = z.object({ state: z.enum(["new", "queued", "archived"]), page: z.number().int().min(0).max(10000).default(0) });
export function podcastSourceGuid(url: string, guid: string) { return `podcast:${JSON.stringify([publicPodcastUrl(url), guid])}`; }
function safeUrl(value: unknown) { try { return typeof value === "string" ? publicPodcastUrl(value) : null; } catch { return null; } }
const feedResponse = z.object({ status: z.literal("ok"), feed: z.object({ title: z.string().min(1).max(500), image: z.string().optional() }), items: z.array(z.unknown()).max(100) });
const item = z.object({ title: z.string().min(1).max(1000), guid: z.string().optional(), link: z.string().optional(), pubDate: z.string().optional(), description: z.string().optional(), thumbnail: z.string().optional(), enclosure: z.object({ link: z.string(), type: z.string().optional(), duration: z.union([z.string(), z.number()]).optional() }) });
export function parsePodcastResponse(value: unknown) {
  const parsed = feedResponse.parse(value);
  const episodes = parsed.items.flatMap(raw => {
    const result = item.safeParse(raw); if (!result.success) return [];
    const e = result.data; const audio = safeUrl(e.enclosure.link);
    if (!audio || (e.enclosure.type && !e.enclosure.type.startsWith("audio/") && e.enclosure.type !== "application/octet-stream")) return [];
    const date = e.pubDate ? Date.parse(e.pubDate.replace(" ", "T") + (/Z$|[+-]\d\d:\d\d$/.test(e.pubDate) ? "" : "Z")) : NaN;
    const duration = podcastDuration(e.enclosure.duration);
    return [{ guid: (e.guid || audio).slice(0, 2000), title: spokenText(e.title).slice(0, 500), description: spokenText((e.description ?? "").slice(0, 20000)).slice(0, 2000), audio,
      duration: Number.isFinite(duration) && duration > 0 ? Math.min(172800, Math.floor(duration)) : 0,
      artwork: safeUrl(e.thumbnail) ?? safeUrl(parsed.feed.image), sourceUrl: safeUrl(e.link), publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : null }];
  }).sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "")).slice(0, 10);
  return { title: spokenText(parsed.feed.title), episodes };
}
export function parsePodcastReaderSnapshot(url: string, text: string) {
  if (new TextEncoder().encode(text).byteLength > 3000000) throw new Error("Podcast response exceeded the safe limit.");
  const value: unknown = JSON.parse(text);
  const identity = z.object({ feed: z.object({ url: z.string().max(2000).transform(publicPodcastUrl) }) }).parse(value);
  if (identity.feed.url !== publicPodcastUrl(url)) throw new Error("The reader returned a different podcast feed. Try again.");
  return parsePodcastResponse(value);
}
export function reorderQueue<T extends { id: string }>(queue: T[], source: string, target: string) {
  const from = queue.findIndex(e => e.id === source), to = queue.findIndex(e => e.id === target);
  if (from < 0 || to < 0 || from === to) return queue;
  const result = [...queue]; const moved = result.splice(from, 1)[0]!; result.splice(to, 0, moved); return result;
}
export function curatedQueue<T extends { id: string }>(queue: T[], episode: T, action: "new" | "queued" | "archived") {
  if (action !== "queued") return queue.filter(e => e.id !== episode.id);
  return queue.some(e => e.id === episode.id) ? queue : [...queue, episode];
}