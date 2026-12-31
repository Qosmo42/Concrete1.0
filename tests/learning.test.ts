import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMPONENT_LESSONS,
  DEVICE_CATALOG,
  INSTRUMENT_TUTORIALS,
  evaluateComponentLessonPhysics,
  getComponentLesson,
  getDefaultControlsForLesson,
  getInstrumentTutorial,
  getLearningLessonIdForCatalogId,
  parseMathSegments,
  type AssetManifest,
  type LearningComponentId,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

const LEGACY_12_IDS: readonly LearningComponentId[] = [
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'led',
  'bjt',
  'mosfet',
  'transformer',
  'ic-dip8',
  'potentiometer',
  'fuse',
  'switch',
];

describe('Phase 16 Interactive 3D Learning Studio — 32 Components + 4 Instrument Walkthroughs', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;

  beforeEach(() => {
    useStudioStore.getState().newProject();
    useStudioStore.setState({
      appMode: 'workbench',
      learningTab: 'components',
      activeLessonComponentId: null,
      activeInstrumentTutorialId: 'rigol',
      activeInstrumentStepIdx: 0,
      learningCutaway: 0.85,
      learningShowCallouts: true,
      learningControls: {},
      learningPhysics: null,
    });
  });

  it('defines all 32 component lessons mapped to real catalog parts, verified GLBs, clean KaTeX, quizzes & 3–4 anatomy callouts', () => {
    expect(COMPONENT_LESSONS).toHaveLength(32);
    // Preserve original 12 lesson IDs in identical order 1..12
    expect(COMPONENT_LESSONS.slice(0, 12).map((l) => l.id)).toEqual(LEGACY_12_IDS);

    const catalogIds = new Set(DEVICE_CATALOG.map((d) => d.id));
    const seenIds = new Set<string>();

    COMPONENT_LESSONS.forEach((lesson, idx) => {
      expect(lesson.order).toBe(idx + 1);
      expect(seenIds.has(lesson.id)).toBe(false);
      seenIds.add(lesson.id);

      expect(catalogIds.has(lesson.catalogId), `Unknown catalogId ${lesson.catalogId}`).toBe(true);
      const glbAbs = path.join(MODELS_DIR, path.basename(lesson.glbPath));
      expect(fs.existsSync(glbAbs), `Missing GLB ${lesson.glbPath}`).toBe(true);

      expect(lesson.titleFa.length).toBeGreaterThan(4);
      expect(lesson.titleEn.length).toBeGreaterThan(4);
      expect(lesson.subtitleFa.length).toBeGreaterThan(8);
      expect(lesson.subtitleEn.length).toBeGreaterThan(8);
      expect(lesson.summaryFa.length).toBeGreaterThan(20);
      expect(lesson.summaryEn.length).toBeGreaterThan(20);
      expect(lesson.analogyFa.length).toBeGreaterThan(15);
      expect(lesson.analogyEn.length).toBeGreaterThan(15);
      expect(lesson.formulaLtr.length).toBeGreaterThan(4);

      expect(lesson.anatomyCallouts.length).toBeGreaterThanOrEqual(3);
      expect(lesson.anatomyCallouts.length).toBeLessThanOrEqual(4);
      for (const c of lesson.anatomyCallouts) {
        expect(c.anchorLocal).toHaveLength(3);
        expect(c.labelOffsetLocal).toHaveLength(3);
        expect(c.materialFa.length).toBeGreaterThan(3);
        expect(c.materialEn.length).toBeGreaterThan(3);
      }

      expect(lesson.controls.length).toBeGreaterThanOrEqual(1);
      expect(lesson.controls.length).toBeLessThanOrEqual(3);

      // Verify quiz structure (every lesson includes 1-2 concise engineering questions)
      expect(Array.isArray(lesson.quiz) && lesson.quiz.length >= 1, `Missing quiz on ${lesson.id}`).toBe(true);
      for (const q of lesson.quiz!) {
        expect(q.questionFa.length).toBeGreaterThan(10);
        expect(q.questionEn.length).toBeGreaterThan(10);
        expect(q.optionsFa.length).toBeGreaterThanOrEqual(3);
        expect(q.optionsEn.length).toBe(q.optionsFa.length);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.optionsFa.length);
        expect(q.explanationFa.length).toBeGreaterThan(10);
        expect(q.explanationEn.length).toBeGreaterThan(10);
      }

      // Collect every prose/formula/quiz string for ZERO raw Markdown & strict KaTeX validation
      const allTexts: string[] = [
        lesson.titleFa,
        lesson.titleEn,
        lesson.subtitleFa,
        lesson.subtitleEn,
        lesson.summaryFa,
        lesson.summaryEn,
        lesson.analogyFa,
        lesson.analogyEn,
        lesson.formulaLtr,
        ...lesson.anatomyCallouts.flatMap((c) => [c.materialFa, c.materialEn, c.descFa, c.descEn]),
        ...lesson.controls.flatMap((ctrl) => [
          ctrl.labelFa,
          ctrl.labelEn,
          ...(ctrl.options?.flatMap((o) => [o.labelFa, o.labelEn]) ?? []),
        ]),
        ...(lesson.quiz?.flatMap((q) => [
          q.questionFa,
          q.questionEn,
          ...q.optionsFa,
          ...q.optionsEn,
          q.explanationFa,
          q.explanationEn,
        ]) ?? []),
      ];

      expect(
        parseMathSegments(lesson.formulaLtr).some((s) => s.kind !== 'text'),
        `Lesson ${lesson.id} formulaLtr has no math`
      ).toBe(true);

      for (const txt of allTexts) {
        expect(txt.includes('`'), `Raw backtick found in ${lesson.id}: ${txt}`).toBe(false);
        expect(txt.includes('**'), `Raw Markdown ** found in ${lesson.id}: ${txt}`).toBe(false);
        for (const seg of parseMathSegments(txt)) {
          if (seg.kind === 'text') {
            expect(seg.content.includes('$'), `Unparsed $ sign in ${lesson.id}: ${txt}`).toBe(false);
          } else {
            expect(
              () =>
                katex.renderToString(seg.content, {
                  displayMode: seg.kind === 'display-math',
                  throwOnError: true,
                  strict: 'error',
                }),
              `KaTeX strict error in ${lesson.id}: ${seg.content}`
            ).not.toThrow();
          }
        }
      }

      const defaults = getDefaultControlsForLesson(lesson);
      const initial = evaluateComponentLessonPhysics(lesson.id, defaults, null, 0.05);
      expect(initial.lessonId).toBe(lesson.id);
      expect(initial.burnedOut).toBe(false);
      expect(initial.statusBadgeFa.length).toBeGreaterThan(2);
      expect(initial.statusBadgeEn.length).toBeGreaterThan(2);
      expect(initial.chartPoints.length).toBeGreaterThanOrEqual(idx >= 12 ? 5 : 2);
    });
  });

  it('1. Resistor: safe at 5 V / 1 kΩ, burns out permanently at 30 V (~1.5 s), and resets cleanly', () => {
    const store = useStudioStore.getState();
    store.enterLearningMode('components');
    store.selectLearningComponent('resistor');

    const safe = useStudioStore.getState().learningPhysics!;
    expect(safe.currentA).toBeCloseTo(0.005, 4);
    expect(safe.powerW).toBeCloseTo(0.025, 4);
    expect(safe.burnedOut).toBe(false);

    // Push voltage to 30 V -> 0.90 W on 1/4W resistor -> thermal runaway burnout within ~1.5 s
    store.setLearningControl('voltageV', 30);
    for (let i = 0; i < 40; i++) {
      useStudioStore.getState().stepLearningPhysics(0.05);
    }
    const burned = useStudioStore.getState().learningPhysics!;
    expect(burned.burnedOut).toBe(true);
    expect(burned.burnReason).toBe('overtemp');
    expect(burned.currentA).toBe(0);
    expect(burned.flowSpeed).toBe(0);
    expect(burned.statusTone).toBe('danger');

    // 1-click Reset restores safe healthy state
    useStudioStore.getState().resetLearningBurnout();
    const restored = useStudioStore.getState().learningPhysics!;
    expect(restored.burnedOut).toBe(false);
    expect(restored.tempC).toBe(25);
    expect(restored.currentA).toBeGreaterThan(0);
  });

  it('2. Capacitor: charges & discharges smoothly, burns on reverse polarity (< -1.5 V) and overvoltage (> 26 V)', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('capacitor');

    for (let i = 0; i < 20; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    const charged = useStudioStore.getState().learningPhysics!;
    expect(charged.burnedOut).toBe(false);
    expect(charged.chargeLevel).toBeGreaterThan(0.4);

    // Toggle discharge
    store.setLearningControl('charging', false);
    for (let i = 0; i < 20; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    const discharged = useStudioStore.getState().learningPhysics!;
    expect(discharged.chargeLevel).toBeLessThan(0.15);

    // Reverse polarity burnout (< -1.5 V)
    store.setLearningControl('charging', true);
    store.setLearningControl('voltageV', -6);
    const revBurn = useStudioStore.getState().learningPhysics!;
    expect(revBurn.burnedOut).toBe(true);
    expect(revBurn.burnReason).toBe('reverse_polarity');

    // Reset then overvoltage burnout (> 26 V)
    store.resetLearningBurnout();
    store.setLearningControl('voltageV', 30);
    const ovBurn = useStudioStore.getState().learningPhysics!;
    expect(ovBurn.burnedOut).toBe(true);
    expect(ovBurn.burnReason).toBe('overvoltage');
  });

  it('3. Inductor: builds magnetic flux at 5 kHz and overheats/burns on high DC (0 kHz)', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('inductor');

    const acState = useStudioStore.getState().learningPhysics!;
    expect(acState.burnedOut).toBe(false);
    expect(acState.fluxIntensity).toBeGreaterThan(0.3);
    expect(acState.reactanceOhms).toBeGreaterThan(2.5);

    // Drop frequency to 0 kHz (DC) at 10 V -> heavy coil current & thermal burnout
    store.setLearningControl('freqKhz', 0);
    store.setLearningControl('voltageV', 10);
    for (let i = 0; i < 40; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    const dcBurn = useStudioStore.getState().learningPhysics!;
    expect(dcBurn.burnedOut).toBe(true);
    expect(dcBurn.currentA).toBe(0);
  });

  it('4. Diode: forward bias shrinks depletion zone & conducts; reverse bias widens depletion zone & blocks; >2.5V burns', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('diode');

    const fwd = useStudioStore.getState().learningPhysics!;
    expect(fwd.depletionWidth).toBeLessThan(0.15);
    expect(fwd.currentA).toBeGreaterThan(0.1);

    // Reverse bias -> wide depletion region, blocked current
    store.setLearningControl('voltageV', -12);
    const rev = useStudioStore.getState().learningPhysics!;
    expect(rev.depletionWidth).toBeGreaterThan(0.8);
    expect(Math.abs(rev.currentA)).toBeLessThan(0.001);

    // Forward over-current (> 2.5 V) -> burnout
    store.setLearningControl('voltageV', 4.5);
    for (let i = 0; i < 30; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    expect(useStudioStore.getState().learningPhysics!.burnedOut).toBe(true);
  });

  it('5. LED: glows safely with 330 Ω series resistor, burns out rapidly without resistor above 3.2 V', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('led');

    const safe = useStudioStore.getState().learningPhysics!;
    expect(safe.burnedOut).toBe(false);
    expect(safe.ledBrightness).toBeGreaterThan(0.4);
    expect(safe.currentA).toBeGreaterThan(0.005);
    expect(safe.currentA).toBeLessThan(0.02);

    // Remove series resistor at 5 V -> over-current burnout!
    store.setLearningControl('hasSeriesResistor', false);
    for (let i = 0; i < 10; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    const blown = useStudioStore.getState().learningPhysics!;
    expect(blown.burnedOut).toBe(true);
    expect(blown.ledBrightness).toBe(0);
    expect(blown.currentA).toBe(0);
  });

  it('6. BJT: models cutoff, active, and saturation regions + power burnout above 0.625 W', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('bjt');

    // Active region at default V_BE=0.72, V_CE=9
    expect(useStudioStore.getState().learningPhysics!.operatingRegion).toBe('active');
    expect(useStudioStore.getState().learningPhysics!.currentA).toBeGreaterThan(0.01);

    // Cutoff at V_BE=0.2
    store.setLearningControl('vbeV', 0.2);
    expect(useStudioStore.getState().learningPhysics!.operatingRegion).toBe('cutoff');
    expect(useStudioStore.getState().learningPhysics!.currentA).toBe(0);

    // Saturation at V_BE=0.8, V_CE=0.2
    store.setLearningControl('vbeV', 0.8);
    store.setLearningControl('vceV', 0.2);
    expect(useStudioStore.getState().learningPhysics!.operatingRegion).toBe('saturation');

    // High power burnout at V_BE=1.15, V_CE=18 (> 0.625 W)
    store.setLearningControl('vbeV', 1.15);
    store.setLearningControl('vceV', 18);
    for (let i = 0; i < 40; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    expect(useStudioStore.getState().learningPhysics!.burnedOut).toBe(true);
  });

  it('all 32 component lessons stay safe & unburned over 5.0 s (50 × 0.1 s) at their default controls', () => {
    for (const lesson of COMPONENT_LESSONS) {
      const defaults = getDefaultControlsForLesson(lesson);
      let state = evaluateComponentLessonPhysics(lesson.id, defaults, null, 0.1);
      for (let step = 0; step < 50; step++) {
        state = evaluateComponentLessonPhysics(lesson.id, defaults, state, 0.1);
      }
      expect(
        state.burnedOut,
        `${lesson.id} burned out at default controls (${state.burnReason} @ ${state.tempC}C, P=${state.powerW}W)`
      ).toBe(false);
    }

    // Specifically verify Inductor default stays cool (< 65 °C) with strong B-flux (50–70%)
    const indLesson = getComponentLesson('inductor')!;
    let indState = evaluateComponentLessonPhysics('inductor', getDefaultControlsForLesson(indLesson), null, 0.1);
    for (let step = 0; step < 50; step++) {
      indState = evaluateComponentLessonPhysics('inductor', getDefaultControlsForLesson(indLesson), indState, 0.1);
    }
    expect(indState.burnedOut).toBe(false);
    expect(indState.tempC).toBeLessThan(65);
    expect(indState.fluxIntensity).toBeGreaterThanOrEqual(0.5);
    expect(indState.fluxIntensity).toBeLessThanOrEqual(0.75);
  });

  it('7. MOSFET: channel off below V_th, luminous N-channel stays safe at V_GS=8V/V_DS=10V, overloads at extreme power', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('mosfet');

    // Default V_GS = 6 V -> N-channel visibly formed & cool
    const on = useStudioStore.getState().learningPhysics!;
    expect(on.channelConductance).toBeGreaterThan(0.35);
    expect(on.currentA).toBeGreaterThan(0.04);

    // Moderate V_GS = 8 V, V_DS = 10 V over 5.0 s -> stays safely conducting (< 95 °C, N-Ch > 50%!)
    store.setLearningControl('vgsV', 8.0);
    store.setLearningControl('vdsV', 10.0);
    for (let i = 0; i < 50; i++) useStudioStore.getState().stepLearningPhysics(0.1);
    const moderate = useStudioStore.getState().learningPhysics!;
    expect(moderate.burnedOut).toBe(false);
    expect(moderate.tempC).toBeLessThan(95);
    expect(moderate.channelConductance).toBeGreaterThan(0.5);

    // Below threshold V_GS = 2 V -> channel completely closed
    store.setLearningControl('vgsV', 2.0);
    const off = useStudioStore.getState().learningPhysics!;
    expect(off.channelConductance).toBe(0);
    expect(off.currentA).toBe(0);

    // Extreme power overload (V_GS=11, V_DS=18) -> thermal burnout
    store.setLearningControl('vgsV', 11);
    store.setLearningControl('vdsV', 18);
    for (let i = 0; i < 40; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    expect(useStudioStore.getState().learningPhysics!.burnedOut).toBe(true);
  });

  it('8. Transformer: induces scaled AC secondary voltage, drops to 0 V and overheats at 0 Hz DC', () => {
    const store = useStudioStore.getState();
    store.selectLearningComponent('transformer');

    // Default 12 Vrms, 50 Hz, 0.5x -> 6.0 Vrms secondary + active flux
    const ac = useStudioStore.getState().learningPhysics!;
    expect(ac.secondaryV).toBeCloseTo(6.0, 1);
    expect(ac.fluxIntensity).toBeGreaterThan(0.3);
    expect(ac.chartPoints2?.length).toBeGreaterThan(10);

    // 2x step-up
    store.setLearningControl('turnsRatio', 2.0);
    expect(useStudioStore.getState().learningPhysics!.secondaryV).toBeCloseTo(24.0, 1);

    // 0 Hz DC -> V_sec = 0 V and primary coil overheats/burns!
    store.setLearningControl('freqHz', 0);
    store.setLearningControl('primaryVrms', 20);
    expect(useStudioStore.getState().learningPhysics!.secondaryV).toBe(0);
    for (let i = 0; i < 40; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    expect(useStudioStore.getState().learningPhysics!.burnedOut).toBe(true);
  });

  it('9–12. IC DIP-8 clipping, Potentiometer division, Fuse blow >500mA, and Tactile Switch toggle', () => {
    const store = useStudioStore.getState();

    // 9. IC DIP-8 (LM741)
    store.selectLearningComponent('ic-dip8');
    expect(useStudioStore.getState().learningPhysics!.outputV).toBeCloseTo(-5.0, 1);
    store.setLearningControl('vinV', 3.0); // -5 * 3 = -15 -> clamps to -11 V!
    expect(useStudioStore.getState().learningPhysics!.outputV).toBe(-11);
    expect(useStudioStore.getState().learningPhysics!.operatingRegion).toBe('saturation');

    // 10. Potentiometer
    store.selectLearningComponent('potentiometer');
    expect(useStudioStore.getState().learningPhysics!.outputV).toBeCloseTo(5.0, 1);
    store.setLearningControl('wiperPct', 80);
    expect(useStudioStore.getState().learningPhysics!.outputV).toBeCloseTo(8.0, 1);
    expect(useStudioStore.getState().learningPhysics!.rTopOhms).toBe(2000);
    expect(useStudioStore.getState().learningPhysics!.rBotOhms).toBe(8000);

    // 11. Glass Fuse 500 mA
    store.selectLearningComponent('fuse');
    expect(useStudioStore.getState().learningPhysics!.burnedOut).toBe(false);
    expect(useStudioStore.getState().learningPhysics!.currentA).toBeCloseTo(0.2, 3);
    store.setLearningControl('loadCurrentMa', 800);
    for (let i = 0; i < 20; i++) useStudioStore.getState().stepLearningPhysics(0.05);
    const blownFuse = useStudioStore.getState().learningPhysics!;
    expect(blownFuse.burnedOut).toBe(true);
    expect(blownFuse.burnReason).toBe('fuse_blown');
    expect(blownFuse.currentA).toBe(0);

    // 12. Tactile Switch
    store.selectLearningComponent('switch');
    expect(useStudioStore.getState().learningPhysics!.currentA).toBe(0);
    store.setLearningControl('pressed', true);
    expect(useStudioStore.getState().learningPhysics!.currentA).toBeCloseTo(0.05, 4);
    expect(useStudioStore.getState().learningPhysics!.outputV).toBe(5);
  });

  it('13–17. Digital Logic & MSI ICs: 74HCxx gates, 74HC74 rising-edge D-FF, 74HC90 BCD counter, CD4511 & CD4026', () => {
    // 13. Logic Gates: verify AND(1,1)=1, AND(1,0)=0, NAND(1,1)=0, XOR(1,1)=0, XOR(1,0)=1, NOT(1)=0
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 1, inputA: true, inputB: true }, null, 0.05).logicOutputHigh).toBe(true);
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 1, inputA: true, inputB: false }, null, 0.05).logicOutputHigh).toBe(false);
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 3, inputA: true, inputB: true }, null, 0.05).logicOutputHigh).toBe(false);
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 5, inputA: true, inputB: true }, null, 0.05).logicOutputHigh).toBe(false);
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 5, inputA: true, inputB: false }, null, 0.05).logicOutputHigh).toBe(true);
    expect(evaluateComponentLessonPhysics('logic-gates', { gateType: 0, inputA: true, inputB: false }, null, 0.05).logicOutputHigh).toBe(false);

    // 14. SN74HC74N D Flip-Flop: rising-edge latch, hold when CLK=0, async Preset & Clear overrides
    let ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: true, clockHigh: false, asyncMode: 0 }, null, 0.05);
    expect(ff.logicOutputHigh).toBe(false);
    ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: true, clockHigh: true, asyncMode: 0 }, ff, 0.05);
    expect(ff.logicOutputHigh).toBe(true); // Rising edge latched D=1
    ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: false, clockHigh: false, asyncMode: 0 }, ff, 0.05);
    expect(ff.logicOutputHigh).toBe(true); // Held state despite D=0 while CLK=0
    ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: false, clockHigh: true, asyncMode: 0 }, ff, 0.05);
    expect(ff.logicOutputHigh).toBe(false); // Next rising edge latched D=0
    ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: false, clockHigh: false, asyncMode: 1 }, ff, 0.05);
    expect(ff.logicOutputHigh).toBe(true); // Async Preset overrides
    ff = evaluateComponentLessonPhysics('flipflop-74hc74', { dataD: true, clockHigh: true, asyncMode: 2 }, ff, 0.05);
    expect(ff.logicOutputHigh).toBe(false); // Async Clear overrides

    // 15. SN74HC90N BCD Counter: mod-10 rollover, QA->CKB cut drops to ÷2, R0=0, R9=9
    expect(evaluateComponentLessonPhysics('counter-74hc90', { pulseCount: 15, qaToCkbWired: true, resetMode: 0 }, null, 0.05).digitValue).toBe(5);
    expect(evaluateComponentLessonPhysics('counter-74hc90', { pulseCount: 10, qaToCkbWired: true, resetMode: 0 }, null, 0.05).digitValue).toBe(0);
    expect(evaluateComponentLessonPhysics('counter-74hc90', { pulseCount: 7, qaToCkbWired: false, resetMode: 0 }, null, 0.05).digitValue).toBe(1);
    expect(evaluateComponentLessonPhysics('counter-74hc90', { pulseCount: 7, qaToCkbWired: true, resetMode: 1 }, null, 0.05).digitValue).toBe(0);
    expect(evaluateComponentLessonPhysics('counter-74hc90', { pulseCount: 2, qaToCkbWired: true, resetMode: 2 }, null, 0.05).digitValue).toBe(9);

    // 16. CD4511BE Decoder: digit 8 > digit 1 current, invalid BCD 12 auto-blanks, Lamp Test overrides blanking
    const d8 = evaluateComponentLessonPhysics('decoder-cd4511', { bcdValue: 8, lampTest: false, blanking: false }, null, 0.05);
    const d1 = evaluateComponentLessonPhysics('decoder-cd4511', { bcdValue: 1, lampTest: false, blanking: false }, null, 0.05);
    const d12 = evaluateComponentLessonPhysics('decoder-cd4511', { bcdValue: 12, lampTest: false, blanking: false }, null, 0.05);
    const lt = evaluateComponentLessonPhysics('decoder-cd4511', { bcdValue: 12, lampTest: true, blanking: true }, null, 0.05);
    expect(d8.currentA).toBeGreaterThan(d1.currentA * 2.5);
    expect(d12.digitValue).toBe(-1);
    expect(d12.ledBrightness).toBe(0);
    expect(lt.digitValue).toBe(8);
    expect(lt.ledBrightness).toBe(1);

    // 17. CD4026BE Decade Counter: Carry-Out HIGH for 0..4, LOW for 5..9, DE blanks segments
    expect(evaluateComponentLessonPhysics('counter-cd4026', { countVal: 4, displayEnable: true, clockInhibit: false }, null, 0.05).logicOutputHigh).toBe(true);
    expect(evaluateComponentLessonPhysics('counter-cd4026', { countVal: 5, displayEnable: true, clockInhibit: false }, null, 0.05).logicOutputHigh).toBe(false);
    const blanked4026 = evaluateComponentLessonPhysics('counter-cd4026', { countVal: 8, displayEnable: false, clockInhibit: false }, null, 0.05);
    expect(blanked4026.ledBrightness).toBe(0);
    expect(blanked4026.currentA).toBeLessThan(0.001);
  });

  it('18–25. Displays, RGB, Optical/Thermal Sensors, LM7805, 9V Battery, DIP/SPDT & FA-130 DC Motor physics', () => {
    // 18. 5161AS & BCD-4 7-Segment: safe modes stay cool, direct 5 V without resistors burns out!
    const segSafe = evaluateComponentLessonPhysics('seven-seg-5161as', { digit: 8, driveMode: 0, supplyV: 5 }, null, 0.05);
    const segBcd4 = evaluateComponentLessonPhysics('seven-seg-5161as', { digit: 8, driveMode: 1, supplyV: 5 }, null, 0.05);
    expect(segSafe.burnedOut).toBe(false);
    expect(segBcd4.burnedOut).toBe(false);
    let segDirect = evaluateComponentLessonPhysics('seven-seg-5161as', { digit: 8, driveMode: 2, supplyV: 5 }, null, 0.05);
    for (let i = 0; i < 20; i++) {
      segDirect = evaluateComponentLessonPhysics('seven-seg-5161as', { digit: 8, driveMode: 2, supplyV: 5 }, segDirect, 0.05);
    }
    expect(segDirect.burnedOut).toBe(true);

    // 19. RGB LED: additive hex blending & dual I-V curves
    const rgb = evaluateComponentLessonPhysics('rgb-led', { redPct: 100, greenPct: 100, bluePct: 0 }, null, 0.05);
    expect(rgb.rgbHex).toBe('#ffff00');
    expect(rgb.currentA).toBeGreaterThan(0.015);
    expect(rgb.chartPoints2?.length).toBeGreaterThan(10);

    // 20. GL5528 LDR: power-law resistance curve R(10)=10kΩ, R(100)≈2kΩ, R(1000)≈400Ω
    const ldr10 = evaluateComponentLessonPhysics('ldr-gl5528', { lux: 10, rFixedOhms: 10000 }, null, 0.05);
    const ldr100 = evaluateComponentLessonPhysics('ldr-gl5528', { lux: 100, rFixedOhms: 10000 }, null, 0.05);
    const ldr1000 = evaluateComponentLessonPhysics('ldr-gl5528', { lux: 1000, rFixedOhms: 10000 }, null, 0.05);
    expect(ldr10.resistanceOhms).toBeCloseTo(10000, -1);
    expect(ldr100.resistanceOhms).toBeGreaterThan(1800);
    expect(ldr100.resistanceOhms).toBeLessThan(2200);
    expect(ldr1000.resistanceOhms).toBeLessThan(450);
    expect(ldr1000.outputV).toBeGreaterThan(ldr10.outputV);

    // 21. MF52-103 NTC Thermistor: Steinhart-Hart / Beta curve
    const ntcCold = evaluateComponentLessonPhysics('ntc-mf52', { ambientTempC: -10, supplyV: 5 }, null, 0.05);
    const ntc25 = evaluateComponentLessonPhysics('ntc-mf52', { ambientTempC: 25, supplyV: 5 }, null, 0.05);
    const ntcHot = evaluateComponentLessonPhysics('ntc-mf52', { ambientTempC: 100, supplyV: 5 }, null, 0.05);
    expect(ntc25.resistanceOhms).toBeCloseTo(10000, -1);
    expect(ntcCold.resistanceOhms!).toBeGreaterThan(50000);
    expect(ntcHot.resistanceOhms!).toBeLessThan(800);
    expect(ntcHot.outputV).toBeGreaterThan(ntcCold.outputV);

    // 22. LM7805CT Linear Regulator: dropout below 7 V, +5.00 V regulated above 7 V, heavy overload burns out
    const regDrop = evaluateComponentLessonPhysics('reg-lm7805', { vinV: 5, loadMa: 200 }, null, 0.05);
    const regOk = evaluateComponentLessonPhysics('reg-lm7805', { vinV: 9, loadMa: 200 }, null, 0.05);
    expect(regDrop.outputV).toBeCloseTo(3.0, 1);
    expect(regOk.outputV).toBeCloseTo(5.0, 2);
    expect(regOk.efficiencyPct!).toBeGreaterThan(50);
    let regHot = evaluateComponentLessonPhysics('reg-lm7805', { vinV: 22, loadMa: 1200 }, null, 0.05);
    for (let i = 0; i < 40; i++) {
      regHot = evaluateComponentLessonPhysics('reg-lm7805', { vinV: 22, loadMa: 1200 }, regHot, 0.05);
    }
    expect(regHot.burnedOut).toBe(true);

    // 23. 6F22 9V Battery: terminal voltage sags under heavy load & low SoC
    const batLight = evaluateComponentLessonPhysics('battery-9v', { loadOhms: 200, socPct: 100 }, null, 0.05);
    const batHeavy = evaluateComponentLessonPhysics('battery-9v', { loadOhms: 5, socPct: 100 }, null, 0.05);
    const batLowSoc = evaluateComponentLessonPhysics('battery-9v', { loadOhms: 100, socPct: 20 }, null, 0.05);
    expect(batLight.voltageV).toBeGreaterThan(8.8);
    expect(batHeavy.voltageV).toBeLessThan(7.2);
    expect(batLowSoc.resistanceOhms!).toBeGreaterThan(batLight.resistanceOhms! * 3);

    // 24. SPDT Slide & 4-Bit DIP Switches
    const dip = evaluateComponentLessonPhysics('switches-spdt-dip', { dipNibble: 9, spdtPos: true, supplyV: 5 }, null, 0.05);
    expect(dip.digitValue).toBe(9);
    expect(dip.logicOutputHigh).toBe(true);

    // 25. FA-130 Brushed DC Motor: Back-EMF free-run, reverse polarity spin, stall current & thermal burnout
    const motFwd = evaluateComponentLessonPhysics('motor-dc', { voltageV: 6, mechLoadPct: 20 }, null, 0.05);
    const motRev = evaluateComponentLessonPhysics('motor-dc', { voltageV: -6, mechLoadPct: 20 }, null, 0.05);
    const motStall = evaluateComponentLessonPhysics('motor-dc', { voltageV: 6, mechLoadPct: 100 }, null, 0.05);
    expect(motFwd.rpm!).toBeGreaterThan(9000);
    expect(motFwd.backEmfV!).toBeGreaterThan(3.5);
    expect(motRev.rpm!).toBeLessThan(-9000);
    expect(motRev.flowDirection).toBe(-1);
    expect(motStall.rpm).toBe(0);
    expect(motStall.backEmfV).toBe(0);
    expect(motStall.currentA).toBeCloseTo(0.5, 2); // 6 V / 12 Ω = 500 mA stall!
    let motBurn = evaluateComponentLessonPhysics('motor-dc', { voltageV: 9, mechLoadPct: 100 }, null, 0.05);
    for (let i = 0; i < 45; i++) {
      motBurn = evaluateComponentLessonPhysics('motor-dc', { voltageV: 9, mechLoadPct: 100 }, motBurn, 0.05);
    }
    expect(motBurn.burnedOut).toBe(true);
  });

  it('26–32. Embedded MCUs, Ultrasonic, Environmental Sensors, RFID, LCD/OLED & Actuators physics', () => {
    // 26. Arduino Uno R3: PWM average voltage, 10-bit ADC & GPIO overload warning
    const uno = evaluateComponentLessonPhysics('arduino-uno', { pwmDutyPct: 50, adcInputV: 2.5, ioLoadMa: 15 }, null, 0.05);
    expect(uno.outputV).toBeCloseTo(2.5, 2);
    expect(uno.digitValue).toBe(512);
    expect(uno.statusTone).toBe('ok');
    const unoOver = evaluateComponentLessonPhysics('arduino-uno', { pwmDutyPct: 50, adcInputV: 2.5, ioLoadMa: 55 }, null, 0.05);
    expect(unoOver.statusTone).toBe('warn');

    // 27. ESP32 DevKit V1: Deep Sleep vs Wi-Fi TX power scaling & strict 3.3 V GPIO overvoltage burnout
    const espSleep = evaluateComponentLessonPhysics('esp32-devkit', { powerMode: 0, gpioInV: 3.3, pwmDutyPct: 50 }, null, 0.05);
    const espWifi = evaluateComponentLessonPhysics('esp32-devkit', { powerMode: 2, gpioInV: 3.3, pwmDutyPct: 50 }, null, 0.05);
    expect(espSleep.currentA).toBeLessThan(0.001);
    expect(espWifi.currentA).toBeCloseTo(0.24, 2);
    expect(espWifi.digitValue).toBe(4095);
    const espBurn = evaluateComponentLessonPhysics('esp32-devkit', { powerMode: 1, gpioInV: 5.0, pwmDutyPct: 50 }, null, 0.05);
    expect(espBurn.burnedOut).toBe(true);
    expect(espBurn.burnReason).toBe('overvoltage');

    // 28. HC-SR04 Ultrasonic: exact echoUs vs distance & ambient air temp shift
    const sr20 = evaluateComponentLessonPhysics('hcsr04', { distanceCm: 100, airTempC: 20 }, null, 0.05);
    const sr40 = evaluateComponentLessonPhysics('hcsr04', { distanceCm: 100, airTempC: 40 }, null, 0.05);
    expect(sr20.echoUs!).toBeGreaterThan(5750);
    expect(sr20.echoUs!).toBeLessThan(5900);
    expect(sr40.echoUs!).toBeLessThan(sr20.echoUs!); // Sound travels faster in warmer air

    // 29. Environmental Sensors (DHT22, PIR & Soil Moisture)
    const envDry = evaluateComponentLessonPhysics('dht22-soil-pir', { tempC: 26, moisturePct: 20, pirMotion: false }, null, 0.05);
    const envWet = evaluateComponentLessonPhysics('dht22-soil-pir', { tempC: 26, moisturePct: 80, pirMotion: false }, null, 0.05);
    const envPir = evaluateComponentLessonPhysics('dht22-soil-pir', { tempC: 26, moisturePct: 80, pirMotion: true }, null, 0.05);
    expect(envDry.outputV).toBeGreaterThan(envWet.outputV);
    expect(envDry.logicOutputHigh).toBe(true);
    expect(envWet.logicOutputHigh).toBe(false);
    expect(envPir.outputV).toBeCloseTo(3.3, 1);
    expect(envPir.logicOutputHigh).toBe(true);

    // 30. MFRC522 13.56 MHz RFID: in-range authorized read, out-of-range drop & 5 V overvoltage burnout
    const rfidNear = evaluateComponentLessonPhysics('rfid-rc522', { cardDistanceCm: 1.5, cardType: 1, supplyV: 3.3 }, null, 0.05);
    const rfidFar = evaluateComponentLessonPhysics('rfid-rc522', { cardDistanceCm: 7.0, cardType: 1, supplyV: 3.3 }, null, 0.05);
    const rfid5v = evaluateComponentLessonPhysics('rfid-rc522', { cardDistanceCm: 1.5, cardType: 1, supplyV: 5.0 }, null, 0.05);
    expect(rfidNear.logicOutputHigh).toBe(true);
    expect(rfidNear.outputV).toBe(0); // Active-LOW IRQ asserted
    expect(rfidFar.logicOutputHigh).toBe(false);
    expect(rfid5v.burnedOut).toBe(true);
    expect(rfid5v.burnReason).toBe('overvoltage');

    // 31. LCD 16×4 vs 0.96" I2C OLED: OLED current scales with lit pixels; LCD stays constant with backlight
    const oledDark = evaluateComponentLessonPhysics('lcd-oled-displays', { displayTech: 0, litPixelsPct: 5, backlightOn: true }, null, 0.05);
    const oledBright = evaluateComponentLessonPhysics('lcd-oled-displays', { displayTech: 0, litPixelsPct: 95, backlightOn: true }, null, 0.05);
    const lcdDark = evaluateComponentLessonPhysics('lcd-oled-displays', { displayTech: 1, litPixelsPct: 5, backlightOn: true }, null, 0.05);
    const lcdBright = evaluateComponentLessonPhysics('lcd-oled-displays', { displayTech: 1, litPixelsPct: 95, backlightOn: true }, null, 0.05);
    expect(oledBright.currentA).toBeGreaterThan(oledDark.currentA * 5);
    expect(lcdDark.currentA).toBeCloseTo(lcdBright.currentA, 4);

    // 32. Actuators: SG90 pulse-width angle mapping, 5 V Relay coil flux, Active 2.4 kHz Buzzer
    expect(evaluateComponentLessonPhysics('actuators-servo-relay-buzzer', { actuatorMode: 0, pulseWidthMs: 0.5, triggerActive: true }, null, 0.05).servoAngleDeg).toBeCloseTo(0, 1);
    expect(evaluateComponentLessonPhysics('actuators-servo-relay-buzzer', { actuatorMode: 0, pulseWidthMs: 1.5, triggerActive: true }, null, 0.05).servoAngleDeg).toBeCloseTo(90, 1);
    expect(evaluateComponentLessonPhysics('actuators-servo-relay-buzzer', { actuatorMode: 0, pulseWidthMs: 2.5, triggerActive: true }, null, 0.05).servoAngleDeg).toBeCloseTo(180, 1);
    const relayOn = evaluateComponentLessonPhysics('actuators-servo-relay-buzzer', { actuatorMode: 1, pulseWidthMs: 1.5, triggerActive: true }, null, 0.05);
    expect(relayOn.fluxIntensity).toBeGreaterThan(0.8);
    expect(relayOn.currentA).toBeCloseTo(5 / 70, 3);
    const buzOn = evaluateComponentLessonPhysics('actuators-servo-relay-buzzer', { actuatorMode: 2, pulseWidthMs: 1.5, triggerActive: true }, null, 0.05);
    expect(buzOn.currentA).toBeCloseTo(0.025, 4);
    expect(buzOn.chartPoints.length).toBeGreaterThan(20);
  });

  it('defines all 4 instrument tutorials with verified asset-manifest.json spotlightNodes & live demo presets', () => {
    expect(INSTRUMENT_TUTORIALS).toHaveLength(4);
    const manifestByFilename = new Map(
      Object.values(manifest.assets).map((a) => [a.filename, a])
    );

    const expectedCounts: Record<string, number> = {
      rigol: 6,
      psu: 5,
      'ac-source': 4,
      multimeter: 4,
    };

    for (const tut of INSTRUMENT_TUTORIALS) {
      expect(tut.steps).toHaveLength(expectedCounts[tut.id]);
      const filename = path.basename(tut.glbPath);
      const asset = manifestByFilename.get(filename);
      expect(asset, `Missing manifest asset for ${filename}`).toBeDefined();

      // Gather every known node name on this instrument from manifest
      const knownNodes = new Set<string>([...asset!.bodyNodeNames, ...asset!.leadNodeNames]);
      const inter = asset!.interactiveNodes as Record<string, unknown> | undefined;
      if (inter) {
        if (typeof inter.screenMeshName === 'string') knownNodes.add(inter.screenMeshName);
        for (const listKey of ['terminals', 'bncJackNodes', 'knobs', 'buttons', 'leds']) {
          const arr = inter[listKey];
          if (Array.isArray(arr)) {
            for (const entry of arr as Array<Record<string, unknown>>) {
              if (typeof entry.nodeName === 'string') knownNodes.add(entry.nodeName);
              if (typeof entry.meshNodeName === 'string') knownNodes.add(entry.meshNodeName);
              if (Array.isArray(entry.meshNodeNames)) {
                for (const mn of entry.meshNodeNames) {
                  if (typeof mn === 'string') knownNodes.add(mn);
                }
              }
            }
          }
        }
      }

      for (const step of tut.steps) {
        expect(step.titleFa.length).toBeGreaterThan(4);
        expect(step.titleEn.length).toBeGreaterThan(4);
        expect(step.bodyFa.length).toBeGreaterThan(15);
        expect(step.bodyEn.length).toBeGreaterThan(15);
        expect(step.spotlightNodes.length).toBeGreaterThanOrEqual(1);
        for (const node of step.spotlightNodes) {
          expect(knownNodes.has(node), `${tut.id}/${step.id}: unverified spotlightNode "${node}"`).toBe(true);
        }
      }
    }

    // Store navigation across instrument tutorials & step clamping
    const store = useStudioStore.getState();
    store.selectInstrumentTutorial('psu');
    expect(useStudioStore.getState().activeInstrumentTutorialId).toBe('psu');
    expect(useStudioStore.getState().activeInstrumentStepIdx).toBe(0);
    store.setInstrumentTutorialStep(3);
    expect(useStudioStore.getState().activeInstrumentStepIdx).toBe(3);
    store.setInstrumentTutorialStep(999);
    expect(useStudioStore.getState().activeInstrumentStepIdx).toBe(4);
    expect(getInstrumentTutorial('multimeter')?.steps).toHaveLength(4);
    expect(getComponentLesson('resistor')?.catalogId).toBe('res-1k');
  });

  it('preserves user workbench circuit 100% intact across enterLearningMode and exitLearningMode', () => {
    const store = useStudioStore.getState();
    // Build a real circuit on the workbench first
    store.autoBuildLab('lab-02-led-driver');
    const beforeMods = useStudioStore.getState().modules;
    const beforeInst = useStudioStore.getState().instruments;
    const beforeComps = useStudioStore.getState().components;
    const beforeWires = useStudioStore.getState().wires;
    const beforeLabId = useStudioStore.getState().activeLabId;

    // Enter Learning mode, inspect multiple components & instruments, burn a fuse, then exit
    store.enterLearningMode('components');
    expect(useStudioStore.getState().appMode).toBe('learning');

    const ids: LearningComponentId[] = ['resistor', 'mosfet', 'fuse'];
    for (const id of ids) {
      store.selectLearningComponent(id);
      store.setLearningCutaway(0.9);
      store.stepLearningPhysics(0.05);
    }
    store.setLearningTab('instruments');
    store.selectInstrumentTutorial('rigol');
    store.setInstrumentTutorialStep(4);

    store.exitLearningMode();
    const after = useStudioStore.getState();
    expect(after.appMode).toBe('workbench');
    expect(after.modules).toBe(beforeMods);
    expect(after.instruments).toBe(beforeInst);
    expect(after.components).toBe(beforeComps);
    expect(after.wires).toBe(beforeWires);
    expect(after.activeLabId).toBe(beforeLabId);
  });

  it('Phase 17: provides concise shortNameFa/En & 3-4 step guided demoSequence for all 32 lessons, maps every electronic catalog part via getLearningLessonIdForCatalogId, and supports lab return navigation', () => {
    const lessonIdSet = new Set(COMPONENT_LESSONS.map((l) => l.id));

    for (const lesson of COMPONENT_LESSONS) {
      // Concise 1-2 word hover short names
      expect(lesson.shortNameFa.trim().length, `${lesson.id} shortNameFa`).toBeGreaterThanOrEqual(2);
      expect(lesson.shortNameFa.length, `${lesson.id} shortNameFa too long`).toBeLessThanOrEqual(24);
      expect(lesson.shortNameEn.trim().length, `${lesson.id} shortNameEn`).toBeGreaterThanOrEqual(2);
      expect(lesson.shortNameEn.length, `${lesson.id} shortNameEn too long`).toBeLessThanOrEqual(20);
      expect(lesson.shortNameFa.includes('`') || lesson.shortNameFa.includes('**')).toBe(false);
      expect(lesson.shortNameEn.includes('`') || lesson.shortNameEn.includes('**')).toBe(false);

      // Step-by-step guided demo sequence (3-4 steps per lesson, valid control keys)
      expect(Array.isArray(lesson.demoSequence), `${lesson.id} missing demoSequence`).toBe(true);
      expect(lesson.demoSequence!.length, `${lesson.id} demoSequence count`).toBeGreaterThanOrEqual(3);
      expect(lesson.demoSequence!.length, `${lesson.id} demoSequence count`).toBeLessThanOrEqual(5);

      const ctrlMap = new Map(lesson.controls.map((c) => [c.key, c]));
      for (const step of lesson.demoSequence!) {
        expect(step.labelFa.trim().length).toBeGreaterThan(2);
        expect(step.labelEn.trim().length).toBeGreaterThan(2);
        expect(step.noteFa.trim().length).toBeGreaterThan(6);
        expect(step.noteEn.trim().length).toBeGreaterThan(6);
        expect(typeof step.outputLedOn).toBe('boolean');
        expect(step.outputLevel).toBeGreaterThanOrEqual(0);
        expect(step.outputLevel).toBeLessThanOrEqual(1);

        for (const txt of [step.labelFa, step.labelEn, step.noteFa, step.noteEn]) {
          expect(txt.includes('`'), `Backtick in ${lesson.id} demoSequence: ${txt}`).toBe(false);
          expect(txt.includes('**'), `Markdown ** in ${lesson.id} demoSequence: ${txt}`).toBe(false);
        }

        for (const [k, v] of Object.entries(step.inputs)) {
          const spec = ctrlMap.get(k);
          expect(spec, `${lesson.id} demoSequence references unknown control key "${k}"`).toBeDefined();
          if (spec!.kind === 'toggle') {
            expect(typeof v).toBe('boolean');
          } else {
            expect(typeof v).toBe('number');
            if (spec!.kind === 'slider' && spec!.min !== undefined && spec!.max !== undefined) {
              expect(v as number).toBeGreaterThanOrEqual(spec!.min);
              expect(v as number).toBeLessThanOrEqual(spec!.max);
            }
          }
        }
      }
    }

    // Logic gates demo sequence must cover all 4 truth-table states (00, 01, 10, 11)
    const logicLesson = getComponentLesson('logic-gates')!;
    expect(logicLesson.demoSequence).toHaveLength(4);
    expect(logicLesson.demoSequence!.map((s) => [s.inputs.inputA, s.inputs.inputB])).toEqual([
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]);

    // Catalog-to-lesson mapper covers EVERY electronic/IoT part in DEVICE_CATALOG (and returns null for non-electronic items)
    for (const dev of DEVICE_CATALOG) {
      const mapped = getLearningLessonIdForCatalogId(dev.id);
      if (dev.category === 'structure' || dev.category === 'instruments' || dev.category === 'scene-objects') {
        expect(mapped, `${dev.id} should map to null`).toBeNull();
      } else {
        expect(mapped, `Catalog part ${dev.id} missing lesson mapping`).not.toBeNull();
        expect(lessonIdSet.has(mapped!), `Catalog part ${dev.id} mapped to unknown lesson ${mapped}`).toBe(true);
      }
    }

    // Direct jump from Lab BOM part -> Learning Studio lesson with return-to-lab tracking
    const store = useStudioStore.getState();
    expect(store.openLessonForCatalogId('bb-830', 'lab-01-ohms-law')).toBe(false);
    expect(store.openLessonForCatalogId('reg-lm7805', 'lab-30-digital-clock-hhmmss')).toBe(true);

    const jumped = useStudioStore.getState();
    expect(jumped.appMode).toBe('learning');
    expect(jumped.learningTab).toBe('components');
    expect(jumped.activeLessonComponentId).toBe('reg-lm7805');
    expect(jumped.learningReturnToLabId).toBe('lab-30-digital-clock-hhmmss');
    expect(jumped.learningPhysics?.lessonId).toBe('reg-lm7805');

    useStudioStore.getState().setLearningReturnToLabId('lab-08-bridge-rectifier');
    expect(useStudioStore.getState().learningReturnToLabId).toBe('lab-08-bridge-rectifier');

    useStudioStore.getState().exitLearningMode();
    expect(useStudioStore.getState().appMode).toBe('workbench');
    expect(useStudioStore.getState().learningReturnToLabId).toBeNull();
  });

  it('Phase 28 Fix #4: accumulates slow thermal physics across 100 steps without sub-threshold stall while preserving steady-state reference identity', () => {
    const store = useStudioStore.getState();
    store.enterLearningMode('components');
    store.selectLearningComponent('resistor');

    const initial = useStudioStore.getState().learningPhysics!;
    const controls = { ...useStudioStore.getState().learningControls };
    expect(controls.voltageV).toBe(5);
    expect(controls.resistanceOhms).toBe(1000);

    // Direct ground-truth integration for 100 steps (5.0 s at 5V / 1kΩ = 25 mW)
    let direct = initial;
    for (let i = 0; i < 100; i++) {
      direct = evaluateComponentLessonPhysics('resistor', controls, direct, 0.05);
      useStudioStore.getState().stepLearningPhysics(0.05);
    }

    const stepped = useStudioStore.getState().learningPhysics!;
    // Must advance smoothly past the old 25.44°C Zeno stall and match ground truth within < 0.2°C
    expect(stepped.tempC).toBeGreaterThan(28.0);
    expect(Math.abs(stepped.tempC - direct.tempC)).toBeLessThan(0.2);

    // Once converged to true steady state, stepLearningPhysics matches direct integration & preserves reference identity
    let directSteady = direct;
    for (let i = 0; i < 600; i++) {
      directSteady = evaluateComponentLessonPhysics('resistor', controls, directSteady, 0.05);
      useStudioStore.getState().stepLearningPhysics(0.05);
    }
    const steadyRef = useStudioStore.getState().learningPhysics!;
    expect(Math.abs(steadyRef.tempC - directSteady.tempC)).toBeLessThan(0.1);
    expect(steadyRef.tempC).toBeGreaterThan(30.5);
    const nextRef = useStudioStore.getState().stepLearningPhysics(0.05);
    expect(nextRef).toBe(steadyRef);
    expect(useStudioStore.getState().learningPhysics).toBe(steadyRef);
  });
});
