// @vitest-environment node
import { it, expect } from "vitest";
import { readChapterWalk, wavDuration } from "@/lib/chapter-walk.server";
it.skipIf(!process.env["CHAPTER_WALK_SHARE_KEY"])("reads the published Chapter Walk library and existing recordings without mutations", async () => {
  const books = await readChapterWalk({ kind: "books" });
  expect(books.kind).toBe("books");
  if (books.kind !== "books") throw new Error("Unexpected response");
  expect(books.page.books.length).toBeGreaterThan(0);
  const selected = books.page.books.find(b => b.slug === "mark") ?? books.page.books[0];
  if (!selected) throw new Error("No shared book");
  const book = await readChapterWalk({ kind: "book", slug: selected.slug });
  if (book.kind !== "book") throw new Error("Unexpected response");
  expect(book.page.book.slug).toBe(selected.slug);
  const first = book.page.chapters[0];
  if (!first) throw new Error("No shared chapter");
  const chapter = await readChapterWalk({ kind: "chapter", id: first.id });
  expect(chapter.kind).toBe("chapter");
  for (const mode of ["normal", "deep"] as const) {
    const recording = await readChapterWalk({ kind: "audio", id: first.id, mode });
    expect(recording.kind).toBe("audio");
    if (recording.kind === "audio") {
      expect(recording.audio.chapterId).toBe(first.id);
      expect(recording.audio.mode).toBe(mode);
      if (recording.audio.available) {
        expect(recording.audio.url.startsWith("https://")).toBe(true);
        expect(await wavDuration(recording.audio.url)).toBeGreaterThan(0);
      }
      else expect(recording.audio.url).toBeNull();
    }
  }
}, 30000);
