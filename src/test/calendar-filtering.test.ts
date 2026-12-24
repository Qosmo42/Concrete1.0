import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), context: vi.fn() }));
vi.mock("@/lib/source-fetch.server", () => ({ fetchSourceResponse: mocks.fetch }));
vi.mock("@/lib/meeting-context.server", () => ({ prepareMeetingContext: mocks.context }));
import { fetchSource } from "@/lib/content-sources.server";

describe("Calendar retrieval exclusions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("LOVABLE_API_KEY", "test");
    vi.stubEnv("GOOGLE_CALENDAR_API_KEY", "test");
    mocks.context.mockResolvedValue("");
  });
  it("excludes ignored appointments from narration, links and people lookup", async () => {
    const ignored = ["FitXR", "Travel", "Block"].map(summary => ({ summary, start: { dateTime: "2026-12-07T14:00:00Z" }, htmlLink: "https://example.com/excluded", attendees: [{ displayName: "Excluded Guest" }] }));
    mocks.fetch.mockImplementation(async () => new Response(JSON.stringify({ items: [
      ...ignored,
      { summary: "Holiday", start: { date: "2026-12-07" }, attendees: [{ displayName: "All Day Guest" }] },
      { summary: "Client planning", start: { dateTime: "2026-12-07T15:00:00Z" }, htmlLink: "https://example.com/included", attendees: [{ displayName: "Included Guest" }] },
    ] })));
    const draft = await fetchSource("calendar", { meetingContext: true });
    expect(draft.script).toContain("Client planning");
    expect(draft.script).not.toMatch(/FitXR|Travel|Block|Holiday|Excluded Guest|All Day Guest/);
    expect(draft.links).toEqual(["https://example.com/included"]);
    expect(mocks.context).toHaveBeenCalledWith(["Included Guest"]);
  });
  it("reports no included appointments without fetching excluded people", async () => {
    mocks.fetch.mockImplementation(async () => new Response(JSON.stringify({ items: [{ summary: "FitXR", attendees: [{ displayName: "Excluded Guest" }] }] })));
    const draft = await fetchSource("calendar", { meetingContext: true });
    expect(draft.script).toContain("No included appointments");
    expect(mocks.context).toHaveBeenCalledWith([]);
  });
  it("reads the work calendar alongside the personal one", async () => {
    mocks.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify({ items: String(url).includes("greenmellenmedia") ? [{ summary: "Work meeting", start: { dateTime: "2026-12-07T15:30:00Z" } }] : [] })));
    const draft = await fetchSource("calendar", {});
    expect(draft.script).toContain("Work meeting");
  });
});