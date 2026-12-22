"use client";

import { useSite } from "../SiteProvider";
import Reveal from "./Reveal";
import SectionTitle from "./SectionTitle";

export default function Experience() {
  const { t } = useSite();
  const { education } = t.experience;

  return (
    <section id="experience" className="mx-auto max-w-5xl scroll-mt-24 px-6 py-20">
      <Reveal>
        <SectionTitle>{t.experience.title}</SectionTitle>

        {/* A simple timeline: a line on the start side with a dot for each role */}
        <ol className="mt-10 space-y-10 border-s-2 border-brand-200 dark:border-brand-800">
          {t.experience.items.map((job) => (
            <li key={job.role} className="relative ps-8">
              <span className="absolute -start-[9px] top-1.5 h-4 w-4 rounded-full border-2 border-white bg-brand-500 dark:border-brand-950" />
              <h3 className="text-lg font-semibold">{job.role}</h3>
              <p className="text-brand-600 dark:text-brand-300">{job.org}</p>
              <p className="mt-1 text-sm text-brand-500 dark:text-brand-400">{job.period}</p>
              <ul className="mt-4 list-disc space-y-2 ps-5 text-brand-700 marker:text-brand-400 dark:text-brand-200">
                {job.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <h3 className="mt-16 font-semibold text-brand-600 dark:text-brand-300">{t.experience.educationTitle}</h3>
        <div className="mt-4 rounded-2xl border border-brand-100 p-6 dark:border-brand-800">
          <p className="text-lg font-semibold">{education.degree}</p>
          <p className="text-brand-600 dark:text-brand-300">{education.school}</p>
          <p className="mt-1 text-sm text-brand-500 dark:text-brand-400">{education.period}</p>
        </div>
      </Reveal>
    </section>
  );
}
