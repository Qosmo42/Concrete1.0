import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { boundedText } from "./content-sources.server";
import { fetchSourceResponse } from "./source-fetch.server";
import { parsePodcastResponse, parsePodcastReaderSnapshot, publicPodcastUrl, podcastSourceGuid } from "./podcast-player";

export class PodcastReaderUnavailable extends Error {}
/** The feed was read but holds nothing MickeyRadio can play. */
export class PodcastFeedInvalid extends Error {}
export class PodcastNotFound extends Error {}
type Db = SupabaseClient<Database>;

// The functions below are the single implementation behind the web podcast page and the Android listener API.
export async function listPodcastSubscriptions(db: Db, userId: string) {
  const result = await db.from("podcast_feeds").select("id,url,title,last_refreshed_at,episodes(artwork_url)").eq("user_id", userId).not("episodes.artwork_url", "is", null).order("created_at", { ascending: false }).limit(200).limit(1, { referencedTable: "episodes" });
  if (result.error) throw new Error("Your subscribed feeds could not be loaded.");
  return result.data.map(({ episodes, ...feed }) => ({ ...feed, artwork: episodes[0]?.artwork_url ?? null }));
}
export async function subscribePodcast(db: Db, userId: string, url: string, snapshot?: string) {
  const content = await readPodcastForImport(url, snapshot);
  if (!content) return { requiresBrowserRead: true as const, url };
  if (!content.episodes.length) throw new PodcastFeedInvalid("No playable episodes were found in this feed.");
  const existing = await db.from("podcast_feeds").select("id,url").eq("user_id", userId).eq("url", url).maybeSingle();
  if (existing.error) throw new Error("Your subscriptions could not be checked.");
  let feed = existing.data;
  if (!feed) {
    const created = await db.from("podcast_feeds").insert({ user_id: userId, url, title: content.title }).select("id,url").single();
    if (created.error) throw new Error("This feed could not be subscribed. Try again; duplicate subscriptions are prevented."); feed = created.data;
  }
  return { ...await syncPodcastFeed(db, userId, feed, content), feedId: feed.id };
}
export async function refreshPodcastSubscription(db: Db, userId: string, id: string, snapshot?: string) {
  const feed = await db.from("podcast_feeds").select("id,url").eq("id", id).eq("user_id", userId).maybeSingle();
  if (feed.error || !feed.data) throw new PodcastNotFound("This subscription could not be found.");
  const content = await readPodcastForImport(feed.data.url, snapshot);
  if (!content) return { requiresBrowserRead: true as const, url: feed.data.url };
  return syncPodcastFeed(db, userId, feed.data, content);
}
export async function removePodcastSubscription(db: Db, userId: string, id: string) {
  const result = await db.from("podcast_feeds").delete().eq("id", id).eq("user_id", userId);
  if (result.error) throw new Error("The feed could not be removed.");
}
export async function podcastInboxRows(db: Db, userId: string, input: { state: "new" | "queued" | "archived"; page: number }) {
  const result = await db.from("episodes").select("*", { count: "exact" }).eq("user_id", userId).not("publisher", "is", null).eq("inbox_state", input.state)
    .order("published_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).range(input.page * 30, input.page * 30 + 29);
  if (result.error) throw new Error("Your podcast inbox could not be loaded.");
  return { rows: result.data, count: result.count ?? 0 };
}

export async function readPodcastForImport(url: string, snapshot?: string) {
  // Browser snapshots are untrusted public metadata: revalidate size, identity,
  // enclosures and content before any owner-scoped write. Never fetch their URLs.
  if (snapshot !== undefined) return parsePodcastReaderSnapshot(url, snapshot);
  try { return await readPublicPodcast(url); }
  catch (error) {
    if (!(error instanceof PodcastReaderUnavailable)) throw error;
    return null;
  }
}

export async function readPublicPodcast(url: string) {
  // Only contact this fixed public reader. Never server-fetch user-supplied hosts,
  // so DNS rebinding and redirects cannot reach MickeyRadio's private network.
  const endpoint = new URL("https://api.rss2json.com/v1/api.json");
  endpoint.searchParams.set("rss_url", publicPodcastUrl(url));
  let response: Response;
  try { response = await fetchSourceResponse(endpoint, { signal: AbortSignal.timeout(20000) }); }
  catch {
    console.warn("Podcast reader unavailable", { stage: "request" });
    throw new PodcastReaderUnavailable("The public feed reader could not retrieve this podcast. Try again later.");
  }
  if (!response.ok) {
    console.warn("Podcast reader unavailable", { stage: "response", status: response.status });
    await response.body?.cancel();
    throw new PodcastReaderUnavailable("The public feed reader could not retrieve this podcast. Try again later.");
  }
  try { return parsePodcastResponse(JSON.parse(await boundedText(response, 3000000))); }
  catch { throw new PodcastFeedInvalid("No supported public podcast feed was returned. Check the RSS address and try again."); }
}
export async function syncPodcastFeed(db: SupabaseClient<Database>, userId: string, feed: { id: string; url: string }, parsed?: Awaited<ReturnType<typeof readPublicPodcast>>) {
  const content = parsed ?? await readPublicPodcast(feed.url);
  if (!content.episodes.length) throw new PodcastFeedInvalid("This feed has no supported audio episodes.");
  let added = 0;
  for (const e of content.episodes) {
    // The first Planet Money importer used unprefixed GUIDs. Preserve those rows.
    const guid = podcastSourceGuid(feed.url, e.guid);
    const existing = await db.from("episodes").select("id,podcast_feed_id").eq("user_id", userId).eq("source_guid", guid).maybeSingle();
    if (existing.error) throw new Error("Existing podcast episodes could not be checked.");
    if (existing.data) {
      if (existing.data.podcast_feed_id !== feed.id) {
        const relinked = await db.from("episodes").update({ podcast_feed_id: feed.id }).eq("id", existing.data.id).eq("user_id", userId);
        if (relinked.error) throw new Error("The existing episode could not be linked to this subscription.");
      }
      continue;
    }
    if (feed.url === "https://feeds.npr.org/510289/podcast.xml") {
      const legacy = await db.from("episodes").select("id").eq("user_id", userId).eq("source_guid", e.guid).eq("publisher", "NPR · Planet Money").maybeSingle();
      if (legacy.error) throw new Error("Existing podcast episodes could not be checked.");
      if (legacy.data) continue;
    }
    const saved = await db.from("episodes").insert({ user_id: userId, station_id: "curiosity", title: e.title, description: e.description,
      audio_url: e.audio, duration_seconds: e.duration, privacy: "general", publisher: content.title, source_guid: guid, source_url: e.sourceUrl,
      artwork_url: e.artwork, podcast_feed_id: feed.id, published_at: e.publishedAt, inbox_state: "new", is_sample: false });
    if (saved.error && saved.error.code !== "23505") throw new Error("Podcast episodes could not be saved. Retrying will not duplicate episodes.");
    if (!saved.error) added++;
  }
  const updated = await db.from("podcast_feeds").update({ title: content.title, last_refreshed_at: new Date().toISOString() }).eq("id", feed.id).eq("user_id", userId);
  if (updated.error) throw new Error("Episodes were checked, but the refresh time could not be saved.");
  return { added, message: `${added} new episode${added === 1 ? "" : "s"} added to your inbox.` };
}