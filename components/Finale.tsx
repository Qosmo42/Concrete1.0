"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { EventAssets } from "@/lib/assets";
import { EVENT } from "@/lib/event";
import { MOTION } from "@/lib/motion";
import { Beams, Smoke } from "./Atmosphere";
import EventLogo from "./EventLogo";
import Stage, { LIGHTS } from "./Stage";

export default function Finale({ assets }: { assets: EventAssets }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        const lamps = gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top 75%", end: "top 10%", scrub: 0.8 } });
        LIGHTS.forEach((l, i) =>
          lamps.fromTo(`[data-light="${l}"]`, { opacity: 0 }, { opacity: 1, duration: 1, ease: "sine.inOut" }, i * 0.35),
        );
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top 30%" } })
          .fromTo(".logo", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 2, ease: "power3.out" }, 0)
          .fromTo(".logo-shine", { backgroundPosition: "130% 0" }, { backgroundPosition: "-60% 0", duration: 2.6, ease: "power2.inOut" }, 0.8)
          .fromTo(
            ".vow span",
            { opacity: 0, y: 24, backgroundPosition: "100% 0" },
            { opacity: 1, y: 0, backgroundPosition: "0% 0", duration: 1.7, stagger: 0.7, ease: "power3.out" },
            0.9,
          )
          .fromTo(".farewell", { opacity: 0 }, { opacity: 1, duration: 1.8 }, 3.5)
          .fromTo(".hosts", { opacity: 0 }, { opacity: 1, duration: 1.8 }, 4);
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} className="scene finale">
      <div className="layer">
        <Stage lit lazy />
      </div>
      <Beams className="on" />
      <Smoke />
      <div className="finale-veil" aria-hidden />
      <EventLogo src={assets.logo} className="finale-logo" gather />
      <p className="vow">
        <span className="gold-text">One Night.</span>
        <span className="gold-text">One Rhythm.</span>
        <span className="gold-text">Countless Memories.</span>
      </p>
      <p className="farewell">We Look Forward to Seeing You.</p>
      <footer className="hosts">
        {assets.organiserLogo ? <img src={assets.organiserLogo} alt={EVENT.organiser} loading="lazy" /> : <span>{EVENT.organiser}</span>}
        <i aria-hidden />
        {assets.waveLogo ? <img src={assets.waveLogo} alt="WAVE" loading="lazy" /> : <span>WAVE</span>}
      </footer>
    </section>
  );
}
