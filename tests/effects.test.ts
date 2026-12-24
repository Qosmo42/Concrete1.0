import { describe, expect, it } from 'vitest';
import { EFFECT_IDS, MAX_SVG_BYTES } from '../src/shared/constants.js';
import {
  composeEffectPreviewSvg,
  composeWallpaperSvg,
  EFFECT_CATALOG,
} from '../src/shared/effects.js';
import type { SurfaceKey, ThemeMode } from '../src/shared/types.js';
import { utf8ByteLength, validateSvgContent } from '../src/shared/validators.js';

describe('EFFECT_CATALOG', () => {
  it('lists all 6 supported effects with bilingual metadata', () => {
    expect(EFFECT_CATALOG.map((e) => e.id)).toEqual([...EFFECT_IDS]);
    for (const item of EFFECT_CATALOG) {
      expect(item.nameEn.length).toBeGreaterThan(0);
      expect(item.nameZh.length).toBeGreaterThan(0);
      expect(item.descriptionEn.length).toBeGreaterThan(0);
      expect(item.descriptionZh.length).toBeGreaterThan(0);
      expect(item.recommendedModes.length).toBeGreaterThan(0);
    }
  });
});

describe('composeWallpaperSvg platform compliance matrix', () => {
  const surfaces: SurfaceKey[] = ['home', 'chat', 'chatColumn'];
  const modes: ThemeMode[] = ['dark', 'light'];

  for (const effectId of EFFECT_IDS) {
    for (const surface of surfaces) {
      for (const mode of modes) {
        it(`generates valid platform-compliant SVG for ${effectId} / ${surface} / ${mode}`, () => {
          const svg = composeWallpaperSvg({
            surface,
            mode,
            effect: {
              id: effectId,
              intensity: 'medium',
              speed: 'normal',
            },
          });

          // Strict platform checks
          expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(
            true,
          );
          expect(svg).not.toContain('<?xml');
          expect(svg).not.toContain('<!DOCTYPE');
          expect(svg.toLowerCase()).not.toContain('<script');
          expect(svg.toLowerCase()).not.toContain('fegaussianblur');
          expect(svg).toContain('@media (prefers-reduced-motion: reduce)');
          expect(utf8ByteLength(svg)).toBeLessThan(MAX_SVG_BYTES);

          const validation = validateSvgContent(svg);
          expect(validation.errors).toEqual([]);
          expect(validation.valid).toBe(true);

          if (surface === 'chatColumn') {
            expect(svg).toContain('preserveAspectRatio="none"');
            if (effectId !== 'none') {
              expect(svg).toContain(
                '<svg x="0" y="620" width="1000" height="380" viewBox="0 0 1000 380" preserveAspectRatio="xMidYMax meet">',
              );
            }
          } else {
            expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
          }
        });
      }
    }
  }
});

describe('effect parameters: intensity, speed, accentColor, and baseImageDataUri', () => {
  it('scales particle density across low, medium, and high intensity', () => {
    for (const id of ['fireflies', 'summer-breeze', 'snowfall', 'starlight', 'sakura'] as const) {
      const low = composeEffectPreviewSvg({
        surface: 'home',
        mode: 'dark',
        effect: { id, intensity: 'low', speed: 'normal' },
      });
      const med = composeEffectPreviewSvg({
        surface: 'home',
        mode: 'dark',
        effect: { id, intensity: 'medium', speed: 'normal' },
      });
      const high = composeEffectPreviewSvg({
        surface: 'home',
        mode: 'dark',
        effect: { id, intensity: 'high', speed: 'normal' },
      });

      expect(low.length).toBeLessThan(med.length);
      expect(med.length).toBeLessThan(high.length);
    }
  });

  it('scales animation durations across slow, normal, and fast speeds', () => {
    const extractFirstDuration = (svg: string): number => {
      const m = /animation-duration:([0-9.]+)s/.exec(svg);
      return m ? parseFloat(m[1]) : 0;
    };

    const slow = extractFirstDuration(
      composeEffectPreviewSvg({
        surface: 'chatColumn',
        mode: 'dark',
        effect: { id: 'fireflies', intensity: 'medium', speed: 'slow' },
      }),
    );
    const normal = extractFirstDuration(
      composeEffectPreviewSvg({
        surface: 'chatColumn',
        mode: 'dark',
        effect: { id: 'fireflies', intensity: 'medium', speed: 'normal' },
      }),
    );
    const fast = extractFirstDuration(
      composeEffectPreviewSvg({
        surface: 'chatColumn',
        mode: 'dark',
        effect: { id: 'fireflies', intensity: 'medium', speed: 'fast' },
      }),
    );

    expect(slow).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(fast);
    expect(fast).toBeGreaterThan(0);
  });

  it('applies valid custom accentColor and ignores malformed/unsafe accentColor', () => {
    const custom = composeEffectPreviewSvg({
      surface: 'home',
      mode: 'dark',
      effect: {
        id: 'sakura',
        intensity: 'medium',
        speed: 'normal',
        accentColor: '#FF66AA',
      },
    });
    expect(custom).toContain('#FF66AA');
    expect(validateSvgContent(custom).valid).toBe(true);

    const unsafe = composeEffectPreviewSvg({
      surface: 'home',
      mode: 'dark',
      effect: {
        id: 'fireflies',
        intensity: 'medium',
        speed: 'normal',
        accentColor: '#FFF" onload="alert(1)',
      },
    });
    expect(unsafe).not.toContain('onload');
    expect(validateSvgContent(unsafe).valid).toBe(true);
  });

  it('embeds baseImageDataUri underneath the effect layer and respects dimensions', () => {
    const fakeWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const svg = composeWallpaperSvg({
      surface: 'home',
      mode: 'dark',
      effect: { id: 'starlight', intensity: 'medium', speed: 'normal' },
      baseImageDataUri: fakeWebp,
      width: 1920,
      height: 1080,
    });

    expect(svg).toContain('viewBox="0 0 1920 1080"');
    expect(svg).toContain(
      `<image href="${fakeWebp}" x="0" y="0" width="1920" height="1080" preserveAspectRatio="xMidYMid slice"/>`,
    );
    // Embedded image appears before the effect particle group
    expect(svg.indexOf('<image ')).toBeLessThan(svg.indexOf('id="st-stars"'));
    expect(validateSvgContent(svg).valid).toBe(true);

    const preview = composeEffectPreviewSvg({
      surface: 'home',
      mode: 'dark',
      effect: { id: 'starlight', intensity: 'medium', speed: 'normal' },
      width: 1920,
      height: 1080,
    });
    expect(preview).not.toContain('<image ');
  });
});
