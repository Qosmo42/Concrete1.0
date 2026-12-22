import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import { Menu, Shield, X } from 'lucide-react';
import { SHOWROOM_EASE } from './ui/motion.tsx';
import { Link, useRouter } from '../lib/router.tsx';
import { cn } from '../lib/utils.ts';

const NAV_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'Inventory', href: '/cars' },
  { label: 'Compare', href: '/compare' },
  { label: 'Finance', href: '/finance' },
  { label: 'Services', href: '/services' },
  { label: 'Chat', href: '/chat' },
  { label: 'Contact', href: '/contact' },
];

export function Navbar() {
  const { pathname } = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <header
      className={cn(
        'fixed top-0 inset-x-0 z-40 transition-colors duration-200',
        scrolled || mobileOpen
          ? 'bg-[#0B0B0F]/92 backdrop-blur-md border-b border-white/[0.08]'
          : 'bg-gradient-to-b from-[#0B0B0F]/88 to-transparent',
      )}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 lg:h-[72px] flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Single-element brand wordmark */}
        <Link
          href="/"
          className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E11D2E] rounded"
        >
          AutoVista <span className="text-[#E11D2E]">Motors</span>
        </Link>

        {/* Zone 2: Clean single-line desktop navigation (lg+ avoids tablet cramping) */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-4 xl:gap-6">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors',
                  active ? 'text-white' : 'text-zinc-400 hover:text-white',
                )}
              >
                {link.label}
                {active && (
                  <motion.span
                    layoutId="nav-active-underline"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] bg-[#E11D2E] rounded-full"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Admin dashboard button + primary action */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <Link
            href="/admin"
            className={cn(
              'hidden sm:inline-flex items-center justify-center gap-1.5 h-9 lg:h-10 px-3 lg:px-3.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
              isActive('/admin')
                ? 'border-[#E11D2E] bg-[#E11D2E]/15 text-white'
                : 'border-white/15 bg-white/[0.03] text-zinc-200 hover:border-white/35 hover:text-white',
            )}
          >
            <Shield className="h-3.5 w-3.5 text-[#E11D2E]" aria-hidden="true" />
            Admin
          </Link>
          <Link
            href="/test-drive"
            className="hidden sm:inline-flex items-center justify-center h-9 lg:h-10 px-3.5 lg:px-4.5 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-xs font-medium text-white whitespace-nowrap shrink-0 transition-all hover:-translate-y-px active:scale-[0.98] shadow-[0_6px_20px_-6px_rgba(225,29,46,0.55)]"
          >
            Book Test Drive
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center h-10 w-10 rounded-lg text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Ultra-slim electric red scroll progress hairline */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX, transformOrigin: '0% 50%' }}
        className="h-[2px] w-full bg-gradient-to-r from-[#E11D2E] via-[#ff4757] to-[#E11D2E]"
      />

      {/* Animated Mobile & Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: SHOWROOM_EASE }}
            className="lg:hidden border-t border-white/[0.08] bg-[#0B0B0F]/98 backdrop-blur-xl px-4 sm:px-6 py-5 max-h-[calc(100svh-4.5rem)] overflow-y-auto"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {NAV_LINKS.map((link, idx) => (
                <motion.div
                  key={link.href}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.025, ease: SHOWROOM_EASE }}
                >
                  <Link
                    href={link.href}
                    className={cn(
                      'flex items-center min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors',
                      isActive(link.href)
                        ? 'bg-[#E11D2E]/12 text-white border border-[#E11D2E]/35'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.05] border border-transparent',
                    )}
                  >
                    {link.label}
                  </Link>
                </motion.div>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                href="/admin"
                className="flex items-center justify-center gap-2 w-full min-h-[44px] rounded-lg border border-white/15 bg-white/[0.03] hover:border-white/35 text-sm font-medium text-white transition-colors"
              >
                <Shield className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
                Admin Dashboard
              </Link>
              <Link
                href="/test-drive"
                className="flex items-center justify-center w-full min-h-[44px] rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-colors"
              >
                Book Test Drive
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
