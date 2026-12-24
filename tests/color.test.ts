import { describe, expect, it } from 'vitest';
import {
  auditThemeContrast,
  autoFixThemeContrast,
  blendOver,
  contrastRatio,
  formatHexColor,
  generatePaletteFromColors,
  getDefaultThemeSeeds,
  getDefaultThemeSyntax,
  hslToRgb,
  parseHexColor,
  relativeLuminance,
  rgbToHsl,
} from '../src/shared/color.js';
import { SYNTAX_TOKEN_KEYS } from '../src/shared/constants.js';
import type { ThemeConfig } from '../src/shared/types.js';
import {
  isValidHexWithOptionalAlpha,
  isValidOpaqueHex,
  validateThemeConfig,
} from '../src/shared/validators.js';

describe('color parsing, formatting, and conversions', () => {
  it('parses 3, 4, 6, and 8-digit hex colors', () => {
    expect(parseHexColor('#0f8')).toEqual({ r: 0, g: 255, b: 136, a: 1 });
    expect(parseHexColor('#0f80')).toEqual({ r: 0, g: 255, b: 136, a: 0 });
    expect(parseHexColor('  #F6D365  ')).toEqual({
      r: 246,
      g: 211,
      b: 101,
      a: 1,
    });
    const withAlpha = parseHexColor('#111C2180');
    expect(withAlpha).not.toBeNull();
    expect(withAlpha!.r).toBe(17);
    expect(withAlpha!.g).toBe(28);
    expect(withAlpha!.b).toBe(33);
    expect(withAlpha!.a).toBeCloseTo(128 / 255, 5);
  });

  it('returns null for malformed hex strings', () => {
    expect(parseHexColor('')).toBeNull();
    expect(parseHexColor('F6D365')).toBeNull();
    expect(parseHexColor('#12345')).toBeNull();
    expect(parseHexColor('#1234567')).toBeNull();
    expect(parseHexColor('#GGGGGG')).toBeNull();
    expect(parseHexColor('#123456789')).toBeNull();
  });

  it('formats RGBA colors with automatic and explicit alpha control', () => {
    expect(formatHexColor({ r: 11, g: 18, b: 21, a: 1 })).toBe('#0B1215');
    expect(formatHexColor({ r: 11, g: 18, b: 21, a: 1 }, true)).toBe(
      '#0B1215FF',
    );
    expect(formatHexColor({ r: 17, g: 28, b: 33, a: 0.5 })).toBe('#111C2180');
    expect(formatHexColor({ r: 17, g: 28, b: 33, a: 0.5 }, false)).toBe(
      '#111C21',
    );
    expect(formatHexColor({ r: 300, g: -10, b: 128, a: 1.5 })).toBe('#FF0080');
  });

  it('round-trips RGB <-> HSL accurately across primary and neutral colors', () => {
    const samples = [
      { r: 0, g: 0, b: 0 },
      { r: 255, g: 255, b: 255 },
      { r: 128, g: 128, b: 128 },
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 255, b: 0 },
      { r: 0, g: 0, b: 255 },
      { r: 246, g: 211, b: 101 },
      { r: 158, g: 240, b: 184 },
      { r: 21, g: 110, b: 184 },
    ];

    for (const sample of samples) {
      const hsl = rgbToHsl(sample);
      const back = hslToRgb(hsl);
      expect(Math.abs(back.r - sample.r)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.g - sample.g)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.b - sample.b)).toBeLessThanOrEqual(1);
    }

    // Hue wrap-around works cleanly
    expect(hslToRgb({ h: -60, s: 100, l: 50 })).toEqual(
      hslToRgb({ h: 300, s: 100, l: 50 }),
    );
  });

  it('composites translucent colors with blendOver', () => {
    expect(
      blendOver({ r: 255, g: 0, b: 0, a: 1 }, { r: 0, g: 0, b: 255 }),
    ).toEqual({ r: 255, g: 0, b: 0 });
    expect(
      blendOver({ r: 255, g: 0, b: 0, a: 0 }, { r: 0, g: 0, b: 255 }),
    ).toEqual({ r: 0, g: 0, b: 255 });
    expect(
      blendOver({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0 }),
    ).toEqual({ r: 128, g: 128, b: 128 });
  });

  it('computes WCAG 2.1 relativeLuminance and contrastRatio accurately', () => {
    expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBeCloseTo(0, 6);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 6);
    expect(relativeLuminance({ r: 255, g: 0, b: 0 })).toBeCloseTo(0.2126, 4);
    expect(relativeLuminance({ r: 0, g: 255, b: 0 })).toBeCloseTo(0.7152, 4);
    expect(relativeLuminance({ r: 0, g: 0, b: 255 })).toBeCloseTo(0.0722, 4);

    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 2);
    expect(contrastRatio('#123456', '#123456')).toBeCloseTo(1, 5);
    expect(contrastRatio('invalid', '#000000')).toBe(0);

    // Alpha background blended over underBgHex
    const overWhite = contrastRatio('#000000', '#00000040', '#FFFFFF');
    const overBlack = contrastRatio('#000000', '#00000040', '#000000');
    expect(overWhite).toBeGreaterThan(8);
    expect(overBlack).toBeCloseTo(1, 2);
  });
});

