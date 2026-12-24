import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
import { readRippleRecall } from "@/lib/ripple-recall.server";
describe("Live Ripple Recall reads (no private content printed)", () => {
  it.skipIf(!process.env["UDC_RIPPLE_RECALL_API_KEY"] || !process.env["LOVABLE_API_KEY"])("reads subscribed decks and due content", async () => {
    const decks = await readRippleRecall({ kind: "decks" });
    expect(decks.kind).toBe("decks");
    if (decks.kind !== "decks") throw new Error("Unexpected response");
    expect(decks.page.decks.length <= 10).toBe(true);
    const due = await readRippleRecall({ kind: "due", ...(decks.page.decks[0] ? { deckId: decks.page.decks[0].id } : {}) });
    expect(due.kind).toBe("due");
    if (due.kind !== "due") throw new Error("Unexpected response");
    expect(due.page.items.length <= 10).toBe(true);
  }, 45000);
});