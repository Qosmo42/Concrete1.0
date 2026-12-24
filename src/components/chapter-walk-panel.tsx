import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { retrieveChapterWalk, importChapterWalkRecording, getChapterWalkBookPositions } from "@/lib/chapter-walk.functions";
import { chapterRecordingDuration } from "@/lib/chapter-walk";
import { useRadio } from "./radio-context";
const route = getRouteApi("/_authenticated/stations/$stationId");
export function ChapterWalkPanel() {
  const search = route.useSearch();
  const r = useRadio();
  const read = useServerFn(retrieveChapterWalk);
  const save = useServerFn(importChapterWalkRecording);
  const slug = search.cwBook;
  const chapterId = Number(search.cwChapter);
  const mode = search.cwMode === "deep" ? "deep" : "normal";
  const books = useQuery({ queryKey: ["chapter-walk", r.user?.id, "books"], enabled: !!r.user, queryFn: () => read({ data: { kind: "books" } }), retry: false });
  const book = useQuery({ queryKey: ["chapter-walk", r.user?.id, "book", slug], enabled: !!r.user && !!slug, queryFn: () => read({ data: { kind: "book", slug: slug! } }), retry: false });
  const chapter = useQuery({ queryKey: ["chapter-walk", r.user?.id, "chapter", chapterId], enabled: !!r.user && Number.isInteger(chapterId) && chapterId > 0, queryFn: () => read({ data: { kind: "chapter", id: chapterId } }), retry: false });
  const audio = useQuery({ queryKey: ["chapter-walk", r.user?.id, "audio", chapterId, mode], enabled: !!r.user && chapter.data?.kind === "chapter", queryFn: () => read({ data: { kind: "audio", id: chapterId, mode } }), retry: false });
  const importRecording = useMutation({ mutationFn: async (action: "play" | "queue") => {
    if (audio.data?.kind !== "audio" || !audio.data.audio.available) throw new Error("No existing recording is available.");
    const duration = await chapterRecordingDuration(audio.data.audio.url);
    const episode = await save({ data: { id: chapterId, mode, duration } });
    return { episode, action };
  }, onSuccess: ({ episode, action }) => { r.refresh(); if (action === "play") r.play(episode); else r.addToQueue(episode); } });
  const detail = chapter.data?.kind === "chapter" ? chapter.data.detail : null;
  return <><ChapterWalkLineup /><section className="source-draft-section" aria-label="Chapter Walk retrieval">
    <div className="section-heading"><div><h2>Your Chapter Walk library</h2><p>Browse your existing books, memory palaces, and chapters. Only recordings already made in Chapter Walk can be played here.</p></div>
      {books.isSuccess && <span className="connection-status">Connected · owner only</span>}
    </div>
    <button className="button-secondary" disabled={books.isFetching || book.isFetching || chapter.isFetching || audio.isFetching} onClick={() => { void books.refetch(); if (slug) void book.refetch(); if (detail) { void chapter.refetch(); void audio.refetch(); } }}>Refresh Chapter Walk</button>
    {[books, book, chapter, audio].some(q => q.isFetching) && <p role="status">Reading Chapter Walk…</p>}
    {[books, book, chapter, audio].filter(q => q.isError).map((q, i) => <p role="alert" key={i}>{q.error?.message}</p>)}
    {books.data?.kind === "books" && <details open={!slug}><summary>Choose a book ({books.data.page.books.length})</summary><div className="source-draft-list">
      {!books.data.page.books.length && <p>No books are shared by Chapter Walk.</p>}
      {books.data.page.books.map(b => <Link className="button-secondary" key={b.id} to="/stations/$stationId" params={{ stationId: "chapter" }} search={prev => ({ ...prev, cwBook: b.slug, cwChapter: undefined })}>{b.name}</Link>)}
    </div></details>}
    {book.data?.kind === "book" && <div className="integration-card">
      <h3>{book.data.page.book.name}</h3>
      <ChapterWalkBookPlayer book={book.data.page} />
      {book.data.page.palace && <><h4>{book.data.page.palace.name}</h4><p>{book.data.page.palace.description}</p></>}
      <details><summary>Browse individual chapters</summary><div className="source-draft-list">{book.data.page.chapters.map(c => <Link className="button-secondary" key={c.id} to="/stations/$stationId" params={{ stationId: "chapter" }} search={prev => ({ ...prev, cwChapter: String(c.id) })}>Chapter {c.number}{c.anchor ? ` · ${c.anchor}` : ""}</Link>)}</div></details>
      {!book.data.page.chapters.length && <p>No chapters are shared for this book.</p>}
    </div>}
    {detail && <article className="integration-card">
      <h3>{detail.chapter.book.name} {detail.chapter.number}</h3>
      {detail.anchor && <h4>{detail.anchor}</h4>}
      <p>{detail.summary}</p>
      {detail.locus && <><h4>{detail.locus.name}</h4><p>{detail.locus.description}</p></>}
      {detail.scene && <p className="mickeynotes-content">{detail.scene}</p>}
      {detail.numberPerson && <p>Number person: {detail.numberPerson}</p>}
      {detail.numberTie && <p>{detail.numberTie}</p>}
      {detail.keyVerse && <p>Key verse: {detail.keyVerse}</p>}
      <div className="library-tabs">
        <Link to="/stations/$stationId" params={{ stationId: "chapter" }} search={prev => ({ ...prev, cwMode: "normal" })} className={mode === "normal" ? "active" : ""}>Chapter walk recording</Link>
        <Link to="/stations/$stationId" params={{ stationId: "chapter" }} search={prev => ({ ...prev, cwMode: "deep" })} className={mode === "deep" ? "active" : ""}>Deep walk recording</Link>
      </div>
      {audio.data?.kind === "audio" && (audio.data.audio.available ? <div className="worker-actions">
        <button className="button-primary" disabled={importRecording.isPending} onClick={() => importRecording.mutate("play")}>Play existing recording</button>
        <button className="button-secondary" disabled={importRecording.isPending} onClick={() => importRecording.mutate("queue")}>Add existing recording to queue</button>
      </div> : <p>No existing {mode === "deep" ? "deep walk" : "chapter walk"} recording is available. Create one in Chapter Walk first; MickeyRadio will not generate a replacement.</p>)}
      {importRecording.isPending && <p role="status">Checking recording and saving to your station…</p>}
      {importRecording.isSuccess && <p role="status">Recording saved to your private station{importRecording.data.action === "queue" ? " and added to your queue" : ""}.</p>}
      {importRecording.isError && <p role="alert">{importRecording.error.message}</p>}
    </article>}
    <p>Existing Chapter Walk content stays unchanged. Imported recordings remain personal.</p>
  </section></>;
}

