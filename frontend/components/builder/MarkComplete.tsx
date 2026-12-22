"use client";

import { useProgress } from "@/lib/builder/progress";

export default function MarkComplete({ slug }: { slug: string }) {
  const { done, toggle } = useProgress();
  const isDone = done.includes(slug);
  return (
    <button
      type="button"
      onClick={() => toggle(slug)}
      className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
        isDone ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-700 hover:border-slate-900"
      }`}
    >
      {isDone ? "✓ Step completed" : "Mark step as completed"}
    </button>
  );
}
