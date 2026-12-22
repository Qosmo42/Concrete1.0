"use client";

import { useEffect, useRef } from "react";
import type { Decision } from "@/lib/types";
import type { ReplayControls } from "@/lib/useReplay";
import { STATE_META } from "@/lib/format";

interface TimelineStripProps {
  ticks: Decision[];
  index: number;
  labels: string[];
  canReplay: boolean;
  replay: ReplayControls;
  onSelect: (index: number) => void;
  onTogglePlay: () => void;
  onSpeedToggle: () => void;
  onRestart: () => void;
}

/**
 * Tappable tick strip. Scrubbing jumps to that tick; for REPLAY / SIMULATED
 * timelines it is paired with play/pause and a 1× / 4× speed toggle.
 */
export function TimelineStrip({
  ticks,
  index,
  labels,
  canReplay,
  replay,
  onSelect,
  onTogglePlay,
  onSpeedToggle,
  onRestart,
}: TimelineStripProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const active = Math.max(0, Math.min(index, ticks.length - 1));
  const activeLabel = labels[active];
  const activeMeta = STATE_META[ticks[active]?.state ?? "UNKNOWN"] ?? STATE_META.UNKNOWN;

  // Keep the active tick centred in the strip without scrolling the page.
  useEffect(() => {
    const strip = stripRef.current;
    const button = activeRef.current;
    if (!strip || !button) return;
    const target = button.offsetLeft - strip.clientWidth / 2 + button.clientWidth / 2;
    const reduce =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: Math.max(0, target), behavior: reduce ? "auto" : "smooth" });
  }, [active]);

  let statusLine: string;
  if (!canReplay) {
    statusLine = ticks.length > 1 ? "Tap any tick to inspect that decision." : "Latest decision.";
  } else if (replay.playing) {
    statusLine = `Playing at ${replay.speed}× — tap any tick to jump.`;
  } else if (replay.atEnd) {
    statusLine = "End of replay — press play to watch it again.";
  } else {
    statusLine = "Paused — press play or tap any tick.";
  }

  return (
    <section className="card timeline-card" aria-labelledby="timeline-title">
      <div className="timeline-card__head">
        <div className="timeline-card__titles">
          <h2 id="timeline-title" className="card__title">
            {canReplay ? "Replay timeline" : "Decision timeline"}
          </h2>
          <p className="card__sub">
            {ticks.length > 1 ? `Tick ${active + 1} of ${ticks.length}` : "1 tick"}
            {activeLabel ? ` · ${activeLabel} IST` : ""} · {activeMeta.word}
          </p>
        </div>

        {canReplay && (
          <div className="replay-controls" role="group" aria-label="Replay controls">
            <button
              type="button"
              className="control-button control-button--primary"
              onClick={onTogglePlay}
              aria-label={replay.playing ? "Pause replay" : replay.atEnd ? "Replay from the start" : "Play replay"}
            >
              <span aria-hidden="true">{replay.playing ? "❚❚" : replay.atEnd ? "↺" : "▶"}</span>
              <span>{replay.playing ? "Pause" : replay.atEnd ? "Again" : "Play"}</span>
            </button>
            <button
              type="button"
              className="control-button"
              onClick={onSpeedToggle}
              aria-label={`Replay speed ${replay.speed}x — switch to ${replay.speed === 1 ? 4 : 1}x`}
            >
              {replay.speed}×
            </button>
            <button
              type="button"
              className="control-button control-button--icon"
              onClick={onRestart}
              aria-label="Restart replay from tick 1"
              disabled={ticks.length < 2}
            >
              <span aria-hidden="true">↺</span>
            </button>
          </div>
        )}
      </div>

      <div className="timeline-strip" ref={stripRef} role="group" aria-label="Timeline ticks">
        {ticks.map((tick, tickIndex) => {
          const meta = STATE_META[tick.state] ?? STATE_META.UNKNOWN;
          const isActive = tickIndex === active;
          const time = labels[tickIndex] ?? `#${tickIndex + 1}`;
          return (
            <button
              key={tickIndex}
              ref={isActive ? activeRef : undefined}
              type="button"
              className={`tick tone-${meta.tone}${isActive ? " tick--active" : ""}${
                tickIndex > active ? " tick--future" : ""
              }`}
              onClick={() => onSelect(tickIndex)}
              aria-current={isActive ? "true" : undefined}
              aria-label={`Tick ${tickIndex + 1} of ${ticks.length}: ${meta.word}, ${meta.headline}, ${time} IST`}
            >
              <span className="tick__dot" aria-hidden="true">
                {meta.icon}
              </span>
              <span className="tick__time">{time}</span>
              <span className="tick__word">{meta.word}</span>
            </button>
          );
        })}
      </div>

      <p className="card__foot">{statusLine}</p>
    </section>
  );
}
