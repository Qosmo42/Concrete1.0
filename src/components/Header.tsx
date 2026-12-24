import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AuthSessionUser } from '../shared/auth.ts';

export type ActiveNavSection = 'home' | 'features' | 'how-it-works' | 'about' | 'admin';

interface HeaderProps {
  activeSection: ActiveNavSection;
  sessionUser: AuthSessionUser | null;
  onNavigate: (section: ActiveNavSection) => void;
  onOpenSignIn: () => void;
  onGetStarted: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  sessionUser,
  onNavigate,
  onOpenSignIn,
  onGetStarted,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: ActiveNavSection; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'features', label: 'Features' },
    { id: 'how-it-works', label: 'How It Works' },
    { id: 'about', label: 'About' },
    ...(sessionUser?.isAdmin ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  const handleNavClick = (id: ActiveNavSection) => {
    setMobileMenuOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#06060A]/95">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
        {/* Left: FIXORA Logo & Wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('home');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="28" height="28" rx="7" fill="#131024" />
            <rect
              x="0.5"
              y="0.5"
              width="27"
              height="27"
              rx="6.5"
              stroke="#8B5CF6"
              strokeOpacity="0.45"
            />
            <path
              d="M10.5 9L6 14L10.5 19"
              stroke="#C4B5FD"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M17.5 9L22 14L17.5 19"
              stroke="#60A5FA"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15.2 8.5L12.8 19.5"
              stroke="#F8FAFC"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display text-base font-bold tracking-[0.04em] text-white">
            FIXORA
          </span>
        </a>

        {/* Center: Minimal Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-[13px] font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400 ${
                  isActive
                    ? 'text-white font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Sign In / Get Started OR Sign Out */}
        <div className="flex items-center gap-2.5 shrink-0">
          {sessionUser ? (
            <>
              <span className="hidden lg:inline text-xs text-slate-400">
                {sessionUser.displayName}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${sessionUser.displayName} (${sessionUser.role})`}
                className="whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenSignIn}
                className="whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={onGetStarted}
                className="whitespace-nowrap shrink-0 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(124,58,237,0.75)] transition-all hover:bg-violet-500 cursor-pointer"
              >
                Get Started
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] p-1.5 text-slate-300 hover:text-white md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Compact Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-white/[0.08] bg-[#08080F]/95 px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors cursor-pointer ${
                  activeSection === item.id
                    ? 'bg-violet-600/20 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
};
