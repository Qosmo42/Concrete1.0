import type { Metadata } from "next";
import Link from "next/link";
import Arrow from "@/components/Arrow";
import Frame from "@/components/Frame";
import PageHero from "@/components/PageHero";
import Reveal from "@/components/Reveal";
import { posts } from "@/lib/data";

export const metadata: Metadata = {
  title: "Journal",
  description: "Notes on materials, light and living well, from the Maison Sorel studio.",
};

export default function JournalPage() {
  const [featured, ...rest] = posts;

  return (
    <>
      <PageHero
        eyebrow="Journal"
        title={
          <>
            Notes from <span className="accent">the studio</span>
          </>
        }
        intro="Thoughts on materials, light and the small decisions that make a room feel right."
      />

      {/* Featured post */}
      <section className="container-x">
        <Reveal>
          <Link
            href={`/journal/${featured.slug}`}
            className="group grid items-center gap-10 lg:grid-cols-12"
          >
            <Frame
              src={featured.cover}
              alt={featured.title}
              zoom
              preload
              sizes="(min-width: 1024px) 60vw, 100vw"
              className="aspect-[4/3] rounded-[24px] lg:col-span-7"
            />
            <div className="lg:col-span-5">
              <p className="eyebrow text-stone">
                Featured · {featured.category}
              </p>
              <h2 className="display mt-5 text-5xl transition-all duration-500 group-hover:italic md:text-6xl">
                {featured.title}
              </h2>
              <p className="mt-5 max-w-md leading-relaxed text-ink/70">{featured.excerpt}</p>
              <p className="mt-8 flex items-center gap-3 text-sm">
                {featured.date} <span className="h-px w-6 bg-ink/30" /> {featured.readTime}
              </p>
            </div>
          </Link>
        </Reveal>
      </section>

      {/* The rest */}
      <section className="container-x mt-28 grid gap-x-10 gap-y-16 md:grid-cols-2">
        {rest.map((post, i) => (
          <Reveal key={post.slug} delay={i * 120}>
            <Link href={`/journal/${post.slug}`} className="group block">
              <Frame
                src={post.cover}
                alt={post.title}
                zoom
                sizes="(min-width: 768px) 50vw, 100vw"
                className="aspect-[3/2] rounded-[20px]"
              />
              <p className="eyebrow mt-6 text-stone">
                {post.category} · {post.readTime}
              </p>
              <h3 className="display mt-3 text-4xl">{post.title}</h3>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-ink/65">{post.excerpt}</p>
              <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium">
                Read article
                <Arrow className="transition-transform duration-500 group-hover:translate-x-1" />
              </span>
            </Link>
          </Reveal>
        ))}
      </section>
    </>
  );
}
