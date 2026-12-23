"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ProductArt } from "./StoreScreens";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Exploded view: three stacked layers separate as the section scrolls through. */
export default function Layers() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const [top, mid, low] = gsap.utils.toArray<HTMLElement>("[data-layer]", root.current);
        const tl = gsap.timeline({
          scrollTrigger: { trigger: root.current, start: "top 70%", end: "center 40%", scrub: 0.8 },
        });
        tl.fromTo(top, { y: 70 }, { y: -40, ease: "none" }, 0)
          .fromTo(mid, { y: 20 }, { y: 0, ease: "none" }, 0)
          .fromTo(low, { y: -40 }, { y: 40, ease: "none" }, 0)
          .fromTo("[data-leader]", { scaleX: 0 }, { scaleX: 1, ease: "none", stagger: 0.1 }, 0);
      });
    },
    { scope: root },
  );

  const layer = "relative mx-auto w-[86%] rounded-2xl border border-iron-strong bg-panel shadow-[0_24px_40px_-30px_rgba(16,24,38,.55)]";

  return (
    <div ref={root} className="relative py-6" aria-label="Illustrative layers · not live customer data" role="img">
      <div className="space-y-5 [perspective:1200px]">
        <div data-layer className={`${layer} p-5`}>
          <Leader label="01 / Storefront" />
          <div className="flex items-center gap-4">
            <ProductArt kind="candle" className="h-14 w-14" />
            <div>
              <p className="font-display text-lg font-bold">WILLOW & WICK</p>
              <p className="text-ink-2">Made for little moments.</p>
              <p className="text-sm font-semibold text-link">Explore the collection</p>
            </div>
          </div>
        </div>
        <div data-layer className={`${layer} p-5`}>
          <Leader label="02 / Customer app" />
          <p className="text-xs font-semibold text-ink-3">WILLOW & WICK / DEMO</p>
          <p className="tabular font-display text-3xl font-bold">250 points</p>
          <p className="text-ink-2">Digital rewards</p>
        </div>
        <div data-layer className={`${layer} p-5`}>
          <Leader label="03 / Business tools" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs font-semibold text-ink-3">DEMO ORDERS</p>
              <p className="tabular font-display text-3xl font-bold">12</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-ink-3">DEMO REVENUE</p>
              <p className="tabular font-display text-3xl font-bold">£248</p>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-6 text-center text-sm text-ink-3">Illustrative layers · not live customer data</p>
    </div>
  );
}

function Leader({ label }: { label: string }) {
  return (
    <div className="pointer-events-none absolute top-5 right-full mr-0 hidden items-center lg:flex" aria-hidden>
      <span className="mr-3 whitespace-nowrap text-xs font-semibold text-ink-3">{label}</span>
      <span data-leader className="h-px w-16 origin-right bg-iron-strong" />
      <span className="node node-live" />
    </div>
  );
}
