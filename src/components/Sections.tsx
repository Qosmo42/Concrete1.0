import { useEffect, useState } from "react";
import {
  about,
  advantages,
  assets,
  clients,
  comprehensive,
  coverage,
  customerStories,
  faqs,
  handyman,
  hero,
  introLight,
  introNavy,
  managingDirector,
  process,
  services,
  testimonial,
  whatsapp,
} from "../data/site";
import { Icon, StarRow } from "./Icons";

export function Hero() {
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-navy bg-cover bg-center bg-no-repeat"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(27, 31, 75, 0.96) 0%, rgba(27, 31, 75, 0.84) 55%, rgba(27, 31, 75, 0.96) 100%), url(" +
          assets.hero +
          ")",
        backgroundPosition: "center center",
        backgroundSize: "cover",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div className="site-container relative py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex max-w-full items-center justify-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-2 sm:px-4">
            <span className="h-2 w-2 shrink-0 rounded-full bg-gold" aria-hidden="true" />
            <p className="text-[10px] font-bold uppercase leading-4 tracking-[0.14em] text-gold sm:text-[11px] sm:tracking-[0.2em]">
              {hero.kicker}
            </p>
          </div>

          <h1 className="heading-xl mx-auto mt-6 max-w-4xl leading-[1.05] text-mist">{hero.title}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-[15px] leading-[28px] text-mist/90 sm:text-[16px]">{hero.text}</p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="/contact" className="btn-gold">
              REQUEST A QUOTE
              <Icon name="arrowRight" className="h-4 w-4" />
            </a>
            <a
              href={whatsapp.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-white/25 px-5 text-sm font-bold uppercase text-mist transition-colors hover:border-gold hover:text-gold"
            >
              WHATSAPP US
              <Icon name="arrowRight" className="h-4 w-4" />
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-mist/85">
            {["One accountable team", "Same day response", "Licensed UAE company"].map((item) => (
              <span key={item} className="inline-flex items-center gap-2">
                <Icon name="check" className="h-4 w-4 text-gold" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="relative border-t border-white/15 bg-navy/80">
        <div className="site-container grid sm:grid-cols-3">
          {hero.stats.map((stat, index) => (
            <div
              key={stat.label}
              className={`flex items-center justify-center gap-3 py-5 ${
                index > 0 ? "border-t border-white/15 sm:border-l sm:border-t-0" : ""
              }`}
            >
              <p className="font-display text-2xl font-bold text-gold">{stat.value}</p>
              <p className="max-w-[120px] text-[10px] font-semibold uppercase leading-4 tracking-wide text-mist/75">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function StoriesHero() {
  return (
    <section
      className="relative overflow-hidden bg-navy bg-cover bg-center text-mist"
      style={{
        backgroundImage: `linear-gradient(90deg, rgba(27, 31, 75, 0.96), rgba(35, 40, 94, 0.78)), url(${assets.heroOg})`,
      }}
    >
      <div className="site-container py-12 lg:py-16">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-mist/70">
          <a href="/" className="transition-colors hover:text-gold">
            Home
          </a>
          <span aria-hidden="true">/</span>
          <span className="text-gold">Customer Stories</span>
        </nav>

        <div className="mt-8 max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold">CUSTOMER STORIES</p>
          <h1 className="heading-xl mt-3 leading-none text-mist">Real projects, real results</h1>
          <p className="mt-5 text-[15px] leading-[27px] text-mist/90 sm:text-[16px]">
            From emergency repairs to full fit outs, see how our teams plan, complete and hand over work
            for homes and businesses across Dubai and the UAE.
          </p>
        </div>
      </div>
    </section>
  );
}

export function IntroNavy() {
  return (
    <section className="section-pad bg-navy text-mist">
      <div className="site-container grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <div>
          <p className="text-xs font-bold uppercase tracking-[3px] text-gold">WHO WE ARE</p>
          <h2 className="heading-sm mt-3 leading-tight text-mist md:text-[24px]">{introNavy.title}</h2>
          {introNavy.paragraphs.map((p) => (
            <p key={p} className="mt-5 text-[15px] leading-[27px] text-mist/90">
              {p}
            </p>
          ))}
          <a
            href="/about"
            className="mt-7 inline-flex items-center gap-2 rounded border border-white/40 px-5 py-3 text-sm font-bold uppercase tracking-wide text-white transition-colors hover:border-gold hover:bg-gold hover:text-navy"
          >
            More about us
            <Icon name="arrowRight" className="h-4 w-4" />
          </a>
        </div>

        <div className="relative">
          <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
            <img
              src={assets.sitePhoto}
              alt="HULM ALMUGHTARIB technical work"
              className="h-[300px] w-full object-cover sm:h-[380px] lg:h-[430px]"
            />
          </div>
          <div className="absolute bottom-4 left-4 flex items-center gap-3 rounded-xl border border-white/15 bg-navy/95 px-4 py-3 shadow-xl sm:bottom-5 sm:left-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold/15 text-gold">
              <Icon name="clock" className="h-5 w-5" />
            </span>
            <div className="text-left">
              <p className="text-xs font-bold uppercase leading-4 tracking-wide text-mist">24/7 support</p>
              <p className="text-[11px] leading-4 text-mist/70">Emergency response</p>
            </div>
          </div>
        </div>
      </div>

      <div className="site-container mt-14 border-t border-white/10 pt-14 lg:mt-16 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
          <div data-reveal className="mx-auto w-full max-w-[340px] text-center lg:mx-0">
            <div className="mx-auto aspect-square w-[240px] sm:w-[300px] lg:w-full lg:max-w-[340px]">
              <img
                src={managingDirector.image}
                alt={managingDirector.alt}
                loading="lazy"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="mt-5">
              <p className="font-display text-xl font-semibold text-mist">{managingDirector.name}</p>
              <p className="mt-1 text-sm font-bold uppercase tracking-[0.14em] text-gold">{managingDirector.title}</p>
            </div>
          </div>

          <div data-reveal>
            <p className="text-xs font-bold uppercase tracking-[3px] text-gold">{managingDirector.kicker}</p>
            <h3 className="heading-sm mt-3 leading-tight text-mist md:text-[24px]">
              Leadership driven by expertise and integrity
            </h3>
            <p className="mt-4 text-[13px] font-semibold leading-6 text-gold/90">
              {managingDirector.credentials}
            </p>
            <div className="mt-5 space-y-4">
              {managingDirector.paragraphs.map((p) => (
                <p key={p} className="text-[15px] leading-[27px] text-mist/90">
                  {p}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function IntroLight() {
  return (
    <section className="section-pad bg-mist">
      <div className="site-container mx-auto max-w-5xl text-center">
        <h2 className="heading-sm leading-none text-navy md:text-[24px]">{introLight.title}</h2>
        {introLight.paragraphs.map((p) => (
          <p key={p} className="mt-5 text-[15px] leading-[27px] text-ink">
            {p}
          </p>
        ))}
      </div>
    </section>
  );
}

export function Services() {
  return (
    <section id="services" className="section-pad-lg bg-white">
      <div className="services-container">
        <div className="text-center">
          <h2 className="heading-md text-[30px] font-medium leading-tight">Our Professional Services in Dubai</h2>
          <div className="divider-gold mt-4" />
          <p className="mx-auto mt-5 max-w-3xl text-lg text-ink">
            Multiple expertise. One reliable partner. We cover every stage of a project from requirements to
            completion.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {services.map((service) => (
            <article
              key={service.title}
              className="card-hover flex h-full flex-col rounded-xl border border-slate-100 bg-white p-5 text-left shadow-sm"
            >
              <div className="overflow-hidden rounded-lg bg-mist">
                <img
                  src={service.image}
                  alt={service.alt}
                  loading="lazy"
                  className="aspect-square w-full object-cover transition-transform duration-300 ease-out hover:scale-105"
                />
              </div>
              <h3 className="mt-4 text-xl font-bold text-black">{service.title}</h3>
              <p className="mt-2 flex-1 text-base leading-6 text-ink">{service.text}</p>
              <a
                href={service.href}
                className="mt-4 inline-flex h-11 w-full items-center justify-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2 text-[11px] font-semibold text-link transition-colors hover:bg-navy hover:text-white"
              >
                {service.cta}
                <Icon name="arrowRight" className="h-4 w-4" />
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Handyman() {
  return (
    <section className="relative overflow-hidden bg-white py-16">
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-64 opacity-20"
        style={{
          backgroundImage: "radial-gradient(circle at 20% 100%, #52c5d2 0 2px, transparent 2px)",
          backgroundSize: "20px 20px",
        }}
      />
      <div className="site-container relative">
        <div className="mx-auto max-w-4xl text-center">
          <h2 className="heading-md leading-none text-navy">{handyman.title}</h2>
          <div className="divider-gold mt-4" />
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          <div>
            {handyman.paragraphs.map((p) => (
              <p key={p} className="mb-5 text-[15px] leading-[27px] text-ink">
                {p}
              </p>
            ))}
            <p className="text-[15px] leading-[27px] text-ink">{handyman.closing}</p>
          </div>

          <div className="card-hover rounded-lg border border-slate-100 bg-mist p-7 shadow-sm">
            <h3 className="text-lg font-bold text-navy">{handyman.listTitle}</h3>
            <ul className="mt-5 space-y-3">
              {handyman.jobs.map((job) => (
                <li key={job} className="flex gap-3 text-[15px] leading-6 text-ink">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold text-navy">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  {job}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Comprehensive() {
  return (
    <section className="section-pad bg-mist">
      <div className="site-container">
        <div className="mx-auto max-w-5xl text-center">
          <h2 className="heading-md leading-none text-navy">{comprehensive.title}</h2>
          <div className="divider-gold mt-4" />
          {comprehensive.paragraphs.map((p) => (
            <p key={p} className="mt-5 text-[15px] leading-[27px] text-ink">
              {p}
            </p>
          ))}
        </div>

        <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {comprehensive.quickLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="card-hover flex min-w-0 items-center gap-3 rounded-md border border-navy/10 bg-white p-4 hover:border-gold"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-gold">
                <Icon name={link.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0 break-words text-[13px] font-bold leading-tight text-navy sm:text-sm">{link.label}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function About() {
  return (
    <section id="about" className="bg-navy-deep py-20 text-white">
      <div className="site-container grid gap-12 lg:grid-cols-2">
        <div>
          <h2 className="text-[24px] font-bold leading-none text-mist">{about.whoTitle}</h2>
          {about.whoParagraphs.map((p) => (
            <p key={p} className="mt-5 text-[15px] leading-[27px] text-white/85">
              {p}
            </p>
          ))}
          <div className="mt-7 border-l-2 border-gold pl-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold/80">{about.philosophyLead}</p>
            <p className="mt-2 text-[15px] font-semibold italic leading-7 text-gold">“{about.philosophy}”</p>
          </div>
        </div>
        <div>
          <h2 className="text-[24px] font-bold leading-none text-mist">{about.visionTitle}</h2>
          {about.visionParagraphs.map((p) => (
            <p key={p} className="mt-5 text-[15px] leading-[27px] text-white/85">
              {p}
            </p>
          ))}
          <h2 className="mt-9 text-[24px] font-bold leading-none text-mist">{about.missionTitle}</h2>
          {about.missionParagraphs.map((p) => (
            <p key={p} className="mt-5 text-[15px] leading-[27px] text-white/85">
              {p}
            </p>
          ))}
          <a
            href={about.story.href}
            className="mt-7 inline-flex items-center gap-2 rounded border border-white/50 px-6 py-3 text-sm font-bold uppercase tracking-wide text-white transition-colors hover:bg-white hover:text-navy"
          >
            {about.story.label}
            <Icon name="arrowRight" className="h-4 w-4" />
          </a>
        </div>
      </div>
    </section>
  );
}

export function Process() {
  return (
    <section id="process" className="section-pad bg-white">
      <div className="site-container">
        <div className="mx-auto max-w-5xl text-center">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">{process.kicker}</p>
          <h2 className="heading-xl mt-2 leading-none text-navy">{process.title}</h2>
          <div className="divider-gold mt-5" />
          <p className="mx-auto mt-5 max-w-4xl text-[15px] leading-[27px] text-ink">{process.text}</p>
        </div>

        <ol className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {process.steps.map((step, index) => (
            <li key={step.title} className="card-hover rounded-lg border border-slate-100 bg-mist/50 p-6">
              <span className="text-sm font-bold text-gold-hover">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-lg font-bold leading-snug text-navy">{step.title}</h3>
              <p className="mt-3 text-[15px] leading-6 text-ink">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Advantages() {
  return (
    <section id="why-choose-us" className="bg-navy-deep pb-20 pt-8 text-white">
      <div className="site-container">
        <div className="text-center">
          <p className="text-base font-semibold uppercase tracking-[2px] text-[#52c5d2]">OUR ADVANTAGE</p>
          <h2 className="mt-3 text-[24px] font-medium leading-none text-white">Why Choose HULM Technical Services</h2>
          <div className="divider-gold mt-4" />
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {advantages.map((item) => (
            <div key={item.title} className="card-hover rounded-md border border-white/10 bg-white/[0.03] p-6 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold/10 text-gold">
                <Icon name={item.icon} className="h-7 w-7" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-white">{item.title}</h3>
              <p className="mt-3 text-[15px] leading-[25px] text-white/75">{item.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ClientLogo({ name, logo }: { name: string; logo: string }) {
  return (
    <div className="relative h-28 w-44 shrink-0 rounded-lg border border-slate-100 bg-white shadow-sm sm:h-32 sm:w-52">
      <img
        src={logo}
        alt={`${name} logo`}
        className="absolute left-1/2 top-1/2 h-1/2 w-1/2 -translate-x-1/2 -translate-y-1/2 object-contain grayscale"
      />
    </div>
  );
}

export function Clients() {
  return (
    <section id="clients" className="section-pad bg-white">
      <div className="site-container">
        <div className="text-center">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">OUR CLIENTS</p>
          <h2 className="heading-xl mt-2 leading-none text-navy">Trusted by leading food and bakery brands</h2>
          <div className="divider-gold mt-5" />
        </div>
      </div>

      <div className="mt-12">
        <div className="logo-marquee" aria-label="Client logos">
          <div className="logo-marquee-track">
            {clients.map((client) => (
              <ClientLogo key={client.name} name={client.name} logo={client.logo} />
            ))}
          </div>
          <div className="logo-marquee-track" aria-hidden="true">
            {clients.map((client) => (
              <ClientLogo key={`${client.name}-duplicate`} name={client.name} logo={client.logo} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Testimonial() {
  return (
    <section className="section-pad bg-mist">
      <div className="site-container text-center">
        <h2 className="text-[24px] font-bold leading-none text-navy">{testimonial.kicker}</h2>
        <div className="divider-gold mt-4" />

        <div className="card-hover mx-auto mt-10 max-w-4xl rounded-lg bg-white p-8 shadow-sm md:p-12">
          <StarRow className="h-6 w-6 text-gold" />
          <blockquote className="mt-6 text-[17px] leading-[30px] text-ink md:text-[19px]">
            {testimonial.quote}
          </blockquote>
          <p className="mt-6 font-bold text-navy">{testimonial.name}</p>
        </div>
      </div>
    </section>
  );
}

export function Coverage() {
  return (
    <section id="service-areas" className="section-pad bg-white">
      <div className="site-container">
        <div className="text-center">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">{coverage.eyebrow}</p>
          <h2 className="heading-xl mt-2 leading-none text-navy">{coverage.title}</h2>
          <div className="divider-gold mt-5" />
          <p className="mx-auto mt-5 max-w-4xl text-[15px] leading-[27px] text-ink">{coverage.text}</p>
        </div>

        <div className="mt-12 grid gap-8 md:grid-cols-2">
          {coverage.groups.map((group) => (
            <div key={group.title} className="card-hover rounded-lg border border-slate-100 bg-mist/50 p-7">
              <h3 className="text-xl font-bold text-[#2e3092]">{group.title}</h3>
              <ul className="mt-5 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
                {group.items.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-[15px] text-ink">
                    <Icon name="check" className="h-4 w-4 shrink-0 text-gold-hover" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="section-pad bg-white">
      <div className="site-container max-w-5xl">
        <div className="text-center">
          <h2 className="text-[30px] font-bold uppercase leading-none text-navy">FREQUENTLY ASKED QUESTIONS</h2>
          <div className="divider-gold mt-4" />
        </div>

        <div className="mt-10 space-y-3">
          {faqs.map((faq, index) => {
            const open = openIndex === index;
            return (
              <div key={faq.q} className="card-hover overflow-hidden rounded-md border border-slate-200">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-4 bg-mist/70 px-5 py-4 text-left"
                  aria-expanded={open}
                  onClick={() => setOpenIndex(open ? null : index)}
                >
                  <span className="text-[15px] font-bold text-navy md:text-base">{faq.q}</span>
                  <Icon
                    name="chevronDown"
                    className={`h-5 w-5 shrink-0 text-gold-hover transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </button>
                {open && (
                  <div className="bg-white px-5 py-5 text-[15px] leading-[27px] text-ink">{faq.a}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function CustomerStories() {
  const [index, setIndex] = useState(0);
  const total = customerStories.length;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % total);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [total]);

  const goTo = (next: number) => setIndex((next + total) % total);
  const story = customerStories[index];

  return (
    <section id="stories" className="section-pad bg-mist">
      <div className="site-container">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">CUSTOMER STORIES</p>
          <h2 className="heading-md mt-3 leading-none text-navy">Results our clients can see</h2>
          <div className="divider-gold mt-4" />
          <p className="mt-5 text-[15px] leading-[27px] text-ink">
            From emergency repairs to full fit outs, our clients stay with us because the work is planned, completed
            and handed over without disruption.
          </p>
        </div>

        <div className="mx-auto mt-12 max-w-4xl">
          <article className="rounded-2xl bg-navy p-7 text-white shadow-sm sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <StarRow className="h-5 w-5 text-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-gold">{story.service}</span>
            </div>

            <p className="mt-6 min-h-[96px] text-[17px] leading-[30px] text-mist md:text-[19px]">“{story.quote}”</p>

            <div className="mt-6 flex flex-wrap gap-2">
              {story.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-mist"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="mt-8 flex flex-col gap-5 border-t border-white/15 pt-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-bold text-white">{story.name}</p>
                <p className="mt-1 text-xs text-white/70">
                  {story.role}, {story.location}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Previous story"
                  onClick={() => goTo(index - 1)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 text-white transition-colors hover:border-gold hover:text-gold"
                >
                  <Icon name="arrowRight" className="h-4 w-4 rotate-180" />
                </button>
                <span className="min-w-[52px] text-center text-xs font-semibold tracking-wide text-white/70">
                  {index + 1} / {total}
                </span>
                <button
                  type="button"
                  aria-label="Next story"
                  onClick={() => goTo(index + 1)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 text-white transition-colors hover:border-gold hover:text-gold"
                >
                  <Icon name="arrowRight" className="h-4 w-4" />
                </button>
              </div>
            </div>
          </article>

          <div className="mt-5 flex items-center justify-center gap-2">
            {customerStories.map((item, dotIndex) => (
              <button
                key={item.name}
                type="button"
                aria-label={`Show story ${dotIndex + 1}`}
                aria-pressed={dotIndex === index}
                onClick={() => setIndex(dotIndex)}
                className={`h-2.5 rounded-full transition-all ${
                  dotIndex === index ? "w-7 bg-gold" : "w-2.5 bg-navy/20 hover:bg-navy/40"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="mt-10 text-center">
          <a href="/contact" className="btn-gold">
            START YOUR PROJECT
          </a>
        </div>
      </div>
    </section>
  );
}
