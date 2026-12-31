/**
 * CircuitLoft — Phase 53 Page 2 Compact Floating Controls & Mini-Instrument Dock
 *
 * Renders at the bottom of Full-Screen 3D Page 2:
 * - Mode A (Circuit / Sensor / Actuator Breadboard):
 *   Compact low-profile dock with Live Mini SVG Oscilloscope OR Mini Digital Multimeter,
 *   2–3 direct lesson controls, Simultaneous Board X-Ray toggle/slider, and 2–3 One-Click
 *   Preset Scenarios — zero giant sidebars!
 * - Mode B (MCU & Complex Module Guided Zoom Tour):
 *   Clean cinematic tour caption dock with step progress dots, Pro Tip & Prev/Next controls.
 */

import React, { useMemo } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Gauge,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import type {
  ComponentLesson,
  LearningControlValues,
  LessonAdvancedGuide,
  LessonControlSpec,
  LessonPhysicsOutput,
  ModuleGuidedTourStep,
} from '../core/learning';
import { MathText } from './MathText';

function formatControlValue(ctrl: LessonControlSpec, value: number | boolean | undefined): string {
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  const num = typeof value === 'number' ? value : Number(ctrl.defaultValue ?? 0);
  const step = ctrl.step ?? 1;
  const decimals = step < 0.05 ? 2 : step < 1 ? 1 : 0;
  return ctrl.unit ? `${num.toFixed(decimals)} ${ctrl.unit}` : num.toFixed(decimals);
}

function fmtV(v: number): string {
  return `${v.toFixed(Math.abs(v) >= 10 ? 1 : 2)} V`;
}

function fmtI(a: number): string {
  const abs = Math.abs(a);
  if (abs < 1e-6) return '0.0 mA';
  if (abs < 1e-3) return `${(a * 1e6).toFixed(0)} µA`;
  if (abs < 1) return `${(a * 1e3).toFixed(1)} mA`;
  return `${a.toFixed(2)} A`;
}

function fmtP(w: number): string {
  const abs = Math.abs(w);
  if (abs < 1e-4) return '0 mW';
  if (abs < 1) return `${(w * 1e3).toFixed(0)} mW`;
  return `${w.toFixed(2)} W`;
}

