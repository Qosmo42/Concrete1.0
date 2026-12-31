/**
 * CircuitLoft 3.5 — Phase 17 Collapsible Top Task Progress Bar & Drawer
 *
 * Replaces the permanent blocking bottom-left lab card with a sleek, zero-obstruction
 * top taskbar pill (`data-testid="active-lab-taskbar-pill"`) docked cleanly below the TopBar:
 * - Collapsed by default when entering a lab -> 0% overlap with the 3D breadboard!
 * - Shows Lab `#XX`, live progress `%`, mini animated progress bar, and green `✓` at 100%.
 * - Clicking the pill toggles the clean Collapsible Task Drawer (`labDrawerOpen` / `setLabDrawerOpen`);
 *   clicking `▲` / `×` or clicking outside collapses the drawer WITHOUT exiting the lab!
 * - Includes: criteria checklist, Save Progress (`ذخیره پیشرفت` + inline confirmation toast),
 *   Read-Only Blueprint Schematic Viewer (`مشاهده شماتیک 👁`), Verify Circuit, Auto-Build,
 *   Lab Briefing Sheet, and Exit Lab.
 */

import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  Eye,
  FileText,
  GraduationCap,
  LogOut,
  PackagePlus,
  Save,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  ENABLE_LAB_AUTO_BUILD,
  getLabById,
  getLabsBySubTrack,
} from '../core/labs';
import { TARGET_STUDIO_META } from '../core/subtracks';
import { matchesLabCatalogRequirement } from '../core/labs/labVerifier';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { MathText } from './MathText';

const LazyLabSchematicViewerModal = lazy(() =>
  import('./LabSchematicViewerModal').then((m) => ({ default: m.LabSchematicViewerModal }))
);

function keepUnitsTogether(text: string): string {
  return text.replace(/(\d)\s+([a-zA-ZµΩ%]+)/g, '$1\u00A0$2');
}

/** Thin outer gate: ZERO subscriptions to components/modules/instruments/selection when no lab is active */
export const ActiveLabOverlay: React.FC = React.memo(() => {
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const codeEditorOpen = useStudioStore((s) => s.codeEditorOpen);

  // Never obstruct focused instrument DAW HUDs (RIGOL / PSU / AC / DMM) or the Arduino C++ Code Editor IDE
  if (!activeLabId || focusedInstrumentId !== null || codeEditorOpen) return null;

  return <ActiveLabOverlayBody activeLabId={activeLabId} />;
});

