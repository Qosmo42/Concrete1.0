"use client";

/**
 * Intro — the loading indicator *is* the story. No percentage, no bar.
 *
 * Phase 1 · CSS only, runs from the very first paint (before any JS arrives):
 *   corner circles swell, two bottles are sketched in the air, tilt, drop and land,
 *   glass appears and the scent starts to trickle in.
 * Phase 2 · once React hydrates, JS takes the liquid over from wherever CSS left it and
 *   lets it rise with real readiness (fonts + first hero bottle + window load), like a
 *   progress bar: it creeps while waiting and only reaches the top when the page is ready.
 * Phase 3 · GSAP story: caps drop on, the bottles lean, clink and wobble, merge into one,
 *   HADANA pops on, then the whole screen collapses into the logo and the hero appears.
 *
 * Perf: no React state per frame (the liquid is written straight to style), SVG only,
 * runs once per session, skipped for reduced motion.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { scallop } from "./scallop";

declare global {
  interface Window { __hdIntroDone?: boolean; __hdLoaderRan?: boolean }
}

const KEY = "hd-intro-seen";
const WORD = "HADANA";
const BUILD_MS = 2600;   // the sketch/drop phase always plays this long (from navigation start)
const SAFETY_MS = 7000;  // never wait longer than this for "ready"
const DROP_A = 150, DROP_B = 172; // liquid travel (user units) inside each bottle

export function announceIntro() {
  if (window.__hdIntroDone) return;
  window.__hdIntroDone = true;
  window.dispatchEvent(new Event("hd:intro"));
}

const INK_A = "#1f5c4f"; // emerald bottle
const INK_B = "#9a7440"; // gold bottle
const LIQ_A = "#e6b665"; // amber scent
const LIQ_B = "#a9d2c1"; // green-tea scent

/** A wavy liquid sheet a little wider than the bottle; CSS slides it sideways forever. */
function Wave({ x, y, fill }: { x: number; y: number; fill: string }) {
  let d = `M${x} ${y}`;
  for (let i = 0; i < 4; i++) d += " q10 -7 20 0 t20 0";
  d += ` V${y + 200} H${x} Z`;
  return <path className="wave" d={d} fill={fill} />;
}

