import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACCENT_SWATCHES,
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE,
  computeAccentCssVars,
  getRelativeLuminance,
  isValidHexColor,
  normalizeHexColor,
} from '../src/ui/appearance';
import { getTranslations } from '../src/i18n/translations';

const ROOT_DIR = path.resolve(__dirname, '..');

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('Swiss-Industrial Modern UI Redesign, Appearance Customizer & Default EN', () => {
  it('defaults to English (LTR) and Carbon Charcoal + Studio Cobalt Blue in index.html and appearance defaults', () => {
    const html = readRel('index.html');
    expect(html).toContain('lang="en"');
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('data-surface="braun-dark"');
    expect(html).toContain('data-motion="on"');
    expect(html).toContain('IBM+Plex+Sans');
    expect(html).toContain('IBM+Plex+Mono');
    expect(html).toContain('Vazirmatn');

    expect(DEFAULT_APPEARANCE.preset).toBe('braun-dark');
    expect(DEFAULT_APPEARANCE.accentHex).toBe('#3b82f6');
    expect(DEFAULT_APPEARANCE.motion).toBe('on');
    expect(APPEARANCE_PRESETS.map((p) => p.id)).toEqual([
      'braun-dark',
      'swiss-light',
      'mineral',
      'bronze',
      'monochrome',
    ]);
    expect(ACCENT_SWATCHES.length).toBeGreaterThanOrEqual(7);
  });

  it('computes WCAG-readable on-accent ink and light-surface guard for custom accent colors', () => {
    expect(isValidHexColor('#3b82f6')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(true);
    expect(isValidHexColor('not-a-color')).toBe(false);
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');

    const cobaltVars = computeAccentCssVars('#3b82f6', 'dark');
    expect(cobaltVars['--accent']).toBe('#3b82f6');
    expect(cobaltVars['--text-on-accent']).toBe('#ffffff');

    const paperBlueVars = computeAccentCssVars('#2563eb', 'light');
    expect(paperBlueVars['--accent']).toBe('#2563eb');
    expect(paperBlueVars['--text-on-accent']).toBe('#ffffff');

    // Bronze & Mineral mid-high luminance accents automatically switch to dark ink for WCAG contrast
    expect(computeAccentCssVars('#d49a45', 'dark')['--text-on-accent']).toBe('#111113');
    expect(computeAccentCssVars('#10b981', 'dark')['--text-on-accent']).toBe('#111113');

    const brightYellowVars = computeAccentCssVars('#facc15', 'dark');
    expect(getRelativeLuminance('#facc15')).toBeGreaterThan(0.5);
    expect(brightYellowVars['--text-on-accent']).toBe('#111113');

    // Stark white/silver accent automatically shifts to dark ink on Swiss Paper light theme
    const monoOnLight = computeAccentCssVars('#e5e5e5', 'light');
    expect(monoOnLight['--accent']).toBe('#18181b');
    expect(monoOnLight['--text-on-accent']).toBe('#ffffff');
  });

  it('ships complete EN & FA translations for Customize popup, themes, typography, and motion toggle', () => {
    const en = getTranslations('en');
    const fa = getTranslations('fa');

    expect(en.settingsCustomizeBtn).toBe('Customize');
    expect(fa.settingsCustomizeBtn).toBe('شخصی‌سازی');
    expect(en.settingsMotionOn).toBeTruthy();
    expect(en.settingsMotionOff).toBeTruthy();
    expect(fa.settingsMotionOn).toBeTruthy();
    expect(fa.settingsMotionOff).toBeTruthy();
    expect(en.settingsResetAppearance).toBeTruthy();
    expect(fa.settingsResetAppearance).toBeTruthy();
  });

  it('defines zero-overhead motion kill-switch, all 5 architectural surfaces, and zero backdrop-filter in studio.css', () => {
    const css = readRel('src/styles/studio.css');
    expect(css).not.toMatch(/backdrop-filter/i);
    expect(css).toContain("html[data-motion='off']");
    expect(css).toContain("html[data-surface='braun-dark']");
    expect(css).toContain("html[data-surface='swiss-light']");
    expect(css).toContain("html[data-surface='mineral']");
    expect(css).toContain("html[data-surface='bronze']");
    expect(css).toContain("html[data-surface='monochrome']");
    expect(css).toContain('.vc-cst-fps-btn.fps-idle');
  });

  it('uses bespoke C·L SVG logo in TopBar, instant boot loader in index.html, and calm IDLE state in WorkspaceBottomBar', () => {
    const html = readRel('index.html');
    expect(html).toContain('id="vc-boot-loader"');
    expect(html).toContain('#3b82f6');
    expect(html).toContain("html[data-motion='off']");

    const app = readRel('src/App.tsx');
    expect(app).toContain("getElementById('vc-boot-loader')");
    expect(app).toContain('CircuitLoftLogo');

    const topBar = readRel('src/ui/TopBar.tsx');
    expect(topBar).toContain('CircuitLoftLogo');
    expect(topBar).toContain('data-testid="settings-motion-off"');
    expect(topBar).toContain('data-testid="settings-accent-picker"');

    const bottomBar = readRel('src/ui/PhysicalPreviewsWorkspaceBottomBar.tsx');
    expect(bottomBar).toContain("'fps-idle'");
  });
});
