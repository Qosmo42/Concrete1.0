import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { LogoMark } from './LogoMark';

const NAV_LINKS = [
  { href: '#about', label: 'About' },
  { href: '#projects', label: 'Projects' },
  { href: '#impact', label: 'Impact' },
  { href: '#campaigns', label: 'Campaigns' },
  { href: '#get-involved', label: 'Volunteer' },
];

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-[#F8F6EF]/95 backdrop-blur-sm border-b border-[#DEDFD4]">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Lockup */}
        <a
          href="#top"
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#165735] rounded"
        >
          <LogoMark className="w-8 h-8 shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight text-[#1C1917]">
            InAmigos Foundation
          </span>
        </a>

        {/* Zone 2: Clean Typography Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57534E]"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-[#165735] hover:underline underline-offset-4 decoration-[#165735]/50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#165735] rounded"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <a
            href="#get-involved"
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#165735]"
          >
            Support a Cause
          </a>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#DEDFD4] text-[#1C1917] hover:bg-[#F1EFE6] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#DEDFD4] bg-[#F8F6EF] px-6 py-4 space-y-3">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-2 text-base font-medium text-[#1C1917] hover:text-[#165735] border-b border-[#DEDFD4]/60 last:border-none"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <a
            href="#get-involved"
            onClick={() => setMobileOpen(false)}
            className="inline-flex w-full items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors"
          >
            Support a Cause
          </a>
        </div>
      )}
    </header>
  );
}
