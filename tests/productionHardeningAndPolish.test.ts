import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatEngineeringValue,
  formatNoNegZero,
  formatResistance,
  formatWaveformUnit,
  normalizeZero,
} from '../src/core/colorCodes';
import { ALL_SUBTRACK_LABS } from '../src/core/labs';
import { COMPONENT_LESSONS } from '../src/core/learning/componentLessons';
import { buildPcbFromWorkbench } from '../src/core/pcb/pcbFromWorkbench';
import { PcbEngine3D } from '../src/engine3d/PcbEngine3D';
import { TRANSLATIONS } from '../src/i18n/translations';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('Production Hardening, Tier 2 Bug Fixes & Tier 3 Launch UX Polish', () => {
  describe('1. Negative-Zero Normalization (Waveform Analyzer & Engineering Formatters)', () => {
    it('eliminates -0 and sub-femto noise across normalizeZero, formatNoNegZero, formatWaveformUnit, formatEngineeringValue & formatResistance', () => {
      expect(Object.is(normalizeZero(-0), 0)).toBe(true);
      expect(Object.is(normalizeZero(-1e-16), 0)).toBe(true);
      expect(Object.is(normalizeZero(-1e-20), 0)).toBe(true);

      expect(formatNoNegZero(-0, 1)).toBe('0.0');
      expect(formatNoNegZero(-0.00001, 2)).toBe('0.00');
      expect(formatNoNegZero(-1e-16, 3)).toBe('0.000');

      const wfCases: Array<[number, string]> = [
        [-0, 'V'],
        [-1e-16, 'V'],
        [-1e-22, 'V'],
        [-1e-12, 'A'],
        [-1e-18, 'A'],
        [-1e-15, 'W'],
        [-0.0004, 'dB'],
        [-0, 'Ω'],
        [-1e-16, 'Hz'],
      ];
      for (const [val, unit] of wfCases) {
        const formatted = formatWaveformUnit(val, unit);
        expect(formatted, `formatWaveformUnit(${val}, "${unit}")`).not.toContain('-0');
        expect(formatted, `formatWaveformUnit(${val}, "${unit}")`).not.toMatch(/^-\s*0(?:\.0+)?\b/);
      }

      expect(formatWaveformUnit(-1e-16, 'V')).toBe('0 V');
      expect(formatWaveformUnit(-0.0001, 'dB')).toBe('0.0 dB');
      expect(formatEngineeringValue(-0, 'V')).toBe('0 V');
      expect(formatEngineeringValue(-1e-16, 'F')).toBe('0 F');
      expect(formatResistance(-0)).toBe('0 Ω');
      expect(formatResistance(-1e-16)).toBe('0 Ω');
    });
  });

  describe('2. PcbEngine3D Copper X-Ray State & Immediate Render Trigger', () => {
    it('toggles copper X-Ray cleanly and marks render pending on every transition', () => {
      const engine = new PcbEngine3D();
      expect(engine.isCopperXrayEnabled()).toBe(false);

      engine.setShowCopperXray(true);
      expect(engine.isCopperXrayEnabled()).toBe(true);
      expect(engine.isRenderPending()).toBe(true);

      engine.setShowCopperXray(false);
      expect(engine.isCopperXrayEnabled()).toBe(false);
      expect(engine.isRenderPending()).toBe(true);

      engine.dispose();
    });
  });

  describe('3. Translations: Zero Angle-Bracket Placeholders & Accurate Lab/Learning Counts', () => {
    it('contains zero literal <...> placeholders in FA and EN translation strings', () => {
      const collectStrings = (obj: unknown, prefix = ''): Array<[string, string]> => {
        if (typeof obj === 'string') return [[prefix, obj]];
        if (!obj || typeof obj !== 'object') return [];
        const out: Array<[string, string]> = [];
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
          out.push(...collectStrings(v, prefix ? `${prefix}.${k}` : k));
        }
        return out;
      };

      for (const lang of ['fa', 'en'] as const) {
        const entries = collectStrings(TRANSLATIONS[lang]);
        for (const [key, val] of entries) {
          expect(val, `${lang}.${key} should not contain <...> placeholder`).not.toMatch(/<[A-Za-z][^>]*>/);
        }
      }
      expect(TRANSLATIONS.en.treeFilterPlaceholder).toBe('Filter parts, wires, nets...');
    });

    it('matches real lab count (90) and learning component count (32) instead of stale 40/12', () => {
      expect(ALL_SUBTRACK_LABS.length).toBe(90);
      expect(COMPONENT_LESSONS.length).toBe(32);

      expect(TRANSLATIONS.en.labsModalTitle).toContain('90');
      expect(TRANSLATIONS.en.labsModalTitle).not.toContain('40');
      expect(TRANSLATIONS.en.labsDisciplineAll).toContain('90');
      expect(TRANSLATIONS.en.labsDisciplineAll).not.toContain('40');
      expect(TRANSLATIONS.en.learnAllComponentsBtn).toContain('32');
      expect(TRANSLATIONS.en.learnAllComponentsBtn).not.toContain('12');
      expect(TRANSLATIONS.en.hubLearnDesc).toContain('32');
      expect(TRANSLATIONS.en.hubLearnDesc).not.toContain('12');

      expect(TRANSLATIONS.fa.labsModalTitle).toContain('۹۰');
      expect(TRANSLATIONS.fa.labsModalTitle).not.toContain('۴۰');
      expect(TRANSLATIONS.fa.labsDisciplineAll).toContain('۹۰');
      expect(TRANSLATIONS.fa.labsDisciplineAll).not.toContain('۴۰');
      expect(TRANSLATIONS.fa.learnAllComponentsBtn).toContain('۳۲');
      expect(TRANSLATIONS.fa.learnAllComponentsBtn).not.toContain('۱۲');
      expect(TRANSLATIONS.fa.hubLearnDesc).toContain('۳۲');
      expect(TRANSLATIONS.fa.hubLearnDesc).not.toContain('۱۲');
    });
  });

  describe('4. Production Build Hardening, Source Protection & SEO Metadata', () => {
    it('disables source maps, clears stale output, and emits dependency notices with the Oxc build', () => {
      const viteCfg = fs.readFileSync(path.join(PROJECT_ROOT, 'vite.config.ts'), 'utf8');
      expect(viteCfg).toMatch(/sourcemap:\s*false/);
      expect(viteCfg).not.toMatch(/sourcemap:\s*true/);
      expect(viteCfg).toMatch(/emptyOutDir:\s*true/);
      expect(viteCfg).toMatch(/minify:\s*'oxc'/);
      expect(viteCfg).toMatch(/dropDebugger:\s*true/);
      expect(viteCfg).toContain("fileName: 'dependency-licenses.md'");
    });

    it('registers vite:preloadError recovery and runtime error capture in src/main.tsx', () => {
      const mainSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'main.tsx'), 'utf8');
      expect(mainSrc).toContain('vite:preloadError');
      expect(mainSrc).toContain('voltcraft_preload_reload_ts');
      expect(mainSrc).toContain('__voltcraftRuntimeErrors');
    });

    it('includes SEO description, Open Graph, and Twitter Card meta tags in index.html', () => {
      const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
      expect(html).toContain('name="description"');
      expect(html).toContain('property="og:title"');
      expect(html).toContain('property="og:description"');
      expect(html).toContain('property="og:image"');
      expect(html).toContain('name="twitter:card"');
    });
  });

  describe('5. PCB J_AC Voltage Label & Launch UX Guardrails', () => {
    it('reflects fractional active AC source voltage (0.2 Vrms -> 0.2V AC) instead of stale 0V AC', () => {
      const store = useStudioStore.getState();
      store.autoBuildLab('lab-09-bjt-ce-amp');
      const snap = useStudioStore.getState();
      const doc = buildPcbFromWorkbench({
        components: snap.components,
        netlist: snap.netlist,
        psu: snap.psu,
        acSource: { ...snap.acSource, vrms: 0.2 },
      });
      const jAc = doc.footprints.find((fp) => fp.designator === 'J_AC');
      if (jAc) {
        expect(jAc.value).toBe('0.2V AC');
        expect(jAc.value).not.toBe('0V AC');
      }
    });

    it('replaces native window.confirm with styled modal and keeps BetaFeedbackModal free of extra WebGL contexts', () => {
      const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'App.tsx'), 'utf8');
      expect(appSrc).not.toContain('window.confirm(');
      expect(appSrc).toContain('confirm-new-project-modal');
      expect(appSrc).toContain('forceResizeAndRender');

      const betaSrc = fs.readFileSync(
        path.join(PROJECT_ROOT, 'src', 'ui', 'BetaFeedbackModal.tsx'),
        'utf8'
      );
      expect(betaSrc).not.toContain('getContext(');
      expect(betaSrc).toContain('__voltcraftWebglRenderer');
      expect(betaSrc).toContain('beta-copy-report-btn');

      const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'studio.css'), 'utf8');
      expect(cssSrc).not.toContain('backdrop-filter');
    });
  });
});
