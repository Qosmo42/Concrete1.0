/**
 * CircuitLoft 4.0 — Phase 20 3-Level Engineering Disciplines -> Difficulty Boxes -> Labs Hub
 *
 * Clean 3-Level University Curriculum Architecture:
 *  - Level 1 — Engineering Disciplines Hub (`selectedDiscipline === null`):
 *    Full-width 6-card Disciplines Grid (`DISCIPLINE_SPECS`):
 *    Electronics & Analog (14), Digital Logic & Systems (11), Embedded & IoT (15),
 *    plus 3 dignified prepared spaces (`فضای آماده · به‌زودی`): Telecom & RF, Power Electronics, Bio-Electronics,
 *    and a compact "View All 40 Labs" shortcut.
 *  - Level 2 — Difficulty Boxes inside Chosen Discipline (`selectedDiscipline !== null && selectedBox === null`):
 *    Back-to-Disciplines bar + full-height prepared empty-state screen for `comingSoon` disciplines,
 *    OR scoped Difficulty Boxes (`آسان` Easy / `متوسط` Medium / `سخت / پیشرفته` Hard / `اولترا / حرفه‌ای` Ultra-Expert)
 *    showing ONLY boxes with > 0 labs in the chosen discipline + "All Labs in This Discipline" button.
 *  - Level 3 — Filtered Task List + Full Lab Briefing Paper (`selectedBox !== null`):
 *    2-column workspace: Start Sidebar (Back to Difficulty Boxes + Discipline & Difficulty pills +
 *    filtered lab list) + Main Engineering Paper Briefing (Fullscreen Read-Only Schematic Eye Button,
 *    Goal & Expected Output, BOM `?` 3D Academy links, Collapsible Theory & Steps, Resume/Start/Auto-Build).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Binary,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Cpu,
  Crown,
  Eye,
  Flame,
  Gauge,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  Layers,
  LayoutGrid,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Target,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { getLearningLessonIdForCatalogId } from '../core/catalog';
import { matchesLabCatalogRequirement } from '../core/labs/labVerifier';
import {
  ENABLE_LAB_AUTO_BUILD,
  getLabById,
  getLabsBySubTrack,
  type LabBomItem,
  type LabDifficulty,
} from '../core/labs';
import { getSubTrackSpec, type SubTrackSpec } from '../core/subtracks';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { LabSchematicViewerModal } from './LabSchematicViewerModal';
import { MathText } from './MathText';

type DifficultyBoxSelection = LabDifficulty | 'all' | null;

const FLAGSHIP_LAB_ID = 'lab-30-digital-clock-hhmmss';

interface DifficultyBoxMeta {
  id: LabDifficulty;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  accentClass: string;
  icon: React.ReactNode;
}

const DIFFICULTY_BOXES: readonly DifficultyBoxMeta[] = [
  {
    id: 'easy',
    titleFa: 'آسان',
    titleEn: 'Easy',
    subtitleFa: 'مبانی مدار، قانون اهم، ال‌ای‌دی، مقسم ولتاژ، شبکه سری/موازی و پتانسیومتر',
    subtitleEn: 'Circuit fundamentals, Ohm’s law, LEDs, dividers, series/parallel & potentiometers',
    accentClass: 'diff-easy',
    icon: <Sparkles size={15} />,
  },
  {
    id: 'medium',
    titleFa: 'متوسط',
    titleEn: 'Medium',
    subtitleFa: 'فیلتر RC، کلیپر دیودی و زنر، سنسورهای نوری و دمایی و رگولاتور ۵ ولت',
    subtitleEn: 'RC filters, diode/Zener clippers, optical & thermal sensors, 5V regulators',
    accentClass: 'diff-medium',
    icon: <Layers size={15} />,
  },
  {
    id: 'hard',
    titleFa: 'سخت / پیشرفته',
    titleEn: 'Hard',
    subtitleFa: 'تقویت‌کننده BJT امیتر مشترک، آپ‌امپ معکوس‌کننده TL072، آینه جریان و درایورهای آنالوگ',
    subtitleEn: 'Common-emitter BJT amp, TL072 inverting amp, current mirrors & analog drivers',
    accentClass: 'diff-hard',
    icon: <Flame size={15} />,
  },
  {
    id: 'expert',
    titleFa: 'اولترا / حرفه‌ای',
    titleEn: 'Ultra / Expert',
    subtitleFa: 'پروژه‌های چالشی سطح بالا: فیلتر فعال Sallen-Key، پل وتستون + INA128، ابر‌دیود، پنجره‌ای و کلاس AB',
    subtitleEn: 'Flagship builds: Sallen-Key active filter, INA128 bridge, Super-Diode, window comparator & Class-AB',
    accentClass: 'diff-expert',
    icon: <Crown size={15} />,
  },
];

function renderSubTrackIcon(iconKind: SubTrackSpec['iconKind'], size = 18) {
  switch (iconKind) {
    case 'analog':
      return <Zap size={size} />;
    case 'digital':
      return <Binary size={size} />;
    case 'embedded':
      return <Cpu size={size} />;
    case 'telecom':
      return <Radio size={size} />;
    case 'power':
      return <Gauge size={size} />;
    case 'bioelectronics':
      return <HeartPulse size={size} />;
  }
}

function countPlacedForBomItem(
  item: LabBomItem,
  modules: Array<{ catalogId: string }>,
  instruments: Array<{ catalogId: string }>,
  components: Array<{
    catalogId: string;
    numericValue?: number;
    params15?: { nominalValue?: number };
  }>,
  sceneObjects: Array<{ catalogId: string }>
): number {
  const id = item.catalogId;
  if (id.startsWith('bb-')) {
    return modules.filter((m) => m.catalogId === id || m.catalogId === 'bb-830').length;
  }
  if (id.startsWith('inst-')) {
    return instruments.filter((i) => i.catalogId === id).length;
  }
  if (id.startsWith('obj-')) {
    return sceneObjects.filter((o) => o.catalogId === id).length;
  }
  return components.filter((c) => matchesLabCatalogRequirement(c, id)).length;
}

export const LabsModal: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const labModalOpen = useStudioStore((s) => s.labModalOpen);
  const labSheetOpen = useStudioStore((s) => s.labSheetOpen);
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const completedLabIds = useStudioStore((s) => s.completedLabIds);
  const labProgressById = useStudioStore((s) => s.labProgressById);
  const learningReturnToLabId = useStudioStore((s) => s.learningReturnToLabId);
  const modules = useStudioStore((s) => s.modules);
  const instruments = useStudioStore((s) => s.instruments);
  const components = useStudioStore((s) => s.components);
  const sceneObjects = useStudioStore((s) => s.sceneObjects);

  const closeLabModal = useStudioStore((s) => s.closeLabModal);
  const closeLabSheet = useStudioStore((s) => s.closeLabSheet);
  const startLab = useStudioStore((s) => s.startLab);
  const autoBuildLab = useStudioStore((s) => s.autoBuildLab);
  const resumeSavedLab = useStudioStore((s) => s.resumeSavedLab);
  const openLessonForCatalogId = useStudioStore((s) => s.openLessonForCatalogId);
  const setLearningReturnToLabId = useStudioStore((s) => s.setLearningReturnToLabId);

  const isOpen = labModalOpen || labSheetOpen;
  const subTrackSpec = useMemo(() => getSubTrackSpec(activeSubTrack), [activeSubTrack]);
  const subTrackLabs = useMemo(() => getLabsBySubTrack(activeSubTrack), [activeSubTrack]);

  const [selectedBox, setSelectedBox] = useState<DifficultyBoxSelection>(null);
  const [selectedId, setSelectedId] = useState<string>(subTrackLabs[0]?.id ?? '');
  const [viewerOpen, setViewerOpen] = useState(false);
  const [theoryOpen, setTheoryOpen] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  // Strict Zero Cross-Contamination: Always scope immediately to `activeSubTrack`!
  // Focus returning/active lab directly if it belongs to this sub-track; otherwise open Difficulty Boxes.
  useEffect(() => {
    if (!isOpen) {
      setViewerOpen(false);
      return;
    }
    if (learningReturnToLabId) {
      const retLab = getLabById(learningReturnToLabId);
      if (retLab && retLab.subTrack === activeSubTrack) {
        setSelectedBox(retLab.difficulty);
        setSelectedId(retLab.id);
        setLearningReturnToLabId(null);
        return;
      }
      setLearningReturnToLabId(null);
    }
    if (activeLabId) {
      const actLab = getLabById(activeLabId);
      if (actLab && actLab.subTrack === activeSubTrack) {
        setSelectedBox(actLab.difficulty);
        setSelectedId(actLab.id);
        return;
      }
    }
    setSelectedBox(null);
    if (subTrackLabs[0]) {
      setSelectedId(subTrackLabs[0].id);
    }
  }, [isOpen, labSheetOpen, activeLabId, activeSubTrack, subTrackLabs, learningReturnToLabId, setLearningReturnToLabId]);

  const filteredLabs = useMemo(() => {
    if (selectedBox === null || selectedBox === 'all') return subTrackLabs;
    return subTrackLabs.filter((l) => l.difficulty === selectedBox);
  }, [subTrackLabs, selectedBox]);

  const handleSelectBox = (nextBox: LabDifficulty | 'all') => {
    setSelectedBox(nextBox);
    const firstInBox =
      nextBox === 'all'
        ? subTrackLabs[0]
        : subTrackLabs.find((l) => l.difficulty === nextBox);
    if (firstInBox) {
      setSelectedId(firstInBox.id);
    }
  };

  // Ensure selected lab stays strictly inside active sub-track
  useEffect(() => {
    if (filteredLabs.length === 0) return;
    if (!filteredLabs.some((l) => l.id === selectedId)) {
      setSelectedId(filteredLabs[0].id);
    }
  }, [filteredLabs, selectedId]);

  // Collapse accordions cleanly when browsing to a new lab so the briefing stays crisp
  useEffect(() => {
    setTheoryOpen(false);
    setStepsOpen(false);
  }, [selectedId]);

  const selectedLab = useMemo(
    () =>
      filteredLabs.find((l) => l.id === selectedId) ??
      subTrackLabs.find((l) => l.id === selectedId) ??
      filteredLabs[0] ??
      subTrackLabs[0] ??
      null,
    [selectedId, filteredLabs, subTrackLabs]
  );

  const handleClose = () => {
    setViewerOpen(false);
    closeLabModal();
    closeLabSheet();
  };

  // Keyboard navigation (Escape, ArrowUp, ArrowDown) — yield to fullscreen Viewer when open
  useEffect(() => {
    if (!isOpen || viewerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLabModal();
        closeLabSheet();
        return;
      }
      if (selectedBox !== null && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        if (filteredLabs.length === 0) return;
        e.preventDefault();
        const curIdx = filteredLabs.findIndex((l) => l.id === selectedId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? 0
            : (curIdx + delta + filteredLabs.length) % filteredLabs.length;
        setSelectedId(filteredLabs[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, viewerOpen, selectedBox, filteredLabs, selectedId, closeLabModal, closeLabSheet]);

  if (!isOpen) return null;

  const t = getTranslations(lang);
  const completedSet = new Set(completedLabIds);
  const isComingSoonTrack = subTrackSpec.status === 'comingSoon' || subTrackLabs.length === 0;
  const subTrackDoneCount = subTrackLabs.filter((l) => completedSet.has(l.id)).length;
  const totalCount = subTrackLabs.length;
  const progressPct = totalCount > 0 ? Math.round((subTrackDoneCount / totalCount) * 100) : 0;
  const isSelectedCompleted = selectedLab ? completedSet.has(selectedLab.id) : false;
  const savedProgress = selectedLab ? (labProgressById[selectedLab.id] ?? null) : null;
  const canResumeSaved = Boolean(
    savedProgress && (savedProgress.snapshot || savedProgress.percent > 0)
  );
  const labNumStr = selectedLab ? String(selectedLab.number).padStart(2, '0') : '00';
  const title = selectedLab ? (lang === 'fa' ? selectedLab.titleFa : selectedLab.titleEn) : '';
  const subtitle = selectedLab ? (lang === 'fa' ? selectedLab.subtitleFa : selectedLab.subtitleEn) : '';
  const theory = selectedLab ? (lang === 'fa' ? selectedLab.theoryFa : selectedLab.theoryEn) : '';
  const steps = selectedLab ? (lang === 'fa' ? selectedLab.stepsFa : selectedLab.stepsEn) : [];
  const expected = selectedLab ? (lang === 'fa' ? selectedLab.expectedOutputFa : selectedLab.expectedOutputEn) : '';

  const activeBoxMeta =
    selectedBox && selectedBox !== 'all'
      ? DIFFICULTY_BOXES.find((b) => b.id === selectedBox) ?? null
      : null;

  return (
    <>
      <div
        className="vc-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={t.labsModalTitle}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
      >
        <div className="vc-labs-modal" data-testid="labs-modal">
          {/* TOP MODAL HEADER (Strictly Scoped to Active Sub-Track) */}
          <div className="vc-labs-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <div
                className="vc-brand-mark"
                style={{ background: subTrackSpec.accentHex }}
              >
                {renderSubTrackIcon(subTrackSpec.iconKind, 16)}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {lang === 'fa' ? subTrackSpec.titleFa : subTrackSpec.titleEn}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {lang === 'fa' ? subTrackSpec.subtitleFa : subTrackSpec.subtitleEn}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {!isComingSoonTrack && (
                <span className="vc-badge vc-badge-emerald eng-ltr" style={{ fontSize: 11, fontWeight: 800 }}>
                  {subTrackDoneCount} / {totalCount} ({progressPct}%)
                </span>
              )}
              <button
                type="button"
                className="vc-btn vc-btn-icon"
                onClick={handleClose}
                aria-label={t.pickClose}
                data-testid="labs-modal-close-btn"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* ==================== SCOPED SUB-TRACK DIFFICULTY HUB OR COMING SOON ==================== */}
          {isComingSoonTrack ? (
            <div className="vc-labs-hub-stage vc-scroll" data-testid="lab-subtrack-coming-soon">
              <div className="vc-disc-empty-state" data-testid="lab-disc-empty-state">
                <div
                  className="vc-disc-empty-icon"
                  style={{
                    backgroundColor: `${subTrackSpec.accentHex}20`,
                    borderColor: `${subTrackSpec.accentHex}55`,
                    color: subTrackSpec.accentHex,
                  }}
                >
                  {renderSubTrackIcon(subTrackSpec.iconKind, 34)}
                </div>

                <span className="vc-disc-soon-badge" style={{ fontSize: 11, padding: '3px 10px' }}>
                  {lang === 'fa' ? 'فضای آماده · به‌زودی' : 'Prepared Track · Coming Soon'}
                </span>

                <h3 className="vc-disc-empty-title">
                  {lang === 'fa' ? subTrackSpec.titleFa : subTrackSpec.titleEn}
                </h3>

                <p className="vc-disc-empty-sub">
                  {lang === 'fa' ? subTrackSpec.subtitleFa : subTrackSpec.subtitleEn}
                </p>

                {(subTrackSpec.comingSoonNoteFa || subTrackSpec.comingSoonNoteEn) && (
                  <div className="vc-disc-empty-note">
                    {lang === 'fa'
                      ? subTrackSpec.comingSoonNoteFa
                      : subTrackSpec.comingSoonNoteEn}
                  </div>
                )}

                <button
                  type="button"
                  className="vc-btn vc-btn-primary"
                  style={{ height: 36, paddingInline: 18, marginTop: 6 }}
                  onClick={handleClose}
                  data-testid="lab-disc-empty-close-btn"
                >
                  <span>{lang === 'fa' ? 'بازگشت به میز کار' : 'Back to Workbench'}</span>
                </button>
              </div>
            </div>
          ) : selectedBox === null || !selectedLab ? (
            /* ==================== LEVEL 1 (SCOPED): DIFFICULTY BOXES FOR ACTIVE SUB-TRACK ==================== */
            <div className="vc-labs-hub-stage vc-scroll" data-testid="lab-difficulty-hub">
              <div className="vc-labs-hub-hero" style={{ marginBottom: 4 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <h2 className="vc-labs-hub-heading">
                    {t.labsDifficultyTitle} —{' '}
                    {lang === 'fa' ? subTrackSpec.titleFa : subTrackSpec.titleEn}
                  </h2>
                  <p className="vc-labs-hub-sub">
                    {lang === 'fa' ? subTrackSpec.subtitleFa : subTrackSpec.subtitleEn}
                  </p>
                </div>
                <div className="vc-labs-hub-progress-pill">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 11, fontWeight: 700 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{t.labsProgress}</span>
                    <span className="eng-ltr" style={{ color: 'var(--emerald)' }}>
                      {subTrackDoneCount} / {totalCount} ({progressPct}%)
                    </span>
                  </div>
                  <div className="vc-labs-progress-track">
                    <div className="vc-labs-progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="vc-diff-grid-2col">
                {DIFFICULTY_BOXES.filter((box) =>
                  subTrackLabs.some((l) => l.difficulty === box.id)
                ).map((box) => {
                  const labsInBox = subTrackLabs.filter((l) => l.difficulty === box.id);
                  const doneInBox = labsInBox.filter((l) => completedSet.has(l.id)).length;
                  const boxPct =
                    labsInBox.length > 0 ? Math.round((doneInBox / labsInBox.length) * 100) : 0;
                  return (
                    <button
                      key={box.id}
                      type="button"
                      className={`vc-diff-box ${box.accentClass}`}
                      onClick={() => handleSelectBox(box.id)}
                      data-testid={`lab-diff-box-${box.id}`}
                    >
                      <div className="vc-diff-box-head">
                        <div className="vc-diff-box-title-group">
                          <span className="vc-diff-box-icon">{box.icon}</span>
                          <span className="vc-diff-box-title">
                            {lang === 'fa' ? box.titleFa : box.titleEn}
                          </span>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                          <span className="vc-diff-box-count">
                            <span className="eng-ltr">{labsInBox.length}</span>{' '}
                            {lang === 'fa' ? 'تسک' : labsInBox.length === 1 ? 'Task' : 'Tasks'}
                          </span>
                          {lang === 'fa' ? (
                            <ChevronLeft size={14} className="vc-diff-box-chevron" />
                          ) : (
                            <ChevronRight size={14} className="vc-diff-box-chevron" />
                          )}
                        </div>
                      </div>

                      <p className="vc-diff-box-sub">
                        {lang === 'fa' ? box.subtitleFa : box.subtitleEn}
                      </p>

                      <div className="vc-diff-box-bar-row">
                        <div className="vc-diff-box-track">
                          <div className="vc-diff-box-fill" style={{ width: `${boxPct}%` }} />
                        </div>
                        <span className="vc-diff-box-ratio eng-ltr">
                          {doneInBox}/{labsInBox.length}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="vc-disc-hub-footer">
                <button
                  type="button"
                  className="vc-diff-box-all-btn vc-disc-all-shortcut"
                  onClick={() => handleSelectBox('all')}
                  data-testid="lab-diff-box-all"
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <LayoutGrid size={14} style={{ color: subTrackSpec.accentHex }} />
                    <span>
                      {lang === 'fa'
                        ? `همه تسک‌های ${subTrackSpec.shortTitleFa} (${subTrackLabs.length})`
                        : `All ${subTrackSpec.shortTitleEn} Tasks (${subTrackLabs.length})`}
                    </span>
                  </span>
                  <span className="vc-diff-box-all-pill eng-ltr">
                    {subTrackDoneCount}/{subTrackLabs.length}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* ==================== LEVEL 2 (SCOPED): FILTERED TASK LIST + BRIEFING PAPER ==================== */
            <div className="vc-labs-body">
              {/* START SIDEBAR: BACK TO DIFFICULTY BOXES + SUB-TRACK/DIFFICULTY PILLS + LAB LIST */}
              <aside className="vc-labs-sidebar" aria-label="Labs List">
                <div className="vc-labs-progress-box">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{t.labsProgress}</span>
                    <span className="eng-ltr" style={{ color: 'var(--emerald)' }}>
                      {subTrackDoneCount} / {totalCount} ({progressPct}%)
                    </span>
                  </div>
                  <div className="vc-labs-progress-track">
                    <div
                      className="vc-labs-progress-fill"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* BACK BAR + ACTIVE SUB-TRACK & DIFFICULTY PILLS */}
                <div className="vc-diff-back-bar">
                  <button
                    type="button"
                    className="vc-diff-back-btn"
                    onClick={() => setSelectedBox(null)}
                    data-testid="lab-diff-back-btn"
                  >
                    {lang === 'fa' ? <ArrowRight size={13} /> : <ArrowLeft size={13} />}
                    <span>
                      {lang === 'fa' ? 'بازگشت به باکس‌های سختی' : 'Back to Difficulty Boxes'}
                    </span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', width: '100%' }}>
                    <span
                      className="vc-disc-mini-pill"
                      style={{
                        borderColor: `${subTrackSpec.accentHex}55`,
                        color: subTrackSpec.accentHex,
                        backgroundColor: `${subTrackSpec.accentHex}16`,
                      }}
                    >
                      {renderSubTrackIcon(subTrackSpec.iconKind, 11)}
                      <span>
                        {lang === 'fa' ? subTrackSpec.shortTitleFa : subTrackSpec.shortTitleEn}
                      </span>
                    </span>

                    <span
                      className={`vc-diff-active-pill ${
                        activeBoxMeta ? activeBoxMeta.accentClass : 'diff-all'
                      }`}
                    >
                      {activeBoxMeta ? activeBoxMeta.icon : <LayoutGrid size={11} />}
                      <span>
                        {activeBoxMeta
                          ? lang === 'fa'
                            ? activeBoxMeta.titleFa
                            : activeBoxMeta.titleEn
                          : lang === 'fa'
                            ? 'همه سطوح'
                            : 'All Levels'}
                      </span>
                      <span className="eng-ltr">({filteredLabs.length})</span>
                    </span>
                  </div>
                </div>

                {/* SCROLLABLE NUMBERED LAB CARDS FOR (DISCIPLINE × DIFFICULTY) */}
                <div className="vc-labs-list vc-scroll">
                  {filteredLabs.map((lab) => {
                    const done = completedSet.has(lab.id);
                    const selected = lab.id === selectedLab.id;
                    const isRunning = lab.id === activeLabId;
                    const isFlagship = lab.id === FLAGSHIP_LAB_ID || lab.track === 'ultra';
                    const saved = labProgressById[lab.id];
                    const numLabel = String(lab.number).padStart(2, '0');
                    return (
                      <button
                        key={lab.id}
                        type="button"
                        className={`vc-lab-item ${selected ? 'selected' : ''} ${done ? 'completed' : ''} ${
                          isFlagship ? 'flagship' : ''
                        }`}
                        onClick={() => setSelectedId(lab.id)}
                        data-testid={`lab-item-${lab.number}`}
                      >
                        <span className="vc-lab-num eng-ltr">
                          {done ? <Check size={14} strokeWidth={2.8} /> : numLabel}
                        </span>
                        <div className="vc-lab-item-meta">
                          <span className="vc-lab-item-title">
                            <MathText text={lang === 'fa' ? lab.titleFa : lab.titleEn} />
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span className={`vc-lab-diff-pill vc-lab-diff-${lab.difficulty}`}>
                              {t.labDifficulties[lab.difficulty]}
                            </span>
                            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                              {lab.track === 'ultra'
                                ? lang === 'fa'
                                  ? 'اولترا'
                                  : 'Ultra'
                                : t.labTracks[lab.track]}
                            </span>
                            {!done && saved && saved.percent > 0 && (
                              <span
                                className="vc-lab-saved-pct-pill eng-ltr"
                                data-testid={`lab-saved-pct-${lab.number}`}
                              >
                                {saved.percent}%
                              </span>
                            )}
                            {lab.id === FLAGSHIP_LAB_ID && (
                              <span
                                className="vc-lab-flagship-badge eng-ltr"
                                data-testid="lab-30-flagship-badge"
                              >
                                <Clock size={9.5} />
                                HH:MM:SS
                              </span>
                            )}
                            {isRunning && (
                              <span
                                className="vc-badge vc-badge-accent"
                                style={{ fontSize: 9, padding: '0 5px' }}
                              >
                                LIVE
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* MAIN PANE: CLEAN FOCUSED ENGINEERING BRIEFING PAPER */}
              <div className="vc-lab-paper-wrap">
                <div className="vc-lab-paper-scroll vc-scroll">
                  <article className="vc-lab-paper" data-testid="lab-paper-worksheet">
                    {/* HEADER STAMP + PROMINENT CORNER EYE BUTTON FOR FULLSCREEN READ-ONLY SCHEMATIC */}
                    <div className="vc-lab-paper-header">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="vc-lab-stamp">
                            <span className="eng-ltr">LAB #{labNumStr}</span>
                            <span>•</span>
                            <span>{t.labsDisciplines[selectedLab.discipline]}</span>
                            <span>•</span>
                            <span>{t.labDifficulties[selectedLab.difficulty]}</span>
                          </span>
                          {isSelectedCompleted && (
                            <span className="vc-lab-completed-seal">
                              <CheckCircle2 size={13} />
                              <span>{t.labCompletedBadge}</span>
                            </span>
                          )}
                        </div>
                        <h2 className="vc-lab-paper-title">
                          <MathText text={title} />
                        </h2>
                      </div>

                      <button
                        type="button"
                        className="vc-lab-eye-schematic-btn"
                        onClick={() => setViewerOpen(true)}
                        title={
                          lang === 'fa'
                            ? 'باز کردن نقشه مهندسی تمام‌صفحه (فقط مشاهده)'
                            : 'Open Fullscreen Read-Only Blueprint Schematic'
                        }
                        data-testid="lab-open-schematic-viewer-btn"
                      >
                        <Eye size={15} />
                        <span>
                          {lang === 'fa' ? 'مشاهده شماتیک مداری' : 'View Circuit Schematic'}
                        </span>
                      </button>
                    </div>

                    {/* 1. UPFRONT: WHY & PRACTICAL APPLICATION + EXPECTED OUTPUT */}
                  <section className="vc-lab-brief-hero">
                    <div className="vc-lab-paper-sec-title" style={{ color: '#0369a1' }}>
                      <Target size={14} />
                      <span>
                        {lang === 'fa' ? 'هدف و کاربرد عملی' : 'Goal & Practical Application'}
                      </span>
                    </div>
                    <p className="vc-lab-brief-lead">
                      <MathText text={subtitle} />
                    </p>
                    <div className="vc-lab-expected-box">
                      <strong style={{ marginInlineEnd: 6, color: '#1d4ed8' }}>
                        {t.labExpectedTitle}:
                      </strong>
                      <MathText text={expected} />
                    </div>
                  </section>

                  {/* 2. INTERACTIVE BOM CHIPS WITH 1-CLICK "این قطعه چیست؟" LEARNING LINKS */}
                  <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                      className="vc-lab-paper-sec-title"
                      style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ClipboardList size={14} />
                        <span>{t.labBomTitle}</span>
                      </span>
                      <span style={{ fontSize: 10, fontWeight: 600, color: '#64748b' }}>
                        {lang === 'fa'
                          ? 'برای یادگیری ۳بعدی روی «؟» هر قطعه کلیک کنید'
                          : 'Click "?" on any part to learn it in 3D'}
                      </span>
                    </div>
                    <div className="vc-lab-bom-grid">
                      {selectedLab.bom.map((item) => {
                        const placedCount = countPlacedForBomItem(
                          item,
                          modules,
                          instruments,
                          components,
                          sceneObjects
                        );
                        const ok = placedCount >= item.qty;
                        const hasLesson = Boolean(getLearningLessonIdForCatalogId(item.catalogId));
                        return (
                          <div
                            key={`${item.catalogId}-${item.labelEn}`}
                            className={`vc-lab-bom-chip ${ok ? 'placed' : ''}`}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                              {ok ? (
                                <CheckCircle2 size={13} style={{ color: '#059669', flexShrink: 0 }} />
                              ) : (
                                <span
                                  style={{
                                    width: 11,
                                    height: 11,
                                    borderRadius: '50%',
                                    border: '1.5px solid rgba(24,34,48,0.35)',
                                    flexShrink: 0,
                                  }}
                                />
                              )}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                <MathText text={lang === 'fa' ? item.labelFa : item.labelEn} />
                              </span>
                            </span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                              <span className="eng-ltr" style={{ fontSize: 10.5, fontWeight: 800 }}>
                                ×{item.qty}
                              </span>
                              {hasLesson && (
                                <button
                                  type="button"
                                  className="vc-lab-bom-learn-btn"
                                  onClick={() => openLessonForCatalogId(item.catalogId, selectedLab.id)}
                                  title={
                                    lang === 'fa'
                                      ? 'این قطعه چیست؟ (آموزش ۳بعدی)'
                                      : 'What is this part? (3D Lesson)'
                                  }
                                  aria-label={
                                    lang === 'fa'
                                      ? `این قطعه چیست؟ ${item.labelFa}`
                                      : `Learn ${item.labelEn}`
                                  }
                                  data-testid={`lab-bom-learn-${item.catalogId}`}
                                >
                                  <HelpCircle size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* 3. COLLAPSIBLE FULL THEORY DRAWER */}
                  <section className="vc-lab-accordion">
                    <button
                      type="button"
                      className="vc-lab-accordion-trigger"
                      aria-expanded={theoryOpen}
                      onClick={() => setTheoryOpen((v) => !v)}
                      data-testid="lab-theory-toggle"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <BookOpen size={14} style={{ color: '#0369a1' }} />
                        <span>{t.labTheoryTitle}</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#64748b' }}>
                        <span>
                          {theoryOpen
                            ? lang === 'fa'
                              ? 'بستن'
                              : 'Hide'
                            : lang === 'fa'
                              ? 'مطالعه مبانی نظری'
                              : 'Read theory'}
                        </span>
                        {theoryOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </span>
                    </button>
                    {theoryOpen && (
                      <div className="vc-lab-accordion-body">
                        <div className="vc-lab-paper-text">
                          <MathText text={theory} />
                        </div>
                      </div>
                    )}
                  </section>

                  {/* 4. COLLAPSIBLE STEP-BY-STEP BUILD INSTRUCTIONS DRAWER */}
                  <section className="vc-lab-accordion">
                    <button
                      type="button"
                      className="vc-lab-accordion-trigger"
                      aria-expanded={stepsOpen}
                      onClick={() => setStepsOpen((v) => !v)}
                      data-testid="lab-steps-toggle"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Wrench size={14} style={{ color: '#059669' }} />
                        <span>{t.labStepsTitle}</span>
                        <span className="vc-lab-accordion-count eng-ltr">{steps.length}</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#64748b' }}>
                        <span>
                          {stepsOpen
                            ? lang === 'fa'
                              ? 'بستن'
                              : 'Hide'
                            : lang === 'fa'
                              ? 'نمایش مراحل بستن مدار'
                              : 'Show build steps'}
                        </span>
                        {stepsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </span>
                    </button>
                    {stepsOpen && (
                      <div className="vc-lab-accordion-body">
                        <ol className="vc-lab-steps-list">
                          {steps.map((stepText, idx) => (
                            <li key={idx} className="vc-lab-step-row">
                              <span className="vc-lab-step-idx eng-ltr">{idx + 1}</span>
                              <span>
                                <MathText text={stepText} />
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </section>
                </article>
              </div>

              {/* WORKSHEET ACTION FOOTER */}
              <div className="vc-labs-footer">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  <span className="vc-badge eng-ltr">LAB #{labNumStr}</span>
                  <span>{t.labsDisciplines[selectedLab.discipline]}</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {canResumeSaved && savedProgress && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-resume"
                      style={{ height: 34, paddingInline: 12 }}
                      onClick={() => resumeSavedLab(selectedLab.id)}
                      data-testid="lab-resume-btn"
                    >
                      <RotateCcw size={13} />
                      <span>
                        {lang === 'fa'
                          ? `ادامه از ${savedProgress.percent}%`
                          : `Resume from ${savedProgress.percent}%`}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="vc-btn vc-btn-primary"
                    style={{ height: 34, paddingInline: 14 }}
                    onClick={() => startLab(selectedLab.id)}
                    data-testid="lab-start-btn"
                  >
                    <Play size={14} />
                    <span>{t.labStartBtn}</span>
                  </button>

                  {/* REMOVABLE FEATURE FLAG: Auto-Build Circuit (controlled solely by ENABLE_LAB_AUTO_BUILD) */}
                  {ENABLE_LAB_AUTO_BUILD && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-autobuild"
                      style={{ height: 34, paddingInline: 14 }}
                      onClick={() => autoBuildLab(selectedLab.id)}
                      data-testid="lab-autobuild-btn"
                    >
                      <Sparkles size={14} />
                      <span>{t.labAutoBuildBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* FULLSCREEN STRICTLY READ-ONLY INTERACTIVE BLUEPRINT SCHEMATIC VIEWER */}
      <LabSchematicViewerModal
        lab={viewerOpen ? selectedLab : null}
        onClose={() => setViewerOpen(false)}
      />
    </>
  );
};
