"use client";

import { useRef, type ReactNode } from "react";

/**
 * Holds the hero headline and leans its liquid toward the pointer.
 * The liquid itself is pure CSS (.liquid in globals.css): this only sets --push,
 * a registered custom property that eases on its own, so there is no animation loop here.
 */
export default function LiquidHeadline({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    // pointer on the left pulls the liquid left, on the right lets it fall back right
    e.currentTarget.style.setProperty("--push", `${((0.5 - f) * 20).toFixed(1)}%`);
  };
  const leave = () => ref.current?.style.setProperty("--push", "0%");
  return (
    <div ref={ref} className="liquid-wrap" onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  );
}
