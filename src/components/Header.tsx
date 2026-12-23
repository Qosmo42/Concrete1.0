import { useEffect, useState } from 'react';
import { Menu, X, Phone, MapPin } from 'lucide-react';
import { BUSINESS } from '../data/salonData';

const NAV_LINKS = [
  { label: 'Services', href: '#services' },
  { label: 'Gallery', href: '#gallery' },
  { label: 'Specials', href: '#specials' },
  { label: 'Reviews', href: '#reviews' },
  { label: 'Visit', href: '#visit' },
];

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <>
      <header
        className={`sticky top-0 z-40 h-[68px] md:h-[72px] w-full bg-white transition-shadow duration-200 border-b ${
          scrolled ? 'border-[#E2E6EA] shadow-[0_2px_12px_rgba(17,17,17,0.06)]' : 'border-[#E2E6EA]/70'
        }`}
      >
        <div className="max-w-[1200px] mx-auto h-full px-5 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Official logo isolated cleanly on pure white */}
          <a
            href="#top"
            className="flex items-center shrink-0 focus-visible:rounded-md"
            aria-label={`${BUSINESS.name} home`}
          >
            <img
              src={BUSINESS.logoSrc}
              alt={BUSINESS.logoAlt}
              className="h-12 md:h-[54px] w-auto object-contain block"
              decoding="sync"
            />
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-[15px] font-medium text-[#111111] hover:text-[#111111] relative py-1 whitespace-nowrap shrink-0 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[2px] after:w-0 after:bg-[#009EE0] after:transition-all after:duration-200 hover:after:w-full focus-visible:after:w-full"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Single primary booking action on desktop / menu trigger on mobile */}
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={BUSINESS.whatsappBase}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center justify-center h-[42px] px-5 rounded-[8px] bg-[#111111] text-white text-[14px] font-semibold leading-none whitespace-nowrap shrink-0 transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#242424]"
            >
              Book on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-[8px] text-[#111111] hover:bg-[#F6F7F9] transition-colors"
            >
              <Menu className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile full-height slide-over navigation */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            className="fixed inset-0 bg-[#111111]/45"
            aria-label="Close menu backdrop"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[320px] h-full bg-white flex flex-col shadow-xl">
            <div className="h-[68px] px-5 flex items-center justify-between border-b border-[#E2E6EA]">
              <img
                src={BUSINESS.logoSrc}
                alt={BUSINESS.logoAlt}
                className="h-10 w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex items-center justify-center w-11 h-11 rounded-[8px] text-[#111111] hover:bg-[#F6F7F9]"
              >
                <X className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile links" className="flex-1 px-5 py-6 flex flex-col gap-1 overflow-y-auto">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center h-12 px-2 text-[17px] font-medium text-[#111111] border-b border-[#E2E6EA]/70 hover:bg-[#F6F7F9] transition-colors"
                >
                  {link.label}
                </a>
              ))}
            </nav>

            <div className="p-5 border-t border-[#E2E6EA] flex flex-col gap-3 bg-[#F6F7F9]">
              <a
                href={BUSINESS.phoneHref}
                className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-[8px] bg-[#111111] text-white text-[15px] font-semibold"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                Call {BUSINESS.phoneDisplay}
              </a>
              <a
                href={BUSINESS.mapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-[8px] border-[1.5px] border-[#111111] bg-white text-[#111111] text-[15px] font-semibold"
              >
                <MapPin className="w-4 h-4" aria-hidden="true" />
                Get Directions
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
