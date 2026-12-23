"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { A } from "./ui";
import { ArrowUpRight } from "./icons";

export type PreviewView = { tab: string; caption: string; image?: string; alt?: string; body?: ReactNode };

/** The hanging preview panel used in page heroes: a few views, one at a time. */
export default function Preview({
  label,
  views,
  cta,
  steps,
}: {
  label: string;
  views: PreviewView[];
  cta: { label: string; to: string };
  steps?: string[];
}) {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  const v = views[i];
  return (
    <div className="sign" data-hang>
      <div className="sign-board panel p-4 sm:p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2 font-semibold text-ink-2">
            <span className="node node-live" aria-hidden /> {label}
          </span>
          <span className="text-ink-3">Interactive preview</span>
        </div>
        <div className="relative mt-4 aspect-[5/4] overflow-hidden rounded-2xl border border-iron bg-ground">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={i}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              {v.image ? (
                <Image src={v.image} alt={v.alt ?? ""} fill sizes="(min-width:1024px) 480px, 90vw" className="object-cover object-top" priority={i === 0} />
              ) : (
                v.body
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        {steps && (
          <ol className="mt-3 grid grid-cols-3 gap-2">
            {steps.map((s, k) => (
              <li key={s} className="rounded-xl border border-iron bg-ground px-3 py-2">
                <span className="tabular block font-display text-lg font-bold">0{k + 1}</span>
                <span className="text-sm text-ink-2">{s}</span>
              </li>
            ))}
          </ol>
        )}
        <div className="seg mt-3" role="group" aria-label="Preview">
          {views.map((x, k) => (
            <button key={x.tab} type="button" aria-pressed={k === i} onClick={() => setI(k)} className="flex-1">
              {x.tab}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-ink-3" aria-live="polite">
          {v.caption}
        </p>
        <A to={cta.to} className="textlink mt-2 text-sm">
          {cta.label} <ArrowUpRight size={15} />
        </A>
      </div>
    </div>
  );
}