describe('default themes, contrast audit, and autoFixThemeContrast', () => {
  it('provides complete WCAG-passing default dark and light themes', () => {
    for (const mode of ['dark', 'light'] as const) {
      const seeds = getDefaultThemeSeeds(mode);
      const syntax = getDefaultThemeSyntax(mode);

      for (const key of SYNTAX_TOKEN_KEYS) {
        expect(syntax[key]).toBeDefined();
        expect(isValidOpaqueHex(syntax[key]!)).toBe(true);
      }

      const theme: ThemeConfig = {
        id: `default-${mode}`,
        label: `Default Test ${mode}`,
        mode,
        seeds,
        syntax,
      };
      const audit = auditThemeContrast(theme);
      expect(audit.passed).toBe(true);
      expect(audit.items.length).toBeGreaterThanOrEqual(13);

      // Returns fresh clones
      const seeds2 = getDefaultThemeSeeds(mode);
      seeds2.background = '#123456';
      expect(getDefaultThemeSeeds(mode).background).not.toBe('#123456');
    }
  });

  it('detects failing contrast items in auditThemeContrast', () => {
    const broken: ThemeConfig = {
      id: 'broken-dark',
      label: 'Broken Dark',
      mode: 'dark',
      seeds: {
        ...getDefaultThemeSeeds('dark'),
        foreground: '#1E2A30', // way too dark on #0B1215
        primary: '#F6D365',
        primaryForeground: '#FFFBE0', // way too bright on yellow primary
        link: '#18282D',
        error: '#3A1D1F',
      },
      syntax: {
        ...getDefaultThemeSyntax('dark'),
        comment: '#1B252A',
      },
    };

    const report = auditThemeContrast(broken);
    expect(report.passed).toBe(false);
    const failedIds = report.items.filter((i) => !i.pass).map((i) => i.id);
    expect(failedIds).toContain('foreground-on-background');
    expect(failedIds).toContain('foreground-on-card');
    expect(failedIds).toContain('primaryForeground-on-primary');
    expect(failedIds).toContain('link-on-background');
    expect(failedIds).toContain('error-on-background');
    expect(failedIds).toContain('comment-on-background');
  });

  it('autoFixThemeContrast fixes every check in dark & light themes without mutating input', () => {
    const badDark: ThemeConfig = {
      id: 'fix-dark',
      label: 'Fix Dark',
      mode: 'dark',
      seeds: {
        background: '#0B1215',
        foreground: '#22333B',
        primary: '#E5B842',
        primaryForeground: '#FDF6D8',
        codeForeground: '#1B3A2C',
        card: '#132026D8',
        link: '#1F3A44',
        success: '#1A3B2A',
        warning: '#4D3D12',
        error: '#4C1D24',
      },
      syntax: {
        comment: '#1C2830',
      },
    };

    const snapshot = JSON.stringify(badDark);
    const fixedDark = autoFixThemeContrast(badDark);
    expect(JSON.stringify(badDark)).toBe(snapshot);
    expect(auditThemeContrast(fixedDark).passed).toBe(true);
    expect(isValidOpaqueHex(fixedDark.seeds.foreground)).toBe(true);
    expect(isValidOpaqueHex(fixedDark.seeds.primaryForeground!)).toBe(true);
    expect(isValidOpaqueHex(fixedDark.seeds.codeForeground!)).toBe(true);

    const badLight: ThemeConfig = {
      id: 'fix-light',
      label: 'Fix Light',
      mode: 'light',
      seeds: {
        background: '#F4F7FA',
        foreground: '#DCE3E8',
        primary: '#1E40AF',
        primaryForeground: '#1E293B',
        codeForeground: '#A7F3D0',
        card: '#FFFFFFE0',
        link: '#BAE6FD',
        success: '#BBF7D0',
        warning: '#FEF08A',
        error: '#FECDD3',
      },
      syntax: {
        comment: '#CBD5E1',
      },
    };

    const fixedLight = autoFixThemeContrast(badLight);
    expect(auditThemeContrast(fixedLight).passed).toBe(true);
  });

  it('handles adversarial inverted card surfaces cleanly in autoFixThemeContrast', () => {
    const inverted: ThemeConfig = {
      id: 'inverted-card',
      label: 'Inverted Card',
      mode: 'dark',
      seeds: {
        ...getDefaultThemeSeeds('dark'),
        background: '#090D10',
        card: '#FFFFFFEE', // white card on near-black bg!
        foreground: '#8899AA',
      },
      syntax: getDefaultThemeSyntax('dark'),
    };

    const fixed = autoFixThemeContrast(inverted);
    expect(auditThemeContrast(fixed).passed).toBe(true);
  });

  it('leaves already passing themes unchanged', () => {
    const clean: ThemeConfig = {
      id: 'clean-dark',
      label: 'Clean Dark',
      mode: 'dark',
      seeds: getDefaultThemeSeeds('dark'),
      syntax: getDefaultThemeSyntax('dark'),
    };
    const fixed = autoFixThemeContrast(clean);
    expect(fixed.seeds).toEqual(clean.seeds);
    expect(fixed.syntax).toEqual(clean.syntax);
  });
});

