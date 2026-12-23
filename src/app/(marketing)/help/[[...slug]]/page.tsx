import Link from "next/link";
import { notFound } from "next/navigation";
import { helpArticles } from "@/lib/help-data";

type Props = {
  params: Promise<{ slug?: string[] }>;
};

export function generateStaticParams() {
  return [
    { slug: [] },
    ...helpArticles.map((article) => ({
      slug: article.slug,
    })),
  ];
}

export default async function HelpPage({
  params,
}: Props) {
  const { slug } = await params;

  if (!slug || slug.length === 0) {
    return (
      <main className="mx-auto max-w-5xl px-6 py-16">
        <h1 className="text-center text-4xl font-bold">
          Help Centre
        </h1>

        <p className="mt-4 text-center text-slate-600">
          Find answers to common CampusMart questions.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {helpArticles.map((article) => (
            <Link
              key={article.slug.join("/")}
              href={`/help/${article.slug.join("/")}`}
              className="rounded-xl border border-slate-200 bg-white p-6 transition hover:border-blue-500 hover:shadow-md"
            >
              <h2 className="text-lg font-semibold">
                {article.title}
              </h2>

              <p className="mt-3 text-sm text-blue-600">
                Read Article →
              </p>
            </Link>
          ))}
        </div>
      </main>
    );
  }

  const article = helpArticles.find(
    (item) => item.slug.join("/") === slug.join("/")
  );

  if (!article) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <Link
        href="/help"
        className="text-sm font-medium text-blue-600"
      >
        ← Back to Help Centre
      </Link>

      <article className="mt-8 rounded-xl border border-slate-200 bg-white p-8">
        <h1 className="text-3xl font-bold">
          {article.title}
        </h1>

        <p className="mt-6 leading-relaxed text-slate-600">
          {article.content}
        </p>
      </article>
    </main>
  );
}