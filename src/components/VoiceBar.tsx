import { useEffect, useRef } from 'react';
import type { M3Mode, M3Palette, VoicePeerState } from '../types';
import { CallEndIcon, CallIcon, MicIcon, MicOffIcon } from './Icons';

interface VoiceBarProps {
  joined: boolean;
  muted: boolean;
  level: number;
  busy: boolean;
  speakingPeers: VoicePeerState[];
  activeVoiceCount: number;
  palette: M3Palette;
  mode: M3Mode;
  onToggleJoin: () => void;
  onToggleMute: () => void;
}

const BARS = 10;

export function VoiceBar({
  joined,
  muted,
  level,
  busy,
  speakingPeers,
  activeVoiceCount,
  palette,
  mode,
  onToggleJoin,
  onToggleMute,
}: VoiceBarProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const activeColor = styles.getPropertyValue('--md-sys-color-primary').trim() || '#F4F4F5';
    const trackColor = styles.getPropertyValue('--md-sys-color-outline-variant').trim() || '#27272A';

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const gap = 3;
    const barW = Math.floor((w - gap * (BARS - 1)) / BARS);
    const clamped = Math.max(0, Math.min(1, level));
    const litCount = Math.round(clamped * BARS);

    for (let i = 0; i < BARS; i++) {
      const x = i * (barW + gap);
      const isLit = i < litCount;
      const barH = Math.max(4, Math.round(((i + 2) / (BARS + 1)) * (h - 2)));
      const y = h - barH - 1;
      ctx.fillStyle = isLit ? activeColor : trackColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 2);
      ctx.fill();
    }
  }, [level, palette, mode, joined, muted]);

  const activeSpeaker = speakingPeers[0] || null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {activeSpeaker ? (
        <span
          className="inline-flex items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-3 py-1.5 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] whitespace-nowrap"
          role="status"
          aria-live="polite"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--md-sys-color-primary)]" aria-hidden="true" />
          <span className="max-w-[130px] truncate">{activeSpeaker.nick}</span>
          <span className="hidden sm:inline">speaking</span>
        </span>
      ) : joined ? (
        <span className="hidden text-xs text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap lg:inline">
          {activeVoiceCount} in voice
        </span>
      ) : null}

      {(joined || activeSpeaker) && (
        <div
          className="inline-flex items-center rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-3 py-1.5"
          aria-label={`Audio level ${Math.round(level * 100)} percent`}
        >
          <canvas ref={canvasRef} width={58} height={14} className="block" />
        </div>
      )}

      {joined && (
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={muted}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[28px] px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap md:min-h-[36px] ${
            muted
              ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
              : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
          }`}
        >
          {muted ? <MicOffIcon className="h-4 w-4" /> : <MicIcon className="h-4 w-4" />}
          <span>{muted ? 'Unmute' : 'Mute'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onToggleJoin}
        disabled={busy}
        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[28px] px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60 md:min-h-[36px] ${
          joined
            ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] hover:opacity-90'
            : 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] hover:opacity-90'
        }`}
      >
        {joined ? <CallEndIcon className="h-4 w-4" /> : <CallIcon className="h-4 w-4" />}
        <span>{busy ? 'Connecting...' : joined ? 'Leave Voice' : 'Join Voice'}</span>
      </button>
    </div>
  );
}
