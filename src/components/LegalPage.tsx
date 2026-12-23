import type { ReactNode } from "react";
import PageMotion from "./PageMotion";
import { Kinetic } from "./ui";

/** Read-mode layout: a section index on the left beam, the text on a measured column. */
export default function LegalPage({
  kicker,
  title,
  lead,
  overview,
  sections,
}: {
  kicker: string;
  title: string[];
  lead: string;
  overview?: { title: string; text: ReactNode };
  sections: { id: string; title: string; body: ReactNode }[];
}) {
  return (
    <PageMotion>
      <section className="pb-14 pt-12 sm:pt-16 lg:pt-20">
        <div className="hall">
          <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
            <span className="node node-live" aria-hidden /> {kicker}
          </p>
          <Kinetic as="h1" lines={title} accent={[title.length - 1]} className="display-xl mt-6" />
          <p className="lede mt-7" data-reveal>
            {lead}
          </p>
        </div>
      </section>

      <section className="section pt-12">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <nav aria-label="On this page" className="lg:col-span-3">
            <ul className="space-y-1 lg:sticky lg:top-28">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="flex items-center gap-3 rounded-lg py-1.5 text-ink-2 hover:text-ink">
                    <span className="node" aria-hidden />
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="lg:col-span-7 lg:col-start-5">
            {overview && (
              <div className="panel-flat mb-12 p-6" data-reveal>
                <h2 className="display-sm">{overview.title}</h2>
                <p className="mt-3 text-ink-2">{overview.text}</p>
              </div>
            )}
            <div className="space-y-12">
              {sections.map((s) => (
                <article key={s.id} id={s.id} className="scroll-mt-28 border-t border-iron pt-6">
                  <h2 className="display-sm">{s.title}</h2>
                  <div className="copy mt-4 space-y-4">{s.body}</div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
