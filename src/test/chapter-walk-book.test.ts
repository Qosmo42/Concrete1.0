// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
const mock = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/source-fetch.server", () => ({ fetchSourceResponse: mock.fetch }));
import { startChapterWalkBook } from "@/lib/chapter-walk.server";
import { adjacentBookChapter, bookChapter, chapterWalkBookStart, type ChapterWalkBookSession } from "@/lib/chapter-walk-book";
import { usesPodcastSpeed } from "@/lib/playback-speed";

const chapters = Array.from({ length: 8 }, (_, i) => ({ id: i + 100, number: i + 1, anchor: "", summary: "" }));
function source(missing = false) {
  vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture-only");
  mock.fetch.mockImplementation(async (url: string) => {
    if (url.includes("/storage/")) {
      const bytes = new Uint8Array(44); const view = new DataView(bytes.buffer);
      const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
      tag(0, "RIFF"); tag(8, "WAVE"); tag(12, "fmt "); view.setUint32(16, 16, true);
      view.setUint32(28, 16000, true); tag(36, "data"); view.setUint32(40, 16000 * 90, true);
      return new Response(bytes);
    }
    if (url.includes("/books/")) return new Response(JSON.stringify({ book: { id: 1, slug: "luke", name: "Luke", chapter_count: 8 }, palace: null, chapters }));
    const id = Number(/chapters\/(\d+)/.exec(url)?.[1]); const mode = url.includes("mode=deep") ? "deep" : "normal";
    if (url.includes("/audio?")) return new Response(JSON.stringify(missing ? { chapterId: id, mode, available: false, url: null } : { chapterId: id, mode, available: true, url: "https://fixture.supabase.co/storage/v1/object/public/locus-images/fixture.wav", contentType: "audio/wav", script: "Entire existing chapter recording." }));
    return new Response(JSON.stringify({ chapter: { id, number: id - 99, book: { slug: "luke", name: "Luke" } }, anchor: "", summary: "", quickSummary: "", keyVerse: "", numberPerson: "", locus: null, scene: "", numberTie: "" }));
  });
}
function database(remembered = 6) {
  const writes: { table: string; values: Record<string, unknown> }[] = [];
  const filters: unknown[][] = [];
  const from = vi.fn((table: string) => {
    const query = { select: () => query, eq: (field: string, value: unknown) => { filters.push([table, field, value]); return query; },
      upsert: async (values: Record<string, unknown>) => { writes.push({ table, values }); return { error: null }; },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: remembered ? [{ book_slug: "luke", chapter_number: remembered, mode: "normal" }, { book_slug: "mark", chapter_number: 3, mode: "deep" }] : [], error: null }).then(resolve) };
    return query;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, writes, filters, from };
}
describe("Whole-book Chapter Walk", () => {
  afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });
  it("returns the remembered chapter, not a within-chapter timestamp, using the chosen Deep recording", async () => {
    source(); const fixture = database();
    const result = await startChapterWalkBook(fixture.db, "owner", { slug: "luke", mode: "deep" });
    if (!result.ok) throw new Error(result.message);
    expect(result.session.chapter).toBe(6); expect(result.session.mode).toBe("deep");
    expect(result.episode.title).toBe("Luke 6 · Deep walk"); expect(result.episode.duration).toBe(90);
    expect(result.episode.audio).toContain("fixture.wav"); expect(result.episode.publisher).toBeUndefined();
    expect(result.session).not.toHaveProperty("position_seconds");
    expect(fixture.filters).toContainEqual(["chapter_walk_book_positions", "user_id", "owner"]);
    expect(fixture.writes.map(w => w.table)).toEqual(["episodes"]);
    expect(fixture.writes.every(w => w.table !== "listening_states" && w.table !== "playback_progress")).toBe(true);
  });
  it("starts a new book at chapter one and advances in numeric chapter order", async () => {
    source(); const result = await startChapterWalkBook(database(0).db, "owner", { slug: "luke", mode: "normal" });
    if (!result.ok) throw new Error(result.message);
    expect(result.session.chapter).toBe(1); expect(adjacentBookChapter(result.session, 1)).toBe(2);
    expect(adjacentBookChapter(result.session, -1)).toBeNull();
  });
  it("flags a missing selected recording without falling back to Normal, writes or generation", async () => {
    source(true); const fixture = database();
    expect(await startChapterWalkBook(fixture.db, "owner", { slug: "luke", mode: "deep" })).toMatchObject({ ok: false, message: "Luke 6: the Deep recording is missing. Nothing was skipped or generated." });
    expect(fixture.writes).toEqual([]);
    expect(mock.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  });
  it("does not skip a missing chapter or silently jump to another chapter", () => {
    expect(bookChapter(chapters.filter(c => c.number !== 6), 6)).toBeUndefined();
    expect(bookChapter(chapters.filter(c => c.number !== 1))).toBeUndefined();
    const session: ChapterWalkBookSession = { slug: "luke", name: "Luke", mode: "normal", chapter: 5, chapters: [1, 2, 3, 4, 5, 7, 8], episodeId: "fixture" };
    expect(adjacentBookChapter(session, 1)).toBe(6);
    expect(adjacentBookChapter({ ...session, chapter: 8 }, 1)).toBeNull();
  });
  it("rejects caller-selected owners, unsupported modes and invalid chapters", () => {
    expect(chapterWalkBookStart.safeParse({ slug: "luke", mode: "normal", owner: "other" }).success).toBe(false);
    expect(chapterWalkBookStart.safeParse({ slug: "luke", mode: "generate" }).success).toBe(false);
    expect(chapterWalkBookStart.safeParse({ slug: "luke", mode: "normal", chapter: 0 }).success).toBe(false);
  });
});
describe("Chapter Walk playback speed", () => {
  it("uses the podcast preference for all Chapter Walk modes without reclassifying the publisher", () => {
    expect(usesPodcastSpeed({ stationId: "chapter" })).toBe(true);
    expect(usesPodcastSpeed({ stationId: "curiosity", publisher: "Podcast" })).toBe(true);
    expect(usesPodcastSpeed({ stationId: "spanish" })).toBe(false);
    expect(usesPodcastSpeed(null)).toBe(false);
  });
});