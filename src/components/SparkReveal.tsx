"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ProductArt } from "./StoreScreens";


gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Blueprint to finished design. Scroll scrubs the reveal; the slider takes over by hand. */
export default function SparkReveal() {
  const root = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const follow = useRef(true);
  const [following, setFollowing] = useState(true);

  const apply = (p: number) => {
    const pct = Math.round(p * 100);
    root.current?.style.setProperty("--reveal", `${100 - pct}%`);
    if (range.current) range.current.value = String(pct);
    if (label.current) label.current.textContent = `${pct}%`;
  };

  useGSAP(
    () => {
      apply(0.08);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        ScrollTrigger.create({
          trigger: root.current!.querySelector("[data-frame]"),
          start: "top 75%",
          end: "bottom 35%",
          scrub: 0.6,
          onUpdate: (self) => follow.current && apply(0.08 + self.progress * 0.92),
        });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => apply(0.5));
    },
    { scope: root },
  );

  return (
    <div ref={root} style={{ ["--reveal" as string]: "92%" }}>
      <div data-frame className="device relative aspect-[16/10] w-full select-none">
        {/* Blueprint layer */}
        <div className="blueprint absolute inset-0 p-[5%] text-[#2a4fd0]">
          <div className="flex items-center justify-between border-b border-dashed border-[#2a4fd0]/50 pb-3">
            <span className="rounded border border-dashed border-[#2a4fd0] px-2 py-1 text-xs font-semibold">BRAND / LOGO</span>
            <span className="rounded border border-dashed border-[#2a4fd0] px-2 py-1 text-xs font-semibold">MENU / NAVIGATION</span>
          </div>
          <div className="mt-[6%] grid h-[62%] grid-cols-2 gap-[5%]">
            <div className="flex flex-col justify-center gap-3">
              <span className="h-4 w-3/4 rounded bg-[#2a4fd0]/20" />
              <span className="h-4 w-2/3 rounded bg-[#2a4fd0]/20" />
              <span className="h-3 w-1/2 rounded bg-[#2a4fd0]/12" />
              <span className="mt-3 w-fit rounded-full border border-dashed border-[#2a4fd0] px-3 py-1.5 text-xs font-semibold">PRIMARY ACTION</span>
            </div>
            <div className="grid place-items-center rounded-xl border border-dashed border-[#2a4fd0] text-xs font-semibold">
              PRODUCT IMAGE
            </div>
          </div>
          <span className="absolute bottom-4 left-[5%] text-xs font-semibold">01 / BLUEPRINT</span>
        </div>

        {/* Finished layer, revealed from the left */}
        <div
          className="absolute inset-0 bg-[#fbf7f1] p-[5%]"
          style={{ clipPath: "inset(0 var(--reveal) 0 0)" }}
          aria-hidden
        >
          <div className="flex items-center justify-between border-b border-[#e7dfd3] pb-3 text-sm">
            <span className="font-display text-xl font-bold tracking-tight">willow & wick</span>
            <span className="hidden gap-5 font-medium text-ink-2 sm:flex">
              <span>COLLECTION</span>
              <span>ABOUT</span>
              <span>♡</span>
            </span>
          </div>
          <div className="mt-[6%] grid h-[62%] grid-cols-2 gap-[5%]">
            <div className="flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wide text-ink-3">THE LITTLE THINGS</p>
              <p className="mt-2 font-display text-[clamp(1.2rem,3.2vw,2.6rem)] font-bold leading-[0.98] tracking-tight">
                Make everyday moments matter.
              </p>
              <span className="mt-4 w-fit rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white">
                Explore the collection ↗
              </span>
            </div>
            <div className="grid place-items-center rounded-xl bg-[#f3e3cf]">
              <ProductArt kind="candle" className="h-1/2 w-1/2" />
            </div>
          </div>
          <span className="absolute bottom-4 left-[5%] text-xs font-semibold text-ink-3">02 / FINISHED DESIGN</span>
        </div>

        {/* Seam */}
        <div
          className="pointer-events-none absolute inset-y-0 w-px bg-ink"
          style={{ left: "calc(100% - var(--reveal))" }}
          aria-hidden
        >
          <span className="absolute top-1/2 left-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-ink bg-panel text-sm">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 7 4 12l5 5M15 7l5 5-5 5" /></svg>
          </span>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-4">
        <label htmlFor="reveal" className="text-sm font-semibold">
          Reveal the finished design
        </label>
        <input
          ref={range}
          id="reveal"
          type="range"
          min={0}
          max={100}
          defaultValue={8}
          onInput={(e) => {
            follow.current = false;
            setFollowing(false);
            apply(Number((e.target as HTMLInputElement).value) / 100);
          }}
          className="h-2 min-w-40 flex-1 cursor-pointer accent-[#3a68f0]"
        />
        <span ref={label} className="tabular w-12 text-right text-sm font-semibold" aria-hidden>
          8%
        </span>
        <button
          type="button"
          className="btn btn-secondary min-h-10 py-1.5 text-sm"
          aria-pressed={following}
          onClick={() => {
            follow.current = true;
            setFollowing(true);
            ScrollTrigger.refresh();
          }}
        >
          Follow scroll
        </button>
      </div>
    </div>
  );
}
