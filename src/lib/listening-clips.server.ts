import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { clipAudioVersion } from "./clip-timing";

type Db = SupabaseClient<Database>;
// Shared by the web clip list and the Android listener API, so both read the same page.
export async function readClipPage(db: Db, userId: string, input: { page: number; archived: boolean }) {
  const result = await db.from("listening_clips").select("id,episode_id,position_seconds,note,context_text,created_at,archived_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).filter("archived_at", input.archived ? "not.is" : "is", null).range(input.page * 30, input.page * 30 + 29);
  if (result.error) throw new Error("Your clips could not be loaded.");
  const ids = [...new Set(result.data.map(e => e.episode_id))];
  const episodes = ids.length ? await db.from("episodes").select("*").eq("user_id", userId).in("id", ids) : { data: [], error: null };
  if (episodes.error) throw new Error("Clipped episodes could not be loaded.");
  const rows = episodes.data ?? [];
  const versions = new Map(await Promise.all(rows.map(async e => [e.id, await clipAudioVersion(e.audio_path ?? e.audio_url ?? "")] as const)));
  const timings = result.data.length && versions.size ? await db.from("listening_clip_segments").select("clip_id,audio_version,segment_index,text,start_seconds,end_seconds,state").eq("user_id", userId).in("clip_id", result.data.map(c => c.id)).in("audio_version", [...new Set(versions.values())]).order("segment_index").limit(360) : { data: [], error: null };
  if (timings.error) throw new Error("Your clip timing could not be loaded.");
  const clips = result.data.map(c => {
    const version = versions.get(c.episode_id);
    return { ...c, position_seconds: Number(c.position_seconds), phrases: (timings.data ?? []).filter(t => t.clip_id === c.id && t.audio_version === version && t.state === "ready").map(t => ({ text: t.text, start: t.start_seconds, end: t.end_seconds })) };
  });
  return { clips, episodes: rows, count: result.count ?? 0 };
}
/** Returns the updated clip, or null when this owner has no such clip. */
export async function editClip(db: Db, userId: string, id: string, change: { note?: string; archived?: boolean }) {
  const result = await db.from("listening_clips").update({ ...(change.note !== undefined && { note: change.note }), ...(change.archived !== undefined && { archived_at: change.archived ? new Date().toISOString() : null }) }).eq("id", id).eq("user_id", userId).select("id,note,archived_at").maybeSingle();
  if (result.error) throw new Error("The clip could not be updated.");
  return result.data;
}
export async function deleteClip(db: Db, userId: string, id: string) {
  const result = await db.from("listening_clips").delete().eq("id", id).eq("user_id", userId);
  if (result.error) throw new Error("The clip could not be removed.");
}
