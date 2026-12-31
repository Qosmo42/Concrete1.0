import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getTranslations } from '../src/i18n/translations';
import {
  buildCleanSubModelShortLabel,
  getSubModelsForLesson,
} from '../src/core/learning/subModelCatalog';
import type { LearningComponentId } from '../src/core/learning/types';

const ROOT_DIR = path.resolve(__dirname, '..');

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('Bilingual FA/EN Typography, RTL/LTR Bidi Isolation & Polish', () => {
  it('enforces zero letter-spacing breaks on Persian text while preserving LTR codes, math & zero-blur', () => {
    const css = readRel('src/styles/studio.css');
    expect(css).toContain(
      "html[lang='fa'] *:not(.eng-ltr):not(.eng-ltr-inline):not(.eng-ltr *):not(.eng-ltr-inline *)"
    );
    expect(css).toContain('letter-spacing: normal !important;');
    // Zero-blur guardrail must remain intact
    expect(css).not.toContain('backdrop-filter');
  });

  it('styles <select> controls cleanly for RTL with left-side chevron and right-aligned text', () => {
    const css = readRel('src/styles/studio.css');
    expect(css).toContain("html[dir='rtl'] .vc-select:not(.eng-ltr)");
    expect(css).toContain("html[dir='rtl'] .vc-pcb-fab-select");
    expect(css).toContain('background-position: left 8px center;');

    const fab = readRel('src/ui/PcbFabPanel.tsx');
    const dirSelectMatches = fab.match(/dir=\{lang === 'fa' \? 'rtl' : 'ltr'\}/g) ?? [];
    expect(dirSelectMatches.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps Persian words outside static .eng-ltr wrappers across all UI components', () => {
    const learningView = readRel('src/ui/LearningStudioView.tsx');
    expect(learningView).not.toContain(
      `<span className="vc-badge eng-ltr" style={{ fontSize: 10.5 }}>\n                  {trackLessons.length} {isFa ? 'خانواده'`
    );
    expect(learningView).toContain('<span className="eng-ltr-inline">{trackLessons.length}</span>');

    const pcb2d = readRel('src/ui/PcbCanvas2D.tsx');
    expect(pcb2d).toContain("{lang === 'fa' ? 'شبکه گرید:' : 'Grid:'}");
    expect(pcb2d).toContain('<span className="eng-ltr-inline">1.27 mm</span>');

    const pcbLib = readRel('src/ui/PcbPartsLibraryModal.tsx');
    expect(pcbLib).not.toContain('<div className="vc-pcb-lib-detail-specs eng-ltr">');
    expect(pcbLib).not.toContain("<span className=\"eng-ltr\">F.Cu ({isFa ? 'رو' : 'Top'})</span>");
    expect(pcbLib).not.toContain("<span className=\"eng-ltr\">B.Cu ({isFa ? 'زیر' : 'Bottom'})</span>");

    const pcbStudio = readRel('src/ui/PcbStudioView.tsx');
    expect(pcbStudio).not.toContain('<span className="vc-pcb-sample-meta eng-ltr">\n                    {benchComponentsCount');
    expect(pcbStudio).not.toContain('<span className="vc-pcb-save-chip eng-ltr">');

    const topBar = readRel('src/ui/TopBar.tsx');
    expect(topBar).not.toContain(
      `<span className="vc-badge eng-ltr" style={{ fontSize: 10 }}>\n              {wireCount} {lang === 'fa' ? 'سیم'`
    );

    const wireDs = readRel('src/ui/WireDatasheetModal.tsx');
    expect(wireDs).toContain("<span className={`vc-wireds-kpi-sub ${isPcb || !isFa ? 'eng-ltr' : ''}`}>");
    expect(wireDs).toContain("<span className={`vc-wireds-hint ${activeAwg || !isFa ? 'eng-ltr' : ''}`}>");
    expect(wireDs).toContain('<span className="eng-ltr-inline">{autoLengthDisplay}</span>');

    const probeDrawer = readRel('src/ui/PSpiceProbeDrawer.tsx');
    expect(probeDrawer).not.toContain('<div className="vc-wf-sig-chips eng-ltr"');
    expect(probeDrawer).not.toContain('<div className="vc-pspice-telemetry eng-ltr"');

    const compDs = readRel('src/ui/ComponentDatasheetModal.tsx');
    expect(compDs).not.toContain("lang === 'fa' ? 'NO TARGET / مسیر باز'");
    expect(compDs).toContain('<span className="eng-ltr-inline">{comp.rotationDeg}°</span>');
  });

  it('localizes workbench specs, ViewportHud Pin label, and removes raw angle brackets from treeFilterPlaceholder', () => {
    const appSrc = readRel('src/App.tsx');
    expect(appSrc).toContain("گرید <span className=\"eng-ltr-inline\">2.54 mm</span>");
    expect(appSrc).toContain("componentCount === 1 ? 'part' : 'parts'");
    expect(appSrc).toContain("wireCount === 1 ? 'wire' : 'wires'");

    const hudSrc = readRel('src/ui/ViewportHud.tsx');
    expect(hudSrc).toContain("hoverInfo.componentPin ? (lang === 'fa' ? 'پایه' : 'Pin') : t.hudHole");

    const fa = getTranslations('fa');
    const en = getTranslations('en');
    expect(fa.treeFilterPlaceholder).not.toContain('<');
    expect(fa.treeFilterPlaceholder).not.toContain('>');
    expect(en.treeFilterPlaceholder).not.toContain('<');
    expect(en.treeFilterPlaceholder).not.toContain('>');
    expect(fa.treeFilterPlaceholder).toContain('فیلتر قطعات');
    expect(en.treeFilterPlaceholder).toContain('Filter parts');
  });

  it('never truncates sub-model Persian subtitles mid-word or leaves dangling "مدل", and renders points via MathText', () => {
    expect(buildCleanSubModelShortLabel('ترانزیستور قدرت متوسط NPN مدل BD139', 'BD139', 38)).toBe(
      'ترانزیستور قدرت متوسط NPN'
    );
    expect(buildCleanSubModelShortLabel('ترانزیستور قدرت متوسط PNP مدل BD140', 'BD140', 38)).toBe(
      'ترانزیستور قدرت متوسط PNP'
    );
    expect(buildCleanSubModelShortLabel('ترانزیستور فرکانس بالا RF مدل BF199', 'BF199', 38)).toBe(
      'ترانزیستور فرکانس بالا RF'
    );
    expect(
      buildCleanSubModelShortLabel('ترانزیستور دارلینگتون قدرت ۵A مدل TIP120', 'TIP120', 38)
    ).toBe('ترانزیستور دارلینگتون قدرت ۵A');

    const familiesToCheck: LearningComponentId[] = [
      'resistor',
      'capacitor',
      'inductor',
      'transformer',
      'diode',
      'bjt',
      'mosfet',
      'ic-dip8',
    ];
    for (const fam of familiesToCheck) {
      const items = getSubModelsForLesson(fam);
      for (const item of items) {
        expect(item.shortLabelFa).not.toMatch(/مدل\s*$/);
        expect(item.shortLabelFa).not.toMatch(/مدل\s+(?:BD13|BD14|BF19)$/);
        expect(item.shortLabelFa.trim().length).toBeGreaterThan(0);
      }
    }

    const page3Src = readRel('src/ui/LearningPage3Datasheet.tsx');
    expect(page3Src).toContain('<MathText text={isFa ? item.pointFa : item.pointEn} />');
    expect(page3Src).not.toContain('{guide.datasheetParams.length} params</span>');
  });

  it('forces WebGL resize and re-render whenever language switches between FA and EN', () => {
    const engineSrc = readRel('src/engine3d/StudioEngine.ts');
    const langIdx = engineSrc.indexOf('if (state.lang !== prev.lang)');
    expect(langIdx).toBeGreaterThan(-1);
    const block = engineSrc.slice(langIdx, langIdx + 240);
    expect(block).not.toContain('&& this.viewShowAxes');
    expect(block).toContain('this.handleResize();');
    expect(block).toContain('this.requestRender();');
  });
});
