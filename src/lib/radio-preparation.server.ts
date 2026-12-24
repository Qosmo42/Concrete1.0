import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { driveInput } from "./drive";
import { dailyMixDay } from "./daily-mix";
import { buildOwnerDrive } from "./drive.server";
export async function preparePreferredDrives(db: SupabaseClient<Database>, owner: string) {
  const profile = await db.from("profiles").select("worker_paused").eq("id", owner).single();
  if (profile.error) throw new Error("Preparation preferences unavailable");
  if (profile.data.worker_paused) return { prepared: 0, paused: true };
  const prefs = await db
    .from("radio_preparation_preferences")
    .select("minutes")
    .eq("user_id", owner)
    .maybeSingle();
  if (prefs.error) throw new Error("Preparation preferences unavailable");
  let prepared = 0;
  for (const minutes of [...new Set(prefs.data?.minutes ?? [20])].slice(0, 4)) {
    const input = driveInput.parse({ minutes, mode: "Daily Mix" });
    const result = await buildOwnerDrive(db, owner, input, { service: true, background: true });
    if (result.program_episode_id) prepared++;
  }
  return { prepared, paused: false };
}
export async function readPreparation(db: SupabaseClient<Database>, owner: string) {
  const day = dailyMixDay();
  const [prefs, runs, feedback, books, profile, workers] = await Promise.all([
    db.from("radio_preparation_preferences").select("minutes").eq("user_id", owner).maybeSingle(),
    db
      .from("radio_generation_runs")
      .select("id,station_id,state,error_code,updated_at")
      .eq("user_id", owner)
      .eq("day", day)
      .order("updated_at", { ascending: false })
      .limit(40),
    db
      .from("radio_content_feedback")
      .select("episode_id,value")
      .eq("user_id", owner)
      .order("updated_at", { ascending: false })
      .limit(200),
    db
      .from("chapter_walk_book_positions")
      .select("book_slug,chapter_number,mode")
      .eq("user_id", owner)
      .order("updated_at", { ascending: false })
      .limit(3),
    db.from("profiles").select("worker_paused").eq("id", owner).single(),
    db
      .from("worker_tokens")
      .select("last_seen_at")
      .eq("user_id", owner)
      .is("revoked_at", null)
      .order("last_seen_at", { ascending: false, nullsFirst: false })
      .limit(1),
  ]);
  if (prefs.error || runs.error || feedback.error || books.error || profile.error || workers.error)
    throw new Error("Your preparation status could not be loaded.");
  const ids = runs.data.map((r) => r.id);
  const audio = ids.length
    ? await db
        .from("episodes")
        .select("id,audio_status,audio_path,audio_url,duration_seconds")
        .eq("user_id", owner)
        .in("id", ids)
    : { data: [], error: null };
  const jobs = ids.length
    ? await db
        .from("audio_jobs")
        .select("episode_id,state")
        .eq("user_id", owner)
        .in("episode_id", ids)
        .order("created_at", { ascending: false })
        .limit(100)
    : { data: [], error: null };
  if (audio.error || jobs.error) throw new Error("Recording status unavailable");
  return {
    day,
    minutes: prefs.data?.minutes ?? [20],
    paused: profile.data.worker_paused,
    workerLastSeen: workers.data[0]?.last_seen_at ?? null,
    feedback: feedback.data,
    books: books.data,
    runs: runs.data.map((run) => {
      const e = audio.data?.find((e) => e.id === run.id);
      return {
        ...run,
        hasAudio: !!(e?.audio_path || e?.audio_url),
        audioState: e?.audio_status ?? null,
        seconds: e?.duration_seconds ?? 0,
        jobState: jobs.data?.find((j) => j.episode_id === run.id)?.state ?? null,
      };
    }),
  };
}
