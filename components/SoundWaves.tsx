"use client";

import { useEffect, useRef } from "react";
import { prefersStill } from "@/lib/motion";

/** Fine golden strings of sound. Amplitude follows the CSS variable --amp on the canvas (0 to 1). */
export default function SoundWaves({ className = "", lines = 5 }: { className?: string; lines?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext("2d")!;
    const still = prefersStill();
    const dpr = Math.min(devicePixelRatio || 1, 1.75);
    let W = 0, H = 0, raf = 0, grad: CanvasGradient;

    const draw = (t: number) => {
      const amp = parseFloat(cv.style.getPropertyValue("--amp") || "1");
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      if (amp < 0.004) return;
      c.strokeStyle = grad;
      c.globalCompositeOperation = "lighter";
      const step = Math.max(4, W / 160);
      for (let l = 0; l < lines; l++) {
        const k = l / lines;
        c.beginPath();
        for (let x = 0; x <= W + step; x += step) {
          const u = x / W;
          const hush = 0.28 + 0.72 * Math.abs(u * 2 - 1) ** 0.8;
          const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.9 * hush;
          const y =
            (Math.sin(u * 9 + t * 0.9 + k * 2.4) * 0.5 +
              Math.sin(u * 21 - t * 1.3 + k * 4) * 0.26 +
              Math.sin(u * 47 + t * 2.1 + l) * 0.09) * env * amp * (1 - k * 0.45);
          const py = H / 2 + y * H * 0.5;
          if (x) c.lineTo(x, py);
          else c.moveTo(x, py);
        }
        c.globalAlpha = 0.1 * amp;
        c.lineWidth = 5;
        c.stroke();
        c.globalAlpha = (0.8 - k * 0.6) * amp;
        c.lineWidth = 1;
        c.stroke();
      }
    };
    const size = () => {
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      grad = c.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, "rgba(168,90,22,0)");
      grad.addColorStop(0.25, "#DDA438");
      grad.addColorStop(0.5, "#FFE6BA");
      grad.addColorStop(0.75, "#DDA438");
      grad.addColorStop(1, "rgba(168,90,22,0)");
      draw(2);
    };
    const loop = (ms: number) => {
      draw(ms / 1000);
      raf = requestAnimationFrame(loop);
    };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting && !still) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [lines]);

  return <canvas ref={ref} className={`waves ${className}`} aria-hidden />;
}
