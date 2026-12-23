"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { bySlug, fmt, shopHref } from "@/lib/hadana";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "./icons";
import { scallop } from "./scallop";

const BOTTLES = [
  // studio renders (Nano Banana), one shared 4:5 canvas so scale and baseline match
  ["9pm-elixir", "9pm-elixir-parfum-intense-100ml-afnan"],
  ["supremacy", "supermacy-collector-s-edition-eau-de-parfum-100ml-afnan"],
  ["rayhan", "rayhan-l-on-eau-de-parfum-100ml"],
  ["wadi", "wadi-eau-de-parfum-100ml-maison-asrar"],
  ["9pm-edp", "9pm-eau-de-parfum-100ml-afnan"],
] as const;

function Disc() {
  const path = useMemo(() => scallop(320, 320, 296, 14, 30), []);
  return (
    <svg className="spin" viewBox="0 0 640 640" aria-hidden>
      <defs>
        <radialGradient id="hd-disc-g" cx="50%" cy="40%" r="65%">
          <stop offset="0" stopColor="#f4f7f3" />
          <stop offset=".6" stopColor="#e2eae4" />
          <stop offset="1" stopColor="#cfdcd4" />
        </radialGradient>
        <path id="hd-disc-t" d="M320 320 m-244 0 a244 244 0 1 1 488 0 a244 244 0 1 1 -488 0" />
      </defs>
      <path d={path} fill="url(#hd-disc-g)" />
      <circle cx="320" cy="320" r="270" fill="none" stroke="#b08d57" strokeOpacity=".55" strokeWidth="1" />
      <circle cx="320" cy="320" r="214" fill="none" stroke="#b08d57" strokeOpacity=".35" strokeWidth="1" />
      <text fill="#1f5c4f" fontSize="16" letterSpacing="7" style={{ fontFamily: "var(--hd-sans)", textTransform: "uppercase", fontWeight: 500 }}>
        <textPath href="#hd-disc-t">Hadana Store ✦ The art of essence ✦ If you like it, buy it ✦ Before someone else does ✦ </textPath>
      </text>
    </svg>
  );
}

