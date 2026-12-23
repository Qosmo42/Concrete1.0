import type { Metadata } from "next";
import Link from "next/link";
import Arrow from "@/components/Arrow";
import BespokeBand from "@/components/BespokeBand";
import PageHero from "@/components/PageHero";
import Reveal from "@/components/Reveal";
import { process, services } from "@/lib/data";

export const metadata: Metadata = {
  title: "Services",
  description: "Full interior design, renovation, styling and hospitality design.",
};

const faqs = [
  {
    q: "Do you work outside your home city?",
    a: "Yes. Around half of our projects are abroad. We visit site at key moments and run everything else with clear, regular updates.",
  },
  {
    q: "How are your fees structured?",
    a: "We charge a fixed design fee agreed at the start, based on the scope of the project. Procurement is billed transparently, at trade price plus a handling fee.",
  },
  {
    q: "How long does a project take?",
    a: "A single room can be designed and styled in eight to ten weeks. Full homes and renovations usually take six to eighteen months, depending on build work.",
  },
  {
    q: "Can we keep some of our existing furniture?",
    a: "Always. The pieces you already love often become the starting point for the whole scheme.",
  },
];

export default function ServicesPage() {
  return (
    <>
      <PageHero
        eyebrow="Services"
        title={
          <>
            Considered, <span className="accent">end to end</span>
          </>
        }
        intro="Whether you need a full renovation or the finishing touches on a single room, every service is built around the same slow, careful way of working."
      >
        <Link href="/contact" className="btn btn-ink">
          Discuss your project <Arrow />
        </Link>
      </PageHero>

      {/* Service rows */}
      <section className="container-x">
        <ul className="border-t border-ink/15">
          {services.map((s, i) => (
            <li key={s.title} className="border-b border-ink/15">
              <Reveal delay={i * 60} className="grid gap-8 py-14 md:grid-cols-12 md:py-20">
                <span className="accent text-6xl md:col-span-2">{s.no}</span>
                <div className="md:col-span-5">
                  <h2 className="display text-4xl md:text-5xl">{s.title}</h2>
                  <p className="mt-5 max-w-md leading-relaxed text-ink/70">{s.blurb}</p>
                </div>
                <ul className="space-y-3 text-sm md:col-span-4 md:col-start-9">
                  {s.includes.map((item) => (
                    <li key={item} className="flex items-center gap-3">
                      <span className="h-1.5 w-1.5 rounded-full bg-clay" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </li>
          ))}
        </ul>
      </section>

      {/* Process on dark */}
      <section className="mt-28 bg-ink py-28 text-sand md:mt-36 md:py-36">
        <div className="container-x">
          <Reveal className="max-w-2xl">
            <p className="eyebrow text-clay">The process</p>
            <h2 className="display mt-4 text-5xl md:text-7xl">
              Calm from <span className="accent">start</span> to finish
            </h2>
          </Reveal>
          <ol className="mt-20 grid gap-px overflow-hidden rounded-[20px] bg-sand/10 md:grid-cols-4">
            {process.map((p, i) => (
              <li key={p.step} className="bg-ink">
                <Reveal delay={i * 120} className="h-full p-8 md:p-10">
                  <span className="display text-7xl text-sand/15">{p.step}</span>
                  <h3 className="display mt-10 text-3xl">{p.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-sand/65">{p.text}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="container-x grid gap-16 py-28 md:py-36 lg:grid-cols-12">
        <Reveal className="lg:col-span-4">
          <h2 className="display text-5xl md:text-6xl">
            Good <span className="accent">questions</span>
          </h2>
        </Reveal>
        <div className="lg:col-span-7 lg:col-start-6">
          {faqs.map((f) => (
            <details key={f.q} className="group border-b border-ink/15 py-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="relative h-4 w-4 shrink-0">
                  <span className="absolute left-0 top-1/2 h-px w-4 bg-ink" />
                  <span className="absolute left-0 top-1/2 h-px w-4 rotate-90 bg-ink transition-transform duration-500 group-open:rotate-0" />
                </span>
              </summary>
              <p className="mt-4 max-w-xl leading-relaxed text-ink/65">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <BespokeBand />
    </>
  );
}
