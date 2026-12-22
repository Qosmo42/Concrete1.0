"use client";

import { useSite } from "../SiteProvider";
import Reveal from "./Reveal";
import SectionTitle from "./SectionTitle";

export default function About() {
  const { t } = useSite();

  return (
    <section id="about" className="mx-auto max-w-5xl scroll-mt-24 px-6 py-20">
      <Reveal>
        <SectionTitle>{t.about.title}</SectionTitle>
        <p className="mt-8 max-w-3xl text-lg leading-relaxed text-brand-700 dark:text-brand-200">{t.about.text}</p>

        <h3 className="mt-12 font-semibold text-brand-600 dark:text-brand-300">{t.about.skillsTitle}</h3>
        <div className="mt-5 grid gap-6 sm:grid-cols-2">
          {t.about.skills.map((group) => (
            <div key={group.group}>
              <p className="text-sm text-brand-500 dark:text-brand-400">{group.group}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {group.items.map((item) => (
                  <li
                    key={item}
                    className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800 dark:bg-brand-900 dark:text-brand-100"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  );
}
