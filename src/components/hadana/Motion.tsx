"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";

declare global {
  interface Window { __hdLenis?: Lenis }
}

/** Smooth scroll (Lenis) + scroll-rise reveals for [data-rise] elements. */
export default function Motion() {
  const path = usePathname();

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    document.documentElement.classList.add("hd-motion");
    const lenis = new Lenis({ lerp: 0.14, autoRaf: true, anchors: { offset: -80 } });
    window.__hdLenis = lenis;
    return () => {
      lenis.destroy();
      window.__hdLenis = undefined;
      document.documentElement.classList.remove("hd-motion");
    };
  }, []);

  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".hd [data-rise]:not(.is-in)")];
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [path]);

  return null;
}
