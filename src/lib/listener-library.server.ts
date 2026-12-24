import { z } from "zod";
import { authenticateListener, jsonBody, ListenerError, listenerEpisodeDtos, listenerEpisodeColumns, listenerFailure, listenerHeaders as headers, listenerUuids, removeFinishedFromQueue } from "./listener.server";
import { absoluteHttps } from "./listener";
import { publicPodcastUrl } from "./podcast-player";

export type ListenerLibraryAction = "listened" | "recent" | "saved" | "clips-list" | "clip-edit" | "clip-delete" | "inbox" | "curate" | "feeds" | "feed-add" | "feed-refresh" | "feed-delete";
const page = z.coerce.number().int().min(1).max(10000).default(1);
const savedInput = z.object({ saved: z.boolean() }).strict();
const clipEditInput = z.object({ note: z.string().max(4000).optional(), archived: z.boolean().optional() }).strict().refine(v => v.note !== undefined || v.archived !== undefined);
const clipListQuery = z.object({ page, archived: z.enum(["true", "false"]).default("false") });
const inboxQuery = z.object({ page, state: z.enum(["new", "queued", "archived"]).default("new") });
const curateInput = z.object({ action: z.enum(["new", "queued", "archived"]) }).strict();
const feedInput = z.object({ url: z.string().min(1).max(2000) }).strict();
const recentQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const readerDown = "The podcast reader is temporarily unavailable. Try again later; retrying will not duplicate episodes.";
const feedDto = (f: { id: string; title: string; url: string; artwork: string | null; last_refreshed_at: string | null }) => ({ id: f.id, title: f.title, url: f.url, artwork_url: absoluteHttps(f.artwork), last_checked_at: f.last_refreshed_at });

