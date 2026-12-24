import {
  WCAG_AA_ACCENT_OR_COMMENT,
  WCAG_AA_NORMAL_TEXT,
} from './constants.js';
import type {
  ContrastAuditReport,
  ContrastCheckItem,
  ThemeConfig,
  ThemeMode,
  ThemeSeeds,
  ThemeSyntax,
} from './types.js';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface RGBA extends RGB {
  a: number;
}

/**
 * HSL representation:
 * - h: hue in [0, 360)
 * - s: saturation in [0, 100]
 * - l: lightness in [0, 100]
 */
export interface HSL {
  h: number;
  s: number;
  l: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(h: number): number {
  if (!Number.isFinite(h)) return 0;
  return ((h % 360) + 360) % 360;
}

function toHexByte(n: number): string {
  return Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

export function parseHexColor(hex: string): RGBA | null {
  if (typeof hex !== 'string') return null;
  const trimmed = hex.trim();
  if (!trimmed.startsWith('#')) return null;
  const raw = trimmed.slice(1);

  if (!/^[0-9a-fA-F]+$/.test(raw)) return null;

  if (raw.length === 3) {
    return {
      r: parseInt(raw[0] + raw[0], 16),
      g: parseInt(raw[1] + raw[1], 16),
      b: parseInt(raw[2] + raw[2], 16),
      a: 1,
    };
  }

  if (raw.length === 4) {
    return {
      r: parseInt(raw[0] + raw[0], 16),
      g: parseInt(raw[1] + raw[1], 16),
      b: parseInt(raw[2] + raw[2], 16),
      a: parseInt(raw[3] + raw[3], 16) / 255,
    };
  }

  if (raw.length === 6) {
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
      a: 1,
    };
  }

  if (raw.length === 8) {
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
      a: parseInt(raw.slice(6, 8), 16) / 255,
    };
  }

  return null;
}

export function formatHexColor(rgba: RGBA, includeAlpha?: boolean): string {
  const r = toHexByte(rgba.r);
  const g = toHexByte(rgba.g);
  const b = toHexByte(rgba.b);
  const alphaByte = Math.round(clamp(rgba.a, 0, 1) * 255);

  const shouldIncludeAlpha =
    includeAlpha === true || (includeAlpha === undefined && alphaByte < 255);

  if (shouldIncludeAlpha) {
    return `#${r}${g}${b}${toHexByte(alphaByte)}`;
  }
  return `#${r}${g}${b}`;
}

export function rgbToHsl(rgb: RGB): HSL {
  const r = clamp(rgb.r, 0, 255) / 255;
  const g = clamp(rgb.g, 0, 255) / 255;
  const b = clamp(rgb.b, 0, 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / delta) % 6;
        break;
      case g:
        h = (b - r) / delta + 2;
        break;
      default:
        h = (r - g) / delta + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: normalizeHue(h),
    s: clamp(s * 100, 0, 100),
    l: clamp(l * 100, 0, 100),
  };
}

export function hslToRgb(hsl: HSL): RGB {
  const h = normalizeHue(hsl.h);
  const s = clamp(hsl.s, 0, 100) / 100;
  const l = clamp(hsl.l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round(clamp((r1 + m) * 255, 0, 255)),
    g: Math.round(clamp((g1 + m) * 255, 0, 255)),
    b: Math.round(clamp((b1 + m) * 255, 0, 255)),
  };
}

export function blendOver(fg: RGBA, bg: RGB): RGB {
  const a = clamp(fg.a, 0, 1);
  return {
    r: Math.round(clamp(fg.r * a + bg.r * (1 - a), 0, 255)),
    g: Math.round(clamp(fg.g * a + bg.g * (1 - a), 0, 255)),
    b: Math.round(clamp(fg.b * a + bg.b * (1 - a), 0, 255)),
  };
}

