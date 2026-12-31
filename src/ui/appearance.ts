/**
 * CircuitLoft — Swiss-Industrial Appearance, Custom Accent & Motion Engine
 *
 * Pure CSS-custom-property + `document.documentElement.dataset` theming layer:
 * - Zero React re-render overhead on 16 Hz live MNA telemetry
 * - Zero WebGL interference & strictly zero backdrop-filter usage
 * - 5 curated architectural studio presets (default: Carbon Charcoal + Studio Cobalt Blue)
 * - Free custom HEX accent color with automatic WCAG contrast calculation
 * - Switchable typography profiles & instant GPU-safe UI Animation kill-switch
 */

import type { StudioTheme } from '../core/types';

export type AppearancePresetId =
  | 'braun-dark'
  | 'swiss-light'
  | 'mineral'
  | 'bronze'
  | 'monochrome';

export type AppearanceFontId = 'industrial' | 'modern' | 'mono';
export type MotionPreference = 'on' | 'off';

export interface AppearancePresetSpec {
  id: AppearancePresetId;
  baseTheme: StudioTheme;
  labelEn: string;
  labelFa: string;
  chipBg: string;
  defaultAccent: string;
}

export interface AppearanceConfig {
  preset: AppearancePresetId;
  lastDarkPreset: Exclude<AppearancePresetId, 'swiss-light'>;
  accentHex: string;
  font: AppearanceFontId;
  motion: MotionPreference;
}

export const APPEARANCE_STORAGE_KEY = 'circuitloft_appearance_v2';

export const APPEARANCE_PRESETS: readonly AppearancePresetSpec[] = [
  {
    id: 'braun-dark',
    baseTheme: 'dark',
    labelEn: 'Carbon',
    labelFa: 'کربن',
    chipBg: '#111113',
    defaultAccent: '#3b82f6',
  },
  {
    id: 'swiss-light',
    baseTheme: 'light',
    labelEn: 'Paper',
    labelFa: 'کاغذی',
    chipBg: '#f5f4f0',
    defaultAccent: '#2563eb',
  },
  {
    id: 'mineral',
    baseTheme: 'dark',
    labelEn: 'Mineral',
    labelFa: 'مینرال',
    chipBg: '#0f1314',
    defaultAccent: '#10b981',
  },
  {
    id: 'bronze',
    baseTheme: 'dark',
    labelEn: 'Bronze',
    labelFa: 'برنز',
    chipBg: '#141110',
    defaultAccent: '#d49a45',
  },
  {
    id: 'monochrome',
    baseTheme: 'dark',
    labelEn: 'Mono',
    labelFa: 'مونو',
    chipBg: '#0e0e0e',
    defaultAccent: '#e5e5e5',
  },
] as const;

export const ACCENT_SWATCHES: ReadonlyArray<{ hex: string; nameEn: string; nameFa: string }> = [
  { hex: '#3b82f6', nameEn: 'Studio Cobalt', nameFa: 'کبالت مهندسی' },
  { hex: '#0ea5e9', nameEn: 'Oscilloscope Cyan', nameFa: 'فیروزه‌ای دقیق' },
  { hex: '#e85024', nameEn: 'Signal Orange', nameFa: 'نارنجی سیگنال' },
  { hex: '#d49a45', nameEn: 'Machined Brass', nameFa: 'برنج صنعتی' },
  { hex: '#10b981', nameEn: 'Mineral Emerald', nameFa: 'زمرد مینرال' },
  { hex: '#e11d48', nameEn: 'Laser Crimson', nameFa: 'قرمز لیزری' },
  { hex: '#e5e5e5', nameEn: 'Stark Monochrome', nameFa: 'تک‌رنگ نقره‌ای' },
];

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  preset: 'braun-dark',
  lastDarkPreset: 'braun-dark',
  accentHex: '#3b82f6',
  font: 'industrial',
  motion: 'on',
};

export function getPresetSpec(id: AppearancePresetId): AppearancePresetSpec {
  return APPEARANCE_PRESETS.find((p) => p.id === id) ?? APPEARANCE_PRESETS[0];
}

export function isValidHexColor(hex: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex.trim());
}

export function normalizeHexColor(hex: string, fallback = '#3b82f6'): string {
  const trimmed = hex.trim();
  if (!isValidHexColor(trimmed)) return fallback;
  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex);
  const num = Number.parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

