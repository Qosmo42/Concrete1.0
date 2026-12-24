// Read-only checks: never print or snapshot private Calendar content.
import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
import { fetchSource } from "@/lib/content-sources.server";
describe("Live source reads", () => {
  it.skipIf(!process.env["GOOGLE_CALENDAR_API_KEY"] || !process.env["LOVABLE_API_KEY"])("reads Calendar with the corrected request mode", async () => {
    const draft = await fetchSource("calendar");
    expect(draft.privacy).toBe("personal");
    expect(draft.script.length > 0).toBe(true);
  }, 30000);
  it("reads the actual Marietta forecast", async () => {
    const draft = await fetchSource("weather");
    expect(draft.privacy).toBe("general");
    expect(draft.script).toContain("degrees");
  }, 45000);
  it("reads the actual capped news briefing", async () => {
    const draft = await fetchSource("technology", { headlineLimit: 1 });
    expect(draft.privacy).toBe("general");
    expect(draft.links).toHaveLength(1);
  }, 30000);
});