export default function Hero() {
  const router = useRouter();
  const items = useMemo(() => BOTTLES.map(([img, slug]) => ({ img: `/hadana/cut/${img}.webp`, p: bySlug(slug)! })).filter((b) => b.p), []);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bottles = useRef<(HTMLButtonElement | null)[]>([]);
  const entered = useRef(false);
  const introAt = useRef(0);
  const paused = useRef(false);
  const reduce = useRef(false);
  const N = items.length;

  const layout = useCallback((a: number, dur = 1.1) => {
    const w = stage.current?.clientWidth ?? 800;
    const R = Math.min(w * 0.5, 430);
    bottles.current.forEach((el, i) => {
      if (!el) return;
      let d = i - a;
      if (d > N / 2) d -= N;
      if (d < -N / 2) d += N;
      const ang = d * 0.78;
      const far = Math.abs(d);
      gsap.to(el, {
        x: Math.sin(ang) * R,
        y: -(1 - Math.cos(ang)) * 70,
        z: (Math.cos(ang) - 1) * 380,
        rotationY: -ang * 40,
        scale: d === 0 ? 1 : far === 1 ? 0.6 : 0.46,
        opacity: far === 0 ? 1 : far === 1 ? 0.92 : 0,
        zIndex: 10 - far,
        duration: reduce.current ? 0 : dur,
        ease: "expo.out",
        overwrite: "auto",
      });
    });
  }, [N]);

  // intro: wait for the loader's mist to start clearing
  useEffect(() => {
    // Next 16 keeps visited pages alive in a hidden <Activity>: effects re-run when the page is
    // shown again but refs survive, so reset the intro flag or the text stays hidden.
    entered.current = false;
    reduce.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const els = bottles.current.filter(Boolean) as HTMLButtonElement[];
    gsap.set(els, { xPercent: -50, transformPerspective: 1600, opacity: 0 });
    const q = gsap.utils.selector(root);
    if (!reduce.current) {
      gsap.set(q(".hd-disc"), { scale: 0.4, rotation: -120, opacity: 0 });
      gsap.set(q(".ln > span"), { yPercent: 110 });
      gsap.set(q("[data-in]"), { y: 24, opacity: 0 });
    }
    const go = () => {
      if (entered.current) return;
      entered.current = true;
      introAt.current = performance.now();
      setActive(0);
      root.current?.classList.add("is-live");
      if (reduce.current) { layout(0, 0); return; }
      const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
      tl.to(q(".hd-disc"), { scale: 1, rotation: 0, opacity: 1, duration: 1.8 }, 0)
        .to(q(".ln > span"), { yPercent: 0, duration: 1.3, stagger: 0.12 }, 0.15)
        .to(q("[data-in]"), { y: 0, opacity: 1, duration: 1, stagger: 0.08 }, 0.5);
      els.forEach((el, i) => {
        let d = i;
        if (d > N / 2) d -= N;
        gsap.fromTo(el,
          { y: 620, z: -900, rotationY: d * 120 + 200, rotationX: 35, scale: 0.5, opacity: 0 },
          { delay: 0.2 + Math.abs(d) * 0.12, duration: 1.7, ease: "expo.out", onComplete: i === els.length - 1 ? () => layout(0, 0.01) : undefined, ...target(d) });
      });
      setTimeout(() => layout(0, 0.6), 2400);
    };
    const target = (d: number) => {
      const w = stage.current?.clientWidth ?? 800;
      const R = Math.min(w * 0.5, 430);
      const ang = d * 0.78, far = Math.abs(d);
      return { x: Math.sin(ang) * R, y: -(1 - Math.cos(ang)) * 70, z: (Math.cos(ang) - 1) * 380, rotationY: -ang * 40, rotationX: 0, scale: d === 0 ? 1 : far === 1 ? 0.6 : 0.46, opacity: far === 0 ? 1 : far === 1 ? 0.92 : 0, zIndex: 10 - far };
    };
    if (window.__hdIntroDone) go();
    else window.addEventListener("hd:intro", go, { once: true });
    const onResize = () => entered.current && layout(active, 0);
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("hd:intro", go); window.removeEventListener("resize", onResize); gsap.killTweensOf([...els, ...q(".hd-disc, .ln > span, [data-in]")]); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (entered.current) layout(active); }, [active, layout]);

  // autoplay — pauses on hover, focus, drag; off for reduced motion
  useEffect(() => {
    if (reduce.current) return;
    const id = setInterval(() => { if (entered.current && !paused.current && !document.hidden && performance.now() - introAt.current > 4800) setActive((a) => (a + 1) % N); }, 4800);
    return () => clearInterval(id);
  }, [N]);

  const step = (dir: number) => setActive((a) => (a + dir + N) % N);

  // cursor-reactive mesh: JS only feeds an eased pointer position into CSS vars;
  // the blobs (blurred radial gradients) do the colour mixing in CSS.
  const mesh = useRef<HTMLDivElement>(null);
  const ptr = useRef({ x: 0.7, y: 0.45, cx: 0.7, cy: 0.45, raf: 0 });
  const onMove = (e: React.PointerEvent) => {
    if (reduce.current || e.pointerType === "touch") return;
    const r = root.current?.getBoundingClientRect(); if (!r) return;
    ptr.current.x = (e.clientX - r.left) / r.width;
    ptr.current.y = (e.clientY - r.top) / r.height;
    if (!ptr.current.raf) {
      const loop = () => {
        const p = ptr.current;
        p.cx += (p.x - p.cx) * 0.06; p.cy += (p.y - p.cy) * 0.06;
        mesh.current?.style.setProperty("--mx", p.cx.toFixed(4));
        mesh.current?.style.setProperty("--my", p.cy.toFixed(4));
        p.raf = Math.abs(p.x - p.cx) + Math.abs(p.y - p.cy) > 0.001 ? requestAnimationFrame(loop) : 0;
      };
      ptr.current.raf = requestAnimationFrame(loop);
    }
  };
  const drag = useRef<number | null>(null);
  const cur = items[active].p;

  return (
    <section ref={root} className="hd-hero" aria-labelledby="hero-title" onPointerMove={onMove}>
      <div ref={mesh} className="hd-mesh" aria-hidden><i /><i /><i /></div>
      <div className="hd-wrap hd-hero-in">
        <div>
          <h1 id="hero-title" className="hd-display">
            <span className="ln"><span>The Art</span></span>
            <span className="ln"><span><em>of Essence</em></span></span>
          </h1>
          <svg className="hd-hand" viewBox="0 0 360 64" role="img" aria-label="Wear it close." data-in>
            <defs>
              <linearGradient id="hd-hand-g" x1="0" x2="1"><stop offset="0" stopColor="#1f5c4f" /><stop offset=".6" stopColor="#3f8a74" /><stop offset="1" stopColor="#b08d57" /></linearGradient>
            </defs>
            <text x="4" y="46">wear it close.</text>
            <path d="M8 56 C 90 62, 200 50, 300 56" />
          </svg>
          <p className="hd-lede" data-in>Curating the world’s most refined essentials, for those who appreciate the subtle intersection of heritage and modern minimalism.</p>
          <div className="hd-ctas" data-in>
            <Link href={shopHref(["fragrances", "men"])} className="hd-btn big">Shop fragrances <ArrowUpRight /></Link>
            <Link href="#collections" className="hd-link">Discover collections</Link>
          </div>
        </div>

        <div
          ref={stage}
          className="hd-stage"
          role="group"
          aria-roledescription="carousel"
          aria-label="Featured fragrances"
          tabIndex={0}
          onMouseEnter={() => (paused.current = true)}
          onMouseLeave={() => (paused.current = false)}
          onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }}
          onPointerDown={(e) => { drag.current = e.clientX; paused.current = true; }}
          onPointerUp={(e) => {
            if (drag.current === null) return;
            const dx = e.clientX - drag.current;
            drag.current = null;
            if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
          }}
        >
          <div className="hd-disc"><Disc /></div>
          <p className="sr-only" aria-live="polite">{cur.brand} — {cur.name}, {fmt(cur.price)} MAD</p>
          <div className="hd-stage-ctl" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className="hd-ghost" aria-label="Previous fragrance" onClick={() => { paused.current = true; step(-1); }}><ArrowLeft /></button>
            <span>{String(active + 1).padStart(2, "0")} / {String(N).padStart(2, "0")}</span>
            <button type="button" className="hd-ghost" aria-label="Next fragrance" onClick={() => { paused.current = true; step(1); }}><ArrowRight /></button>
          </div>
          <div className="hd-shadow" aria-hidden />
          {items.map((b, i) => (
            <button
              key={b.p.id}
              ref={(el) => { bottles.current[i] = el; }}
              type="button"
              className="hd-bottle"
              style={{ border: 0, background: "none", padding: 0, cursor: "pointer" }}
              aria-label={i === active ? `View ${b.p.name}` : `Show ${b.p.name}`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => (i === active ? router.push(`/hadana/product/${b.p.slug}`) : setActive(i))}
            >
              <div className="float">
                {/* first bottle is the likely LCP image: eager + high priority; the rest wait */}
                <Image src={b.img} alt="" width={720} height={900} draggable={false}
                  sizes="(max-width: 900px) 48vw, 300px"
                  loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "low"} />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
