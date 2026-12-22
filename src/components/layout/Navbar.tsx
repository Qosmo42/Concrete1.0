import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { NAV_ITEMS } from '@/data/landing';
import { useScrolled } from '@/hooks/useScrolled';
import { Button, Container } from '@/components/ui';

function BrandMark() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 shadow-[0_6px_16px_-6px_rgba(234,88,12,0.7)]">
      <svg className="h-5 w-5" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M14 34h36c0 10.493-8.059 19-18 19S14 44.493 14 34Z" fill="#FFF8F1" />
        <path
          d="M22 23c0-3.2 2.6-4.8 2.6-7.6M32 21.5c0-3.8 2.6-5.4 2.6-8.6M42 23c0-3.2 2.6-4.8 2.6-7.6"
          stroke="#FED7AA"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const scrolled = useScrolled(16);

  const closeMobileMenu = () => setMobileOpen(false);

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? 'border-b border-cream-300/80 bg-cream-100/90 backdrop-blur-md shadow-[0_4px_20px_-14px_rgba(124,45,18,0.2)]'
          : 'border-b border-transparent bg-cream-100/60 backdrop-blur-xs'
      }`}
    >
      <Container>
        <nav className="flex h-18 items-center justify-between gap-4" aria-label="Primary navigation">
          {/* Brand */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-ink-900 transition-opacity hover:opacity-90"
            onClick={closeMobileMenu}
          >
            <BrandMark />
            <span className="font-display text-lg font-extrabold tracking-tight">
              Campus<span className="text-brand-600">Bite</span>{' '}
              <span className="rounded-md bg-brand-100 px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-brand-700 uppercase align-middle">
                AI
              </span>
            </span>
          </a>

          {/* Desktop Navigation */}
          <div className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full px-4 py-2 text-sm font-medium text-ink-700 transition-colors hover:bg-cream-200/80 hover:text-brand-700"
              >
                {item.label}
              </a>
            ))}
          </div>

          {/* Desktop Action */}
          <div className="hidden items-center gap-2.5 md:flex">
            <Button href="#architecture" variant="primary" size="sm">
              Integration Status
            </Button>
          </div>

          {/* Mobile Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-300 bg-white text-ink-800 transition-colors hover:border-brand-300 hover:text-brand-700 md:hidden cursor-pointer"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </nav>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-t border-cream-300/80 pb-5 pt-3 md:hidden">
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={closeMobileMenu}
                  className="rounded-xl px-3.5 py-2.5 text-base font-medium text-ink-800 transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  {item.label}
                </a>
              ))}
              <div className="mt-3 pt-2 border-t border-cream-300/70">
                <Button href="#architecture" variant="primary" className="w-full" onClick={closeMobileMenu}>
                  Integration Status
                </Button>
              </div>
            </div>
          </div>
        )}
      </Container>
    </header>
  );
}
