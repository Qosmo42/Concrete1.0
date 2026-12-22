import Link from "next/link";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { Icon } from "./Icon";
import { SafeImage } from "./SafeImage";
import { ArrowLink, SectionHeading } from "./ui";
import { services } from "@/data/services";
import { featuredProjects } from "@/data/projects";
import { approach, processOverview, stats, whyChooseUs, whyClients } from "@/data/site";
import { images } from "@/data/images";
import { whatsappUrl } from "@/data/site";
import { WhatsAppIcon } from "./BrandIcons";

export function StatsBar() {
  return (
    <section aria-label="Experience and qualification highlights" className="relative z-10 bg-white pt-8 sm:pt-10">
      <div className="container-x">
        <ul className="grid gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 shadow-lg sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <li key={s.text} className="flex items-center gap-4 bg-white p-6">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-sky text-brand">
                <Icon name={s.icon} className="h-6 w-6" />
              </span>
              <div>
                <p className="font-display text-2xl font-extrabold leading-none text-navy">
                  {s.value}
                  {s.label && <span className="ml-1.5 text-base font-bold text-brand">{s.label}</span>}
                </p>
                <p className="mt-1.5 text-sm text-ink/75">{s.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ServicesIntro() {
  return (
    <section className="section" aria-labelledby="services-intro-title">
      <div className="container-x">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow-center mb-5!">What We Do</p>
          <h2 id="services-intro-title" className="h2 text-balance leading-snug">
            Comprehensive Civil Engineering &amp; Building Consultancy
          </h2>
          <p className="lead mx-auto mt-6 max-w-2xl leading-8">
            From initial project planning to construction supervision and cost estimation, we offer practical
            civil engineering consultancy solutions to support successful construction projects.
          </p>
        </div>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {services.map((s) => (
            <article key={s.slug} className="card group flex flex-col overflow-hidden transition-shadow hover:shadow-xl">
              <div className="relative aspect-[4/3] overflow-hidden">
                <SafeImage
                  src={s.image}
                  alt={s.imageAlt}
                  fill
                  sizes="(min-width:1280px) 25vw, (min-width:640px) 50vw, 100vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute left-4 top-4 grid h-11 w-11 place-items-center rounded-lg bg-navy text-white ring-2 ring-accent">
                  <Icon name={s.icon} className="h-5 w-5" />
                </span>
              </div>
              <div className="flex flex-1 flex-col p-6">
                <h3 className="text-xl font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/80">{s.short}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {s.highlights.slice(0, 3).map((h) => (
                    <li key={h} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                      {h}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-6">
                  <ArrowLink href={`/services/${s.slug}`}>Learn More</ArrowLink>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-12 text-center">
          <Link href="/services" className="btn-outline">
            View All Services <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function FeaturedProjects() {
  return (
    <section className="section bg-mist" aria-labelledby="featured-title">
      <div className="container-x">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow-center mb-5!">Featured Projects</p>
          <h2 id="featured-title" className="h2 text-balance leading-snug">
            Professional Portfolio Highlights
          </h2>
          <p className="lead mx-auto mt-6 max-w-2xl leading-8">
            A selection of our construction and engineering projects.
          </p>
        </div>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featuredProjects.map((p) => (
            <ProjectCard key={p.slug} p={p} />
          ))}
        </div>

        <div className="mt-12 text-center">
          <Link href="/portfolio" className="btn-primary">
            Explore Full Portfolio <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function ProjectCard({ p, showCategory = true }: { p: (typeof featuredProjects)[number]; showCategory?: boolean }) {
  return (
    <article className="card group flex flex-col overflow-hidden transition-shadow hover:shadow-xl">
      <Link href={`/portfolio/${p.slug}`} className="relative block aspect-[4/3] overflow-hidden" tabIndex={-1} aria-hidden>
        <SafeImage
          src={p.cover}
          alt=""
          fill
          sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw"
          style={{ objectPosition: p.focus }}
          className="object-cover transition-transform duration-500 group-hover:scale-110"
        />
        <span className="absolute inset-0 bg-linear-to-t from-navy/60 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
        <span className="absolute left-3 top-3 rounded bg-white/95 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-navy">
          {p.sample === false ? "Site Photograph" : "Sample Project"}
        </span>
      </Link>
      <div className="flex flex-1 flex-col p-6">
        {showCategory && <p className="text-xs font-bold uppercase tracking-wider text-brand">{p.category}</p>}
        <h3 className={`${showCategory ? "mt-1.5" : ""} text-lg font-bold leading-snug`}>{p.title}</h3>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-ink/70">
          <MapPin className="h-4 w-4" aria-hidden /> {p.location}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink/80">{p.description}</p>
        <div className="mt-auto pt-5">
          <ArrowLink href={`/portfolio/${p.slug}`}>View Details</ArrowLink>
        </div>
      </div>
    </article>
  );
}

export function WhyChooseUs() {
  return (
    <section className="section" aria-label="Why choose us">
      <div className="container-x">
        <SectionHeading eyebrow="Why Choose Us" title="Experience You Can Trust. Engineering You Can Rely On." center />
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {whyChooseUs.map((w) => (
            <div key={w.title} className="card p-7 transition-shadow hover:shadow-lg">
              <span className="grid h-14 w-14 place-items-center rounded-xl bg-sky text-brand">
                <Icon name={w.icon} className="h-7 w-7" />
              </span>
              <h3 className="mt-5 text-lg font-bold">{w.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/80">{w.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

type Step = { icon: string; title: string; text: string };

export function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="relative mt-16 grid gap-10 md:grid-cols-4 md:gap-6">
      {/* horizontal connector (desktop) */}
      <span aria-hidden className="absolute left-[12.5%] right-[12.5%] top-7 hidden h-0.5 bg-brand/25 md:block" />
      {steps.map((s, i) => (
        <li key={s.title} className="relative flex gap-5 md:flex-col md:items-center md:gap-0 md:text-center">
          {/* vertical connector (mobile) */}
          {i < steps.length - 1 && (
            <span aria-hidden className="absolute left-7 top-14 -ml-px h-[calc(100%+1.5rem)] w-0.5 bg-brand/25 md:hidden" />
          )}
          <span className="relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand text-white ring-4 ring-white">
            <Icon name={s.icon} className="h-6 w-6" />
            <span className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-accent text-xs font-extrabold text-navy">
              {i + 1}
            </span>
          </span>
          <div className="md:mt-5">
            <h3 className="text-lg font-bold">{s.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink/80">{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ProcessOverview() {
  return (
    <section className="section bg-mist" aria-label="How we work">
      <div className="container-x">
        <SectionHeading eyebrow="How We Work" title="A Simple, Transparent Process" center>
          Four clear steps from your first conversation to dependable project support.
        </SectionHeading>
        <Timeline steps={processOverview} />
      </div>
    </section>
  );
}

export function ApproachSection() {
  return (
    <section className="section bg-mist" aria-label="Our approach">
      <div className="container-x">
        <SectionHeading eyebrow="How We Work" title="Our Approach to Every Project" center />
        <Timeline steps={approach} />
      </div>
    </section>
  );
}

export function WhyClientsSection() {
  return (
    <section className="section" aria-label="Why clients choose us">
      <div className="container-x">
        <SectionHeading eyebrow="Why Choose Us" title="Why Clients Choose Our Engineering Consultancy" center />
        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {whyClients.map((w) => (
            <div key={w.n} className="card relative overflow-hidden p-7">
              <span aria-hidden className="absolute right-4 top-1 font-display text-6xl font-extrabold text-sky">
                {w.n}
              </span>
              <span className="relative grid h-12 w-12 place-items-center rounded-lg bg-navy text-accent">
                <Icon name={w.icon} className="h-6 w-6" />
              </span>
              <h3 className="relative mt-5 text-lg font-bold">{w.title}</h3>
              <p className="relative mt-2 text-sm leading-relaxed text-ink/80">{w.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CtaBanner() {
  return (
    <section className="relative isolate overflow-hidden bg-navy py-20 text-center text-white" aria-label="Call to action">
      <SafeImage src={images.ctaBackground} alt="" fill sizes="100vw" className="-z-20 object-cover opacity-30" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-b from-navy/80 to-navy/95" />
      <div className="container-x">
        <h2 className="mx-auto max-w-3xl text-3xl font-extrabold text-white! sm:text-4xl">
          Planning Your Next Civil Engineering Project?
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-white/85">
          Get professional engineering guidance and reliable civil engineering consultancy support for your project requirements.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/inquiry" className="btn-accent">
            Request a Consultation
          </Link>
          <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="btn bg-wa text-navy hover:bg-white">
            <WhatsAppIcon className="h-5 w-5" /> Contact Us on WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
}
