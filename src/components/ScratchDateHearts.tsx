import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Heart } from 'lucide-react';
import { CornerOrnamentSVG, LotusFlowerSVG } from './BuddhistMotifs';
import { COUPLE_DATA, VENUE_DATA } from '../data/weddingData';

interface HeartItem {
  id: string;
  value: string;
  sublabel: string;
  ariaLabel: string;
}

const DATE_HEARTS: HeartItem[] = [
  { id: 'day', value: '14', sublabel: 'Sunday', ariaLabel: 'Wedding day: 14, Sunday' },
  { id: 'month', value: 'FEB', sublabel: '6:05 PM', ariaLabel: 'Wedding month: February, 6:05 PM' },
  { id: 'year', value: '2027', sublabel: 'Kiwale, Pune', ariaLabel: 'Wedding year: 2027, Kiwale, Pune' },
];

// Balanced, plump, symmetrical royal heart path inside a 200x200 square coordinate system
const HEART_CLIP_PATH =
  'M100 176 C84 162 20 116 20 68 C20 38 44 18 70 18 C85 18 95 27 100 39 C105 27 115 18 130 18 C156 18 180 38 180 68 C180 116 116 162 100 176 Z';

const BURST_BUTTERFLIES = [
  { pathX: [0, -28, -58, -86], pathY: [0, -28, -74, -124], rotate: -18, scale: 0.95, delay: 0.04, primary: '#F5D589', secondary: '#E11D48' },
  { pathX: [0, 32, 62, 92], pathY: [0, -34, -84, -138], rotate: 16, scale: 1.05, delay: 0.08, primary: '#FB7185', secondary: '#FDE68A' },
  { pathX: [0, -14, 12, -24], pathY: [0, -48, -104, -158], rotate: -8, scale: 0.82, delay: 0.14, primary: '#FFF3D1', secondary: '#E8C984' },
];

const BURST_HEARTS = [
  { x: -34, y: -56, scale: 0.95, delay: 0.02, color: 'text-[#E11D48]' },
  { x: 0, y: -76, scale: 1.1, delay: 0.06, color: 'text-[#F3D899]' },
  { x: 36, y: -54, scale: 0.9, delay: 0.04, color: 'text-[#E11D48]' },
  { x: -58, y: -22, scale: 0.72, delay: 0.1, color: 'text-[#FB7185]' },
  { x: 58, y: -20, scale: 0.76, delay: 0.08, color: 'text-[#FB7185]' },
  { x: -20, y: -88, scale: 0.65, delay: 0.12, color: 'text-[#FDE68A]' },
  { x: 22, y: -84, scale: 0.68, delay: 0.07, color: 'text-[#F43F5E]' },
];

const CELEBRATION_FLOCK = [
  { left: '12%', xDrift: [0, 28, -18, 22], yEnd: -280, duration: 4.2, delay: 0.1, primary: '#F5D589', secondary: '#E11D48', size: 'h-7 w-7 sm:h-9 sm:w-9' },
  { left: '28%', xDrift: [0, -24, 16, -20], yEnd: -300, duration: 4.8, delay: 0.35, primary: '#FB7185', secondary: '#FDE68A', size: 'h-6 w-6 sm:h-8 sm:w-8' },
  { left: '48%', xDrift: [0, 20, -26, 14], yEnd: -320, duration: 4.5, delay: 0.2, primary: '#FFF3D1', secondary: '#D4AF65', size: 'h-8 w-8 sm:h-10 sm:w-10' },
  { left: '68%', xDrift: [0, -28, 22, -12], yEnd: -290, duration: 4.9, delay: 0.45, primary: '#F43F5E', secondary: '#FDE68A', size: 'h-6 w-6 sm:h-8 sm:w-8' },
  { left: '84%', xDrift: [0, -20, 14, -26], yEnd: -275, duration: 4.3, delay: 0.15, primary: '#E8C984', secondary: '#BE123C', size: 'h-7 w-7 sm:h-9 sm:w-9' },
];

