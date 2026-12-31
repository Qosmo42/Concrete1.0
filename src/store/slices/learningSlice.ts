/**
 * CircuitLoft — Interactive 3D Learning Studio Slice (Phase 4 / Phase 17)
 *
 * Uses `learningBridge` + lightweight `catalogMapper` (zero static runtime import of
 * `componentLessons.ts` or `lessonPhysics.ts`) so Rollup keeps the entire `learning-studio`
 * chunk 100% lazy and unfetched on initial workbench boot!
 */

import { getLearningLessonIdForCatalogId } from '../../core/catalog';
import type { LearningControlValues, LessonPhysicsOutput } from '../../core/learning';
import { AMBIENT_TEMP_C } from '../../core/simulation';
import { getLearningRuntime } from '../helpers/learningBridge';
import type { StudioSliceCreator, StudioStoreState } from '../helpers/storeTypes';

export type LearningSlice = Pick<
  StudioStoreState,
  | 'appMode'
  | 'learningTab'
  | 'learningTrackTab'
  | 'activeLessonComponentId'
  | 'activeLessonPage'
  | 'activeSubModelCatalogId'
  | 'activeModuleTourStepIdx'
  | 'learningBoardXray'
  | 'learningReturnToLabId'
  | 'activeInstrumentTutorialId'
  | 'activeInstrumentStepIdx'
  | 'learningCutaway'
  | 'learningShowCallouts'
  | 'learningControls'
  | 'learningPhysics'
  | 'enterLearningMode'
  | 'exitLearningMode'
  | 'setLearningTab'
  | 'setLearningTrackTab'
  | 'selectLearningComponent'
  | 'setActiveLessonPage'
  | 'selectLearningSubModel'
  | 'setModuleTourStep'
  | 'setLearningBoardXray'
  | 'setLearningReturnToLabId'
  | 'openLessonForCatalogId'
  | 'setLearningCutaway'
  | 'toggleLearningCallouts'
  | 'setLearningControl'
  | 'applyLearningPresetControls'
  | 'stepLearningPhysics'
  | 'resetLearningBurnout'
  | 'selectInstrumentTutorial'
  | 'setInstrumentTutorialStep'
>;

