import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { syncPodcastFeed } from "./podcast-player.server";
import { podcastRefreshWindow } from "./podcast-refresh";

export async function launchDailyPodcastRefresh(db: SupabaseClient<Database>, now = new Date()) {
  if (!podcastRefreshWindow(now).due) return { ok: true, skipped: true };
  // The atomic Cloud function resolves the pinned owner, deduplicates by Eastern day,
  // and dispatches one authenticated database webhook per subscription.
  const result = await db.rpc("launch_daily_podcast_refresh");
  if (result.error) throw new Error("The daily podcast check could not start.");
  return { ok: true, dispatched: result.data };
}

export async function claimPodcastRefresh(db: SupabaseClient<Database>, id: string, token: string) {
  const lease: string = crypto.randomUUID();
  const result = await db.rpc("claim_podcast_refresh", { p_id: id, p_token: token, p_lease: lease });
  if (result.error) throw new Error("The podcast check could not be claimed.");
  const task = result.data[0];
  return task ? { ...task, id, lease } : null;
}

export async function finishPodcastRefresh(db: SupabaseClient<Database>, task: NonNullable<Awaited<ReturnType<typeof claimPodcastRefresh>>>) {
  let ok = false;
  try {
    await syncPodcastFeed(db, task.owner_id, { id: task.feed_id, url: task.feed_url });
    ok = true;
  } catch (error) {
    // Only log known internal stages, never provider bodies, URLs or content.
    const message = error instanceof Error ? error.message : "";
    const stage = /reader|retrieve|feed was returned|supported audio/i.test(message) ? "reader" :
      /Existing|existing episode|linked/i.test(message) ? "lookup" :
      /saved|refresh time/i.test(message) ? "save" : "unknown";
    console.warn("Daily podcast feed check unavailable", { stage });
  }
  const result = await db.rpc("finish_podcast_refresh", { p_id: task.id, p_lease: task.lease, p_ok: ok });
  if (result.error || !result.data) throw new Error("The podcast check result could not be saved.");
  return { ok };
}