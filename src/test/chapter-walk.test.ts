// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
const mock = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/source-fetch.server", () => ({ fetchSourceResponse: mock.fetch }));
import { readChapterWalk, saveChapterWalkRecording } from "@/lib/chapter-walk.server";
import { chapterWalkRequest, chapterWalkBooks, chapterWalkEpisodeId, chapterWalkSave } from "@/lib/chapter-walk";
import { buildDrive } from "@/lib/radio";
const chapter = { chapter: { id: 958, number: 1, book: { slug: "mark", name: "Mark" } }, anchor: "Existing anchor", summary: "Existing summary", quickSummary: "", keyVerse: "", numberPerson: "", locus: null, scene: "Existing scene", numberTie: "" };
const audio = { chapterId: 958, mode: "deep", available: true, url: "https://media.example.com/existing.wav", contentType: "audio/wav", script: null };
function dbFixture() {
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn().mockReturnValue({ upsert });
  return { db: { from } as unknown as SupabaseClient<Database>, upsert, from };
}
function sources(recording: unknown = audio) {
  mock.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify(url.includes("/audio?") ? recording : chapter)));
}
describe("Chapter Walk existing-content retrieval", () => {
  afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });
  it("reads bounded GETs only from the fixed sharing API with its saved separate key", async () => {
    vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture-key");
    mock.fetch.mockResolvedValue(new Response(JSON.stringify({ books: [] })));
    expect(await readChapterWalk({ kind: "books" })).toEqual({ kind: "books", page: { books: [] } });
    const [url, options] = mock.fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://chapterwalk.com/api/public/mickeyradio/books");
    expect(options.method).toBe("GET"); expect(options.body).toBeUndefined();
    expect(options.headers.Authorization).toBe("Bearer fixture-key");
  });
  it("rejects arbitrary hosts, caller-selected owners, unsupported modes, and oversized pages", () => {
    expect(chapterWalkRequest.safeParse({ kind: "book", slug: "https://example.com" }).success).toBe(false);
    expect(chapterWalkRequest.safeParse({ kind: "books", owner: "someone" }).success).toBe(false);
    expect(chapterWalkRequest.safeParse({ kind: "audio", id: 958, mode: "generate" }).success).toBe(false);
    expect(chapterWalkBooks.safeParse({ books: Array(67).fill({ id: 1, slug: "mark", name: "Mark", chapter_count: 16, palaces: null }) }).success).toBe(false);
    expect(chapterWalkSave.safeParse({ id: 958, mode: "normal", duration: 0 }).success).toBe(false);
  });
  it("preserves missing audio without generation or storage writes", async () => {
    vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture");
    sources({ chapterId: 958, mode: "deep", available: false, url: null });
    const { db, from } = dbFixture();
    await expect(saveChapterWalkRecording(db, "owner", { id: 958, mode: "deep", duration: 120 })).rejects.toThrow("Nothing was generated");
    expect(from).not.toHaveBeenCalled();
    expect(mock.fetch.mock.calls.every(([url, init]) => String(url).includes("/mickeyradio/chapters/958") && init.method === "GET")).toBe(true);
  });
  it("re-reads the selected content, saves measured duration privately, and never remakes source audio", async () => {
    vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture"); sources();
    const { db, upsert, from } = dbFixture();
    const episode = await saveChapterWalkRecording(db, "owner", { id: 958, mode: "deep", duration: 123.4 });
    expect(mock.fetch).toHaveBeenCalledTimes(2);
    expect(from).toHaveBeenCalledWith("episodes");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "owner", station_id: "chapter", privacy: "personal", duration_seconds: 124, script_final: false, audio_status: "ready", audio_url: audio.url, transcript: "", is_sample: false }), { onConflict: "id" });
    expect(episode.transcript).toBe("");
    expect(buildDrive([episode], 10, 1, true, "Learning Drive")).toEqual([]);
    expect(buildDrive([episode], 10, 1, false, "Learning Drive")).toEqual([episode]);
  });
  it("makes retries duplicate-safe and isolates each owner's recordings and audio modes", async () => {
    const a = await chapterWalkEpisodeId("owner-a", 958, "deep");
    expect(await chapterWalkEpisodeId("owner-a", 958, "deep")).toBe(a);
    expect(await chapterWalkEpisodeId("owner-b", 958, "deep")).not.toBe(a);
    expect(await chapterWalkEpisodeId("owner-a", 958, "normal")).not.toBe(a);
  });
  it("rejects a different chapter or mode and unsafe audio URLs before saving", async () => {
    vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture");
    const { db, from } = dbFixture();
    for (const changed of [{ ...audio, chapterId: 959 }, { ...audio, mode: "normal" }, { ...audio, url: "http://localhost/audio.wav" }]) {
      sources(changed);
      await expect(saveChapterWalkRecording(db, "owner", { id: 958, mode: "deep", duration: 120 })).rejects.toThrow();
    }
    expect(from).not.toHaveBeenCalled();
  });
  it("rejects oversized responses and never exposes private provider error content", async () => {
    vi.stubEnv("CHAPTER_WALK_SHARE_KEY", "fixture");
    mock.fetch.mockResolvedValue(new Response("private source response", { status: 401 }));
    await expect(readChapterWalk({ kind: "books" })).rejects.toThrow("did not accept the saved sharing key");
    mock.fetch.mockImplementation(async () => new Response("x".repeat(750001)));
    await expect(readChapterWalk({ kind: "books" })).rejects.toThrow("safe limit");
  });
});