function linearizeChannel(channel8Bit: number): number {
  const c = clamp(channel8Bit, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RGB): number {
  const r = linearizeChannel(rgb.r);
  const g = linearizeChannel(rgb.g);
  const b = linearizeChannel(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastFromRgb(fg: RGB, bg: RGB): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function contrastRatio(
  fgHex: string,
  bgHex: string,
  underBgHex?: string,
): number {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return 0;

  let effectiveBg: RGB;
  if (bg.a < 1) {
    const under = (underBgHex ? parseHexColor(underBgHex) : null) ?? {
      r: 0,
      g: 0,
      b: 0,
      a: 1,
    };
    effectiveBg = blendOver(bg, under);
  } else {
    effectiveBg = { r: bg.r, g: bg.g, b: bg.b };
  }

  const effectiveFg: RGB = fg.a < 1 ? blendOver(fg, effectiveBg) : fg;
  return contrastFromRgb(effectiveFg, effectiveBg);
}

export function getDefaultThemeSeeds(mode: ThemeMode): ThemeSeeds {
  if (mode === 'light') {
    return {
      background: '#F3F8FB',
      foreground: '#132630',
      primary: '#156EB8',
      primaryForeground: '#F8FCFF',
      codeForeground: '#0B756A',
      sidebar: '#EAF3F8D9',
      card: '#FFFFFFDE',
      homeGlow: '#38BDF824',
      border: '#476E8226',
      cardBorder: '#1A84C62E',
      link: '#0E7490',
      success: '#157A58',
      warning: '#B4690E',
      error: '#C83E4D',
      sidebarStrong: '#E4EFF6',
      cardStrong: '#FFFFFF',
      borderStrong: '#476E824D',
      cardBorderStrong: '#156EB84D',
    };
  }

  return {
    background: '#0B1215',
    foreground: '#E2E8F0',
    primary: '#F6D365',
    primaryForeground: '#0B1215',
    codeForeground: '#9EF0B8',
    sidebar: '#0E171BD9',
    card: '#111C21D8',
    homeGlow: '#F6D36518',
    border: '#8A9BA82E',
    cardBorder: '#9EF0B828',
    link: '#9EF0B8',
    success: '#7CE0A3',
    warning: '#F6D365',
    error: '#F28B82',
    sidebarStrong: '#0D161A',
    cardStrong: '#142127',
    borderStrong: '#8A9BA855',
    cardBorderStrong: '#9EF0B848',
  };
}

export function getDefaultThemeSyntax(mode: ThemeMode): ThemeSyntax {
  if (mode === 'light') {
    return {
      comment: '#607B8B',
      punctuation: '#506D7E',
      property: '#0D766E',
      deleted: '#C83E4D',
      inserted: '#157A58',
      tag: '#156EB8',
      constant: '#B45309',
      number: '#B45309',
      string: '#147A5C',
      attrName: '#0369A1',
      builtin: '#0D766E',
      operator: '#3B5A6C',
      variable: '#132630',
      attrValue: '#147A5C',
      keyword: '#5B46C8',
      function: '#156EB8',
      className: '#0F6E8C',
      regex: '#9A3412',
    };
  }

  return {
    comment: '#6E8391',
    punctuation: '#8A9BA8',
    property: '#7DD3C8',
    deleted: '#F28B82',
    inserted: '#9EF0B8',
    tag: '#82B1FF',
    constant: '#F7B267',
    number: '#F7B267',
    string: '#9EF0B8',
    attrName: '#F6D365',
    builtin: '#7DD3C8',
    operator: '#A3B8C8',
    variable: '#E2E8F0',
    attrValue: '#9EF0B8',
    keyword: '#B4A7F5',
    function: '#F6D365',
    className: '#FFE28A',
    regex: '#7DD3C8',
  };
}

function resolveBlendedCardHex(bgHex: string, cardHex?: string): string | null {
  if (!cardHex) return null;
  const bg = parseHexColor(bgHex);
  const card = parseHexColor(cardHex);
  if (!bg || !card) return null;
  const blended = card.a < 1 ? blendOver(card, bg) : card;
  return formatHexColor({ ...blended, a: 1 }, false);
}

function makeCheckItem(
  id: string,
  label: string,
  fg: string,
  bg: string,
  threshold: number,
  underBgHex?: string,
): ContrastCheckItem {
  const rawRatio = contrastRatio(fg, bg, underBgHex);
  return {
    id,
    label,
    fg,
    bg,
    ratio: Number(rawRatio.toFixed(2)),
    threshold,
    pass: rawRatio >= threshold,
  };
}

export function auditThemeContrast(theme: ThemeConfig): ContrastAuditReport {
  const items: ContrastCheckItem[] = [];
  const defaults = getDefaultThemeSeeds(theme.mode);
  const bgHex = theme.seeds.background;
  const blendedCardHex = resolveBlendedCardHex(bgHex, theme.seeds.card);

  // Core normal-text checks (>= 4.5)
  items.push(
    makeCheckItem(
      'foreground-on-background',
      'Foreground / Background',
      theme.seeds.foreground,
      bgHex,
      WCAG_AA_NORMAL_TEXT,
    ),
  );

  if (blendedCardHex) {
    items.push(
      makeCheckItem(
        'foreground-on-card',
        'Foreground / Card',
        theme.seeds.foreground,
        blendedCardHex,
        WCAG_AA_NORMAL_TEXT,
      ),
    );
  }

  const primaryFg = theme.seeds.primaryForeground ?? defaults.primaryForeground!;
  items.push(
    makeCheckItem(
      'primaryForeground-on-primary',
      'Primary Text / Primary',
      primaryFg,
      theme.seeds.primary,
      WCAG_AA_NORMAL_TEXT,
    ),
  );

  // Accent & status tokens (>= 3.0)
  const accentFields: Array<{ key: keyof ThemeSeeds; label: string }> = [
    { key: 'codeForeground', label: 'Code Foreground' },
    { key: 'link', label: 'Link' },
    { key: 'success', label: 'Success' },
    { key: 'warning', label: 'Warning' },
    { key: 'error', label: 'Error' },
  ];

  for (const field of accentFields) {
    const fg = theme.seeds[field.key];
    if (!fg) continue;
    items.push(
      makeCheckItem(
        `${field.key}-on-background`,
        `${field.label} / Background`,
        fg,
        bgHex,
        WCAG_AA_ACCENT_OR_COMMENT,
      ),
    );
    if (blendedCardHex) {
      items.push(
        makeCheckItem(
          `${field.key}-on-card`,
          `${field.label} / Card`,
          fg,
          blendedCardHex,
          WCAG_AA_ACCENT_OR_COMMENT,
        ),
      );
    }
  }

  if (theme.syntax?.comment) {
    items.push(
      makeCheckItem(
        'comment-on-background',
        'Syntax Comment / Background',
        theme.syntax.comment,
        bgHex,
        WCAG_AA_ACCENT_OR_COMMENT,
      ),
    );
    if (blendedCardHex) {
      items.push(
        makeCheckItem(
          'comment-on-card',
          'Syntax Comment / Card',
          theme.syntax.comment,
          blendedCardHex,
          WCAG_AA_ACCENT_OR_COMMENT,
        ),
      );
    }
  }

  return {
    passed: items.every((item) => item.pass),
    items,
  };
}

function minContrastAgainstBgs(fgHex: string, bgHexes: string[]): number {
  let min = Infinity;
  for (const bgHex of bgHexes) {
    const r = contrastRatio(fgHex, bgHex);
    if (r < min) min = r;
  }
  return min === Infinity ? 0 : min;
}

function adjustColorForContrast(
  fgHex: string,
  bgHexes: string[],
  threshold: number,
  preferLighter: boolean,
  preserveAlpha: boolean,
): string {
  const parsed = parseHexColor(fgHex);
  if (!parsed) return fgHex;

  if (minContrastAgainstBgs(fgHex, bgHexes) >= threshold) {
    return fgHex;
  }

  const target = threshold + 0.12;
  const hsl = rgbToHsl(parsed);
  const alpha = preserveAlpha ? parsed.a : 1;

  const trySearch = (
    direction: 'lighter' | 'darker',
    minL: number,
    maxL: number,
    saturation: number,
  ): { hex: string; ratio: number; deltaL: number } | null => {
    const startL = clamp(hsl.l, minL, maxL);
    const step = direction === 'lighter' ? 0.5 : -0.5;
    let bestMeeting: { hex: string; ratio: number; deltaL: number } | null = null;

    for (
      let l = startL;
      direction === 'lighter' ? l <= maxL + 1e-6 : l >= minL - 1e-6;
      l += step
    ) {
      const clampedL = clamp(l, minL, maxL);
      const candidateHex = formatHexColor(
        { ...hslToRgb({ h: hsl.h, s: saturation, l: clampedL }), a: alpha },
        preserveAlpha && alpha < 1 ? true : false,
      );
      const ratio = minContrastAgainstBgs(candidateHex, bgHexes);
      if (ratio >= target) {
        return {
          hex: candidateHex,
          ratio,
          deltaL: Math.abs(clampedL - hsl.l),
        };
      }
      if (ratio >= threshold && !bestMeeting) {
        bestMeeting = {
          hex: candidateHex,
          ratio,
          deltaL: Math.abs(clampedL - hsl.l),
        };
      }
    }

    return bestMeeting;
  };

  const primaryDir: 'lighter' | 'darker' = preferLighter ? 'lighter' : 'darker';
  const secondaryDir: 'lighter' | 'darker' = preferLighter ? 'darker' : 'lighter';

  // Pass 1: Eye-care comfortable lightness range [7, 94] in preferred direction
  const comfortable = trySearch(primaryDir, 7, 94, hsl.s);
  if (comfortable) return comfortable.hex;

  // Pass 2: Full lightness range [0, 100] in preferred direction
  const fullPreferred = trySearch(primaryDir, 0, 100, hsl.s);
  if (fullPreferred) return fullPreferred.hex;

  // Pass 3: Opposite direction in comfortable range [7, 94]
  const comfortableAlt = trySearch(secondaryDir, 7, 94, hsl.s);
  if (comfortableAlt) return comfortableAlt.hex;

  // Pass 4: Opposite direction full range [0, 100]
  const fullAlt = trySearch(secondaryDir, 0, 100, hsl.s);
  if (fullAlt) return fullAlt.hex;

  // Pass 5: Gently desaturate if extreme saturation prevented convergence
  for (const sScale of [0.6, 0.3, 0]) {
    const s = hsl.s * sScale;
    const hitA = trySearch(primaryDir, 0, 100, s);
    if (hitA) return hitA.hex;
    const hitB = trySearch(secondaryDir, 0, 100, s);
    if (hitB) return hitB.hex;
  }

  // Final mathematical fallback (pure white or pure black, whichever maximizes min contrast)
  const whiteRatio = minContrastAgainstBgs('#FFFFFF', bgHexes);
  const blackRatio = minContrastAgainstBgs('#000000', bgHexes);
  return whiteRatio >= blackRatio ? '#FFFFFF' : '#000000';
}

export function autoFixThemeContrast(theme: ThemeConfig): ThemeConfig {
  const fixed: ThemeConfig = {
    ...theme,
    seeds: { ...theme.seeds },
    syntax: theme.syntax ? { ...theme.syntax } : undefined,
    wallpapers: theme.wallpapers
      ? {
          ...(theme.wallpapers.home
            ? { home: { ...theme.wallpapers.home } }
            : {}),
          ...(theme.wallpapers.chat
            ? { chat: { ...theme.wallpapers.chat } }
            : {}),
          ...(theme.wallpapers.chatColumn
            ? { chatColumn: { ...theme.wallpapers.chatColumn } }
            : {}),
        }
      : undefined,
  };

  const defaults = getDefaultThemeSeeds(fixed.mode);
  const bgRgba = parseHexColor(fixed.seeds.background);
  if (!bgRgba) {
    fixed.seeds.background = defaults.background;
  }

  const bgRgb: RGB = parseHexColor(fixed.seeds.background) ?? { r: 11, g: 18, b: 21 };
  const bgLum = relativeLuminance(bgRgb);
  const bgHsl = rgbToHsl(bgRgb);

  // Ensure card surface is harmonized with background luminance so no single
  // foreground is asked to achieve WCAG AA against two opposing surfaces.
  if (fixed.seeds.card) {
    const cardRgba = parseHexColor(fixed.seeds.card);
    if (cardRgba) {
      const blended = cardRgba.a < 1 ? blendOver(cardRgba, bgRgb) : cardRgba;
      const cardLum = relativeLuminance(blended);
      const lumDiff = Math.abs(cardLum - bgLum);
      if (lumDiff > 0.35) {
        const cardHsl = rgbToHsl(cardRgba);
        const targetL =
          bgLum < 0.5
            ? clamp(bgHsl.l + 5, 6, 22)
            : clamp(bgHsl.l + 3, 88, 99);
        const adjustedCardRgb = hslToRgb({
          h: cardHsl.h,
          s: clamp(cardHsl.s, 0, 35),
          l: targetL,
        });
        fixed.seeds.card = formatHexColor(
          { ...adjustedCardRgb, a: cardRgba.a },
          cardRgba.a < 1,
        );
      }
    }
  }

  const blendedCardHex = resolveBlendedCardHex(
    fixed.seeds.background,
    fixed.seeds.card,
  );
  const surfaceBgs = blendedCardHex
    ? [fixed.seeds.background, blendedCardHex]
    : [fixed.seeds.background];

  const avgSurfaceLum =
    surfaceBgs.reduce((sum, hex) => {
      const p = parseHexColor(hex);
      return sum + (p ? relativeLuminance(p) : 0);
    }, 0) / surfaceBgs.length;

  const preferLighterText = avgSurfaceLum < 0.5;

  // 1. Fix foreground over background & card (>= 4.5)
  fixed.seeds.foreground = adjustColorForContrast(
    fixed.seeds.foreground,
    surfaceBgs,
    WCAG_AA_NORMAL_TEXT,
    preferLighterText,
    false,
  );

  // 2. Fix primaryForeground over primary (>= 4.5)
  const primaryRgba = parseHexColor(fixed.seeds.primary);
  const primaryLum = primaryRgba ? relativeLuminance(primaryRgba) : 0.5;
  const currentPrimaryFg =
    fixed.seeds.primaryForeground ?? defaults.primaryForeground!;
  const adjustedPrimaryFg = adjustColorForContrast(
    currentPrimaryFg,
    [fixed.seeds.primary],
    WCAG_AA_NORMAL_TEXT,
    primaryLum < 0.35,
    false,
  );
  if (
    fixed.seeds.primaryForeground !== undefined ||
    adjustedPrimaryFg !== currentPrimaryFg
  ) {
    fixed.seeds.primaryForeground = adjustedPrimaryFg;
  }

  // 3. Fix codeForeground & accent/status seeds over background & card (>= 3.0)
  const accentKeys: Array<
    'codeForeground' | 'link' | 'success' | 'warning' | 'error'
  > = ['codeForeground', 'link', 'success', 'warning', 'error'];

  for (const key of accentKeys) {
    const val = fixed.seeds[key];
    if (!val) continue;
    const isCoreOpaque = key === 'codeForeground';
    fixed.seeds[key] = adjustColorForContrast(
      val,
      surfaceBgs,
      WCAG_AA_ACCENT_OR_COMMENT,
      preferLighterText,
      !isCoreOpaque,
    );
  }

  // 4. Fix syntax.comment over background & card (>= 3.0)
  if (fixed.syntax?.comment) {
    fixed.syntax.comment = adjustColorForContrast(
      fixed.syntax.comment,
      surfaceBgs,
      WCAG_AA_ACCENT_OR_COMMENT,
      preferLighterText,
      false,
    );
  }

  return fixed;
}

function hueDistance(h1: number, h2: number): number {
  const diff = Math.abs(normalizeHue(h1) - normalizeHue(h2));
  return Math.min(diff, 360 - diff);
}

function hslHex(h: number, s: number, l: number, alpha?: number): string {
  const rgb = hslToRgb({ h: normalizeHue(h), s: clamp(s, 0, 100), l: clamp(l, 0, 100) });
  if (alpha !== undefined && alpha < 1) {
    return formatHexColor({ ...rgb, a: clamp(alpha, 0, 1) }, true);
  }
  return formatHexColor({ ...rgb, a: 1 }, false);
}

function harmonizeHue(anchorHue: number, targetHue: number, pull = 0.14): number {
  const a = normalizeHue(anchorHue);
  const t = normalizeHue(targetHue);
  let diff = a - t;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return normalizeHue(t + diff * pull);
}

export function generatePaletteFromColors(
  dominantHexes: string[],
  mode: ThemeMode,
): { seeds: ThemeSeeds; syntax: ThemeSyntax } {
  const parsedHsls: HSL[] = [];
  for (const hex of dominantHexes) {
    const rgba = parseHexColor(hex);
    if (rgba) {
      parsedHsls.push(rgbToHsl(rgba));
    }
  }

  // Fallback anchor hues if no valid colors were supplied
  const fallbackBaseHue = mode === 'dark' ? 198 : 204;
  const fallbackPrimaryHue = mode === 'dark' ? 45 : 207;
  const fallbackSecondaryHue = mode === 'dark' ? 145 : 172;

  const chromatic = parsedHsls
    .filter((c) => c.s >= 14)
    .sort((a, b) => b.s - a.s);

  // Base atmospheric hue: first dominant color if chromatic, else most chromatic, else fallback
  const baseColor =
    parsedHsls.find((c) => c.s >= 10) ??
    chromatic[0] ?? { h: fallbackBaseHue, s: 32, l: mode === 'dark' ? 12 : 94 };
  const baseHue = baseColor.h;

  // Primary accent hue: most vibrant chromatic dominant color
  const primaryColor = chromatic[0] ?? {
    h: fallbackPrimaryHue,
    s: 68,
    l: mode === 'dark' ? 68 : 42,
  };
  const primaryHue = primaryColor.h;

  // Secondary accent hue: most distinct chromatic hue >= 35° away, else split-complementary
  const secondaryColor =
    chromatic.find((c) => hueDistance(c.h, primaryHue) >= 35) ?? {
      h:
        parsedHsls.length > 0
          ? normalizeHue(primaryHue + 135)
          : fallbackSecondaryHue,
      s: clamp(primaryColor.s * 0.88, 45, 74),
      l: mode === 'dark' ? 74 : 34,
    };
  const secondaryHue = secondaryColor.h;

  let seeds: ThemeSeeds;
  let syntax: ThemeSyntax;

  if (mode === 'dark') {
    const bgS = clamp(baseColor.s * 0.42, 16, 30);
    const primaryS = clamp(primaryColor.s, 54, 84);
    const secS = clamp(secondaryColor.s, 48, 72);

    const background = hslHex(baseHue, bgS, 7.5);
    const foreground = hslHex(baseHue, 20, 90);
    const primary = hslHex(primaryHue, primaryS, 68);
    const primaryForeground = hslHex(baseHue, clamp(bgS + 4, 18, 34), 8);
    const codeForeground = hslHex(secondaryHue, secS, 76);

    const linkHue =
      hueDistance(secondaryHue, primaryHue) >= 40
        ? secondaryHue
        : harmonizeHue(baseHue, 188, 0.25);

    seeds = {
      background,
      foreground,
      primary,
      primaryForeground,
      codeForeground,
      sidebar: hslHex(baseHue, bgS + 2, 9.5, 0.85),
      card: hslHex(baseHue, bgS + 4, 11.5, 0.85),
      homeGlow: hslHex(primaryHue, primaryS, 68, 0.11),
      border: hslHex(baseHue, 16, 60, 0.18),
      cardBorder: hslHex(secondaryHue, clamp(secS, 42, 68), 72, 0.16),
      link: hslHex(linkHue, clamp(secS, 54, 74), 74),
      success: hslHex(harmonizeHue(baseHue, 146, 0.12), 58, 70),
      warning: hslHex(harmonizeHue(primaryHue, 42, 0.12), 82, 68),
      error: hslHex(harmonizeHue(primaryHue, 4, 0.1), 76, 73),
      sidebarStrong: hslHex(baseHue, bgS + 2, 9),
      cardStrong: hslHex(baseHue, bgS + 5, 12.5),
      borderStrong: hslHex(baseHue, 16, 60, 0.34),
      cardBorderStrong: hslHex(secondaryHue, clamp(secS, 42, 68), 72, 0.29),
    };

    syntax = {
      comment: hslHex(baseHue, 16, 54),
      punctuation: hslHex(baseHue, 15, 62),
      property: hslHex(harmonizeHue(secondaryHue, 174, 0.25), 54, 68),
      deleted: hslHex(harmonizeHue(primaryHue, 4, 0.1), 76, 73),
      inserted: hslHex(harmonizeHue(secondaryHue, 146, 0.2), 62, 74),
      tag: hslHex(harmonizeHue(baseHue, 214, 0.2), 80, 74),
      constant: hslHex(harmonizeHue(primaryHue, 32, 0.18), 82, 70),
      number: hslHex(harmonizeHue(primaryHue, 28, 0.18), 82, 70),
      string: hslHex(harmonizeHue(secondaryHue, 148, 0.28), 64, 76),
      attrName: hslHex(primaryHue, clamp(primaryS, 56, 82), 70),
      builtin: hslHex(harmonizeHue(secondaryHue, 178, 0.22), 56, 69),
      operator: hslHex(baseHue, 22, 72),
      variable: foreground,
      attrValue: hslHex(harmonizeHue(secondaryHue, 152, 0.25), 62, 75),
      keyword: hslHex(harmonizeHue(primaryHue, 255, 0.14), 72, 78),
      function: hslHex(primaryHue, clamp(primaryS, 58, 84), 71),
      className: hslHex(normalizeHue(primaryHue + 10), clamp(primaryS, 60, 86), 78),
      regex: hslHex(harmonizeHue(secondaryHue, 186, 0.25), 58, 70),
    };
  } else {
    const bgS = clamp(baseColor.s * 0.34, 16, 36);
    const primaryS = clamp(primaryColor.s, 56, 78);
    const secS = clamp(secondaryColor.s, 54, 76);

    const background = hslHex(baseHue, bgS, 96.5);
    const foreground = hslHex(baseHue, 38, 14);
    const primary = hslHex(primaryHue, primaryS, 38);
    const primaryForeground = hslHex(primaryHue, 36, 98);
    const codeForeground = hslHex(secondaryHue, secS, 29);

    const linkHue =
      hueDistance(secondaryHue, primaryHue) >= 40
        ? secondaryHue
        : harmonizeHue(baseHue, 194, 0.25);

    seeds = {
      background,
      foreground,
      primary,
      primaryForeground,
      codeForeground,
      sidebar: hslHex(baseHue, clamp(bgS + 8, 20, 44), 94, 0.85),
      card: hslHex(baseHue, 24, 99.5, 0.87),
      homeGlow: hslHex(primaryHue, clamp(primaryS, 60, 86), 60, 0.14),
      border: hslHex(baseHue, 28, 40, 0.15),
      cardBorder: hslHex(primaryHue, clamp(primaryS, 54, 78), 44, 0.18),
      link: hslHex(linkHue, clamp(secS, 58, 80), 33),
      success: hslHex(harmonizeHue(baseHue, 158, 0.12), 68, 29),
      warning: hslHex(harmonizeHue(primaryHue, 34, 0.12), 82, 37),
      error: hslHex(harmonizeHue(primaryHue, 353, 0.1), 58, 46),
      sidebarStrong: hslHex(baseHue, clamp(bgS + 10, 22, 46), 92),
      cardStrong: '#FFFFFF',
      borderStrong: hslHex(baseHue, 28, 40, 0.3),
      cardBorderStrong: hslHex(primaryHue, clamp(primaryS, 54, 78), 40, 0.3),
    };

    syntax = {
      comment: hslHex(baseHue, 18, 45),
      punctuation: hslHex(baseHue, 22, 40),
      property: hslHex(harmonizeHue(secondaryHue, 174, 0.25), 72, 28),
      deleted: hslHex(harmonizeHue(primaryHue, 353, 0.1), 58, 46),
      inserted: hslHex(harmonizeHue(secondaryHue, 158, 0.2), 68, 29),
      tag: hslHex(harmonizeHue(primaryHue, 208, 0.22), 76, 38),
      constant: hslHex(harmonizeHue(primaryHue, 28, 0.16), 84, 36),
      number: hslHex(harmonizeHue(primaryHue, 24, 0.16), 84, 36),
      string: hslHex(harmonizeHue(secondaryHue, 160, 0.25), 68, 29),
      attrName: hslHex(harmonizeHue(primaryHue, 201, 0.22), 82, 33),
      builtin: hslHex(harmonizeHue(secondaryHue, 178, 0.22), 72, 28),
      operator: hslHex(baseHue, 28, 33),
      variable: foreground,
      attrValue: hslHex(harmonizeHue(secondaryHue, 156, 0.25), 66, 30),
      keyword: hslHex(harmonizeHue(primaryHue, 252, 0.14), 56, 48),
      function: hslHex(primaryHue, clamp(primaryS, 58, 78), 38),
      className: hslHex(harmonizeHue(secondaryHue, 194, 0.25), 76, 31),
      regex: hslHex(harmonizeHue(primaryHue, 18, 0.15), 76, 35),
    };
  }

  const fixed = autoFixThemeContrast({
    id: 'generated-palette',
    label: 'Generated Palette',
    mode,
    seeds,
    syntax,
  });

  return {
    seeds: fixed.seeds,
    syntax: fixed.syntax ?? syntax,
  };
}