function ChapterWalkBookPlayer({ book }: { book: { book: { slug: string; name: string; chapter_count: number }; chapters: { id: number; number: number }[] } }) {
  const r = useRadio();
  const search = route.useSearch();
  const readPositions = useServerFn(getChapterWalkBookPositions);
  const positions = useQuery({ queryKey: ["chapter-walk-book-positions", r.user?.id], enabled: !!r.user, queryFn: () => readPositions(), retry: false });
  const remembered = positions.data?.find(p => p.book_slug === book.book.slug);
  const selected = book.chapters.find(c => c.id === Number(search.cwChapter));
  const chapter = selected?.number ?? remembered?.chapter_number ?? 1;
  const mode = search.cwMode === "deep" || (search.cwMode === undefined && remembered?.mode === "deep") ? "deep" : "normal";
  const active = r.bookSession?.slug === book.book.slug ? r.bookSession : null;
  return <section aria-label="Listen through this book">
    <p>Listen to complete chapters in order, using the recordings already in Chapter Walk. Your manual queue stays unchanged.</p>
    <nav className="library-tabs" aria-label="Book recording mode">
      {(["normal", "deep"] as const).map(m => <Link key={m} to="/stations/$stationId" params={{ stationId: "chapter" }} search={prev => ({ ...prev, cwMode: m })} className={mode === m ? "active" : ""} aria-current={mode === m ? "true" : undefined}>{m === "normal" ? "Normal" : "Deep"}</Link>)}
    </nav>
    <p>Podcast speed: {r.podcastSpeed}× · Returning to this book restarts the remembered chapter from the beginning.</p>
    {positions.isPending && <p role="status">Reading your remembered chapter…</p>}
    {positions.isError && <p role="alert">{positions.error.message}</p>}
    {active && <p role="status">Listening through {active.name} · Chapter {active.chapter} · {active.mode === "deep" ? "Deep" : "Normal"}</p>}
    <div className="worker-actions">
      <button className="button-primary" disabled={!positions.isSuccess || r.bookLoading || !book.chapters.length} onClick={() => r.startBook({ slug: book.book.slug, mode, chapter })}>{r.bookLoading ? "Loading chapter…" : `${remembered && !selected ? "Continue" : "Play"} ${book.book.name} · Chapter ${chapter}`}</button>
      {r.bookLoading && <button className="button-secondary" onClick={r.cancelBookLoading}>Cancel loading</button>}
      {chapter !== 1 && <button className="button-secondary" disabled={!positions.isSuccess || r.bookLoading} onClick={() => r.startBook({ slug: book.book.slug, mode, chapter: 1 })}>Start from chapter 1</button>}
    </div>
    {r.bookError && <p role="alert">{r.bookError}</p>}
    <p>If a recording is missing, playback stops and flags that chapter; nothing is skipped or generated.</p>
  </section>;
}

