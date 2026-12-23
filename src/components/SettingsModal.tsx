import { useEffect, useId, useRef } from 'react';
import {
  Eye,
  Music,
  RotateCcw,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { GameSettings, GraphicsQuality, ShakeIntensity } from '../game/settings';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onReset: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ value: GraphicsQuality; label: string; hint: string }> = [
  { value: 'low', label: 'Low', hint: '1x scale, fewer particles, no wind streaks' },
  { value: 'medium', label: 'Medium', hint: '1.5x scale, balanced effects' },
  { value: 'high', label: 'High', hint: '2x crisp scale, full effects' },
];

const SHAKE_OPTIONS: Array<{ value: ShakeIntensity; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
];

export function SettingsModal({ settings, onChange, onReset, onClose }: SettingsModalProps) {
  const titleId = useId();
  const sfxSliderId = useId();
  const musicSliderId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const activeQualityHint =
    QUALITY_OPTIONS.find((q) => q.value === settings.graphicsQuality)?.hint ?? '';

  return (
    <div
      className="pointer-events-auto animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-modal-in flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/95 text-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-amber-300" />
            <h2 id={titleId} className="font-display text-2xl font-bold tracking-tight">
              Settings
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Sound section */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Volume2 className="h-4 w-4" />
              <span>Sound</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={settings.masterMuted}
                onClick={() => update({ masterMuted: !settings.masterMuted })}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                  settings.masterMuted
                    ? 'border-rose-400/50 bg-rose-950/70 text-rose-200'
                    : 'border-white/15 bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {settings.masterMuted ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4 text-emerald-300" />
                )}
                <span>{settings.masterMuted ? 'Audio Muted' : 'Audio On'}</span>
              </button>

              <button
                type="button"
                aria-pressed={settings.musicMuted}
                onClick={() => update({ musicMuted: !settings.musicMuted })}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                  settings.musicMuted
                    ? 'border-amber-400/40 bg-amber-950/50 text-amber-200'
                    : 'border-white/15 bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                <Music className="h-4 w-4 text-sky-300" />
                <span>{settings.musicMuted ? 'Music Off' : 'Music On'}</span>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <label htmlFor={sfxSliderId} className="text-slate-200">
                    Sound Effects Volume
                  </label>
                  <span className="tabular-nums text-amber-300">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  id={sfxSliderId}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.sfxVolume * 100)}
                  onChange={(e) => update({ sfxVolume: Number(e.target.value) / 100 })}
                  className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-400"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <label htmlFor={musicSliderId} className="text-slate-200">
                    Music Volume
                  </label>
                  <span className="tabular-nums text-sky-300">
                    {Math.round(settings.musicVolume * 100)}%
                  </span>
                </div>
                <input
                  id={musicSliderId}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.musicVolume * 100)}
                  onChange={(e) => update({ musicVolume: Number(e.target.value) / 100 })}
                  className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-sky-400"
                />
              </div>
            </div>
          </section>

          {/* Graphics section */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Sparkles className="h-4 w-4" />
              <span>Graphics Quality</span>
            </div>

            <div role="radiogroup" aria-label="Graphics quality" className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((opt) => {
                const active = settings.graphicsQuality === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => update({ graphicsQuality: opt.value })}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-sky-300 bg-sky-400 text-slate-950 shadow-sm'
                        : 'border-white/12 bg-slate-900 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">{activeQualityHint}</p>
          </section>

          {/* Accessibility section */}
          <section className="space-y-4 border-t border-white/10 pt-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
              <Eye className="h-4 w-4" />
              <span>Accessibility</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-200">Screen Shake Intensity</div>
              <div role="radiogroup" aria-label="Screen shake intensity" className="grid grid-cols-4 gap-2">
                {SHAKE_OPTIONS.map((opt) => {
                  const active = settings.shakeIntensity === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => update({ shakeIntensity: opt.value })}
                      className={`min-h-[42px] rounded-xl border px-2 py-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-sm'
                          : 'border-white/12 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {settings.reducedMotion && (
                <p className="text-[11px] text-amber-300">
                  Screen shake is paused while Reduced Motion is enabled.
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <label className="flex min-h-[48px] cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2.5 hover:bg-slate-900 transition-colors">
                <div>
                  <div className="text-sm font-semibold text-white">Reduced Motion</div>
                  <div className="text-xs text-slate-400">
                    Turns off confetti, pulsing flashes, and camera shake
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={(e) => update({ reducedMotion: e.target.checked })}
                  className="h-5 w-5 cursor-pointer rounded accent-emerald-400"
                />
              </label>

              <label className="flex min-h-[48px] cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2.5 hover:bg-slate-900 transition-colors">
                <div>
                  <div className="text-sm font-semibold text-white">High-Contrast Aim Line</div>
                  <div className="text-xs text-slate-400">
                    Bolder trajectory dots with crisp dark outlines
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.highContrastAim}
                  onChange={(e) => update({ highContrastAim: e.target.checked })}
                  className="h-5 w-5 cursor-pointer rounded accent-amber-400"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-900/60 px-6 py-4">
          <button
            type="button"
            onClick={onReset}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="font-display flex min-h-[44px] items-center justify-center rounded-xl border-b-4 border-orange-700 bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-2 text-base font-bold text-slate-950 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
