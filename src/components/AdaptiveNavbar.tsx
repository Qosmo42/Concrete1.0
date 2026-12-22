import { Moon, Search, ShoppingBag, Sparkles, Sun } from 'lucide-react';

interface AdaptiveNavbarProps {
  theme: 'dark' | 'light';
  trayCount: number;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSalon: () => void;
  onOpenTray: () => void;
}

export function AdaptiveNavbar({
  theme,
  trayCount,
  onToggleTheme,
  onOpenSearch,
  onOpenSalon,
  onOpenTray,
}: AdaptiveNavbarProps) {
  const isLight = theme === 'light';

  const navItems = [
    { label: 'Collections', href: '#collections' },
    { label: 'Creations', href: '#creations' },
    { label: '3D Atelier', href: '#atelier-3d' },
    { label: 'Savoir-Faire', href: '#savoir-faire' },
    { label: 'Manifesto', href: '#manifesto' },
  ];

  return (
    <header className="fixed top-[2px] right-0 left-0 z-[70]">
      {/* Fine Announcement Strip */}
      <div
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-strip)] py-1.5 text-center text-[var(--text-muted)] transition-colors duration-700"
      >
        <p className="font-sans-ui text-[9px] font-medium tracking-[0.38em] uppercase sm:text-[10px]">
          — An Expression of Nocturnal Quietude · Place Vendôme MMXXVI —
        </p>
      </div>

      {/* Main Frosted Bar */}
      <nav
        aria-label="Primary"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] text-[var(--text-primary)] backdrop-blur-xl transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 sm:px-10">
          {/* Left Crest & Wordmark */}
          <a
            href="#top"
            data-cursor="HOME"
            className="group flex items-center gap-3 focus:outline-none"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 64 64"
              fill="none"
              className="text-[var(--accent)] transition-transform duration-700 group-hover:rotate-45"
            >
              <polygon
                points="22,4 42,4 60,22 60,42 42,60 22,60 4,42 4,22"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M36 22c-5 0-8 3-8 6.5 0 4.5 9 4.2 9 8.8 0 3.2-3 5.2-7.5 5.2-2.6 0-4.8-.8-6-2"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <div className="flex flex-col leading-none">
              <span className="font-serif-editorial text-xl font-medium tracking-[0.2em] uppercase sm:text-2xl">
                Sélène<span className="text-[var(--rose-gold)]">.</span>
              </span>
              <span className="font-sans-ui text-[8px] tracking-[0.36em] text-[var(--accent)] uppercase transition-colors duration-700">
                Maison Paris
              </span>
            </div>
          </a>

          {/* Center Anchor Links */}
          <div className="hidden items-center gap-8 lg:flex">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="luxury-underline font-sans-ui text-[11px] font-medium tracking-[0.24em] text-[var(--text-primary)]/85 uppercase transition-colors duration-300 hover:text-[var(--accent-bright)]"
              >
                {item.label}
              </a>
            ))}
          </div>

          {/* Right Functional Luxury Tools + Light/Dark Toggle */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Light / Dark Mode Switch */}
            <button
              type="button"
              onClick={onToggleTheme}
              data-cursor={isLight ? 'DARK' : 'LIGHT'}
              aria-label={isLight ? 'Switch to Dark Obsidian mode' : 'Switch to Light Travertine mode'}
              title={isLight ? 'Switch to Dark Obsidian mode' : 'Switch to Light Travertine mode'}
              className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-surface)] px-3 font-sans-ui text-[9px] font-semibold tracking-[0.22em] text-[var(--text-primary)] uppercase transition-all duration-300 hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {isLight ? (
                <>
                  <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span className="hidden sm:inline">Obsidian</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-[var(--accent-bright)]" />
                  <span className="hidden sm:inline">Ivory</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSearch}
              data-cursor="SEARCH"
              aria-label="Search Archive"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-all duration-300 hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onOpenSalon}
              data-cursor="SALON"
              className="hidden items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-surface)] px-4 py-2 font-sans-ui text-[10px] font-medium tracking-[0.22em] text-[var(--accent)] uppercase transition-all duration-300 hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] sm:inline-flex"
            >
              <Sparkles className="h-3 w-3 text-[var(--accent)]" />
              Private Salon
            </button>

            <button
              type="button"
              onClick={onOpenTray}
              data-cursor="TRAY"
              aria-label="Open Curated Tray"
              className="relative flex h-9 items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3.5 text-[var(--text-primary)] transition-all duration-300 hover:border-[var(--accent)]"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="font-sans-ui text-[10px] font-semibold tracking-[0.18em]">
                {trayCount}
              </span>
            </button>
          </div>
        </div>
      </nav>
    </header>
  );
}
