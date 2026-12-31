import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  ALL_SUBTRACK_LABS,
  parseMathSegments,
  hasMathContent,
  COMPONENT_LESSONS,
  LAB_CATALOG,
} from '../src/core';

describe('Phase 8 Engineering Math & KaTeX Parser (src/core/mathFormat.ts)', () => {
  it('parses explicit inline $...$ and display $$...$$ LaTeX alongside Persian RTL text', () => {
    const input = 'فرکانس قطع فیلتر $f_c = \\frac{1}{2\\pi R C}$ است و معادله $$V_{\\mathrm{out}} = V_{\\mathrm{in}} \\cdot \\frac{R_2}{R_1 + R_2}$$ برقرار است.';
    const segs = parseMathSegments(input);
    expect(segs).toEqual([
      { kind: 'text', content: 'فرکانس قطع فیلتر ' },
      { kind: 'inline-math', content: 'f_c = \\frac{1}{2\\pi R C}' },
      { kind: 'text', content: ' است و معادله ' },
      { kind: 'display-math', content: 'V_{\\mathrm{out}} = V_{\\mathrm{in}} \\cdot \\frac{R_2}{R_1 + R_2}' },
      { kind: 'text', content: ' برقرار است.' },
    ]);
    expect(hasMathContent(input)).toBe(true);
  });

  it('auto-converts bare engineering subscript and power-of-10 tokens into clean LaTeX', () => {
    const cases: Array<[string, string]> = [
      ['V_1', 'V_{1}'],
      ['V_out', 'V_{\\mathrm{out}}'],
      ['V_{out}', 'V_{\\mathrm{out}}'],
      ['V_f', 'V_{f}'],
      ['V_BE', 'V_{\\mathrm{BE}}'],
      ['V_GS(th)', 'V_{\\mathrm{GS(th)}}'],
      ['R_DS(on)', 'R_{\\mathrm{DS(on)}}'],
      ['R_eq', 'R_{\\mathrm{eq}}'],
      ['I_max', 'I_{\\mathrm{max}}'],
      ['I_nom', 'I_{\\mathrm{nom}}'],
      ['A_OL', 'A_{\\mathrm{OL}}'],
      ['f_c', 'f_{c}'],
      ['X_L', 'X_{L}'],
      ['β_F', '\\beta_{F}'],
      ['10^6', '10^{6}'],
      ['10^{-3}', '10^{-3}'],
    ];

    for (const [token, expectedLatex] of cases) {
      const segs = parseMathSegments(`Spec: ${token} ok`);
      const mathSeg = segs.find((s) => s.kind === 'inline-math');
      expect(mathSeg, `Expected inline-math for ${token}`).toBeDefined();
      expect(mathSeg!.content).toBe(expectedLatex);
      // Verify KaTeX compiles the generated LaTeX cleanly in strict throwOnError mode!
      expect(() => katex.renderToString(mathSeg!.content, { throwOnError: true })).not.toThrow();
    }
  });

  it('strictly guards against false positives on filenames, URLs, net IDs, hardware nodes & snake_case identifiers', () => {
    const safeStrings = [
      'arduino_uno_r3.glb',
      'esp32_devkit_v1.glb',
      'lcd_16x4',
      'NET_010',
      'GND_DIG',
      'LED_Power',
      'LED_Relay',
      'Pot_Trim_Screw',
      'my_var',
      'pin_D13',
      'https://voltcraft.studio/models/resistor_1k.glb?v_1=2',
      'Price is $5 and $10 in USD',
    ];

    for (const text of safeStrings) {
      const segs = parseMathSegments(text);
      expect(
        segs.every((s) => s.kind === 'text'),
        `False-positive math match inside "${text}": ${JSON.stringify(segs)}`
      ).toBe(true);
      expect(segs.map((s) => s.content).join('')).toBe(text);
    }
  });

  it('validates that all 32 Learning Studio hero formulas & all 40 Lab LaTeX segments compile cleanly in KaTeX', () => {
    expect(COMPONENT_LESSONS).toHaveLength(32);
    for (const lesson of COMPONENT_LESSONS) {
      const segs = parseMathSegments(lesson.formulaLtr);
      expect(segs.some((s) => s.kind !== 'text'), `Lesson ${lesson.id} formulaLtr has no math`).toBe(true);
      const lessonTexts = [
        lesson.formulaLtr,
        lesson.summaryFa,
        lesson.summaryEn,
        ...lesson.anatomyCallouts.flatMap((c) => [c.descFa, c.descEn]),
      ];
      for (const text of lessonTexts) {
        for (const seg of parseMathSegments(text)) {
          if (seg.kind !== 'text') {
            expect(
              () => katex.renderToString(seg.content, { displayMode: seg.kind === 'display-math', throwOnError: true }),
              `KaTeX error in lesson ${lesson.id}: ${seg.content}`
            ).not.toThrow();
          }
        }
      }
    }

    expect(LAB_CATALOG).toHaveLength(40);
    for (const lab of ALL_SUBTRACK_LABS) {
      for (const field of [
        lab.subtitleFa,
        lab.subtitleEn,
        lab.theoryFa,
        lab.theoryEn,
        lab.expectedOutputFa,
        lab.expectedOutputEn,
        ...lab.stepsFa,
        ...lab.stepsEn,
      ]) {
        const segs = parseMathSegments(field);
        for (const seg of segs) {
          if (seg.kind !== 'text') {
            expect(
              /[\u0600-\u06FF]/.test(seg.content),
              `Persian text accidentally captured inside math segment in ${lab.id}: ${seg.content}`
            ).toBe(false);
            expect(
              () => katex.renderToString(seg.content, { displayMode: seg.kind === 'display-math', throwOnError: true }),
              `KaTeX error in lab ${lab.id}: ${seg.content}`
            ).not.toThrow();
          }
        }
      }
    }
  });
});
