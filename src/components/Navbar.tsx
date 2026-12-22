"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { images } from "@/data/images";
import { navItems, site } from "@/data/site";

/** Brand logo (transparent PNG). `light` uses the reversed white version for dark backgrounds. */
export function Logo({ light = false }: { light?: boolean }) {
  if (!light) {
    // Animated logo: navy layer as an image, blue parts as a masked, shimmering overlay (see .logo-blue in globals.css).
    return (
      <span role="img" aria-label={site.name} className="relative inline-block h-11 sm:h-14" style={{ aspectRatio: "845 / 291" }}>
        <Image src={images.logoNavy} alt="" fill priority sizes="200px" aria-hidden />
        <span
          aria-hidden
          className="logo-blue absolute inset-0"
          style={{ WebkitMaskImage: `url(${images.logoBlue})`, maskImage: `url(${images.logoBlue})` }}
        />
      </span>
    );
  }
  return (
    <span className="inline-block">
      <Image
        src={light ? images.logoLight : images.logo}
        alt={site.name}
        width={light ? 436 : 845}
        height={light ? 153 : 291}
        priority={!light}
        sizes="200px"
        className={light ? "h-16 w-auto sm:h-20" : "h-11 w-auto sm:h-14"}
      />
    </span>
  );
}

export function Navbar() {
  const pathname = usePathname();
  // Menu counts as open only on the page it was opened from, so it closes on navigation.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="container-x flex h-18 items-center justify-between gap-4">
        <Link href="/" aria-label={`${site.name} – home`} className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-0.5 xl:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`relative whitespace-nowrap rounded-md px-2.5 py-2 text-[13px] font-semibold transition-colors after:absolute after:inset-x-2.5 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-accent after:transition-transform hover:text-brand hover:after:scale-x-100 ${
                isActive(item.href) ? "text-brand after:scale-x-100" : "text-navy"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <Link href="/inquiry" className="btn-primary hidden whitespace-nowrap px-5! py-2.5! sm:inline-flex">
            Get a Consultation
          </Link>
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-md border border-slate-300 text-navy xl:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpenAt(open ? null : pathname)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-slate-200 bg-white xl:hidden">
          <ul className="container-x flex flex-col py-3">
            {navItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`block rounded-md px-3 py-3 text-base font-semibold ${
                    isActive(item.href) ? "bg-sky text-brand" : "text-navy hover:bg-mist"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="pt-3">
              <Link href="/inquiry" className="btn-primary w-full">
                Get a Consultation
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