interface ButterflySVGProps {
  primary: string;
  secondary: string;
  className?: string;
}

const ButterflySVG: React.FC<ButterflySVGProps> = ({ primary, secondary, className = 'h-7 w-7' }) => (
  <svg
    viewBox="0 0 64 56"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`drop-shadow-[0_4px_10px_rgba(245,213,137,0.45)] ${className}`}
    aria-hidden="true"
  >
    {/* Left flapping wing */}
    <g className="animate-wing-left">
      <path
        d="M31 28 C22 10 4 6 6 22 C8 32 19 32 31 28 Z"
        fill={primary}
        fillOpacity="0.92"
        stroke={secondary}
        strokeWidth="1.2"
      />
      <path
        d="M31 29 C22 33 10 38 14 48 C18 53 27 46 31 29 Z"
        fill={secondary}
        fillOpacity="0.88"
        stroke={primary}
        strokeWidth="1"
      />
    </g>
    {/* Right flapping wing */}
    <g className="animate-wing-right">
      <path
        d="M33 28 C42 10 60 6 58 22 C56 32 45 32 33 28 Z"
        fill={primary}
        fillOpacity="0.92"
        stroke={secondary}
        strokeWidth="1.2"
      />
      <path
        d="M33 29 C42 33 54 38 50 48 C46 53 37 46 33 29 Z"
        fill={secondary}
        fillOpacity="0.88"
        stroke={primary}
        strokeWidth="1"
      />
    </g>
    {/* Delicate gold center body */}
    <ellipse cx="32" cy="29" rx="1.6" ry="9" fill="#FFF7DF" />
    <path d="M31 20 C28 14 25 11 23 10 M33 20 C36 14 39 11 41 10" stroke="#FFF7DF" strokeWidth="1" strokeLinecap="round" />
  </svg>
);

