import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { validateVoiceRecording, voiceNoteInput } from "./voice-notes";
import { setResponseHeader } from "@tanstack/react-start/server";

export const transcribeVoiceNote = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((value: unknown) => {
    if (!(value instanceof FormData)) throw new Error("Audio upload required.");
    return validateVoiceRecording(value.get("audio"));
  })
  .handler(async ({ data }) => {
    const { transcribeVoiceRecording } = await import("./voice-notes.server");
    return transcribeVoiceRecording(data);
  });

export const keepVoiceNote = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner]).inputValidator(voiceNoteInput)
  .handler(async ({ data, context }) => {
    const { keepVoiceNoteDraft } = await import("./voice-notes.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return keepVoiceNoteDraft(supabaseAdmin, context.userId, data, true);
  });

export const saveVoiceNoteToMickeyNotes = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner]).inputValidator(voiceNoteInput)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { keepVoiceNoteDraft } = await import("./voice-notes.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { deliverStoredVoiceNote } = await import("./mickeynotes-delivery.server");
    const note = await keepVoiceNoteDraft(supabaseAdmin, context.userId, data, true);
    return { ...note, ...await deliverStoredVoiceNote(supabaseAdmin, context.userId, note.id, true) };
  });

export const listVoiceNotes = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner]).handler(async ({ context }) => {
    const { listVoiceNoteDrafts } = await import("./voice-notes.server");
    return listVoiceNoteDrafts(context.supabase, context.userId);
  });