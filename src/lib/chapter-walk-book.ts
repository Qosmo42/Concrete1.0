import { z } from "zod";

export const chapterWalkBookStart = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  mode: z.enum(["normal", "deep"]),
  chapter: z.number().int().min(1).max(150).optional(),
}).strict();
export const chapterWalkBookPosition = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,40}$/),
  mode: z.enum(["normal", "deep"]),
  chapter: z.number().int().min(1).max(150),
}).strict();
export type ChapterWalkBookInput = z.infer<typeof chapterWalkBookStart>;
export type ChapterWalkBookSession = {
  slug: string; name: string; mode: "normal" | "deep";
  chapter: number; chapters: number[]; episodeId: string;
};
export function bookChapter(chapters: { id: number; number: number }[], requested?: number) {
  return chapters.find(c => c.number === (requested ?? 1));
}
export function adjacentBookChapter(session: ChapterWalkBookSession, direction: 1 | -1) {
  // Never silently jump across a chapter missing from the source library.
  const target = session.chapter + direction;
  return target >= 1 && target <= Math.max(...session.chapters) ? target : null;
}