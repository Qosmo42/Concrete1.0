"use client";

import { useState } from "react";
import { CodeXml } from "lucide-react";
// Brand paths from Simple Icons (CC0).
import paths from "./skill-icons.json";

const groups = [
  {
    name: "Frontend",
    skills: ["HTML", "CSS", "JavaScript", "TypeScript", "React", "Next.js", "Tailwind CSS"],
  },
  {
    name: "Backend",
    skills: ["Node.js", "Express.js", "Electron", "C++"],
  },
  {
    name: "Database",
    skills: ["MongoDB", "Mongoose", "Drizzle", "Prisma"],
  },
  {
    name: "Tools",
    skills: ["Git", "GitHub", "VS Code", "Docker", "shadcn/ui"],
  },
];

const filters = ["All", ...groups.map((group) => group.name)];

export default function Skills() {
  const [filter, setFilter] = useState(filters[0]);

  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="relative mx-auto max-w-6xl scroll-mt-20 px-5 sm:scroll-mt-24 text-white sm:px-10 lg:px-6"
    >
      <div className="border-t border-white/15 py-12 md:py-24">
        <h2 id="skills-heading" className="font-heading text-5xl font-semibold tracking-tight lg:text-7xl">
          Skills<span className="text-sky-400">.</span>
        </h2>
        <div role="group" aria-label="Filter skills by category"
          className="mt-6 flex flex-wrap justify-between gap-x-2 sm:mt-8 sm:justify-start sm:gap-x-9 max-[370px]:grid max-[370px]:grid-cols-3">
          {filters.map((item) => (
            <button
              type="button"
              key={item}
              onClick={() => setFilter(item)}
              aria-pressed={filter === item}
              aria-controls="skill-groups"
              className="min-h-11 cursor-pointer border-b-2 border-transparent text-xs sm:text-sm font-semibold text-zinc-400 transition-colors hover:text-white focus-visible:outline-sky-300 aria-pressed:border-sky-400 aria-pressed:text-sky-300"
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
        <div id="skill-groups" aria-live="polite" aria-atomic="true"
          className="border-t border-white/15 md:min-h-[23rem]">
          <ul key={filter} className="tool-grid">
            {groups.filter(group => filter === "All" || filter === group.name)
              .flatMap(group => group.skills).map((skill,index) => {
                const path = paths[skill as keyof typeof paths];
                return (
                  <li key={skill} style={{animationDelay: index * 23 + "ms"}}>
                    {path ? <svg aria-hidden viewBox="0 0 24 24"><path fill="currentColor" d={path}/></svg> : <CodeXml aria-hidden />}
                    <span>{skill}{skill === "C++" && <small>Learning</small>}</span>
                  </li>
                );
              })}
          </ul>
        </div>
      </div>
    </section>
  );
}
