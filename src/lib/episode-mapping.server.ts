import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Episode } from "./radio";
type Row = Database["public"]["Tables"]["episodes"]["Row"];
export async function episodeForPlayback(db: SupabaseClient<Database>, e: Row): Promise<Episode> {
  let audio = e.audio_url;
  if (e.audio_path) {
    const result = await db.storage.from("radio-audio").createSignedUrl(e.audio_path, 3600);
    if (result.error) throw new Error("This episode's audio could not be opened.");
    audio = result.data.signedUrl;
  }
  return { id: e.id, stationId: e.station_id, title: e.title, description: e.description, duration: e.duration_seconds, audio, audioVersion: e.audio_path ?? e.audio_url ?? "", transcript: e.transcript,
    sample: e.is_sample, privacy: e.privacy === "general" ? "general" : e.privacy === "confidential" ? "confidential" : "personal",
    audioStatus: e.audio_status === "waiting" || e.audio_status === "making" || e.audio_status === "failed" ? e.audio_status : "ready", scriptFinal: e.script_final,
    ...(e.publisher ? { publisher: e.publisher } : {}), ...(e.artwork_url ? { artwork: e.artwork_url } : {}), ...(e.source_url ? { sourceUrl: e.source_url } : {}),
    inboxState: e.inbox_state, createdAt: e.created_at, ...(e.published_at ? { publishedAt: e.published_at } : {}) };
}