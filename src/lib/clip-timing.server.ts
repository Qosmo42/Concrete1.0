import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { transcribeAudio, GatewayError } from "@lovable.dev/ai-gateway";
import { clipAudioVersion, clipPhraseWindow, validPhraseWav } from "./clip-timing";

export async function timingEpisode(db: SupabaseClient<Database>, owner: string, id: string) {
  const clip = await db.from("listening_clips").select("episode_id,position_seconds").eq("id", id).eq("user_id", owner).single();
  if (clip.error) throw new Error("This clip could not be found.");
  const episode = await db.from("episodes").select("*").eq("id", clip.data.episode_id).eq("user_id", owner).eq("is_sample", false).single();
  if (episode.error) throw new Error("This recording could not be found.");
  const version = await clipAudioVersion(episode.data.audio_path ?? episode.data.audio_url ?? "");
  return { episode: episode.data, marker: Number(clip.data.position_seconds), version };
}

export async function prepareClipPhrase(db: SupabaseClient<Database>, owner: string, input: { id: string; index: number; version: string; audio: File }) {
  const { episode, marker, version } = await timingEpisode(db, owner, input.id);
  if (input.version !== version) throw new Error("The recording changed. Prepare timing again for the current audio.");
  const window = clipPhraseWindow(marker, episode.duration_seconds, input.index);
  if (!window || !validPhraseWav(await input.audio.arrayBuffer(), window.end - window.start)) throw new Error("Use the measured audio for this phrase.");
  const claim = crypto.randomUUID();
  const inserted = await db.from("listening_clip_segments").upsert({ clip_id: input.id, user_id: owner, audio_version: version, segment_index: input.index, start_seconds: window.start, end_seconds: window.end, claim }, { onConflict: "clip_id,audio_version,segment_index", ignoreDuplicates: true });
  if (inserted.error) throw new Error("Text timing could not be started.");
  const row = await db.from("listening_clip_segments").select("*").eq("clip_id", input.id).eq("user_id", owner).eq("audio_version", version).eq("segment_index", input.index).single();
  if (row.error) throw new Error("Text timing could not be read.");
  if (row.data.state === "ready") return { status: "ready" as const, phrase: { text: row.data.text, start: row.data.start_seconds, end: row.data.end_seconds } };
  if (row.data.claim !== claim || row.data.state !== "generating") return { status: "pending" as const, phrase: null };
  try {
    const result = await transcribeAudio({ model: "openai/gpt-transcribe", file: input.audio, prompt: "Transcribe only the audible speech. The excerpt may begin or end mid-sentence. Do not add missing words. Return an empty transcript for silence or music." });
    const text = (typeof result === "string" ? result : result.text).trim().slice(0, 2000);
    const saved = await db.from("listening_clip_segments").update({ text, state: "ready" }).eq("clip_id", input.id).eq("user_id", owner).eq("audio_version", version).eq("segment_index", input.index).eq("claim", claim);
    if (saved.error) throw new Error("Text timing could not be kept.");
    return { status: "ready" as const, phrase: { text, ...window } };
  } catch (error) {
    const blocked = error instanceof GatewayError && ["payment_required", "permission_denied", "authentication_error", "configuration_error", "request_rejected", "rate_limited"].includes(error.code);
    await db.from("listening_clip_segments").update({ state: blocked ? "blocked" : "uncertain" }).eq("clip_id", input.id).eq("user_id", owner).eq("audio_version", version).eq("segment_index", input.index).eq("claim", claim);
    console.error("Clip timing stopped", { code: error instanceof GatewayError ? error.code : "application" });
    return { status: "stopped" as const, phrase: null };
  }
}