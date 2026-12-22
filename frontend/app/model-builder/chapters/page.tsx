import Link from "next/link";
import { listChapters } from "@/lib/builder/content";
import { STEPS } from "@/lib/builder/steps";

export const metadata = { title: "Chapters — Model Builder" };

export default async function ChaptersIndex() {
  const chapters = await listChapters();
  return (
    <div className="mx-auto max-w-4xl px-8 py-10">
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Theory</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Chapters</h1>
      <p className="mt-2 text-slate-600">
        A diagram-first explanation of every part of the project. Each build step links to the chapters it relies on, in its{" "}
        <b>Understand</b> tab.
      </p>
      <div className="mt-8 space-y-2">
        {chapters.map((c) => {
          const usedBy = STEPS.map((s, i) => ({ s, i })).filter(({ s }) => s.chapters.includes(c.slug));
          return (
            <Link
              key={c.slug}
              href={`/model-builder/chapters/${c.slug}`}
              className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-900"
            >
              <span className="font-mono text-lg font-semibold text-slate-300">{c.number}</span>
              <span className="flex-1 font-medium text-slate-900">{c.title}</span>
              {usedBy.length > 0 && (
                <span className="text-[11px] text-slate-400">used in step {usedBy.map(({ i }) => i + 1).join(", ")}</span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
