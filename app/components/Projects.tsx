"use client";

import Image from "next/image";
import { useSite } from "../SiteProvider";
import Reveal from "./Reveal";
import SectionTitle from "./SectionTitle";

export default function Projects() {
  const { t } = useSite();

  return (
    <section id="projects" className="mx-auto max-w-5xl scroll-mt-24 px-6 py-20">
      <Reveal>
        <SectionTitle>{t.projects.title}</SectionTitle>
      </Reveal>

      <div className="mt-10 grid gap-8 md:grid-cols-2">
        {t.projects.items.map((project) => (
          <Reveal key={project.name}>
            <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white transition-shadow hover:shadow-lg dark:border-brand-800 dark:bg-brand-900">
              {/* Screenshot, or a simple cover with the project name when there is no image yet */}
              <div className="relative aspect-video bg-brand-100 dark:bg-brand-800">
                {project.image ? (
                  <Image
                    src={project.image}
                    alt={project.name}
                    fill
                    sizes="(min-width: 768px) 480px, 100vw"
                    className="object-cover object-top"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-to-br from-brand-200 to-brand-400 dark:from-brand-700 dark:to-brand-900">
                    <span className="text-2xl font-semibold text-brand-900 dark:text-brand-50" dir="ltr">
                      {project.name}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col p-6">
                <p className="text-sm text-brand-500 dark:text-brand-400">{project.tag}</p>
                <h3 className="mt-1 text-xl font-semibold">{project.name}</h3>
                <p className="mt-3 leading-relaxed text-brand-700 dark:text-brand-200">{project.description}</p>

                <ul className="mt-4 list-disc space-y-1 ps-5 text-sm text-brand-700 marker:text-brand-400 dark:text-brand-200">
                  {project.highlights.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>

                <ul className="mt-5 flex flex-wrap gap-2" dir="ltr">
                  {project.stack.map((tech) => (
                    <li
                      key={tech}
                      className="rounded-md border border-brand-200 px-2 py-0.5 text-xs text-brand-600 dark:border-brand-700 dark:text-brand-300"
                    >
                      {tech}
                    </li>
                  ))}
                </ul>

                {project.link && (
                  <a
                    href={project.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-6 inline-flex w-fit items-center gap-1 text-sm font-medium text-brand-700 underline-offset-4 hover:underline dark:text-brand-200"
                  >
                    {t.projects.viewProject}
                    <span aria-hidden className="rtl:rotate-180">→</span>
                  </a>
                )}
              </div>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
