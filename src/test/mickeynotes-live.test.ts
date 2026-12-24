// Live read-only integration checks; never print or snapshot private responses.
import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
import { readMickeyNotes } from "@/lib/mickeynotes.server";
import { prepareMeetingContext } from "@/lib/meeting-context.server";
describe.skipIf(!process.env["UDC_MICKEYNOTES_API_KEY"] || !process.env["LOVABLE_API_KEY"])("MickeyNotes live reads", () => {
  it("reads real note search and note text within limits", async () => {
    const result = await readMickeyNotes({ kind: "notes", q: "the" });
    expect(result.kind === "notes" && result.page.items.length > 0).toBe(true);
    if (result.kind !== "notes" || !result.page.items[0]) throw new Error("No note available for read check");
    const detail = await readMickeyNotes({ kind: "notes", q: "", id: result.page.items[0].id });
    expect(detail.kind === "note").toBe(true);
  }, 30000);
  it("reads real people search and existing context", async () => {
    const result = await readMickeyNotes({ kind: "people", q: "" });
    expect(result.kind === "people" && result.page.items.length > 0).toBe(true);
    if (result.kind !== "people" || !result.page.items[0]) throw new Error("No person available for context check");
    const detail = await readMickeyNotes({ kind: "people", q: "", id: result.page.items[0].id });
    expect(detail.kind === "person").toBe(true);
    const script = await prepareMeetingContext([result.page.items[0].name]);
    expect(script.length > 0).toBe(true);
  }, 30000);
});