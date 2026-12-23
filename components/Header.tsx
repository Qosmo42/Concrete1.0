"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { nav, studio } from "@/lib/data";
import Logo from "./Logo";
import Arrow from "./Arrow";

export default function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the menu whenever the route changes
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // The home hero is dark, so the header starts light there
  const onDark = (pathname === "/" && !scrolled) || open;

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-700 ease-(--ease-soft) ${
          scrolled && !open
            ? "border-b border-ink/10 bg-sand/80 py-3 backdrop-blur-md"
            : "bg-transparent py-6"
        } ${onDark ? "text-sand" : "text-ink"}`}
      >
        <div className="container-x flex items-center justify-between">
          <Logo />

          <nav aria-label="Main" className="hidden items-center gap-9 lg:flex">
            {nav.slice(1).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`link-underline pb-1 text-[13px] tracking-wide transition-opacity ${
                  isActive(item.href) ? "opacity-100" : "opacity-70 hover:opacity-100"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <Link
              href="/contact"
              className={`btn hidden md:inline-flex ${
                onDark ? "bg-sand text-ink hover:bg-clay" : "btn-ink"
              }`}
            >
              Book a consultation
              <Arrow />
            </Link>

            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              className="relative flex h-10 w-10 items-center justify-center lg:hidden"
            >
              <span
                className={`absolute h-px w-6 bg-current transition-transform duration-500 ${
                  open ? "rotate-45" : "-translate-y-1"
                }`}
              />
              <span
                className={`absolute h-px w-6 bg-current transition-transform duration-500 ${
                  open ? "-rotate-45" : "translate-y-1"
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Full-screen mobile menu */}
      <div
        className={`fixed inset-0 z-40 flex flex-col justify-between bg-ink px-6 pb-10 pt-32 text-sand transition-[clip-path] duration-700 ease-(--ease-soft) lg:hidden ${
          open ? "[clip-path:inset(0_0_0_0)]" : "pointer-events-none [clip-path:inset(0_0_100%_0)]"
        }`}
      >
        <nav aria-label="Mobile" className="flex flex-col gap-2">
          {nav.map((item, i) => (
            <Link
              key={item.href}
              href={item.href}
              className={`display flex items-baseline gap-4 text-5xl transition-all duration-700 ease-(--ease-soft) ${
                open ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
              }`}
              style={{ transitionDelay: open ? `${150 + i * 60}ms` : "0ms" }}
            >
              <span className="font-sans text-xs text-clay">0{i + 1}</span>
              <span className={isActive(item.href) ? "italic text-clay" : ""}>
                {item.label}
              </span>
            </Link>
          ))}
        </nav>
        <div className="space-y-1 text-sm text-sand/60">
          <p>{studio.email}</p>
          <p>{studio.phone}</p>
        </div>
      </div>
    </>
  );
}
