"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * One motion grammar for every page:
 * headlines rise line by line from a mask, content settles upward,
 * swing tags and stall signs settle on their threads.
 * Nothing runs under prefers-reduced-motion; content is then shown as-is.
 */
export default function PageMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const root = scope.current!;

        gsap.utils.toArray<HTMLElement>("[data-kinetic]", root).forEach((el, idx) => {
          const spans = el.querySelectorAll(".ln > span");
          const top = el.getBoundingClientRect().top;
          const inView = top < window.innerHeight * 0.92;
          gsap.to(spans, {
            yPercent: 0,
            y: 0,
            duration: 1.15,
            ease: "expo.out",
            stagger: 0.09,
            delay: inView && idx === 0 ? 0.15 : 0,
            scrollTrigger: inView ? undefined : { trigger: el, start: "top 88%", once: true },
          });
        });

        const reveals = gsap.utils.toArray<HTMLElement>("[data-reveal]", root);
        const above = reveals.filter((el) => el.getBoundingClientRect().top < window.innerHeight * 0.95);
        gsap.to(above, { opacity: 1, y: 0, duration: 0.95, ease: "expo.out", stagger: 0.07, delay: 0.35 });
        // Safety net: nothing stays hidden if a trigger never fires.
        const safety = window.setTimeout(() => {
          reveals.forEach((el) => {
            if (el.getBoundingClientRect().top < window.innerHeight && Number(getComputedStyle(el).opacity) < 0.05)
              gsap.to(el, { opacity: 1, y: 0, duration: 0.6 });
          });
        }, 2500);

        ScrollTrigger.batch(reveals.filter((el) => !above.includes(el)), {
          start: "top 90%",
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, { opacity: 1, y: 0, duration: 0.95, ease: "expo.out", stagger: 0.07, overwrite: true }),
        });

        gsap.utils.toArray<HTMLElement>("[data-swing]", root).forEach((tag) => {
          gsap.from(tag, {
            rotate: -16,
            duration: 1.6,
            ease: "elastic.out(1, 0.45)",
            scrollTrigger: { trigger: tag, start: "top 92%", once: true },
          });
        });

        gsap.utils.toArray<HTMLElement>("[data-hang]", root).forEach((sign, i) => {
          gsap.from(sign, {
            rotate: i % 2 ? 4 : -4,
            y: -10,
            duration: 1.8,
            ease: "elastic.out(1, 0.4)",
            scrollTrigger: { trigger: sign, start: "top 90%", once: true },
          });
        });

        const desk = gsap.matchMedia();
        desk.add("(min-width: 1024px)", () => {
          gsap.utils.toArray<HTMLElement>("[data-parallax]", root).forEach((el) => {
            gsap.fromTo(
              el,
              { yPercent: 6 },
              {
                yPercent: -6,
                ease: "none",
                scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
              },
            );
          });
        });
        return () => {
          window.clearTimeout(safety);
          desk.revert();
        };
      });
    },
    { scope },
  );

  return (
    <div ref={scope} className="relative z-[1]">
      {children}
    </div>
  );
}
