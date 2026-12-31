/**
 * CircuitLoft — RIGOL DS1054Z Card-Row Numeric & Quick-Controls Mini-HUD
 *
 * Clean single-band bordered card box sitting squarely below the bottom edge of the 3D RIGOL chassis:
 * - Zero top strip / zero circular rotary knobs — every parameter card holds direct numeric inputs
 *   and 1-2-5 preset dropdowns neatly side-by-side (CHx V/div, V.POS, Coupling/1x-10x, TIME/div, H.POS, TRIG).
 * - Important controls brought cleanly alongside the cards in two compact 2-subrow cards:
 *   CH1-CH4 channel selector (with live enable dot + hole badge) and MEAS / ALL / 4/6 / DISP / CURS /
 *   RUN / AUTO / DEF / Collapse / Exit.
 * - Preserves 1-click 3D LCD screen zoom directly on the RIGOL screen.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Gauge,
  LayoutGrid,
  LogOut,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { parseEngineeringValue } from '../core/colorCodes';
import {
  MAX_RIGOL_MEASUREMENTS,
  RIGOL_MEASUREMENT_CATALOG,
  type RigolChannelId,
  type RigolMeasurementSpec,
} from '../core/contracts';
import type { RigolCoupling, RigolTriggerMode } from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';

function formatVScale(v: number): string {
  if (v < 1) return `${Number((v * 1000).toFixed(1))} mV`;
  return `${Number(v.toFixed(2))} V`;
}

function formatTimeScaleUs(us: number): string {
  if (us < 1) return `${Number((us * 1000).toFixed(1))} ns`;
  if (us >= 1_000_000) return `${Number((us / 1_000_000).toFixed(2))} s`;
  if (us >= 1_000) return `${Number((us / 1_000).toFixed(2))} ms`;
  return `${Number(us.toFixed(2))} µs`;
}

/** Thin outer gate: ZERO rigol subscriptions while RIGOL is not focused */
export const RigolMiniHud: React.FC = React.memo(() => {
  const isRigolFocused = useStudioStore((s) => {
    if (!s.focusedInstrumentId) return false;
    return s.instruments.some(
      (i) => i.id === s.focusedInstrumentId && i.catalogId === 'inst-rigol-ds1054z'
    );
  });
  const hasExactEdit = useStudioStore((s) => s.rigolExactEdit !== null);

  if (!isRigolFocused && !hasExactEdit) return null;

  return <RigolMiniHudBody />;
});

