import Link from "next/link";
import { notFound } from "next/navigation";
import CodeFile from "@/components/builder/CodeFile";
import CommandBlock from "@/components/builder/CommandBlock";
import FileTree from "@/components/builder/FileTree";
import Markdown from "@/components/builder/Markdown";
import MarkComplete from "@/components/builder/MarkComplete";
import StepTabs from "@/components/builder/StepTabs";
import { entriesUpTo, listChapters, readChapter } from "@/lib/builder/content";
import { stepIndex, STEPS } from "@/lib/builder/steps";

export function generateStaticParams() {
  return STEPS.map((s) => ({ step: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const i = stepIndex(step);
  return { title: i < 0 ? "Model Builder" : `Step ${i + 1}: ${STEPS[i].title} — Model Builder` };
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-sm text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function StepPage({ params }: { params: Promise<{ step: string }> }) {
  const { step: slug } = await params;
  const i = stepIndex(slug);
  if (i < 0) notFound();
  const step = STEPS[i];
  const num = i + 1;
  const prev = STEPS[i - 1];
  const next = STEPS[i + 1];

  const chapterMeta = (await listChapters()).filter((c) => step.chapters.includes(c.slug));
  const chapterTexts = await Promise.all(step.chapters.map(readChapter));
  let section = 0;

  const build = (
    <div>
      <Section n={++section} title="Why this step">
        <ul className="space-y-2">
          {step.why.map((w) => (
            <li key={w} className="flex gap-2 text-sm text-slate-700">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
        {step.diagram && (
          <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-[12.5px] leading-5 text-slate-800">
            {step.diagram}
          </pre>
        )}
      </Section>

      {step.commands && step.commands.length > 0 && (
        <Section n={++section} title="Run these commands">
          <div className="space-y-3">
            {step.commands.map((c) => (
              <CommandBlock key={c.cmd} check={c} />
            ))}
          </div>
        </Section>
      )}

      {(step.files.length > 0 || step.folders?.length) && (
        <Section n={++section} title="Where the new files go">
          <p className="mb-3 text-sm text-slate-600">
            Your project after this step. <span className="rounded bg-emerald-600 px-1 text-[10px] font-bold text-white">NEW</span>{" "}
            marks what you create now; everything else comes from earlier steps.
          </p>
          <FileTree entries={entriesUpTo(num)} highlightStep={num} />
          {step.folders && step.folders.length > 0 && !step.commands?.some((c) => c.cmd.startsWith("mkdir")) && (
            <div className="mt-3">
              <CommandBlock check={{ cmd: `mkdir -p ${step.folders.join(" ")}`, note: "Create the new folders first." }} />
            </div>
          )}
        </Section>
      )}

      {step.files.length > 0 && (
        <Section n={++section} title={`Create ${step.files.length === 1 ? "the file" : `the ${step.files.length} files`}`}>
          <p className="mb-4 text-sm text-slate-600">
            Create each file at the exact path shown and paste the complete code. Read the comments: they explain every part.
          </p>
          <div className="space-y-6">
            {step.files.map((f, k) => (
              <CodeFile key={f.path} path={f.path} why={f.why} index={k + 1} />
            ))}
          </div>
        </Section>
      )}

      <Section n={++section} title="Check that it works">
        <div className="space-y-3">
          {step.checks.map((c) => (
            <CommandBlock key={c.cmd} check={c} />
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Run every command from the project root with the virtual environment active (<code className="font-mono">source .venv/bin/activate</code>),
          unless the command itself does <code className="font-mono">cd frontend</code>. Exact numbers can differ slightly if you changed any data or setting.
        </p>
      </Section>

      {step.tip && (
        <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <b>Tip:</b> {step.tip}
        </div>
      )}
    </div>
  );

  const learn = (
    <div className="space-y-12">
      {chapterTexts.map((text, k) =>
        text ? (
          <article key={step.chapters[k]} className="rounded-2xl border border-slate-200 bg-white p-8">
            <Markdown source={text} />
          </article>
        ) : null,
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-8 py-8">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <Link href="/model-builder" className="hover:text-slate-900">Model Builder</Link>
        <span>/</span>
        <span>{step.part}</span>
        <span>/</span>
        <span className="font-medium text-slate-700">Step {num} of {STEPS.length}</span>
        <span className="ml-auto rounded-full bg-slate-200/70 px-2 py-0.5">~{step.minutes} min</span>
      </div>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
        <span className="text-slate-400">{num}.</span> {step.title}
      </h1>
      <p className="mt-2 text-base text-slate-600">🎯 {step.goal}</p>

      <div className="mt-6">
        <StepTabs
          build={build}
          learn={learn}
          learnLabel={chapterMeta.map((c) => `Ch. ${c.number}`).join(", ") || "theory"}
        />
      </div>

      <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6">
        {prev ? (
          <Link href={`/model-builder/${prev.slug}`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:border-slate-900">
            ← {prev.title}
          </Link>
        ) : (
          <span />
        )}
        <MarkComplete slug={step.slug} />
        {next ? (
          <Link href={`/model-builder/${next.slug}`} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
            Next: {next.title} →
          </Link>
        ) : (
          <Link href="/" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Open your chat app →
          </Link>
        )}
      </footer>
    </div>
  );
}