export const createLearningSlice: StudioSliceCreator<LearningSlice> = (set, get) => {
  // Phase 28 Fix #4: Internal non-rendered physics integrator snapshot so sub-threshold
  // per-frame thermal/charge increments accumulate accurately across ticks while UI store
  // commits still throttle cleanly at steady state (zero unnecessary React re-renders).
  let integratedLearningPhysics: LessonPhysicsOutput | null = null;

  return {
  appMode: 'workbench',
  learningTab: 'components',
  learningTrackTab: 'analog',
  activeLessonComponentId: null,
  activeLessonPage: 1,
  activeSubModelCatalogId: null,
  activeModuleTourStepIdx: 0,
  learningBoardXray: 0,
  learningReturnToLabId: null,
  activeInstrumentTutorialId: 'rigol',
  activeInstrumentStepIdx: 0,
  learningCutaway: 0.85,
  learningShowCallouts: true,
  learningControls: {},
  learningPhysics: null,

  enterLearningMode: (tab, initialTrack) => {
    integratedLearningPhysics = get().learningPhysics;
    set((s) => {
      const nextTab = tab ?? s.learningTab;
      const nextTrack =
        initialTrack ??
        (nextTab === 'instruments'
          ? 'instruments'
          : s.learningTrackTab === 'instruments'
            ? 'analog'
            : s.learningTrackTab || 'analog');
      return {
        appMode: 'learning',
        learningTab: nextTrack === 'instruments' ? 'instruments' : 'components',
        learningTrackTab: nextTrack,
        pickModalOpen: false,
        labModalOpen: false,
        labSheetOpen: false,
        codeEditorOpen: false,
        schematicInstrumentView: 'none',
        pspicePlotterOpen: false,
      };
    });
  },

  exitLearningMode: () => {
    integratedLearningPhysics = null;
    set({
      appMode: 'workbench',
      learningReturnToLabId: null,
    });
  },

  setLearningTab: (learningTab) =>
    set((s) => ({
      learningTab,
      learningTrackTab:
        learningTab === 'instruments'
          ? 'instruments'
          : s.learningTrackTab === 'instruments'
            ? 'analog'
            : s.learningTrackTab,
    })),

  setLearningTrackTab: (trackTab) => {
    integratedLearningPhysics = null;
    set({
      learningTrackTab: trackTab,
      learningTab: trackTab === 'instruments' ? 'instruments' : 'components',
      activeLessonComponentId: null,
      activeLessonPage: 1,
      activeSubModelCatalogId: null,
      activeModuleTourStepIdx: 0,
      learningBoardXray: 0,
      learningControls: {},
      learningPhysics: null,
    });
  },

  setLearningReturnToLabId: (labId) => set({ learningReturnToLabId: labId }),

  openLessonForCatalogId: (catalogId, returnToLabId) => {
    const lessonId = getLearningLessonIdForCatalogId(catalogId);
    if (!lessonId) return false;

    const s = get();
    const nextReturnLab =
      returnToLabId !== undefined ? returnToLabId : s.learningReturnToLabId;

    integratedLearningPhysics = null;
    const rt = getLearningRuntime();
    const lessonMeta = rt?.getComponentLesson(lessonId);
    const preferredTrack =
      lessonMeta?.subTracks.find(
        (tr): tr is Exclude<StudioStoreState['learningTrackTab'], 'instruments'> =>
          tr === 'analog' || tr === 'digital' || tr === 'power' || tr === 'telecom' || tr === 'embedded'
      ) ?? 'analog';

    set({
      appMode: 'learning',
      learningTab: 'components',
      learningTrackTab: preferredTrack,
      activeLessonComponentId: lessonId,
      activeLessonPage: 1,
      activeSubModelCatalogId: catalogId,
      activeModuleTourStepIdx: 0,
      learningBoardXray: 0,
      learningReturnToLabId: nextReturnLab,
      learningCutaway: 0.85,
      pickModalOpen: false,
      labModalOpen: false,
      labSheetOpen: false,
      codeEditorOpen: false,
    });

    if (rt) {
      get().selectLearningComponent(lessonId, catalogId);
    } else {
      void import('../../core/learning').then(() => {
        const cur = get();
        if (cur.appMode === 'learning' && cur.activeLessonComponentId === lessonId) {
          cur.selectLearningComponent(lessonId, catalogId);
        }
      });
    }
    return true;
  },

  selectLearningComponent: (id, initialSubModelCatalogId = null) => {
    if (!id) {
      integratedLearningPhysics = null;
      set({
        activeLessonComponentId: null,
        activeLessonPage: 1,
        activeSubModelCatalogId: null,
        activeModuleTourStepIdx: 0,
        learningBoardXray: 0,
        learningControls: {},
        learningPhysics: null,
      });
      return;
    }
    const rt = getLearningRuntime();
    if (!rt) {
      integratedLearningPhysics = null;
      set({
        learningTab: 'components',
        activeLessonComponentId: id,
        activeLessonPage: 1,
        activeSubModelCatalogId: initialSubModelCatalogId,
        activeModuleTourStepIdx: 0,
        learningBoardXray: 0,
      });
      return;
    }
    const lesson = rt.getComponentLesson(id);
    if (!lesson) return;
    const defaults = rt.getDefaultControlsForLesson(lesson);
    const initialPhysics = rt.evaluateComponentLessonPhysics(lesson.id, defaults, null, 0.05);
    integratedLearningPhysics = initialPhysics;
    const curTrack = get().learningTrackTab;
    const resolvedTrack =
      curTrack !== 'instruments' && lesson.subTracks.includes(curTrack)
        ? curTrack
        : (lesson.subTracks.find(
            (tr): tr is Exclude<StudioStoreState['learningTrackTab'], 'instruments'> =>
              tr === 'analog' || tr === 'digital' || tr === 'power' || tr === 'telecom' || tr === 'embedded'
          ) ?? 'analog');
    set({
      learningTab: 'components',
      learningTrackTab: resolvedTrack,
      activeLessonComponentId: lesson.id,
      activeLessonPage: 1,
      activeSubModelCatalogId: initialSubModelCatalogId,
      activeModuleTourStepIdx: 0,
      learningBoardXray: 0,
      learningCutaway: 0.85,
      learningControls: defaults,
      learningPhysics: initialPhysics,
    });
  },

  setActiveLessonPage: (page) => set({ activeLessonPage: page }),

  selectLearningSubModel: (catalogId) => set({ activeSubModelCatalogId: catalogId }),

  setModuleTourStep: (stepIdx) =>
    set({ activeModuleTourStepIdx: Math.max(0, Math.floor(stepIdx)) }),

  setLearningBoardXray: (xray01) =>
    set({ learningBoardXray: Math.max(0, Math.min(1, Number.isFinite(xray01) ? xray01 : 0)) }),

  setLearningCutaway: (cutaway01) =>
    set({ learningCutaway: Math.max(0, Math.min(1, Number.isFinite(cutaway01) ? cutaway01 : 0.85)) }),

  toggleLearningCallouts: () =>
    set((s) => ({ learningShowCallouts: !s.learningShowCallouts })),

  setLearningControl: (key, value) => {
    const s = get();
    const id = s.activeLessonComponentId;
    const nextControls: LearningControlValues = { ...s.learningControls, [key]: value };
    const rt = getLearningRuntime();
    if (!id || !rt) {
      integratedLearningPhysics = null;
      set({ learningControls: nextControls });
      return;
    }
    const basePrev =
      s.learningPhysics &&
      s.learningPhysics.lessonId === id &&
      integratedLearningPhysics &&
      integratedLearningPhysics.lessonId === id
        ? integratedLearningPhysics
        : s.learningPhysics && s.learningPhysics.lessonId === id
          ? s.learningPhysics
          : null;
    const nextPhysics = rt.evaluateComponentLessonPhysics(id, nextControls, basePrev, 0.05);
    integratedLearningPhysics = nextPhysics;
    set({
      learningControls: nextControls,
      learningPhysics: nextPhysics,
    });
  },

  applyLearningPresetControls: (controls, boardXray) => {
    const s = get();
    const id = s.activeLessonComponentId;
    const nextControls: LearningControlValues = { ...s.learningControls, ...controls };
    const rt = getLearningRuntime();
    if (!id || !rt) {
      integratedLearningPhysics = null;
      set({
        learningControls: nextControls,
        ...(boardXray !== undefined ? { learningBoardXray: Math.max(0, Math.min(1, boardXray)) } : {}),
      });
      return;
    }
    const nextPhysics = rt.evaluateComponentLessonPhysics(id, nextControls, null, 0.05);
    integratedLearningPhysics = nextPhysics;
    set({
      learningControls: nextControls,
      learningPhysics: nextPhysics,
      ...(boardXray !== undefined ? { learningBoardXray: Math.max(0, Math.min(1, boardXray)) } : {}),
    });
  },

  stepLearningPhysics: (dtSec) => {
    const s = get();
    const id = s.activeLessonComponentId;
    const rt = getLearningRuntime();
    if (!id || !rt) return null;
    const integratorPrev =
      s.learningPhysics &&
      s.learningPhysics.lessonId === id &&
      integratedLearningPhysics &&
      integratedLearningPhysics.lessonId === id
        ? integratedLearningPhysics
        : s.learningPhysics && s.learningPhysics.lessonId === id
          ? s.learningPhysics
          : null;
    const next = rt.evaluateComponentLessonPhysics(id, s.learningControls, integratorPrev, dtSec);
    integratedLearningPhysics = next;
    const prev = s.learningPhysics;
    // Preserve store reference identity when cumulative change since last UI commit is below display thresholds
    if (
      prev &&
      prev.lessonId === next.lessonId &&
      prev.burnedOut === next.burnedOut &&
      prev.burnReason === next.burnReason &&
      prev.statusTone === next.statusTone &&
      prev.statusBadgeEn === next.statusBadgeEn &&
      Math.abs(prev.tempC - next.tempC) < 0.05 &&
      Math.abs(prev.voltageV - next.voltageV) < 1e-4 &&
      Math.abs(prev.currentA - next.currentA) < 1e-5 &&
      Math.abs(prev.chargeLevel - next.chargeLevel) < 0.002 &&
      Math.abs(prev.ledBrightness - next.ledBrightness) < 0.002 &&
      Math.abs(prev.fluxIntensity - next.fluxIntensity) < 0.002
    ) {
      return prev;
    }
    set({ learningPhysics: next });
    return next;
  },

  resetLearningBurnout: () => {
    const s = get();
    const id = s.activeLessonComponentId;
    const rt = getLearningRuntime();
    if (!id || !rt) return;
    const lesson = rt.getComponentLesson(id);
    if (!lesson) return;
    const safeDefaults = rt.getDefaultControlsForLesson(lesson);
    const freshPhysics = rt.evaluateComponentLessonPhysics(lesson.id, safeDefaults, null, 0.05);
    const restoredPhysics: LessonPhysicsOutput = {
      ...freshPhysics,
      tempC: AMBIENT_TEMP_C,
      burnedOut: false,
      burnReason: null,
    };
    integratedLearningPhysics = restoredPhysics;
    set({
      learningControls: safeDefaults,
      learningPhysics: restoredPhysics,
    });
  },

  selectInstrumentTutorial: (id) => {
    const rt = getLearningRuntime();
    const tut = rt?.getInstrumentTutorial(id);
    if (!tut) return;
    set({
      learningTab: 'instruments',
      activeInstrumentTutorialId: tut.id,
      activeInstrumentStepIdx: 0,
    });
  },

  setInstrumentTutorialStep: (stepIdx) => {
    const s = get();
    const rt = getLearningRuntime();
    const tut = rt?.getInstrumentTutorial(s.activeInstrumentTutorialId);
    const maxIdx = tut ? Math.max(0, tut.steps.length - 1) : 0;
    const clamped = Math.max(0, Math.min(maxIdx, Math.floor(stepIdx)));
    set({ activeInstrumentStepIdx: clamped });
  },
  };
};
