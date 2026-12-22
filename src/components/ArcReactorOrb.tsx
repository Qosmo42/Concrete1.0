import { useEffect, useRef } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import type { OrbState } from '../types';
import type { MicStatus } from '../lib/voice';

interface ArcReactorOrbProps {
  orbState: OrbState;
  audioLevel: number;
  micStatus: MicStatus;
  micDetail?: string;
  interimText: string;
  wakeWordEnabled: boolean;
  ttsMuted: boolean;
  micLang: 'ur-PK' | 'en-US';
  onToggleWakeWord: () => void;
  onPushToTalk: () => void;
  onToggleMute: () => void;
  onToggleLang: () => void;
}

const STATE_META: Record<
  OrbState,
  { label: string; primary: string; secondary: string; glow: string; ringSpeed: string }
> = {
  idle: {
    label: 'STANDBY',
    primary: '#22d3ee',
    secondary: '#0891b2',
    glow: 'rgba(34, 211, 238, 0.32)',
    ringSpeed: 'orb-spin-slow',
  },
  listening: {
    label: 'LISTENING',
    primary: '#67e8f9',
    secondary: '#22d3ee',
    glow: 'rgba(103, 232, 249, 0.56)',
    ringSpeed: 'orb-spin-fast',
  },
  thinking: {
    label: 'THINKING',
    primary: '#fbbf24',
    secondary: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.48)',
    ringSpeed: 'orb-spin-fast',
  },
  speaking: {
    label: 'SPEAKING',
    primary: '#34d399',
    secondary: '#22d3ee',
    glow: 'rgba(52, 211, 153, 0.48)',
    ringSpeed: 'orb-spin-med',
  },
};

