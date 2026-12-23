import Link from "next/link";
import type { CSSProperties } from "react";
import Arrow from "@/components/Arrow";
import BespokeBand from "@/components/BespokeBand";
import Frame from "@/components/Frame";
import Marquee from "@/components/Marquee";
import Reveal from "@/components/Reveal";
import RotatingBadge from "@/components/RotatingBadge";
import WorksList from "@/components/WorksList";
import {
  images,
  materials,
  posts,
  process,
  projects,
  services,
  stats,
  testimonial,
} from "@/lib/data";

const heroLines = [
  <>Interiors that</>,
  <>
    give <span className="accent">shape</span>
  </>,
  <>to how you live.</>,
];

const features = [
  { label: "Natural materials", icon: "M12 21c-4-3-7-7-7-11a7 7 0 0 1 14 0c0 4-3 8-7 11Zm0-15v15" },
  { label: "Bespoke furniture", icon: "M4 11h16v5H4zM6 16v4M18 16v4M6 11V7h12v4" },
  { label: "Turnkey delivery", icon: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01" },
];

export default function Home() {
  return (
    <>
      {/* ---------------- HERO ---------------- */}
      <section className="relative overflow-hidden bg-ink text-sand">
        {/* faint architectural lines */}
        <svg
          aria-hidden
          className="absolute -right-40 top-0 h-full w-[900px] text-sand/[0.05]"
          viewBox="0 0 600 800"
          fill="none"
          stroke="currentColor"
        >
          <path d="M100 800V300a200 200 0 0 1 400 0v500" />
          <path d="M160 800V310a140 140 0 0 1 280 0v490" />
          <path d="M220 800V320a80 80 0 0 1 160 0v480" />
        </svg>

        <div className="container-x relative grid min-h-[100svh] items-center gap-16 pb-16 pt-36 lg:grid-cols-12 lg:pt-28">
          <div className="lg:col-span-7">
            <p className="eyebrow page-in flex items-center gap-3 text-clay">
              <span className="h-px w-10 bg-clay" />
              Interior design studio · Est. 2014
            </p>

            <h1 className="display mt-8 text-[15vw] sm:text-7xl lg:text-[7.4rem]">
              {heroLines.map((line, i) => (
                <span key={i} className="line-rise block overflow-hidden pb-2">
                  <span style={{ "--delay": `${150 + i * 120}ms` } as CSSProperties}>{line}</span>
                </span>
              ))}
            </h1>

            <p
              className="page-in mt-8 max-w-md text-base leading-relaxed text-sand/70"
              style={{ animationDelay: "550ms" }}
            >
              We design calm, characterful homes and hospitality spaces from honest materials —
              with an obsessive eye for the details you feel before you notice.
            </p>

            <div
              className="page-in mt-10 flex flex-wrap items-center gap-6"
              style={{ animationDelay: "700ms" }}
            >
              <Link href="/projects" className="btn btn-clay">
                View our projects <Arrow />
              </Link>
              <Link href="/studio" className="link-underline pb-1 text-sm text-sand/80">
                Our approach
              </Link>
            </div>

            <ul
              className="page-in mt-16 grid max-w-lg grid-cols-3 gap-6 border-t border-sand/10 pt-8"
              style={{ animationDelay: "850ms" }}
            >
              {features.map((f) => (
                <li key={f.label} className="flex items-center gap-3 text-xs text-sand/70">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-6 w-6 shrink-0 text-clay"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.1"
                    aria-hidden
                  >
                    <path d={f.icon} />
                  </svg>
                  {f.label}
                </li>
              ))}
            </ul>
          </div>

          {/* Image composition */}
          <div className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
            <div className="page-in relative" style={{ animationDelay: "300ms" }}>
              <Frame
                src={images.hero}
                alt="Warm living room with oak and linen"
                preload
                sizes="(min-width: 1024px) 40vw, 90vw"
                className="arch aspect-[3/4] w-full"
              />
              <p className="absolute -right-2 top-1/2 hidden origin-right translate-x-full -rotate-90 text-[10px] uppercase tracking-[0.4em] text-sand/40 xl:block">
                The Linden House — Copenhagen
              </p>
            </div>

            <div
              className="page-in absolute -bottom-10 -left-6 w-40 rounded-[18px] border-[6px] border-ink sm:w-48"
              style={{ animationDelay: "600ms" }}
            >
              <Frame
                src={images.heroSmall}
                alt="Detail of a lounge chair"
                sizes="200px"
                className="aspect-square w-full rounded-[12px]"
              />
            </div>

            <RotatingBadge className="absolute -top-6 right-2 sm:-right-6" />
          </div>
        </div>
      </section>

      <Marquee />

      {/* ---------------- STORY ---------------- */}
      <section className="container-x py-28 md:py-36">
        <Reveal>
          <div className="grid overflow-hidden rounded-[28px] bg-linen lg:grid-cols-2">
            <Frame
              src={images.craft}
              alt="Shelves styled with ceramics and books"
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="min-h-[380px]"
            />
            <div className="flex flex-col justify-center p-8 md:p-14">
              <p className="eyebrow text-stone">Our story</p>
              <h2 className="display mt-5 text-5xl md:text-6xl">
                Rooms with <span className="accent">a sense</span> of calm
              </h2>
              <p className="mt-6 max-w-md leading-relaxed text-ink/70">
                Maison Sorel is a small, independent studio. We take on a handful of projects a year
                so that every one gets our full attention — from the plan of a house down to the
                weave of a curtain.
              </p>
              <dl className="mt-12 grid grid-cols-2 gap-8 sm:grid-cols-4">
                {stats.map((s) => (
                  <div key={s.label}>
                    <dt className="sr-only">{s.label}</dt>
                    <dd className="display text-5xl">
                      {s.value}
                      <span className="text-clay">{s.suffix}</span>
                    </dd>
                    <dd className="mt-2 text-xs leading-snug text-stone">{s.label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ---------------- SELECTED WORKS ---------------- */}
      <section className="container-x">
        <Reveal className="mb-14 flex items-end justify-between gap-6">
          <div>
            <p className="eyebrow text-stone">Portfolio</p>
            <h2 className="display mt-4 text-5xl md:text-7xl">
              Selected <span className="accent">works</span>
            </h2>
          </div>
          <Link href="/projects" className="link-underline hidden pb-1 text-sm sm:block">
            View all projects
          </Link>
        </Reveal>
        <Reveal>
          <WorksList items={projects.slice(0, 5)} />
        </Reveal>
      </section>

      {/* ---------------- SERVICES ---------------- */}
      <section className="container-x py-28 md:py-36">
        <div className="grid gap-16 lg:grid-cols-12">
          <Reveal className="lg:col-span-4">
            <p className="eyebrow text-stone">What we do</p>
            <h2 className="display mt-4 text-5xl md:text-6xl">
              From a single room to a <span className="accent">whole</span> house
            </h2>
            <Link href="/services" className="btn btn-line mt-10">
              Explore services <Arrow />
            </Link>
          </Reveal>

          <div className="grid gap-px overflow-hidden rounded-[20px] bg-ink/10 sm:grid-cols-2 lg:col-span-8">
            {services.map((s, i) => (
              <Reveal key={s.title} delay={i * 100} className="h-full">
                <div className="group h-full bg-sand p-8 transition-colors duration-700 hover:bg-linen md:p-10">
                  <span className="accent text-4xl">{s.no}</span>
                  <h3 className="mt-8 text-lg font-medium">{s.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink/65">{s.blurb}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- MATERIAL LIBRARY ---------------- */}
      <section className="bg-linen py-28 md:py-36">
        <div className="container-x">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="eyebrow text-stone">The material library</p>
            <h2 className="display mt-4 text-5xl md:text-6xl">
              A palette we keep <span className="accent">returning</span> to
            </h2>
            <p className="mt-6 text-ink/65">
              Natural, tactile and made to age well. These six materials appear in almost every
              space we design.
            </p>
          </Reveal>

          <ul className="mt-20 grid grid-cols-2 gap-x-6 gap-y-14 sm:grid-cols-3 lg:grid-cols-6">
            {materials.map((m, i) => (
              <li key={m.name}>
                <Reveal delay={i * 80} className="group flex flex-col items-center text-center">
                  <span
                    className="relative block aspect-square w-full max-w-[150px] rounded-full shadow-[inset_0_-12px_30px_rgba(0,0,0,0.12)] transition-transform duration-700 ease-(--ease-soft) group-hover:-translate-y-2"
                    style={{
                      background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.35), transparent 55%), ${m.tone}`,
                    }}
                  />
                  <span className="mt-6 font-display text-2xl">{m.name}</span>
                  <span className="mt-1 text-xs text-stone">{m.note}</span>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------------- PROCESS ---------------- */}
      <section className="container-x py-28 md:py-36">
        <Reveal className="mb-16 max-w-xl">
          <p className="eyebrow text-stone">How we work</p>
          <h2 className="display mt-4 text-5xl md:text-6xl">
            Four quiet <span className="accent">steps</span>
          </h2>
        </Reveal>
        <ol className="grid gap-12 md:grid-cols-4 md:gap-8">
          {process.map((p, i) => (
            <li key={p.step}>
              <Reveal delay={i * 120}>
                <div className="flex items-center gap-4">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-ink/20 text-xs">
                    {p.step}
                  </span>
                  <span className="h-px flex-1 bg-ink/15" />
                </div>
                <h3 className="display mt-8 text-4xl">{p.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink/65">{p.text}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------------- TESTIMONIAL ---------------- */}
      <section className="container-x pb-28 md:pb-36">
        <Reveal className="mx-auto max-w-4xl text-center">
          <span aria-hidden className="accent block text-[8rem] leading-[0.5]">
            &ldquo;
          </span>
          <blockquote className="display mt-6 text-4xl leading-[1.15] md:text-[3.4rem]">
            {testimonial.quote}
          </blockquote>
          <p className="eyebrow mt-10 text-stone">
            {testimonial.author} — {testimonial.project}
          </p>
        </Reveal>
      </section>

      <BespokeBand />

      {/* ---------------- JOURNAL ---------------- */}
      <section className="container-x pt-28 md:pt-36">
        <Reveal className="mb-12 flex items-end justify-between gap-6">
          <h2 className="display text-5xl md:text-6xl">
            From the <span className="accent">journal</span>
          </h2>
          <Link href="/journal" className="link-underline pb-1 text-sm">
            Read all
          </Link>
        </Reveal>
        <div className="grid gap-6 lg:grid-cols-3">
          {posts.map((post, i) => (
            <Reveal key={post.slug} delay={i * 100}>
              <Link
                href={`/journal/${post.slug}`}
                className="group flex gap-5 rounded-[20px] bg-linen p-4 transition-colors duration-500 hover:bg-oat"
              >
                <Frame
                  src={post.cover}
                  alt={post.title}
                  zoom
                  sizes="140px"
                  className="aspect-[4/5] w-28 shrink-0 rounded-[14px] sm:w-32"
                />
                <div className="flex flex-col py-1">
                  <span className="text-[11px] text-stone">{post.date}</span>
                  <h3 className="mt-2 font-display text-2xl leading-tight">{post.title}</h3>
                  <span className="mt-auto flex items-center gap-2 pt-4 text-xs font-medium">
                    Read article
                    <Arrow className="transition-transform duration-500 group-hover:translate-x-1" />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
}
