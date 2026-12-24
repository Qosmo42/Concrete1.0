import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { notesRequest, mickeyNotesDraft } from "./mickeynotes";

export const retrieveMickeyNotes = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner]).inputValidator(notesRequest)
  .handler(async ({ data }) => {
    const { readMickeyNotes } = await import("./mickeynotes.server");
    return readMickeyNotes(data);
  });

export const saveMickeyNotesDraft = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner]).inputValidator(notesRequest.required({ id: true }))
  .handler(async ({ data, context }) => {
    const { readMickeyNotes } = await import("./mickeynotes.server");
    const result = await readMickeyNotes(data);
    if (result.kind !== "note" && result.kind !== "person") throw new Error("Open a note or person first.");
    const draft = mickeyNotesDraft(result.detail);
    const saved = await context.supabase.from("source_drafts").insert({
      user_id: context.userId, source: draft.source, title: draft.title,
      script: draft.script, station_id: draft.stationId, privacy: "personal",
      source_links: ["https://mickeynotes.com"],
    }).select("*").single();
    if (saved.error) throw new Error("Your private draft could not be saved.");
    return { draft: saved.data, truncated: draft.truncated, partial: draft.partial };
  });