export default function Loader() {
  const [gone, setGone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const story = useRef<gsap.core.Timeline | null>(null);
  const begin = useRef<() => void>(() => {});
  const blobs = useMemo(() => [scallop(100, 100, 86, 6, 14), scallop(100, 100, 86, 6, 11), scallop(100, 100, 86, 7, 9)], []);

  useEffect(() => {
    // skip when already seen, or when the story already ran once in this tab (you left mid-story
    // and came back: the page was kept alive hidden, so don't replay the intro from scratch)
    if (document.documentElement.classList.contains("hd-skip-intro") || window.__hdLoaderRan) {
      const id = requestAnimationFrame(() => { setGone(true); announceIntro(); });
      return () => cancelAnimationFrame(id);
    }
    // Next 16 keeps this page alive in a hidden <Activity> after you leave it; coming back re-runs
    // this effect with the loader already gone (root is null). Just let the hero play again.
    const el = root.current;
    if (!el) { announceIntro(); return; }
    window.__hdLoaderRan = true;
    const q = gsap.utils.selector(el);
    const liqA = el.querySelector<SVGGElement>(".liq-a")!, liqB = el.querySelector<SVGGElement>(".liq-b")!;

    // ---- readiness: what the liquid is really waiting for
    let ready = false;
    // the real hero LCP image (next/image URL), not a second copy of it
    const art = document.querySelector<HTMLImageElement>(".hd-bottle img");
    const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise<void>((r) => window.addEventListener("load", () => r(), { once: true }));
    Promise.all([document.fonts?.ready, art?.decode().catch(() => {}), loaded]).then(() => { ready = true; });
    const safety = setTimeout(() => { ready = true; }, Math.max(0, SAFETY_MS - performance.now()));

    // ---- hand-over: read where the CSS trickle is, then drive it from JS
    const ty = new DOMMatrixReadOnly(getComputedStyle(liqA).transform).m42;
    let level = Math.min(0.95, Math.max(0, 1 - ty / DROP_A));
    el.classList.add("is-live"); // stops the CSS liquid animation (inline style now wins)
    const paint = () => {
      liqA.style.transform = `translateY(${((1 - level) * DROP_A).toFixed(2)}px)`;
      liqB.style.transform = `translateY(${((1 - level) * DROP_B).toFixed(2)}px)`;
    };
    paint();

    let raf = 0, last = performance.now(), started = false;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (now > 1300) {
        // creeps toward 90% while waiting; fills steadily (never instantly) once ready
        level = ready ? Math.min(1, level + 0.55 * dt) : level + (0.9 - level) * 0.45 * dt;
        paint();
      }
      if (level >= 1 && now >= BUILD_MS) { begin.current(); return; }
      raf = requestAnimationFrame(loop);
    };

    // ---- the story (built lazily so a slow load never has a half-played timeline)
    const ctx = gsap.context(() => {});
    begin.current = () => {
      if (started) return;
      started = true;
      cancelAnimationFrame(raf);
      level = 1; paint();
      ctx.add(() => {
        el.classList.add("is-story"); // CSS entrance animations off; their end state is the base style
        gsap.set(q(".bot-a"), { svgOrigin: "230 330" });
        gsap.set(q(".bot-b"), { svgOrigin: "370 330" });
        gsap.set(q(".spark line"), { svgOrigin: "300 112" });

        const logo = document.querySelector(".hd-logo")?.getBoundingClientRect();
        const lx = logo ? logo.left + logo.width / 2 : 48, ly = logo ? logo.top + logo.height / 2 : 44;
        const R = Math.hypot(Math.max(lx, innerWidth - lx), Math.max(ly, innerHeight - ly)) + 40;

        const t = gsap.timeline({ defaults: { ease: "power3.out" } });
        story.current = t;
        t.timeScale(1.5);
        const A = q(".bot-a"), B = q(".bot-b");
        // pivots: bottom-centre for squash, outer corners for the lean-away, inner corners for the clink
        const mid = (tt: number) => t.set(A, { svgOrigin: "230 330" }, tt).set(B, { svgOrigin: "370 330" }, tt);
        const outer = (tt: number) => t.set(A, { svgOrigin: "175 330" }, tt).set(B, { svgOrigin: "418 330" }, tt);
        const inner = (tt: number) => t.set(A, { svgOrigin: "285 330" }, tt).set(B, { svgOrigin: "322 330" }, tt);
        const squash = (tt: number, k: number) => {
          mid(tt);
          t.to([A, B], { scaleX: 1 + k * 0.6, scaleY: 1 - k, duration: 0.18, ease: "sine.inOut" }, tt)
            .to([A, B], { scaleX: 1, scaleY: 1, duration: 0.28, ease: "power2.out" }, tt + 0.18);
        };
        t
          // caps drop on, bottles flinch under them
          .set(q(".cap"), { opacity: 1 }, 0)
          .from(q(".cap"), { y: -40, duration: 0.45, ease: "power3.out", stagger: 0.1 }, 0)
          .to(q(".hl"), { opacity: 1, duration: 0.4 }, 0.3);
        squash(0.32, 0.05);
        // one lean away — weight on the outer corner, inner corner lifts
        outer(0.75);
        t.to(A, { rotation: -12, duration: 0.34, ease: "sine.inOut" }, 0.75)
          .to(B, { rotation: 12, duration: 0.34, ease: "sine.inOut" }, 0.75)
          .to([A, B], { rotation: 0, duration: 0.2, ease: "power2.in" }, 1.09);
        // whip over onto the inner corners and clink at the tops
        inner(1.29);
        t.to(A, { rotation: 11, duration: 0.18, ease: "power3.in" }, 1.29)
          .to(B, { rotation: -11, duration: 0.18, ease: "power3.in" }, 1.29)
          .fromTo(q(".spark line"), { scale: 0, opacity: 1 }, { scale: 1, duration: 0.2, ease: "power2.out" }, 1.47)
          .to(q(".spark line"), { opacity: 0, duration: 0.25 }, 1.62)
          // impact: knocked back a touch and upright, a beat of stillness (~250ms)
          .to(A, { rotation: 0, x: -8, duration: 0.3, ease: "power2.out" }, 1.47)
          .to(B, { rotation: 0, x: 8, duration: 0.3, ease: "power2.out" }, 1.47);
        // then squash and slide together into one
        mid(2.05);
        t.to(B, { x: -70, scaleX: 0.7, scaleY: 1.04, opacity: 0, duration: 0.45, ease: "power3.inOut" }, 2.05)
          .to(A, { x: 70, scaleX: 1.2, scaleY: 0.9, duration: 0.45, ease: "power3.inOut" }, 2.05)
          .to(A, { scaleX: 1.12, scaleY: 1.12, duration: 0.3, ease: "power2.out" }, 2.5)
          .to(q(".shadow-b"), { opacity: 0, duration: 0.3 }, 2.05)
          .to(q(".shadow-a"), { x: 70, scaleX: 1.12, svgOrigin: "230 336", duration: 0.45, ease: "power3.inOut" }, 2.05)
          // letters spill out of the neck one by one and bounce into place
          .fromTo(q(".letter"), { y: "-160%", opacity: 0, scale: 0.9 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: "power3.out", stagger: 0.08 }, 2.6);
        t.addLabel("exit", 3.8)
          // everything collapses into the logo
          .to(q(".blob"), { scale: 0, duration: 0.4, ease: "power2.in", stagger: 0.03 }, "exit")
          .add(() => {
            const s = q(".scene")[0] as HTMLElement, r = s.getBoundingClientRect();
            gsap.to(s, { x: lx - (r.left + r.width / 2), y: ly - (r.top + r.height / 2), scale: 0.1, duration: 1, ease: "power3.inOut" });
          }, "exit")
          .fromTo(el, { clipPath: `circle(${R}px at ${lx}px ${ly}px)` }, { clipPath: `circle(0px at ${lx}px ${ly}px)`, duration: 1.05, ease: "power3.inOut" }, "exit+=0.05")
          .call(() => { try { sessionStorage.setItem(KEY, "1"); } catch {} announceIntro(); }, undefined, "exit+=0.35")
          .call(() => setGone(true), undefined, "exit+=1.15");
      });
    };

    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); clearTimeout(safety); ctx.revert(); };
  }, []);


  if (gone) return null;

  return (
    <div ref={root} className="hd-loader" role="status" aria-live="polite" aria-label="Loading Hadana Store">
      {/* bottom-corner circle clusters — small, a different tint from the screen */}
      {(["l", "r"] as const).map((side) => (
        <div key={side} className={`corner ${side}`} aria-hidden>
          {blobs.map((d, i) => <svg key={i} className={`blob b${i}`} viewBox="0 0 200 200"><path d={d} /></svg>)}
        </div>
      ))}

      <div className="scene">
        <svg viewBox="0 0 600 380" aria-hidden>
          <defs>
            <clipPath id="hd-in-a"><rect x="182" y="177" width="96" height="146" rx="16" /></clipPath>
            <clipPath id="hd-in-b"><rect x="329" y="157" width="82" height="166" rx="34" /></clipPath>
          </defs>

          <ellipse className="shadow shadow-b" cx="370" cy="336" rx="58" ry="7" fill="#e7dfd2" />
          <ellipse className="shadow shadow-a" cx="230" cy="336" rx="66" ry="7" fill="#e7dfd2" />

          {/* bottle B (behind) — tall, rounded, gold */}
          <g className="drop drop-b">
            <g className="bot-b">
              <rect className="glass" x="322" y="150" width="96" height="180" rx="40" fill="#fff" />
              <g clipPath="url(#hd-in-b)"><g className="liq liq-b"><Wave x={320} y={157} fill={LIQ_B} /></g></g>
              <rect className="glass" x="356" y="130" width="28" height="22" fill="#fff" />
              <g fill="none" stroke={INK_B} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
                <rect className="draw" pathLength={1} x="322" y="150" width="96" height="180" rx="40" />
                <path className="draw" pathLength={1} d="M356 152 V130 H384 V152" />
              </g>
              <rect className="cap" x="344" y="92" width="52" height="40" rx="18" fill={INK_B} />
              <path className="hl" d="M338 196 V246" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
            </g>
          </g>

          {/* bottle A (front) — square, emerald */}
          <g className="drop drop-a">
            <g className="bot-a">
              <rect className="glass" x="175" y="170" width="110" height="160" rx="22" fill="#fff" />
              <g clipPath="url(#hd-in-a)"><g className="liq liq-a"><Wave x={172} y={177} fill={LIQ_A} /></g></g>
              <rect className="glass" x="216" y="148" width="28" height="24" fill="#fff" />
              <g fill="none" stroke={INK_A} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
                <rect className="draw" pathLength={1} x="175" y="170" width="110" height="160" rx="22" />
                <path className="draw" pathLength={1} d="M216 172 V148 H244 V172" />
              </g>
              <rect className="cap" x="204" y="106" width="52" height="44" rx="8" fill={INK_A} />
              <rect className="cap" x="200" y="140" width="60" height="10" rx="3" fill={INK_B} />
              <path className="hl" d="M191 192 V236" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
            </g>
          </g>

          {/* clink spark */}
          <g className="spark" stroke={INK_B} strokeWidth="4" strokeLinecap="round">
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return <line key={i} x1={300 + Math.cos(a) * 12} y1={112 + Math.sin(a) * 12} x2={300 + Math.cos(a) * 30} y2={112 + Math.sin(a) * 30} />;
            })}
          </g>
        </svg>

        {/* the name lands on the merged bottle */}
        <p className="word" aria-hidden>
          {WORD.split("").map((c, i) => <span key={i} className="letter">{c}</span>)}
        </p>
      </div>

      

      
    </div>
  );
}
