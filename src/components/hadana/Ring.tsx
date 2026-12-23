"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import type { ScrollTrigger as ST } from "gsap/ScrollTrigger";
import { shopHref } from "@/lib/hadana";

type Tag = "women" | "men" | "perfume" | "accessories" | "purses";
const ITEMS: { label: string; src: string; href: string; tags: Tag[] }[] = [
  { label: "Women’s perfumes", src: "/hadana/site/collections_wf.webp", href: shopHref(["fragrances", "women"]), tags: ["women", "perfume"] },
  { label: "Signature purses", src: "/hadana/site/collections_p.webp", href: shopHref(["purses"]), tags: ["women", "purses"] },
  { label: "Men’s perfumes", src: "/hadana/site/collections_mf.webp", href: shopHref(["fragrances", "men"]), tags: ["men", "perfume"] },
  { label: "Women’s accessories", src: "/hadana/site/collections_wa.webp", href: shopHref(["accessories", "women"]), tags: ["women", "accessories"] },
  { label: "Worn on the wrist", src: "/hadana/site/hero_watches.webp", href: shopHref(["accessories", "men"]), tags: ["men", "accessories"] },
  { label: "The evening spray", src: "/hadana/site/hero_perfume.webp", href: shopHref(["fragrances", "men"]), tags: ["men", "perfume"] },
  { label: "Men’s accessories", src: "/hadana/site/collections_ma2.webp", href: shopHref(["accessories", "men"]), tags: ["men", "accessories"] },
  { label: "Quiet luxury", src: "/hadana/site/hero_access.webp", href: shopHref(["purses"]), tags: ["women", "purses", "accessories"] },
];
const FILTERS: [string, Tag | null][] = [["All", null], ["Women", "women"], ["Men", "men"], ["Perfume", "perfume"], ["Accessories", "accessories"], ["Purses", "purses"]];
const SLOTS = 18; // enough frames to cover the visible ±75° arc with no repeats on screen
const GAP = 14;
const FRAMES_ON_SCROLL = 4; // how many frames the pinned scroll turns past
const LINE = "Women’s perfumes ✦ Signature purses ✦ Worn on skin ✦ Men’s accessories ✦ If you like it, buy it ✦ ";

