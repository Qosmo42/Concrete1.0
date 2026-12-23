import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Arrow from "@/components/Arrow";
import Frame from "@/components/Frame";
import Reveal from "@/components/Reveal";
import { projects } from "@/lib/data";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) return { title: "Project not found" };
  return { title: project.title, description: project.summary };
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const index = projects.findIndex((p) => p.slug === slug);
  if (index === -1) notFound();

  const project = projects[index];
  const next = projects[(index + 1) % projects.length];

  const facts = [
    { label: "Location", value: project.location },
    { label: "Type", value: project.category },
    { label: "Year", value: project.year },
    { label: "Scale", value: project.area },
  ];

  return (
    <article>
      {/* Title */}
      <header className="container-x pb-14 pt-40 md:pt-48">
        <Link
          href="/projects"
          className="group inline-flex items-center gap-2 text-sm text-stone hover:text-ink"
        >
          <Arrow className="rotate-180 transition-transform duration-500 group-hover:-translate-x-1" />
          All projects
        </Link>
        <h1 className="display line-rise mt-8 overflow-hidden text-6xl md:text-8xl lg:text-[9rem]">
          <span>{project.title}</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-ink/70">{project.summary}</p>
      </header>

      {/* Cover */}
      <div className="container-x">
        <Frame
          src={project.cover}
          alt={project.title}
          preload
          sizes="100vw"
          className="aspect-[4/5] w-full rounded-[24px] sm:aspect-[16/9]"
        />
      </div>

      {/* Facts + story */}
      <section className="container-x grid gap-16 py-24 lg:grid-cols-12">
        <Reveal className="lg:col-span-4">
          <dl className="divide-y divide-ink/10 border-y border-ink/10">
            {facts.map((f) => (
              <div key={f.label} className="flex justify-between py-4 text-sm">
                <dt className="text-stone">{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>

          <p className="eyebrow mt-12 text-stone">Palette</p>
          <ul className="mt-5 flex gap-3">
            {project.palette.map((c) => (
              <li key={c.name} className="group relative">
                <span
                  className="block h-12 w-12 rounded-full ring-1 ring-ink/10"
                  style={{ background: c.hex }}
                />
                <span className="pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap text-[11px] text-stone opacity-0 transition-opacity group-hover:opacity-100">
                  {c.name}
                </span>
              </li>
            ))}
          </ul>

          <p className="eyebrow mt-12 text-stone">Materials</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {project.materials.map((m) => (
              <li key={m} className="rounded-full border border-ink/15 px-3 py-1 text-xs">
                {m}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className="space-y-6 lg:col-span-7 lg:col-start-6" delay={120}>
          <p className="eyebrow text-stone">The story</p>
          {project.story.map((para, i) => (
            <p
              key={i}
              className={
                i === 0
                  ? "display text-3xl leading-snug md:text-4xl"
                  : "text-lg leading-relaxed text-ink/70"
              }
            >
              {para}
            </p>
          ))}
        </Reveal>
      </section>

      {/* Gallery: one arch, two stacked */}
      <section className="container-x grid gap-6 md:grid-cols-2">
        <Reveal>
          <Frame
            src={project.gallery[0]}
            alt={`${project.title} — detail one`}
            zoom
            sizes="(min-width: 768px) 50vw, 100vw"
            className="arch group aspect-[3/4] w-full"
          />
        </Reveal>
        <div className="grid gap-6">
          {project.gallery.slice(1).map((src, i) => (
            <Reveal key={src} delay={(i + 1) * 120}>
              <Frame
                src={src}
                alt={`${project.title} — detail ${i + 2}`}
                sizes="(min-width: 768px) 50vw, 100vw"
                className="aspect-[4/3] w-full rounded-[20px] md:aspect-auto md:h-full md:min-h-[300px]"
              />
            </Reveal>
          ))}
        </div>
      </section>

      {/* Next project */}
      <Link
        href={`/projects/${next.slug}`}
        className="group container-x mt-32 block border-t border-ink/15 pt-14"
      >
        <p className="eyebrow text-stone">Next project</p>
        <div className="mt-6 flex items-center justify-between gap-8">
          <h2 className="display text-5xl transition-all duration-700 group-hover:translate-x-3 group-hover:italic md:text-8xl">
            {next.title}
          </h2>
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-ink text-sand transition-transform duration-700 group-hover:-rotate-45 md:h-24 md:w-24">
            <Arrow className="h-6 w-6" />
          </span>
        </div>
      </Link>
    </article>
  );
}
