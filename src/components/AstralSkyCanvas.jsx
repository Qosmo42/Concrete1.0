import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';

const MAX_DUST = 70;
const STAR_COLORS_DARK = ['#FFFFFF', '#DCE8FF', '#B8D4FF', '#FFE9C2', '#C9D6FF'];
const STAR_COLORS_LIGHT = ['#3B5BDB', '#5C7CFA', '#4C6EF5', '#748FFC'];

function drawFourPointStar(ctx, x, y, outerR, innerR, rot, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * AstralSkyCanvas
 * Renders ONLY when studyMood === 'astral'.
 * - Background canvas (z-0): twinkling parallax starfield + subtle shooting stars
 * - Foreground canvas (z-50, pointer-events-none): 4-point star luster & stardust comet trail
 * Zero DOM/canvas overhead on Warm, Creative, and Minimal themes.
 */
export default function AstralSkyCanvas() {
  const { studyMood, theme, astralTrailEnabled } = useApp();
  const skyRef = useRef(null);
  const dustRef = useRef(null);
  const themeRef = useRef(theme);
  const trailRef = useRef(astralTrailEnabled);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    trailRef.current = astralTrailEnabled;
  }, [astralTrailEnabled]);

  useEffect(() => {
    if (studyMood !== 'astral') return undefined;

    const skyCanvas = skyRef.current;
    const dustCanvas = dustRef.current;
    if (!skyCanvas || !dustCanvas) return undefined;

    const skyCtx = skyCanvas.getContext('2d');
    const dustCtx = dustCanvas.getContext('2d');
    if (!skyCtx || !dustCtx) return undefined;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let W = window.innerWidth;
    let H = window.innerHeight;
    let stars = [];
    const shootingStars = [];
    const stardust = [];
    const pointer = { x: W / 2, y: H / 2, moved: false };
    const parallax = { x: 0, y: 0 };
    let lastDustTime = 0;
    let rafId = 0;

    function initSky() {
      W = skyCanvas.width = dustCanvas.width = window.innerWidth;
      H = skyCanvas.height = dustCanvas.height = window.innerHeight;
      stars = [];
      const count = Math.min(130, Math.max(55, Math.floor((W * H) / 11500)));
      for (let i = 0; i < count; i++) {
        const depth = 0.25 + Math.random() * 0.75;
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: (0.45 + Math.random() * 1.3) * depth,
          depth,
          phase: Math.random() * Math.PI * 2,
          speed: 0.008 + Math.random() * 0.02,
          color: STAR_COLORS_DARK[Math.floor(Math.random() * STAR_COLORS_DARK.length)],
          isFourPoint: Math.random() > 0.88,
        });
      }
    }

    initSky();
    window.addEventListener('resize', initSky);

    function handleMouseMove(e) {
      const dx = e.clientX - pointer.x;
      const dy = e.clientY - pointer.y;
      const dist = Math.hypot(dx, dy);
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.moved = true;

      if (!trailRef.current || reducedMotion) return;

      const now = performance.now();
      if (dist > 2.5 && now - lastDustTime > 16) {
        lastDustTime = now;
        const isDark = themeRef.current === 'dark';
        const palette = isDark ? STAR_COLORS_DARK : STAR_COLORS_LIGHT;
        const spawnCount = dist > 18 ? 2 : 1;
        for (let s = 0; s < spawnCount; s++) {
          if (stardust.length >= MAX_DUST) stardust.shift();
          const isSparkle = Math.random() > 0.62;
          stardust.push({
            x: e.clientX + (Math.random() - 0.5) * 6,
            y: e.clientY + (Math.random() - 0.5) * 6,
            vx: -dx * 0.035 + (Math.random() - 0.5) * 0.45,
            vy: -dy * 0.035 + (Math.random() - 0.5) * 0.45 + 0.14,
            size: isSparkle ? 3.2 + Math.random() * 3.4 : 0.9 + Math.random() * 1.5,
            isSparkle,
            rot: Math.random() * Math.PI,
            vrot: (Math.random() - 0.5) * 0.04,
            alpha: isSparkle ? 0.92 : 0.72,
            decay: isSparkle ? 0.022 : 0.018,
            color: palette[Math.floor(Math.random() * palette.length)],
          });
        }
      }
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    function renderLoop() {
      const isDark = themeRef.current === 'dark';

      // 1. Deep Observatory Starfield
      skyCtx.clearRect(0, 0, W, H);
      if (isDark) {
        const neb = skyCtx.createRadialGradient(
          W * 0.75,
          H * 0.18,
          20,
          W * 0.75,
          H * 0.18,
          W * 0.55
        );
        neb.addColorStop(0, 'rgba(67, 108, 214, 0.14)');
        neb.addColorStop(0.5, 'rgba(99, 72, 180, 0.06)');
        neb.addColorStop(1, 'rgba(7, 11, 22, 0)');
        skyCtx.fillStyle = neb;
        skyCtx.fillRect(0, 0, W, H);
      }

      if (!reducedMotion) {
        const targetPx = (pointer.x / W - 0.5) * -18;
        const targetPy = (pointer.y / H - 0.5) * -14;
        parallax.x += (targetPx - parallax.x) * 0.04;
        parallax.y += (targetPy - parallax.y) * 0.04;
      }

      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        if (!reducedMotion) st.phase += st.speed;
        const twinkle = reducedMotion ? 0.75 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(st.phase));
        const sx = (st.x + parallax.x * st.depth + W) % W;
        const sy = (st.y + parallax.y * st.depth + H) % H;
        const baseAlpha = isDark ? twinkle * 0.9 : twinkle * 0.25;
        const col = isDark ? st.color : '#3B5BDB';

        if (st.isFourPoint) {
          drawFourPointStar(skyCtx, sx, sy, st.r * 3, st.r * 0.7, 0, col, baseAlpha);
        } else {
          skyCtx.beginPath();
          skyCtx.arc(sx, sy, st.r, 0, Math.PI * 2);
          skyCtx.fillStyle = col;
          skyCtx.globalAlpha = baseAlpha;
          skyCtx.fill();
        }
      }
      skyCtx.globalAlpha = 1;

      if (isDark && !reducedMotion && Math.random() < 0.0055 && shootingStars.length < 2) {
        shootingStars.push({
          x: W * (0.2 + Math.random() * 0.7),
          y: H * (0.04 + Math.random() * 0.35),
          vx: -6 - Math.random() * 4,
          vy: 2.5 + Math.random() * 2.5,
          alpha: 0.85,
        });
      }
      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const ss = shootingStars[i];
        ss.x += ss.vx;
        ss.y += ss.vy;
        ss.alpha -= 0.018;
        if (ss.alpha <= 0) {
          shootingStars.splice(i, 1);
          continue;
        }
        const grad = skyCtx.createLinearGradient(
          ss.x,
          ss.y,
          ss.x - ss.vx * 8,
          ss.y - ss.vy * 8
        );
        grad.addColorStop(0, `rgba(235, 244, 255, ${ss.alpha})`);
        grad.addColorStop(1, 'rgba(138, 180, 255, 0)');
        skyCtx.strokeStyle = grad;
        skyCtx.lineWidth = 1.4;
        skyCtx.beginPath();
        skyCtx.moveTo(ss.x, ss.y);
        skyCtx.lineTo(ss.x - ss.vx * 8, ss.y - ss.vy * 8);
        skyCtx.stroke();
      }

      // 2. Silky Stardust Comet Trail
      dustCtx.clearRect(0, 0, W, H);
      if (trailRef.current && !reducedMotion) {
        if (pointer.moved) {
          const halo = dustCtx.createRadialGradient(
            pointer.x,
            pointer.y,
            0,
            pointer.x,
            pointer.y,
            18
          );
          halo.addColorStop(
            0,
            isDark ? 'rgba(210, 230, 255, 0.26)' : 'rgba(59, 91, 219, 0.14)'
          );
          halo.addColorStop(1, 'rgba(138, 180, 255, 0)');
          dustCtx.fillStyle = halo;
          dustCtx.beginPath();
          dustCtx.arc(pointer.x, pointer.y, 18, 0, Math.PI * 2);
          dustCtx.fill();
        }

        // Delicate constellation tethers
        for (let i = 0; i < stardust.length; i++) {
          const a = stardust[i];
          if (!a.isSparkle || a.alpha < 0.35) continue;
          for (let j = i + 1; j < stardust.length; j++) {
            const b = stardust[j];
            if (!b.isSparkle || b.alpha < 0.35) continue;
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < 52) {
              dustCtx.strokeStyle = isDark
                ? 'rgba(170, 205, 255, 0.22)'
                : 'rgba(59, 91, 219, 0.16)';
              dustCtx.globalAlpha = Math.min(a.alpha, b.alpha) * (1 - d / 52);
              dustCtx.lineWidth = 0.7;
              dustCtx.beginPath();
              dustCtx.moveTo(a.x, a.y);
              dustCtx.lineTo(b.x, b.y);
              dustCtx.stroke();
            }
          }
        }
        dustCtx.globalAlpha = 1;

        for (let i = stardust.length - 1; i >= 0; i--) {
          const p = stardust[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.97;
          p.vy *= 0.97;
          p.rot += p.vrot;
          p.alpha -= p.decay;
          if (p.alpha <= 0) {
            stardust.splice(i, 1);
            continue;
          }

          if (p.isSparkle) {
            const glow = dustCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.2);
            glow.addColorStop(
              0,
              isDark
                ? `rgba(220, 236, 255, ${p.alpha * 0.42})`
                : `rgba(59, 91, 219, ${p.alpha * 0.24})`
            );
            glow.addColorStop(1, 'rgba(138, 180, 255, 0)');
            dustCtx.fillStyle = glow;
            dustCtx.beginPath();
            dustCtx.arc(p.x, p.y, p.size * 2.2, 0, Math.PI * 2);
            dustCtx.fill();

            drawFourPointStar(dustCtx, p.x, p.y, p.size, p.size * 0.24, p.rot, p.color, p.alpha);
          } else {
            dustCtx.beginPath();
            dustCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            dustCtx.fillStyle = p.color;
            dustCtx.globalAlpha = p.alpha;
            dustCtx.fill();
            dustCtx.globalAlpha = 1;
          }
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    }

    rafId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', initSky);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [studyMood]);

  if (studyMood !== 'astral') return null;

  return (
    <>
      <canvas
        ref={skyRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-screen w-screen"
      />
      <canvas
        ref={dustRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[70] h-screen w-screen"
      />
    </>
  );
}
