"use client";
import Image from "next/image";
import { useEffect, useId, useRef } from "react";
import { packs, type Shape } from "@/lib/packs";
import type { Product } from "@/lib/types";

/** Outline of each pack, and how wide a label can be before it needs shrinking. */
const body: Record<Shape, { d: string; room: number }> = {
  tube: { d: "M60 30h80l-7 172q0 5-5 5H72q-5 0-5-5z", room: 62 },
  bottle: { d: "M76 62h48c12 2 20 12 20 26v138c0 9-6 15-15 15H71c-9 0-15-6-15-15V88c0-14 8-24 20-26z", room: 76 },
  pump: { d: "M70 84h60c10 0 16 7 16 16v126c0 9-6 15-15 15H69c-9 0-15-6-15-15V100c0-9 6-16 16-16z", room: 76 },
  dropper: { d: "M82 88h36c2 12 26 14 26 34v104c0 9-6 15-15 15H71c-9 0-15-6-15-15V122c0-20 24-22 26-34z", room: 72 },
  jar: { d: "M36 128h128v84c0 18-10 29-28 29H64c-18 0-28-11-28-29z", room: 108 },
  airless: { d: "M70 86h60q4 0 4 4v144q0 7-7 7H73q-7 0-7-7V90q0-4 4-4z", room: 58 },
  block: { d: "M54 80h92v150q0 11-11 11H65q-11 0-11-11z", room: 80 },
  nozzle: { d: "M76 28h48l-3 158-11 12H90l-11-12z", room: 130 },
};

function Cap({ shape, color }: { shape: Shape; color: string }) {
  const shade = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} fill="#000" opacity=".1" />;
  switch (shape) {
    case "tube": return <><path d="M66 207h68v28q0 6-6 6H72q-6 0-6-6z" fill={color} />{shade(114, 207, 14, 34)}<path d="M66 212h68" stroke="#000" opacity=".12" /></>;
    case "bottle": return <><rect x="76" y="18" width="48" height="44" rx="5" fill={color} />{shade(108, 18, 11, 44)}<path d="M76 55h48" stroke="#000" opacity=".12" /></>;
    case "pump": return <><rect x="96" y="28" width="8" height="32" fill={color} /><rect x="96" y="28" width="8" height="32" fill="#000" opacity=".16" /><path d="M54 24c0-6 4-10 10-10h50c6 0 10 4 10 10v8H78c-8 0-12 4-18 4-4 0-6-3-6-6z" fill={color} /><rect x="76" y="56" width="48" height="28" rx="4" fill={color} />{shade(108, 56, 12, 28)}</>;
    case "dropper": return <><path d="M89 50V24c0-16 22-16 22 0v26z" fill={color} /><rect x="80" y="48" width="40" height="40" rx="3" fill={color} />{[86, 92, 98, 104, 110, 116].map((x) => <path key={x} d={`M${x} 51v34`} stroke="#888" strokeWidth="1" opacity=".5" />)}</>;
    case "jar": return <><rect x="32" y="88" width="136" height="40" rx="8" fill={color} />{shade(140, 88, 20, 40)}</>;
    case "airless": return <><path d="M72 30q0-8 8-8h40q8 0 8 8v56H72z" fill={color} />{shade(112, 22, 10, 64)}<path d="M72 78h56" stroke="#000" opacity=".15" /></>;
    case "block": return <><path d="M54 26q0-9 9-9h74q9 0 9 9v54H54z" fill={color} />{shade(126, 17, 12, 63)}<path d="M54 79h92" stroke="#000" opacity=".2" /></>;
    case "nozzle": return <><path d="M91 198h18v12l-5 10v20h-8v-20l-5-10z" fill={color} />{shade(103, 198, 4, 24)}</>;
  }
}

const pops = new Set<Shape>(["bottle", "dropper", "jar", "airless", "block"]); // caps that lift off upwards

