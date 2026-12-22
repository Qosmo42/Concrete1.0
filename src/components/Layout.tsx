import { useState } from "react";
import { Link, NavLink } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/why", label: "Why" },
  { to: "/planner", label: "Planner" },
  { to: "/how-to-use", label: "Workflow" },
  { to: "/method", label: "Method" },
  { to: "/about", label: "About" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-ink focus:text-paper focus:px-4 focus:py-2 focus:text-sm focus:font-medium"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 bg-paper/95 backdrop-blur-sm border-b border-rule">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0 group"
            aria-label="SurgeWatch home"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="1" y="1" width="22" height="22" fill="#14191D" />
              <line x1="4" y1="12" x2="20" y2="12" stroke="#C83E2B" strokeWidth="1.5" strokeDasharray="2 2" />
              <path
                d="M4 17.5 C7 17.5, 9 14.5, 11.5 7.5 C13.2 12.5, 15.5 17.5, 20 17.5"
                stroke="#F7F5F0"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
            <span className="font-serif text-lg font-semibold tracking-tight text-ink">
              SurgeWatch
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `text-sm font-medium transition-colors pb-0.5 ${
                    isActive
                      ? "text-ink border-b-2 border-signal"
                      : "text-ink-muted hover:text-ink"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/planner"
              className="ml-2 inline-flex items-center px-3.5 py-1.5 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
            >
              Open Planner
            </Link>
          </nav>

          <button
            type="button"
            className="md:hidden inline-flex items-center justify-center w-10 h-10 border border-rule-strong text-ink text-xs font-mono uppercase tracking-wider"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            className="md:hidden border-t border-rule bg-paper px-5 py-4 flex flex-col gap-3"
            aria-label="Mobile navigation"
          >
            <NavLink
              to="/"
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `text-base font-medium py-1 ${isActive ? "text-signal" : "text-ink"}`
              }
            >
              Home
            </NavLink>
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `text-base font-medium py-1 ${isActive ? "text-signal" : "text-ink"}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1 w-full min-w-0">
        {children}
      </main>

      <footer className="border-t border-rule-strong bg-paper-warm mt-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 text-sm">
          <div className="md:col-span-5">
            <p className="font-serif text-xl font-semibold text-ink">SurgeWatch</p>
            <p className="mt-2 text-ink-muted max-w-sm leading-relaxed">
              Know the day beds run out. A public-health capacity planner built for
              Problem Statement P8: Disease Spread and Healthcare Resource Allocation.
            </p>
            <p className="mt-4 font-mono text-xs text-ink-soft">
              SEIR + Hospital compartment · Forward Euler · dt = 0.1 day · 300 days
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft mb-3">
              Site
            </p>
            <ul className="space-y-2 text-ink-muted">
              <li><Link to="/" className="hover:text-ink underline-offset-4 hover:underline">Home</Link></li>
              <li><Link to="/why" className="hover:text-ink underline-offset-4 hover:underline">The Problem</Link></li>
              <li><Link to="/planner" className="hover:text-ink underline-offset-4 hover:underline">Planner</Link></li>
              <li><Link to="/how-to-use" className="hover:text-ink underline-offset-4 hover:underline">Workflow</Link></li>
              <li><Link to="/method" className="hover:text-ink underline-offset-4 hover:underline">Method &amp; Proofs</Link></li>
              <li><Link to="/about" className="hover:text-ink underline-offset-4 hover:underline">About</Link></li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft mb-3">
              Historical Sources
            </p>
            <ul className="space-y-2 text-xs text-ink-muted leading-relaxed">
              <li>Grasselli G et al. Critical Care Utilization in Lombardy, Italy. <em>JAMA</em> (2020).</li>
              <li><em>The Quint</em>, 5 May 2021 — Chennai ordinary vs oxygen bed availability.</li>
              <li>AP / NBC News — Huoshenshan Hospital, Wuhan (Jan–Feb 2020).</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-rule">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex flex-col sm:flex-row justify-between gap-2 text-xs text-ink-soft">
            <span>Problem P8 submission · Illustrative zone weights editable in the Planner</span>
            <a
              href="/outbreak_prototype.html"
              className="hover:text-ink underline underline-offset-4"
            >
              Offline single-file edition
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
