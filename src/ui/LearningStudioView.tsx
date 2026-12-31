/**
 * CircuitLoft — Phase 53 Redesigned 3D Learning Studio View
 *
 * Foundation:
 * - Zero narrow floating side inspector overlay (replaced by clean 50/50 Page 1 split)
 * - Zero bottom component strip (replaced by top track gallery + top sub-model selector)
 * - 6 Top Track Tabs in clean order: Analog (default), Digital, Power, Telecom, Modules & MCU | Lab Instruments
 * - Always-accessible "Back to Gallery" button + Active-Tab-Click + Escape return to the 3D Gallery Table
 * - Top Structural Sub-Model Bar for multi-variant families (Resistors, Caps, Inductors, Motors, Op-Amps, etc.)
 * - Clean 3-Page Stage Architecture per component:
 *     Page 1: Clean 50% / 50% Split (3D X-Ray Anatomy Pane + Spacious Editorial Overview & Pinout)
 *     Page 2: Full-Screen 3D — Live Functional Mini-Breadboard Lab + Simultaneous X-Ray + Compact Glass Dock
 *             OR Cinematic Guided Zoom Tour for MCU/Complex Modules (Arduino Uno, ESP32, OLED/LCD, RFID RC522)
 *     Page 3: Full-Width Advanced Physics, Datasheet Parameters (KaTeX), Comparison Table, Calculator & 3-Q Quiz
 *             (3D WebGL engine paused at 0% GPU with ZERO context leaks!)
 * - Standalone-Ready for future dedicated `/learning` web portal routes.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  GraduationCap,
  Grid2x2,
  Layers,
  Lightbulb,
  Microscope,
  Monitor,
  Moon,
  Settings,
  Sun,
  Tag,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { getLabById } from '../core/labs';
import {
  getComponentLesson,
  getComponentLessonsBySubTrack,
  getInstrumentTutorial,
  getLessonAdvancedGuide,
  getLearningTrackTabSpec,
  getSubModelsForLesson,
  INSTRUMENT_TUTORIALS,
  LEARNING_TRACK_TABS,
  type InstrumentTutorialId,
  type LearningLessonPage,
  type LearningTrackTabId,
} from '../core/learning';
import {
  LearningEngine3D,
  type CalloutScreenPos,
  type GalleryHoverInfo,
} from '../engine3d/LearningEngine3D';
import type { EnginePerfStats, QualityMode } from '../engine3d/StudioEngine';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { LearningPage2BreadboardDock, LearningPage2TourDock } from './LearningPage2Dock';
import { LearningPage3Datasheet } from './LearningPage3Datasheet';
import { MathText } from './MathText';

export interface LearningStudioViewProps {
  qualityMode: QualityMode;
  onSetQualityMode: (mode: QualityMode) => void;
  /** Optional standalone deployment mode (e.g. future dedicated `/learning` web route) */
  standalone?: boolean;
  initialTrack?: LearningTrackTabId;
  onExitStandalone?: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityMode; label: string }> = [
  { id: 'auto', label: 'AUTO' },
  { id: 'performance', label: 'PERF' },
  { id: 'balanced', label: 'BAL' },
  { id: 'ultra', label: 'ULTRA' },
];

const LEARNING_QUIZ_STORAGE_KEY = 'voltcraft_learning_quiz_v1';

function loadLearningQuizAnswers(): Record<string, Record<number, number>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LEARNING_QUIZ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, Record<number, number>> = {};
    for (const [lessonId, answers] of Object.entries(parsed as Record<string, unknown>)) {
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) continue;
      const lessonMap: Record<number, number> = {};
      for (const [qKey, optVal] of Object.entries(answers as Record<string, unknown>)) {
        const qIdx = Number(qKey);
        if (
          Number.isInteger(qIdx) &&
          qIdx >= 0 &&
          typeof optVal === 'number' &&
          Number.isInteger(optVal) &&
          optVal >= 0
        ) {
          lessonMap[qIdx] = optVal;
        }
      }
      if (Object.keys(lessonMap).length > 0) clean[lessonId] = lessonMap;
    }
    return clean;
  } catch {
    return {};
  }
}

