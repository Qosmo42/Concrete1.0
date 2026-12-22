"use client";

import { useSite } from "../SiteProvider";
import Reveal from "./Reveal";

export default function Contact() {
  const { t } = useSite();
  const { contact } = t;

  const buttonStyle =
    "rounded-full border border-brand-300 px-5 py-2.5 text-sm font-medium transition-colors hover:bg-white dark:border-brand-600 dark:hover:bg-brand-800";

  return (
    <section id="contact" className="mx-auto max-w-5xl scroll-mt-24 px-6 py-20">
      <Reveal>
        <div className="rounded-3xl bg-brand-50 px-8 py-14 text-center dark:bg-brand-900">
          <h2 className="text-3xl font-semibold md:text-4xl">{contact.title}</h2>
          <p className="mx-auto mt-4 max-w-xl text-brand-700 dark:text-brand-200">{contact.text}</p>

          <a
            href={`mailto:${contact.email}`}
            className="mt-8 inline-block text-lg font-medium text-brand-800 underline underline-offset-4 dark:text-brand-100"
            dir="ltr"
          >
            {contact.email}
          </a>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href={contact.linkedin} target="_blank" rel="noopener noreferrer" className={buttonStyle}>
              LinkedIn
            </a>
            <a href={contact.github} target="_blank" rel="noopener noreferrer" className={buttonStyle}>
              GitHub
            </a>
            <a href="/cv.pdf" download className={buttonStyle}>
              {contact.cv}
            </a>
          </div>
        </div>
      </Reveal>

      <footer className="mt-16 text-center text-sm text-brand-500 dark:text-brand-400">{t.footer}</footer>
    </section>
  );
}
