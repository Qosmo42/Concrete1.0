import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { DestinationId } from '../lib/store';

export type NavTarget = 'passport' | 'rewind' | 'memories' | 'experiences' | 'party-letter' | DestinationId;

interface TopBarProps {
  recipientName: string;
  activeSection?: string;
  onNavigate: (target: NavTarget) => void;
  onOpenPersonalize: () => void;
}

const NAV_LINKS: { id: NavTarget; label: string }[] = [
  { id: 'passport', label: 'Start' },
  { id: 'rewind', label: 'Our Story' },
  { id: 'memories', label: 'Photos' },
  { id: 'experiences', label: 'Games' },
  { id: 'party-letter', label: 'Final Note' },
];

export function TopBar({
  recipientName,
  activeSection,
  onNavigate,
  onOpenPersonalize,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleClick = (id: NavTarget) => {
    setMenuOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-40 bg-alabaster/95 backdrop-blur-md border-b border-parchment">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleClick('passport')}
          className="font-serif text-base sm:text-xl font-medium tracking-tight text-plum-ink hover:text-rose-electric transition-colors whitespace-nowrap shrink-0 truncate max-w-[200px] sm:max-w-none"
        >
          For {recipientName}
        </button>

        {/* Zone 2: 5 simple, single-line text links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-plum-muted"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                aria-current={isActive ? 'location' : undefined}
                onClick={() => handleClick(link.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 group ${
                  isActive ? 'text-plum-ink font-semibold' : 'hover:text-plum-ink'
                }`}
              >
                {link.label}
                <span
                  className={`absolute inset-x-0 bottom-0 h-0.5 bg-rose-electric transition-transform origin-left duration-200 ${
                    isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action (desktop) + mobile menu toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPersonalize}
            className="hidden sm:inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors whitespace-nowrap shrink-0"
          >
            Personalize
          </button>
          <button
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-medium text-plum-ink hover:text-rose-electric transition-colors"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            <span>{menuOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer with comfortable 48px touch targets */}
      {menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-parchment bg-alabaster px-4 py-3 space-y-1 shadow-lg card-reveal max-h-[80vh] overflow-y-auto"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleClick(link.id)}
                className={`block w-full text-left px-3 py-3 min-h-[48px] text-base font-medium rounded-sm transition-colors ${
                  isActive
                    ? 'bg-rose-soft/60 text-rose-electric'
                    : 'text-plum-ink hover:bg-linen'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenPersonalize();
            }}
            className="mt-2 w-full min-h-[48px] py-3 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors"
          >
            Personalize
          </button>
        </nav>
      )}
    </header>
  );
}
