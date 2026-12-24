import { z } from "zod";
const text = z.string().max(20000);
const id = z.number().int().min(1).max(99999);
export const chapterWalkRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("books") }).strict(),
  z.object({ kind: z.literal("lineup") }).strict(),
  z.object({ kind: z.literal("book"), slug: z.string().regex(/^[a-z0-9-]{1,40}$/) }).strict(),
  z.object({ kind: z.literal("chapter"), id }).strict(),
  z.object({ kind: z.literal("audio"), id, mode: z.enum(["normal", "deep"]) }).strict(),
]);
export const chapterWalkSave = z.object({ id, mode: z.enum(["normal", "deep"]), duration: z.number().finite().min(1).max(14400) }).strict();
export const chapterWalkBooks = z.object({ books: z.array(z.object({ id, slug: z.string().regex(/^[a-z0-9-]{1,40}$/), name: text, chapter_count: id, palaces: z.object({ name: text, description: text }).nullable() })).max(66) });
export const chapterWalkBook = z.object({ book: z.object({ id, slug: text, name: text, chapter_count: id }), palace: z.object({ name: text, description: text, sensory_signature: text.nullable() }).nullable(), chapters: z.array(z.object({ id, number: id, anchor: text, summary: text })).max(150) });
const book = z.object({ slug: text, name: text });
export const chapterWalkChapter = z.object({ chapter: z.object({ id, number: id, book }), anchor: text, summary: text, quickSummary: text, keyVerse: text, numberPerson: text, locus: z.object({ name: text, description: text }).nullable(), scene: text, numberTie: text });
export function chapterAudioUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || !url.hostname.includes(".") || /^[\d.]+$/.test(url.hostname) || /(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname)) throw new Error("Chapter Walk returned an unsafe recording URL.");
  return url.toString();
}
export const chapterWalkAudio = z.discriminatedUnion("available", [
  z.object({ chapterId: id, mode: z.enum(["normal", "deep"]), available: z.literal(false), url: z.null() }),
  z.object({ chapterId: id, mode: z.enum(["normal", "deep"]), available: z.literal(true), url: z.string().max(4000).transform(chapterAudioUrl), contentType: z.literal("audio/wav"), script: text.nullable() }),
]);
export async function chapterWalkEpisodeId(owner: string, chapter: number, mode: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(["chapter-walk", owner, chapter, mode])));
  const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
/** Metadata only; never plays audio or replaces the root player. Call from a user action. */
export function chapterRecordingDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const finish = (error?: Error) => {
      clearTimeout(timer);
      const duration = audio.duration;
      audio.onloadedmetadata = null; audio.onerror = null;
      audio.removeAttribute("src"); audio.load();
      if (error) reject(error);
      else if (!Number.isFinite(duration) || duration < 1 || duration > 14400) reject(new Error("This recording has no usable duration."));
      else resolve(duration);
    };
    const timer = setTimeout(() => finish(new Error("Recording details could not be loaded. Try again.")), 20000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish();
    audio.onerror = () => finish(new Error("The existing recording could not be loaded."));
    audio.src = chapterAudioUrl(url);
  });
}

const lineupAudio = z.union([
  z.object({ available: z.literal(true), url: z.string().max(4000).transform(chapterAudioUrl), contentType: z.string().max(100) }),
  z.object({ available: z.literal(false), url: z.null() }),
]);
// Today's learning lineup: due reviews first (most overdue), then new chapters. Read-only.
export const chapterWalkLineup = z.object({
  generatedAt: z.string().max(100),
  items: z.array(z.object({
    kind: z.enum(["review", "new"]),
    book: z.object({ slug: z.string().max(40), title: text }),
    chapter: z.object({ id, number: id, title: text }),
    dueAt: z.string().max(100).nullable(),
    audio: z.object({ normal: lineupAudio, deep: lineupAudio }),
  })).max(20),
});
