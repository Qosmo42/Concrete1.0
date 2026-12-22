import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "@/components/builder/Markdown";
import { listChapters, readChapter } from "@/lib/builder/content";
import { STEPS } from "@/lib/builder/steps";

export async function generateStaticParams() {
  return (await listChapters()).map((c) => ({ slug: c.slug }));
}

export default async function ChapterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const text = await readChapter(slug);
  if (!text) notFound();
  const steps = STEPS.map((s, i) => ({ s, i })).filter(({ s }) => s.chapters.includes(slug));

  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <Link href="/model-builder/chapters" className="hover:text-slate-900">Chapters</Link>
        {steps.length > 0 && (
          <span className="ml-auto flex flex-wrap gap-2">
            Build it:
            {steps.map(({ s, i }) => (
              <Link key={s.slug} href={`/model-builder/${s.slug}`} className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 hover:bg-emerald-200">
                step {i + 1}: {s.title}
              </Link>
            ))}
          </span>
        )}
      </div>
      <article className="rounded-2xl border border-slate-200 bg-white p-8">
        <Markdown source={text} />
      </article>
    </div>
  );
}
