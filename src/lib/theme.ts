import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";
import type { BrandConfig, Theme } from "./types";

// ---------- colour helpers ----------
const parse = (hex: string): [number, number, number] => {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

/** `alpha("#ff0000", 0.3)` -> rgba string. */
export const alpha = (hex: string, a: number) => {
  if (!hex.startsWith("#")) return hex;
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
};
/** Linear mix of two hex colours, t = 0 -> a, 1 -> b. */
export const mix = (a: string, b: string, t: number) => {
  const A = parse(a);
  const B = parse(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
};
export const luminance = (hex: string) => {
  const [r, g, b] = parse(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Black or white, whichever reads better on `bg`. */
export const readableOn = (bg: string) => (luminance(bg) > 0.42 ? "#0b0d10" : "#ffffff");

const SYSTEM_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const SYSTEM_MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace';

export function buildTheme(brand: BrandConfig): Theme {
  const c = brand.colors;
  const mode = brand.mode ?? (luminance(c.bg) < 0.3 ? "dark" : "light");
  const dark = mode === "dark";
  const surface = c.surface ?? (dark ? mix(c.bg, "#ffffff", 0.06) : "#ffffff");
  const accent = c.accent ?? mix(c.primary, dark ? "#ffffff" : "#000000", 0.25);
  return {
    mode,
    name: brand.name,
    url: brand.url,
    tagline: brand.tagline,
    attribution: brand.attribution,
    logo: brand.logo,
    colors: {
      bg: c.bg,
      bg2: dark ? mix(c.bg, "#000000", 0.35) : mix(c.bg, c.primary, 0.08),
      surface,
      surface2: dark ? mix(surface, "#ffffff", 0.05) : mix(surface, c.bg, 0.6),
      text: c.text,
      muted: c.muted ?? mix(c.text, c.bg, 0.42),
      line: c.line ?? mix(c.text, c.bg, dark ? 0.82 : 0.84),
      primary: c.primary,
      onPrimary: c.onPrimary ?? readableOn(c.primary),
      accent,
      onAccent: c.onAccent ?? readableOn(accent),
      success: c.success ?? (dark ? "#3ddc97" : "#1e7a4f"),
      warn: c.warn ?? (dark ? "#ffc857" : "#a35a00"),
      danger: c.danger ?? (dark ? "#ff6b6b" : "#c0392b"),
    },
    fonts: {
      display: brand.fonts?.display ?? SYSTEM_SANS,
      body: brand.fonts?.body ?? SYSTEM_SANS,
      mono: brand.fonts?.mono ?? SYSTEM_MONO,
    },
    radius: brand.radius ?? 24,
    shadow: dark
      ? "0 1px 0 rgba(255,255,255,0.06) inset, 0 12px 40px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08)"
      : "0 2px 6px rgba(16,24,40,0.06), 0 16px 44px rgba(16,24,40,0.12), 0 0 0 1px rgba(16,24,40,0.06)",
    shadowLg: dark
      ? "0 30px 90px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.1)"
      : "0 30px 80px rgba(16,24,40,0.18), 0 0 0 1px rgba(16,24,40,0.06)",
    background: brand.background ?? { style: dark ? "grid" : "gradient" },
  };
}

export const ThemeContext = createContext<Theme | null>(null);

export const ThemeProvider: React.FC<{ theme: Theme; children: React.ReactNode }> = ({ theme, children }) =>
  React.createElement(ThemeContext.Provider, { value: theme }, children);

export const useTheme = (): Theme => {
  const t = useContext(ThemeContext);
  if (!t) throw new Error("promo-kit: useTheme() outside the promo (primitives must render inside a scene)");
  return t;
};

/** Canvas facts for responsive layout. Scenes are designed at 1080 wide. */
export const useLayout = () => {
  const { width, height } = useVideoConfig();
  const vertical = height > width * 1.2;
  return { width, height, vertical, square: !vertical, pad: vertical ? 90 : 72, safeTop: vertical ? 220 : 72, safeBottom: vertical ? 240 : 72 };
};
