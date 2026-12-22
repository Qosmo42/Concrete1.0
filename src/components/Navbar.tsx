import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface NavbarProps {
  onNavigate: (sectionId: string) => void;
}

const NAV_LINKS = [
  { id: 'invitation', label: 'Invitation' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'events', label: 'Events' },
  { id: 'venue', label: 'Venue' },
  { id: 'family', label: 'Family' },
];

export const Navbar: React.FC<NavbarProps> = ({
  onNavigate,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = (id: string) => {
    setMobileMenuOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#D4AF65]/25 bg-[#06162F]/90 shadow-[0_8px_30px_rgba(4,14,33,0.22)] backdrop-blur-xl">
      {/* Strict 3-Zone Top Bar Contract */}
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => handleLinkClick('hero')}
          className="inline-flex items-center font-serif text-base sm:text-xl font-semibold tracking-wide text-[#FFF9ED] transition-colors hover:text-[#E8C984] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="flex flex-col items-start leading-none">
            <span>Tushar &amp; Sakshi</span>
            <span className="mt-1.5 hidden font-sans text-[9px] font-medium uppercase tracking-[0.18em] text-[#E8C984]/80 sm:block">
              Prajna · Sheel · Karuna
            </span>
          </span>
        </button>

        {/* Zone 2: 5 Concise Text Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#FFF9ED]/85"
        >
          {NAV_LINKS.map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => handleLinkClick(link.id)}
              className="relative py-1 hover:text-[#E8C984] transition-colors whitespace-nowrap shrink-0 cursor-pointer after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0 after:bg-[#D4AF65] after:transition-all hover:after:w-full"
            >
              {link.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Compact mobile menu */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-lg border border-[#D4AF65]/35 text-[#FFF9ED] hover:bg-[#123D75]/60 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#D4AF65]/20 bg-[#071B3A]/98 px-4 py-3"
        >
          <div className="flex flex-col divide-y divide-[#D4AF65]/15">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => handleLinkClick(link.id)}
                className="flex min-h-[44px] items-center justify-between py-2.5 text-left text-sm font-medium text-[#FFF9ED]/90 hover:text-[#E8C984] cursor-pointer"
              >
                <span>{link.label}</span>
                <span className="text-[#D4AF65]/70 text-xs">→</span>
              </button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
};
