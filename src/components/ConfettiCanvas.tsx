import { useEffect, useRef } from 'react';

export interface ConfettiBurstOptions {
  intensity?: 'light' | 'medium' | 'grand';
  originY?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  opacity: number;
  shape: 'rect' | 'circle' | 'ribbon';
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
}

const PALETTE = [
  '#D4206A', // electric pink
  '#C6963A', // champagne gold
  '#F5D28B', // light gold foil
  '#DD6628', // warm tangerine
  '#9A7CB8', // soft lavender
  '#4A2070', // deep plum
  '#FAF7F2', // warm cream
];

interface ConfettiCanvasProps {
  trigger: number;
  intensity?: 'light' | 'medium' | 'grand';
}

export function ConfettiCanvas({ trigger, intensity = 'grand' }: ConfettiCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (trigger === 0) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const count = intensity === 'grand' ? 140 : intensity === 'medium' ? 75 : 40;
    const nowParticles: Particle[] = [];

    const spawnOrigin = (ox: number, oy: number, spread: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
        const speed = 7 + Math.random() * 11;
        const shapes: Particle['shape'][] = ['rect', 'ribbon', 'circle'];
        const shape = shapes[Math.floor(Math.random() * shapes.length)];
        nowParticles.push({
          x: ox + (Math.random() - 0.5) * 40,
          y: oy + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          w: shape === 'ribbon' ? 4 + Math.random() * 4 : 6 + Math.random() * 7,
          h: shape === 'ribbon' ? 14 + Math.random() * 12 : 4 + Math.random() * 5,
          color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.24,
          tilt: Math.random() * Math.PI,
          tiltSpeed: 0.08 + Math.random() * 0.12,
          opacity: 1,
          shape,
          gravity: 0.22 + Math.random() * 0.08,
          drag: 0.985,
          life: 0,
          maxLife: 170 + Math.random() * 90,
        });
      }
    };

    if (intensity === 'grand') {
      spawnOrigin(canvas.width * 0.22, canvas.height * 0.72, 1.0, Math.floor(count * 0.35));
      spawnOrigin(canvas.width * 0.78, canvas.height * 0.72, 1.0, Math.floor(count * 0.35));
      spawnOrigin(canvas.width * 0.5, canvas.height * 0.52, 1.5, Math.floor(count * 0.3));
    } else {
      spawnOrigin(canvas.width * 0.5, canvas.height * 0.55, 1.6, count);
    }

    particlesRef.current = [...particlesRef.current, ...nowParticles].slice(-320);

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const active: Particle[] = [];

      for (const p of particlesRef.current) {
        p.life += 1;
        if (p.life > p.maxLife || p.y > canvas.height + 60) continue;

        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx + Math.sin(p.tilt) * 0.65;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.tilt += p.tiltSpeed;

        const fadeStart = p.maxLife * 0.72;
        p.opacity = p.life > fadeStart ? Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart)) : 1;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;

        const scaleX = Math.cos(p.tilt);
        ctx.scale(Math.max(0.18, Math.abs(scaleX)), 1);

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }

        ctx.restore();
        active.push(p);
      }

      particlesRef.current = active;
      if (active.length > 0) {
        rafRef.current = window.requestAnimationFrame(animate);
      } else {
        rafRef.current = null;
      }
    };

    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(animate);
    }

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
    };
  }, [trigger, intensity]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-50"
    />
  );
}
