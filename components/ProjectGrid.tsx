"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Category, Project } from "@/lib/data";
import Frame from "./Frame";
import Arrow from "./Arrow";

const filters: ("All" | Category)[] = ["All", "Residential", "Hospitality", "Workspace"];

export default function ProjectGrid({ items }: { items: Project[] }) {
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");

  const shown = useMemo(
    () => (filter === "All" ? items : items.filter((p) => p.category === filter)),
    [filter, items],
  );

  return (
    <div>
      <div role="tablist" aria-label="Filter projects" className="mb-14 flex flex-wrap gap-3">
        {filters.map((f) => {
          const count = f === "All" ? items.length : items.filter((p) => p.category === f).length;
          const on = f === filter;
          return (
            <button
              key={f}
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f)}
              className={`rounded-full border px-5 py-2 text-sm transition-all duration-500 ${
                on
                  ? "border-ink bg-ink text-sand"
                  : "border-ink/20 text-ink/70 hover:border-ink hover:text-ink"
              }`}
            >
              {f}
              <sup className="ml-1 text-[10px] opacity-60">{count}</sup>
            </button>
          );
        })}
      </div>

      <div className="grid gap-x-10 gap-y-20 md:grid-cols-2">
        {shown.map((p, i) => (
          <Link
            key={p.slug}
            href={`/projects/${p.slug}`}
            className={`group page-in block ${i % 2 === 1 ? "md:mt-32" : ""}`}
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <Frame
              src={p.cover}
              alt={p.title}
              zoom
              sizes="(min-width: 768px) 50vw, 100vw"
              className={`${i % 3 === 0 ? "arch" : "rounded-[2px]"} aspect-[4/5]`}
            />
            <div className="mt-6 flex items-start justify-between gap-6">
              <div>
                <p className="eyebrow text-stone">
                  {p.category} · {p.location}
                </p>
                <h3 className="display mt-3 text-4xl transition-all duration-500 group-hover:italic">
                  {p.title}
                </h3>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-ink/65">{p.summary}</p>
              </div>
              <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink/20 transition-all duration-500 group-hover:-rotate-45 group-hover:bg-ink group-hover:text-sand">
                <Arrow />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
