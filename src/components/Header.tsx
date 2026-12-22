"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import Logo from "@/app/icon.png";

const links = [
  { label: "Home", href: "#home" },
  { label: "About", href: "#about" },
  { label: "Projects", href: "#projects" },
  { label: "Skills", href: "#skills" },
];

export default function Header() {
  const [open, setOpen] = useState(false);

  const [active, setActive] = useState("#home");
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll("main > section"));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.classList.add("entered");
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    function scroll() {
      const top = window.innerHeight * 0.35;
      const current = sections
        .filter((el) => el.getBoundingClientRect().top <= top)
        .pop();
      setActive("#" + (current?.id || "home"));
      document.documentElement.toggleAttribute(
        "data-scrolled",
        window.scrollY > 24,
      );
    }
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", scroll);
    };
  }, []);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    const close = () => setOpen(false);
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [open]);

  return (
    <header
      className="mast"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="mast-inner">
        <nav aria-label="Main">
          <Link
            href="#home"
            onClick={() => setOpen(false)}
            className="brand"
            aria-label="Hussein Abou Rida home"
          >
            <Image src={Logo} alt="" width={50} height={50} loading="eager" />
          </Link>
          <div className="mast-links hidden items-center gap-9 md:flex">
            {links.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={active === link.href ? "location" : undefined}
                className="text-sm text-zinc-400 transition-colors duration-200 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <a className="talk" href="#contact" onClick={() => setOpen(false)}>
              Let&apos;s talk <ArrowUpRight size={17} />
            </a>
            <button
              ref={toggle}
              type="button"
              onClick={() => setOpen(!open)}
              className="grid size-11 place-items-center text-white md:hidden"
              aria-label="Toggle navigation"
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              {open ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </nav>

        {open && (
          <div
            id="mobile-menu"
            className="flex max-h-[calc(100dvh-7rem)] flex-col overflow-y-auto overscroll-contain border-t border-white/10 p-3 md:hidden"
          >
            {links.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={active === link.href ? "location" : undefined}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center px-2 text-base text-zinc-200 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
