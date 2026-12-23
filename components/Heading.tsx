"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { MOTION } from "@/lib/motion";

/** Words rise and catch the light as the heading enters. */
export default function Heading({ children, className = "" }: { children: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        gsap.fromTo(
          ref.current!.children,
          { opacity: 0, y: 26, backgroundPosition: "100% 0" },
          {
            opacity: 1,
            y: 0,
            backgroundPosition: "0% 0",
            duration: 1.5,
            stagger: 0.11,
            ease: "power3.out",
            scrollTrigger: { trigger: ref.current, start: "top 84%" },
          },
        );
      });
    },
    { scope: ref },
  );

  return (
    <h2 ref={ref} className={`heading ${className}`} aria-label={children}>
      {children.split(" ").map((w, i) => (
        <span key={i} className="gold-text" aria-hidden>
          {w}
        </span>
      ))}
    </h2>
  );
}
