import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireRadioOwner } from "./radio-access-middleware";
import { addFeedWithReaderInput, refreshFeedInput, feedIdInput, inboxInput, podcastActionInput } from "./podcast-player";

export const listPodcastFeeds = createServerFn({ method: "GET" }).middleware([requireRadioOwner]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "private, no-store");
  return (await import("./podcast-player.server")).listPodcastSubscriptions(context.supabase, context.userId);
});
export const addPodcastFeed = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(addFeedWithReaderInput).handler(async ({ data, context }) =>
  (await import("./podcast-player.server")).subscribePodcast(context.supabase, context.userId, data.url, data.readerResponse));
export const refreshPodcastFeed = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(refreshFeedInput).handler(async ({ data, context }) =>
  (await import("./podcast-player.server")).refreshPodcastSubscription(context.supabase, context.userId, data.id, data.readerResponse));
export const removePodcastFeed = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(feedIdInput).handler(async ({ data, context }) => {
  await (await import("./podcast-player.server")).removePodcastSubscription(context.supabase, context.userId, data.id);
  return { message: "Subscription removed. Your existing episodes and clips are kept." };
});
export const listPodcastInbox = createServerFn({ method: "GET" }).middleware([requireRadioOwner]).inputValidator(inboxInput).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "private, no-store");
  const page = await (await import("./podcast-player.server")).podcastInboxRows(context.supabase, context.userId, data);
  const { episodeForPlayback } = await import("./episode-mapping.server");
  const episodes = []; for (const row of page.rows) episodes.push(await episodeForPlayback(context.supabase, row));
  return { episodes, count: page.count };
});
export const curatePodcastEpisode = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(podcastActionInput).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc("curate_podcast_episode", { _episode_id: data.id, _action: data.action });
  if (result.error) throw new Error("Your episode could not be updated. Try again."); return { id: data.id, state: data.action };
});