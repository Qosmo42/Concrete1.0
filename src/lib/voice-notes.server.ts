import { transcribeAudio, GatewayError } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { validateVoiceRecording, voiceNoteInput } from "./voice-notes";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
export async function keepVoiceNoteDraft(db: SupabaseClient<Database>, userId: string, input: z.infer<typeof voiceNoteInput>, preserveCapture = false, metadata?: { captured_at: string; capture_source: string }) {
  const data = voiceNoteInput.parse(input);
  if (preserveCapture) {
    // A prior send may have succeeded even if its response never arrived.
    const inserted = await db.from("voice_note_drafts").upsert({ id: data.id, user_id: userId, transcript: data.transcript, ...metadata }, { onConflict: "id", ignoreDuplicates: true });
    if (inserted.error) throw new Error("Your note could not be kept. Its text is still here; try saving again.");
    const existing = await db.from("voice_note_drafts").select("id,transcript,created_at").eq("id", data.id).eq("user_id", userId).single();
    if (existing.error || !existing.data) throw new Error("Your kept note could not be loaded. Try the same note again.");
    if (existing.data.transcript !== data.transcript) throw new Error("This capture already has different text. Use New note for changes; the original capture is unchanged.");
    return existing.data;
  }
  // Kept captures are immutable. Never let a caller overwrite a different owner's UUID.
  return keepVoiceNoteDraft(db, userId, data, true, metadata);
}
export async function transcribeVoiceRecording(file: File) {
  validateVoiceRecording(file);
  try {
    const result = await transcribeAudio({ model: "openai/gpt-transcribe", file, language: "en" });
    const transcript = z.string().trim().min(1).max(8000).safeParse(typeof result === "string" ? result : result.text);
    if (!transcript.success) return { ok: false as const, message: "No usable speech was returned. Keep the recording or type your note below." };
    return { ok: true as const, transcript: transcript.data };
  } catch (error) {
    // No audio, transcript, credentials or upstream bodies in logs.
    console.error("Voice transcription failed", { code: error instanceof GatewayError ? error.code : "application", outcome: error instanceof GatewayError ? error.outcome : "unknown" });
    return { ok: false as const, message: error instanceof GatewayError && error.outcome === "unknown"
      ? "Transcription may have started, but the result is unknown. Your recording remains here; retrying may incur another charge."
      : "Transcription could not finish. Your recording remains here; you can retry or type your note." };
  }
}
/** The owner's most recently kept notes, newest first, as the web's capture panel lists them. */
export async function listVoiceNoteDrafts(db: SupabaseClient<Database>, userId: string, limit = 20) {
  const result = await db.from("voice_note_drafts").select("id,transcript,created_at,delivery_status,last_delivery_error,delivery_attempts,delivered_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
  if (result.error) throw new Error("Your kept notes could not be loaded.");
  return result.data;
}
