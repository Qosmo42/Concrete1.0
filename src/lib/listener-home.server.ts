import { z } from "zod";
import { authenticateListener, jsonBody, ListenerError, listenerEpisodeDtos, listenerEpisodeColumns, listenerFailure, listenerHeaders as headers, listenerUuids } from "./listener.server";
import { automaticPreparation, listenNowPick, listenerBookStartInput, listenerChapterImportInput, listenerDifficulty, listenerFeedbackInput, listenerRating, listenerRemakeInput, runPreparation, stationPreparation, type ListenerPreparation, type PreparationFacts } from "./listener-home";
import { dailyMixDay, dailyMixEpisodeId } from "./daily-mix";
import { programStation, programStations, stationEpisodeId } from "./station-programs";
import { listenerStationMetadata } from "./listener-stations";
import { stations } from "./radio";
import { adjacentBookChapter } from "./chapter-walk-book";

export type ListenerHomeAction = "home" | "daily-mix" | "station-prepare" | "feedback" | "remake" | "cw-books" | "cw-book" | "cw-book-start" | "cw-lineup" | "cw-chapter" | "cw-import";
type Db = Awaited<ReturnType<typeof authenticateListener>>["db"];
const slugInput = z.string().regex(/^[a-z0-9-]{1,40}$/);
const chapterIdInput = z.coerce.number().int().min(1).max(99999);

/** Today's preparation as the web's Listen now reads it, plus the Daily Mix, which has no writing run of its own. */
async function preparationOverview(db: Db, u: string) {
  const { readPreparation } = await import("./radio-preparation.server");
  const prep = await readPreparation(db, u).catch(() => { throw new ListenerError(503, "Preparation status unavailable."); });
  const mixId = await dailyMixEpisodeId(u, prep.day);
  const [blocked, mix, mixJob] = await Promise.all([
    db.from("radio_generation_runs").select("station_id,error_code,day").eq("user_id", u).eq("state", "blocked").order("updated_at", { ascending: false }).limit(1),
    db.from("episodes").select(listenerEpisodeColumns).eq("id", mixId).eq("user_id", u).eq("is_sample", false).maybeSingle(),
    db.from("audio_jobs").select("state").eq("user_id", u).eq("episode_id", mixId).order("created_at", { ascending: false }).limit(1),
  ]);
  if (blocked.error || mix.error || mixJob.error) throw new ListenerError(503, "Preparation status unavailable.");
  const automatic = automaticPreparation(prep.paused, blocked.data[0] ?? null);
  const mixFacts: PreparationFacts | null = mix.data ? { state: null, hasAudio: !!(mix.data.audio_path || mix.data.audio_url), jobState: mixJob.data[0]?.state ?? null, audioState: mix.data.audio_status } : null;
  const byStation = new Map<string, ListenerPreparation | null>([["morning", stationPreparation(mixFacts, automatic, prep.paused, true)]]);
  for (const station of programStations) {
    // Today's own edition decides the status; a remake only speaks for the station when there is no edition yet.
    const id = await stationEpisodeId(u, prep.day, station);
    const run = prep.runs.find(r => r.id === id) ?? prep.runs.find(r => r.station_id === station) ?? null;
    byStation.set(station, stationPreparation(run, automatic, prep.paused, true));
  }
  return { prep, automatic, mix: mix.data, mixPreparation: byStation.get("morning") ?? null, byStation };
}
export async function listenerStationPreparations(db: Db, u: string) { return (await preparationOverview(db, u)).byStation; }