function saveLearningQuizAnswers(map: Record<string, Record<number, number>>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LEARNING_QUIZ_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function getInstrumentIcon(id: InstrumentTutorialId) {
  switch (id) {
    case 'rigol':
      return <Monitor size={14} style={{ color: '#38bdf8' }} />;
    case 'psu':
      return <Zap size={14} style={{ color: '#34d399' }} />;
    case 'ac-source':
      return <Activity size={14} style={{ color: '#818cf8' }} />;
    case 'multimeter':
      return <Gauge size={14} style={{ color: '#facc15' }} />;
  }
}

export const LearningStudioView: React.FC<LearningStudioViewProps> = ({
  qualityMode,
  onSetQualityMode,
  standalone = false,
  initialTrack,
  onExitStandalone,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const muted = useStudioStore((s) => s.muted);
  const learningTab = useStudioStore((s) => s.learningTab);
  const learningTrackTab = useStudioStore((s) => s.learningTrackTab);
  const activeLessonComponentId = useStudioStore((s) => s.activeLessonComponentId);
  const activeLessonPage = useStudioStore((s) => s.activeLessonPage);
  const activeSubModelCatalogId = useStudioStore((s) => s.activeSubModelCatalogId);
  const activeModuleTourStepIdx = useStudioStore((s) => s.activeModuleTourStepIdx);
  const learningBoardXray = useStudioStore((s) => s.learningBoardXray);
  const learningReturnToLabId = useStudioStore((s) => s.learningReturnToLabId);
  const activeInstrumentTutorialId = useStudioStore((s) => s.activeInstrumentTutorialId);
  const activeInstrumentStepIdx = useStudioStore((s) => s.activeInstrumentStepIdx);
  const learningCutaway = useStudioStore((s) => s.learningCutaway);
  const learningShowCallouts = useStudioStore((s) => s.learningShowCallouts);
  const learningControls = useStudioStore((s) => s.learningControls);
  const learningPhysics = useStudioStore((s) => s.learningPhysics);

  const exitLearningMode = useStudioStore((s) => s.exitLearningMode);
  const setLearningTrackTab = useStudioStore((s) => s.setLearningTrackTab);
  const selectLearningComponent = useStudioStore((s) => s.selectLearningComponent);
  const setActiveLessonPage = useStudioStore((s) => s.setActiveLessonPage);
  const selectLearningSubModel = useStudioStore((s) => s.selectLearningSubModel);
  const setModuleTourStep = useStudioStore((s) => s.setModuleTourStep);
  const setLearningBoardXray = useStudioStore((s) => s.setLearningBoardXray);
  const setLearningReturnToLabId = useStudioStore((s) => s.setLearningReturnToLabId);
  const openLabModal = useStudioStore((s) => s.openLabModal);
  const setLearningCutaway = useStudioStore((s) => s.setLearningCutaway);
  const toggleLearningCallouts = useStudioStore((s) => s.toggleLearningCallouts);
  const setLearningControl = useStudioStore((s) => s.setLearningControl);
  const applyLearningPresetControls = useStudioStore((s) => s.applyLearningPresetControls);
  const resetLearningBurnout = useStudioStore((s) => s.resetLearningBurnout);
  const selectInstrumentTutorial = useStudioStore((s) => s.selectInstrumentTutorial);
  const setInstrumentTutorialStep = useStudioStore((s) => s.setInstrumentTutorialStep);
  const setTheme = useStudioStore((s) => s.setTheme);
  const setMuted = useStudioStore((s) => s.setMuted);
  const setLang = useStudioStore((s) => s.setLang);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LearningEngine3D | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);

  const [hoveredGallery, setHoveredGallery] = useState<GalleryHoverInfo | null>(null);
  const [calloutPositions, setCalloutPositions] = useState<CalloutScreenPos[]>([]);
  const [perfStats, setPerfStats] = useState<EnginePerfStats | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, Record<number, number>>>(() =>
    loadLearningQuizAnswers()
  );
  const [paneSize, setPaneSize] = useState<{ w: number; h: number }>({ w: 720, h: 640 });

  // Apply optional standalone initialTrack once on mount
  useEffect(() => {
    if (initialTrack) {
      useStudioStore.getState().setLearningTrackTab(initialTrack);
    }
  }, [initialTrack]);

  // Mount SINGLE persistent LearningEngine3D WebGL2 context (ZERO context leaks across Pages 1/2/3!)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const engine = new LearningEngine3D({
      onHoverGalleryLesson: (info) => setHoveredGallery(info),
      onCalloutScreenPositions: (callouts) => setCalloutPositions(callouts),
      onPerfStats: (stats) => {
        setPerfStats(stats);
        onSetQualityMode(stats.qualityMode);
      },
    });
    engineRef.current = engine;
    engine.mount(host);
    engine.setQualityMode(qualityMode);
    setPerfStats(engine.getPerfStats());

    const ro = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        setPaneSize({ w: host.clientWidth, h: host.clientHeight });
      }
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      engine.dispose();
      engineRef.current = null;
      setHoveredGallery(null);
      setCalloutPositions([]);
      setPerfStats(null);
    };
    // Mount once for the entire LearningStudioView lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setQualityMode(qualityMode);
    setPerfStats(engine.getPerfStats());
  }, [qualityMode]);

  // Close settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (settingsRef.current?.contains(target) || settingsBtnRef.current?.contains(target)) {
        return;
      }
      setSettingsOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [settingsOpen]);

  const isFa = lang === 'fa';
  const t = getTranslations(lang);

  const trackTabSpec = useMemo(() => getLearningTrackTabSpec(learningTrackTab), [learningTrackTab]);
  const galleryTrackKey = learningTrackTab === 'instruments' ? 'analog' : learningTrackTab;
  const trackLessons = useMemo(
    () => getComponentLessonsBySubTrack(galleryTrackKey),
    [galleryTrackKey]
  );

  const activeLesson = useMemo(
    () => (activeLessonComponentId ? getComponentLesson(activeLessonComponentId) : undefined),
    [activeLessonComponentId]
  );
  const activeGuide = useMemo(
    () => (activeLesson ? getLessonAdvancedGuide(activeLesson.id) : undefined),
    [activeLesson]
  );
  const subModels = useMemo(
    () => (activeLesson ? getSubModelsForLesson(activeLesson.id, learningTrackTab) : []),
    [activeLesson, learningTrackTab]
  );
  const activeSubModel = useMemo(() => {
    if (!subModels.length) return null;
    if (!activeSubModelCatalogId) return subModels[0];
    return subModels.find((m) => m.catalogId === activeSubModelCatalogId) ?? subModels[0];
  }, [subModels, activeSubModelCatalogId]);

  const isInstrumentsMode = learningTrackTab === 'instruments' || learningTab === 'instruments';
  const isGalleryMode = !isInstrumentsMode && !activeLesson;
  const isLessonMode = !isInstrumentsMode && Boolean(activeLesson && activeGuide);
  const isPage1 = isLessonMode && activeLessonPage === 1;
  const isPage2 = isLessonMode && activeLessonPage === 2;
  const isPage3 = isLessonMode && activeLessonPage === 3;
  const isPage2GuidedTour = isPage2 && activeGuide?.page2Mode === 'guided-tour';
  const isPage2Breadboard = isPage2 && activeGuide?.page2Mode === 'breadboard';

  // Sync LearningEngine3D mode & 0%-GPU pause cleanly on Page 1 / Page 2 / Page 3
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isPage3) {
      engine.setRenderPaused(true);
      return;
    }

    engine.setRenderPaused(false);

    if (isLessonMode && activeLesson && activeGuide) {
      if (activeLessonPage === 2) {
        if (activeGuide.page2Mode === 'guided-tour') {
          const steps = activeGuide.guidedTourSteps ?? [];
          const step = steps[Math.min(activeModuleTourStepIdx, Math.max(0, steps.length - 1))] ?? null;
          engine.setLessonStepMode('module-tour', undefined, step);
        } else {
          engine.setLessonStepMode('board-demo');
        }
      } else {
        engine.setLessonStepMode('anatomy');
      }
    } else {
      engine.setLessonStepMode('anatomy');
    }
  }, [isLessonMode, isPage3, activeLesson, activeGuide, activeLessonPage, activeModuleTourStepIdx, activeSubModelCatalogId]);

  // Keyboard navigation: Escape ALWAYS returns cleanly from Lesson -> 3D Gallery; Arrows step tours!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        const s = useStudioStore.getState();
        if (s.learningTrackTab !== 'instruments' && s.activeLessonComponentId !== null) {
          s.selectLearningComponent(null);
        } else if (standalone && onExitStandalone) {
          onExitStandalone();
        } else {
          s.exitLearningMode();
        }
        return;
      }

      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const delta = isFa ? (e.key === 'ArrowLeft' ? 1 : -1) : e.key === 'ArrowRight' ? 1 : -1;

      if (isInstrumentsMode) {
        const s = useStudioStore.getState();
        const tut = getInstrumentTutorial(s.activeInstrumentTutorialId);
        if (!tut) return;
        const next = Math.max(0, Math.min(tut.steps.length - 1, s.activeInstrumentStepIdx + delta));
        if (next !== s.activeInstrumentStepIdx) {
          e.preventDefault();
          s.setInstrumentTutorialStep(next);
        }
      } else if (isPage2GuidedTour && activeGuide?.guidedTourSteps?.length) {
        const len = activeGuide.guidedTourSteps.length;
        const s = useStudioStore.getState();
        const next = Math.max(0, Math.min(len - 1, s.activeModuleTourStepIdx + delta));
        if (next !== s.activeModuleTourStepIdx) {
          e.preventDefault();
          s.setModuleTourStep(next);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, isInstrumentsMode, isPage2GuidedTour, activeGuide, isFa, standalone, onExitStandalone]);

  const handleQualityClick = useCallback(
    (mode: QualityMode) => {
      onSetQualityMode(mode);
      const engine = engineRef.current;
      if (engine) {
        engine.setQualityMode(mode);
        setPerfStats(engine.getPerfStats());
      }
    },
    [onSetQualityMode]
  );

  const handleExit = useCallback(() => {
    if (standalone && onExitStandalone) onExitStandalone();
    else exitLearningMode();
  }, [standalone, onExitStandalone, exitLearningMode]);

  const returnToLab = useMemo(
    () => (learningReturnToLabId ? getLabById(learningReturnToLabId) ?? null : null),
    [learningReturnToLabId]
  );

  const handleReturnToLab = useCallback(() => {
    if (!learningReturnToLabId) return;
    const targetLabId = learningReturnToLabId;
    exitLearningMode();
    setLearningReturnToLabId(targetLabId);
    openLabModal();
  }, [learningReturnToLabId, exitLearningMode, setLearningReturnToLabId, openLabModal]);

  const handleQuizSelect = useCallback((lessonId: string, qIdx: number, optIdx: number) => {
    setQuizAnswers((prev) => {
      const lessonMap = prev[lessonId] ?? {};
      if (lessonMap[qIdx] !== undefined) return prev;
      const next = { ...prev, [lessonId]: { ...lessonMap, [qIdx]: optIdx } };
      saveLearningQuizAnswers(next);
      return next;
    });
  }, []);

  const handleQuizReset = useCallback((lessonId: string) => {
    setQuizAnswers((prev) => {
      if (!prev[lessonId]) return prev;
      const next = { ...prev };
      delete next[lessonId];
      saveLearningQuizAnswers(next);
      return next;
    });
  }, []);

  const handleSelectSubModelAndInspect3D = useCallback(
    (catalogId: string) => {
      selectLearningSubModel(catalogId);
      setActiveLessonPage(1);
    },
    [selectLearningSubModel, setActiveLessonPage]
  );

  // Clamp 3D anatomy callout tags cleanly inside Page 1's dedicated 3D pane
  const resolvedCallouts = useMemo(() => {
    if (!isPage1 || !activeLesson || !learningShowCallouts) return [];
    const minX = 96;
    const maxX = Math.max(minX, paneSize.w - 96);
    const minY = 44;
    const maxY = Math.max(minY, paneSize.h - 76);

    const items = calloutPositions
      .filter((p) => p.visible)
      .map((pos) => {
        const callout = activeLesson.anatomyCallouts.find((c) => c.id === pos.id);
        if (!callout) return null;
        return {
          pos,
          callout,
          cx: Math.max(minX, Math.min(maxX, pos.x)),
          cy: Math.max(minY, Math.min(maxY, pos.y)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    items.sort((a, b) => a.cy - b.cy);
    for (let i = 1; i < items.length; i++) {
      for (let j = 0; j < i; j++) {
        if (Math.abs(items[i].cx - items[j].cx) < 175 && items[i].cy - items[j].cy < 54) {
          items[i].cy = Math.min(maxY, items[j].cy + 54);
        }
      }
    }
    return items;
  }, [isPage1, activeLesson, learningShowCallouts, calloutPositions, paneSize]);

  const activeTutorial = useMemo(
    () => getInstrumentTutorial(activeInstrumentTutorialId) ?? INSTRUMENT_TUTORIALS[0],
    [activeInstrumentTutorialId]
  );
  const activeInstStep =
    activeTutorial.steps[Math.min(activeInstrumentStepIdx, activeTutorial.steps.length - 1)] ??
    activeTutorial.steps[0];

  const hoveredLessonObj = hoveredGallery ? getComponentLesson(hoveredGallery.id) : undefined;

  return (
    <div className="vc-learn-shell-v2" data-testid="learning-studio-view">
      {/* ==================== TOP HEADER BAR (6 TRACK TABS + GALLERY RETURN) ==================== */}
      <header className="vc-learn-topbar-v2" role="banner">
        {/* Start: Exit to Workbench + Always-Accessible Return to Gallery */}
        <div className="vc-topbar-group" style={{ flexShrink: 0 }}>
          {(!standalone || onExitStandalone) && (
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 31, paddingInline: 11, fontSize: 11.5 }}
              onClick={handleExit}
              data-testid="learn-back-btn"
            >
              {isFa ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
              <span>{t.learnBackToWorkbench}</span>
            </button>
          )}

          {isLessonMode && (
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 31, paddingInline: 12, fontSize: 11.5 }}
              onClick={() => selectLearningComponent(null)}
              data-testid="learn-back-to-gallery-btn"
            >
              <Grid2x2 size={14} />
              <span>{isFa ? 'بازگشت به میز قطعات' : 'Back to Gallery'}</span>
            </button>
          )}

          {returnToLab && (
            <button
              type="button"
              className="vc-btn vc-btn-autobuild"
              style={{ height: 31, paddingInline: 10, fontSize: 11 }}
              onClick={handleReturnToLab}
              data-testid="learn-return-to-lab-btn"
            >
              <GraduationCap size={13} />
              <span>
                {isFa
                  ? `بازگشت به آزمایش #${String(returnToLab.number).padStart(2, '0')}`
                  : `Back to Lab #${String(returnToLab.number).padStart(2, '0')}`}
              </span>
            </button>
          )}
        </div>

        {/* Center: Exact 6 Top Navigation Tabs (Clicking ANY track tab returns cleanly to its Gallery!) */}
        <nav className="vc-learn-track-tabs" role="tablist" aria-label="Learning Track Tabs" data-testid="learn-track-tabs">
          {LEARNING_TRACK_TABS.map((tabSpec) => {
            const active = learningTrackTab === tabSpec.id;
            return (
              <React.Fragment key={tabSpec.id}>
                {tabSpec.separatorBefore && <span className="vc-learn-tab-sep" aria-hidden="true" />}
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`vc-learn-track-tab ${active ? 'active' : ''}`}
                  style={
                    active
                      ? ({ '--track-accent': tabSpec.accentHex } as React.CSSProperties)
                      : undefined
                  }
                  onClick={() => setLearningTrackTab(tabSpec.id)}
                  data-testid={`learn-track-tab-${tabSpec.id}`}
                >
                  {tabSpec.id === 'instruments' ? (
                    <Monitor size={13} style={{ color: active ? tabSpec.accentHex : undefined }} />
                  ) : (
                    <span
                      className="vc-learn-track-dot"
                      style={{ backgroundColor: tabSpec.accentHex }}
                    />
                  )}
                  <span>{isFa ? tabSpec.labelFa : tabSpec.labelEn}</span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {/* End: Compact FPS + Settings */}
        <div className="vc-topbar-group" style={{ flexShrink: 0 }}>
          {perfStats && !isPage3 && (
            <button
              type="button"
              dir="ltr"
              className={`vc-fps-pill eng-ltr ${
                perfStats.isIdle || perfStats.fps >= 48
                  ? 'fps-good'
                  : perfStats.fps >= 28
                    ? 'fps-warn'
                    : 'fps-low'
              }`}
              style={{ height: 29 }}
              onClick={() => setSettingsOpen((v) => !v)}
              data-testid="learn-fps-pill"
            >
              <span className="vc-fps-dot" />
              <span className="vc-fps-val">{Math.round(perfStats.fps)} FPS</span>
            </button>
          )}
          <button
            ref={settingsBtnRef}
            type="button"
            className={`vc-btn vc-btn-surface ${settingsOpen ? 'vc-btn-active' : ''}`}
            style={{ height: 29, paddingInline: 8 }}
            onClick={() => setSettingsOpen((v) => !v)}
            title={t.settingsTitle}
            aria-label={t.settingsTitle}
            data-testid="learn-settings-btn"
          >
            <Settings size={14} />
          </button>
        </div>
      </header>

      {/* SETTINGS POPOVER */}
      {settingsOpen && (
        <div
          ref={settingsRef}
          className="vc-settings-popover vc-learn-settings-pop"
          role="dialog"
          aria-label={t.settingsTitle}
          data-testid="learn-settings-popover"
        >
          <div className="vc-settings-header">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Settings size={14} style={{ color: 'var(--accent)' }} />
              {t.settingsTitle}
            </span>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => setSettingsOpen(false)}
              aria-label="Close"
            >
              <X size={13} />
            </button>
          </div>

          <div className="vc-settings-row">
            <span className="vc-settings-label">{t.settingsTheme}</span>
            <div className="vc-seg" style={{ width: '100%' }}>
              <button
                type="button"
                className={`vc-seg-btn ${theme === 'dark' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setTheme('dark')}
              >
                <Moon size={12} />
                <span>{t.themeDark}</span>
              </button>
              <button
                type="button"
                className={`vc-seg-btn ${theme === 'light' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setTheme('light')}
              >
                <Sun size={12} />
                <span>{t.themeLight}</span>
              </button>
            </div>
          </div>

          <div className="vc-settings-row">
            <span className="vc-settings-label">{t.settingsSound}</span>
            <div className="vc-seg" style={{ width: '100%' }}>
              <button
                type="button"
                className={`vc-seg-btn ${!muted ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMuted(false)}
              >
                <Volume2 size={12} />
                <span>{t.unmuteAudio}</span>
              </button>
              <button
                type="button"
                className={`vc-seg-btn ${muted ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMuted(true)}
              >
                <VolumeX size={12} />
                <span>{t.muteAudio}</span>
              </button>
            </div>
          </div>

          <div className="vc-settings-row">
            <span className="vc-settings-label">{t.settingsLanguage}</span>
            <div className="vc-seg" style={{ width: '100%' }}>
              <button
                type="button"
                className={`vc-seg-btn ${lang === 'fa' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setLang('fa')}
              >
                <Globe size={12} />
                <span>فارسی (FA)</span>
              </button>
              <button
                type="button"
                className={`vc-seg-btn ${lang === 'en' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setLang('en')}
              >
                <Globe size={12} />
                <span className="eng-ltr">English (EN)</span>
              </button>
            </div>
          </div>

          <div className="vc-settings-row">
            <span className="vc-settings-label">{t.settingsQuality}</span>
            <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${qualityMode === q.id ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center', fontSize: 10.5 }}
                  onClick={() => handleQualityClick(q.id)}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== LESSON SUB-HEADER: TOP SUB-MODEL BAR + 3-PAGE SWITCHER ==================== */}
      {isLessonMode && activeLesson && activeGuide && (
        <div className="vc-learn-lesson-subheaders">
          {/* Top Structural Sub-Model Selector Bar (only when family has >= 2 structural variants) */}
          {subModels.length >= 2 && (
            <div className="vc-learn-submodel-bar" data-testid="learn-submodel-bar">
              <div className="vc-learn-submodel-prompt">
                <Layers size={13} style={{ color: activeLesson.accentHex, flexShrink: 0 }} />
                <span>
                  {isFa
                    ? 'کدام مدل از این خانواده را می‌خواهید بررسی کنید؟'
                    : 'Choose a structural variant in this family:'}
                </span>
              </div>
              <div className="vc-learn-submodel-strip vc-scroll" role="tablist">
                {subModels.map((item) => {
                  const isSel = (activeSubModel?.catalogId ?? subModels[0].catalogId) === item.catalogId;
                  return (
                    <button
                      key={item.catalogId}
                      type="button"
                      role="tab"
                      aria-selected={isSel}
                      className={`vc-learn-submodel-card ${isSel ? 'active' : ''}`}
                      onClick={() => selectLearningSubModel(item.catalogId)}
                      title={isFa ? item.pointFa : item.pointEn}
                      data-testid={`learn-submodel-${item.catalogId}`}
                    >
                      <span className="vc-learn-submodel-code eng-ltr">{item.partNumber}</span>
                      <span className="vc-learn-submodel-name">
                        {isFa ? item.shortLabelFa : item.shortLabelEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clean 3-Page Stage Switcher */}
          <div className="vc-learn-page-bar" role="tablist" aria-label="3-Page Lesson Stages" data-testid="learn-page-switcher">
            {(
              [
                {
                  page: 1 as LearningLessonPage,
                  icon: <Microscope size={14} />,
                  labelFa: 'صفحه ۱: معرفی و کالبدشکافی',
                  labelEn: 'Page 1: Overview & X-Ray',
                },
                {
                  page: 2 as LearningLessonPage,
                  icon: activeGuide.page2Mode === 'guided-tour' ? <Compass size={14} /> : <Zap size={14} />,
                  labelFa:
                    activeGuide.page2Mode === 'guided-tour'
                      ? 'صفحه ۲: تور زوم اجزای برد'
                      : 'صفحه ۲: آزمایش زنده روی بردبورد',
                  labelEn:
                    activeGuide.page2Mode === 'guided-tour'
                      ? 'Page 2: Board Zoom Tour'
                      : 'Page 2: Live Breadboard Lab',
                },
                {
                  page: 3 as LearningLessonPage,
                  icon: <BookOpen size={14} />,
                  labelFa: 'صفحه ۳: آموزش پیشرفته و دیتاشیت',
                  labelEn: 'Page 3: Advanced Physics & Datasheet',
                },
              ] as const
            ).map((tab) => {
              const active = activeLessonPage === tab.page;
              return (
                <button
                  key={tab.page}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`vc-learn-page-tab ${active ? 'active' : ''}`}
                  onClick={() => setActiveLessonPage(tab.page)}
                  data-testid={`learn-page-tab-${tab.page}`}
                >
                  {tab.icon}
                  <span>{isFa ? tab.labelFa : tab.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== MAIN STAGE BODY (SINGLE PERSISTENT 3D CANVAS) ==================== */}
      <main className={`vc-learn-stage-v2 ${isPage1 ? 'mode-split-p1' : ''}`}>
        {/* PERSISTENT 3D VIEWPORT PANE (52% on Page 1, 100% on Gallery / Page 2 / Instruments, paused & hidden on Page 3) */}
        <section
          className={`vc-learn-viewport-pane ${isPage3 ? 'hidden-p3' : ''}`}
          aria-label="3D Interactive Stage"
        >
          <div ref={hostRef} className="vc-learn-canvas-host" data-testid="learning-viewport" />

          {/* GALLERY MODE OVERLAY: Clean minimal top banner + pedestal hover pill */}
          {isGalleryMode && (
            <>
              <div className="vc-learn-gallery-banner" data-testid="learn-gallery-banner">
                <span
                  className="vc-learn-track-dot"
                  style={{ backgroundColor: trackTabSpec.accentHex, width: 9, height: 9 }}
                />
                <strong>{isFa ? trackTabSpec.labelFa : trackTabSpec.labelEn}</strong>
                <span className="vc-badge" style={{ fontSize: 10.5 }}>
                  <span className="eng-ltr-inline">{trackLessons.length}</span>{' '}
                  {isFa ? 'خانواده' : trackLessons.length === 1 ? 'family' : 'families'}
                </span>
                <span className="vc-learn-gallery-banner-sub">
                  {isFa
                    ? 'برای ورود به آموزش ۳صفحه‌ای، روی هر قطعه روی میز کلیک کنید'
                    : 'Click any component on the 3D gallery table to open its 3-page lesson'}
                </span>
              </div>

              {hoveredGallery && hoveredLessonObj && (
                <div
                  className="vc-learn-pedestal-hover-pill"
                  style={{
                    left: hoveredGallery.x,
                    top: hoveredGallery.y,
                  }}
                  data-testid={`learn-gallery-hover-${hoveredLessonObj.id}`}
                >
                  <span
                    className="vc-learn-pedestal-dot"
                    style={{ backgroundColor: hoveredLessonObj.accentHex }}
                  />
                  <span>{isFa ? hoveredLessonObj.shortNameFa : hoveredLessonObj.shortNameEn}</span>
                </div>
              )}
            </>
          )}

          {/* PAGE 1 3D PANE OVERLAY: Projected Callouts + Minimal X-Ray Toolbar ONLY */}
          {isPage1 && activeLesson && (
            <>
              <div className="vc-learn-projected-layer" aria-hidden="true">
                {resolvedCallouts.map(({ callout, cx, cy }) => (
                  <div
                    key={callout.id}
                    className="vc-learn-callout-tag"
                    style={{
                      left: cx,
                      top: cy,
                      borderColor: `${callout.colorHex}88`,
                    }}
                  >
                    <div className="vc-learn-callout-title" style={{ color: callout.colorHex }}>
                      <MathText text={isFa ? callout.materialFa : callout.materialEn} />
                    </div>
                    <div className="vc-learn-callout-desc">
                      <MathText text={isFa ? callout.descFa : callout.descEn} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="vc-learn-p1-3d-toolbar" data-testid="learn-p1-xray-bar">
                <label className="vc-learn-p1-xray-slider">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700 }}>
                    <Eye size={13} style={{ color: '#38bdf8' }} />
                    <span>{isFa ? 'کالبدشکافی X-Ray' : 'X-Ray Cutaway'}</span>
                  </span>
                  <input
                    type="range"
                    className="vc-learn-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={learningCutaway}
                    onChange={(e) => setLearningCutaway(Number(e.target.value))}
                    style={{ width: 130 }}
                    data-testid="learn-xray-slider"
                  />
                  <span className="eng-ltr" style={{ fontSize: 11, fontWeight: 800, minWidth: 34 }}>
                    {Math.round(learningCutaway * 100)}%
                  </span>
                </label>

                <button
                  type="button"
                  className={`vc-btn ${learningShowCallouts ? 'vc-btn-active' : 'vc-btn-surface'}`}
                  style={{ height: 28, paddingInline: 10, fontSize: 11 }}
                  onClick={toggleLearningCallouts}
                  data-testid="learn-callouts-toggle"
                >
                  {learningShowCallouts ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>{isFa ? 'برچسب اجزا' : 'Anatomy Labels'}</span>
                </button>
              </div>
            </>
          )}

          {/* PAGE 2 MODE A: Full-Screen Live Breadboard Circuit Pill + Compact Floating Dock */}
          {isPage2Breadboard && activeLesson && activeGuide && (
            <>
              <div className="vc-learn-p2-top-pill" data-testid="learn-page2-circuit-pill">
                <Cpu size={13} style={{ color: activeLesson.accentHex, flexShrink: 0 }} />
                <strong>{isFa ? activeGuide.page2CircuitTitleFa : activeGuide.page2CircuitTitleEn}</strong>
                <span className="vc-learn-p2-top-desc">
                  {isFa ? activeGuide.page2CircuitDescFa : activeGuide.page2CircuitDescEn}
                </span>
              </div>

              <LearningPage2BreadboardDock
                lang={lang}
                lesson={activeLesson}
                guide={activeGuide}
                controls={learningControls}
                physics={learningPhysics}
                boardXray={learningBoardXray}
                onSetControl={setLearningControl}
                onApplyPreset={applyLearningPresetControls}
                onSetBoardXray={setLearningBoardXray}
                onResetBurnout={resetLearningBurnout}
                onGoToPage3={() => setActiveLessonPage(3)}
              />
            </>
          )}

          {/* PAGE 2 MODE B: Full-Screen Cinematic Guided Zoom Tour for Arduino/ESP32/OLED-LCD/RFID */}
          {isPage2GuidedTour && activeLesson && activeGuide?.guidedTourSteps && (
            <LearningPage2TourDock
              lang={lang}
              titleFa={activeLesson.titleFa}
              titleEn={activeLesson.titleEn}
              steps={activeGuide.guidedTourSteps}
              activeStepIdx={activeModuleTourStepIdx}
              onSelectStep={setModuleTourStep}
              onGoToPage3={() => setActiveLessonPage(3)}
            />
          )}

          {/* INSTRUMENTS TAB: Clean 4-Instrument Selector + Cinematic Walkthrough Card */}
          {isInstrumentsMode && (
            <>
              <aside className="vc-inst-selector-bar" aria-label="Bench Instruments" data-testid="inst-tut-selector">
                {INSTRUMENT_TUTORIALS.map((tut) => {
                  const active = tut.id === activeTutorial.id;
                  return (
                    <button
                      key={tut.id}
                      type="button"
                      className={`vc-inst-sel-btn ${active ? 'active' : ''}`}
                      onClick={() => selectInstrumentTutorial(tut.id)}
                      data-testid={`inst-tut-select-${tut.id}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        {getInstrumentIcon(tut.id)}
                        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {isFa ? tut.titleFa : tut.titleEn}
                          </span>
                          <span style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {isFa ? tut.subtitleFa : tut.subtitleEn}
                          </span>
                        </div>
                      </div>
                      <span className="vc-badge eng-ltr" style={{ fontSize: 10, flexShrink: 0 }}>
                        {tut.steps.length}
                      </span>
                    </button>
                  );
                })}
              </aside>

              <aside className="vc-inst-walkthrough-card" data-testid="inst-walkthrough-card">
                <div className="vc-learn-inst-head">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
                      {getInstrumentIcon(activeTutorial.id)}
                      <span>{isFa ? activeTutorial.titleFa : activeTutorial.titleEn}</span>
                    </span>
                    <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontWeight: 800 }}>
                      {activeInstrumentStepIdx + 1} / {activeTutorial.steps.length}
                    </span>
                  </div>
                  <div className="vc-inst-step-dots" role="tablist">
                    {activeTutorial.steps.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeInstrumentStepIdx}
                        className={`vc-inst-step-dot ${
                          idx === activeInstrumentStepIdx ? 'active' : idx < activeInstrumentStepIdx ? 'done' : ''
                        }`}
                        onClick={() => setInstrumentTutorialStep(idx)}
                        data-testid={`inst-tut-dot-${idx}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="vc-learn-inst-body vc-scroll">
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>
                    <MathText text={isFa ? activeInstStep.titleFa : activeInstStep.titleEn} />
                  </h3>
                  <div style={{ fontSize: 12, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
                    <MathText text={isFa ? activeInstStep.bodyFa : activeInstStep.bodyEn} />
                  </div>
                  {activeInstStep.spotlightNodes.length > 0 && (
                    <div dir="ltr" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      <span className="vc-badge eng-ltr" style={{ fontSize: 10, color: 'var(--accent)', borderColor: 'var(--border-accent)' }}>
                        <Tag size={10} />
                        <span>{activeInstStep.spotlightNodes.slice(0, 3).join(' · ')}</span>
                      </span>
                    </div>
                  )}
                  <div className="vc-inst-tip-box">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 800, color: 'var(--amber)', fontSize: 11 }}>
                      <Lightbulb size={13} />
                      <span>{t.learnInstProTip}</span>
                    </span>
                    <span>
                      <MathText text={isFa ? activeInstStep.tipFa : activeInstStep.tipEn} />
                    </span>
                  </div>
                </div>

                <div className="vc-learn-inst-foot">
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                    <button
                      type="button"
                      className="vc-btn vc-btn-surface"
                      style={{ height: 31, justifyContent: 'center' }}
                      disabled={activeInstrumentStepIdx <= 0}
                      onClick={() => setInstrumentTutorialStep(activeInstrumentStepIdx - 1)}
                      data-testid="inst-tut-prev"
                    >
                      {isFa ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                      <span>{t.learnInstPrevBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="vc-btn vc-btn-primary"
                      style={{ height: 31, justifyContent: 'center' }}
                      disabled={activeInstrumentStepIdx >= activeTutorial.steps.length - 1}
                      onClick={() => setInstrumentTutorialStep(activeInstrumentStepIdx + 1)}
                      data-testid="inst-tut-next"
                    >
                      <span>{t.learnInstNextBtn}</span>
                      {isFa ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                    </button>
                  </div>
                </div>
              </aside>
            </>
          )}
        </section>

        {/* ==================== PAGE 1 EDITORIAL PANE (48% CLEAN SPLIT — ZERO FLOATING OVERLAY!) ==================== */}
        {isPage1 && activeLesson && activeGuide && (
          <article className="vc-learn-p1-editorial vc-scroll" data-testid="learn-page1-editorial">
            <div className="vc-learn-p1-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className="vc-badge"
                  style={{
                    color: activeLesson.accentHex,
                    borderColor: `${activeLesson.accentHex}66`,
                    fontWeight: 800,
                  }}
                >
                  {isFa ? trackTabSpec.shortLabelFa : trackTabSpec.shortLabelEn}
                </span>
                {activeSubModel && (
                  <span className="vc-badge eng-ltr" style={{ fontWeight: 700 }}>
                    {activeSubModel.partNumber} · {activeSubModel.packageName}
                  </span>
                )}
              </div>

              <h1 className="vc-learn-p1-title">
                <MathText text={isFa ? activeLesson.titleFa : activeLesson.titleEn} />
              </h1>
              <p className="vc-learn-p1-subtitle">
                <MathText text={isFa ? activeLesson.subtitleFa : activeLesson.subtitleEn} />
              </p>
            </div>

            {/* Active Sub-Model Engineering Point Highlight */}
            {activeSubModel && (
              <div className="vc-learn-p1-point-card" data-testid="learn-p1-submodel-point">
                <div className="vc-learn-p1-sec-kicker">
                  <Zap size={13} style={{ color: activeLesson.accentHex }} />
                  <span>
                    {isFa
                      ? `پوینت مهندسی مدل انتخابی (${activeSubModel.shortLabelFa})`
                      : `Engineering Point (${activeSubModel.shortLabelEn})`}
                  </span>
                </div>
                <p>
                  <MathText text={isFa ? activeSubModel.pointFa : activeSubModel.pointEn} />
                </p>
                <div className="vc-learn-p1-ds-mini">
                  <MathText
                    text={
                      isFa ? activeSubModel.datasheetSummaryFa : activeSubModel.datasheetSummaryEn
                    }
                  />
                </div>
              </div>
            )}

            {/* What is this component & its exact circuit role? */}
            <div className="vc-learn-p1-block">
              <h3>{isFa ? 'این قطعه دقیقاً چیست و در مدار چه نقشی دارد؟' : 'What Is This Part & Its Role in a Circuit?'}</h3>
              <p><MathText text={isFa ? activeLesson.summaryFa : activeLesson.summaryEn} /></p>
            </div>

            {/* Real-World Analogy */}
            <div className="vc-learn-p1-analogy">
              <div className="vc-learn-p1-sec-kicker" style={{ color: '#f59e0b' }}>
                <Lightbulb size={14} />
                <span>{isFa ? 'تشبیه ملموس دنیای واقعی' : 'Real-World Analogy'}</span>
              </div>
              <p><MathText text={isFa ? activeLesson.analogyFa : activeLesson.analogyEn} /></p>
            </div>

            {/* Clean Pinout Map */}
            <div className="vc-learn-p1-block">
              <h3>{isFa ? 'نقشه و نقش پایه‌ها (Pinout)' : 'Terminal Pinout & Roles'}</h3>
              <div className="vc-learn-p1-pinout-list">
                {activeGuide.pinout.map((p) => (
                  <div key={p.pin} className="vc-learn-p1-pin-row">
                    <span
                      className="vc-learn-p1-pin-badge eng-ltr"
                      dir="ltr"
                      style={{ borderColor: `${p.colorHex}88`, color: p.colorHex }}
                    >
                      {p.pin}
                    </span>
                    <span>{isFa ? p.roleFa : p.roleEn}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Key Applications */}
            <div className="vc-learn-p1-block">
              <h3>{isFa ? 'کاربردهای کلیدی در مهندسی برق' : 'Key Domain Applications'}</h3>
              <ul className="vc-learn-p1-app-list">
                {(isFa ? activeGuide.applicationsFa : activeGuide.applicationsEn).map((app, i) => (
                  <li key={i}>{app}</li>
                ))}
              </ul>
            </div>

            {/* Clear CTA to Page 2 */}
            <div className="vc-learn-p1-cta-row">
              <button
                type="button"
                className="vc-btn vc-btn-primary vc-learn-p1-next-btn"
                onClick={() => setActiveLessonPage(2)}
                data-testid="learn-p1-to-p2-btn"
              >
                <span>
                  {activeGuide.page2Mode === 'guided-tour'
                    ? isFa
                      ? 'رفتن به صفحه ۲: تور زوم اجزای برد'
                      : 'Go to Page 2: Guided Board Zoom Tour'
                    : isFa
                      ? 'رفتن به صفحه ۲: آزمایش زنده در مدار'
                      : 'Go to Page 2: Live Breadboard Lab'}
                </span>
                {isFa ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
              </button>
            </div>
          </article>
        )}

        {/* ==================== PAGE 3: FULL-WIDTH ADVANCED DATASHEET & PHYSICS (0% GPU!) ==================== */}
        {isPage3 && activeLesson && activeGuide && (
          <LearningPage3Datasheet
            lang={lang}
            lesson={activeLesson}
            guide={activeGuide}
            subModels={subModels}
            activeSubModelCatalogId={activeSubModelCatalogId}
            onSelectSubModelAndInspect3D={handleSelectSubModelAndInspect3D}
            quizAnswers={quizAnswers[activeLesson.id] ?? {}}
            onQuizSelect={handleQuizSelect}
            onQuizReset={handleQuizReset}
          />
        )}
      </main>
    </div>
  );
};
