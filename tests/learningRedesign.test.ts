import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMPONENT_LESSONS,
  getCatalogDevice,
  getComponentLesson,
  getComponentLessonsBySubTrack,
  getLessonAdvancedGuide,
  getSubModelsForLesson,
  isGuidedTourLesson,
  LEARNING_TRACK_TABS,
  parseMathSegments,
  parseStudioUrlQuery,
  type LearningComponentId,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const LEARNING_VIEW_PATH = path.resolve(__dirname, '../src/ui/LearningStudioView.tsx');

const GUIDED_TOUR_IDS: readonly LearningComponentId[] = [
  'arduino-uno',
  'esp32-devkit',
  'lcd-oled-displays',
  'rfid-rc522',
];

describe('Phase 53 — Redesigned 3-Page 3D Learning Studio Foundation', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
    useStudioStore.setState({
      appMode: 'workbench',
      activeSubTrack: 'analog',
      learningTab: 'components',
      learningTrackTab: 'analog',
      activeLessonComponentId: null,
      activeLessonPage: 1,
      activeSubModelCatalogId: null,
      activeModuleTourStepIdx: 0,
      learningBoardXray: 0,
      learningControls: {},
      learningPhysics: null,
    });
  });

  it('defines exact 6 top track tabs in order (default analog) & supports standalone ?mode=learning deep-link', () => {
    expect(LEARNING_TRACK_TABS.map((t) => t.id)).toEqual([
      'analog',
      'digital',
      'power',
      'telecom',
      'embedded',
      'instruments',
    ]);
    expect(LEARNING_TRACK_TABS[5].separatorBefore).toBe(true);

    // Entering Learning Studio defaults to Analog & keeps workbench state intact
    const st = useStudioStore.getState();
    st.setActiveSubTrack('power');
    st.enterLearningMode('components');
    expect(useStudioStore.getState().appMode).toBe('learning');
    expect(useStudioStore.getState().learningTrackTab).toBe('analog');
    expect(useStudioStore.getState().activeSubTrack).toBe('power');

    // URL query parser supports standalone `/learning` & `?mode=learning&track=digital`
    const parsed = parseStudioUrlQuery('?mode=learning&track=digital&lang=fa&theme=dark');
    expect(parsed.initialViewMode).toBe('learning');
    expect(parsed.track).toBe('digital');
    expect(parsed.lang).toBe('fa');
    expect(parsed.theme).toBe('dark');
  });

  it('fixes gallery return cleanly via Back-to-Gallery, active-tab re-click & cross-track tab switching', () => {
    const st = useStudioStore.getState();
    st.enterLearningMode('components');
    st.selectLearningComponent('resistor');
    st.setActiveLessonPage(2);
    st.selectLearningSubModel('res-family-cement-5w');
    st.setLearningBoardXray(0.75);

    expect(useStudioStore.getState().activeLessonComponentId).toBe('resistor');
    expect(useStudioStore.getState().activeLessonPage).toBe(2);
    expect(useStudioStore.getState().activeSubModelCatalogId).toBe('res-family-cement-5w');

    // 1. Clicking the ALREADY ACTIVE track tab ('analog') MUST return to the 3D gallery table!
    st.setLearningTrackTab('analog');
    expect(useStudioStore.getState().activeLessonComponentId).toBeNull();
    expect(useStudioStore.getState().activeLessonPage).toBe(1);
    expect(useStudioStore.getState().activeSubModelCatalogId).toBeNull();
    expect(useStudioStore.getState().learningBoardXray).toBe(0);

    // 2. Back-to-Gallery button (`selectLearningComponent(null)`) returns cleanly from Page 3
    st.selectLearningComponent('ic-dip8');
    st.setActiveLessonPage(3);
    st.selectLearningComponent(null);
    expect(useStudioStore.getState().activeLessonComponentId).toBeNull();
    expect(useStudioStore.getState().activeLessonPage).toBe(1);

    // 3. Clicking another track tab ('digital') exits lesson & switches gallery without changing workbench activeSubTrack
    st.selectLearningComponent('mosfet');
    st.setLearningTrackTab('digital');
    expect(useStudioStore.getState().learningTrackTab).toBe('digital');
    expect(useStudioStore.getState().activeLessonComponentId).toBeNull();
    expect(useStudioStore.getState().activeSubTrack).toBe('analog');
    expect(getComponentLessonsBySubTrack('digital').some((l) => l.id === 'logic-gates')).toBe(true);
  });

  it('exposes real structural sub-models with verified GLBs, zero ideal/blank entries & track-prioritized ordering', () => {
    const multiVariantChecks: Array<[LearningComponentId, number]> = [
      ['resistor', 9],
      ['capacitor', 8],
      ['inductor', 8],
      ['transformer', 7],
      ['diode', 9],
      ['led', 6],
      ['bjt', 7],
      ['mosfet', 10],
      ['ic-dip8', 9],
      ['motor-dc', 5],
      ['logic-gates', 8],
      ['reg-lm7805', 4],
      ['potentiometer', 2],
      ['lcd-oled-displays', 2],
      ['dht22-soil-pir', 3],
      ['actuators-servo-relay-buzzer', 3],
    ];

    for (const [lessonId, minCount] of multiVariantChecks) {
      const models = getSubModelsForLesson(lessonId);
      expect(models.length, `${lessonId} sub-model count`).toBeGreaterThanOrEqual(minCount);
      for (const m of models) {
        const dev = getCatalogDevice(m.catalogId);
        expect(dev, `Unknown sub-model catalogId ${m.catalogId}`).toBeDefined();
        expect(dev!.datasheetKind, `Sub-model ${m.catalogId} must be real`).toBe('real');
        const glbAbs = path.join(MODELS_DIR, path.basename(m.glbPath));
        expect(fs.existsSync(glbAbs), `Missing GLB ${m.glbPath}`).toBe(true);
        expect(m.pointFa.length).toBeGreaterThan(10);
        expect(m.pointEn.length).toBeGreaterThan(10);
      }
    }

    // Track-aware prioritization: Telecom prioritizes RF variants at the front of the sub-model bar
    const telecomRes = getSubModelsForLesson('resistor', 'telecom');
    expect(telecomRes[0].primarySubTracks.includes('telecom')).toBe(true);

    const powerMot = getSubModelsForLesson('motor-dc', 'power');
    expect(powerMot.some((m) => m.catalogId === 'motor-bldc-fan-12v')).toBe(true);
    expect(powerMot.some((m) => m.catalogId === 'motor-stepper-28byj48')).toBe(true);
    expect(powerMot.some((m) => m.catalogId === 'motor-dc-tt-gearbox')).toBe(true);
  });

  it('assigns cinematic Guided Zoom Tours to Arduino/ESP32/OLED-LCD/RFID and Live Breadboard Labs to all 28 circuit lessons', () => {
    const guidedIds: LearningComponentId[] = [];
    const boardIds: LearningComponentId[] = [];

    for (const lesson of COMPONENT_LESSONS) {
      const guide = getLessonAdvancedGuide(lesson.id);
      expect(guide, `Missing advanced guide for ${lesson.id}`).toBeDefined();
      expect(guide.lessonId).toBe(lesson.id);

      if (guide.page2Mode === 'guided-tour') {
        guidedIds.push(lesson.id);
        expect(isGuidedTourLesson(lesson.id)).toBe(true);
        expect(guide.guidedTourSteps?.length).toBeGreaterThanOrEqual(4);
        for (const step of guide.guidedTourSteps!) {
          expect(step.badgeLtr.length).toBeGreaterThan(2);
          expect(step.titleFa.length).toBeGreaterThan(6);
          expect(step.titleEn.length).toBeGreaterThan(6);
          expect(step.bodyFa.length).toBeGreaterThan(15);
          expect(step.bodyEn.length).toBeGreaterThan(15);
          expect(step.focusLocal).toHaveLength(3);
          expect(step.cameraOffset).toHaveLength(3);
          expect(step.ringRadius).toBeGreaterThan(0.004);
        }
      } else {
        boardIds.push(lesson.id);
        expect(isGuidedTourLesson(lesson.id)).toBe(false);
        expect(guide.scenarios.length).toBeGreaterThanOrEqual(2);
      }

      // Verify EVERY scenario uses ONLY real control keys defined on the lesson
      const validKeys = new Set(lesson.controls.map((c) => c.key));
      for (const sc of guide.scenarios) {
        for (const k of Object.keys(sc.controls)) {
          expect(validKeys.has(k), `${lesson.id} scenario "${sc.id}" uses unknown key "${k}"`).toBe(true);
        }
      }
    }

    expect(guidedIds.sort()).toEqual([...GUIDED_TOUR_IDS].sort());
    expect(boardIds).toHaveLength(28);

    // Apply a live Page 2 scenario preset + board X-Ray through the store
    const st = useStudioStore.getState();
    st.selectLearningComponent('ic-dip8');
    st.setActiveLessonPage(2);
    const opampGuide = getLessonAdvancedGuide('ic-dip8');
    const clipPreset = opampGuide.scenarios.find((s) => s.id === 'clip')!;
    st.applyLearningPresetControls(clipPreset.controls, clipPreset.boardXray);
    expect(useStudioStore.getState().learningControls.vinV).toBe(3.0);
    expect(useStudioStore.getState().learningBoardXray).toBeCloseTo(0.8, 2);
    expect(Math.abs(useStudioStore.getState().learningPhysics?.outputV ?? 0)).toBeGreaterThan(9.5);
  });

  it('validates Page 3 datasheet parameters, strict KaTeX equations (zero raw markdown), calculators & quizzes for ALL 32 lessons', () => {
    for (const lesson of COMPONENT_LESSONS) {
      const guide = getLessonAdvancedGuide(lesson.id);
      expect(guide.pinout.length, `${lesson.id} pinout`).toBeGreaterThanOrEqual(1);
      expect(guide.applicationsFa.length, `${lesson.id} appsFa`).toBeGreaterThanOrEqual(3);
      expect(guide.applicationsEn.length, `${lesson.id} appsEn`).toBeGreaterThanOrEqual(3);
      expect(guide.datasheetParams.length, `${lesson.id} datasheetParams`).toBeGreaterThanOrEqual(4);
      expect(guide.comparisonColumns.length, `${lesson.id} comparisonColumns`).toBe(4);

      // Verify compact numerical calculator executes cleanly with default inputs
      const defaults: Record<string, number> = {};
      for (const inp of guide.calculator.inputs) {
        defaults[inp.key] = inp.defaultValue;
      }
      const calcOut = guide.calculator.compute(defaults);
      expect(calcOut.valueLtr.length, `${lesson.id} calc output`).toBeGreaterThan(1);
      expect(calcOut.valueLtr.includes('NaN'), `${lesson.id} calc NaN`).toBe(false);

      // Verify combined quiz count (lesson.quiz + guide.extraQuiz) >= 2 (targeting 3)
      const totalQuiz = (lesson.quiz?.length ?? 0) + (guide.extraQuiz?.length ?? 0);
      expect(totalQuiz, `${lesson.id} combined quiz count`).toBeGreaterThanOrEqual(2);

      // Collect every prose/formula string on Page 1/2/3 and validate ZERO backticks, ZERO **, STRICT KaTeX!
      const texts: string[] = [
        guide.page2CircuitTitleFa,
        guide.page2CircuitTitleEn,
        guide.page2CircuitDescFa,
        guide.page2CircuitDescEn,
        guide.calculator.titleFa,
        guide.calculator.titleEn,
        guide.calculator.formulaLtr,
        calcOut.noteFa,
        calcOut.noteEn,
        ...guide.datasheetParams.flatMap((p) => [
          p.symbolLtr,
          p.nameFa,
          p.nameEn,
          p.explanationFa,
          p.explanationEn,
          p.pitfallFa,
          p.pitfallEn,
          p.formulaLtr,
        ]),
        ...(guide.extraQuiz?.flatMap((q) => [
          q.questionFa,
          q.questionEn,
          ...q.optionsFa,
          ...q.optionsEn,
          q.explanationFa,
          q.explanationEn,
        ]) ?? []),
        ...(guide.guidedTourSteps?.flatMap((s) => [
          s.titleFa,
          s.titleEn,
          s.bodyFa,
          s.bodyEn,
          s.tipFa,
          s.tipEn,
        ]) ?? []),
      ];

      for (const txt of texts) {
        expect(txt.includes('`'), `Raw backtick in ${lesson.id}: ${txt}`).toBe(false);
        expect(txt.includes('**'), `Raw markdown ** in ${lesson.id}: ${txt}`).toBe(false);
        for (const seg of parseMathSegments(txt)) {
          if (seg.kind === 'text') {
            expect(seg.content.includes('$'), `Unparsed $ in ${lesson.id}: ${txt}`).toBe(false);
          } else {
            expect(
              () =>
                katex.renderToString(seg.content, {
                  displayMode: seg.kind === 'display-math',
                  throwOnError: true,
                  strict: 'error',
                }),
              `Strict KaTeX error in ${lesson.id}: ${seg.content}`
            ).not.toThrow();
          }
        }
      }
    }

    // Logic gates must include deep datasheet params (t_pd, Noise Margin, Dynamic Power, Fan-Out)
    const logicGuide = getLessonAdvancedGuide('logic-gates');
    const syms = logicGuide.datasheetParams.map((p) => p.id);
    expect(syms).toEqual(['log-tpd', 'log-nm', 'log-pdyn', 'log-fanout']);
  });

  it('removes legacy floating side inspector & bottom strip from LearningStudioView and pauses GPU on Page 3', () => {
    const src = fs.readFileSync(LEARNING_VIEW_PATH, 'utf-8');
    expect(src.includes('vc-learn-inspector')).toBe(false);
    expect(src.includes('vc-learn-bottom-strip')).toBe(false);
    expect(src.includes('learn-component-strip')).toBe(false);
    expect(src.includes('learn-back-to-gallery-btn')).toBe(true);
    expect(src.includes('learn-track-tabs')).toBe(true);
    expect(src.includes('learn-submodel-bar')).toBe(true);
    expect(src.includes('learn-page-switcher')).toBe(true);
    expect(src.includes('learn-page1-editorial')).toBe(true);
    expect(src.includes('engine.setRenderPaused(true)')).toBe(true);
  });
});
