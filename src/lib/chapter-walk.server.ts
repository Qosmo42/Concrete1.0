import type { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Episode } from "./radio";
import { chapterWalkRequest, chapterWalkBooks, chapterWalkBook, chapterWalkChapter, chapterWalkAudio, chapterWalkSave, chapterWalkEpisodeId, chapterWalkLineup } from "./chapter-walk";
import { boundedText } from "./content-sources.server";
import { fetchSourceResponse } from "./source-fetch.server";
import { bookChapter, chapterWalkBookPosition, type ChapterWalkBookInput, type ChapterWalkBookSession } from "./chapter-walk-book";
const base = "https://chapterwalk.com/api/public/mickeyradio";
/** status 404: the item is not shared or gone; anything else is a temporary read problem. */
export class ChapterWalkError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function readChapterWalk(input: z.infer<typeof chapterWalkRequest>) {
  const data = chapterWalkRequest.parse(input);
  const key = process.env["CHAPTER_WALK_SHARE_KEY"];
  if (!key) throw new Error("Chapter Walk’s sharing key is not configured.");
  const path = data.kind === "lineup" ? "recommendations" : data.kind === "books" ? "books" : data.kind === "book" ? `books/${data.slug}` : data.kind === "chapter" ? `chapters/${data.id}` : `chapters/${data.id}/audio?mode=${data.mode}`;
  const response = await fetchSourceResponse(`${base}/${path}`, { method: "GET", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ChapterWalkError(response.status, response.status === 401 ? "Chapter Walk did not accept the saved sharing key." : response.status === 404 ? "This Chapter Walk item is not shared or no longer exists." : `Chapter Walk could not complete this read (${response.status}). Try again.`);
  }
  const value: unknown = JSON.parse(await boundedText(response, 750000));
  if (data.kind === "lineup") return { kind: "lineup" as const, lineup: chapterWalkLineup.parse(value) };
  if (data.kind === "books") return { kind: "books" as const, page: chapterWalkBooks.parse(value) };
  if (data.kind === "book") return { kind: "book" as const, page: chapterWalkBook.parse(value) };
  if (data.kind === "chapter") {
    const detail = chapterWalkChapter.parse(value);
    if (detail.chapter.id !== data.id) throw new Error("Chapter Walk returned a different chapter.");
    return { kind: "chapter" as const, detail };
  }
  const audio = chapterWalkAudio.parse(value);
  if (audio.chapterId !== data.id || audio.mode !== data.mode) throw new Error("Chapter Walk returned a different recording.");
  return { kind: "audio" as const, audio };
}
export async function readChapterWalkBookPositions(db: SupabaseClient<Database>, owner: string) {
  const result = await db.from("chapter_walk_book_positions").select("book_slug,chapter_number,mode").eq("user_id", owner);
  if (result.error) throw new Error("Your remembered chapters could not be read. Try again.");
  return result.data;
}
/** The book bookmark both players save after an accepted chapter start. */
export async function saveChapterWalkBookPosition(db: SupabaseClient<Database>, owner: string, input: z.infer<typeof chapterWalkBookPosition>) {
  const data = chapterWalkBookPosition.parse(input);
  const saved = await db.from("chapter_walk_book_positions").upsert({ user_id: owner, book_slug: data.slug, chapter_number: data.chapter, mode: data.mode, updated_at: new Date().toISOString() }, { onConflict: "user_id,book_slug" });
  if (saved.error) throw new Error("Your chapter could not be remembered.");
}

/** Prepare only an existing full recording; the accepted client start saves its book bookmark. */
export async function startChapterWalkBook(db: SupabaseClient<Database>, owner: string, input: ChapterWalkBookInput) {
  const library = await readChapterWalk({ kind: "book", slug: input.slug });
  if (library.kind !== "book" || library.page.book.slug !== input.slug) throw new Error("Chapter Walk returned a different book.");
  const remembered = await readChapterWalkBookPositions(db, owner);
  const number = input.chapter ?? remembered.find(p => p.book_slug === input.slug)?.chapter_number;
  const chapter = bookChapter(library.page.chapters, number);
  if (!chapter) return { ok: false as const, message: `${library.page.book.name}${number ? ` ${number}` : ""}: this chapter is missing from Chapter Walk. Nothing was skipped or generated.` };
  const read = await readChapterWalk({ kind: "audio", id: chapter.id, mode: input.mode });
  if (read.kind !== "audio" || !read.audio.available) return { ok: false as const, message: `${library.page.book.name} ${chapter.number}: the ${input.mode === "deep" ? "Deep" : "Normal"} recording is missing. Nothing was skipped or generated.` };
  const duration = await wavDuration(read.audio.url);
  const episode = await saveChapterWalkRecording(db, owner, { id: chapter.id, mode: input.mode, duration });
  const session: ChapterWalkBookSession = { slug: input.slug, name: library.page.book.name, mode: input.mode, chapter: chapter.number, chapters: Array.from({ length: Math.min(150, library.page.book.chapter_count) }, (_, i) => i + 1), episodeId: episode.id };
  return { ok: true as const, episode, session };
}
export async function saveChapterWalkRecording(db: SupabaseClient<Database>, owner: string, input: z.infer<typeof chapterWalkSave>): Promise<Episode> {
  const data = chapterWalkSave.parse(input);
  // Re-read both resources: clients supply only identity, mode, and measured duration.
  const [chapter, recording] = await Promise.all([readChapterWalk({ kind: "chapter", id: data.id }), readChapterWalk({ kind: "audio", id: data.id, mode: data.mode })]);
  if (chapter.kind !== "chapter" || recording.kind !== "audio" || !recording.audio.available) throw new Error("No existing recording is available. Nothing was generated.");
  const detail = chapter.detail;
  const episode: Episode = {
    id: await chapterWalkEpisodeId(owner, data.id, data.mode), stationId: "chapter",
    title: `${detail.chapter.book.name} ${detail.chapter.number}${data.mode === "deep" ? " · Deep walk" : " · Chapter walk"}`,
    description: detail.summary, duration: Math.ceil(data.duration), audio: recording.audio.url,
    transcript: recording.audio.script ?? "", privacy: "personal", sample: false, scriptFinal: false,
    audioStatus: "ready", sourceUrl: `https://chapterwalk.com/walk/${detail.chapter.book.slug}`,
  };
  const saved = await db.from("episodes").upsert({
    id: episode.id, user_id: owner, station_id: "chapter", title: episode.title, description: episode.description,
    duration_seconds: episode.duration, audio_url: episode.audio, audio_path: null, audio_status: "ready", script_final: false,
    transcript: episode.transcript, privacy: "personal", is_sample: false, source_url: episode.sourceUrl ?? null,
  }, { onConflict: "id" });
  if (saved.error) throw new Error("The recording could not be added to your private station. Try again.");
  return episode;
}

/** Reads only a WAV header (bounded range request) so unattended imports know the real duration. */
export async function wavDuration(value: string): Promise<number> {
  const url = new URL(value);
  if (!/\.(supabase\.co|lovable\.cloud)$/.test(url.hostname) || !url.pathname.startsWith("/storage/v1/object/public/locus-images/")) throw new Error("Unexpected recording host.");
  const response = await fetchSourceResponse(url.toString(), { method: "GET", headers: { Range: "bytes=0-65535" }, signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw new Error("Recording header unavailable."); }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = []; let size = 0;
  while (size < 65536) { const { done, value: chunk } = await reader.read(); if (done) break; parts.push(chunk); size += chunk.length; }
  await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(size); let at = 0; for (const p of parts) { bytes.set(p.subarray(0, size - at), at); at += p.length; }
  const view = new DataView(bytes.buffer);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (size < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV recording.");
  let byteRate = 0;
  for (let o = 12; o + 8 <= size;) {
    const id = tag(o), len = view.getUint32(o + 4, true);
    if (id === "fmt " && o + 16 <= size) byteRate = view.getUint32(o + 16, true);
    if (id === "data") {
      const total = Number(response.headers.get("content-range")?.split("/")[1]);
      const dataLen = len > 0 && len < 0xffffffff ? len : Number.isFinite(total) ? total - o - 8 : 0;
      const seconds = byteRate ? dataLen / byteRate : 0;
      if (!(seconds >= 1 && seconds <= 14400)) throw new Error("Recording has no usable duration.");
      return seconds;
    }
    o += 8 + len + (len % 2);
  }
  throw new Error("Recording has no usable duration.");
}

/** Imports today's recommended recordings in lineup order; never changes the active queue or Chapter Walk. */
export async function prepareChapterWalkLineup(db: SupabaseClient<Database>, owner: string, limit = 6): Promise<string[]> {
  const read = await readChapterWalk({ kind: "lineup" });
  if (read.kind !== "lineup") return [];
  const ids: string[] = [];
  for (const item of read.lineup.items) {
    if (ids.length >= limit) break;
    const pick = item.audio.normal.available ? { mode: "normal" as const, url: item.audio.normal.url } : item.audio.deep.available ? { mode: "deep" as const, url: item.audio.deep.url } : null;
    if (!pick) continue;
    try { ids.push((await saveChapterWalkRecording(db, owner, { id: item.chapter.id, mode: pick.mode, duration: await wavDuration(pick.url) })).id); }
    catch { console.error("Chapter Walk lineup item skipped", { chapter: item.chapter.id }); }
  }
  return ids;
}
