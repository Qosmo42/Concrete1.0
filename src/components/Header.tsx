"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { NAV } from "@/lib/links";
import { Close, Menu, ArrowRight, Call } from "./icons";

export function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-2.5 rounded-lg" aria-label="Boyd Digital Studios, home">
      <Image src="/brand/bds-mark.png" alt="" width={36} height={36} priority className="h-9 w-9" />
      <span className="font-display text-[1.02rem] font-bold leading-[1.05] tracking-[-0.02em]">
        Boyd Digital
        <span className="block font-medium text-ink-3">Studios</span>
      </span>
    </Link>
  );
}

export default function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const reduce = useReducedMotion();

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    window.__lenis?.stop();
    return () => {
      window.removeEventListener("keydown", esc);
      window.__lenis?.start();
    };
  }, [open]);

  const active = (p: string) => (p === "/" ? pathname === "/" : pathname.startsWith(p));
  // One chip: it sits on the current page, slides to whatever you point at, and slides back when you leave.
  const shown = hover ?? NAV.find((n) => active(n.path))?.path ?? null;

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-colors duration-300 ${
        scrolled || open ? "border-iron bg-ground" : "border-transparent bg-ground"
      }`}
    >
      <div className="hall flex h-[var(--header-h)] items-center justify-between gap-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <div className="justify-self-start">
          <Wordmark />
        </div>
        <nav
          aria-label="Main"
          className="nav-track hidden items-center gap-0.5 lg:flex"
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
        >
          {NAV.map((n) => (
            <Link
              key={n.path}
              href={n.path}
              aria-current={active(n.path) ? "page" : undefined}
              onPointerEnter={() => setHover(n.path)}
              onFocus={() => setHover(n.path)}
              className="relative rounded-[12px] px-4 py-2 text-[0.95rem] font-medium text-ink-2 transition-colors hover:text-ink aria-[current=page]:text-[var(--nav-active)]"
            >
              {shown === n.path && (
                <motion.span
                  layoutId="nav-chip"
                  className="nav-chip"
                  aria-hidden
                  transition={reduce ? { duration: 0 } : { type: "tween", duration: 0.42, ease: [0.33, 0, 0.15, 1] }}
                />
              )}
              <span className="relative z-10">{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="hidden justify-self-end lg:block">
          <Link href="/contact" className="btn btn-raised min-h-[2.6rem] gap-2 py-2 pl-3.5 pr-4 text-[0.92rem]">
            <Call size={16} />
            Contact
          </Link>
        </div>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-full border border-iron-strong bg-panel lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <Close size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="Main"
            initial={reduce ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, transition: { duration: 0.15 } }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-x-0 top-full h-[calc(100dvh-var(--header-h))] overflow-y-auto border-t border-iron bg-ground lg:hidden"
          >
            <ul className="hall py-4">
              {[...NAV, { label: "Contact", path: "/contact" }].map((n, i) => (
                <motion.li
                  key={n.path}
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.04 * i, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="border-b border-iron"
                >
                  <Link
                    href={n.path}
                    aria-current={active(n.path) ? "page" : undefined}
                    className="flex items-center justify-between py-4 font-display text-[1.6rem] font-semibold tracking-tight"
                  >
                    {n.label}
                    <ArrowRight size={20} className="text-ink-3" />
                  </Link>
                </motion.li>
              ))}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
