"use client";
import { useEffect, useRef } from "react";
import { useExplorer } from "@/hooks/use-explorer";

type Particle = { x: number; y: number; vx: number; vy: number; t: number; snow: boolean };
export function ChristmasCursor() {
  const { cursor, festive } = useExplorer();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!cursor || !festive) return;
    const query = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const layer = canvas.current;
    const ctx = layer?.getContext("2d");
    if (!layer || !ctx) return;
    let particles: Particle[] = [];
    let frame = 0;
    let last = 0;
    function resize() {
      const ratio = Math.min(devicePixelRatio, 2);
      layer!.width = innerWidth * ratio;
      layer!.height = innerHeight * ratio;
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    function draw(now: number) {
      ctx!.clearRect(0, 0, innerWidth, innerHeight);
      particles = particles.filter((particle) => now - particle.t < (particle.snow ? 600 : 360));
      for (const particle of particles) {
        const age = Math.max(now - particle.t, 0);
        const x = particle.x + age * particle.vx;
        const y = particle.y + age * particle.vy + age ** 2 * .000045;
        ctx!.globalAlpha = .8 * (1 - age / (particle.snow ? 600 : 360));
        ctx!.fillStyle = particle.snow ? "#eff4ff" : "#fadf9f";
        ctx!.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
        if (!particle.snow) { ctx!.fillRect(x - 3, y - .4, 6, .8); ctx!.fillRect(x - .4, y - 3, .8, 6); }
      }
      frame = particles.length ? requestAnimationFrame(draw) : 0;
    }
    function emit(event: PointerEvent, snow: boolean) {
      const now = performance.now();
      if (!query.matches || event.pointerType !== "mouse" || (!snow && now - last < 50)) return;
      last = now;
      particles = particles.slice(-30);
      for (let i = 0; i < (snow ? 9 : 1); i++) particles.push({ x: event.clientX, y: event.clientY, t: now, snow, vx: (Math.random() - .5) * .13, vy: snow ? -Math.random() * .1 : 0 });
      if (!frame) frame = requestAnimationFrame(draw);
    }
    const move = (event: PointerEvent) => emit(event, false);
    const click = (event: PointerEvent) => emit(event, true);
    function sync() {
      document.documentElement.classList.toggle("festive-pointer", query.matches);
      resize();
      if (!query.matches) { cancelAnimationFrame(frame); frame = 0; particles = []; }
    }
    sync();
    query.addEventListener("change", sync);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", click, { passive: true });
    return () => {
      document.documentElement.classList.remove("festive-pointer");
      query.removeEventListener("change", sync);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", click);
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
  }, [cursor, festive]);
  return <canvas className="cursor-layer" ref={canvas} aria-hidden="true" />;
}
