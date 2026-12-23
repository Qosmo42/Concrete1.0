"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

const STAGES = [
  { k: "Start", no: "01 · Start", t: "Small business", d: "Launch with the website, shop, booking or management tools you actually need. Start with a clearly defined package and sensible hosting.", chapter: "Your first digital home." },
  { k: "Expand", no: "02 · Expand", t: "Growing business", d: "As visitors, orders, products and staff increase, we can review capacity, optimise performance and add more storage or features.", chapter: "Room to grow." },
  { k: "Scale", no: "03 · Scale", t: "High-volume business", d: "Where demand warrants it, we can plan a move to more powerful database or processing infrastructure while retaining your brand and customer experience where practical.", chapter: "Built for demand." },
  { k: "Evolve", no: "04 · Evolve", t: "Multi-location & enterprise", d: "More complex operations can be individually specified, with suitable infrastructure, integrations, performance testing and a tailored support agreement.", chapter: "Tailored at scale." },
];

/** Four stages on one beam. "Play journey" walks them; any click takes over. */
export default function Growth() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduce = useReducedMotion();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setI((v) => {
        if (v >= STAGES.length - 1) {
          setPlaying(false);
          return v;
        }
        return v + 1;
      });
    }, 2600);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing]);

  const s = STAGES[i];
  return (
    <div className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="font-semibold text-ink-2">Your digital ecosystem</span>
        <span className="tabular text-ink-3">0{i + 1} / 04 · The next chapter</span>
      </div>

      <div className="relative mt-8">
        <div className="absolute inset-x-[12.5%] top-[1.2rem] h-px bg-iron-strong" aria-hidden />
        <motion.div
          className="absolute left-[12.5%] top-[1.2rem] h-[2px] origin-left"
          style={{ background: "var(--grad)", width: "75%" }}
          animate={{ scaleX: i / 3 }}
          transition={reduce ? { duration: 0 } : { duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        />
        <ol className="relative grid grid-cols-4">
          {STAGES.map((x, k) => (
            <li key={x.k} className="flex flex-col items-center">
              <button
                type="button"
                aria-pressed={k === i}
                onClick={() => {
                  setPlaying(false);
                  setI(k);
                }}
                className="group flex flex-col items-center gap-2 rounded-lg"
              >
                <span
                  className={`tabular grid h-10 w-10 place-items-center rounded-full border-[1.5px] font-display text-sm font-bold transition-colors ${
                    k <= i ? "border-ink bg-ink text-white" : "border-iron-strong bg-panel text-ink-2 group-hover:border-ink"
                  }`}
                >
                  0{k + 1}
                </span>
                <span className={`text-sm font-semibold ${k === i ? "text-ink" : "text-ink-3"}`}>{x.k}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={i}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            aria-live="polite"
          >
            <p className="font-display text-2xl font-semibold tracking-tight text-ink-3">{s.chapter}</p>
            <p className="mt-4 text-sm font-semibold text-ink-3">{s.no}</p>
            <h3 className="display-sm mt-1">{s.t}</h3>
            <p className="copy mt-3">{s.d}</p>
          </motion.div>
        </AnimatePresence>
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={playing}
          onClick={() => {
            if (!playing && i === STAGES.length - 1) setI(0);
            setPlaying((p) => !p);
          }}
        >
          {playing ? "Pause journey" : "Play journey"}
        </button>
      </div>
    </div>
  );
}
