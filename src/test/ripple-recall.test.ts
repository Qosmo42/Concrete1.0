import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), header: vi.fn() }));
vi.mock("@/lib/source-fetch.server", () => ({ fetchSourceResponse: mocks.fetch }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: mocks.header }));
import { recallRequest, recallDuePage, recallText } from "@/lib/ripple-recall";
import { readRippleRecall } from "@/lib/ripple-recall.server";

const id = "00000000-0000-4000-8000-000000000001";
describe("Ripple Recall read-only retrieval", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
  it("reads only a bounded GET page through the existing connection", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test"); vi.stubEnv("UDC_RIPPLE_RECALL_API_KEY", "test");
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ as_of: "2026-12-07", items: [], next_cursor: null })));
    await readRippleRecall({ kind: "due", deckId: id, cursor: "opaque/cursor" });
    const [url, options] = mocks.fetch.mock.calls[0] ?? [];
    expect(url.origin).toBe("https://connector-gateway.lovable.dev");
    expect(url.pathname).toBe("/udc_ripple_recall/due");
    expect(url.searchParams.get("limit")).toBe("10");
    expect(url.searchParams.get("deck_id")).toBe(id);
    expect(url.searchParams.get("cursor")).toBe("opaque/cursor");
    expect(options.method).toBe("GET"); expect(options.body).toBeUndefined();
    expect(mocks.header).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  });
  it("rejects mutation operations and arbitrary deck IDs", () => {
    expect(recallRequest.safeParse({ kind: "grade" }).success).toBe(false);
    expect(recallRequest.safeParse({ kind: "due", deckId: "https://example.com" }).success).toBe(false);
    expect(recallRequest.safeParse({ kind: "decks", cursor: "x".repeat(2049) }).success).toBe(false);
  });
  it("rejects oversized due pages", () => {
    const item = { kind: "card", id, cloze_ord: 0, item_type: "basic", deck_id: id, deck_name: "Fixture", due: "2026-12-07", title: null, context: null, position: null, prompt: "Question", answer: "Answer" };
    expect(recallDuePage.safeParse({ as_of: "2026-12-07", items: Array(51).fill(item), next_cursor: null }).success).toBe(false);
    expect(recallDuePage.safeParse({ as_of: "2026-12-07", items: [{ ...item, answer: "x".repeat(4001) }], next_cursor: null }).success).toBe(false);
  });
  it("renders HTML as text without embedded media or invented answers", () => {
    expect(recallText('<b>Existing</b> &amp; answer<img src="https://example.com/private.jpg">')).toBe("Existing & answer");
    expect(recallText(null)).toBe("");
  });
  it("excludes whole image cards on either side while preserving text cards and pagination", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test"); vi.stubEnv("UDC_RIPPLE_RECALL_API_KEY", "test");
    const item = { kind: "card", id, cloze_ord: 0, item_type: "basic", deck_id: id, deck_name: "Fixture", due: "2026-12-07", title: null, context: null, position: null, prompt: "Text question", answer: "Text answer" };
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ as_of: "2026-12-07", items: [
      item,
      { ...item, prompt: 'Identify this <IMG src="https://example.com/photo.jpg">' },
      { ...item, answer: 'Text answer <img src="/photo.jpg">' },
      { ...item, prompt: "![photo](https://example.com/photo.jpg)" },
      { ...item, prompt: "![photo][reference]" },
      { ...item, answer: "x".repeat(4000) },
    ], next_cursor: "next-page" })));
    const result = await readRippleRecall({ kind: "due" });
    expect(result.kind).toBe("due");
    if (result.kind !== "due") throw new Error("Expected due page");
    expect(result.page.items).toEqual([item]);
    expect(result.page.next_cursor).toBe("next-page");
  });
  it("does not expose provider error bodies", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test"); vi.stubEnv("UDC_RIPPLE_RECALL_API_KEY", "test");
    mocks.fetch.mockResolvedValue(new Response("Private provider content", { status: 401 }));
    await expect(readRippleRecall({ kind: "decks" })).rejects.toThrow("Ripple Recall could not complete this read (401).");
  });
});