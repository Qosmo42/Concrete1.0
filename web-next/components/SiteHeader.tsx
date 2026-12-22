import Link from "next/link";
import { SITE_TAGLINE } from "@/lib/site";

const NAV = [
  { href: "/demo/", label: "Demo" },
  { href: "/scenarios/", label: "Scenarios" },
  { href: "/how-it-works/", label: "How it works" },
  { href: "/honesty/", label: "Honesty" },
] as const;

/** Brand mark: three fog bars over a navy tile (same mark as the app icon). */
export function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" focusable="false" role="presentation" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path d="M8 11h16M6 16h20M10 21h12" stroke="#f4f6f8" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/**
 * Global site header (server component): real links so every page is
 * crawlable without JavaScript. The demo's own controls live in /demo.
 */
export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header__wrap">
        <div className="site-header__top">
          <Link href="/" className="brand" aria-label="Fog Mode — home">
            <span className="brand__mark" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="brand__name">Fog Mode</span>
          </Link>
          <nav className="site-nav" aria-label="Primary">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <p className="site-header__tagline">{SITE_TAGLINE}</p>
      </div>
    </header>
  );
}