export function PackArt({ id }: { id: string }) {
  const uid = useId().replace(/[^\w]/g, "");
  const p = packs[id];
  if (!p) return null;
  const s = body[p.shape];
  const n = [...id].reduce((x, c) => x + c.charCodeAt(0), 0);
  const flip = n % 2 ? -1 : 1;
  return (
    <>
      <svg className="part-bg" viewBox="0 0 200 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* a smear of what's inside, in its own colour */}
        <g transform={`translate(100 150) scale(${flip} 1)`}><g className="smear">
          <path d="M-88 34c-18-40 18-104 74-102 44 2 64-26 88-4 22 22 4 60 8 90 4 34-30 56-70 52-34-4-84 8-100-36z" fill={p.swatch} />
          <path d="M-70 26c-6-34 26-72 66-72 34 0 56-16 68 2" fill="none" stroke="#000" strokeOpacity=".07" strokeWidth="9" strokeLinecap="round" />
          <path d="M-60 12c4-24 28-44 56-46" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".9" />
        </g></g>
        {[[30, 58, 8], [172, 92, 6], [164, 38, 10]].map(([x, y, r], i) => <g key={i} className="drip" style={{ animationDelay: `${-i * 1.7}s` }}><circle cx={flip > 0 ? x : 200 - x} cy={y} r={r} fill={p.swatch} /><circle cx={(flip > 0 ? x : 200 - x) - r * 0.3} cy={y - r * 0.3} r={r * 0.25} fill="#fff" /></g>)}
      </svg>
      <svg className="pack" viewBox="0 0 200 260" aria-hidden="true">
        <defs>
          <clipPath id={`c${uid}`}><path d={s.d} /></clipPath>
          <linearGradient id={`r${uid}`}><stop offset="0" stopColor="#000" stopOpacity=".2" /><stop offset=".14" stopColor="#fff" stopOpacity=".34" /><stop offset=".32" stopColor="#fff" stopOpacity="0" /><stop offset=".72" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".24" /></linearGradient>
          <linearGradient id={`g${uid}`}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".6" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          {p.clear && <linearGradient id={`l${uid}`} x2="0" y2="1"><stop offset="0" stopColor={p.clear[1] ?? p.clear[0]} /><stop offset=".45" stopColor={p.clear[1] ?? p.clear[0]} /><stop offset=".6" stopColor={p.clear[0]} /><stop offset="1" stopColor={p.clear[0]} /></linearGradient>}
        </defs>
        <ellipse className="pack-shadow" cx="100" cy="243" rx={p.shape === "jar" ? 70 : 50} ry="6" fill="#3B0F1E" opacity=".25" />
        <g className="pack-sway">
          {p.shape === "tube" && <path d="M57 18h86l-3 13H60z" fill={p.blocks?.[0]?.[1] === 14 ? p.blocks[0][4] : p.body} stroke="#000" strokeOpacity=".1" />}
          {p.shape === "nozzle" && <path d="M73 16h54l-3 13H76z" fill={p.body} stroke="#000" strokeOpacity=".15" />}
          <g className={pops.has(p.shape) ? "cap pop" : p.shape === "pump" ? "cap press" : "cap"}><Cap shape={p.shape} color={p.cap} /></g>
          <path d={s.d} fill={p.clear ? `url(#l${uid})` : p.body} />
          <g clipPath={`url(#c${uid})`}>
            {p.clear && <><rect x="40" y="60" width="120" height={p.shape === "dropper" ? 62 : 40} fill="#fff" opacity=".35" />{[[70, 228, 3], [128, 206, 2.4], [122, 232, 2], [80, 190, 2]].map(([x, y, r], i) => <circle key={i} className="bubble" style={{ animationDelay: `${-i * 1.1}s` }} cx={x} cy={y} r={r} fill="#fff" opacity=".6" />)}</>}
            {p.blocks?.map(([x, y, w, h, c, r], i) => <rect key={i} x={x} y={y} width={w} height={h} rx={r} fill={c} />)}
            {p.text.map(([t, y, size, color, o = {}], i) => {
              const room = o.w ?? (o.v ? 130 : s.room), fit = Math.min(size, room / (t.length * (t === t.toUpperCase() ? 0.64 : 0.53)));
              const x = o.x ?? 100;
              return <text key={i} x={x} y={y} fontSize={fit} fill={color} textAnchor="middle" fontWeight={o.l ? 400 : 650} dominantBaseline={o.v ? "central" : undefined} transform={o.v ? `rotate(-90 ${x} ${y})` : undefined} fontFamily={o.s ? "Georgia, 'Times New Roman', serif" : "var(--font-anek), system-ui, sans-serif"}>{t}</text>;
            })}
            <path d={s.d} fill={`url(#r${uid})`} />
            <g className="glint"><rect x="-70" y="0" width="46" height="260" fill={`url(#g${uid})`} transform="skewX(-14)" /></g>
          </g>
        </g>
      </svg>
    </>
  );
}

/** A real photo when there is one, otherwise the drawn pack. It only moves while it's on screen. */
export function ProductArt({ product, sizes = "(max-width: 700px) 50vw, 25vw" }: { product: Product; sizes?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { el.dataset.live = String(e.isIntersecting); }, { rootMargin: "60px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const delay = -([...product.id].reduce((x, c) => x + c.charCodeAt(0), 0) % 60) / 10;
  return (
    <span ref={ref} className="part" style={{ background: packs[product.id]?.bg ?? "var(--blush)", "--d": `${delay}s` } as React.CSSProperties}>
      {product.image ? <Image src={product.image} alt={`${product.brand} ${product.name}`} fill sizes={sizes} /> : <PackArt id={product.id} />}
    </span>
  );
}
