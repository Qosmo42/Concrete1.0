import Link from "next/link";
import type { Metadata } from "next";
import BuilderNav from "@/components/builder/BuilderNav";
import { listChapters } from "@/lib/builder/content";
import "./builder.css";

export const metadata: Metadata = {
  title: "Model Builder — build MiniLLM from scratch",
  description: "Step-by-step guide: every folder, file and line of code of a from-scratch language model.",
};

export default async function BuilderLayout({ children }: { children: React.ReactNode }) {
  const chapters = await listChapters();
  return (
    <div className="flex h-screen flex-col bg-slate-50">
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <Link href="/model-builder" className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm text-white">🛠</span>
          <span>
            <span className="block text-base font-semibold leading-tight">Model Builder</span>
            <span className="block text-xs text-slate-500">Build MiniLLM from an empty folder, step by step</span>
          </span>
        </Link>
        <Link href="/" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-900">
          Open the chat app →
        </Link>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-72 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 p-3 scrollbar-thin">
          <BuilderNav chapters={chapters} />
        </aside>
        <main id="builder-main" className="min-w-0 flex-1 overflow-y-auto scrollbar-thin">
          {children}
        </main>
      </div>
    </div>
  );
}
