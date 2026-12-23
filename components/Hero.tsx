"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { EventAssets } from "@/lib/assets";
import { EVENT } from "@/lib/event";
import { MOTION, prefersStill } from "@/lib/motion";
import { Beams, Smoke } from "./Atmosphere";
import Company from "./Company";
import EventLogo from "./EventLogo";
import ScrollCue from "./ScrollCue";

export default function Hero({ assets, opened }: { assets: EventAssets; opened: boolean }) {
  const root = useRef<HTMLElement>(null);

  // Depth: each layer leaves at its own pace on scroll, and leans gently with the pointer on desktop.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION, () => {
        const st = { trigger: root.current, start: "top top", end: "bottom top", scrub: 0.6 };
        gsap.to(".l-back", { yPercent: 14, ease: "none", scrollTrigger: st });
        gsap.to(".l-light", { yPercent: 8, ease: "none", scrollTrigger: st });
        gsap.to(".co-lead", { yPercent: 7, ease: "none", scrollTrigger: st });
        gsap.to(".co-band, .co-seniors", { yPercent: -7, ease: "none", scrollTrigger: st });
        gsap.to(".hero-copy", { yPercent: -60, opacity: 0, ease: "none", scrollTrigger: { ...st, end: "60% top" } });
        gsap.to(".cue-in", { opacity: 0, ease: "none", scrollTrigger: { ...st, end: "22% top" } });
        gsap.to(".hero-logo", { yPercent: -50, opacity: 0, ease: "none", scrollTrigger: { ...st, end: "70% top" } });
      });
      mm.add(`${MOTION} and (hover: hover)`, () => {
        const depths = [[".px-back", 10], [".px-light", -16], [".px-cast", -26]] as const;
        const layers = depths.map(([s, d]) => ({
          d,
          x: gsap.quickTo(s, "x", { duration: 1.6, ease: "power3" }),
          y: gsap.quickTo(s, "y", { duration: 1.6, ease: "power3" }),
        }));
        const move = (e: PointerEvent) => {
          const nx = e.clientX / innerWidth - 0.5;
          const ny = e.clientY / innerHeight - 0.5;
          layers.forEach((l) => {
            l.x(nx * l.d);
            l.y(ny * l.d * 0.5);
          });
        };
        addEventListener("pointermove", move, { passive: true });
        return () => removeEventListener("pointermove", move);
      });
    },
    { scope: root },
  );

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        if (!opened) {
          gsap.set([".hero-cast", ".hero-title", ".hero-date", ".hero-line", ".scroll-cue"], { opacity: 0 });
          return;
        }
        const gold = (delay: number) => [
          { opacity: 0, y: 18, backgroundPosition: "100% 0" },
          { opacity: 1, y: 0, backgroundPosition: "0% 0", duration: 1.8, delay, ease: "power3.out" },
        ] as const;
        gsap.fromTo(".hero-cast", { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 2.4, ease: "power3.out" });
        gsap.fromTo(".logo-shine", { backgroundPosition: "130% 0" }, { backgroundPosition: "-60% 0", duration: 2.4, delay: 0.3, ease: "power2.inOut" });
        gsap.fromTo(".hero-title", ...gold(0.8));
        gsap.fromTo(".hero-date", ...gold(1.4));
        gsap.fromTo(".hero-line", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 1.5, delay: 2, stagger: 0.4, ease: "power3.out" });
        gsap.fromTo(".scroll-cue", { opacity: 0 }, { opacity: 1, duration: 1.6, delay: 3.4 });
      });
    },
    { scope: root, dependencies: [opened], revertOnUpdate: true },
  );

  const next = () =>
    root.current?.nextElementSibling?.scrollIntoView({ behavior: prefersStill() ? "auto" : "smooth" });

  return (
    <section ref={root} className="scene hero">
      <div className="l-back layer">
        <div className="px-back layer">
          <picture>
            <source media="(min-aspect-ratio: 1/1)" srcSet="/stage/set-l.webp" />
            <img className="cover" src="/stage/set-p.webp" alt="" />
          </picture>
        </div>
      </div>
      <div className="l-light layer">
        <div className="px-light layer">
          <Beams className="on" />
        </div>
      </div>
      <Smoke />
      <div className="l-cast layer">
        <div className="px-cast layer">
          <div className="hero-cast">
            <Company />
          </div>
        </div>
      </div>
      <div className="hero-veil" aria-hidden />
      <EventLogo src={assets.logo} className="hero-logo" />
      <div className="hero-copy">
        <p className="hero-title gold-text">{EVENT.title}</p>
        <p className="hero-date gold-text">{EVENT.date}</p>
        <p className="hero-line">{EVENT.time}</p>
        <p className="hero-line">{EVENT.venue}</p>
      </div>
      <ScrollCue text="Scroll Down" onNext={next} />
    </section>
  );
}
