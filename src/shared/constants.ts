import type { EffectId, ThemeMode } from './types.js';

export const PLUGIN_NAME = 'theme-studio';
export const PLUGIN_DISPLAY_NAME = 'Theme Studio';
export const APP_RESOURCE_URI = 'ui://theme-studio/app.html';
export const APP_MIME_TYPE = 'text/html;profile=mcp-app';

// Antigravity Platform Hard Limits
export const MAX_THEMES_PER_PLUGIN = 32;
export const MAX_THEME_JSON_BYTES = 64 * 1024; // 64 KiB
export const MAX_SVG_BYTES = 512 * 1024; // 512 KiB
export const TARGET_SVG_BYTES = 460 * 1024; // Safe headroom under 512 KiB
export const MAX_RASTER_BYTES = 4 * 1024 * 1024; // 4 MiB
export const MAX_APP_HTML_BYTES = 10 * 1024 * 1024; // 10 MiB

// WCAG AA Contrast Thresholds
export const WCAG_AA_NORMAL_TEXT = 4.5;
export const WCAG_AA_ACCENT_OR_COMMENT = 3.0;

// Built-in default preset IDs migrated from FireflyNightPlugin
export const BUILTIN_THEME_IDS = ['firefly-night', 'clear-stream'] as const;
export type BuiltinThemeId = (typeof BUILTIN_THEME_IDS)[number];

export const BUILTIN_ASSETS = new Set<string>([
  'logo.svg',
  'logo.png',
  'home-firefly-night.svg',
  'chat-bg.svg',
  'chat-column-fireflies.svg',
  'home-clear-stream.svg',
  'chat-clear-stream-bg.svg',
  'chat-clear-stream-column.svg',
]);

// Reserved Antigravity built-in theme labels (case-insensitive check)
export const RESERVED_LABELS_BOTH = [
  'Default',
  'Catppuccin',
  'Everforest',
  'Gruvbox Material',
] as const;

export const RESERVED_LABELS_LIGHT = [
  'Default Light',
  'Legacy Light',
  'One Light',
  'Solarized Light',
] as const;

export const RESERVED_LABELS_DARK = [
  'Default Dark',
  'Legacy Dark',
  'Dracula',
  'Monokai',
  'Nord',
  'One Dark Pro',
  'Solarized Dark',
  'Tokyo Night',
  'Vesper',
] as const;

export function isReservedThemeLabel(label: string, mode?: ThemeMode): boolean {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return true;
  const both = RESERVED_LABELS_BOTH.map((l) => l.toLowerCase());
  if (both.includes(normalized)) return true;
  if (!mode || mode === 'light') {
    if (RESERVED_LABELS_LIGHT.map((l) => l.toLowerCase()).includes(normalized)) return true;
  }
  if (!mode || mode === 'dark') {
    if (RESERVED_LABELS_DARK.map((l) => l.toLowerCase()).includes(normalized)) return true;
  }
  return false;
}

export const CORE_SEED_KEYS = [
  'background',
  'foreground',
  'primary',
  'primaryForeground',
  'codeForeground',
] as const;

export const EXTRA_SEED_KEYS = [
  'sidebar',
  'card',
  'homeGlow',
  'border',
  'cardBorder',
  'link',
  'success',
  'warning',
  'error',
  'sidebarStrong',
  'cardStrong',
  'borderStrong',
  'cardBorderStrong',
] as const;

export const SYNTAX_TOKEN_KEYS = [
  'comment',
  'punctuation',
  'property',
  'deleted',
  'inserted',
  'tag',
  'constant',
  'number',
  'string',
  'attrName',
  'builtin',
  'operator',
  'variable',
  'attrValue',
  'keyword',
  'function',
  'className',
  'regex',
] as const;

export const EFFECT_IDS: readonly EffectId[] = [
  'none',
  'fireflies',
  'summer-breeze',
  'snowfall',
  'starlight',
  'sakura',
] as const;

export const SUPPORTED_RASTER_EXTS = ['.webp', '.png', '.jpg', '.jpeg'] as const;
export const SUPPORTED_WALLPAPER_EXTS = ['.svg', '.webp', '.png', '.jpg', '.jpeg'] as const;