describe('generatePaletteFromColors', () => {
  const cases: Array<{ name: string; colors: string[] }> = [
    { name: 'warm sunset dominant colors', colors: ['#1B1426', '#F59E0B', '#EC4899', '#38BDF8'] },
    { name: 'forest moss single color', colors: ['#2F6B4F'] },
    { name: 'pastel cherry blossom', colors: ['#FCE7F3', '#F472B6', '#93C5FD'] },
    { name: 'achromatic grays', colors: ['#222222', '#888888', '#DDDDDD'] },
    { name: 'empty input fallback', colors: [] },
    { name: 'invalid entries ignored', colors: ['not-a-hex', '#ZZZ', '#2563EB'] },
  ];

  for (const mode of ['dark', 'light'] as const) {
    for (const tc of cases) {
      it(`generates valid WCAG-passing ${mode} palette for ${tc.name}`, () => {
        const { seeds, syntax } = generatePaletteFromColors(tc.colors, mode);

        // Opaque core seeds
        expect(isValidOpaqueHex(seeds.background)).toBe(true);
        expect(isValidOpaqueHex(seeds.foreground)).toBe(true);
        expect(isValidOpaqueHex(seeds.primary)).toBe(true);
        expect(isValidOpaqueHex(seeds.primaryForeground!)).toBe(true);
        expect(isValidOpaqueHex(seeds.codeForeground!)).toBe(true);

        // Translucent extra seeds & Strong variants
        expect(seeds.card?.length).toBe(9);
        expect(seeds.sidebar?.length).toBe(9);
        expect(seeds.border?.length).toBe(9);
        expect(seeds.cardBorder?.length).toBe(9);
        expect(seeds.homeGlow?.length).toBe(9);
        expect(isValidHexWithOptionalAlpha(seeds.sidebarStrong!)).toBe(true);
        expect(isValidHexWithOptionalAlpha(seeds.cardStrong!)).toBe(true);
        expect(isValidHexWithOptionalAlpha(seeds.borderStrong!)).toBe(true);
        expect(isValidHexWithOptionalAlpha(seeds.cardBorderStrong!)).toBe(true);

        // All 18 Prism syntax tokens populated
        for (const tokenKey of SYNTAX_TOKEN_KEYS) {
          expect(syntax[tokenKey]).toBeDefined();
          expect(isValidOpaqueHex(syntax[tokenKey]!)).toBe(true);
        }

        const theme: ThemeConfig = {
          id: 'palette-test',
          label: 'Palette Test Theme',
          mode,
          seeds,
          syntax,
        };

        expect(auditThemeContrast(theme).passed).toBe(true);
        expect(validateThemeConfig(theme).valid).toBe(true);
      });
    }
  }
});