// Today's lineup from Chapter Walk's due reviews and current learning. Listening never marks a review done.
function ChapterWalkLineup() {
  const r = useRadio();
  const read = useServerFn(retrieveChapterWalk);
  const save = useServerFn(importChapterWalkRecording);
  const lineup = useQuery({ queryKey: ["chapter-walk", r.user?.id, "lineup"], enabled: !!r.user, queryFn: () => read({ data: { kind: "lineup" } }), retry: false });
  const items = lineup.data?.kind === "lineup" ? lineup.data.lineup.items : [];
  const playable: { id: number; mode: "normal" | "deep"; url: string }[] = items.flatMap((i): { id: number; mode: "normal" | "deep"; url: string }[] => i.audio.normal.available ? [{ id: i.chapter.id, mode: "normal", url: i.audio.normal.url }] : i.audio.deep.available ? [{ id: i.chapter.id, mode: "deep", url: i.audio.deep.url }] : []);
  const play = useMutation({ mutationFn: async () => {
    const episodes: Awaited<ReturnType<typeof save>>[] = [];
    for (const item of playable) {
      try {
        const duration = await chapterRecordingDuration(item.url);
        episodes.push(await save({ data: { id: item.id, mode: item.mode, duration } }));
      } catch { /* skip a recording that cannot load; keep the rest of the lineup */ }
    }
    if (!episodes.length) throw new Error("None of today's recordings could be loaded. Try again.");
    return episodes;
  }, onSuccess: episodes => {
    r.prependQueue(episodes);
    r.refresh();
  } });
  return <section className="source-draft-section" aria-label="Today's Chapter Walk lineup">
    <h2>Today's lineup</h2>
    <p>Built from Chapter Walk: chapters due for review first, then the new chapters you're learning. Listening here doesn't count as a review in Chapter Walk.</p>
    {lineup.isFetching && <p role="status">Reading today's lineup…</p>}
    {lineup.isError && <p role="alert">{lineup.error.message}</p>}
    {lineup.isSuccess && !items.length && <p>Nothing is due or in progress in Chapter Walk today.</p>}
    {!!items.length && <ol className="source-draft-list">{items.map(i => <li key={i.chapter.id}>
      <strong>{i.kind === "review" ? "Review" : "New"}</strong> · {i.book.title} {i.chapter.number}{i.chapter.title ? ` · ${i.chapter.title}` : ""}{!i.audio.normal.available && !i.audio.deep.available ? " (no recording yet)" : ""}
    </li>)}</ol>}
    <div className="worker-actions">
      <button className="button-primary" disabled={!playable.length || play.isPending} onClick={() => play.mutate()}>{play.isPending ? "Preparing lineup…" : `Add today's lineup to queue (${playable.length})`}</button>
      <button className="button-secondary" disabled={lineup.isFetching} onClick={() => void lineup.refetch()}>Refresh lineup</button>
    </div>
    {play.isError && <p role="alert">{play.error.message}</p>}
  </section>;
}
