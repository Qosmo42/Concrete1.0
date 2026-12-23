"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { EventAssets } from "@/lib/assets";
import { EVENT } from "@/lib/event";
import { MOTION, prefersStill } from "@/lib/motion";
import Heading from "./Heading";
import Water from "./Water";

export default function Venue({ assets }: { assets: EventAssets }) {
  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        gsap.fromTo(
          ".venue-view",
          { opacity: 0, yPercent: -7 },
          { opacity: 1, yPercent: 0, ease: "none", scrollTrigger: { trigger: root.current, start: "top 85%", end: "top top", scrub: 0.7 } },
        );
        gsap.fromTo(
          ".venue-in",
          { opacity: 0, y: 22 },
          { opacity: 1, y: 0, duration: 1.4, stagger: 0.18, ease: "power3.out", scrollTrigger: { trigger: ".venue-copy", start: "top 80%" } },
        );
      });
    },
    { scope: root },
  );

  useEffect(() => {
    const v = video.current;
    if (!v || prefersStill()) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) void v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={root} className="scene venue">
      <div className="venue-view layer">
        {assets.venueVideo ? (
          <video
            ref={video}
            className="cover"
            src={assets.venueVideo}
            poster={assets.venueImage ?? undefined}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="Wave Bolgoda in the evening"
          />
        ) : assets.venueImage ? (
          <img className="cover" src={assets.venueImage} alt="Wave Bolgoda" loading="lazy" />
        ) : (
          <Water />
        )}
      </div>
      <div className="venue-veil" aria-hidden />
      <Heading className="venue-heading">WHERE MUSIC MEETS THE WATER</Heading>
      <div className="venue-copy">
        <p className="venue-name gold-text venue-in">{EVENT.venue}</p>
        <p className="venue-when venue-in">
          {EVENT.date}
          <br />
          {EVENT.time}
        </p>
        <div className="venue-in">
          <a className="gold-btn" href={EVENT.directions} target="_blank" rel="noopener noreferrer">
            Get Directions
          </a>
        </div>
        <img className="byob venue-in" src="/assets/byob.webp" alt="BYOB: Bring Your Own Bottle" loading="lazy" width={496} height={492} />
      </div>
    </section>
  );
}
