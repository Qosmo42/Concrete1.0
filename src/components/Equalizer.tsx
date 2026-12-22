import { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EQ_BANDS, EQ_PRESETS, EqualizerPresetName } from '../types';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';

const PRESET_NAMES = Object.keys(EQ_PRESETS) as Exclude<EqualizerPresetName, 'Custom'>[];

export function Equalizer() {
  const equalizerOpen = useUIStore((s) => s.equalizerOpen);
  const setEqualizerOpen = useUIStore((s) => s.setEqualizerOpen);

  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const eqGains = usePlayerStore((s) => s.eqGains);
  const setEqEnabled = usePlayerStore((s) => s.setEqEnabled);
  const setEqPreset = usePlayerStore((s) => s.setEqPreset);
  const setEqBandGain = usePlayerStore((s) => s.setEqBandGain);

  useEffect(() => {
    if (!equalizerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEqualizerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [equalizerOpen, setEqualizerOpen]);

  if (!equalizerOpen) return null;

  // Compute SVG polyline points for visual frequency response preview
  const width = 420;
  const height = 84;
  const points = eqGains
    .map((gain, i) => {
      const x = 24 + (i / (EQ_BANDS.length - 1)) * (width - 48);
      const effectiveGain = eqEnabled ? gain : 0;
      const y = height / 2 - (effectiveGain / 12) * (height / 2 - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="5-Band Equalizer"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => setEqualizerOpen(false)}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              5-Band Equalizer
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={eqEnabled}
                onChange={(e) => setEqEnabled(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4 rounded"
              />
              {eqEnabled ? 'Enabled' : 'Bypassed'}
            </label>
            <button
              type="button"
              onClick={() => setEqualizerOpen(false)}
              aria-label="Close Equalizer"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Presets ({eqPreset})
              </span>
              <button
                type="button"
                onClick={() => setEqPreset('Flat')}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                <RotateCcw size={12} />
                Reset
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_NAMES.map((preset) => {
                const isActive = eqPreset === preset && eqEnabled;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEqPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frequency Curve SVG */}
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-3 py-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-20"
              aria-hidden="true"
            >
              <line
                x1="16"
                y1={height / 2}
                x2={width - 16}
                y2={height / 2}
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeDasharray="3 3"
              />
              <polyline
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
                opacity={eqEnabled ? 1 : 0.35}
              />
              {eqGains.map((gain, i) => {
                const x = 24 + (i / (EQ_BANDS.length - 1)) * (width - 48);
                const effectiveGain = eqEnabled ? gain : 0;
                const y = height / 2 - (effectiveGain / 12) * (height / 2 - 12);
                return (
                  <circle
                    key={EQ_BANDS[i].frequency}
                    cx={x}
                    cy={y}
                    r="4"
                    fill="var(--accent)"
                    opacity={eqEnabled ? 1 : 0.35}
                  />
                );
              })}
            </svg>
          </div>

          {/* 5 Band Sliders */}
          <div className="space-y-4">
            {EQ_BANDS.map((band, index) => {
              const gain = eqGains[index] ?? 0;
              const effectiveGain = eqEnabled ? gain : 0;
              const fillLeft = effectiveGain >= 0 ? 50 : 50 + (effectiveGain / 12) * 50;
              const fillWidth = (Math.abs(effectiveGain) / 12) * 50;
              return (
                <div key={band.frequency} className="grid grid-cols-12 items-center gap-3">
                  <label
                    htmlFor={`eq-band-${band.frequency}`}
                    className="col-span-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums"
                  >
                    {band.label}
                  </label>
                  <div className="col-span-7 relative flex items-center h-5">
                    <div className="w-full h-1.5 rounded-full bg-[var(--slider-track)] relative overflow-hidden pointer-events-none">
                      <div
                        className="absolute top-0 bottom-0 w-px bg-[var(--text-muted)]/45 left-1/2"
                        aria-hidden="true"
                      />
                      <div
                        className="absolute top-0 bottom-0 bg-[var(--accent)] rounded-full transition-all duration-75"
                        style={{
                          left: `${fillLeft}%`,
                          width: `${fillWidth}%`,
                          opacity: eqEnabled ? 1 : 0.35,
                        }}
                      />
                    </div>
                    <input
                      id={`eq-band-${band.frequency}`}
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      disabled={!eqEnabled}
                      onChange={(e) => setEqBandGain(index, parseFloat(e.target.value))}
                      className="mf-range absolute inset-0 w-full h-full disabled:opacity-40"
                    />
                  </div>
                  <span className="col-span-2 text-right font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)} dB
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
