import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getDefaultThemeSeeds,
  getDefaultThemeSyntax,
} from '../src/shared/color.js';
import {
  MAX_RASTER_BYTES,
  MAX_SVG_BYTES,
  MAX_THEME_JSON_BYTES,
  TARGET_SVG_BYTES,
} from '../src/shared/constants.js';
import type { ThemeConfig } from '../src/shared/types.js';
import {
  isValidHexWithOptionalAlpha,
  isValidOpaqueHex,
  sanitizeThemeId,
  utf8ByteLength,
  validateRasterBytes,
  validateSvgContent,
  validateThemeConfig,
} from '../src/shared/validators.js';

describe('primitive validators & helpers', () => {
  it('computes accurate UTF-8 byte lengths', () => {
    expect(utf8ByteLength('hello')).toBe(5);
    expect(utf8ByteLength('夏夜微光')).toBe(12); // 4 CJK chars * 3 bytes
    expect(utf8ByteLength('🌸')).toBe(4);
  });

  it('sanitizes theme IDs cleanly', () => {
    expect(sanitizeThemeId('Firefly Night!')).toBe('firefly-night');
    expect(sanitizeThemeId('  My__Custom_Theme 2026  ')).toBe(
      'my-custom-theme-2026',
    );
    expect(sanitizeThemeId('Café Lumière')).toBe('cafe-lumiere');
    expect(sanitizeThemeId('---hello---')).toBe('hello');
    expect(sanitizeThemeId('樱花微风')).toBe('custom-theme');
    expect(sanitizeThemeId('   ')).toBe('custom-theme');
    expect(sanitizeThemeId('a'.repeat(100)).length).toBeLessThanOrEqual(64);
  });

  it('validates opaque hex and optional-alpha hex formats', () => {
    expect(isValidOpaqueHex('#abc')).toBe(true);
    expect(isValidOpaqueHex('#A1B2C3')).toBe(true);
    expect(isValidOpaqueHex('#A1B2C3FF')).toBe(false);
    expect(isValidOpaqueHex('#1234')).toBe(false);
    expect(isValidOpaqueHex('A1B2C3')).toBe(false);
    expect(isValidOpaqueHex('#GGGGGG')).toBe(false);

    expect(isValidHexWithOptionalAlpha('#abc')).toBe(true);
    expect(isValidHexWithOptionalAlpha('#A1B2C3')).toBe(true);
    expect(isValidHexWithOptionalAlpha('#A1B2C3D8')).toBe(true);
    expect(isValidHexWithOptionalAlpha('#12345')).toBe(false);
    expect(isValidHexWithOptionalAlpha('#1234567')).toBe(false);
    expect(isValidHexWithOptionalAlpha('rgba(0,0,0,0.5)')).toBe(false);
  });
});

describe('validateSvgContent', () => {
  const validSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <style>g > circle { opacity: 0.9; }</style>
  <g><circle cx="50" cy="50" r="20" fill="#F6D365"/></g>
</svg>`;

  it('accepts valid SVG including CSS child combinator inside <style>', () => {
    const res = validateSvgContent(validSvg);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('accepts real built-in plugin SVG assets', () => {
    const fireflies = readFileSync(
      resolve('plugin/assets/chat-column-fireflies.svg'),
      'utf8',
    );
    const stream = readFileSync(
      resolve('plugin/assets/chat-clear-stream-column.svg'),
      'utf8',
    );
    expect(validateSvgContent(fireflies).valid).toBe(true);
    expect(validateSvgContent(stream).valid).toBe(true);
  });

  it('rejects oversized SVGs and warns when near 512 KiB', () => {
    const padSize = TARGET_SVG_BYTES + 2000;
    const nearLimit = `<svg xmlns="http://www.w3.org/2000/svg"><!--${'a'.repeat(padSize)}--></svg>`;
    const warnRes = validateSvgContent(nearLimit);
    expect(warnRes.valid).toBe(true);
    expect(warnRes.warnings.length).toBeGreaterThan(0);

    const overLimit = `<svg xmlns="http://www.w3.org/2000/svg"><!--${'a'.repeat(MAX_SVG_BYTES)}--></svg>`;
    const errRes = validateSvgContent(overLimit);
    expect(errRes.valid).toBe(false);
    expect(errRes.errors.some((e) => e.includes('maximum size'))).toBe(true);
  });

  it('rejects DTD, ENTITY, scripts, event handlers, javascript: URIs, and feGaussianBlur', () => {
    expect(
      validateSvgContent(
        `<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"></svg>`,
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        `<svg xmlns="http://www.w3.org/2000/svg"><!ENTITY x "y"></svg>`,
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`,
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        `<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"></a></svg>`,
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        `<svg xmlns="http://www.w3.org/2000/svg"><defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter></defs></svg>`,
      ).valid,
    ).toBe(false);
  });

  it('rejects missing xmlns and unbalanced XML', () => {
    expect(validateSvgContent('<svg viewBox="0 0 10 10"></svg>').valid).toBe(
      false,
    );
    expect(
      validateSvgContent('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>')
        .valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        '<svg xmlns="http://www.w3.org/2000/svg"><g></rect></g></svg>',
      ).valid,
    ).toBe(false);
    expect(
      validateSvgContent(
        '<svg xmlns="http://www.w3.org/2000/svg"><!-- unclosed</svg>',
      ).valid,
    ).toBe(false);
  });
});

