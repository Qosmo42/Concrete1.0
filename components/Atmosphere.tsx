"use client";

import { useEffect, useRef } from "react";
import { prefersStill } from "@/lib/motion";

/**
 * One fixed dust layer shared by every scene, so the air feels continuous.
 * In the finale, particles are drawn toward the element marked [data-gather].
 */
export default function Atmosphere() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext("2d")!;
    const still = prefersStill();
    const dpr = Math.min(devicePixelRatio || 1, 1.75);
    let W = 0, H = 0, raf = 0, last = 0, scroll = scrollY, pull = 0;
    let target: DOMRect | null = null;

    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const s = sprite.getContext("2d")!;
    const g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,236,196,1)");
    g.addColorStop(0.16, "rgba(255,206,120,.75)");
    g.addColorStop(0.45, "rgba(221,164,56,.16)");
    g.addColorStop(1, "rgba(221,164,56,0)");
    s.fillStyle = g;
    s.fillRect(0, 0, 64, 64);

    const size = () => {
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      if (still) draw(0, 0);
    };
    const n = innerWidth < 768 ? 54 : 100;
    const dust = Array.from({ length: n }, (_, i) => {
      const z = Math.random() ** 2;
      return {
        x: Math.random(), y: Math.random(), z,
        r: 1.6 + z * 6.5, a: 0.22 + Math.random() * 0.6,
        vx: (Math.random() - 0.5) * 0.008, vy: -(0.006 + Math.random() * 0.013) * (0.5 + z),
        p: Math.random() * 6.28, s: 0.35 + Math.random() * 0.8, orbit: (i / n) * 6.28,
      };
    });

    function draw(t: number, dt: number) {
      const el = document.querySelector<HTMLElement>("[data-gather]");
      target = el ? el.getBoundingClientRect() : null;
      const near = target ? Math.max(0, 1 - Math.abs(target.top + target.height / 2 - H * 0.42) / (H * 0.75)) : 0;
      pull += (near - pull) * Math.min(1, dt * 1.1);
      const dy = scrollY - scroll;
      scroll = scrollY;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.globalCompositeOperation = "lighter";
      const e = pull * pull * (3 - 2 * pull);
      for (const d of dust) {
        d.x += (d.vx + Math.sin(t * 0.25 + d.p) * 0.004) * dt;
        d.y += d.vy * dt - (dy / H) * (0.06 + d.z * 0.3);
        if (d.y < -0.04) d.y += 1.08;
        if (d.y > 1.04) d.y -= 1.08;
        if (d.x < -0.04) d.x += 1.08;
        if (d.x > 1.04) d.x -= 1.08;
        let x = d.x * W, y = d.y * H;
        if (target && e > 0.002) {
          const a = d.orbit + t * (0.05 + d.z * 0.05);
          const k = 0.92 + 0.22 * Math.sin(d.p * 3 + t * 0.3);
          const tx = target.left + target.width / 2 + Math.cos(a) * (target.width * 0.56 + 18) * k;
          const ty = target.top + target.height / 2 + Math.sin(a) * (target.height * 0.62 + 18) * k;
          const m = e * (0.55 + 0.4 * Math.sin(d.p) ** 2);
          x += (tx - x) * m;
          y += (ty - y) * m;
        }
        c.globalAlpha = d.a * (0.6 + 0.4 * Math.sin(t * d.s + d.p));
        c.drawImage(sprite, x - d.r, y - d.r, d.r * 2, d.r * 2);
      }
    }
    const loop = (ms: number) => {
      const t = ms / 1000;
      draw(t, Math.min(0.05, t - last));
      last = t;
      raf = requestAnimationFrame(loop);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) raf = requestAnimationFrame(loop);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return <canvas ref={ref} className="dust" aria-hidden />;
}

export function Smoke({ className = "" }: { className?: string }) {
  return (
    <div className={`smoke ${className}`} aria-hidden>
      <i /><i />
    </div>
  );
}

export function Beams({ className = "" }: { className?: string }) {
  return (
    <div className={`beams ${className}`} aria-hidden>
      <i /><i /><i />
    </div>
  );
}
