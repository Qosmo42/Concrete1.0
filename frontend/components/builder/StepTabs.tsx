"use client";

import { useState, type ReactNode } from "react";

/** "Build" (files + commands) and "Understand" (the chapter) views of one step. */
export default function StepTabs({ build, learn, learnLabel }: { build: ReactNode; learn: ReactNode; learnLabel: string }) {
  const [tab, setTab] = useState<"build" | "learn">("build");
  const btn = (id: "build" | "learn", label: string) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === id ? "bg-slate-900 text-white shadow" : "text-slate-600 hover:bg-slate-200/70"}`}
    >
      {label}
    </button>
  );
  return (
    <div>
      <div className="sticky top-0 z-20 -mx-1 mb-6 flex gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1 backdrop-blur">
        {btn("build", "🛠  Build")}
        {btn("learn", `📘  Understand · ${learnLabel}`)}
      </div>
      {/* both stay mounted so switching is instant and scroll positions are kept */}
      <div hidden={tab !== "build"}>{build}</div>
      <div hidden={tab !== "learn"}>{learn}</div>
    </div>
  );
}
