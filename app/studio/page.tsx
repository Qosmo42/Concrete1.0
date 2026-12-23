import type { Metadata } from "next";
import Frame from "@/components/Frame";
import PageHero from "@/components/PageHero";
import Reveal from "@/components/Reveal";
import { images, stats, studio, team } from "@/lib/data";

export const metadata: Metadata = {
  title: "Studio",
  description: "The people and principles behind Maison Sorel.",
};

const principles = [
  {
    title: "Less, but warmer",
    text: "We edit until only the essential remains — then make sure what remains feels generous.",
  },
  {
    title: "Material first",
    text: "Stone, timber, plaster and linen chosen for how they feel underfoot and in the hand, and how they age.",
  },
  {
    title: "Made by hand",
    text: "Most of our furniture is drawn in the studio and built by a small circle of independent makers.",
  },
  {
    title: "Designed to stay",
    text: "No trends to chase. We design rooms you won't want to redo in five years.",
  },
];

export default function StudioPage() {
  return (
    <>
      <PageHero
        eyebrow="The studio"
        title={
          <>
            Quiet rooms, <span className="accent">loud</span> details
          </>
        }
        intro={`${studio.name} is a small interior design practice founded in 2014. We believe the best interiors feel inevitable — as if they could never have been any other way.`}
      />

      {/* Wide image with overlapping statement */}
      <section className="container-x">
        <Reveal>
          <Frame
            src={images.studio}
            alt="A calm, light-filled living space"
            preload
            sizes="100vw"
            className="aspect-[4/5] w-full rounded-[24px] sm:aspect-[21/9]"
          />
        </Reveal>
        <Reveal className="relative z-10 -mt-20 ml-auto max-w-xl rounded-[20px] bg-sand p-8 shadow-xl shadow-ink/5 md:-mt-32 md:mr-12 md:p-12">
          <p className="display text-3xl leading-snug md:text-4xl">
            &ldquo;A home should feel like the people in it, only{" "}
            <span className="accent">a little calmer</span>.&rdquo;
          </p>
          <p className="eyebrow mt-6 text-stone">Elena Sorel, Founder</p>
        </Reveal>
      </section>

      {/* Stats */}
      <section className="container-x py-28">
        <dl className="grid grid-cols-2 gap-10 border-y border-ink/10 py-14 md:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 100}>
              <dd className="display text-7xl md:text-8xl">
                {s.value}
                <span className="text-clay">{s.suffix}</span>
              </dd>
              <dt className="mt-3 text-sm text-stone">{s.label}</dt>
            </Reveal>
          ))}
        </dl>
      </section>

      {/* Principles */}
      <section className="container-x grid gap-16 lg:grid-cols-12">
        <Reveal className="lg:col-span-4">
          <p className="eyebrow text-stone">What we believe</p>
          <h2 className="display mt-4 text-5xl md:text-6xl">
            Four <span className="accent">principles</span>
          </h2>
        </Reveal>
        <div className="grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:col-span-8">
          {principles.map((p, i) => (
            <Reveal key={p.title} delay={i * 100}>
              <span className="text-xs text-clay">0{i + 1}</span>
              <h3 className="display mt-3 text-3xl">{p.title}</h3>
              <p className="mt-3 leading-relaxed text-ink/65">{p.text}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Team */}
      <section className="container-x pt-32">
        <Reveal className="mb-16 text-center">
          <p className="eyebrow text-stone">The people</p>
          <h2 className="display mt-4 text-5xl md:text-6xl">
            Small team, <span className="accent">big care</span>
          </h2>
        </Reveal>
        <div className="grid gap-12 md:grid-cols-3">
          {team.map((m, i) => (
            <Reveal key={m.name} delay={i * 120} className="group text-center">
              <div className="arch relative mx-auto flex aspect-[3/4] w-full max-w-[280px] items-center justify-center overflow-hidden bg-linen transition-colors duration-700 group-hover:bg-oat">
                <span className="display text-8xl italic text-clay transition-transform duration-700 ease-(--ease-soft) group-hover:scale-110">
                  {m.initials}
                </span>
                <span className="absolute bottom-6 h-px w-10 bg-clay/60" />
              </div>
              <h3 className="display mt-8 text-3xl">{m.name}</h3>
              <p className="eyebrow mt-2 text-stone">{m.role}</p>
              <p className="mx-auto mt-4 max-w-xs text-sm leading-relaxed text-ink/65">{m.bio}</p>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
}
