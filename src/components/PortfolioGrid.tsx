"use client";

import { useState } from "react";
import { categories, projects } from "@/data/projects";
import { ProjectCard } from "./HomeSections";

export function PortfolioGrid() {
  const [active, setActive] = useState<(typeof categories)[number]>("All Projects");
  const topics = categories.filter((c) => c !== "All Projects");
  const visibleTopics = active === "All Projects" ? topics : [active];
  const shown = active === "All Projects" ? projects : projects.filter((p) => p.category === active);

  return (
    <div>
      <div role="group" aria-label="Filter projects by category" className="flex flex-wrap justify-center gap-2">
        {categories.map((c) => {
          const count = c === "All Projects" ? projects.length : projects.filter((p) => p.category === c).length;
          const on = c === active;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() => setActive(c)}
              className={`rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                on
                  ? "border-navy bg-navy text-white"
                  : "border-slate-300 bg-white text-navy hover:border-brand hover:text-brand"
              }`}
            >
              {c} <span className={on ? "text-accent" : "text-ink/50"}>({count})</span>
            </button>
          );
        })}
      </div>

      <p className="sr-only" aria-live="polite">
        Showing {shown.length} projects
      </p>
      <div className="mt-12">
        {visibleTopics.map((topic, i) => {
          const topicProjects = projects.filter((p) => p.category === topic);
          const number = String(topics.indexOf(topic) + 1).padStart(2, "0");
          return (
            <section
              key={topic}
              aria-labelledby={`topic-${number}`}
              className={`grid gap-8 lg:grid-cols-[17rem_1fr] ${i > 0 ? "mt-14 border-t border-slate-200 pt-14" : ""}`}
            >
              <div className="self-start lg:sticky lg:top-28">
                <span aria-hidden className="block h-0.5 w-12 bg-accent" />
                <p className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-brand">Topic {number}</p>
                <h2 id={`topic-${number}`} className="mt-2 text-xl font-extrabold leading-snug text-navy">
                  {topic}
                </h2>
                <p className="mt-2 text-sm text-ink/70">
                  {topicProjects.length} project{topicProjects.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {topicProjects.map((p) => (
                  <ProjectCard key={p.slug} p={p} showCategory={false} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
