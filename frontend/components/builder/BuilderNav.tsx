"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useProgress } from "@/lib/builder/progress";
import { PARTS, STEPS } from "@/lib/builder/steps";

type ChapterLink = { slug: string; title: string; number: string };

export default function BuilderNav({ chapters }: { chapters: ChapterLink[] }) {
  const pathname = usePathname();
  const { done, reset } = useProgress();
  const pct = Math.round((done.length / STEPS.length) * 100);

  return (
    <nav className="space-y-5 text-sm">
      <div>
        <Link
          href="/model-builder"
          className={`block rounded-lg px-3 py-2 font-medium ${pathname === "/model-builder" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200/60"}`}
        >
          Overview
        </Link>
        <div className="mt-3 px-3">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Your progress</span>
            <span>
              {done.length}/{STEPS.length} steps
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          {done.length > 0 && (
            <button onClick={reset} className="mt-1 text-[10px] text-slate-400 hover:text-slate-700">
              reset progress
            </button>
          )}
        </div>
      </div>

      {PARTS.map((part) => (
        <div key={part}>
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{part}</div>
          {STEPS.map((s, i) =>
            s.part !== part ? null : (
              <Link
                key={s.slug}
                href={`/model-builder/${s.slug}`}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${
                  pathname === `/model-builder/${s.slug}` ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200/60"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                    done.includes(s.slug)
                      ? "bg-emerald-500 text-white"
                      : pathname === `/model-builder/${s.slug}`
                        ? "bg-white text-slate-900"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {done.includes(s.slug) ? "✓" : i + 1}
                </span>
                <span className="truncate">{s.title}</span>
              </Link>
            ),
          )}
        </div>
      ))}

      <div>
        <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Chapters (theory)</div>
        {chapters.map((c) => (
          <Link
            key={c.slug}
            href={`/model-builder/chapters/${c.slug}`}
            className={`flex gap-2 rounded-lg px-3 py-1 text-[13px] ${
              pathname === `/model-builder/chapters/${c.slug}` ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-200/60"
            }`}
          >
            <span className="w-5 shrink-0 text-right font-mono text-[11px] opacity-60">{c.number}</span>
            <span className="truncate">{c.title}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
