'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import MobileNavigation from './MobileNavigation';
import { BRAND_NAME, HEADER_LOGO_PATH, ROUTES, SITE_DOMAIN } from '@/lib/constants';

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: ROUTES.download, label: 'Download' },
  { href: ROUTES.register, label: 'Register' },
  { href: ROUTES.login, label: 'Login' },
  { href: ROUTES.deposit, label: 'Deposit' },
  { href: ROUTES.withdraw, label: 'Withdraw' },
  { href: '/blog', label: 'Blog' },
  { href: '/contact-us', label: 'Contact' },
] as const;

export default function Header() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-[60] border-b border-line bg-secondary/95 px-4 py-2 backdrop-blur-md md:px-8 md:py-3">
      <div className="container mx-auto flex items-center justify-between">
        <Link
          href="/"
          className="flex shrink-0 items-center"
          aria-label={`${BRAND_NAME} — ${SITE_DOMAIN}`}
        >
          <span className="inline-flex items-center rounded-md bg-[#07140f] px-1.5 py-0.5 md:rounded-lg md:px-2 md:py-1">
            <Image
              src={HEADER_LOGO_PATH}
              alt="VH777"
              width={132}
              height={40}
              className="h-6 w-auto md:h-9"
              priority
              unoptimized
            />
          </span>
        </Link>

        <nav className="hidden items-center gap-6 lg:flex">
          {NAV_LINKS.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`pb-1 text-sm font-medium transition-colors ${
                  active
                    ? 'border-b-2 border-accent text-accent'
                    : 'border-b-2 border-transparent text-ink hover:text-accent'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <MobileNavigation />
      </div>
    </header>
  );
}
