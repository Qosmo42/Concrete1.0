import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Arrow from "@/components/Arrow";
import Frame from "@/components/Frame";
import { posts } from "@/lib/data";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  if (!post) return { title: "Article not found" };
  return { title: post.title, description: post.excerpt };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  if (!post) notFound();

  const more = posts.filter((p) => p.slug !== post.slug).slice(0, 2);

  return (
    <article>
      <header className="container-x max-w-4xl pb-14 pt-40 text-center md:pt-48">
        <p className="eyebrow text-stone">
          {post.category} · {post.date} · {post.readTime}
        </p>
        <h1 className="display line-rise mt-8 overflow-hidden text-5xl md:text-7xl lg:text-8xl">
          <span>{post.title}</span>
        </h1>
        <p className="mx-auto mt-8 max-w-xl text-lg text-ink/70">{post.excerpt}</p>
      </header>

      <div className="container-x">
        <Frame
          src={post.cover}
          alt={post.title}
          preload
          sizes="100vw"
          className="aspect-[4/3] rounded-[24px] md:aspect-[21/9]"
        />
      </div>

      <div className="container-x max-w-2xl py-24">
        {post.body.map((block, i) => (
          <section key={i} className="mb-10">
            {block.heading && <h2 className="display mb-4 text-4xl">{block.heading}</h2>}
            <p
              className={
                i === 0
                  ? "text-xl leading-relaxed first-letter:float-left first-letter:mr-3 first-letter:font-display first-letter:text-7xl first-letter:leading-[0.8] first-letter:text-clay"
                  : "text-lg leading-relaxed text-ink/75"
              }
            >
              {block.text}
            </p>
          </section>
        ))}

        <div className="mt-16 flex items-center justify-between border-t border-ink/15 pt-8">
          <Link href="/journal" className="group inline-flex items-center gap-2 text-sm">
            <Arrow className="rotate-180 transition-transform duration-500 group-hover:-translate-x-1" />
            Back to journal
          </Link>
          <span className="font-display italic text-stone">— Maison Sorel</span>
        </div>
      </div>

      <section className="container-x">
        <p className="eyebrow mb-8 text-stone">Keep reading</p>
        <div className="grid gap-6 md:grid-cols-2">
          {more.map((p) => (
            <Link
              key={p.slug}
              href={`/journal/${p.slug}`}
              className="group flex items-center gap-6 rounded-[20px] bg-linen p-4 transition-colors hover:bg-oat"
            >
              <Frame
                src={p.cover}
                alt={p.title}
                sizes="120px"
                className="aspect-square w-24 shrink-0 rounded-[14px]"
              />
              <div>
                <p className="text-xs text-stone">{p.date}</p>
                <h3 className="mt-1 font-display text-2xl leading-tight">{p.title}</h3>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </article>
  );
}
