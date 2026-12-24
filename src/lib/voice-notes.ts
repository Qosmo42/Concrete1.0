import { z } from "zod";
export const VOICE_NOTE_MAX_BYTES = 4 * 1024 * 1024;
export const VOICE_NOTE_MAX_SECONDS = 120;
export const voiceNoteInput = z.object({ id: z.string().uuid(), transcript: z.string().trim().min(1).max(8000) });
export function validateVoiceRecording(value: unknown): File {
  if (!(value instanceof File) || !value.size || value.size > VOICE_NOTE_MAX_BYTES || !["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/mpeg"].includes(value.type.split(";")[0] ?? "")) {
    throw new Error("Use a non-empty audio recording smaller than 4 MB.");
  }
  return value;
}
export type VoiceDelivery = "sent" | "pending" | "failed";
/** The delivery wording shown after a send or retry, from the stored status-only code. */
export function voiceDeliveryMessage(delivery: VoiceDelivery, code: string | null) {
  return delivery === "sent" ? "Saved as a private note in MickeyNotes." : code === "key_not_set" ? "MickeyNotes key not set. Your note is kept privately." : code === "http_401" ? "MickeyNotes refused the key. Replace the separate voice-note key, then retry." : code === "http_409" ? "This capture has different text in MickeyNotes. The original note is unchanged." : delivery === "failed" ? "Delivery failed. Your note is kept privately; review and retry it." : "Your note is kept privately. Delivery is pending and will retry automatically.";
}