const ActiveLabOverlayBody: React.FC<{ activeLabId: string }> = React.memo(({ activeLabId }) => {
  const lang = useStudioStore((s) => s.lang);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const completedLabIds = useStudioStore((s) => s.completedLabIds);
  const labProgressById = useStudioStore((s) => s.labProgressById);
  const labDrawerOpen = useStudioStore((s) => s.labDrawerOpen);
  const lastLabEval = useStudioStore((s) => s.lastLabEval);
  const bomReadyCount = useStudioStore((s) => {
    const lab = getLabById(activeLabId);
    if (!lab) return 0;
    let ready = 0;
    for (let i = 0; i < lab.bom.length; i++) {
      const item = lab.bom[i];
      if (item.catalogId.startsWith('bb-')) {
        if (s.modules.some((m) => m.catalogId === item.catalogId || m.catalogId === 'bb-830')) {
          ready++;
        }
      } else if (item.catalogId.startsWith('inst-')) {
        if (s.instruments.some((inst) => inst.catalogId === item.catalogId)) {
          ready++;
        }
      } else if (item.catalogId.startsWith('obj-')) {
        if (s.sceneObjects.filter((o) => o.catalogId === item.catalogId).length >= item.qty) {
          ready++;
        }
      } else if (
        s.components.filter((c) => matchesLabCatalogRequirement(c, item.catalogId)).length >=
        item.qty
      ) {
        ready++;
      }
    }
    return ready;
  });

  const setLabDrawerOpen = useStudioStore((s) => s.setLabDrawerOpen);
  const openLabSheet = useStudioStore((s) => s.openLabSheet);
  const evaluateActiveLab = useStudioStore((s) => s.evaluateActiveLab);
  const saveActiveLabProgress = useStudioStore((s) => s.saveActiveLabProgress);
  const autoBuildLab = useStudioStore((s) => s.autoBuildLab);
  const exitLab = useStudioStore((s) => s.exitLab);
  const startLab = useStudioStore((s) => s.startLab);
  const openBlackBoxModal = useStudioStore((s) => s.openBlackBoxModal);
  const enterPcbMode = useStudioStore((s) => s.enterPcbMode);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [savedToastVisible, setSavedToastVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevLabIdRef = useRef<string | null>(null);
  const prevEvalAtRef = useRef<string | null>(null);

  // Start collapsed when entering a lab so the 3D breadboard is 100% unobstructed;
  // auto-expand whenever the user runs Verify and a fresh evaluation result arrives.
  useEffect(() => {
    if (activeLabId !== prevLabIdRef.current) {
      prevLabIdRef.current = activeLabId;
      setViewerOpen(false);
      if (activeLabId) {
        setLabDrawerOpen(false);
      }
    }
  }, [activeLabId, setLabDrawerOpen]);

  useEffect(() => {
    const evalAt = lastLabEval?.evaluatedAt ?? null;
    if (evalAt && evalAt !== prevEvalAtRef.current) {
      prevEvalAtRef.current = evalAt;
      setLabDrawerOpen(true);
    }
  }, [lastLabEval?.evaluatedAt, setLabDrawerOpen]);

  // Clicking outside collapses the task drawer cleanly without exiting the lab
  useEffect(() => {
    if (!labDrawerOpen || viewerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (containerRef.current && target && containerRef.current.contains(target)) {
        return;
      }
      setLabDrawerOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [labDrawerOpen, viewerOpen, setLabDrawerOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const activeLab = getLabById(activeLabId);
  if (!activeLab) return null;

  const t = getTranslations(lang);
  const evalForLab = lastLabEval?.labId === activeLab.id ? lastLabEval : null;
  const savedProgress = labProgressById[activeLab.id] ?? null;
  const isCompleted = completedLabIds.includes(activeLab.id);
  const isPassed = Boolean(evalForLab?.passed);
  const labNumStr = String(activeLab.number).padStart(2, '0');
  const title = lang === 'fa' ? activeLab.titleFa : activeLab.titleEn;
  const expected = lang === 'fa' ? activeLab.expectedOutputFa : activeLab.expectedOutputEn;

  const passedCount = evalForLab
    ? evalForLab.criteria.filter((c) => c.passed).length
    : (savedProgress?.passedCount ?? 0);
  const totalCriteria = evalForLab
    ? evalForLab.criteria.length
    : (savedProgress?.totalCount ?? 0);
  const progressPct = evalForLab
    ? totalCriteria > 0
      ? Math.round((passedCount / totalCriteria) * 100)
      : evalForLab.passed
        ? 100
        : 0
    : isCompleted
      ? 100
      : (savedProgress?.percent ?? 0);

  const trackLabs = getLabsBySubTrack(activeLab.subTrack);
  const curIdxInTrack = trackLabs.findIndex((l) => l.id === activeLab.id);
  const nextLab =
    curIdxInTrack >= 0 && curIdxInTrack + 1 < trackLabs.length
      ? trackLabs[curIdxInTrack + 1]
      : null;

  const handleNextLab = () => {
    if (!nextLab) return;
    startLab(nextLab.id);
    openLabSheet();
  };

  const handleSaveProgress = () => {
    saveActiveLabProgress();
    setSavedToastVisible(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setSavedToastVisible(false);
      toastTimerRef.current = null;
    }, 2200);
  };

  return (
    <>
      <div
        ref={containerRef}
        className="vc-taskbar-anchor"
        data-testid="active-lab-overlay"
      >
        {/* SLEEK COMPACT TOP TASK PROGRESS PILL (0% BREADBOARD OVERLAP) */}
        <button
          type="button"
          className={`vc-taskbar-pill vc-glass ${labDrawerOpen ? 'open' : ''} ${
            isPassed || isCompleted || progressPct >= 100 ? 'passed' : ''
          }`}
          onClick={() => setLabDrawerOpen(!labDrawerOpen)}
          aria-expanded={labDrawerOpen}
          title={title}
          data-testid="active-lab-taskbar-pill"
        >
          <span className="vc-taskbar-pill-icon">
            {isPassed || isCompleted || progressPct >= 100 ? (
              <Check size={12} strokeWidth={3} />
            ) : (
              <GraduationCap size={13} />
            )}
          </span>

          <span className="vc-taskbar-pill-label">
            {lang === 'fa' ? `تسک #${labNumStr}` : `Task #${labNumStr}`}
          </span>

          <span className="vc-taskbar-mini-track" aria-hidden="true">
            <span
              className="vc-taskbar-mini-fill"
              style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
            />
          </span>

          <span className="vc-taskbar-pill-pct eng-ltr">{progressPct}%</span>

          {labDrawerOpen ? (
            <ChevronUp size={13} style={{ opacity: 0.78, flexShrink: 0 }} />
          ) : (
            <ChevronDown size={13} style={{ opacity: 0.78, flexShrink: 0 }} />
          )}
        </button>

        {/* COLLAPSIBLE TASK DRAWER */}
        {labDrawerOpen && (
          <aside
            className={`vc-taskbar-drawer vc-glass ${isPassed || isCompleted ? 'passed' : ''}`}
            aria-label={title}
            data-testid="active-lab-drawer"
          >
            {/* DRAWER HEADER */}
            <div className="vc-active-lab-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                <span
                  className="vc-badge vc-badge-emerald eng-ltr"
                  style={{ fontWeight: 800, flexShrink: 0 }}
                >
                  #{labNumStr}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={title}
                >
                  <MathText text={title} />
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {(isPassed || isCompleted) && (
                  <span
                    className="vc-badge vc-badge-emerald"
                    style={{ gap: 3, fontSize: 10, paddingInline: 6 }}
                    data-testid="lab-completed-pill"
                  >
                    <CheckCircle2 size={11} />
                    <span>{t.labCompletedBadge}</span>
                  </span>
                )}
                <button
                  type="button"
                  className="vc-btn vc-btn-icon"
                  style={{ width: 24, height: 24 }}
                  onClick={() => setLabDrawerOpen(false)}
                  aria-label={lang === 'fa' ? 'جمع کردن پنل' : 'Collapse drawer'}
                  title={lang === 'fa' ? 'جمع کردن بدون خروج از آزمایش' : 'Collapse without exiting lab'}
                  data-testid="lab-overlay-toggle-btn"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* PROGRESS BAR STRIP */}
            <div className="vc-taskbar-progress-strip">
              <div className="vc-taskbar-progress-meta">
                <span>
                  {totalCriteria > 0
                    ? lang === 'fa'
                      ? `معیارهای پاس شده: ${passedCount} از ${totalCriteria}`
                      : `Criteria passed: ${passedCount} / ${totalCriteria}`
                    : lang === 'fa'
                      ? `آمادگی قطعات: ${bomReadyCount} از ${activeLab.bom.length}`
                      : `BOM placed: ${bomReadyCount} / ${activeLab.bom.length}`}
                </span>
                <strong className="eng-ltr" style={{ color: progressPct >= 100 ? 'var(--emerald)' : 'var(--accent)' }}>
                  {progressPct}%
                </strong>
              </div>
              <div className="vc-labs-progress-track">
                <div
                  className="vc-labs-progress-fill"
                  style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
                />
              </div>
              {savedToastVisible && (
                <div className="vc-taskbar-saved-toast" data-testid="lab-saved-toast">
                  <CheckCircle2 size={12} />
                  <span>
                    {lang === 'fa'
                      ? 'پیشرفت مدار با موفقیت ذخیره شد!'
                      : 'Lab progress saved!'}
                  </span>
                </div>
              )}
            </div>

            {/* SCROLLABLE BODY: LIVE VERIFICATION CRITERIA OR EXPECTED GOAL */}
            <div className="vc-active-lab-body vc-scroll">
              {evalForLab ? (
                <>
                  {evalForLab.passed ? (
                    <div className="vc-active-lab-banner-pass" data-testid="lab-eval-passed">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={15} />
                        <span>{t.labPassedToast}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="vc-active-lab-banner-fail" data-testid="lab-eval-failed">
                      <XCircle size={14} style={{ flexShrink: 0 }} />
                      <span>{t.labNotYetPassed}</span>
                    </div>
                  )}

                  <div className="vc-active-lab-criteria">
                    {evalForLab.criteria.map((c) => (
                      <div
                        key={c.id}
                        className={`vc-lab-crit-row ${c.passed ? 'pass' : 'fail'}`}
                        data-testid={`lab-crit-${c.id}`}
                      >
                        <div className="vc-lab-crit-top">
                          {c.passed ? (
                            <CheckCircle2 size={13} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
                          ) : (
                            <XCircle size={13} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                          )}
                          <span>
                            <MathText text={lang === 'fa' ? c.labelFa : c.labelEn} />
                          </span>
                        </div>
                        <div className="vc-lab-crit-metrics">
                          <div className="vc-lab-crit-metric-row">
                            <span className="vc-lab-crit-label">{t.labMeasured}:</span>
                            <strong
                              className="eng-ltr vc-lab-crit-val"
                              style={{ color: c.passed ? 'var(--emerald)' : 'var(--danger)' }}
                            >
                              <MathText text={keepUnitsTogether(c.measuredText)} />
                            </strong>
                          </div>
                          <div className="vc-lab-crit-metric-row">
                            <span className="vc-lab-crit-label">{t.labTarget}:</span>
                            <strong
                              className="eng-ltr vc-lab-crit-val"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              <MathText text={keepUnitsTogether(c.targetText)} />
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {evalForLab.passed && activeLab.targetBlackBoxStudio && (() => {
                    const dstMeta = TARGET_STUDIO_META[activeLab.targetBlackBoxStudio];
                    return (
                      <button
                        type="button"
                        className="vc-btn vc-btn-bbx-cta"
                        style={{ width: '100%', height: 32, justifyContent: 'center', fontSize: 11.2 }}
                        onClick={() => openBlackBoxModal()}
                        data-testid="lab-pass-blackbox-handoff-btn"
                      >
                        <PackagePlus size={13} />
                        <span>
                          {lang === 'fa'
                            ? `بسته‌بندی بلک‌باکس و نمایش در ${dstMeta.titleFa}`
                            : `Package Black-Box & Open in ${dstMeta.titleEn}`}
                        </span>
                      </button>
                    );
                  })()}

                  {evalForLab.passed && (activeSubTrack === 'digital' || activeLab.pcbFocused) && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-pcb-digital"
                      style={{ width: '100%', height: 32, justifyContent: 'center', fontSize: 11.2 }}
                      onClick={() => enterPcbMode()}
                      data-testid="lab-pass-open-pcb-btn"
                    >
                      <CircuitBoard size={13} />
                      <span>
                        {lang === 'fa'
                          ? 'طراحی و بررسی PCB این مدار'
                          : 'Design & Inspect Circuit PCB'}
                      </span>
                    </button>
                  )}

                  {evalForLab.passed && nextLab && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-primary"
                      style={{ width: '100%', height: 30, justifyContent: 'center' }}
                      onClick={handleNextLab}
                      data-testid="lab-next-btn"
                    >
                      <span>
                        {t.labNextLabBtn} (<span className="eng-ltr">#{String(nextLab.number).padStart(2, '0')}</span>)
                      </span>
                      {lang === 'fa' ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                    </button>
                  )}
                </>
              ) : (
                <div
                  style={{
                    fontSize: 11.2,
                    lineHeight: 1.5,
                    color: 'var(--text-secondary)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 7,
                    padding: '7px 9px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: 'var(--accent)',
                      marginBottom: 3,
                    }}
                  >
                    {t.labExpectedTitle}
                  </div>
                  <MathText text={expected} />
                </div>
              )}
            </div>

            {/* DRAWER ACTION FOOTER */}
            <div className="vc-active-lab-actions">
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                style={{ height: 29, justifyContent: 'center', fontSize: 11 }}
                onClick={() => evaluateActiveLab()}
                data-testid="lab-verify-btn"
              >
                <ShieldCheck size={13} />
                <span>{t.labVerifyBtn}</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 29, justifyContent: 'center', fontSize: 11 }}
                onClick={() => setViewerOpen(true)}
                data-testid="lab-drawer-schematic-btn"
              >
                <Eye size={13} style={{ color: 'var(--accent)' }} />
                <span>{lang === 'fa' ? 'مشاهده شماتیک' : 'View Schematic'}</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 29, justifyContent: 'center', fontSize: 11 }}
                onClick={handleSaveProgress}
                data-testid="lab-save-progress-btn"
              >
                <Save size={13} style={{ color: 'var(--emerald)' }} />
                <span>{lang === 'fa' ? 'ذخیره پیشرفت' : 'Save Progress'}</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 29, justifyContent: 'center', fontSize: 11 }}
                onClick={() => openLabSheet()}
                data-testid="lab-sheet-btn"
              >
                <FileText size={13} />
                <span>{t.labPaperSheetBtn}</span>
              </button>

              {ENABLE_LAB_AUTO_BUILD && (
                <button
                  type="button"
                  className="vc-btn vc-btn-autobuild"
                  style={{ height: 29, justifyContent: 'center', fontSize: 11 }}
                  onClick={() => autoBuildLab(activeLab.id)}
                  data-testid="lab-overlay-autobuild-btn"
                >
                  <Sparkles size={13} />
                  <span>{t.labAutoBuildBtn}</span>
                </button>
              )}

              <button
                type="button"
                className="vc-btn vc-btn-danger"
                style={{
                  height: 29,
                  justifyContent: 'center',
                  fontSize: 11,
                  gridColumn: ENABLE_LAB_AUTO_BUILD ? undefined : 'span 2',
                }}
                onClick={() => exitLab()}
                data-testid="lab-exit-btn"
              >
                <LogOut size={13} />
                <span>{t.labExitBtn}</span>
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* FULLSCREEN STRICTLY READ-ONLY BLUEPRINT VIEWER LAUNCHED FROM TASK DRAWER (LAZY!) */}
      {viewerOpen && (
        <Suspense fallback={null}>
          <LazyLabSchematicViewerModal
            lab={activeLab}
            onClose={() => setViewerOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
});
