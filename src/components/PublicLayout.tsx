import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { LogoMark } from './LogoMark';
import { useAuth } from '../context/AuthContext';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const location = useLocation();
  const isHome = location.pathname === '/';

  const sectionHref = (hash: string) => (isHome ? `#${hash}` : `/#${hash}`);

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-lg font-bold tracking-tight text-[#172554] dark:text-white"
          >
            <LogoMark className="h-6 w-6 shrink-0" />
            <span style={{ fontFamily: 'var(--font-display)' }}>BrainVault</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex dark:text-slate-300"
          >
            <a
              href={sectionHref('features')}
              className="shrink-0 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#172554] hover:underline dark:hover:text-white"
            >
              Features
            </a>
            <a
              href={sectionHref('how-it-works')}
              className="shrink-0 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#172554] hover:underline dark:hover:text-white"
            >
              How It Works
            </a>
            <a
              href={sectionHref('about')}
              className="shrink-0 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#172554] hover:underline dark:hover:text-white"
            >
              About
            </a>
            <Link
              to={user ? '/dashboard' : '/login'}
              className="shrink-0 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#172554] hover:underline dark:hover:text-white"
            >
              {user ? 'Dashboard' : 'Login'}
            </Link>
          </nav>

          <div className="hidden shrink-0 items-center md:flex">
            <Link
              to={user ? '/vault' : '/register'}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              {user ? 'Open Vault' : 'Get Started'}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden dark:border-slate-800 dark:text-slate-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-col gap-3 text-sm font-medium">
              <a
                href={sectionHref('features')}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-slate-700 dark:text-slate-200"
              >
                Features
              </a>
              <a
                href={sectionHref('how-it-works')}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-slate-700 dark:text-slate-200"
              >
                How It Works
              </a>
              <a
                href={sectionHref('about')}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-slate-700 dark:text-slate-200"
              >
                About
              </a>
              <Link
                to={user ? '/dashboard' : '/login'}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-slate-700 dark:text-slate-200"
              >
                {user ? 'Dashboard' : 'Login'}
              </Link>
              <Link
                to={user ? '/vault' : '/register'}
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex justify-center rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                {user ? 'Open Vault' : 'Get Started'}
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-[#F4F7FB] dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-4">
            <div className="md:col-span-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2.5 text-base font-bold text-[#172554] dark:text-white"
              >
                <LogoMark className="h-6 w-6" />
                <span style={{ fontFamily: 'var(--font-display)' }}>BrainVault</span>
              </Link>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Your Knowledge. Your AI. Your Second Brain. Store research documents, write connected notes, and get grounded answers with source references.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#172554] dark:text-slate-100">Product</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li>
                  <a href={sectionHref('features')} className="hover:text-[#172554] dark:hover:text-white">
                    Features
                  </a>
                </li>
                <li>
                  <a href={sectionHref('how-it-works')} className="hover:text-[#172554] dark:hover:text-white">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href={sectionHref('faq')} className="hover:text-[#172554] dark:hover:text-white">
                    FAQ
                  </a>
                </li>
                <li>
                  <Link to="/register" className="hover:text-[#172554] dark:hover:text-white">
                    Get Started
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#172554] dark:text-slate-100">Account & Legal</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li>
                  <Link to="/login" className="hover:text-[#172554] dark:hover:text-white">
                    Login
                  </Link>
                </li>
                <li>
                  <Link to="/forgot-password" className="hover:text-[#172554] dark:hover:text-white">
                    Forgot Password
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-[#172554] dark:hover:text-white">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-[#172554] dark:hover:text-white">
                    Terms and Conditions
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
            <p>© {new Date().getFullYear()} BrainVault. All rights reserved.</p>
            <div className="flex items-center gap-3">
              <Link to="/privacy" className="hover:text-slate-800 dark:hover:text-slate-200">
                Privacy
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/terms" className="hover:text-slate-800 dark:hover:text-slate-200">
                Terms
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
