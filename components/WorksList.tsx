"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Project } from "@/lib/data";
import Frame from "./Frame";
import Arrow from "./Arrow";

/**
 * An editorial index of projects. On desktop, an arched preview of
 * each project glides after the cursor while you hover its row.
 */
export default function WorksList({ items }: { items: Project[] }) {
  const [active, setActive] = useState<number | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      current.current.x += (target.current.x - current.current.x) * 0.12;
      current.current.y += (target.current.y - current.current.y) * 0.12;
      if (preview.current) {
        preview.current.style.transform = `translate3d(${current.current.x}px, ${current.current.y}px, 0) translate(-50%, -50%)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className="relative"
      onMouseMove={(e) => {
        target.current = { x: e.clientX, y: e.clientY };
      }}
      onMouseLeave={() => setActive(null)}
    >
      <ul className="border-t border-ink/15">
        {items.map((p, i) => (
          <li key={p.slug} className="border-b border-ink/15">
            <Link
              href={`/projects/${p.slug}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="group grid grid-cols-12 items-center gap-4 py-7 transition-colors duration-500 md:py-9"
            >
              <span className="col-span-2 text-xs text-stone md:col-span-1">0{i + 1}</span>

              {/* Mobile thumbnail */}
              <Frame
                src={p.cover}
                alt={p.title}
                sizes="96px"
                className="arch col-span-3 aspect-[3/4] md:hidden"
              />

              <h3
                className={`display col-span-7 text-3xl transition-all duration-700 ease-(--ease-soft) md:col-span-6 md:text-6xl ${
                  active !== null && active !== i ? "opacity-30" : ""
                } md:group-hover:translate-x-4 md:group-hover:italic`}
              >
                {p.title}
              </h3>
              <span className="hidden text-sm text-stone md:col-span-3 md:block">
                {p.category} — {p.location}
              </span>
              <span className="hidden items-center justify-end gap-4 text-sm md:col-span-2 md:flex">
                {p.year}
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/20 transition-all duration-500 group-hover:border-ink group-hover:bg-ink group-hover:text-sand">
                  <Arrow />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {/* Floating cursor preview (desktop only) */}
      <div
        ref={preview}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-30 hidden md:block"
      >
        <div
          className={`arch relative h-[340px] w-[260px] overflow-hidden shadow-2xl shadow-ink/20 transition-all duration-500 ease-(--ease-soft) ${
            active === null ? "scale-75 opacity-0" : "scale-100 opacity-100"
          }`}
        >
          {items.map((p, i) => (
            <div
              key={p.slug}
              className={`absolute inset-0 transition-opacity duration-500 ${
                active === i ? "opacity-100" : "opacity-0"
              }`}
            >
              <Frame src={p.cover} alt="" sizes="260px" className="h-full w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