/** Lightweight live SVG Mini-Oscilloscope plotting Input vs Output signals from LessonPhysicsOutput */
const MiniScopeSvg: React.FC<{
  physics: LessonPhysicsOutput;
  accentHex: string;
}> = ({ physics, accentHex }) => {
  const { path1, path2 } = useMemo(() => {
    const pts1 = physics.chartPoints;
    const pts2 = physics.chartPoints2 ?? [];
    const W = 200;
    const H = 68;
    const padX = 6;
    const padY = 8;

    const allPts = [...pts1, ...pts2];
    if (allPts.length < 2) {
      return { path1: `M${padX},${H / 2} L${W - padX},${H / 2}`, path2: '' };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of allPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-4);

    const toPath = (arr: Array<{ x: number; y: number }>) =>
      arr
        .map((p, idx) => {
          const sx = padX + ((p.x - minX) / spanX) * (W - padX * 2);
          const sy = H - padY - ((p.y - minY) / spanY) * (H - padY * 2);
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ');

    return {
      path1: toPath(pts1),
      path2: pts2.length >= 2 ? toPath(pts2) : '',
    };
  }, [physics]);

  return (
    <div className="vc-learn-mini-scope" dir="ltr" data-testid="learn-page2-mini-scope">
      <div className="vc-learn-mini-scope-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#38bdf8' }}>
          <Activity size={11} />
          <span>MINI SCOPE</span>
        </span>
        <span className="vc-learn-mini-scope-title">{physics.chartTitleLtr}</span>
      </div>
      <svg viewBox="0 0 200 68" className="vc-learn-mini-scope-svg" aria-hidden="true">
        <line x1="0" y1="34" x2="200" y2="34" stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
        <line x1="100" y1="0" x2="100" y2="68" stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" />
        {path2 && (
          <path d={path2} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeOpacity="0.72" />
        )}
        <path d={path1} fill="none" stroke={accentHex} strokeWidth="2.1" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

export interface LearningPage2BreadboardDockProps {
  lang: 'fa' | 'en';
  lesson: ComponentLesson;
  guide: LessonAdvancedGuide;
  controls: LearningControlValues;
  physics: LessonPhysicsOutput | null;
  boardXray: number;
  onSetControl: (key: string, value: number | boolean) => void;
  onApplyPreset: (controls: LearningControlValues, boardXray?: number) => void;
  onSetBoardXray: (val: number) => void;
  onResetBurnout: () => void;
  onGoToPage3: () => void;
}

export const LearningPage2BreadboardDock: React.FC<LearningPage2BreadboardDockProps> = ({
  lang,
  lesson,
  guide,
  controls,
  physics,
  boardXray,
  onSetControl,
  onApplyPreset,
  onSetBoardXray,
  onResetBurnout,
  onGoToPage3,
}) => {
  const isFa = lang === 'fa';
  const showScope = guide.page2MeterKind === 'scope' && physics !== null;

  return (
    <div className="vc-learn-p2-dock" data-testid="learn-page2-dock">
      {/* Start: Live Mini-Oscilloscope OR Compact Mini-Multimeter */}
      <div className="vc-learn-p2-meter-zone">
        {showScope && physics ? (
          <MiniScopeSvg physics={physics} accentHex={lesson.accentHex} />
        ) : (
          <div className="vc-learn-mini-dmm" dir="ltr" data-testid="learn-page2-mini-dmm">
            <div className="vc-learn-mini-scope-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#facc15' }}>
                <Gauge size={11} />
                <span>MINI DMM</span>
              </span>
              {physics && (
                <span
                  className={`vc-badge vc-status-${physics.statusTone}`}
                  dir={isFa ? 'rtl' : 'ltr'}
                  style={{ fontSize: 9.5, padding: '1px 6px' }}
                >
                  {isFa ? physics.statusBadgeFa : physics.statusBadgeEn}
                </span>
              )}
            </div>
            {physics && (
              <div className="vc-learn-mini-dmm-grid">
                <div><span>V</span><strong>{fmtV(physics.voltageV)}</strong></div>
                <div><span>I</span><strong>{fmtI(physics.currentA)}</strong></div>
                <div><span>P</span><strong>{fmtP(physics.powerW)}</strong></div>
                <div>
                  <span>T</span>
                  <strong style={{ color: physics.tempC > 75 ? '#ef4444' : '#34d399' }}>
                    {Math.round(physics.tempC)}°C
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}

        {physics && showScope && (
          <div className="vc-learn-p2-mini-nums eng-ltr" dir="ltr">
            <span>V: <b>{fmtV(physics.voltageV)}</b></span>
            <span>I: <b>{fmtI(physics.currentA)}</b></span>
            {typeof physics.rpm === 'number' && <span><b>{Math.round(physics.rpm)} RPM</b></span>}
            {typeof physics.outputV === 'number' && Math.abs(physics.outputV) > 0.01 && (
              <span>Vout: <b>{fmtV(physics.outputV)}</b></span>
            )}
          </div>
        )}

        {physics?.burnedOut && (
          <button
            type="button"
            className="vc-btn vc-btn-danger"
            style={{ height: 28, paddingInline: 9, fontSize: 11, marginTop: 4 }}
            onClick={onResetBurnout}
            data-testid="learn-p2-reset-burnout"
          >
            <Flame size={12} />
            <RotateCcw size={11} />
            <span>{isFa ? 'تعویض قطعه سوخته' : 'Replace Burned Part'}</span>
          </button>
        )}
      </div>

      {/* Center: 2–3 Direct Interactive Controls + Live Board X-Ray Slider */}
      <div className="vc-learn-p2-controls-zone">
        {lesson.controls.map((ctrl) => {
          const val = controls[ctrl.key] ?? ctrl.defaultValue;
          const label = isFa ? ctrl.labelFa : ctrl.labelEn;

          if (ctrl.kind === 'slider') {
            const numVal = typeof val === 'number' ? val : Number(ctrl.defaultValue);
            return (
              <label key={ctrl.key} className="vc-learn-p2-ctrl">
                <div className="vc-learn-p2-ctrl-head">
                  <span><MathText text={label} /></span>
                  <strong className="eng-ltr">{formatControlValue(ctrl, numVal)}</strong>
                </div>
                <input
                  type="range"
                  className="vc-learn-range"
                  min={ctrl.min ?? 0}
                  max={ctrl.max ?? 100}
                  step={ctrl.step ?? 1}
                  value={numVal}
                  onChange={(e) => onSetControl(ctrl.key, Number(e.target.value))}
                  data-testid={`learn-p2-ctrl-${ctrl.key}`}
                />
              </label>
            );
          }

          if (ctrl.kind === 'choice' && ctrl.options) {
            const curNum = typeof val === 'number' ? val : Number(ctrl.defaultValue);
            return (
              <div key={ctrl.key} className="vc-learn-p2-ctrl">
                <div className="vc-learn-p2-ctrl-head">
                  <span><MathText text={label} /></span>
                </div>
                <div className="vc-learn-p2-choice-row">
                  {ctrl.options.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`vc-learn-p2-chip ${curNum === opt.value ? 'active' : ''}`}
                      onClick={() => onSetControl(ctrl.key, opt.value)}
                      data-testid={`learn-p2-ctrl-${ctrl.key}-${opt.value}`}
                    >
                      <MathText text={isFa ? opt.labelFa : opt.labelEn} />
                    </button>
                  ))}
                </div>
              </div>
            );
          }

          const boolVal = Boolean(val);
          return (
            <div key={ctrl.key} className="vc-learn-p2-ctrl">
              <button
                type="button"
                className={`vc-btn ${boolVal ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 30, justifyContent: 'space-between', paddingInline: 10, fontSize: 11.5 }}
                onClick={() => onSetControl(ctrl.key, !boolVal)}
                data-testid={`learn-p2-ctrl-${ctrl.key}`}
              >
                <span><MathText text={label} /></span>
                <span className={`vc-badge eng-ltr ${boolVal ? 'vc-badge-emerald' : ''}`} style={{ fontSize: 10 }}>
                  {boolVal ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          );
        })}

        {/* Live Simultaneous X-Ray directly on the Breadboard! */}
        <label className="vc-learn-p2-ctrl vc-learn-p2-xray-ctrl">
          <div className="vc-learn-p2-ctrl-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#38bdf8' }}>
              <Eye size={12} />
              <span>{isFa ? 'X-Ray روی برد' : 'Board X-Ray'}</span>
            </span>
            <strong className="eng-ltr">{Math.round(boardXray * 100)}%</strong>
          </div>
          <input
            type="range"
            className="vc-learn-range"
            min={0}
            max={1}
            step={0.05}
            value={boardXray}
            onChange={(e) => onSetBoardXray(Number(e.target.value))}
            data-testid="learn-p2-board-xray"
          />
        </label>
      </div>

      {/* End: 2–3 One-Click Preset Scenarios + Page 3 CTA */}
      <div className="vc-learn-p2-presets-zone">
        <div className="vc-learn-p2-presets-title">
          <Sparkles size={11} style={{ color: 'var(--accent)' }} />
          <span>{isFa ? 'سناریوی آماده' : 'Quick Scenarios'}</span>
        </div>
        <div className="vc-learn-p2-presets-list">
          {guide.scenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              className={`vc-learn-preset-btn tone-${sc.tone}`}
              onClick={() => onApplyPreset(sc.controls, sc.boardXray)}
              data-testid={`learn-p2-preset-${sc.id}`}
            >
              <MathText text={isFa ? sc.labelFa : sc.labelEn} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="vc-btn vc-btn-primary"
          style={{ height: 29, paddingInline: 11, fontSize: 11, width: '100%', justifyContent: 'center' }}
          onClick={onGoToPage3}
          data-testid="learn-p2-to-p3-btn"
        >
          <span>{isFa ? 'صفحه ۳: دیتاشیت و معادلات' : 'Page 3: Datasheet & Math'}</span>
          {isFa ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
        </button>
      </div>
    </div>
  );
};

export interface LearningPage2TourDockProps {
  lang: 'fa' | 'en';
  titleFa: string;
  titleEn: string;
  steps: ModuleGuidedTourStep[];
  activeStepIdx: number;
  onSelectStep: (idx: number) => void;
  onGoToPage3: () => void;
}

export const LearningPage2TourDock: React.FC<LearningPage2TourDockProps> = ({
  lang,
  titleFa,
  titleEn,
  steps,
  activeStepIdx,
  onSelectStep,
  onGoToPage3,
}) => {
  const isFa = lang === 'fa';
  const safeIdx = Math.max(0, Math.min(activeStepIdx, steps.length - 1));
  const step = steps[safeIdx];
  if (!step) return null;

  return (
    <div className="vc-learn-tour-dock" data-testid="learn-module-tour-dock">
      <div className="vc-learn-tour-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          <span
            className="vc-badge eng-ltr"
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              color: step.accentHex ?? '#38bdf8',
              borderColor: step.accentHex ?? 'var(--border-accent)',
            }}
          >
            <Tag size={10} />
            <span>{step.badgeLtr}</span>
          </span>
          <strong className="vc-learn-tour-title">
            <MathText text={isFa ? step.titleFa : step.titleEn} />
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontSize: 10.5, fontWeight: 800 }}>
            {safeIdx + 1} / {steps.length}
          </span>
          <span className="vc-learn-tour-sub">{isFa ? titleFa : titleEn}</span>
        </div>
      </div>

      <div className="vc-learn-tour-body">
        <p className="vc-learn-tour-desc">
          <MathText text={isFa ? step.bodyFa : step.bodyEn} />
        </p>
        <div className="vc-learn-tour-tip">
          <Lightbulb size={13} style={{ color: '#f59e0b', flexShrink: 0 }} />
          <span><MathText text={isFa ? step.tipFa : step.tipEn} /></span>
        </div>
      </div>

      <div className="vc-learn-tour-footer">
        <div className="vc-inst-step-dots" role="tablist">
          {steps.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={idx === safeIdx}
              className={`vc-inst-step-dot ${idx === safeIdx ? 'active' : idx < safeIdx ? 'done' : ''}`}
              onClick={() => onSelectStep(idx)}
              title={isFa ? st.titleFa : st.titleEn}
              data-testid={`learn-tour-dot-${idx}`}
            />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 30, paddingInline: 11, fontSize: 11.5 }}
            disabled={safeIdx <= 0}
            onClick={() => onSelectStep(safeIdx - 1)}
            data-testid="learn-tour-prev"
          >
            {isFa ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            <span>{isFa ? 'قبلی' : 'Prev'}</span>
          </button>

          {safeIdx < steps.length - 1 ? (
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 30, paddingInline: 12, fontSize: 11.5 }}
              onClick={() => onSelectStep(safeIdx + 1)}
              data-testid="learn-tour-next"
            >
              <span>{isFa ? 'بخش بعدی' : 'Next Stop'}</span>
              {isFa ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 30, paddingInline: 12, fontSize: 11.5 }}
              onClick={onGoToPage3}
              data-testid="learn-tour-to-p3"
            >
              <span>{isFa ? 'صفحه ۳: دیتاشیت و معادلات' : 'Page 3: Datasheet'}</span>
              {isFa ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