/** Android library, clips and podcast endpoints. Every scope comes from the linked device, and each write reuses the web app's helper. */
export async function handleListenerLibrary(request: Request, action: ListenerLibraryAction, pathId?: string) {
  try {
    const { db, device } = await authenticateListener(request); const u = device.user_id;
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const id = pathId === undefined ? "" : z.string().uuid().parse(pathId);
    const ownedEpisode = async () => {
      const episode = await db.from("episodes").select("id,duration_seconds").eq("id", id).eq("user_id", u).eq("is_sample", false).maybeSingle();
      if (episode.error) throw new ListenerError(503, "Episode unavailable.");
      if (!episode.data) throw new ListenerError(404, "Episode not available.");
      return episode.data;
    };
    if (action === "listened") {
      const episode = await ownedEpisode();
      // Same write as the web's "Mark as listened": completed at the full length, then out of the queue.
      const saved = await db.from("playback_progress").upsert({ user_id: u, episode_id: id, position_seconds: episode.duration_seconds > 0 ? episode.duration_seconds : 0, completed: true, updated_at: new Date().toISOString() }, { onConflict: "user_id,episode_id" });
      if (saved.error) throw new ListenerError(503, "Not marked as listened.");
      await removeFinishedFromQueue(db, u, id);
      return Response.json({ ok: true, episode_id: id, completed: true }, { headers });
    }
    if (action === "saved") {
      const { saved } = savedInput.parse(await jsonBody(request)); await ownedEpisode();
      const result = saved
        ? await db.from("saved_episodes").upsert({ user_id: u, episode_id: id }, { onConflict: "user_id,episode_id", ignoreDuplicates: true })
        : await db.from("saved_episodes").delete().eq("user_id", u).eq("episode_id", id);
      if (result.error) throw new ListenerError(503, "Bookmark not saved.");
      return Response.json({ ok: true, saved }, { headers });
    }
    if (action === "recent") {
      const { limit } = recentQuery.parse(query);
      const state = await db.from("listening_states").select("queue_ids").eq("user_id", u).maybeSingle();
      if (state.error) throw new ListenerError(503, "Recently listened unavailable.");
      const queue = state.data?.queue_ids ?? [];
      // Read past the queue and any removed episodes so the page can still fill.
      const done = await db.from("playback_progress").select("episode_id").eq("user_id", u).eq("completed", true).order("updated_at", { ascending: false }).limit(Math.min(1000, limit * 2 + queue.length));
      if (done.error) throw new ListenerError(503, "Recently listened unavailable.");
      const ids = listenerUuids(done.data.map(p => p.episode_id)).filter(e => !queue.includes(e)).slice(0, 100);
      const rows = ids.length ? await db.from("episodes").select(listenerEpisodeColumns).eq("user_id", u).eq("is_sample", false).in("id", ids) : { data: [], error: null };
      if (rows.error) throw new ListenerError(503, "Recently listened unavailable.");
      const byId = new Map(rows.data.map(e => [e.id, e]));
      const episodes = await listenerEpisodeDtos(db, u, ids.flatMap(e => { const row = byId.get(e); return row ? [row] : []; }).slice(0, limit));
      return Response.json({ ok: true, episodes }, { headers });
    }
    if (action === "clips-list") {
      const input = clipListQuery.parse(query);
      const { readClipPage } = await import("./listening-clips.server");
      const result = await readClipPage(db, u, { page: input.page - 1, archived: input.archived === "true" }).catch(() => { throw new ListenerError(503, "Clips unavailable."); });
      const episodes = await listenerEpisodeDtos(db, u, result.episodes.filter(e => !e.is_sample));
      const clips = result.clips.map(c => ({ id: c.id, episode_id: c.episode_id, position_seconds: c.position_seconds, note: c.note, context_text: c.context_text, phrases: c.phrases, created_at: c.created_at, archived: c.archived_at !== null, episode: episodes.find(e => e.id === c.episode_id) ?? null }));
      return Response.json({ ok: true, clips, count: result.count }, { headers });
    }
    if (action === "clip-edit") {
      const change = clipEditInput.parse(await jsonBody(request));
      const { editClip } = await import("./listening-clips.server");
      const clip = await editClip(db, u, id, { ...(change.note !== undefined && { note: change.note }), ...(change.archived !== undefined && { archived: change.archived }) }).catch(() => { throw new ListenerError(503, "Clip not saved."); });
      if (!clip) throw new ListenerError(404, "Clip not found.");
      return Response.json({ ok: true, clip: { id: clip.id, note: clip.note, archived: clip.archived_at !== null } }, { headers });
    }
    if (action === "clip-delete") {
      const { deleteClip } = await import("./listening-clips.server");
      await deleteClip(db, u, id).catch(() => { throw new ListenerError(503, "Clip not removed."); });
      return Response.json({ ok: true }, { headers });
    }
    const podcasts = await import("./podcast-player.server");
    // Feed problems are the caller's to fix; reader and storage problems are safe to retry.
    const podcastError = (error: unknown) => error instanceof ListenerError ? error
      : error instanceof podcasts.PodcastNotFound ? new ListenerError(404, "Subscription not found.")
      : error instanceof podcasts.PodcastFeedInvalid ? new ListenerError(422, error.message)
      : new ListenerError(503, "Podcast request not completed. Retrying will not duplicate episodes.");
    if (action === "inbox") {
      const input = inboxQuery.parse(query);
      const result = await podcasts.podcastInboxRows(db, u, { state: input.state, page: input.page - 1 }).catch(() => { throw new ListenerError(503, "Podcast inbox unavailable."); });
      return Response.json({ ok: true, episodes: await listenerEpisodeDtos(db, u, result.rows.filter(e => !e.is_sample)), count: result.count }, { headers });
    }
    if (action === "curate") {
      const { action: next } = curateInput.parse(await jsonBody(request));
      const result = await db.rpc("listener_curate_podcast", { p_device: device.id, p_episode: id, p_action: next });
      if (result.error) throw new ListenerError(result.error.message.includes("Queue is full") ? 409 : 503, result.error.message.includes("Queue is full") ? "The queue is full." : "Episode not updated.");
      if (result.data !== next) throw new ListenerError(404, "Podcast episode not available.");
      return Response.json({ ok: true, id, state: next }, { headers });
    }
    if (action === "feeds") {
      const feeds = await podcasts.listPodcastSubscriptions(db, u).catch(() => { throw new ListenerError(503, "Subscriptions unavailable."); });
      return Response.json({ ok: true, feeds: feeds.map(feedDto) }, { headers });
    }
    if (action === "feed-add") {
      const body = feedInput.parse(await jsonBody(request));
      let url: string;
      try { url = publicPodcastUrl(body.url); } catch { throw new ListenerError(400, "Use a public HTTPS podcast feed address."); }
      try {
        // The server reads the feed through the fixed public reader only; it never contacts the feed's own host.
        const result = await podcasts.subscribePodcast(db, u, url);
        if ("requiresBrowserRead" in result) throw new ListenerError(503, readerDown);
        const feed = (await podcasts.listPodcastSubscriptions(db, u)).find(f => f.id === result.feedId);
        if (!feed) throw new ListenerError(503, "Subscribed, but the feed could not be read back. Refresh your subscriptions.");
        return Response.json({ ok: true, feed: feedDto(feed), added: result.added }, { headers });
      } catch (error) { throw podcastError(error); }
    }
    if (action === "feed-refresh") {
      try {
        const result = await podcasts.refreshPodcastSubscription(db, u, id);
        if ("requiresBrowserRead" in result) throw new ListenerError(503, readerDown);
        return Response.json({ ok: true, added: result.added }, { headers });
      } catch (error) { throw podcastError(error); }
    }
    await podcasts.removePodcastSubscription(db, u, id).catch(() => { throw new ListenerError(503, "Subscription not removed."); });
    return Response.json({ ok: true }, { headers });
  } catch (error) { return listenerFailure(error, action); }
}
