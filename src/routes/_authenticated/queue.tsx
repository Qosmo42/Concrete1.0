import { createFileRoute, Link } from "@tanstack/react-router";
import { ListMusic, Play, Trash2, ArrowUp, ArrowDown, GripVertical, CheckCircle2, Download, LoaderCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { reconcileQueueDrop } from "@/lib/queue-drag";
import { reorderQueue } from "@/lib/podcast-player";
import { useRadio } from "@/components/radio-context";
import { radioHead, stationFor, timeLabel } from "@/lib/radio";
import { EpisodeAudioStatus } from "@/components/episode-audio-status";
export const Route = createFileRoute("/_authenticated/queue")({
  head: () => radioHead("Your queue"),
  component: Queue,
});
function Queue() {
  const r = useRadio();
  const [dragging, setDragging] = useState<string | null>(null);
  const [preview, setPreview] = useState<typeof r.queue | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const [announcement, setAnnouncement] = useState("");
  const drag = useRef<{ source: string; queue: typeof r.queue; ghost: HTMLElement; offsetX: number; offsetY: number } | null>(null);
  const shownQueue = preview ?? r.queue;
  function clearDrag() {
    drag.current?.ghost.remove();
    drag.current = null;
    setDragging(null);
    setPreview(null);
  }
  useEffect(() => () => { drag.current?.ghost.remove(); }, []);
  useLayoutEffect(() => {
    const prior = positions.current;
    positions.current = new Map();
    list.current?.querySelectorAll<HTMLElement>("[data-queue-id]").forEach(row => {
      const id = row.dataset["queueId"]!;
      const top = row.getBoundingClientRect().top;
      const old = prior.get(id);
      positions.current.set(id, top);
      if (old !== undefined && old !== top && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        row.animate?.([{ transform: `translateY(${old - top}px)` }, { transform: "translateY(0)" }], { duration: 160, easing: "ease-out" });
      }
    });
  }, [shownQueue]);
  function move(source: string, destination: string) {
    const q = reorderQueue(r.queue, source, destination);
    if (q !== r.queue) { r.setQueue(q); setAnnouncement(`Moved ${q.find(e => e.id === source)?.title} to position ${q.findIndex(e => e.id === source) + 1}.`); }
  }
  return (
    <main className="page-content">
      <div className="page-heading">
        <div className="eyebrow">GOOD LISTENS, LINED UP</div>
        <h1>Your queue</h1>
        <p>
          {r.queue.length} episodes ·{" "}
          {timeLabel(r.queue.reduce((n, e) => n + e.duration / r.speed, 0))} at {r.speed}× speed
        </p>
      </div>
      {r.queue.length ? (
        <>
          <div className="queue-toolbar">
            <button className="button-primary" onClick={() => r.queue[0] && r.play(r.queue[0])}>
              <Play size={16} fill="currentColor" />
              Play queue
            </button>
            <button className="button-secondary" onClick={() => r.setQueue([])}>
              Clear queue
            </button>
          </div>
          <p className="queue-drag-hint">Drag the grip to reorder, or use the up and down buttons. Your order is saved.</p>
          <p className="queue-drag-hint">Queued audio downloads automatically while this app is open. Played downloads expire after 7 days; clipped episodes are kept. Downloads stay on this browser and are cleared when you sign out.</p>
          <p className="sr-only" role="status">{announcement}</p>
          <div className="queue-list" ref={list}
                  onPointerMove={event => {
                    const active = drag.current; if (!active) return;
                    active.ghost.style.left = `${event.clientX - active.offsetX}px`;
                    active.ghost.style.top = `${event.clientY - active.offsetY}px`;
                    // The floating card never participates in hit testing.
                    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-queue-id]") ?? [])];
                    const destination = rows.find(row => {
                      const box = row.getBoundingClientRect();
                      const transform = getComputedStyle(row).transform;
                      const shift = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
                      return event.clientY >= box.top - shift && event.clientY <= box.bottom - shift;
                    })?.dataset["queueId"];
                    if (destination && destination !== active.source) {
                      active.queue = reorderQueue(active.queue, active.source, destination);
                      setPreview(active.queue);
                    }
                    if (event.clientY < 90) window.scrollBy(0, -18);
                    else if (event.clientY > window.innerHeight - 140) window.scrollBy(0, 18);
                  }}
                  onPointerUp={event => {
                    const active = drag.current;
                    if (active) {
                      // Apply the chosen position to the latest queue, retaining external changes.
                      const position = active.queue.findIndex(item => item.id === active.source);
                      const q = reconcileQueueDrop(r.queue, active.source, position);
                      if (q !== r.queue) { r.setQueue(q); setAnnouncement(`Moved ${q.find(item => item.id === active.source)?.title} to position ${q.findIndex(item => item.id === active.source) + 1}.`); }
                    }
                    clearDrag();
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  }}
                  onPointerCancel={clearDrag} onLostPointerCapture={clearDrag}>
            {shownQueue.map((e, i) => (
              <article
                className={r.current?.id === e.id ? "queue-row is-current" : "queue-row"}
                key={e.id}
                data-queue-id={e.id}
                data-dragging={dragging === e.id || undefined}
              >
                <button className="queue-drag-handle" aria-label={`Drag to reorder ${e.title}`}
                  onKeyDown={event => { if (event.key === "Escape") clearDrag(); }}
                  onPointerDown={event => {
                    if (event.button !== 0 || drag.current) return;
                    const row = event.currentTarget.closest<HTMLElement>("[data-queue-id]");
                    if (!row) return;
                    const box = row.getBoundingClientRect(), ghost = row.cloneNode(true) as HTMLElement;
                    ghost.removeAttribute("data-queue-id"); ghost.removeAttribute("data-dragging");
                    ghost.classList.add("queue-drag-ghost"); ghost.setAttribute("aria-hidden", "true");
                    ghost.inert = true;
                    Object.assign(ghost.style, { width: `${box.width}px`, left: `${box.left}px`, top: `${box.top}px` });
                    document.body.append(ghost);
                    drag.current = { source: e.id, queue: [...r.queue], ghost, offsetX: event.clientX - box.left, offsetY: event.clientY - box.top };
                    setPreview([...r.queue]); setDragging(e.id);
                    list.current?.setPointerCapture(event.pointerId);
                  }}
><GripVertical size={20} /></button>
                <span className="queue-number">{i + 1}</span>
                <img src={e.artwork ?? stationFor(e.stationId).art} width={48} height={48} alt="" loading="lazy" />
                <div>
                  <span className={`eyebrow tone-${stationFor(e.stationId).accent}`}>
                    {e.publisher ?? stationFor(e.stationId).name}
                  </span>
                  <h3>{e.title}</h3>
                  {e.audioStatus !== "ready" && <EpisodeAudioStatus episode={e} />}
                  <div className="queue-metadata">
                    <span className="queue-duration">{e.duration ? timeLabel(e.duration) : "—"}</span>
                    <span>{(() => {
                      const value = e.publishedAt ?? (e.publisher ? undefined : e.createdAt);
                      const date = value ? new Date(value) : null;
                      return date && Number.isFinite(date.getTime())
                        ? <time dateTime={value}>{date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time>
                        : "Date unavailable";
                    })()}</span>
                    {e.audio && <span className={`queue-download ${r.downloads[e.id] === "saved" ? "is-downloaded" : ""}`} role="img" aria-label={downloadLabel(r.downloads[e.id])} title={downloadLabel(r.downloads[e.id])}>
                      {r.downloads[e.id] === "downloading" ? <LoaderCircle className="download-spinning" size={17} /> : <Download size={17} fill={r.downloads[e.id] === "saved" ? "currentColor" : "none"} />}
                    </span>}
                  </div>
                </div>
                <div className="queue-row-actions">
                  <button
                    aria-label={`Move ${e.title} up`}
                    disabled={i === 0}
                    onClick={() => {
                      if (r.queue[i - 1]) move(e.id, r.queue[i - 1]!.id);
                    }}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    aria-label={`Move ${e.title} down`}
                    disabled={i === r.queue.length - 1}
                    onClick={() => {
                      if (r.queue[i + 1]) move(e.id, r.queue[i + 1]!.id);
                    }}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button aria-label={`Play ${e.title}`} onClick={() => r.play(e)}>
                    <Play size={18} />
                  </button>
                  <button aria-label={`Mark ${e.title} as listened`} title="Mark as listened" onClick={() => r.markListened(e)}>
                    <CheckCircle2 size={17} />
                  </button>
                  <button
                    aria-label={`Remove ${e.title}`}
                    onClick={() => r.setQueue(r.queue.filter((x) => x.id !== e.id))}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-state">
          <ListMusic size={36} />
          <h2>A little space for your next good listen</h2>
          <p>Build a drive from Home or add episodes from your library.</p>
          <Link to="/" className="button-primary">
            Build My Drive
          </Link>
        </div>
      )}
      {r.recent.length > 0 && (
        <section className="settings-panel" aria-labelledby="recent-heading">
          <h2 id="recent-heading">Recently listened</h2>
          <div className="queue-list">
            {r.recent.map((e) => (
              <article className="queue-row" key={e.id}>
                <span />
                <span />
                <img src={e.artwork ?? stationFor(e.stationId).art} width={48} height={48} alt="" loading="lazy" />
                <div>
                  <span className={`eyebrow tone-${stationFor(e.stationId).accent}`}>{e.publisher ?? stationFor(e.stationId).name}</span>
                  <h3>{e.title}</h3>
                  <p>{e.duration ? timeLabel(e.duration) : "Duration on playback"}</p>
                </div>
                <div className="queue-row-actions">
                  <button aria-label={`Play ${e.title} again`} onClick={() => r.play(e)}><Play size={18} /></button>
                  <button aria-label={`Add ${e.title} back to queue`} onClick={() => r.addToQueue(e)}><ListMusic size={17} /></button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function downloadLabel(status: string | undefined) {
  return status === "saved" ? "Downloaded on this device" : status === "downloading" ? "Downloading audio" : status === "streaming" ? "Streaming only — download unavailable or storage full" : status === "expired" ? "Played download removed — streaming available" : "Not downloaded on this device";
}
