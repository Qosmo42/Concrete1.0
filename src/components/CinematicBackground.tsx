import React, { useEffect, useRef } from 'react';

const CODE_GLYPHS = ['{ }', '=>', '</>', 'fn()', '[ ]', 'if:', '::', 'λ'];

interface OrbitalNode {
  xRatio: number;
  yRatio: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  glyph?: string;
  phase: number;
}

export const CinematicBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', handleMotionChange);

    const isMobile = window.innerWidth < 768;
    const nodeCount = isMobile ? 14 : 26;
    const nodes: OrbitalNode[] = Array.from({ length: nodeCount }, (_, idx) => ({
      xRatio: ((idx * 37) % 100) / 100,
      yRatio: ((idx * 53 + 11) % 100) / 100,
      vx: ((idx % 2 === 0 ? 1 : -1) * (0.00012 + (idx % 5) * 0.00003)),
      vy: ((idx % 3 === 0 ? -1 : 1) * (0.00009 + (idx % 4) * 0.000025)),
      radius: 1.25 + (idx % 3) * 0.6,
      alpha: 0.18 + (idx % 4) * 0.08,
      glyph: idx % 4 === 0 ? CODE_GLYPHS[(idx / 4) % CODE_GLYPHS.length] : undefined,
      phase: idx * 0.65,
    }));

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = 1;
      width = Math.max(320, rect.width);
      height = Math.max(320, rect.height);
      canvas.width = Math.floor(width);
      canvas.height = Math.floor(height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let animationFrameId = 0;
    let lastDrawMs = 0;
    let time = 0;
    const FRAME_INTERVAL_MS = 50; // Smooth ~20fps ambient motion with minimal compositor load

    const drawFrame = (now: number) => {
      if (document.visibilityState === 'hidden') {
        animationFrameId = requestAnimationFrame(drawFrame);
        return;
      }
      if (!reducedMotion && lastDrawMs !== 0 && now - lastDrawMs < FRAME_INTERVAL_MS) {
        animationFrameId = requestAnimationFrame(drawFrame);
        return;
      }
      lastDrawMs = now;

      ctx.clearRect(0, 0, width, height);

      // 1. Slowly flowing violet & muted blue Bezier orbital ribbons
      const ribbonCount = isMobile ? 2 : 3;
      for (let r = 0; r < ribbonCount; r++) {
        const yBase = height * (0.22 + r * 0.24);
        const waveOffset = Math.sin(time * 0.018 + r * 1.8) * 58;
        const waveOffset2 = Math.cos(time * 0.015 + r * 2.1) * 44;

        const grad = ctx.createLinearGradient(0, yBase - 60, width, yBase + 60);
        grad.addColorStop(0, 'rgba(124, 58, 237, 0)');
        grad.addColorStop(0.32, r % 2 === 0 ? 'rgba(139, 92, 246, 0.20)' : 'rgba(96, 165, 250, 0.15)');
        grad.addColorStop(0.68, 'rgba(196, 181, 253, 0.16)');
        grad.addColorStop(1, 'rgba(124, 58, 237, 0)');

        ctx.beginPath();
        ctx.moveTo(-40, yBase + waveOffset * 0.5);
        ctx.bezierCurveTo(
          width * 0.32,
          yBase - 95 + waveOffset,
          width * 0.68,
          yBase + 95 + waveOffset2,
          width + 40,
          yBase - waveOffset * 0.4
        );
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }

      // 2. Interconnected neural-code constellation nodes & faint code glyphs
      const linkDist = isMobile ? 120 : 170;
      ctx.font = '500 11px "IBM Plex Mono", monospace';

      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (!reducedMotion) {
          node.xRatio += node.vx * 1.5;
          node.yRatio += node.vy * 1.5;
          if (node.xRatio < 0.02 || node.xRatio > 0.98) node.vx *= -1;
          if (node.yRatio < 0.04 || node.yRatio > 0.96) node.vy *= -1;
        }

        const x = node.xRatio * width;
        const y = node.yRatio * height;
        const pulse = 0.72 + Math.sin(time * 0.045 + node.phase) * 0.28;

        for (let j = i + 1; j < nodes.length; j++) {
          const other = nodes[j];
          const ox = other.xRatio * width;
          const oy = other.yRatio * height;
          const dx = x - ox;
          const dy = y - oy;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDist) {
            const lineAlpha = (1 - dist / linkDist) * 0.16;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ox, oy);
            ctx.strokeStyle = `rgba(167, 139, 250, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(x, y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(196, 181, 253, ${(node.alpha * pulse).toFixed(3)})`;
        ctx.fill();

        if (node.glyph) {
          ctx.fillStyle = `rgba(196, 181, 253, ${(0.09 * pulse).toFixed(3)})`;
          ctx.fillText(node.glyph, x + 8, y + 4);
        }
      }

      if (!reducedMotion) {
        time += 1;
        animationFrameId = requestAnimationFrame(drawFrame);
      }
    };

    animationFrameId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#06060A]"
    >
      {/* Base deep midnight-purple & charcoal atmospheric gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 82% 58% at 50% -6%, rgba(88, 28, 135, 0.38), rgba(21, 13, 41, 0.32) 44%, rgba(6, 6, 10, 0.98) 82%)',
        }}
      />

      {/* Smooth drifting ambient violet bloom */}
      <div
        className="animate-fixora-drift absolute -top-48 left-1/2 h-[560px] w-[820px] -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(124, 58, 237, 0.24) 0%, rgba(91, 33, 182, 0.12) 40%, transparent 72%)',
        }}
      />

      {/* Diagonal sweeping violet light beam */}
      <div
        className="animate-fixora-beam absolute -top-32 left-1/4 h-[580px] w-[460px]"
        style={{
          background:
            'radial-gradient(ellipse 55% 85% at 50% 15%, rgba(167, 139, 250, 0.17) 0%, rgba(124, 58, 237, 0.08) 48%, transparent 74%)',
        }}
      />

      {/* Precision SVG Orbital Architecture & Hairline Grid */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.4]"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="fixoraHorizonFade" cx="50%" cy="22%" r="60%">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#6366F1" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#06060A" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fixoraBeamStroke" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7C3AED" stopOpacity="0" />
            <stop offset="50%" stopColor="#C4B5FD" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g stroke="rgba(255,255,255,0.035)" strokeWidth="1">
          <line x1="240" y1="0" x2="240" y2="900" />
          <line x1="480" y1="0" x2="480" y2="900" />
          <line x1="720" y1="0" x2="720" y2="900" />
          <line x1="960" y1="0" x2="960" y2="900" />
          <line x1="1200" y1="0" x2="1200" y2="900" />
          <line x1="0" y1="220" x2="1440" y2="220" />
          <line x1="0" y1="480" x2="1440" y2="480" />
          <line x1="0" y1="740" x2="1440" y2="740" />
        </g>

        <g className="animate-fixora-orbit" style={{ transformOrigin: '720px 260px' }}>
          <ellipse
            cx="720"
            cy="260"
            rx="540"
            ry="230"
            stroke="url(#fixoraBeamStroke)"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
        </g>
        <g className="animate-fixora-orbit-reverse" style={{ transformOrigin: '720px 260px' }}>
          <ellipse
            cx="720"
            cy="260"
            rx="380"
            ry="155"
            stroke="rgba(196, 181, 253, 0.14)"
            strokeWidth="1"
          />
        </g>

        <path
          d="M-80 610 Q720 430 1520 610"
          stroke="url(#fixoraBeamStroke)"
          strokeWidth="1.2"
        />
        <ellipse cx="720" cy="240" rx="680" ry="300" fill="url(#fixoraHorizonFade)" />
      </svg>

      {/* Live Canvas Flow Field & Neural Code Nodes */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Bottom vignette blend */}
      <div
        className="absolute inset-x-0 bottom-0 h-56"
        style={{
          background: 'linear-gradient(180deg, transparent 0%, #06060A 92%)',
        }}
      />
    </div>
  );
};