export function ArcReactorOrb({
  orbState,
  audioLevel,
  micStatus,
  micDetail,
  interimText,
  wakeWordEnabled,
  ttsMuted,
  micLang,
  onToggleWakeWord,
  onPushToTalk,
  onToggleMute,
  onToggleLang,
}: ArcReactorOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meta = STATE_META[orbState];

  // Live audio waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const bars = 44;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      phase += orbState === 'idle' ? 0.045 : orbState === 'thinking' ? 0.14 : 0.11;

      const midY = h / 2;
      const gap = w / bars;

      for (let i = 0; i < bars; i++) {
        const norm = i / (bars - 1);
        const envelope = Math.sin(norm * Math.PI);
        let energy = 0.08;

        if (orbState === 'listening') {
          energy = 0.18 + audioLevel * 0.85 + Math.abs(Math.sin(phase * 1.4 + i * 0.42)) * 0.25;
        } else if (orbState === 'speaking') {
          energy =
            0.22 +
            Math.abs(Math.sin(phase * 1.8 + i * 0.36)) * 0.55 +
            Math.abs(Math.cos(phase * 0.9 - i * 0.2)) * 0.2;
        } else if (orbState === 'thinking') {
          energy = 0.15 + Math.abs(Math.sin(phase * 2.2 - i * 0.5)) * 0.5;
        } else {
          energy = 0.08 + Math.abs(Math.sin(phase + i * 0.25)) * 0.14;
        }

        const barHeight = Math.max(3, Math.min(h - 6, energy * envelope * (h - 6)));
        const x = i * gap + gap * 0.22;
        const barW = Math.max(2, gap * 0.56);

        ctx.fillStyle = meta.primary;
        ctx.globalAlpha = 0.35 + envelope * 0.6;
        ctx.fillRect(x, midY - barHeight / 2, barW, barHeight);
      }

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [orbState, audioLevel, meta.primary]);

  const scaleBoost = orbState === 'listening' ? 1 + audioLevel * 0.08 : 1;

  return (
    <div className="relative flex flex-col items-center justify-center py-5 px-4 hud-panel rounded-[2px] hud-enter">
      {/* Corner brackets */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] h-4 w-4 border-t-2 border-l-2 border-cyan-400" />
      <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] h-4 w-4 border-t-2 border-r-2 border-cyan-400" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-4 w-4 border-b-2 border-l-2 border-cyan-400" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-4 w-4 border-b-2 border-r-2 border-cyan-400" />

      {/* Top micro header */}
      <div className="w-full flex items-center justify-between text-[11px] font-mono tracking-[0.14em] text-slate-400 mb-1">
        <span className="truncate">VOICE CORE · WAKE: &ldquo;JARVIS&rdquo;</span>
        <span style={{ color: meta.primary }} className="font-semibold shrink-0">
          {meta.label}
        </span>
      </div>

      {/* Arc-Reactor SVG Orb */}
      <button
        type="button"
        onClick={onPushToTalk}
        aria-label="Push to talk to JARVIS"
        className="group relative flex items-center justify-center w-[216px] h-[216px] sm:w-[244px] sm:h-[244px] rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer my-1"
      >
        <div
          className="absolute inset-4 rounded-full transition-all duration-300"
          style={{
            background: `radial-gradient(circle, ${meta.glow} 0%, rgba(3, 8, 18, 0) 68%)`,
            transform: `scale(${scaleBoost})`,
          }}
        />

        <svg viewBox="0 0 260 260" className="w-full h-full overflow-visible">
          <defs>
            <radialGradient id="jarvisCoreGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="32%" stopColor={meta.primary} stopOpacity="0.92" />
              <stop offset="72%" stopColor={meta.secondary} stopOpacity="0.28" />
              <stop offset="100%" stopColor={meta.secondary} stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Outer calibration ring */}
          <g className={meta.ringSpeed}>
            <circle
              cx="130"
              cy="130"
              r="116"
              fill="none"
              stroke={meta.primary}
              strokeOpacity="0.28"
              strokeWidth="1.5"
              strokeDasharray="18 10 4 10"
            />
            {Array.from({ length: 24 }).map((_, i) => {
              const angle = (i * 15 * Math.PI) / 180;
              const inner = i % 3 === 0 ? 105 : 109;
              const outer = 113;
              return (
                <line
                  key={i}
                  x1={130 + Math.cos(angle) * inner}
                  y1={130 + Math.sin(angle) * inner}
                  x2={130 + Math.cos(angle) * outer}
                  y2={130 + Math.sin(angle) * outer}
                  stroke={meta.primary}
                  strokeOpacity={i % 3 === 0 ? 0.72 : 0.3}
                  strokeWidth={i % 3 === 0 ? 2 : 1}
                />
              );
            })}
          </g>

          {/* Mid counter-rotating segmented arc */}
          <g className="orb-spin-med">
            <circle
              cx="130"
              cy="130"
              r="88"
              fill="none"
              stroke={meta.primary}
              strokeOpacity="0.62"
              strokeWidth="3.5"
              strokeDasharray="44 18 22 18"
            />
            <circle
              cx="130"
              cy="130"
              r="76"
              fill="none"
              stroke={orbState === 'thinking' ? '#fbbf24' : '#f59e0b'}
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeDasharray="12 16"
            />
          </g>

          {/* Inner reactor housing */}
          <g className="orb-spin-slow">
            <circle
              cx="130"
              cy="130"
              r="58"
              fill="none"
              stroke={meta.primary}
              strokeOpacity="0.82"
              strokeWidth="2.5"
              strokeDasharray="24 8"
            />
          </g>

          {/* Core triangle motif */}
          <g className="orb-core-pulse">
            <circle cx="130" cy="130" r="46" fill="url(#jarvisCoreGrad)" />
            <polygon
              points="130,96 159,147 101,147"
              fill="none"
              stroke="#e0f2fe"
              strokeOpacity="0.78"
              strokeWidth="1.6"
            />
            <circle cx="130" cy="130" r="14" fill="#ffffff" fillOpacity="0.9" />
            <circle cx="130" cy="130" r="22" fill="none" stroke={meta.primary} strokeWidth="1.5" />
          </g>
        </svg>

        <span className="sr-only">Tap to speak</span>
      </button>

      {/* Live audio waveform */}
      <div className="w-full max-w-[380px] h-10 flex items-center justify-center">
        <canvas ref={canvasRef} width={380} height={40} className="w-full h-10" />
      </div>

      {/* Live interim transcript line */}
      <div className="min-h-[20px] text-center text-xs text-cyan-200/90 font-medium px-2 truncate max-w-full">
        {interimText ? `“${interimText}”` : micDetail || 'Tap orb or say "Jarvis" to speak'}
      </div>

      {/* Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onPushToTalk}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold tracking-wider uppercase rounded-[2px] bg-cyan-500/20 text-cyan-200 border border-cyan-400/60 hover:bg-cyan-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Mic className="w-3.5 h-3.5" />
          Push to Talk
        </button>

        <button
          type="button"
          onClick={onToggleWakeWord}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold tracking-wider uppercase rounded-[2px] border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            wakeWordEnabled
              ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/55 hover:bg-emerald-500/25'
              : 'bg-slate-900/70 text-slate-300 border-slate-600/60 hover:border-cyan-500/50'
          }`}
        >
          {wakeWordEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          {wakeWordEnabled ? 'Wake On' : 'Wake Off'}
        </button>

        <button
          type="button"
          onClick={onToggleLang}
          className="px-3 py-2 text-xs font-mono font-semibold tracking-wider rounded-[2px] bg-slate-900/70 text-amber-300 border border-amber-500/40 hover:bg-amber-500/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Switch SpeechRecognition language (Urdu/English)"
        >
          {micLang}
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold tracking-wider uppercase rounded-[2px] border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            ttsMuted
              ? 'bg-rose-500/18 text-rose-200 border-rose-400/50'
              : 'bg-slate-900/70 text-slate-300 border-slate-600/60 hover:border-cyan-500/50'
          }`}
          aria-label={ttsMuted ? 'Unmute voice replies' : 'Mute voice replies'}
        >
          {ttsMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {micStatus === 'unsupported' && (
        <p className="mt-2 text-[11px] text-amber-300 text-center">
          Browser SpeechRecognition is unavailable here. Use Chrome/Edge for voice or type commands below.
        </p>
      )}
    </div>
  );
}