const RedHeartHalfSVG: React.FC<{ side: 'left' | 'right'; id: string }> = ({ side, id }) => {
  const halfClipId = `red-half-${side}-${id}`;
  const crimsonGradId = `crimson-grad-${side}-${id}`;
  const rimGradId = `crimson-rim-${side}-${id}`;

  return (
    <svg
      viewBox="0 0 200 200"
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full drop-shadow-[0_10px_20px_rgba(0,0,0,0.42)]"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={halfClipId}>
          <rect x={side === 'left' ? 0 : 100} y="0" width="100" height="200" />
        </clipPath>
        <linearGradient id={crimsonGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="45%" stopColor="#BE123C" />
          <stop offset="100%" stopColor="#7F0D28" />
        </linearGradient>
        <linearGradient id={rimGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FBE6B5" />
          <stop offset="50%" stopColor="#D4AF65" />
          <stop offset="100%" stopColor="#9A7124" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${halfClipId})`}>
        <path
          d={HEART_CLIP_PATH}
          fill={`url(#${crimsonGradId})`}
          stroke={`url(#${rimGradId})`}
          strokeWidth="4.5"
        />
        <line
          x1="100"
          y1="38"
          x2="100"
          y2="174"
          stroke="#FBE6B5"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />
        <ellipse cx="70" cy="54" rx="28" ry="16" fill="#FFFFFF" fillOpacity="0.16" />
        <ellipse cx="130" cy="54" rx="28" ry="16" fill="#FFFFFF" fillOpacity="0.08" />
      </g>
    </svg>
  );
};

interface ScratchHeartCardProps {
  item: HeartItem;
  isRevealed: boolean;
  onReveal: (id: string) => void;
}

const ScratchHeartCard: React.FC<ScratchHeartCardProps> = ({
  item,
  isRevealed,
  onReveal,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const revealedRef = useRef(isRevealed);
  const moveCountRef = useRef(0);
  const initialFoilPixelsRef = useRef(0);
  const [splitting, setSplitting] = useState(false);

  const clipId = `royal-heart-clip-${item.id}`;
  const goldGradId = `royal-heart-rim-${item.id}`;
  const sheenGradId = `royal-heart-sheen-${item.id}`;

  const paintRedFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 200;
    const height = 200;
    canvas.width = width;
    canvas.height = height;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);

    const heartPath = new Path2D(HEART_CLIP_PATH);
    ctx.save();
    ctx.clip(heartPath);

    // Rich velvet crimson-red metallic foil base
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#E11D48');
    grad.addColorStop(0.32, '#BE123C');
    grad.addColorStop(0.65, '#9F1239');
    grad.addColorStop(1, '#7A0C27');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Diagonal satin velvet highlight bands
    for (let i = -height; i < width + height; i += 14) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 62, height);
      ctx.strokeStyle = i % 28 === 0 ? 'rgba(255,228,230,0.16)' : 'rgba(90,6,26,0.16)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Soft glossy radial highlight on top lobes
    const radial = ctx.createRadialGradient(72, 54, 6, 72, 54, 68);
    radial.addColorStop(0, 'rgba(255,241,242,0.34)');
    radial.addColorStop(1, 'rgba(255,241,242,0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    // Gold shimmer sparkles dusted across the crimson foil
    for (let s = 0; s < 38; s++) {
      const sx = ((s * 43 + 27) % 156) + 22;
      const sy = ((s * 59 + 17) % 140) + 22;
      ctx.fillStyle = s % 2 === 0 ? 'rgba(253,230,138,0.52)' : 'rgba(255,228,230,0.28)';
      ctx.beginPath();
      ctx.arc(sx, sy, s % 4 === 0 ? 2 : 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp antique-gold outer heart border
    ctx.strokeStyle = '#E8C984';
    ctx.lineWidth = 7;
    ctx.stroke(heartPath);

    // Delicate inner gold heart rim
    ctx.save();
    ctx.translate(100, 100);
    ctx.scale(0.88, 0.88);
    ctx.translate(-100, -100);
    ctx.strokeStyle = 'rgba(253,230,138,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke(heartPath);
    ctx.restore();

    // Subtle center seam hint showing the heart parts open down the middle
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.moveTo(100, 42);
    ctx.lineTo(100, 170);
    ctx.strokeStyle = 'rgba(253,230,138,0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Clear antique-gold prompt text centered in the heart
    ctx.fillStyle = '#FFF5D6';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SCRATCH', width / 2, height / 2 - 4);
    ctx.font = 'italic 600 14px "Cormorant Garamond", Georgia, serif';
    ctx.fillStyle = '#FDE68A';
    ctx.fillText('to open', width / 2, height / 2 + 14);

    ctx.restore();

    const baseData = ctx.getImageData(0, 0, width, height).data;
    let initialCount = 0;
    for (let i = 3; i < baseData.length; i += 48) {
      if (baseData[i] >= 120) {
        initialCount += 1;
      }
    }
    initialFoilPixelsRef.current = initialCount;
    revealedRef.current = false;
    moveCountRef.current = 0;
  }, []);

  const prevRevealedRef = useRef(isRevealed);

  useEffect(() => {
    if (!prevRevealedRef.current && isRevealed) {
      setSplitting(true);
      revealedRef.current = true;
    } else if (!isRevealed) {
      setSplitting(false);
      paintRedFoil();
    } else {
      revealedRef.current = true;
    }
    prevRevealedRef.current = isRevealed;
  }, [isRevealed, paintRedFoil]);

  const triggerSplitReveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    setSplitting(true);
    onReveal(item.id);
  }, [item.id, onReveal]);

  const checkScratchProgress = useCallback(() => {
    if (revealedRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initialCount = initialFoilPixelsRef.current;
    if (initialCount <= 0) return;

    const imageData = ctx.getImageData(0, 0, 200, 200).data;
    let remaining = 0;
    for (let i = 3; i < imageData.length; i += 48) {
      if (imageData[i] >= 120) {
        remaining += 1;
      }
    }

    const clearedRatio = 1 - remaining / initialCount;
    if (clearedRatio >= 0.28) {
      triggerSplitReveal();
    }
  }, [triggerSplitReveal]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 200,
      y: ((e.clientY - rect.top) / rect.height) * 200,
    };
  };

  const scratchAt = (point: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas || revealedRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.clip(new Path2D(HEART_CLIP_PATH));
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 38;

    if (lastPointRef.current) {
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 19, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    lastPointRef.current = point;

    moveCountRef.current += 1;
    if (moveCountRef.current % 3 === 0) {
      checkScratchProgress();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isRevealed) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = null;
    scratchAt(getCanvasPoint(e));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isRevealed) return;
    scratchAt(getCanvasPoint(e));
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    checkScratchProgress();
  };

  return (
    <div
      className="relative flex shrink-0 flex-col items-center"
      aria-label={isRevealed ? item.ariaLabel : 'Hidden wedding date heart. Scratch to reveal.'}
    >
      <div className="relative aspect-square w-[88px] shrink-0 select-none sm:w-[152px] md:w-[178px]">
        {/* Luminous Rose & Gold Glow Behind Heart */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 rounded-full blur-xl transition-all duration-700 ${
            isRevealed
              ? 'scale-115 bg-[radial-gradient(circle,rgba(244,63,94,0.38)_0%,rgba(232,193,108,0.35)_55%,transparent_100%)] opacity-100'
              : 'scale-95 bg-[#E11D48]/28 opacity-75'
          }`}
        />

        {/* Revealed Royal Ivory & Gold Medallion Heart Underneath */}
        <svg
          viewBox="0 0 200 200"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 h-full w-full drop-shadow-[0_14px_28px_rgba(0,0,0,0.45)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={goldGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FBE6B5" />
              <stop offset="50%" stopColor="#D4AF65" />
              <stop offset="100%" stopColor="#9A7124" />
            </linearGradient>
            <radialGradient id={`${clipId}-bg`} cx="50%" cy="35%" r="68%">
              <stop offset="0%" stopColor="#FFFDF8" />
              <stop offset="65%" stopColor="#F9EED7" />
              <stop offset="100%" stopColor="#E6C98E" />
            </radialGradient>
            <linearGradient id={sheenGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <clipPath id={clipId}>
              <path d={HEART_CLIP_PATH} />
            </clipPath>
          </defs>

          <path
            d={HEART_CLIP_PATH}
            fill={`url(#${clipId}-bg)`}
            stroke={`url(#${goldGradId})`}
            strokeWidth="5"
          />
          <path
            d={HEART_CLIP_PATH}
            fill="none"
            stroke="#BE123C"
            strokeOpacity="0.28"
            strokeWidth="1.25"
            transform="translate(100 100) scale(0.88) translate(-100 -100)"
          />
          <ellipse
            cx="100"
            cy="52"
            rx="54"
            ry="24"
            fill={`url(#${sheenGradId})`}
            clipPath={`url(#${clipId})`}
          />
        </svg>

        {/* Crisp Wedding Date Text Revealed Inside the Heart */}
        <motion.div
          animate={{
            scale: isRevealed ? 1 : 0.9,
            opacity: isRevealed ? 1 : 0.85,
          }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-1.5 text-center sm:pb-2.5"
        >
          <span className="font-serif text-[1.35rem] font-bold leading-none tracking-wide text-[#0F3568] tabular-nums sm:text-4xl md:text-[2.65rem]">
            {item.value}
          </span>
          <span className="mt-0.5 text-[7.5px] font-semibold uppercase tracking-[0.14em] text-[#9F1239] sm:mt-1.5 sm:text-[11px] sm:tracking-[0.18em]">
            {item.sublabel}
          </span>
        </motion.div>

        {/* Interactive Red Heart Foil Canvas Layer */}
        {!isRevealed && !splitting && (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none' }}
            aria-label={`Scratch this red heart to reveal the wedding ${item.id}`}
            className="absolute inset-0 z-10 h-full w-full cursor-crosshair drop-shadow-[0_10px_22px_rgba(0,0,0,0.34)]"
          />
        )}

        {/* Dramatic Center-Split Red Heart Curtain Separation */}
        <AnimatePresence>
          {isRevealed && splitting && !prefersReducedMotion && (
            <>
              <motion.div
                key={`left-half-${item.id}`}
                initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
                animate={{ x: -58, y: -10, rotate: -22, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-0 z-20 origin-bottom"
              >
                <RedHeartHalfSVG side="left" id={item.id} />
              </motion.div>
              <motion.div
                key={`right-half-${item.id}`}
                initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
                animate={{ x: 58, y: -10, rotate: 22, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-0 z-20 origin-bottom"
              >
                <RedHeartHalfSVG side="right" id={item.id} />
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Graceful Fluttering Butterflies Flying Out of the Opened Heart */}
        <AnimatePresence>
          {isRevealed && splitting && !prefersReducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
            >
              {BURST_BUTTERFLIES.map((bf, idx) => (
                <motion.div
                  key={`bf-${idx}`}
                  initial={{ x: 0, y: 0, scale: 0.25, opacity: 0, rotate: 0 }}
                  animate={{
                    x: bf.pathX,
                    y: bf.pathY,
                    scale: [0.25, bf.scale, bf.scale * 0.95, bf.scale * 0.72],
                    opacity: [0, 1, 1, 0],
                    rotate: [0, bf.rotate, -bf.rotate * 0.5, bf.rotate * 0.8],
                  }}
                  transition={{
                    duration: 2.3,
                    delay: bf.delay,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute"
                >
                  <ButterflySVG
                    primary={bf.primary}
                    secondary={bf.secondary}
                    className="h-6 w-6 sm:h-8 sm:w-8"
                  />
                </motion.div>
              ))}

              {BURST_HEARTS.map((p, idx) => (
                <motion.span
                  key={`ht-${idx}`}
                  initial={{ opacity: 1, x: 0, y: 0, scale: 0.25 }}
                  animate={{ opacity: 0, x: p.x, y: p.y, scale: p.scale }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.35, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${p.color}`}
                >
                  <Heart className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" />
                </motion.span>
              ))}
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export const ScratchDateHearts: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  // Always start fresh on every reopen/refresh so guests can scratch the red hearts again
  const [revealedIds, setRevealedIds] = useState<string[]>([]);

  const handleReveal = useCallback((id: string) => {
    setRevealedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const revealAll = () => {
    setRevealedIds(DATE_HEARTS.map((h) => h.id));
  };

  const allRevealed = revealedIds.length === DATE_HEARTS.length;

  return (
    <section
      id="save-the-date"
      aria-label="Scratch red hearts to reveal the wedding date"
      className="mx-auto mt-6 w-full max-w-5xl px-3 sm:mt-12 sm:px-6"
    >
      <div className="relative overflow-hidden rounded-3xl border border-[#D4AF65]/55 bg-[radial-gradient(ellipse_at_top,#133E7A_0%,#092147_52%,#05152F_100%)] px-3 py-7 text-center shadow-[0_26px_70px_rgba(0,0,0,0.45)] sm:px-10 sm:py-14">
        {/* Inner Antique-Gold Double Hairline Border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-[1.2rem] border border-[#D4AF65]/30 sm:inset-3.5"
        />

        {/* Four Regal Antique-Gold Corner Ornaments */}
        <div className="pointer-events-none text-[#E8C984]/55" aria-hidden="true">
          <CornerOrnamentSVG className="absolute left-2.5 top-2.5 h-8 w-8 sm:left-3 sm:top-3 sm:h-12 sm:w-12" />
          <CornerOrnamentSVG className="absolute right-2.5 top-2.5 h-8 w-8 rotate-90 sm:right-3 sm:top-3 sm:h-12 sm:w-12" />
          <CornerOrnamentSVG className="absolute bottom-2.5 right-2.5 h-8 w-8 rotate-180 sm:bottom-3 sm:right-3 sm:h-12 sm:w-12" />
          <CornerOrnamentSVG className="absolute bottom-2.5 left-2.5 h-8 w-8 -rotate-90 sm:bottom-3 sm:left-3 sm:h-12 sm:w-12" />
        </div>

        {/* Soft Ambient Crimson-Gold Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E11D48]/10 blur-3xl"
        />

        {/* Celebratory Graceful Butterfly Flock Rising Across Card When All Hearts Open */}
        <AnimatePresence>
          {allRevealed && !prefersReducedMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
              {CELEBRATION_FLOCK.map((bf, idx) => (
                <motion.div
                  key={`flock-${idx}`}
                  style={{ left: bf.left }}
                  initial={{ bottom: '18%', x: 0, opacity: 0, scale: 0.45 }}
                  animate={{
                    y: bf.yEnd,
                    x: bf.xDrift,
                    opacity: [0, 0.95, 0.9, 0],
                    scale: [0.45, 1, 0.92, 0.72],
                  }}
                  transition={{
                    duration: bf.duration,
                    delay: bf.delay,
                    repeat: Infinity,
                    repeatDelay: 2.2,
                    ease: 'easeInOut',
                  }}
                  className="absolute"
                >
                  <ButterflySVG primary={bf.primary} secondary={bf.secondary} className={bf.size} />
                </motion.div>
              ))}
            </div>
          )}
        </AnimatePresence>

        <div className="relative z-10">
          <div className="flex items-center justify-center gap-3">
            <span className="h-[1px] w-8 bg-gradient-to-r from-transparent to-[#D4AF65]/80 sm:w-16" />
            <LotusFlowerSVG className="h-5 w-8 text-[#E8C984]" />
            <span className="h-[1px] w-8 bg-gradient-to-l from-transparent to-[#D4AF65]/80 sm:w-16" />
          </div>

          <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#E8C984] sm:text-xs">
            Save the Date
          </p>
          <h2 className="mt-1.5 font-serif text-2xl font-semibold text-[#FFF9ED] sm:text-4xl md:text-[2.6rem]">
            {allRevealed ? 'We Joyfully Invite You' : 'Unveil Our Wedding Date'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md px-2 text-xs leading-relaxed text-[#FFF9ED]/80 sm:text-sm">
            {allRevealed
              ? `${COUPLE_DATA.weddingDateDisplay} · ${COUPLE_DATA.weddingTimeDisplay}`
              : 'Scratch each red heart to open it and reveal our wedding date.'}
          </p>

          {/* Three Perfectly Proportioned Red Hearts (Safe Width for 320px+ Phones) */}
          <div className="relative mx-auto mt-7 flex items-center justify-center gap-2 sm:mt-10 sm:gap-6 md:gap-9">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-1/2 h-[1px] -translate-y-1/2 bg-gradient-to-r from-transparent via-[#D4AF65]/50 to-transparent sm:inset-x-12"
            />

            {DATE_HEARTS.map((item) => (
              <ScratchHeartCard
                key={item.id}
                item={item}
                isRevealed={revealedIds.includes(item.id)}
                onReveal={handleReveal}
              />
            ))}
          </div>

          {/* Bottom Revealed Venue Line or Accessibility Reveal Action */}
          <div className="mt-6 min-h-[28px]">
            {allRevealed ? (
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                className="font-serif text-sm italic text-[#E8C984] sm:text-lg"
              >
                {VENUE_DATA.primaryName} · {VENUE_DATA.primaryShort}
              </motion.p>
            ) : (
              <button
                type="button"
                onClick={revealAll}
                className="inline-flex min-h-[36px] cursor-pointer items-center px-3 text-xs font-medium text-[#E8C984]/85 underline decoration-[#D4AF65]/45 underline-offset-4 transition-colors hover:text-[#FFF9ED] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8C984]"
              >
                Tap to open all hearts
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
