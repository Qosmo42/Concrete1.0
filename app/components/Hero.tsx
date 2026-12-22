"use client";

import { useSite } from "../SiteProvider";

export default function Hero() {
  const { t, lang } = useSite();

  return (
    <section id="top" className="mx-auto max-w-5xl px-6 pb-24 pt-20 md:pt-32">
      <p className="font-medium text-brand-500 dark:text-brand-400">{t.hero.greeting}</p>

      <h1 className="mt-3 text-4xl font-semibold tracking-tight md:text-6xl">{t.hero.name}</h1>
      {/* The name in the other language: also helps search engines find the site by either spelling */}
      <p lang={lang === "en" ? "ar" : "en"} className="mt-2 text-xl text-brand-400 md:text-2xl">
        {t.hero.altName}
      </p>

      <p className="mt-4 text-lg text-brand-600 md:text-xl dark:text-brand-300">{t.hero.title}</p>

      <p className="mt-6 max-w-2xl leading-relaxed text-brand-700 dark:text-brand-200">{t.hero.intro}</p>

      <div className="mt-10 flex flex-wrap gap-3">
        <a
          href="#projects"
          className="rounded-full bg-brand-700 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-800 dark:bg-brand-200 dark:text-brand-950 dark:hover:bg-white"
        >
          {t.hero.ctaProjects}
        </a>
        <a
          href="/cv.pdf"
          download
          className="rounded-full border border-brand-300 px-6 py-3 text-sm font-medium transition-colors hover:bg-brand-50 dark:border-brand-600 dark:hover:bg-brand-800"
        >
          {t.hero.ctaCv}
        </a>
      </div>
    </section>
  );
}
