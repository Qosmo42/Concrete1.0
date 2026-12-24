import { describe, expect, it } from "vitest";
import { mickeyNotesDraft, noteDetail, personDetail, notesRequest } from "@/lib/mickeynotes";
import { buildDrive, type Episode } from "@/lib/radio";
const id = "00000000-0000-4000-8000-000000000001";
const note = { ok: true, note: { id, title: "A saved idea", type: "note", slug: null, summary: null, updated_at: "2026-12-07", created_at: "2026-12-07" }, blocks: [{ id, kind: "paragraph", text: "An existing idea from my notes." }], next_cursor: null };
const person = { ok: true, person: { id, name: "A person", slug: null, updated_at: "2026-12-07", company: null, role: null, summary: null, linkedin_url: null }, recent_meetings: [], recent_mentions: [] };
describe("MickeyNotes rules", () => {
  it("saves notes as personal Curiosity drafts", () => {
    const draft = mickeyNotesDraft(noteDetail.parse(note));
    expect(draft.privacy).toBe("personal"); expect(draft.stationId).toBe("curiosity");
    expect(draft.script).toContain("An existing idea from my notes.");
  });
  it("saves people as personal People Brief drafts without inventing missing context", () => {
    const draft = mickeyNotesDraft(personDetail.parse(person));
    expect(draft.privacy).toBe("personal"); expect(draft.stationId).toBe("people"); expect(draft.script).toBe("A person");
  });
  it("limits drafts and marks shortened and partial content", () => {
    const detail = noteDetail.parse({ ...note, next_cursor: "opaque", blocks: [{ id, kind: "paragraph", text: "x".repeat(5000) }] });
    const draft = mickeyNotesDraft(detail);
    expect(draft.script.length).toBe(1800); expect(draft.truncated).toBe(true); expect(draft.partial).toBe(true);
  });
  it("rejects note pages above the publisher content budget", () => {
    expect(noteDetail.safeParse({ ...note, blocks: [{ id, kind: "paragraph", text: "x".repeat(16001) }] }).success).toBe(false);
    expect(noteDetail.safeParse({ ...note, blocks: Array(81).fill({ id, kind: "paragraph", text: "x" }) }).success).toBe(false);
  });
  it("rejects arbitrary IDs and oversized search inputs", () => {
    expect(notesRequest.safeParse({ kind: "notes", id: "https://example.com" }).success).toBe(false);
    expect(notesRequest.safeParse({ kind: "notes", q: "x".repeat(201) }).success).toBe(false);
  });
  it("excludes notes and people narration from passenger-safe drives", () => {
    const episodes = [noteDetail.parse(note), personDetail.parse(person)].map((detail, i) => ({ id: String(i), title: "Fixture", description: "Fixture", stationId: mickeyNotesDraft(detail).stationId, privacy: mickeyNotesDraft(detail).privacy, duration: 60, audio: "https://example.com/fixture.mp3", sample: false } as Episode));
    expect(buildDrive(episodes, 10, 1, true)).toEqual([]);
    expect(buildDrive(episodes, 10, 1, false).length).toBe(2);
  });
});