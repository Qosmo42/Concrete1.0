import { z } from "zod";
const text = z.string().nullable();
const id = z.string().uuid();
export const notesRequest = z.object({
  kind: z.enum(["notes", "people"]), q: z.string().trim().max(200).default(""),
  cursor: z.string().max(512).optional(), id: id.optional(),
});
const note = z.object({ id, title: z.string(), type: z.string(), slug: text, updated_at: z.string(), summary: text });
const person = z.object({ id, name: z.string(), slug: text, updated_at: z.string(), company: text, role: text, summary: text });
export const notesPage = z.object({ ok: z.literal(true), items: z.array(note.extend({ snippet: text })).max(25), next_cursor: text });
export const peoplePage = z.object({ ok: z.literal(true), items: z.array(person).max(25), next_cursor: text });
export const noteDetail = z.object({ ok: z.literal(true), note: note.extend({ created_at: z.string() }), blocks: z.array(z.object({ id, kind: z.string(), text: z.string() })).max(80), next_cursor: text }).refine(d => d.blocks.reduce((n, b) => n + b.text.length, 0) <= 16000, "Note page exceeds content limit");
export const personDetail = z.object({ ok: z.literal(true), person: person.extend({ linkedin_url: text }), recent_meetings: z.array(z.object({ id, title: z.string(), date: text, summary: text })).max(5), recent_mentions: z.array(z.object({ id, title: z.string(), type: z.string(), updated_at: z.string() })).max(8) });
export type NotesPage = z.infer<typeof notesPage>;
export type PeoplePage = z.infer<typeof peoplePage>;
export type NoteDetail = z.infer<typeof noteDetail>;
export type PersonDetail = z.infer<typeof personDetail>;
export function mickeyNotesDraft(detail: NoteDetail | PersonDetail) {
  const isNote = "note" in detail;
  const title = isNote ? detail.note.title : detail.person.name;
  const lines = isNote
    ? [detail.note.title, detail.note.summary, ...detail.blocks.map(b => b.text)]
    : [detail.person.name, detail.person.company, detail.person.role, detail.person.summary,
      ...detail.recent_meetings.map(m => [m.title, m.date, m.summary].filter(Boolean).join(". ")),
      ...detail.recent_mentions.map(m => m.title)];
  const full = lines.filter(Boolean).join("\n\n");
  return { title: title.slice(0, 120), script: full.slice(0, 1800),
    source: isNote ? "mickeynotes_note" : "mickeynotes_person",
    stationId: isNote ? "curiosity" : "people", privacy: "personal" as const,
    truncated: full.length > 1800, partial: isNote && !!detail.next_cursor };
}