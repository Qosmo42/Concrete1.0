import Link from "next/link";
import FileTree from "@/components/builder/FileTree";
import { entriesUpTo } from "@/lib/builder/content";
import { PARTS, STEPS } from "@/lib/builder/steps";

const PIPELINE = `  YOU WILL BUILD, IN THIS ORDER

  ┌─ Setup ──────────┐   ┌─ Data ──────────────────────────┐   ┌─ Model & training ─┐
  │ 1 environment    │   │ 4 tokenizer      7 sample data  │   │ 11 Transformer     │
  │ 2 folders        │──►│ 5 chat template  8 loaders      │──►│ 12 training loop   │
  │ 3 config/device  │   │ 6 tools          9 synthetic    │   │ 13 train (11 min)  │
  └──────────────────┘   │                 10 dataset      │   └─────────┬──────────┘
                         └─────────────────────────────────┘             ▼
  ┌─ Wrap-up ────────┐   ┌─ Application ───────────────────┐   ┌─ Using the model ──┐
  │ 21 docs & make   │◄──│ 16 FastAPI    18 API client     │◄──│ 14 inference       │
  └──────────────────┘   │ 17 Next.js    19 chat UI        │   │ 15 function calling│
                         │               20 dashboard      │   └────────────────────┘
                         └─────────────────────────────────┘`;

export default function BuilderOverview() {
  const totalFiles = STEPS.reduce((n, s) => n + s.files.length, 0);
  const totalMinutes = STEPS.reduce((n, s) => n + s.minutes, 0);
  return (
    <div className="mx-auto max-w-5xl px-8 py-10">
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Model Builder</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Build a language model from an empty folder</h1>
      <p className="mt-3 max-w-3xl text-slate-600">
        Follow {STEPS.length} steps to recreate this whole project yourself: a BPE tokenizer, a Transformer trained from random
        weights on your Mac, function calling, a FastAPI backend and this Next.js app. Every step tells you which folders and files
        to create, gives you the <b>complete code</b> of each file, the commands to run, and the output you should see. Each
        step&apos;s <b>Understand</b> tab explains the theory with diagrams.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [`${STEPS.length}`, "steps"],
          [`${totalFiles}`, "files to create"],
          [`~${Math.round(totalMinutes / 60)} h`, "of focused work"],
          ["0", "pretrained weights"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-2xl font-semibold text-slate-900">{v}</div>
            <div className="text-xs text-slate-500">{l}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={`/model-builder/${STEPS[0].slug}`} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700">
          Start with step 1 →
        </Link>
        <Link href="/model-builder/chapters" className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:border-slate-900">
          Read the chapters first
        </Link>
      </div>

      <h2 className="mt-12 text-lg font-semibold text-slate-900">Before you start</h2>
      <ul className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
        <li className="rounded-lg border border-slate-200 bg-white p-3">🍎 A Mac with Apple Silicon is ideal (training uses the GPU via MPS). Intel, Linux and Windows work on CPU.</li>
        <li className="rounded-lg border border-slate-200 bg-white p-3">🐍 Python 3.10+ (<code className="font-mono text-xs">brew install python@3.11</code>)</li>
        <li className="rounded-lg border border-slate-200 bg-white p-3">🟩 Node.js 18+ for the web app (steps 17–20)</li>
        <li className="rounded-lg border border-slate-200 bg-white p-3">⌨️ A code editor (VS Code) and a terminal. You&apos;ll create files and paste code.</li>
      </ul>

      <h2 className="mt-12 text-lg font-semibold text-slate-900">The plan</h2>
      <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-[12.5px] leading-5 text-slate-800">{PIPELINE}</pre>
      <p className="mt-2 text-xs text-slate-500">
        Build bottom-up and run something after every step. Each step only uses files from earlier steps, so every check works
        the moment you finish it.
      </p>

      <h2 className="mt-12 text-lg font-semibold text-slate-900">Steps</h2>
      <div className="mt-3 space-y-6">
        {PARTS.map((part) => (
          <div key={part}>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{part}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {STEPS.map((s, i) =>
                s.part !== part ? null : (
                  <Link
                    key={s.slug}
                    href={`/model-builder/${s.slug}`}
                    className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-900 hover:shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">{i + 1}</span>
                      <span className="font-medium text-slate-900">{s.title}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">{s.goal}</p>
                    <p className="mt-2 text-[11px] text-slate-400">
                      {s.files.length ? `${s.files.length} file${s.files.length > 1 ? "s" : ""}` : "no new files"} · ~{s.minutes} min
                    </p>
                  </Link>
                ),
              )}
            </div>
          </div>
        ))}
      </div>

      <h2 className="mt-12 text-lg font-semibold text-slate-900">The finished project</h2>
      <p className="mt-1 text-sm text-slate-500">Every file you will create, and the step that creates it. Click a file to jump to its code.</p>
      <div className="mt-3">
        <FileTree entries={entriesUpTo(STEPS.length)} showStepNumbers />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Generated while you work (not created by hand): <code className="font-mono">.venv/</code>,{" "}
        <code className="font-mono">data/generated/</code>, <code className="font-mono">data/processed/</code>,{" "}
        <code className="font-mono">artifacts/</code>, <code className="font-mono">checkpoints/</code>,{" "}
        <code className="font-mono">frontend/node_modules/</code>.
      </p>
    </div>
  );
}
