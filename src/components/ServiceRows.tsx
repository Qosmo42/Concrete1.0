import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { sectors, services, type Service } from "@/data/services";
import { SectionHeading } from "./ui";
import { SafeImage } from "./SafeImage";
import { Icon } from "./Icon";

export function inquiryHref(service: string) {
  return `/inquiry?service=${encodeURIComponent(service)}#inquiry-form`;
}

export function ServiceRows() {
  return (
    <div className="divide-y divide-slate-200">
      {services.map((s, i) => (
        <article key={s.slug} id={s.slug} className="section py-14! sm:py-20!">
          <div className="container-x grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className={i % 2 ? "lg:order-2" : ""}>
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl shadow-xl">
                <SafeImage src={s.image} alt={s.imageAlt} fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover" />
                <span className="absolute left-5 top-5 font-display text-5xl font-extrabold text-white/90 drop-shadow">{s.number}</span>
              </div>
            </div>
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-lg bg-navy text-accent">
                <Icon name={s.icon} className="h-6 w-6" />
              </span>
              <h2 className="mt-4 text-3xl font-extrabold">{s.title}</h2>
              <p className="mt-3 text-base leading-relaxed text-ink/80">{s.short}</p>
              <ul className="mt-6 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                {s.highlights.map((h) => (
                  <li key={h} className="flex gap-2 text-sm font-medium">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                    {h}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={inquiryHref(s.inquiryValue)} className="btn-primary">
                  {s.cta}
                </Link>
                <Link href={`/services/${s.slug}`} className="btn-outline">
                  Service Details
                </Link>
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function SectorsSection() {
  return (
    <section className="section bg-mist" aria-labelledby="sectors-title">
      <div className="container-x">
        <SectionHeading eyebrow="Sectors of Experience" title="Where Our Experience Applies" center />
        <ul id="sectors-title" className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {sectors.map((x) => (
            <li key={x.label} className="card flex items-start gap-4 p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy text-accent">
                <Icon name={x.icon} className="h-5 w-5" />
              </span>
              <span className="pt-1 text-[15px] font-semibold leading-snug text-navy">{x.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ServiceDetailBody({ s }: { s: Service }) {
  return (
    <div className="container-x grid gap-12 py-16 lg:grid-cols-[7fr_5fr]">
      <div>
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl shadow-xl">
          <SafeImage src={s.image} alt={s.imageAlt} fill priority sizes="(min-width:1024px) 58vw, 100vw" className="object-cover" />
        </div>
        <h2 className="mt-10 text-2xl font-extrabold">Overview</h2>
        <p className="mt-3 text-base leading-relaxed text-ink/85">{s.overview}</p>
        <h2 className="mt-10 text-2xl font-extrabold">Key Deliverables</h2>
        <ul className="mt-4 space-y-3">
          {s.deliverables.map((d) => (
            <li key={d} className="flex gap-3 rounded-lg bg-mist px-4 py-3 text-[15px]">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden />
              {d}
            </li>
          ))}
        </ul>
      </div>
      <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start">
        <div className="card p-6">
          <h2 className="text-lg font-bold">Service Highlights</h2>
          <ul className="mt-4 space-y-2.5">
            {s.highlights.map((h) => (
              <li key={h} className="flex gap-2 text-sm font-medium">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                {h}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl bg-navy p-6 text-white">
          <h2 className="text-lg font-bold text-white!">Interested in this service?</h2>
          <p className="mt-2 text-sm text-white/80">Tell us about your project and we will respond to discuss your requirements.</p>
          <Link href={inquiryHref(s.inquiryValue)} className="btn-accent mt-5 w-full">
            {s.cta} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </aside>
    </div>
  );
}