/** One edition's status after a prepare or remake request. Null when nothing was recorded for it. */
async function editionStatus(db: Db, u: string, id: string) {
  const [run, episode, job, profile] = await Promise.all([
    db.from("radio_generation_runs").select("state").eq("id", id).eq("user_id", u).maybeSingle(),
    db.from("episodes").select("id,audio_status,audio_path,audio_url").eq("id", id).eq("user_id", u).maybeSingle(),
    db.from("audio_jobs").select("state").eq("user_id", u).eq("episode_id", id).order("created_at", { ascending: false }).limit(1),
    db.from("profiles").select("worker_paused").eq("id", u).maybeSingle(),
  ]);
  if (run.error || episode.error || job.error || profile.error) throw new ListenerError(503, "Preparation status unavailable. Retrying is safe.");
  if (!run.data && !episode.data) return null;
  const preparation = runPreparation({ state: run.data?.state ?? null, hasAudio: !!(episode.data?.audio_path || episode.data?.audio_url), jobState: job.data[0]?.state ?? null, audioState: episode.data?.audio_status ?? null }, profile.data?.worker_paused ?? false);
  return { preparation, writing: run.data?.state === "generating", episodeId: episode.data?.id ?? null };
}
/** Shared answer for "prepare" and "remake": the outcome the web shows, or 409 while the same edition is still being written. */
async function editionAnswer(db: Db, u: string, id: string, result: { episodeId: string | null; reason: string | null } | null, busy: string) {
  const status = await editionStatus(db, u, id);
  if (!status) throw new ListenerError(503, "Nothing was prepared. Retrying is safe.");
  if (!result?.episodeId && status.writing) throw new ListenerError(409, busy);
  return Response.json({ ok: true, status: status.preparation.status, message: result?.reason ?? status.preparation.message, episode_id: status.episodeId }, { headers });
}

async function dailyMixDto(db: Db, u: string, row: Parameters<typeof listenerEpisodeDtos>[2][number] | null, preparation: ListenerPreparation | null) {
  if (!row) return null;
  const episodes = await listenerEpisodeDtos(db, u, [row]);
  return { title: row.title, total_seconds: row.duration_seconds, preparation, episodes };
}

async function chapterWalk<T>(read: () => Promise<T>): Promise<T> {
  const { ChapterWalkError } = await import("./chapter-walk.server");
  try { return await read(); }
  catch (error) {
    if (error instanceof ListenerError) throw error;
    if (error instanceof ChapterWalkError && error.status === 404) throw new ListenerError(404, error.message);
    throw new ListenerError(503, "Chapter Walk is temporarily unavailable. Try again.");
  }
}

