import { Quote } from "lucide-react";
import { testimonials } from "@/data/testimonials";
import { SectionHeading } from "./ui";

export function Testimonials() {
  return (
    <section className="section bg-sky/60" aria-label="Client testimonials">
      <div className="container-x">
        <SectionHeading eyebrow="Testimonials" title="Client Experiences & Feedback" center />
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {testimonials.map((t) => (
            <figure key={t.name} className="card relative flex flex-col p-7">
              <Quote className="h-8 w-8 text-accent" aria-hidden />
              <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-ink/90">“{t.quote}”</blockquote>
              <figcaption className="mt-6 flex items-center gap-3 border-t border-slate-200 pt-5">
                <span
                  aria-hidden
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy font-display text-sm font-bold text-white"
                >
                  {t.name
                    .replace(/^(Mr|Ms)\.\s/, "")
                    .split(" ")
                    .map((w) => w[0])
                    .join("")}
                </span>
                <span className="text-sm">
                  <span className="block font-bold text-navy">{t.name}</span>
                  <span className="block text-ink/70">
                    {t.location} · {t.service}
                  </span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