const RigolMiniHudBody: React.FC = React.memo(() => {
  const lang = useStudioStore((s) => s.lang);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const instruments = useStudioStore((s) => s.instruments);
  const rigolExactEdit = useStudioStore((s) => s.rigolExactEdit);
  const rigol = useStudioStore((s) => s.rigol);

  const toggleRigolRunStop = useStudioStore((s) => s.toggleRigolRunStop);
  const triggerRigolAuto = useStudioStore((s) => s.triggerRigolAuto);
  const setRigolActiveChannel = useStudioStore((s) => s.setRigolActiveChannel);
  const toggleRigolChannel = useStudioStore((s) => s.toggleRigolChannel);
  const setRigolChannelVScale = useStudioStore((s) => s.setRigolChannelVScale);
  const setRigolChannelOffset = useStudioStore((s) => s.setRigolChannelOffset);
  const setRigolChannelCoupling = useStudioStore((s) => s.setRigolChannelCoupling);
  const setRigolChannelProbeAttenuation = useStudioStore((s) => s.setRigolChannelProbeAttenuation);
  const setRigolTimeScale = useStudioStore((s) => s.setRigolTimeScale);
  const setRigolHPos = useStudioStore((s) => s.setRigolHPos);
  const setRigolTrigChannel = useStudioStore((s) => s.setRigolTrigChannel);
  const setRigolTrigLevel = useStudioStore((s) => s.setRigolTrigLevel);
  const setRigolTrigMode = useStudioStore((s) => s.setRigolTrigMode);
  const toggleRigolTrigSlope = useStudioStore((s) => s.toggleRigolTrigSlope);
  const toggleRigolMeasure = useStudioStore((s) => s.toggleRigolMeasure);
  const toggleRigolAllMeasure = useStudioStore((s) => s.toggleRigolAllMeasure);
  const toggleRigolMeasurement = useStudioStore((s) => s.toggleRigolMeasurement);
  const toggleRigolCursor = useStudioStore((s) => s.toggleRigolCursor);
  const resetRigolDefaults = useStudioStore((s) => s.resetRigolDefaults);
  const toggleRigolDisplayMenu = useStudioStore((s) => s.toggleRigolDisplayMenu);
  const toggleRigolMeasureMenu = useStudioStore((s) => s.toggleRigolMeasureMenu);
  const setRigolGridBrightness = useStudioStore((s) => s.setRigolGridBrightness);
  const toggleRigolDisplayVectors = useStudioStore((s) => s.toggleRigolDisplayVectors);
  const toggleRigolPersistence = useStudioStore((s) => s.toggleRigolPersistence);
  const toggleRigolBwLimit = useStudioStore((s) => s.toggleRigolBwLimit);
  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);
  const requestRigolExactEdit = useStudioStore((s) => s.requestRigolExactEdit);

  const activeCh = rigol.activeCh;
  const chState = rigol.channels[activeCh];

  const [vInput, setVInput] = useState(formatVScale(chState.vScale));
  const [tInput, setTInput] = useState(formatTimeScaleUs(rigol.timeScaleUs));
  const [trigInput, setTrigInput] = useState(String(rigol.trigLevel));
  const [offsetInput, setOffsetInput] = useState(String(chState.offsetDivs));
  const [hPosInput, setHPosInput] = useState(String(rigol.hPosDivs));
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const measurePopoverOpen = Boolean(rigol.measureMenuOpen);
  const displayPopoverOpen = Boolean(rigol.displayMenuOpen);

  const voltageMetrics = useMemo(
    () => RIGOL_MEASUREMENT_CATALOG.filter((m) => m.unit === 'V'),
    []
  );
  const timeMetrics = useMemo(
    () => RIGOL_MEASUREMENT_CATALOG.filter((m) => m.unit !== 'V'),
    []
  );

  const hudRef = useRef<HTMLElement | null>(null);
  const vInputRef = useRef<HTMLInputElement | null>(null);
  const tInputRef = useRef<HTMLInputElement | null>(null);
  const trigInputRef = useRef<HTMLInputElement | null>(null);
  const offsetInputRef = useRef<HTMLInputElement | null>(null);
  const hPosInputRef = useRef<HTMLInputElement | null>(null);
  const [popoverGeom, setPopoverGeom] = useState<{ bottom: number; maxHeight: number }>({
    bottom: 126,
    maxHeight: 440,
  });

  // Dynamically seat floating Display / Measure popovers cleanly 10px above the single card-row HUD
  useLayoutEffect(() => {
    if (!measurePopoverOpen && !displayPopoverOpen) return;
    const syncGeom = () => {
      const el = hudRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const topBarEl = document.querySelector('.vc-topbar');
      const topClearance = Math.ceil((topBarEl?.getBoundingClientRect().bottom ?? 104) + 12);
      const bottom = Math.max(108, Math.ceil(window.innerHeight - r.top + 10));
      const maxHeight = Math.max(150, Math.floor(r.top - topClearance));
      setPopoverGeom((prev) =>
        prev.bottom === bottom && prev.maxHeight === maxHeight ? prev : { bottom, maxHeight }
      );
    };
    syncGeom();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncGeom) : null;
    if (ro && hudRef.current) ro.observe(hudRef.current);
    const topBarEl = document.querySelector('.vc-topbar');
    if (ro && topBarEl) ro.observe(topBarEl);
    window.addEventListener('resize', syncGeom);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncGeom);
    };
  }, [measurePopoverOpen, displayPopoverOpen, activeCh, lang]);

  useEffect(() => {
    setVInput(formatVScale(chState.vScale));
  }, [chState.vScale, activeCh]);

  useEffect(() => {
    setOffsetInput(String(chState.offsetDivs));
  }, [chState.offsetDivs, activeCh]);

  useEffect(() => {
    setTInput(formatTimeScaleUs(rigol.timeScaleUs));
  }, [rigol.timeScaleUs]);

  useEffect(() => {
    setHPosInput(String(rigol.hPosDivs));
  }, [rigol.hPosDivs]);

  useEffect(() => {
    setTrigInput(String(rigol.trigLevel));
  }, [rigol.trigLevel]);

  useEffect(() => {
    if (!focusedInstrumentId) {
      setPanelCollapsed(false);
    }
  }, [focusedInstrumentId]);

  useEffect(() => {
    if (rigolExactEdit) {
      setPanelCollapsed(false);
    }
  }, [rigolExactEdit]);

  useEffect(() => {
    if (!rigolExactEdit) return;
    if (rigolExactEdit.channel) {
      setRigolActiveChannel(rigolExactEdit.channel);
    }
    const timer = window.setTimeout(() => {
      const target =
        rigolExactEdit.field === 'vScale'
          ? vInputRef.current
          : rigolExactEdit.field === 'timeScaleUs'
            ? tInputRef.current
            : rigolExactEdit.field === 'trigLevel'
              ? trigInputRef.current
              : offsetInputRef.current;
      target?.focus();
      target?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [rigolExactEdit, setRigolActiveChannel]);

  const focusedInst = focusedInstrumentId
    ? instruments.find((i) => i.id === focusedInstrumentId) ?? null
    : null;
  const isRigolFocused = focusedInst?.catalogId === 'inst-rigol-ds1054z';

  if (!isRigolFocused && !rigolExactEdit) return null;

  const t = getTranslations(lang);
  const selectedMeasurements = rigol.selectedMeasurements ?? [];

  const commitVScale = () => {
    const parsed = parseEngineeringValue(vInput, 'V');
    if (parsed !== null && parsed > 0) setRigolChannelVScale(activeCh, parsed);
    else setVInput(formatVScale(chState.vScale));
  };

  const commitTimeScale = () => {
    const trimmed = tInput.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const val = parseFloat(trimmed);
      if (Number.isFinite(val) && val > 0) {
        setRigolTimeScale(val);
        return;
      }
    }
    const parsedSeconds = parseEngineeringValue(trimmed, 's');
    if (parsedSeconds !== null && parsedSeconds > 0) {
      setRigolTimeScale(parsedSeconds * 1_000_000);
    } else {
      setTInput(formatTimeScaleUs(rigol.timeScaleUs));
    }
  };

  const commitTrigLevel = () => {
    const parsed = parseEngineeringValue(trigInput, 'V');
    if (parsed !== null) setRigolTrigLevel(parsed);
    else setTrigInput(String(rigol.trigLevel));
  };

  const commitOffset = () => {
    const parsed = parseFloat(offsetInput);
    if (Number.isFinite(parsed)) setRigolChannelOffset(activeCh, parsed);
    else setOffsetInput(String(chState.offsetDivs));
  };

  const commitHPos = () => {
    const parsed = parseFloat(hPosInput);
    if (Number.isFinite(parsed)) setRigolHPos(parsed);
    else setHPosInput(String(rigol.hPosDivs));
  };

  const handleExit = () => {
    if (measurePopoverOpen) toggleRigolMeasureMenu();
    if (displayPopoverOpen) toggleRigolDisplayMenu();
    requestRigolExactEdit(null);
    setFocusedInstrument(null);
  };

  if (panelCollapsed && !rigolExactEdit) {
    return (
      <section
        className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
        aria-label={t.rigolTitle}
        data-testid="rigol-mini-hud-collapsed"
      >
        <span className="vc-hud-collapsed-title eng-ltr">RIGOL DS1054Z</span>
        <span className="vc-hud-collapsed-meta eng-ltr">
          CH{activeCh} · {formatVScale(chState.vScale)}/div · {formatTimeScaleUs(rigol.timeScaleUs)}/div
        </span>
        <button
          type="button"
          className="vc-btn vc-btn-active"
          style={{ height: 26, fontSize: 11, paddingInline: 9 }}
          onClick={() => setPanelCollapsed(false)}
          data-testid="rigol-expand-hud-btn"
        >
          <ChevronUp size={13} />
          <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
        </button>
        <button
          type="button"
          className="vc-btn vc-btn-surface"
          style={{ height: 26, fontSize: 11, paddingInline: 8 }}
          onClick={handleExit}
          data-testid="rigol-exit-focus-btn"
        >
          <LogOut size={12} />
          <span>{t.rigolExitFocus}</span>
        </button>
      </section>
    );
  }

  return (
    <>
      {/* FLOATING DISPLAY SETTINGS POPOVER */}
      {displayPopoverOpen && (
        <div
          className="vc-measure-popover vc-glass"
          style={{ bottom: popoverGeom.bottom, maxHeight: popoverGeom.maxHeight }}
          role="dialog"
          aria-label="RIGOL Display Settings"
          data-testid="rigol-display-popover"
        >
          <div className="vc-settings-header" style={{ paddingBottom: 7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Monitor size={14} style={{ color: 'var(--accent)' }} />
              <span>{lang === 'fa' ? 'تنظیمات صفحه اسیلوسکوپ (DISPLAY)' : 'RIGOL Display & Acquisition'}</span>
            </div>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => toggleRigolDisplayMenu()}
              aria-label="Close Display Settings"
            >
              <X size={13} />
            </button>
          </div>

          <div className="vc-field" style={{ gap: 4 }}>
            <div className="vc-field-label">
              <span>{lang === 'fa' ? 'روشنایی شبکه (Grid Brightness)' : 'Grid Brightness'}</span>
              <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                {Math.round((rigol.gridBrightness ?? 0.65) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={Math.round((rigol.gridBrightness ?? 0.65) * 100)}
              onChange={(e) => setRigolGridBrightness(Number(e.target.value) / 100)}
              className="vc-learn-range"
              data-testid="rigol-grid-slider"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button
              type="button"
              className={`vc-btn ${rigol.displayVectors !== false ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30, fontSize: 11, justifyContent: 'space-between', paddingInline: 9 }}
              onClick={() => toggleRigolDisplayVectors()}
              data-testid="rigol-vectors-btn"
            >
              <span className="eng-ltr">TYPE</span>
              <strong className="eng-ltr">{rigol.displayVectors !== false ? 'VECTORS' : 'DOTS'}</strong>
            </button>
            <button
              type="button"
              className={`vc-btn ${rigol.persistence ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30, fontSize: 11, justifyContent: 'space-between', paddingInline: 9 }}
              onClick={() => toggleRigolPersistence()}
              data-testid="rigol-persist-btn"
            >
              <span className="eng-ltr">PERSIST</span>
              <strong className="eng-ltr">{rigol.persistence ? 'ON' : 'OFF'}</strong>
            </button>
            <button
              type="button"
              className={`vc-btn ${rigol.bwLimit ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30, fontSize: 11, justifyContent: 'space-between', paddingInline: 9 }}
              onClick={() => toggleRigolBwLimit()}
              data-testid="rigol-bwl-btn"
            >
              <span className="eng-ltr">BW 20MHz</span>
              <strong className="eng-ltr">{rigol.bwLimit ? 'ON' : 'OFF'}</strong>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, fontSize: 11, justifyContent: 'center', color: '#fbbf24', borderColor: 'rgba(251,191,36,0.45)' }}
              onClick={() => resetRigolDefaults()}
              data-testid="rigol-popover-default-btn"
            >
              <RotateCcw size={12} />
              <span className="eng-ltr">DEFAULT</span>
            </button>
          </div>
        </div>
      )}

      {/* FLOATING MEASURE SETUP POPOVER */}
      {measurePopoverOpen && (
        <div
          className="vc-measure-popover vc-measure-popover-wide vc-glass"
          style={{ bottom: popoverGeom.bottom, maxHeight: popoverGeom.maxHeight }}
          role="dialog"
          aria-label={t.rigolMeasureSetup}
          data-testid="rigol-measure-popover"
        >
          <div className="vc-settings-header" style={{ paddingBottom: 7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
              <span>{t.rigolMeasureSetup}</span>
              <span className="vc-badge vc-badge-accent eng-ltr">
                {selectedMeasurements.length} / {MAX_RIGOL_MEASUREMENTS}
              </span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className={`vc-btn ${rigol.showAllMeasure ? 'vc-btn-primary' : 'vc-btn-surface'}`}
                style={{ height: 24, fontSize: 10.5, paddingInline: 8, gap: 4 }}
                aria-pressed={Boolean(rigol.showAllMeasure)}
                onClick={() => toggleRigolAllMeasure()}
                data-testid="rigol-popover-all-measure-btn"
              >
                <LayoutGrid size={11} />
                <span>{t.rigolAllMeasure}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-icon"
                style={{ width: 24, height: 24 }}
                onClick={() => toggleRigolMeasureMenu()}
                aria-label="Close Measure Setup"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {t.rigolMeasureLimitHint}
          </span>

          {([
            { key: 'volt', title: t.rigolMeasureVoltageGroup, items: voltageMetrics },
            { key: 'time', title: t.rigolMeasureTimeGroup, items: timeMetrics },
          ] as Array<{ key: string; title: string; items: RigolMeasurementSpec[] }>).map((grp) => (
            <div key={grp.key} className="vc-measure-group">
              <div className="vc-measure-group-title">{grp.title}</div>
              <div className="vc-measure-grid">
                {grp.items.map((spec) => {
                  const checked = selectedMeasurements.includes(spec.id);
                  const atLimit = !checked && selectedMeasurements.length >= MAX_RIGOL_MEASUREMENTS;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      disabled={atLimit}
                      className={`vc-measure-opt ${checked ? 'active' : ''}`}
                      onClick={() => {
                        if (!rigol.showMeasure && !checked) toggleRigolMeasure();
                        toggleRigolMeasurement(spec.id);
                      }}
                      data-testid={`rigol-meas-opt-${spec.id}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 4,
                            border: `1.5px solid ${checked ? 'var(--accent)' : 'var(--border-strong)'}`,
                            background: checked ? 'var(--accent)' : 'transparent',
                            color: 'var(--text-on-accent)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {checked && <Check size={10} strokeWidth={3} />}
                        </span>
                        <span className="eng-ltr" style={{ fontWeight: 700, fontSize: 11 }}>
                          {spec.shortLabel}
                        </span>
                      </div>
                      <span style={{ fontSize: 9.8, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {t.rigolMeasurements[spec.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SINGLE CARD-ROW RIGOL HUD (Zero top strip, zero circular rotary knobs — pure numeric cards + important controls) */}
      <section
        ref={hudRef}
        className="vc-rigol-hud vc-rigol-hud-cardbar vc-glass"
        aria-label={t.rigolTitle}
        data-testid="rigol-mini-hud"
      >
        <div className="vc-rigol-cardbar-row" dir="ltr">
          {/* 1. Compact CH1–CH4 2x2 Channel Selector Card */}
          <div className="vc-rigol-param-card vc-rigol-ch-card eng-ltr">
            <div className="vc-rigol-ch-grid">
              {([1, 2, 3, 4] as RigolChannelId[]).map((ch) => {
                const c = rigol.channels[ch];
                const isAct = ch === activeCh;
                const holeLabel =
                  c.probeTarget?.kind === 'hole'
                    ? c.probeTarget.holeId
                    : c.probeTarget?.kind === 'cal-lug'
                      ? 'CAL'
                      : null;
                return (
                  <div
                    key={ch}
                    role="button"
                    tabIndex={0}
                    className={`vc-rigol-ch-mini ${isAct ? 'active' : ''}`}
                    style={{ color: c.colorHex, opacity: c.enabled || isAct ? 1 : 0.52 }}
                    onClick={() => setRigolActiveChannel(ch)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setRigolActiveChannel(ch);
                      }
                    }}
                    title={holeLabel ? `CH${ch} (${holeLabel})` : `CH${ch}`}
                    data-testid={`rigol-ch${ch}-tab`}
                  >
                    <span
                      className={`vc-rigol-ch-dot ${c.enabled ? 'on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleRigolChannel(ch);
                      }}
                    />
                    <span>CH{ch}</span>
                    {holeLabel && <span className="vc-rigol-ch-hole">{holeLabel}</span>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. CHx V/div Direct Numeric Input Card (free-entry scale, no dropdown list) */}
          <div className={`vc-rigol-param-card eng-ltr ${rigolExactEdit?.field === 'vScale' ? 'highlight' : ''}`}>
            <span className="vc-rigol-card-title" style={{ color: chState.colorHex }}>
              CH{activeCh} V/div
            </span>
            <div className="vc-rigol-card-inline">
              <input
                ref={vInputRef}
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 76, height: 24, fontSize: 11.5 }}
                value={vInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setVInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitVScale();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitVScale}
                aria-label="Exact V/div"
                data-testid="rigol-vscale-input"
              />
            </div>
          </div>

          {/* 3. V.POS Numeric Card */}
          <div className={`vc-rigol-param-card eng-ltr ${rigolExactEdit?.field === 'offsetDivs' ? 'highlight' : ''}`}>
            <span className="vc-rigol-card-title">V.POS</span>
            <div className="vc-rigol-card-inline">
              <input
                ref={offsetInputRef}
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 46, height: 24, fontSize: 11.2 }}
                value={offsetInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setOffsetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitOffset();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitOffset}
                aria-label="Vertical Offset (divs)"
                data-testid="rigol-offset-input"
              />
              <span className="vc-daw-label">div</span>
            </div>
          </div>

          {/* 4. DC/AC/GND + 1×/10× Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-seg vc-rigol-mini-seg">
              {(['DC', 'AC', 'GND'] as RigolCoupling[]).map((cp) => (
                <button
                  key={cp}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${chState.coupling === cp ? 'active' : ''}`}
                  onClick={() => setRigolChannelCoupling(activeCh, cp)}
                >
                  {cp}
                </button>
              ))}
            </div>
            <div className="vc-seg vc-rigol-mini-seg">
              {([1, 10] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${chState.probeAttenuation === a ? 'active' : ''}`}
                  onClick={() => setRigolChannelProbeAttenuation(activeCh, a)}
                >
                  {a}×
                </button>
              ))}
            </div>
          </div>

          {/* 5. TIME/div Direct Numeric Input Card (free-entry timebase, no dropdown list) */}
          <div className={`vc-rigol-param-card eng-ltr ${rigolExactEdit?.field === 'timeScaleUs' ? 'highlight' : ''}`}>
            <span className="vc-rigol-card-title" style={{ color: '#38bdf8' }}>
              TIME/div
            </span>
            <div className="vc-rigol-card-inline">
              <input
                ref={tInputRef}
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 80, height: 24, fontSize: 11.5 }}
                value={tInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setTInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitTimeScale();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitTimeScale}
                aria-label="Exact Time/div"
                data-testid="rigol-timescale-input"
              />
            </div>
          </div>

          {/* 6. H.POS Numeric Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title">H.POS</span>
            <div className="vc-rigol-card-inline">
              <input
                ref={hPosInputRef}
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 46, height: 24, fontSize: 11.2 }}
                value={hPosInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setHPosInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitHPos();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitHPos}
                aria-label="Horizontal Position (divs)"
                data-testid="rigol-hpos-input"
              />
              <span className="vc-daw-label">div</span>
            </div>
          </div>

          {/* 7. TRIG Direct Numeric + Channel/Mode/Slope Card (no circular knob) */}
          <div className={`vc-rigol-param-card eng-ltr ${rigolExactEdit?.field === 'trigLevel' ? 'highlight' : ''}`}>
            <div className="vc-rigol-card-inline" style={{ gap: 3 }}>
              <span className="vc-rigol-card-title" style={{ marginRight: 2 }}>TRIG</span>
              <select
                className="vc-select eng-ltr"
                style={{ height: 20, padding: '0 2px', fontSize: 10 }}
                value={rigol.trigCh}
                onChange={(e) => setRigolTrigChannel(Number(e.target.value) as RigolChannelId)}
                aria-label="Trigger Channel"
              >
                {([1, 2, 3, 4] as RigolChannelId[]).map((ch) => (
                  <option key={ch} value={ch}>CH{ch}</option>
                ))}
              </select>
              <select
                className="vc-select eng-ltr"
                style={{ height: 20, padding: '0 2px', fontSize: 10 }}
                value={rigol.trigMode}
                onChange={(e) => setRigolTrigMode(e.target.value as RigolTriggerMode)}
                aria-label="Trigger Mode"
              >
                <option value="AUTO">AUTO</option>
                <option value="NORMAL">NORM</option>
                <option value="SINGLE">SING</option>
              </select>
              <button
                type="button"
                className="vc-daw-step eng-ltr"
                style={{ width: 20, height: 20, fontSize: 11 }}
                onClick={() => toggleRigolTrigSlope()}
                title="Trigger Slope"
              >
                {rigol.trigSlope === 'rising' ? '↗' : '↘'}
              </button>
            </div>
            <div className="vc-rigol-card-inline" style={{ gap: 4 }}>
              <input
                ref={trigInputRef}
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 64, height: 22, fontSize: 11 }}
                value={trigInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setTrigInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitTrigLevel();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitTrigLevel}
                aria-label="Trigger Level (V)"
                data-testid="rigol-triglevel-input"
              />
              <span className="vc-daw-label">V</span>
            </div>
          </div>

          {/* 8. Important Actions Card (MEAS / ALL / 4/6 / DISP / CURS on top; RUN / AUTO / DEF / Hide / Exit below) */}
          <div className="vc-rigol-param-card vc-rigol-actions-card">
            <div className="vc-rigol-act-subrow">
              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${rigol.showMeasure ? 'vc-btn-active' : 'vc-btn-surface'}`}
                onClick={() => toggleRigolMeasure()}
                title={t.rigolMeasure}
                data-testid="rigol-measure-btn"
              >
                <Gauge size={11} />
                <span className="eng-ltr">MEAS</span>
              </button>

              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${rigol.showAllMeasure ? 'vc-btn-primary' : 'vc-btn-surface'}`}
                aria-pressed={Boolean(rigol.showAllMeasure)}
                onClick={() => toggleRigolAllMeasure()}
                title={lang === 'fa' ? 'نمایش هر ۱۵ کمیت هم‌زمان روی صفحه' : 'Display all 15 measurements on LCD'}
                data-testid="rigol-all-measure-btn"
              >
                <LayoutGrid size={11} />
                <span>{lang === 'fa' ? 'همه' : 'ALL'}</span>
              </button>

              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${measurePopoverOpen ? 'vc-btn-active' : 'vc-btn-surface'}`}
                onClick={() => toggleRigolMeasureMenu()}
                title={t.rigolMeasureSetup}
                aria-expanded={measurePopoverOpen}
                data-testid="rigol-measure-setup-btn"
              >
                <SlidersHorizontal size={11} />
                <span className="eng-ltr">
                  {selectedMeasurements.length}/{MAX_RIGOL_MEASUREMENTS}
                </span>
              </button>

              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${displayPopoverOpen ? 'vc-btn-active' : 'vc-btn-surface'}`}
                onClick={() => toggleRigolDisplayMenu()}
                title={lang === 'fa' ? 'تنظیمات صفحه DISPLAY' : 'RIGOL Display & Grid Settings'}
                aria-expanded={displayPopoverOpen}
                data-testid="rigol-display-btn"
              >
                <Monitor size={11} />
                <span className="eng-ltr">DISP</span>
              </button>

              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${rigol.showCursor ? 'vc-btn-active' : 'vc-btn-surface'}`}
                onClick={() => toggleRigolCursor()}
                title={t.rigolCursor}
                data-testid="rigol-cursor-btn"
              >
                <Crosshair size={11} />
                <span className="eng-ltr">CURS</span>
              </button>
            </div>

            <div className="vc-rigol-act-subrow">
              <button
                type="button"
                className={`vc-btn vc-rigol-act-btn ${rigol.running ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={
                  rigol.running
                    ? { borderColor: 'rgba(16, 185, 129, 0.5)', color: '#34d399' }
                    : { borderColor: 'rgba(244, 63, 94, 0.45)', color: '#fb7185' }
                }
                onClick={() => toggleRigolRunStop()}
                title={rigol.running ? t.rigolRun : t.rigolStop}
                data-testid="rigol-runstop-btn"
              >
                {rigol.running ? <Play size={10} /> : <Pause size={10} />}
                <span className="eng-ltr">{rigol.running ? 'RUN' : 'STOP'}</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface vc-rigol-act-btn"
                style={{ borderColor: 'rgba(16, 185, 129, 0.42)', color: '#6ee7b7' }}
                onClick={() => triggerRigolAuto()}
                title={t.rigolAuto}
                data-testid="rigol-auto-btn"
              >
                <Sparkles size={10} />
                <span className="eng-ltr">AUTO</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface vc-rigol-act-btn"
                style={{ color: '#fbbf24' }}
                onClick={() => resetRigolDefaults()}
                title={lang === 'fa' ? 'بازنشانی تنظیمات اسیلوسکوپ' : 'Default Setup'}
                data-testid="rigol-default-btn"
              >
                <RotateCcw size={10} />
                <span className="eng-ltr">DEF</span>
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface vc-rigol-act-btn"
                style={{ paddingInline: 6 }}
                onClick={() => {
                  if (measurePopoverOpen) toggleRigolMeasureMenu();
                  if (displayPopoverOpen) toggleRigolDisplayMenu();
                  setPanelCollapsed(true);
                }}
                title={lang === 'fa' ? 'جمع کردن پنل پایینی' : 'Collapse bottom panel'}
                aria-label={lang === 'fa' ? 'جمع کردن پنل پایینی' : 'Collapse bottom panel'}
                data-testid="rigol-collapse-hud-btn"
              >
                <ChevronDown size={12} />
              </button>

              <button
                type="button"
                className="vc-btn vc-btn-surface vc-rigol-act-btn"
                onClick={handleExit}
                title={t.rigolExitFocus}
                data-testid="rigol-exit-focus-btn"
              >
                <LogOut size={10} />
                <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
});