export default function Ring() {
  const [filter, setFilter] = useState<Tag | null>(null);
  const list = useMemo(() => ITEMS.filter((i) => !filter || i.tags.includes(filter)), [filter]);
  const slots = useMemo(() => Array.from({ length: SLOTS }, (_, k) => list[k % list.length]), [list]);
  const box = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLAnchorElement | null)[]>([]);
  const textPath = useRef<SVGTextPathElement>(null);
  const scrollRot = useRef(0); // driven by the pinned scroll
  const dragRot = useRef(0);   // added by pointer drag
  const shown = useRef(0);     // eased value actually drawn
  const drag = useRef<{ x: number; r: number; moved: boolean } | null>(null);
  const sec = useRef<HTMLElement>(null);

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = false, raf = 0, step = 15;

    // Viewer stands INSIDE the curve: the centre frame is farthest (narrow),
    // the side frames swing toward the viewer (wide) — top edge sags, bottom edge rises.
    function place() {
      const w = box.current?.clientWidth ?? 1000;
      const cw = cards.current[0]?.offsetWidth ?? 200;
      const R = Math.max(440, w * 0.44);
      step = ((cw + GAP) / R) * (180 / Math.PI); // frames nearly touch along the arc
      const span = step * SLOTS;
      const lim = 68;
      cards.current.forEach((el, k) => {
        if (!el) return;
        const a = ((((k * step + shown.current) % span) + span * 1.5) % span) - span / 2;
        const hidden = Math.abs(a) > lim;
        const rad = (a * Math.PI) / 180;
        const x = Math.sin(rad) * R;
        const z = (1 - Math.cos(rad)) * R * 1.25 - R * 0.12; // centre pushed back = narrower middle
        el.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${(-a).toFixed(2)}deg)`;
        el.style.opacity = hidden ? "0" : String(Math.min(1, (lim - Math.abs(a)) / 8));
        el.style.visibility = hidden ? "hidden" : "visible";
        el.style.zIndex = String(Math.round(Math.abs(a)));
      });
    }
    let drawn = NaN;
    function tick() {
      raf = 0;
      const target = scrollRot.current + dragRot.current;
      shown.current += (target - shown.current) * 0.1;
      // hover effects only once the ring has settled — no zooming while it turns under the cursor
      box.current?.classList.toggle("is-moving", Math.abs(target - shown.current) > 0.25); // responsive but smooth easing = slower, smoother glide
      // only touch the DOM when the value actually moved (idle frames cost nothing)
      if (Math.abs(shown.current - drawn) > 0.01 || Number.isNaN(drawn)) {
        drawn = shown.current;
        place();
        textPath.current?.setAttribute("startOffset", `${((shown.current * 0.35) % 50).toFixed(2)}%`);
      }
      if (visible) raf = requestAnimationFrame(tick);
    }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); }, { rootMargin: "100px" });
    if (box.current) io.observe(box.current);
    place();

    // Pinned scroll: while the section is pinned, the wheel turns the gallery
    // (≈6 frames); only after that does the page continue to the next section.
    // ScrollTrigger is code-split: fetched only when the gallery is ~2 screens away,
    // so it never weighs on the first load.
    let st: ST | undefined, dead = false, update = () => {};
    const lenis = window.__hdLenis;
    const onLenis = () => update();
    const near = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || reduce || !sec.current) return;
      near.disconnect();
      const { ScrollTrigger } = await import("gsap/ScrollTrigger");
      if (dead) return;
      gsap.registerPlugin(ScrollTrigger);
      update = () => ScrollTrigger.update();
      lenis?.on("scroll", onLenis);
      // pin when the ROW OF IMAGES reaches the middle of the screen, not the section top
      st = ScrollTrigger.create({
        trigger: box.current,
        start: "center center",
        end: () => "+=" + Math.round(window.innerHeight * 2.2),
        pin: sec.current,
        pinSpacing: true,
        anticipatePin: 1,
        onUpdate: (self) => { scrollRot.current = -self.progress * FRAMES_ON_SCROLL * step; },
      });
      // positions above may still be settling (images, waves): measure again next frame
      requestAnimationFrame(() => ScrollTrigger.refresh());
    }, { rootMargin: "200% 0px" });
    if (sec.current) near.observe(sec.current);
    return () => { dead = true; near.disconnect(); io.disconnect(); cancelAnimationFrame(raf); st?.kill(); lenis?.off("scroll", onLenis); };
  }, []);

  return (
    <section ref={sec} className="hd-ring-sec" aria-labelledby="ring-title">
      <div className="hd-wrap hd-sec-head" data-rise>
        <h2 id="ring-title" className="hd-display hd-h2">Whatever your style, <em>find it here</em></h2>
        <div className="hd-filters" role="group" aria-label="Filter styles">
          {FILTERS.map(([l, t]) => (
            <button key={l} type="button" aria-pressed={filter === t} onClick={() => setFilter(t)}>{l}</button>
          ))}
        </div>
      </div>
      <div
        ref={box}
        className="hd-ring"
        onPointerDown={(e) => { drag.current = { x: e.clientX, r: dragRot.current, moved: false }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          if (Math.abs(dx) > 4) drag.current.moved = true;
          dragRot.current = drag.current.r + dx * 0.08;
        }}
        onPointerUp={() => { setTimeout(() => (drag.current = null), 0); }}
        onPointerLeave={() => (drag.current = null)}
        onClickCapture={(e) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); } }}
      >
        {slots.map((it, k) => (
          <Link key={k} href={it.href} ref={(el) => { cards.current[k] = el; }} className="card" draggable={false} tabIndex={k < list.length ? 0 : -1} aria-hidden={k >= list.length}>
            <Image src={it.src} alt="" fill sizes="250px" draggable={false} />
            <span>{it.label}</span>
          </Link>
        ))}
      </div>
      <svg className="hd-curve" viewBox="0 0 1440 120" aria-hidden>
        <path id="hd-curve-p" d="M-60 112 Q720 -24 1500 112" fill="none" />
        <text><textPath ref={textPath} href="#hd-curve-p" startOffset="0%">{LINE.repeat(4)}</textPath></text>
      </svg>
    </section>
  );
}
