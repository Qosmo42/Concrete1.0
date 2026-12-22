"use client";

import { useEffect, useRef } from "react";
import { onPulse, type Pulse } from "@/lib/pulse";

/**
 * The page's backdrop is the work itself: payments drift in from the left along
 * gently curving lanes and cross Argus's gate. Approved ones cool to blue and move
 * on, reviewed ones flare amber and ring, blocked ones shatter at the gate.
 * With a live stream every dot is a real scored payment; otherwise it idles at the
 * same mix the live bank shows.
 */

type Decision = "approve" | "review" | "block";
type Lane = { y: number; amp: number; freq: number; phase: number; speed: number; drift: number };
type Dot = { lane: number; x: number; v: number; r: number; d: Decision; scored: boolean; dead: number };
type Ring = { x: number; y: number; t: number; c: string };
type Shard = { x: number; y: number; vx: number; vy: number; t: number };

const RGB = {
  ink: "205, 214, 228",
  cool: "112, 182, 246",
  amber: "242, 182, 72",
  red: "240, 108, 98",
};
const MAX_DOTS = 240;
const GATE = 0.64;

function pick(): Decision {
  const u = Math.random();
  return u < 0.006 ? "block" : u < 0.03 ? "review" : "approve";
}

export function LiveBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0, H = 0, raf = 0, last = performance.now(), lastReal = 0, ambient = 0, scan = 0;
    let lanes: Lane[] = [];
    const dots: Dot[] = [];
    const rings: Ring[] = [];
    const shards: Shard[] = [];
    const queue: Decision[] = [];

    const laneY = (l: Lane, x: number, t: number) =>
      l.y + Math.sin(x * l.freq + l.phase + t * l.drift) * l.amp;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(7, Math.min(16, Math.round(H / 62)));
      lanes = Array.from({ length: n }, (_, i) => ({
        y: ((i + 0.5) / n) * H + (Math.random() - 0.5) * 18,
        amp: 10 + Math.random() * 34,
        freq: 0.0022 + Math.random() * 0.0035,
        phase: Math.random() * Math.PI * 2,
        speed: 0.75 + Math.random() * 0.6,
        drift: 0.08 + Math.random() * 0.18,
      }));
    };

    const spawn = (d: Decision, x = -20) => {
      if (dots.length >= MAX_DOTS) return;
      const lane = Math.floor(Math.random() * lanes.length);
      dots.push({ lane, x, v: (70 + Math.random() * 70) * lanes[lane].speed, r: 1.4 + Math.random() * 1.2, d, scored: false, dead: 0 });
    };

    const off = onPulse((ps: Pulse[]) => {
      lastReal = performance.now();
      for (const p of ps) if (queue.length < 60) queue.push((p.decision as Decision) ?? "approve");
    });

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const gx = W * (W < 640 ? 0.9 : GATE);

      // Feed: real payments when the stream is talking, a quiet idle mix otherwise.
      const realActive = now - lastReal < 4000;
      if (queue.length) {
        // release queued real payments a few at a time so a burst reads as a flow
        const n = Math.min(queue.length, Math.max(1, Math.round(queue.length * dt * 4)));
        for (let i = 0; i < n; i++) spawn(queue.shift()!);
      } else if (!realActive) {
        ambient += dt * 12;
        while (ambient >= 1) { spawn(pick()); ambient -= 1; }
      }

      ctx.clearRect(0, 0, W, H);

      // The gate: a faint cool column with a scanning eye travelling down it.
      const glow = ctx.createLinearGradient(gx - 90, 0, gx + 90, 0);
      glow.addColorStop(0, `rgba(${RGB.cool}, 0)`);
      glow.addColorStop(0.5, `rgba(${RGB.cool}, 0.10)`);
      glow.addColorStop(1, `rgba(${RGB.cool}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(gx - 90, 0, 180, H);
      const line = ctx.createLinearGradient(0, 0, 0, H);
      line.addColorStop(0, `rgba(${RGB.cool}, 0)`);
      line.addColorStop(0.5, `rgba(${RGB.cool}, 0.5)`);
      line.addColorStop(1, `rgba(${RGB.cool}, 0)`);
      ctx.fillStyle = line;
      ctx.fillRect(gx - 0.5, 0, 1, H);
      scan = (scan + dt * 0.12) % 1.3;
      const sy = (scan - 0.15) * H;
      const eye = ctx.createLinearGradient(0, sy - 120, 0, sy + 120);
      eye.addColorStop(0, `rgba(${RGB.cool}, 0)`);
      eye.addColorStop(0.5, `rgba(${RGB.cool}, 0.95)`);
      eye.addColorStop(1, `rgba(${RGB.cool}, 0)`);
      ctx.fillStyle = eye;
      ctx.fillRect(gx - 1.5, sy - 120, 3, 240);
      for (let y = 18; y < H; y += 36) {
        ctx.fillStyle = `rgba(${RGB.cool}, 0.3)`;
        ctx.fillRect(gx - 4, y, 8, 1);
      }

      // Payments.
      for (let i = dots.length - 1; i >= 0; i--) {
        const p = dots[i];
        const l = lanes[p.lane];
        if (!l) { dots.splice(i, 1); continue; }
        if (p.d === "block" && p.scored) {
          p.dead += dt;
          if (p.dead > 0.05) { dots.splice(i, 1); continue; }
        } else {
          const slow = p.scored && p.d === "review" ? 0.55 : 1;
          p.x += p.v * dt * slow;
        }
        const y = laneY(l, p.x, t);

        if (!p.scored && p.x >= gx) {
          p.scored = true;
          if (p.d === "review") rings.push({ x: gx, y, t: 0, c: RGB.amber });
          if (p.d === "block") {
            rings.push({ x: gx, y, t: 0, c: RGB.red });
            for (let k = 0; k < 7; k++) {
              const a = (Math.PI * 2 * k) / 7 + Math.random() * 0.5;
              const s = 40 + Math.random() * 70;
              shards.push({ x: gx, y, vx: Math.cos(a) * s - 20, vy: Math.sin(a) * s, t: 0 });
            }
          }
        }
        if (p.x > W + 40) { dots.splice(i, 1); continue; }

        const edge = Math.min(1, (p.x + 20) / 160, (W + 40 - p.x) / 220);
        const c = !p.scored ? RGB.ink : p.d === "approve" ? RGB.cool : p.d === "review" ? RGB.amber : RGB.red;
        const a = (!p.scored ? 0.55 : p.d === "approve" ? 0.75 : 1) * edge;
        const tail = p.scored && p.d !== "approve" ? 120 : 52;

        // tail follows the lane's curve
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) {
          const tx = p.x - (tail * s) / 6;
          const ty = laneY(l, tx, t);
          if (s === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty);
        }
        const g = ctx.createLinearGradient(p.x, 0, p.x - tail, 0);
        g.addColorStop(0, `rgba(${c}, ${a * 0.55})`);
        g.addColorStop(1, `rgba(${c}, 0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = p.r * (p.scored && p.d !== "approve" ? 1.4 : 0.9);
        ctx.stroke();

        if (p.scored && p.d === "review") {
          ctx.fillStyle = `rgba(${c}, ${0.16 * edge})`;
          ctx.beginPath(); ctx.arc(p.x, y, p.r * 7, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = `rgba(${c}, ${a})`;
        ctx.beginPath(); ctx.arc(p.x, y, p.r * (p.scored && p.d !== "approve" ? 1.7 : 1), 0, Math.PI * 2); ctx.fill();
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.t += dt;
        if (r.t > 1.1) { rings.splice(i, 1); continue; }
        const k = r.t / 1.1;
        ctx.strokeStyle = `rgba(${r.c}, ${0.7 * (1 - k)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(r.x, r.y, 4 + k * 34, 0, Math.PI * 2); ctx.stroke();
      }
      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i];
        s.t += dt;
        if (s.t > 0.9) { shards.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.96; s.vy *= 0.96;
        ctx.fillStyle = `rgba(${RGB.red}, ${0.9 * (1 - s.t / 0.9)})`;
        ctx.fillRect(s.x - 1, s.y - 1, 2, 2);
      }

      if (!still) raf = requestAnimationFrame(draw);
    };

    resize();
    if (still) {
      // one composed frame: a stream already in flight
      for (let i = 0; i < 120; i++) spawn(pick(), Math.random() * W);
      draw(performance.now());
    } else {
      for (let i = 0; i < 110; i++) spawn(pick(), Math.random() * W * GATE);
      raf = requestAnimationFrame(draw);
    }

    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) { last = performance.now(); raf = requestAnimationFrame(draw); }
    };
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf); off();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="bg-aura absolute inset-0" />
      <div className="bg-grid absolute inset-0" />
      <canvas ref={ref} className="absolute inset-0" />
      <div className="bg-vignette absolute inset-0" />
    </div>
  );
}
