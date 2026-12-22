/**
 * Lightweight Web Audio API notification chime engine for CremaStamp.
 * Uses a single shared AudioContext, automatically unlocked on the first user
 * interaction so real-time order, gift, and toast notifications play reliably.
 */

export type SoundKind = 'order' | 'gift' | 'success' | 'error' | 'info';

const SOUND_PREF_KEY = 'cremastamp_sound_enabled';

let sharedCtx: AudioContext | null = null;
let soundEnabled = (() => {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
})();
let unlockBound = false;
let lastPlayedAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

export function initSoundUnlockListeners(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
  }
}

export function isNotificationSoundEnabled(): boolean {
  return soundEnabled;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume = 0.08,
  type: OscillatorType = 'sine'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playNotificationSound(kind: SoundKind = 'info', force = false): void {
  if (!soundEnabled && !force) return;
  const now = Date.now();
  // Prevent accidental rapid-fire / continuous looping of notification chimes
  if (!force && now - lastPlayedAt < 650) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  lastPlayedAt = now;

  const fire = () => {
    if (!soundEnabled && !force) return;
    try {
      if (kind === 'order') {
        // Distinct double-ring cafe bell for incoming orders
        playTone(ctx, 880, 0, 0.22, 0.14, 'triangle');
        playTone(ctx, 1174.66, 0.12, 0.28, 0.14, 'triangle');
        playTone(ctx, 1318.51, 0.26, 0.42, 0.15, 'sine');
        playTone(ctx, 1046.5, 0.56, 0.22, 0.12, 'triangle');
        playTone(ctx, 1318.51, 0.68, 0.45, 0.14, 'sine');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.([140, 70, 140]);
        }
      } else if (kind === 'gift') {
        // Friendly ascending chime for gift/stamp requests
        playTone(ctx, 783.99, 0, 0.2, 0.11, 'sine');
        playTone(ctx, 1046.5, 0.14, 0.34, 0.12, 'sine');
      } else if (kind === 'error') {
        // Subtle low double alert for errors
        playTone(ctx, 329.63, 0, 0.16, 0.09, 'sawtooth');
        playTone(ctx, 261.63, 0.16, 0.22, 0.09, 'sawtooth');
      } else if (kind === 'success') {
        // Crisp positive ding for confirmations
        playTone(ctx, 659.25, 0, 0.14, 0.08, 'sine');
        playTone(ctx, 987.77, 0.1, 0.26, 0.08, 'sine');
      } else {
        // Light info chime
        playTone(ctx, 740, 0, 0.22, 0.07, 'sine');
      }
    } catch {
      // Ignore if audio context cannot play
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(fire).catch(() => {});
  } else {
    fire();
  }
}
