import { beforeEach, describe, expect, it, vi } from "vitest";
import { exactMeetingPerson, meetingPersonScript } from "@/lib/meeting-context";
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/mickeynotes.server", () => ({ readMickeyNotes: mocks.read }));
import { prepareMeetingContext } from "@/lib/meeting-context.server";
import { fetchSource } from "@/lib/content-sources.server";
const person = { id: "person", name: "Jane Smith" };
const detail = { ok: true as const, person: { ...person, company: "Example &amp; Co", role: "Advisor", summary: "Works on community projects.", slug: null, updated_at: "2026-12-06T18:00:00Z", linkedin_url: null }, recent_meetings: [{ id: "meeting", title: "Planning", date: "2026-12-01", summary: "Discussed the upcoming project." }], recent_mentions: [] };
beforeEach(() => { mocks.read.mockReset(); });
describe("Automatic Calendar meeting context", () => {
  it.each(["Brooke Desmond", "Ali Green", "Ashlea Lanier"])("omits background for familiar coworker %s without looking them up", async (name) => {
    expect(await prepareMeetingContext([`  ${name.toUpperCase().replace(" ", "   ")}  `])).toBe("");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("keeps other guest context and does not let excluded coworkers consume the read budget", async () => {
    mocks.read.mockResolvedValueOnce({ kind: "people", page: { items: [person], next_cursor: null } }).mockResolvedValueOnce({ kind: "person", detail });
    const script = await prepareMeetingContext(["Brooke Desmond", "Ali Green", "Ashlea Lanier", "brooke desmond", "Jane Smith"]);
    expect(script).toContain("Works on community projects.");
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.read).toHaveBeenNthCalledWith(1, { kind: "people", q: "Jane Smith" });
  });
  it("requires a unique full-name match, rejecting namesakes, partial names and incomplete search pages", () => {
    expect(exactMeetingPerson(" Jane  SMITH ", [person], null)).toEqual(person);
    expect(exactMeetingPerson("Jane Smith", [person, { ...person, id: "other" }], null)).toBeNull();
    expect(exactMeetingPerson("Jane", [person], null)).toBeNull();
    expect(exactMeetingPerson("Jane Smith", [person], "next")).toBeNull();
    expect(exactMeetingPerson("Janet Smith", [person], null)).toBeNull();
  });
  it("reads existing background and recent meeting summaries without speaking retrieval dates", () => {
    const script = meetingPersonScript(detail);
    expect(script).toContain("Example & Co");
    expect(script).toContain("Discussed the upcoming project.");
    expect(script).not.toContain("2026-");
  });
  it("automatically reads matched guests once and narrates saved context", async () => {
    mocks.read.mockResolvedValueOnce({ kind: "people", page: { items: [person], next_cursor: null } }).mockResolvedValueOnce({ kind: "person", detail });
    const script = await prepareMeetingContext(["Jane Smith", " jane smith "]);
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.read).toHaveBeenLastCalledWith({ kind: "people", q: "", id: "person" });
    expect(script).toContain("Works on community projects.");
  });
  it("never reads a guessed person and preserves missing outcomes", async () => {
    mocks.read.mockResolvedValue({ kind: "people", page: { items: [person, { ...person, id: "other" }], next_cursor: null } });
    const script = await prepareMeetingContext(["Jane Smith"]);
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(script).toContain("Uncertain matches were left out");
    expect(script).not.toContain("Works on");
  });
  it("bounds source reads and does not fail the agenda if MickeyNotes is unavailable", async () => {
    mocks.read.mockRejectedValue(new Error("unavailable"));
    expect(await prepareMeetingContext(Array.from({ length: 12 }, (_, i) => `Guest ${i}`))).toContain("wasn’t available");
    expect(mocks.read).toHaveBeenCalledTimes(4);
  });
  it("performs no reads when there are no named guests", async () => {
    expect(await prepareMeetingContext([])).toBe("");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("adds automatic context only when requested and excludes self, resources and declined guests", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-only");
    vi.stubEnv("GOOGLE_CALENDAR_API_KEY", "test-only");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ items: [{ summary: "Planning", start: { dateTime: "2026-12-07T14:00:00Z" }, attendees: [
      { displayName: "Jane Smith" }, { displayName: "Owner Name", self: true },
      { displayName: "Room Name", resource: true }, { displayName: "Absent Guest", responseStatus: "declined" },
    ] }] }), { status: 200 })));
    try {
      await fetchSource("calendar");
      expect(mocks.read).not.toHaveBeenCalled();
      mocks.read.mockResolvedValueOnce({ kind: "people", page: { items: [person], next_cursor: null } }).mockResolvedValueOnce({ kind: "person", detail });
      const draft = await fetchSource("calendar", { meetingContext: true });
      expect(draft.privacy).toBe("personal");
      expect(draft.script).toContain("Works on community projects.");
      expect(mocks.read).toHaveBeenCalledTimes(2);
      expect(mocks.read).toHaveBeenNthCalledWith(1, { kind: "people", q: "Jane Smith" });
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
});