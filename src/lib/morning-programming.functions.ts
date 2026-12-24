import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireRadioOwner } from "./radio-access-middleware";
import { dailyMixDay } from "./daily-mix";
export const getMorningPrograms = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner]).handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const day = dailyMixDay();
    const program = await context.supabase.from("morning_programs").select("day,daily_ids,drive_ids,drive_seconds,playback_speed").eq("user_id", context.userId).eq("day", day).maybeSingle();
    const jobs = await context.supabase.from("morning_source_jobs").select("source,state").eq("user_id", context.userId).eq("day", day);
    if (program.error || jobs.error) throw new Error("Your morning preparation could not be loaded.");
    const ids = program.data?.daily_ids ?? [];
    const audio = ids.length ? await context.supabase.from("episodes").select("id,audio_status,audio_path,audio_url").eq("user_id", context.userId).in("id", ids) : { data: [], error: null };
    if (audio.error) throw new Error("Your morning audio status could not be loaded.");
    return { program: program.data, sources: jobs.data ?? [], audio: (audio.data ?? []).map(e => ({ id: e.id, ready: !!(e.audio_path || e.audio_url), failed: e.audio_status === "failed" })) };
  });