/** Relative WCAG luminance [0..1] for readable button ink selection */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function computeAccentCssVars(
  accentHex: string,
  baseTheme: StudioTheme
): Record<string, string> {
  const isLight = baseTheme === 'light';
  let hex = normalizeHexColor(accentHex);
  // Keep stark light-silver accents clearly visible when switched onto Swiss Paper light background
  if (isLight && getRelativeLuminance(hex) > 0.78) {
    hex = '#18181b';
  }
  const { r, g, b } = hexToRgb(hex);
  const lum = getRelativeLuminance(hex);
  const onAccent = lum > 0.3 ? '#111113' : '#ffffff';
  const hoverHex = isLight
    ? rgbToHex(r * 0.86, g * 0.86, b * 0.86)
    : rgbToHex(r + (255 - r) * 0.16, g + (255 - g) * 0.16, b + (255 - b) * 0.16);

  return {
    '--accent': hex,
    '--accent-rgb': `${r}, ${g}, ${b}`,
    '--accent-hover': hoverHex,
    '--accent-soft': `rgba(${r}, ${g}, ${b}, ${isLight ? 0.11 : 0.14})`,
    '--accent-glow': `0 0 0 1px rgba(${r}, ${g}, ${b}, ${isLight ? 0.34 : 0.4}), 0 8px 20px -6px rgba(${r}, ${g}, ${b}, ${isLight ? 0.25 : 0.36})`,
    '--border-accent': `rgba(${r}, ${g}, ${b}, ${isLight ? 0.48 : 0.56})`,
    '--bg-surface-active': `rgba(${r}, ${g}, ${b}, ${isLight ? 0.12 : 0.15})`,
    '--text-on-accent': onAccent,
    '--schematic-accent': hex,
  };
}

function detectInitialMotion(): MotionPreference {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'on';
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on';
  } catch {
    return 'on';
  }
}

export function loadAppearanceConfig(): AppearanceConfig {
  const fallback: AppearanceConfig = {
    ...DEFAULT_APPEARANCE,
    motion: detectInitialMotion(),
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppearanceConfig>;
    const presetValid = APPEARANCE_PRESETS.some((p) => p.id === parsed.preset);
    const preset: AppearancePresetId = presetValid
      ? (parsed.preset as AppearancePresetId)
      : fallback.preset;
    const rawLastDark = parsed.lastDarkPreset as string | undefined;
    const lastDarkPreset: Exclude<AppearancePresetId, 'swiss-light'> =
      rawLastDark &&
      rawLastDark !== 'swiss-light' &&
      APPEARANCE_PRESETS.some((p) => p.id === rawLastDark)
        ? (rawLastDark as Exclude<AppearancePresetId, 'swiss-light'>)
        : preset !== 'swiss-light'
          ? preset
          : 'braun-dark';
    const font: AppearanceFontId =
      parsed.font === 'industrial' || parsed.font === 'modern' || parsed.font === 'mono'
        ? parsed.font
        : fallback.font;
    const motion: MotionPreference =
      parsed.motion === 'on' || parsed.motion === 'off' ? parsed.motion : fallback.motion;
    const accentHex =
      typeof parsed.accentHex === 'string' && isValidHexColor(parsed.accentHex)
        ? normalizeHexColor(parsed.accentHex)
        : getPresetSpec(preset).defaultAccent;

    return { preset, lastDarkPreset, accentHex, font, motion };
  } catch {
    return fallback;
  }
}

export function persistAppearanceConfig(config: AppearanceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or restricted environments
  }
}

export function applyAppearanceToDocument(
  config: AppearanceConfig,
  activeTheme: StudioTheme
): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const effectiveSurface: AppearancePresetId =
    activeTheme === 'light'
      ? 'swiss-light'
      : config.preset === 'swiss-light'
        ? config.lastDarkPreset
        : config.preset;

  html.dataset.theme = activeTheme;
  html.dataset.surface = effectiveSurface;
  html.dataset.font = config.font;
  html.dataset.motion = config.motion;

  const vars = computeAccentCssVars(config.accentHex, activeTheme);
  for (const [k, v] of Object.entries(vars)) {
    html.style.setProperty(k, v);
  }
}
