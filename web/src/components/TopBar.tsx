"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getJSON } from "@/lib/api";

const NAV = [
  { href: "/", label: "Live" },
  { href: "/alerts", label: "Alerts" },
  { href: "/model", label: "Model" },
  { href: "/drift", label: "Drift" },
  { href: "/playground", label: "Playground" },
  { href: "/how-it-works", label: "How it works" },
];

/** The shell: wordmark, six destinations, and the API's heartbeat as a reading. */
export function TopBar() {
  const path = usePathname();
  const [up, setUp] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ping = () => getJSON<{ ok: boolean }>("/api/health").then((h) => setUp(h.ok)).catch(() => setUp(false));
    ping();
    const iv = setInterval(ping, 15000);
    return () => clearInterval(iv);
  }, []);

  const status = up === null ? <span className="text-muted">API checking</span>
    : up ? <span className="text-cool">API up</span>
    : <span className="text-accent">API waking up</span>;

  return (
    <header className="sticky top-0 z-[300] border-b border-rule/70 bg-paper-3/60 backdrop-blur-xl">
      <div className="container flex h-14 items-center justify-between gap-6">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-medium tracking-[-0.02em]">
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" className="text-accent">
            <path d="M2 12c2.6-4.6 6-7 10-7s7.4 2.4 10 7c-2.6 4.6-6 7-10 7s-7.4-2.4-10-7Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="3.4" fill="currentColor" />
          </svg>
          Argus
        </Link>
        <nav aria-label="Main" className="-mx-2 hidden min-w-0 flex-1 gap-1 md:flex">
          {NAV.map(({ href, label }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-pill px-2.5 py-1.5 text-sm transition-colors duration-200 ${active ? "bg-paper-2/80 text-ink shadow-[inset_0_-1px_0_var(--color-accent)]" : "text-muted hover:text-ink active:bg-paper-3"}`}>
                {label}
              </Link>
            );
          })}
        </nav>
        <span className="measured hidden shrink-0 text-sm md:inline">{status}</span>

        {/* Phones: one button opens every destination. */}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          className="-mr-2 flex size-11 items-center justify-center rounded-pill text-ink-2 active:bg-paper-2 md:hidden">
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h10" />}
          </svg>
        </button>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main" className="glass border-t border-rule/70 md:hidden">
          <ul className="container flex flex-col py-2">
            {NAV.map(({ href, label }) => {
              const active = href === "/" ? path === "/" : path.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between rounded-pill px-3 py-3.5 text-[17px] ${active ? "bg-paper-2/70 text-ink shadow-[inset_2px_0_0_var(--color-accent)]" : "text-ink-2 active:bg-paper-2/60"}`}>
                    {label}
                    {active && <span className="measured text-xs text-accent">here</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="measured container border-t border-rule/60 py-3 text-sm">{status}</p>
        </nav>
      )}
    </header>
  );
}
