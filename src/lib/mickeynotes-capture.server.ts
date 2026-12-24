import { z } from "zod";
import { fetchSourceResponse } from "./source-fetch.server";
import { voiceNoteInput } from "./voice-notes";
import { boundedText } from "./content-sources.server";

const receipt = z.object({
  ok: z.literal(true), created: z.boolean(),
  note: z.object({ id: z.string().uuid(), title: z.string().max(120), slug: z.string().max(200), created_at: z.string() }).nullable(),
});

// Create-only API: never use the read-only sharing connection for this request.
export async function deliverVoiceNote(input: z.infer<typeof voiceNoteInput> & { created_at: string; captured_at?: string }) {
  const data = voiceNoteInput.parse(input);
  const key = process.env["MICKEYNOTES_CAPTURE_KEY"] || process.env["MICKEYNOTES_VOICE_NOTE_KEY"];
  if (!key) return { delivered: false as const, delivery: "pending" as const, errorCode: "key_not_set", noteId: null, message: "MickeyNotes key not set. Your text is kept privately in MickeyRadio." };
  try {
    const response = await fetchSourceResponse("https://mickeynotes.com/api/public/radio-capture/v1/voice-notes", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ capture_id: data.id, transcript: data.transcript, captured_at: input.captured_at ?? input.created_at }),
      signal: AbortSignal.timeout(15000),
    });
    if (response.status !== 200 && response.status !== 201) {
      await response.body?.cancel();
      const message = response.status === 401
        ? "MickeyNotes refused the voice-note key. Your text is kept in MickeyRadio; replace the separate voice-note key before retrying."
        : response.status === 409
          ? "This capture was already sent with different text. Start a new note to save the edited text; the original MickeyNotes note is unchanged."
          : response.status >= 500
            ? "MickeyNotes could not confirm delivery. Your text is kept in MickeyRadio; retry the same note safely."
            : "MickeyNotes did not accept this note. Your text is kept in MickeyRadio; check the note before sending again.";
      return { delivered: false as const, delivery: response.status >= 500 ? "pending" as const : "failed" as const, errorCode: `http_${response.status}`, noteId: null, message };
    }
    const text = await boundedText(response, 4096);
    const result = receipt.parse(JSON.parse(text));
    if (!result.created && !result.note) return { delivered: true as const, delivery: "sent" as const, errorCode: null, noteId: null, message: "This note was already saved in MickeyNotes but has since been deleted there. It was not recreated." };
    if (!result.note) throw new Error("Missing receipt");
    return { delivered: true as const, delivery: "sent" as const, errorCode: null, noteId: result.note.id, message: result.created ? "Saved as a private note in MickeyNotes." : "Already saved in MickeyNotes. No duplicate note was created." };
  } catch {
    // Never expose credentials, transcripts, or provider response bodies.
    return { delivered: false as const, delivery: "pending" as const, errorCode: "unconfirmed", noteId: null, message: "Delivery could not be confirmed. Your text is kept in MickeyRadio; retry this same note to avoid duplicates." };
  }
}