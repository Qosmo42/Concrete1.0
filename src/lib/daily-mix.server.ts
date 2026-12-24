import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { combineDailyMixScripts, dailyMixDay, dailyMixEpisodeId, dailyMixSources } from "./daily-mix";
import { fetchSource, requireSourceOwner } from "./content-sources.server";
import { sourceNames } from "./content-sources";

function errorCode(error: unknown) {
  return typeof error === "object" && error && "code" in error && typeof error.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : error instanceof Error ? error.name : "unknown";
}

// One combined episode per day: calendar, weather, then news, narrated as a single file.
// service=true only with the service client and an already verified owner (linked phone): same priority as the web button.
export async function prepareDailyMix(db: SupabaseClient<Database>, userId: string, scheduled?: { day: string }, service = false) {
  const day = scheduled?.day ?? dailyMixDay();
  const warnings: string[] = [];
  await requireSourceOwner(db, userId);
  let stage = "edition-id";
  try {
    const id = await dailyMixEpisodeId(userId, day);
    stage = "existing-edition";
    const existing = await db.from("episodes").select("id,audio_status,audio_path,audio_url").eq("id", id).eq("user_id", userId).maybeSingle();
    if (existing.error) throw existing.error;
    if (!existing.data) {
      const scripts: string[] = [];
      const links: string[] = [];
      let stationId: string | null = null;
      for (const source of dailyMixSources) {
        try {
          const draft = await fetchSource(source, { headlineLimit: 5, ...(source === "calendar" ? { meetingContext: true } : {}) });
          scripts.push(draft.script);
          links.push(...draft.links);
          stationId ??= draft.stationId;
        } catch (error) {
          console.error("Daily mix preparation failed", { source, stage: "source-read", code: errorCode(error) });
          warnings.push(`${sourceNames[source]} was left out.`);
        }
      }
      if (!scripts.length || !stationId) return { episodeIds: [], warnings, day };
      stage = "save-script";
      const saved = await db.from("episodes").upsert({
        id, user_id: userId, title: `Daily Mix · ${day}`,
        station_id: stationId, description: "Your calendar, weather and news in one briefing, narrated by your home PC. Source facts only.",
        transcript: combineDailyMixScripts(scripts), privacy: "personal", script_final: true,
        is_sample: false, audio_status: "waiting", duration_seconds: 0,
        source_url: links[0] ?? null,
      }, { onConflict: "id", ignoreDuplicates: true });
      if (saved.error) throw saved.error;
    }
    stage = "enqueue-audio";
    if (!existing.data?.audio_path && !existing.data?.audio_url) {
      const remake = existing.data?.audio_status === "failed";
      const queued = scheduled || service
        ? await db.rpc("worker_enqueue_internal", { u: userId, eid: id, p_priority: scheduled ? "preload" : "now", p_remake: remake })
        : await db.rpc("worker_enqueue", { p_episode: id, p_priority: "now", p_remake: remake });
      if (queued.error) throw queued.error;
    }
    return { episodeIds: [id], warnings, day };
  } catch (error) {
    // Do not log or expose upstream private content. A retry recovers saved-but-unqueued scripts.
    console.error("Daily mix preparation failed", { stage, code: errorCode(error) });
    warnings.push("The daily mix could not be prepared. Try building it again.");
    return { episodeIds: [], warnings, day };
  }
}
