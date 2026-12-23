"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The hall floor under the hero: real 3D tiles (three.js), lit by a light that
 * follows the pointer. three is loaded after the page is idle, so the headline
 * and buttons paint first; the floor fades in once ready.
 * Listens on its parent section so it never blocks clicks (pointer-events: none).
 */
export default function HeroFloor() {
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = root.current!;
    const events = host.parentElement!;
    let destroy: (() => void) | undefined;
    let cancelled = false;

    const start = async () => {
      const probe = document.createElement("canvas");
      if (!probe.getContext("webgl2") && !probe.getContext("webgl")) return; // no WebGL: plain hero
      const { createTileFloor } = await import("./tileFloorScene");
      if (cancelled) return;
      destroy = createTileFloor(host, events, {
        still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        fine: window.matchMedia("(pointer: fine)").matches,
      });
      requestAnimationFrame(() => setReady(true));
    };

    const hasIdle = "requestIdleCallback" in window;
    const id = hasIdle
      ? window.requestIdleCallback(() => void start(), { timeout: 1200 })
      : window.setTimeout(() => void start(), 200);

    return () => {
      cancelled = true;
      if (hasIdle) window.cancelIdleCallback(id);
      else window.clearTimeout(id);
      destroy?.();
    };
  }, []);

  return <div ref={root} className={`hero-floor${ready ? " is-ready" : ""}`} aria-hidden />;
}
