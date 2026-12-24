import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { savePreparationPreferences } from "@/lib/radio-editorial.functions";
import { preparationOptions } from "@/lib/radio-preparation";
import { preparationInput, preparationLabel } from "@/lib/radio-editorial";
import { stationFor, timeLabel } from "@/lib/radio";
import { dailyMixDay } from "@/lib/daily-mix";
import { useRadio } from "./radio-context";
export function ListenNowPanel() {
  const r = useRadio(),
    qc = useQueryClient();
  const query = useSuspenseQuery({
    ...preparationOptions(),
    refetchInterval: (query) =>
      query.state.data?.runs.some(
        (run) =>
          run.state === "generating" || run.jobState === "queued" || run.jobState === "leased",
      )
        ? 30000
        : false,
  });
  const data = query.data;
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ["radio-account"] });
  }, [query.dataUpdatedAt, qc]);
  const [minutes, setMinutes] = useState(data.minutes);
  useEffect(() => {
    setMinutes(data.minutes);
  }, [data.minutes]);
  const save = useServerFn(savePreparationPreferences);
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["radio-preparation"] });
    },
  });
  const fresh = r.episodes.filter(
    (e) =>
      !e.publisher &&
      !e.sample &&
      e.audio &&
      e.createdAt &&
      dailyMixDay(new Date(e.createdAt)) === data.day &&
      !/^\d+-Minute Drive/.test(e.title),
  );
  return (
    <section className="listen-now" aria-label="Listen now">
      <div className="section-heading">
        <div>
          <div className="eyebrow">LESS CHOOSING. MORE LISTENING.</div>
          <h2>Listen now</h2>
          <p>Prepared for {data.day}. Play never adds to your manual queue.</p>
        </div>
        <button
          className="button-secondary"
          onClick={() => {
            r.refresh();
            void query.refetch();
          }}
        >
          Refresh readiness
        </button>
      </div>
      <button className="button-primary" onClick={r.resume}>
        {r.lastSource === "music" ? "Resume My Supermix" : "Resume listening"}
      </button>
      <div className="listen-now-grid">
        <article className="listen-now-card">
          <h3>Your prepared drives</h3>
          {data.minutes.map((n) => {
            const run = data.runs.find((run) => run.station_id === `drive:${n}:Daily Mix`);
            const episode = run && r.episodes.find((e) => e.id === run.id);
            return (
              <div className="readiness-row" key={n}>
                <div>
                  <strong>{n}-minute Daily Mix drive</strong>
                  <span>
                    {preparationLabel(run?.state ?? null, run?.hasAudio ?? false, run?.jobState)}
                  </span>
                  {run?.seconds ? (
                    <small>Actual listening time: {timeLabel(run.seconds / r.otherSpeed)}</small>
                  ) : (
                    <small>Target length; actual time appears after recording.</small>
                  )}
                </div>
                {episode?.audio && (
                  <button
                    className="button-primary"
                    aria-label={`Play prepared ${n}-minute drive`}
                    onClick={() => r.play(episode)}
                  >
                    Play
                  </button>
                )}
              </div>
            );
          })}
          <details className="preparation-settings">
            <summary>Choose automatic drive lengths</summary>
            <p>
              Prepared daily at 4 a.m. Eastern, with hourly recovery checks. Up to four lengths.
            </p>
            <div className="feedback-choices">
              {[10, 20, 30, 45, 60, 90].map((n) => (
                <label key={n}>
                  <input
                    type="checkbox"
                    checked={minutes.includes(n)}
                    disabled={!minutes.includes(n) && minutes.length >= 4}
                    onChange={(e) =>
                      setMinutes(
                        e.target.checked
                          ? [...minutes, n].sort((a, b) => a - b)
                          : minutes.filter((m) => m !== n),
                      )
                    }
                  />{" "}
                  {n} min
                </label>
              ))}
            </div>
            <button
              className="button-secondary"
              disabled={!minutes.length || mutation.isPending}
              onClick={() =>
                mutation.mutate({ data: { minutes: preparationInput.parse({ minutes }).minutes } })
              }
            >
              Save automatic lengths
            </button>
            <p role="status">
              {mutation.isError
                ? "Your choices couldn't be saved."
                : mutation.isSuccess
                  ? "Automatic lengths saved. Your queue is unchanged."
                  : ""}
            </p>
          </details>
        </article>
        <article className="listen-now-card">
          <h3>Continue Chapter Walk</h3>
          {data.books.length ? (
            data.books.map((book) => (
              <div className="readiness-row" key={book.book_slug}>
                <div>
                  <strong>
                    {book.book_slug.replace(/-/g, " ")} · Chapter {book.chapter_number}
                  </strong>
                  <span>
                    {book.mode === "deep" ? "Deep" : "Normal"} · {r.podcastSpeed}× · restarts this
                    chapter
                  </span>
                </div>
                <button
                  className="button-primary"
                  aria-label={`Continue ${book.book_slug} chapter ${book.chapter_number}`}
                  disabled={r.bookLoading}
                  onClick={() =>
                    r.startBook({
                      slug: book.book_slug,
                      mode: book.mode === "deep" ? "deep" : "normal",
                    })
                  }
                >
                  Continue
                </button>
              </div>
            ))
          ) : (
            <p>Choose a book to begin whole-chapter listening.</p>
          )}
          {r.bookError && <p role="alert">{r.bookError}</p>}
          <Link to="/stations/$stationId" params={{ stationId: "chapter" }}>
            Choose a book
          </Link>
        </article>
        <article className="listen-now-card">
          <h3>Your manual queue</h3>
          <p>
            {r.queue.length} recording{r.queue.length === 1 ? "" : "s"} you chose.
          </p>
          {r.queue[0] && (
            <>
              <strong>{r.queue[0].title}</strong>
              <button
                className="button-primary"
                onClick={() => {
                  const e = r.queue[0];
                  if (e) r.play(e);
                }}
              >
                Play first queued recording
              </button>
            </>
          )}
          <Link to="/queue">View your queue</Link>
        </article>
        <article className="listen-now-card">
          <h3>Fresh stations</h3>
          {fresh.slice(0, 4).map((e) => (
            <div className="readiness-row" key={e.id}>
              <div>
                <strong>{stationFor(e.stationId).name}</strong>
                <span>{timeLabel(e.duration)}</span>
              </div>
              <button
                className="button-secondary"
                aria-label={`Listen now to ${e.title}`}
                onClick={() => r.play(e)}
              >
                Play
              </button>
            </div>
          ))}
          {!fresh.length && <p>Today's recordings will appear here as they finish.</p>}
        </article>
      </div>
      <details className="preparation-status">
        <summary>Preparation and home PC status</summary>
        <p>
          {data.paused
            ? "Home PC preparation is paused in Settings."
            : data.workerLastSeen
              ? `Home PC last checked in: ${new Date(data.workerLastSeen).toLocaleString()}.`
              : "No home PC check-in yet."}{" "}
          <Link to="/settings">Open Settings</Link>
        </p>
        {data.runs
          .filter((run) => !run.station_id.startsWith("drive:"))
          .map((run) => (
            <div className="readiness-row" key={run.id}>
              <strong>{stationFor(run.station_id).name}</strong>
              <span>{preparationLabel(run.state, run.hasAudio, run.jobState)}</span>
            </div>
          ))}
        <p>
          Safe script failures retry up to three times. Uncertain AI results pause rather than risk
          duplicate generation; terminal recording failures require an explicit remake.
        </p>
      </details>
    </section>
  );
}
