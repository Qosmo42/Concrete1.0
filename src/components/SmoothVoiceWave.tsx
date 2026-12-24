import React, { useEffect, useRef } from 'react';

interface SmoothVoiceWaveProps {
  muted: boolean;
}

/**
 * Exact glowing emerald-mint continuous audio waveform matching pasted.png & pasted_2.png:
 * Flat tapered outer tails -> expressive central multi-peak vocal modulation with
 * soft emerald outer glow and crisp pale-mint core line.
 */
export const SmoothVoiceWave: React.FC<SmoothVoiceWaveProps> = ({ muted }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0.8;

    const renderWave = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = 330;
      const height = 74;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;
      const amp = muted ? 0.05 : 1;

      const buildPath = () => {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 1.2) {
          const u = x / width;
          const centered = (u - 0.5) * 2; // -1..1
          // Tight Gaussian envelope so outer 22% tapers cleanly to a flat glowing line
          const env = Math.exp(-Math.pow(centered * 2.55, 2));
          const vocal =
            Math.sin(u * 46 + phase) * 14.5 +
            Math.sin(u * 82 - phase * 1.3) * 10.5 +
            Math.cos(u * 27 + phase * 0.65) * 6;
          const y = midY + vocal * env * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      };

      // Pass 1: Wide soft emerald aura
      const glowGrad = ctx.createLinearGradient(0, 0, width, 0);
      glowGrad.addColorStop(0, 'rgba(74, 222, 128, 0)');
      glowGrad.addColorStop(0.14, 'rgba(74, 222, 128, 0.35)');
      glowGrad.addColorStop(0.5, 'rgba(94, 238, 148, 0.85)');
      glowGrad.addColorStop(0.86, 'rgba(74, 222, 128, 0.35)');
      glowGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');

      buildPath();
      ctx.strokeStyle = glowGrad;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(72, 230, 133, 0.9)';
      ctx.shadowBlur = 14;
      ctx.stroke();

      // Pass 2: Crisp luminous mint-white core stroke
      const coreGrad = ctx.createLinearGradient(0, 0, width, 0);
      coreGrad.addColorStop(0, 'rgba(210, 255, 226, 0)');
      coreGrad.addColorStop(0.14, 'rgba(185, 250, 210, 0.55)');
      coreGrad.addColorStop(0.5, 'rgba(232, 255, 240, 0.98)');
      coreGrad.addColorStop(0.86, 'rgba(185, 250, 210, 0.55)');
      coreGrad.addColorStop(1, 'rgba(210, 255, 226, 0)');

      buildPath();
      ctx.strokeStyle = coreGrad;
      ctx.lineWidth = 1.9;
      ctx.shadowColor = 'rgba(110, 242, 160, 0.8)';
      ctx.shadowBlur = 6;
      ctx.stroke();

      ctx.restore();

      phase += muted ? 0.01 : 0.055;
      rafId = window.requestAnimationFrame(renderWave);
    };

    rafId = window.requestAnimationFrame(renderWave);
    return () => window.cancelAnimationFrame(rafId);
  }, [muted]);

  return (
    <div
      className="smooth-wave-wrap"
      aria-label={muted ? 'Microphone muted' : 'Live voice audio waveform'}
    >
      <canvas ref={canvasRef} className="smooth-wave-canvas" />
    </div>
  );
};
