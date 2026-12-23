"use client";

import { useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Storefront, Rewards, Checkout, Overview } from "./StoreScreens";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const CHAPTERS = [
  {
    no: "01 / Discover",
    title: ["Make the first", "click count."],
    text: "A fast, mobile-friendly website that shows what makes you different.",
    chips: ["Websites", "Online shops", "Product discovery"],
    screen: "Storefront",
  },
  {
    no: "02 / Connect",
    title: ["Stay in their", "pocket."],
    text: "A branded app with offers and rewards that bring customers back.",
    chips: ["Mobile apps", "Rewards concepts", "Opt-in offers"],
    screen: "Customer app",
  },
  {
    no: "03 / Convert",
    title: ["Turn interest", "into action."],
    text: "Place the sample order. It appears on the dashboard next. Real payments are set up per project.",
    chips: ["Orders", "Bookings", "Checkout handoff"],
    screen: "Checkout",
  },
  {
    no: "04 / Manage",
    title: ["Less admin.", "More clarity."],
    text: "Orders, stock and bookings in one dashboard. Your sample order is here.",
    chips: ["Business tools", "Inventory", "Management dashboards"],
    screen: "Dashboard",
  },
];

export default function Journey() {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [ordered, setOrdered] = useState(false);
  const reduce = useReducedMotion();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px)", () => {
        const stage = root.current!.querySelector<HTMLElement>("[data-stage]")!;
        const col = root.current!.querySelector<HTMLElement>("[data-chapters]")!;
        ScrollTrigger.create({
          trigger: col,
          start: "top top+=112",
          end: () => `bottom top+=${112 + stage.offsetHeight}`,
          pin: stage,
          pinSpacing: false,
        });
        root.current!.querySelectorAll<HTMLElement>("[data-chapter]").forEach((ch, i) => {
          ScrollTrigger.create({
            trigger: ch,
            start: "top 55%",
            end: "bottom 55%",
            onToggle: (self) => self.isActive && setActive(i),
          });
        });
      });
    },
    { scope: root },
  );

  const goTo = (i: number) => {
    setActive(i);
    const el = root.current?.querySelector<HTMLElement>(`[data-chapter="${i}"]`);
    if (!el) return;
    if (window.__lenis) window.__lenis.scrollTo(el, { offset: -140 });
    else el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const screen = (i: number): ReactNode => {
    switch (i) {
      case 0:
        return <Storefront />;
      case 1:
        return <Rewards />;
      case 2:
        return <Checkout ordered={ordered} onOrder={() => setOrdered(true)} />;
      default:
        return <Overview ordered={ordered} onReset={() => setOrdered(false)} />;
    }
  };

  return (
    <div ref={root} className="grid gap-10 lg:grid-cols-12 lg:gap-6">
      <div data-chapters className="lg:col-span-6">
        {CHAPTERS.map((c, i) => (
          <article
            key={c.no}
            data-chapter={i}
            className="flex min-h-0 flex-col justify-center border-t border-iron py-12 lg:min-h-[78vh] lg:py-0"
          >
            <p className="flex items-center gap-3 text-sm font-semibold text-ink-3">
              <span className={`node ${active === i ? "node-live" : ""}`} aria-hidden />
              {c.no}
            </p>
            <h3 className="display-md mt-4">
              {c.title[0]}
              <br />
              <span className="accent-ink">{c.title[1]}</span>
            </h3>
            <p className="copy mt-4 max-w-[46ch]">{c.text}</p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {c.chips.map((t) => (
                <li key={t} className="chip">
                  {t}
                </li>
              ))}
            </ul>
            {/* Inline screen on small screens: no pinning, the stage follows each chapter. */}
            <div className="device mt-8 aspect-[4/5] max-w-sm lg:hidden">{screen(i)}</div>
          </article>
        ))}
      </div>

      <div className="hidden lg:col-span-5 lg:col-start-8 lg:block">
        <div data-stage className="relative">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-semibold text-ink-2">Interactive concept</span>
            <span className="tabular text-ink-3">
              0{active + 1} / {CHAPTERS[active].screen}
            </span>
          </div>
          <div className="device relative aspect-[4/5] w-full">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={active}
                className="absolute inset-0"
                initial={reduce ? false : { opacity: 0, y: 18, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={reduce ? undefined : { opacity: 0, y: -12, filter: "blur(4px)", transition: { duration: 0.18 } }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              >
                {screen(active)}
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mt-4 flex items-center justify-between gap-4">
            <p className="text-sm text-ink-3">Scroll or pick a step</p>
            <div className="seg" role="group" aria-label="Chapters">
              {CHAPTERS.map((c, i) => (
                <button
                  key={c.no}
                  type="button"
                  aria-pressed={active === i}
                  aria-label={c.no}
                  onClick={() => goTo(i)}
                  className="tabular !min-h-10 !px-3.5"
                >
                  0{i + 1}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