/** Android Home, station preparation, feedback, remake and Chapter Walk. Every scope comes from the linked device; each write reuses the web's helper. */
export async function handleListenerHome(request: Request, action: ListenerHomeAction, pathId?: string) {
  try {
    const { db, device } = await authenticateListener(request); const u = device.user_id;
    const ownedEpisode = async (id: string) => {
      const rows = await db.from("episodes").select(listenerEpisodeColumns).eq("id", id).eq("user_id", u).eq("is_sample", false).maybeSingle();
      if (rows.error || !rows.data) throw new ListenerError(503, "Episode unavailable.");
      const [episode] = await listenerEpisodeDtos(db, u, [rows.data]);
      if (!episode) throw new ListenerError(503, "Episode unavailable.");
      return episode;
    };
    if (action === "home") {
      const { prep, automatic, mix, mixPreparation, byStation } = await preparationOverview(db, u);
      const state = await db.from("listening_states").select("episode_id,queue_ids,last_source").eq("user_id", u).maybeSingle();
      if (state.error) throw new ListenerError(503, "Home unavailable.");
      const queueIds = listenerUuids(state.data?.queue_ids ?? []).slice(0, 500);
      const driveRuns = prep.minutes.map(minutes => ({ minutes, run: prep.runs.find(r => r.station_id === `drive:${minutes}:Daily Mix`) ?? null }));
      const [queued, recent] = await Promise.all([
        queueIds.length ? db.from("episodes").select("id").eq("user_id", u).eq("is_sample", false).in("id", queueIds) : { data: [], error: null },
        db.from("episodes").select(listenerEpisodeColumns).eq("user_id", u).eq("is_sample", false).is("publisher", null).order("created_at", { ascending: false }).limit(40),
      ]);
      if (queued.error || recent.error) throw new ListenerError(503, "Home unavailable.");
      const queue = queueIds.filter(id => queued.data.some(e => e.id === id));
      const wanted = listenerUuids([...new Set([queue[0], state.data?.episode_id, ...driveRuns.map(d => d.run?.id)].flatMap(id => id ? [id] : []))]).filter(id => !recent.data.some(e => e.id === id) && id !== mix?.id);
      const extra = wanted.length ? await db.from("episodes").select(listenerEpisodeColumns).eq("user_id", u).eq("is_sample", false).in("id", wanted) : { data: [], error: null };
      if (extra.error) throw new ListenerError(503, "Home unavailable.");
      const episodes = await listenerEpisodeDtos(db, u, [...recent.data, ...extra.data, ...(mix && !recent.data.some(e => e.id === mix.id) ? [mix] : [])]);
      const find = (id: string | null | undefined) => episodes.find(e => e.id === id) ?? null;
      // The web's "Fresh stations": today's finished recordings, without the drives.
      const fresh = episodes.filter(e => recent.data.some(r => r.id === e.id) && e.audio_url && dailyMixDay(new Date(e.created_at)) === prep.day && !/^\d+-Minute Drive/.test(e.title)).slice(0, 4);
      const drives = driveRuns.map(({ minutes, run }) => ({ minutes, preparation: stationPreparation(run, automatic, prep.paused, true), duration_seconds: run?.seconds ?? 0, episode: find(run?.id) }));
      const mixEpisode = find(mix?.id);
      return Response.json({
        ok: true, day: prep.day,
        listen_now: listenNowPick({ lastSource: state.data?.last_source ?? null, current: find(state.data?.episode_id), drives, queueFirst: find(queue[0]), fresh }),
        automatic_preparation: automatic,
        home_pc: { paused: prep.paused, last_seen_at: prep.workerLastSeen },
        stations: stations.map(s => ({ station_id: s.id, station_name: s.name, preparation: byStation.get(s.id) ?? null })),
        drives,
        chapter_walk: prep.books.map(b => ({ book_slug: b.book_slug, chapter: b.chapter_number, mode: b.mode })),
        queue: { count: queue.length, first: find(queue[0]) },
        fresh,
        daily_mix: mix && mixEpisode ? { title: mix.title, total_seconds: mix.duration_seconds, preparation: mixPreparation, episodes: [mixEpisode] } : null,
      }, { headers });
    }
    if (action === "daily-mix") {
      const id = await dailyMixEpisodeId(u, dailyMixDay());
      const [existing, job] = await Promise.all([
        db.from("episodes").select("audio_path,audio_url").eq("id", id).eq("user_id", u).maybeSingle(),
        db.from("audio_jobs").select("id").eq("user_id", u).eq("episode_id", id).in("state", ["queued", "leased"]).limit(1),
      ]);
      if (existing.error || job.error) throw new ListenerError(503, "Daily Mix unavailable. Retrying is safe.");
      if (existing.data && !existing.data.audio_path && !existing.data.audio_url && job.data.length) throw new ListenerError(409, "Today's Daily Mix is already being prepared.");
      const { prepareDailyMix } = await import("./daily-mix.server");
      const result = await prepareDailyMix(db, u, undefined, true).catch(() => { throw new ListenerError(503, "The Daily Mix could not be prepared. Retrying is safe."); });
      if (!result.episodeIds.length) throw new ListenerError(503, result.warnings.join(" ") || "The Daily Mix could not be prepared. Retrying is safe.");
      const overview = await preparationOverview(db, u);
      const mix = await dailyMixDto(db, u, overview.mix, overview.mixPreparation);
      if (!mix) throw new ListenerError(503, "The Daily Mix was prepared but could not be read back. Refresh Home.");
      return Response.json({ ok: true, daily_mix: mix, warnings: result.warnings }, { headers });
    }
    if (action === "station-prepare") {
      const station = programStation(pathId);
      if (!station) throw new ListenerError(404, "This station has no edition to prepare.");
      const { prepareStationProgram } = await import("./station-programs.server");
      // A failed attempt has already recorded its outcome; the status read below reports it.
      const result = await prepareStationProgram(db, u, station, false, "now", undefined, true).catch(() => { console.error("Listener station preparation failed", { station }); return null; });
      return await editionAnswer(db, u, await stationEpisodeId(u, dailyMixDay(), station), result, "This station's edition is already being written.");
    }
    if (action === "feedback" || action === "remake") {
      const id = z.string().uuid().parse(pathId);
      if (action === "feedback") {
        const change = listenerFeedbackInput.parse(await jsonBody(request));
        const { saveEpisodeFeedback } = await import("./radio-editorial.server");
        const save = async (dimension: "preference" | "difficulty", value: "more" | "less" | "too_easy" | "too_hard" | null) => {
          const saved = await saveEpisodeFeedback(db, u, id, dimension, value).catch(() => { throw new ListenerError(503, "Feedback not saved."); });
          if (!saved) throw new ListenerError(404, "This recording cannot receive feedback.");
        };
        if (change.rating !== undefined) await save("preference", change.rating === "up" ? "more" : change.rating === "down" ? "less" : null);
        if (change.difficulty !== undefined) await save("difficulty", change.difficulty);
        const now = await db.from("radio_content_feedback").select("dimension,value").eq("user_id", u).eq("episode_id", id);
        if (now.error) throw new ListenerError(503, "Feedback saved, but it could not be read back.");
        const value = (dimension: string) => now.data.find(f => f.dimension === dimension)?.value;
        return Response.json({ ok: true, rating: listenerRating(value("preference")), difficulty: listenerDifficulty(value("difficulty")) }, { headers });
      }
      // Existing clients may send no body; reuse request_id on a retry to converge on the same remake.
      const sent = request.headers.get("content-type")?.startsWith("application/json") && request.body ? await jsonBody(request) : {};
      const { request_id } = listenerRemakeInput.parse(sent);
      const { remakeStationEpisode } = await import("./station-programs.server");
      const { remakeEpisodeId } = await import("./radio-editorial");
      const requestId = request_id ?? crypto.randomUUID();
      let remade: Awaited<ReturnType<typeof remakeStationEpisode>> | "failed";
      try { remade = await remakeStationEpisode(db, u, id, requestId, true); }
      catch { console.error("Listener remake failed"); remade = "failed"; }
      if (remade === null) throw new ListenerError(404, "Only generated station editions can be remade.");
      const answer = await editionAnswer(db, u, await remakeEpisodeId(u, id, requestId), remade === "failed" ? null : remade.result, "This remake is already being written.");
      return Response.json({ ...(await answer.json() as object), request_id: requestId }, { headers });
    }
    const walk = await import("./chapter-walk.server");
    const positions = async () => chapterWalk(() => walk.readChapterWalkBookPositions(db, u));
    const position = (rows: Awaited<ReturnType<typeof positions>>, slug: string) => { const p = rows.find(r => r.book_slug === slug); return p ? { chapter: p.chapter_number, mode: p.mode } : null; };
    if (action === "cw-books") {
      const [read, remembered] = await Promise.all([chapterWalk(() => walk.readChapterWalk({ kind: "books" })), positions()]);
      if (read.kind !== "books") throw new ListenerError(503, "Chapter Walk is temporarily unavailable. Try again.");
      return Response.json({ ok: true, books: read.page.books.map(b => ({ slug: b.slug, name: b.name, chapter_count: b.chapter_count, palace: b.palaces, position: position(remembered, b.slug) })) }, { headers });
    }
    if (action === "cw-lineup") {
      const read = await chapterWalk(() => walk.readChapterWalk({ kind: "lineup" }));
      if (read.kind !== "lineup") throw new ListenerError(503, "Chapter Walk is temporarily unavailable. Try again.");
      return Response.json({ ok: true, generated_at: read.lineup.generatedAt, items: read.lineup.items.map(i => ({ kind: i.kind, book: i.book, chapter: i.chapter, due_at: i.dueAt, recordings: { normal: i.audio.normal.available, deep: i.audio.deep.available } })) }, { headers });
    }
    if (action === "cw-book" || action === "cw-book-start") {
      const slug = slugInput.parse(pathId);
      if (action === "cw-book") {
        const [read, remembered] = await Promise.all([chapterWalk(() => walk.readChapterWalk({ kind: "book", slug })), positions()]);
        if (read.kind !== "book") throw new ListenerError(503, "Chapter Walk is temporarily unavailable. Try again.");
        return Response.json({ ok: true, book: read.page.book, palace: read.page.palace, chapters: read.page.chapters, position: position(remembered, slug) }, { headers });
      }
      const input = listenerBookStartInput.parse(await jsonBody(request));
      const started = await chapterWalk(() => walk.startChapterWalkBook(db, u, { slug, mode: input.mode, ...(input.chapter !== undefined && { chapter: input.chapter }) }));
      // A missing chapter or recording is flagged, never skipped or generated.
      if (!started.ok) throw new ListenerError(404, started.message);
      const { session } = started;
      // The bookmark moves only once the chapter is ready to play, as on the web.
      await walk.saveChapterWalkBookPosition(db, u, { slug: session.slug, chapter: session.chapter, mode: session.mode }).catch(() => { throw new ListenerError(503, "The chapter is ready but could not be remembered. Retrying is safe."); });
      return Response.json({ ok: true, episode: await ownedEpisode(started.episode.id), session: { slug: session.slug, name: session.name, mode: session.mode, chapter: session.chapter, chapter_count: session.chapters.length, previous_chapter: adjacentBookChapter(session, -1), next_chapter: adjacentBookChapter(session, 1) } }, { headers });
    }
    const chapterId = chapterIdInput.parse(pathId);
    if (action === "cw-chapter") {
      const [chapter, normal, deep] = await chapterWalk(() => Promise.all([walk.readChapterWalk({ kind: "chapter", id: chapterId }), walk.readChapterWalk({ kind: "audio", id: chapterId, mode: "normal" }), walk.readChapterWalk({ kind: "audio", id: chapterId, mode: "deep" })]));
      if (chapter.kind !== "chapter" || normal.kind !== "audio" || deep.kind !== "audio") throw new ListenerError(503, "Chapter Walk is temporarily unavailable. Try again.");
      const d = chapter.detail;
      return Response.json({ ok: true, chapter: { id: d.chapter.id, number: d.chapter.number, book: d.chapter.book, anchor: d.anchor, summary: d.summary, quick_summary: d.quickSummary, key_verse: d.keyVerse, number_person: d.numberPerson, locus: d.locus, scene: d.scene, number_tie: d.numberTie }, recordings: { normal: normal.audio.available, deep: deep.audio.available } }, { headers });
    }
    const { mode } = listenerChapterImportInput.parse(await jsonBody(request));
    const recording = await chapterWalk(() => walk.readChapterWalk({ kind: "audio", id: chapterId, mode }));
    if (recording.kind !== "audio" || !recording.audio.available) throw new ListenerError(404, `No existing ${mode === "deep" ? "deep walk" : "chapter walk"} recording is available. Create one in Chapter Walk first; MickeyRadio will not generate a replacement.`);
    const url = recording.audio.url;
    // The server measures the real length; the phone never supplies a duration or an address.
    const saved = await chapterWalk(async () => walk.saveChapterWalkRecording(db, u, { id: chapterId, mode, duration: await walk.wavDuration(url) }));
    return Response.json({ ok: true, episode: await ownedEpisode(saved.id) }, { headers });
  } catch (error) { return listenerFailure(error, action); }
}