describe('validateRasterBytes', () => {
  it('accepts supported MIME types within 4 MiB', () => {
    expect(validateRasterBytes(1024, 'image/webp').valid).toBe(true);
    expect(validateRasterBytes(1024, 'image/png').valid).toBe(true);
    expect(validateRasterBytes(MAX_RASTER_BYTES, 'image/jpeg').valid).toBe(
      true,
    );
    expect(
      validateRasterBytes(3.5 * 1024 * 1024, 'image/webp').warnings.length,
    ).toBeGreaterThan(0);
  });

  it('rejects unsupported MIME types or invalid byte lengths', () => {
    expect(validateRasterBytes(1024, 'image/gif').valid).toBe(false);
    expect(validateRasterBytes(1024, 'image/svg+xml').valid).toBe(false);
    expect(validateRasterBytes(0, 'image/webp').valid).toBe(false);
    expect(validateRasterBytes(-10, 'image/png').valid).toBe(false);
    expect(validateRasterBytes(MAX_RASTER_BYTES + 1, 'image/webp').valid).toBe(
      false,
    );
  });
});

describe('validateThemeConfig', () => {
  function makeValidTheme(mode: 'dark' | 'light' = 'dark'): ThemeConfig {
    return {
      id: 'starlight-meadow',
      label: 'Starlight Meadow',
      mode,
      seeds: getDefaultThemeSeeds(mode),
      syntax: getDefaultThemeSyntax(mode),
      wallpapers: {
        home: {
          src: 'assets/home-starlight.svg',
          rendering: 'auto',
          opacity: 0.95,
        },
        chatColumn: {
          src: 'assets/col-starlight.svg',
          opacity: 1,
        },
      },
    };
  }

  it('accepts valid dark and light theme configurations', () => {
    expect(validateThemeConfig(makeValidTheme('dark')).valid).toBe(true);
    expect(validateThemeConfig(makeValidTheme('light')).valid).toBe(true);
  });

  it('rejects invalid theme IDs and reserved built-in labels', () => {
    const badId = makeValidTheme();
    badId.id = 'Invalid_ID!';
    expect(validateThemeConfig(badId).valid).toBe(false);

    const reservedBoth = makeValidTheme('dark');
    reservedBoth.label = 'Catppuccin';
    expect(validateThemeConfig(reservedBoth).valid).toBe(false);

    const reservedDark = makeValidTheme('dark');
    reservedDark.label = 'tokyo night';
    expect(validateThemeConfig(reservedDark).valid).toBe(false);

    const reservedLight = makeValidTheme('light');
    reservedLight.label = 'One Light';
    expect(validateThemeConfig(reservedLight).valid).toBe(false);
  });

  it('enforces opaque core seeds and allows alpha extra seeds', () => {
    const alphaCore = makeValidTheme();
    alphaCore.seeds.background = '#0B1215CC';
    expect(validateThemeConfig(alphaCore).valid).toBe(false);

    const alphaCodeFg = makeValidTheme();
    alphaCodeFg.seeds.codeForeground = '#9EF0B8AA';
    expect(validateThemeConfig(alphaCodeFg).valid).toBe(false);

    const badExtra = makeValidTheme();
    badExtra.seeds.card = '#12345';
    expect(validateThemeConfig(badExtra).valid).toBe(false);
  });

  it('enforces wallpaper opacity in (0, 1] and safe relative paths', () => {
    const zeroOpacity = makeValidTheme();
    zeroOpacity.wallpapers!.home!.opacity = 0;
    expect(validateThemeConfig(zeroOpacity).valid).toBe(false);

    const highOpacity = makeValidTheme();
    highOpacity.wallpapers!.home!.opacity = 1.05;
    expect(validateThemeConfig(highOpacity).valid).toBe(false);

    const traversal = makeValidTheme();
    traversal.wallpapers!.home!.src = '../secret.svg';
    expect(validateThemeConfig(traversal).valid).toBe(false);

    const badExt = makeValidTheme();
    badExt.wallpapers!.home!.src = 'assets/home.gif';
    expect(validateThemeConfig(badExt).valid).toBe(false);
  });

  it('rejects theme JSON exceeding 64 KiB', () => {
    const huge = makeValidTheme() as ThemeConfig & { extra?: string };
    huge.extra = 'x'.repeat(MAX_THEME_JSON_BYTES);
    const res = validateThemeConfig(huge);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('65536'))).toBe(true);
  });
});
