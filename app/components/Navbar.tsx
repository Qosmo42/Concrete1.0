"use client";

import { useSite } from "../SiteProvider";

export default function Navbar() {
  const { t, toggleLang, toggleTheme } = useSite();

  const links = [
    { href: "#about", label: t.nav.about },
    { href: "#projects", label: t.nav.projects },
    { href: "#experience", label: t.nav.experience },
    { href: "#contact", label: t.nav.contact },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-brand-100 bg-white/80 backdrop-blur dark:border-brand-800 dark:bg-brand-950/80">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        {/* Monogram, same identity as the LinkedIn and GitHub picture */}
        <a href="#top" className="font-serif text-2xl text-brand-700 dark:text-brand-200" dir="ltr">
          A<span className="text-brand-400">/</span>M
        </a>

        <ul className="hidden gap-8 text-sm md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="text-brand-600 transition-colors hover:text-brand-900 dark:text-brand-300 dark:hover:text-white"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            className="rounded-full border border-brand-200 px-4 py-1.5 text-sm transition-colors hover:bg-brand-50 dark:border-brand-700 dark:hover:bg-brand-800"
          >
            {t.toggleLang}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t.toggleTheme}
            title={t.toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-brand-200 transition-colors hover:bg-brand-50 dark:border-brand-700 dark:hover:bg-brand-800"
          >
            {/* CSS decides which icon shows, so it is always right, even on first load */}
            <span className="dark:hidden">☾</span>
            <span className="hidden dark:inline">☀</span>
          </button>
        </div>
      </nav>
    </header>
  );
}
