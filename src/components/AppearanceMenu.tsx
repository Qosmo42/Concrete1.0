import { useEffect, useRef, useState } from 'react';
import type { M3Mode, M3Palette } from '../types';
import { CheckIcon, MoonIcon, SunIcon, VolumeIcon, VolumeOffIcon } from './Icons';

interface AppearanceMenuProps {
  palette: M3Palette;
  mode: M3Mode;
  soundEnabled: boolean;
  onChangePalette: (palette: M3Palette) => void;
  onToggleMode: () => void;
  onToggleSound: () => void;
  compact?: boolean;
}

const PALETTE_SWATCHES: Array<{
  id: M3Palette;
  label: string;
  darkDot: string;
  lightDot: string;
  ring: string;
}> = [
  { id: 'carbon', label: 'Carbon', darkDot: '#f4f4f5', lightDot: '#18181b', ring: 'rgba(161,161,170,0.45)' },
  { id: 'emerald', label: 'Emerald', darkDot: '#77d9a8', lightDot: '#0e6b46', ring: 'rgba(56,161,105,0.4)' },
  { id: 'blue', label: 'Pixel Blue', darkDot: '#9fcaff', lightDot: '#1a5fb4', ring: 'rgba(59,130,246,0.4)' },
  { id: 'violet', label: 'Soft Violet', darkDot: '#cfbcff', lightDot: '#6750a4', ring: 'rgba(139,92,246,0.4)' },
];

export function AppearanceMenu({
  palette,
  mode,
  soundEnabled,
  onChangePalette,
  onToggleMode,
  onToggleSound,
  compact = false,
}: AppearanceMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeSwatch = PALETTE_SWATCHES.find((s) => s.id === palette) || PALETTE_SWATCHES[0];
  const activeDotColor = mode === 'light' ? activeSwatch.lightDot : activeSwatch.darkDot;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Appearance settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Appearance"
        className={`relative inline-flex items-center justify-center rounded-full transition-colors ${
          compact
            ? 'h-9 w-9 text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]/70'
            : 'h-[34px] w-[34px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
        } ${open ? 'ring-2 ring-[var(--md-sys-color-primary)]/50' : ''}`}
      >
        {mode === 'dark' ? <MoonIcon className="h-4 w-4" /> : <SunIcon className="h-4 w-4" />}
        <span
          className="absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full ring-1 ring-[var(--md-sys-color-surface)]"
          style={{ backgroundColor: activeDotColor }}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance"
          className="apple-panel absolute right-0 top-[calc(100%+10px)] z-50 w-[280px] max-w-[calc(100vw-24px)] rounded-[24px] p-3.5 shadow-2xl"
        >
          <div className="flex flex-col gap-3">
            {/* Header + live selection summary */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[13px] font-semibold text-[var(--md-sys-color-on-surface)]">
                Appearance
              </span>
              <span className="rounded-full border border-[var(--md-sys-color-outline-variant)]/60 bg-[var(--md-sys-color-surface)]/75 px-2.5 py-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                {mode === 'dark' ? 'Dark' : 'Light'} · {activeSwatch.label}
              </span>
            </div>

            {/* Full-width Dark / Light Segmented Control */}
            <div
              role="group"
              aria-label="Color mode"
              className="grid grid-cols-2 gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)]/50 bg-[var(--md-sys-color-surface)]/80 p-1"
            >
              <button
                type="button"
                onClick={() => {
                  if (mode !== 'dark') onToggleMode();
                }}
                aria-pressed={mode === 'dark'}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-all ${
                  mode === 'dark'
                    ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                <MoonIcon className="h-3.5 w-3.5" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mode !== 'light') onToggleMode();
                }}
                aria-pressed={mode === 'light'}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-all ${
                  mode === 'light'
                    ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                <SunIcon className="h-3.5 w-3.5" />
                <span>Light</span>
              </button>
            </div>

            {/* Color Palette Tiles */}
            <div className="grid grid-cols-2 gap-2">
              {PALETTE_SWATCHES.map((swatch) => {
                const selected = palette === swatch.id;
                const dotColor = mode === 'light' ? swatch.lightDot : swatch.darkDot;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => onChangePalette(swatch.id)}
                    aria-pressed={selected}
                    className={`flex min-h-[46px] items-center justify-between gap-2 rounded-[16px] border px-3 py-2 text-left text-xs font-medium transition-all ${
                      selected
                        ? 'apple-pill-active border-[var(--md-sys-color-primary)]/50 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'border-[var(--md-sys-color-outline-variant)]/50 bg-[var(--md-sys-color-surface)]/70 text-[var(--md-sys-color-on-surface)] hover:border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]/70'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full"
                        style={{
                          backgroundColor: dotColor,
                          boxShadow: `0 0 0 2px ${selected ? 'rgba(0,0,0,0.12)' : swatch.ring}`,
                        }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[12px]">{swatch.label}</span>
                    </span>
                    {selected && <CheckIcon className="h-3.5 w-3.5 shrink-0 opacity-90" />}
                  </button>
                );
              })}
            </div>

            {/* Sound Cues Toggle Switch Row */}
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute sound cues' : 'Enable sound cues'}
              className="flex min-h-[44px] w-full items-center justify-between rounded-[16px] border border-[var(--md-sys-color-outline-variant)]/45 bg-[var(--md-sys-color-surface)]/70 px-3 py-2 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/60"
            >
              <span className="inline-flex items-center gap-2">
                {soundEnabled ? (
                  <VolumeIcon className="h-4 w-4 text-[var(--md-sys-color-primary)]" />
                ) : (
                  <VolumeOffIcon className="h-4 w-4 text-[var(--md-sys-color-on-surface-variant)]" />
                )}
                <span>Sound cues</span>
              </span>
              <span
                className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full border transition-colors ${
                  soundEnabled
                    ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)]'
                    : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-highest)]'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-[18px] w-[18px] rounded-full shadow-xs transition-transform ${
                    soundEnabled
                      ? 'translate-x-[20px] bg-[var(--md-sys-color-on-primary)]'
                      : 'translate-x-[2px] bg-[var(--md-sys-color-on-surface-variant)]'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
