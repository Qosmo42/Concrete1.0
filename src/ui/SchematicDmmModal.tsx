/**
 * CircuitLoft 3.0 — Phase 16 Full 9-Mode Hardware-Style 2D ROLLS MU118 Digital Multimeter
 *
 * Strictly code-split into Vite's lazy `'schematic-studio'` chunk (0 bytes on boot).
 * Features:
 *  - Rugged ROLLS MU118 yellow-holster / charcoal-faceplate front panel
 *  - Giant backlit digital LCD with live annunciators (`HOLD`, `REL Δ`, `MIN/MAX`, `AUTO/MAN`, `BEEP`)
 *  - ALL 9 clickable rotary dial modes synced 1:1 with 3D ROLLS MU118 (`40°` CW detents):
 *    `OFF`, `DCV`, `ACV`, `mV`, `HZ`, `DCA`, `DIODE`, `CONT`, `OHM`
 *  - ALL 5 tactile front-panel buttons (`HOLD`, `REL Δ`, `MIN/MAX`, `RANGE`, `LIGHT`)
 *  - Red (`VΩmA +`) & Black (`COM −`) banana jack probe selectors + live branch telemetry table
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Gauge, Pause, Play, Sun, Volume2, X } from 'lucide-react';
import {
  VIRTUAL_SCHEMATIC_IDS,
  makeSchematicPinKey,
  measureSchematicNodesDmm,
  type SchematicDmmReading,
} from '../core/schematic';
import { formatDmmValueForMode } from '../core/simulation';
import type { MultimeterMode } from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { MathText } from './MathText';

const DIAL_POSITIONS: ReadonlyArray<{
  id: MultimeterMode;
  angleDeg: number;
  short: string;
  labelFa: string;
  labelEn: string;
  accent: string;
}> = [
  { id: 'OFF', angleDeg: 0, short: 'OFF', labelFa: 'خاموش (OFF)', labelEn: 'Power OFF', accent: '#94a3b8' },
  { id: 'DCV', angleDeg: 40, short: 'V⎓', labelFa: 'ولتاژ DC', labelEn: 'DC Voltage (V)', accent: '#38bdf8' },
  { id: 'ACV', angleDeg: 80, short: 'V~', labelFa: 'ولتاژ AC', labelEn: 'AC Voltage (Vrms)', accent: '#a78bfa' },
  { id: 'mV', angleDeg: 120, short: 'mV', labelFa: 'میلی‌ولت (mV)', labelEn: 'Millivolts (mV)', accent: '#22d3ee' },
  { id: 'HZ', angleDeg: 160, short: 'Hz', labelFa: 'فرکانس (Hz)', labelEn: 'Frequency (Hz)', accent: '#c084fc' },
  { id: 'DCA', angleDeg: 200, short: 'mA', labelFa: 'جریان DC', labelEn: 'DC Current (mA)', accent: '#fb923c' },
  { id: 'DIODE', angleDeg: 240, short: '▶|', labelFa: 'تست دیود', labelEn: 'Diode Forward (Vf)', accent: '#f472b6' },
  { id: 'CONT', angleDeg: 280, short: '🔊', labelFa: 'تست بوق (اتصال)', labelEn: 'Continuity (<50Ω)', accent: '#34d399' },
  { id: 'OHM', angleDeg: 320, short: 'Ω', labelFa: 'مقاومت (Ω)', labelEn: 'Resistance (Ω)', accent: '#facc15' },
];

function formatDmmValue(
  mode: MultimeterMode,
  val: number,
  autoRange: boolean,
  manualRangeIdx = 0
): { num: string; unitStr: string; overload?: boolean } {
  const res = formatDmmValueForMode(mode, val, autoRange, manualRangeIdx);
  if (res.overload || res.formatted === 'OL') {
    return { num: 'OL', unitStr: res.unit, overload: true };
  }
  const parts = res.formatted.trim().split(/\s+/);
  return {
    num: parts[0] ?? '0.000',
    unitStr: parts[1] ?? res.unit,
    overload: false,
  };
}

function formatDesignatorMath(desig: string): string {
  const m = desig.match(/^([A-Za-z]{1,4})(\d+)$/);
  if (m && m[1].toUpperCase() !== 'CH' && m[1].toUpperCase() !== 'GND') {
    return `${m[1]}_${m[2]}`;
  }
  return desig;
}

export const SchematicDmmModal: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const schematicDoc = useStudioStore((s) => s.schematicDoc);
  const schematicSim = useStudioStore((s) => s.schematicSim);
  const globalFidelity = useStudioStore((s) => s.globalFidelity);
  const schematicInstrumentView = useStudioStore((s) => s.schematicInstrumentView);
  const closeSchematicInstrument = useStudioStore((s) => s.closeSchematicInstrument);

  const isOpen = schematicInstrumentView === 'dmm';

  const [mode, setMode] = useState<MultimeterMode>('DCV');
  const [hold, setHold] = useState(false);
  const [heldDisplay, setHeldDisplay] = useState<{ num: string; unitStr: string; sub: string } | null>(null);
  const [relActive, setRelActive] = useState(false);
  const [relRef, setRelRef] = useState<number>(0);
  const [minMaxMode, setMinMaxMode] = useState<'live' | 'max' | 'min'>('live');
  const [minTracked, setMinTracked] = useState<number | null>(null);
  const [maxTracked, setMaxTracked] = useState<number | null>(null);
  const [autoRange, setAutoRange] = useState(true);
  const [manualRangeIdx, setManualRangeIdx] = useState(0);
  const [backlightOn, setBacklightOn] = useState(true);

  const [posNetId, setPosNetId] = useState<string>('');
  const [negNetId, setNegNetId] = useState<string>('GND');
  const [selectedCurrentNodeId, setSelectedCurrentNodeId] = useState<string>('');

  const netList = useMemo(() => {
    const raw = schematicSim?.nodeNetList ?? [];
    if (raw.length > 0) return raw;
    return [{ netId: 'GND', label: 'GND', voltageV: 0 }];
  }, [schematicSim?.nodeNetList]);

  const measurableParts = useMemo(
    () =>
      schematicDoc.nodes.filter(
        (n) =>
          n.sourceKind !== 'gnd' &&
          n.sourceKind !== 'rigol-probe' &&
          n.catalogId !== VIRTUAL_SCHEMATIC_IDS.DMM
      ),
    [schematicDoc.nodes]
  );

  const wasOpenRef = useRef(false);

  // Auto-select smart default Red (+) & Black (−) probe nodes ONLY on open transition (never wipe user picks on sim ticks!)
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;
    const availableNetIds = new Set(netList.map((n) => n.netId));
    const currentNetsValid =
      !justOpened && posNetId && negNetId && availableNetIds.has(posNetId) && availableNetIds.has(negNetId);
    if (currentNetsValid) return;

    const dmmNode = schematicDoc.nodes.find((n) => n.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM);
    const pinNets = schematicSim?.pinNetIds ?? {};

    let bestPos = '';
    let bestNeg = netList.find((n) => n.netId === 'GND')?.netId ?? netList[netList.length - 1]?.netId ?? 'GND';

    if (dmmNode) {
      const pPlus = pinNets[makeSchematicPinKey(dmmNode.id, '+')];
      const pMinus = pinNets[makeSchematicPinKey(dmmNode.id, '-')];
      if (pPlus) bestPos = pPlus;
      if (pMinus) bestNeg = pMinus;
    }

    if (!bestPos) {
      const nonGnd = netList.filter((n) => n.netId !== 'GND' && n.netId !== bestNeg);
      if (nonGnd.length >= 2) {
        bestPos = nonGnd[1].netId;
      } else if (nonGnd.length === 1) {
        bestPos = nonGnd[0].netId;
      } else {
        bestPos = netList[0]?.netId ?? 'GND';
      }
    }

    setPosNetId(bestPos);
    setNegNetId(bestNeg);
    if (measurableParts.length > 0 && (justOpened || !selectedCurrentNodeId)) {
      const firstLoad = measurableParts.find((n) => !n.sourceKind) ?? measurableParts[0];
      setSelectedCurrentNodeId(firstLoad.id);
    }
    if (justOpened) {
      setHold(false);
      setHeldDisplay(null);
      setRelActive(false);
      setMinMaxMode('live');
      setMinTracked(null);
      setMaxTracked(null);
    }
  }, [isOpen, schematicDoc.nodes, schematicSim?.pinNetIds, netList, measurableParts, posNetId, negNetId, selectedCurrentNodeId]);

  // Reset REL / MIN-MAX whenever mode or probe nets change
  useEffect(() => {
    setRelActive(false);
    setMinMaxMode('live');
    setMinTracked(null);
    setMaxTracked(null);
  }, [mode, posNetId, negNetId]);

  // Escape closes cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSchematicInstrument();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, closeSchematicInstrument]);

  const liveReading: SchematicDmmReading = useMemo(() => {
    if (!isOpen || !posNetId || !negNetId) {
      return { dcv: 0, acv: 0, currentA: 0, resistanceOhms: null, continuity: false };
    }
    return measureSchematicNodesDmm(schematicDoc, posNetId, negNetId, globalFidelity);
  }, [isOpen, schematicDoc, posNetId, negNetId, globalFidelity]);

  const rawNumeric = useMemo<number | null>(() => {
    if (mode === 'OFF') return null;
    if (mode === 'DCV') return liveReading.dcv;
    if (mode === 'ACV') return liveReading.acv;
    if (mode === 'mV') return liveReading.dcv * 1000;
    if (mode === 'HZ') return liveReading.freqHz ?? 0;
    if (mode === 'OHM') return liveReading.liveCircuitWarning ? null : liveReading.resistanceOhms;
    if (mode === 'CONT') return liveReading.liveCircuitWarning ? null : liveReading.resistanceOhms;
    if (mode === 'DIODE') return liveReading.liveCircuitWarning ? null : (liveReading.diodeForwardV ?? null);
    const partCurrent = selectedCurrentNodeId
      ? schematicSim?.componentCurrentsA[selectedCurrentNodeId]
      : undefined;
    return typeof partCurrent === 'number' && Number.isFinite(partCurrent)
      ? partCurrent
      : liveReading.currentA;
  }, [mode, liveReading, selectedCurrentNodeId, schematicSim]);

  // Track running MIN / MAX when active
  useEffect(() => {
    if (rawNumeric === null || !Number.isFinite(rawNumeric)) return;
    setMinTracked((prev) => (prev === null ? rawNumeric : Math.min(prev, rawNumeric)));
    setMaxTracked((prev) => (prev === null ? rawNumeric : Math.max(prev, rawNumeric)));
  }, [rawNumeric]);

  if (!isOpen) return null;

  const t = getTranslations(lang);
  const activeDial = DIAL_POSITIONS.find((d) => d.id === mode) ?? DIAL_POSITIONS[1];

  const computeDisplay = (): { num: string; unitStr: string; sub: string } => {
    if (mode === 'OFF') {
      return { num: '— — —', unitStr: '', sub: 'METER POWER OFF • TURN DIAL TO MEASURE' };
    }
    const effectiveRaw =
      minMaxMode === 'max' && maxTracked !== null
        ? maxTracked
        : minMaxMode === 'min' && minTracked !== null
          ? minTracked
          : rawNumeric;
    const adjusted =
      effectiveRaw !== null && relActive && mode !== 'CONT'
        ? effectiveRaw - relRef
        : effectiveRaw;

    if (mode === 'DCV') {
      const f = formatDmmValue('DCV', adjusted ?? 0, autoRange, manualRangeIdx);
      return { ...f, sub: `DC VOLTAGE • ${posNetId} − ${negNetId}` };
    }
    if (mode === 'ACV') {
      const f = formatDmmValue('ACV', adjusted ?? 0, autoRange, manualRangeIdx);
      return { ...f, sub: `AC TRUE RMS • ${posNetId} − ${negNetId}` };
    }
    if (mode === 'mV') {
      const f = formatDmmValue('mV', adjusted ?? 0, autoRange, manualRangeIdx);
      return { ...f, sub: `DC MILLIVOLTS • ${posNetId} − ${negNetId}` };
    }
    if (mode === 'HZ') {
      const f = formatDmmValue('HZ', adjusted ?? 0, autoRange, manualRangeIdx);
      return { ...f, sub: `FREQUENCY COUNTER • ${posNetId}` };
    }
    if (mode === 'DIODE') {
      if (liveReading.liveCircuitWarning) {
        return { num: 'OL', unitStr: 'LIVE', sub: `LIVE VOLTAGE DETECTED • POWER OFF CIRCUIT FIRST` };
      }
      if (adjusted === null || !Number.isFinite(adjusted)) {
        return { num: 'OL', unitStr: 'V', sub: `DIODE OPEN / REVERSE • ${posNetId} ↔ ${negNetId}` };
      }
      const f = formatDmmValue('DIODE', adjusted, autoRange, manualRangeIdx);
      return { ...f, sub: `DIODE FORWARD DROP • ${posNetId} → ${negNetId}` };
    }
    if (mode === 'OHM') {
      if (liveReading.liveCircuitWarning) {
        return { num: 'OL', unitStr: 'LIVE', sub: `LIVE VOLTAGE DETECTED • POWER OFF CIRCUIT FIRST` };
      }
      if (adjusted === null || !Number.isFinite(adjusted)) {
        return { num: 'OL', unitStr: 'Ω', sub: `${t.schDmmOpenLoop} • ${posNetId} ↔ ${negNetId}` };
      }
      const f = formatDmmValue('OHM', adjusted, autoRange, manualRangeIdx);
      return { ...f, sub: `RESISTANCE • ${posNetId} ↔ ${negNetId}` };
    }
    if (mode === 'CONT') {
      if (liveReading.liveCircuitWarning) {
        return { num: 'OL', unitStr: 'LIVE', sub: `LIVE VOLTAGE DETECTED • POWER OFF CIRCUIT FIRST` };
      }
      const short = liveReading.continuity;
      const rText =
        liveReading.resistanceOhms !== null && Number.isFinite(liveReading.resistanceOhms)
          ? `${liveReading.resistanceOhms.toFixed(1)} Ω`
          : 'OPEN';
      return {
        num: short ? 'BEEP' : 'OPEN',
        unitStr: short ? '< 50 Ω' : 'OL',
        sub: short ? `${t.schDmmContinuityBeep} • ${rText}` : `CONTINUITY • ${rText}`,
      };
    }
    const partDesig =
      measurableParts.find((p) => p.id === selectedCurrentNodeId)?.designator ?? posNetId;
    const f = formatDmmValue('DCA', adjusted ?? 0, autoRange, manualRangeIdx);
    return { ...f, sub: `DC CURRENT • I(${partDesig})` };
  };

  const display = hold && heldDisplay ? heldDisplay : computeDisplay();

  const handleToggleHold = () => {
    if (mode === 'OFF') return;
    if (!hold) {
      setHeldDisplay(computeDisplay());
      setHold(true);
    } else {
      setHold(false);
      setHeldDisplay(null);
    }
  };

  const handleToggleRel = () => {
    if (mode === 'OFF') return;
    if (!relActive) {
      setRelRef(rawNumeric ?? 0);
      setRelActive(true);
    } else {
      setRelActive(false);
    }
  };

  const handleCycleMinMax = () => {
    if (mode === 'OFF') return;
    setMinMaxMode((cur) => (cur === 'live' ? 'max' : cur === 'max' ? 'min' : 'live'));
  };

  const handleCycleRange = () => {
    if (mode === 'OFF') return;
    if (autoRange) {
      setAutoRange(false);
      setManualRangeIdx(0);
    } else if (manualRangeIdx < 3) {
      setManualRangeIdx((i) => i + 1);
    } else {
      setAutoRange(true);
      setManualRangeIdx(0);
    }
  };

  const handleCycleDial = () => {
    const idx = DIAL_POSITIONS.findIndex((d) => d.id === mode);
    const next = DIAL_POSITIONS[(idx + 1) % DIAL_POSITIONS.length];
    setMode(next.id);
  };

  return (
    <div
      className="vc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.schDmmTitle}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeSchematicInstrument();
      }}
    >
      <section
        className="vc-sch-inst-modal vc-sch-dmm-modal"
        data-testid="sch-dmm-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* TOP HEADER */}
        <div className="vc-sch-inst-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, paddingInline: 10, fontSize: 11.5 }}
              onClick={() => closeSchematicInstrument()}
              data-testid="sch-dmm-back-btn"
            >
              {lang === 'fa' ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
              <span>{t.schBackToSchematic}</span>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Gauge size={16} style={{ color: '#facc15' }} />
              <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)' }}>
                {t.schDmmTitle}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="vc-btn vc-code-close-btn"
            onClick={() => closeSchematicInstrument()}
            aria-label={t.pickClose}
            title={t.pickClose}
            data-testid="sch-dmm-close-btn"
          >
            <X size={15} />
          </button>
        </div>

        {/* 2-COLUMN HARDWARE BODY: LEFT = ROLLS MU118 FACEPLATE | RIGHT = PROBES + TELEMETRY */}
        <div className="vc-sch-dmm-body vc-scroll">
          <div className="vc-dmm2d-grid">
            {/* LEFT: AUTHENTIC RUGGED 2D ROLLS MU118 MULTIMETER FRONT PANEL */}
            <div className="vc-rolls-holster" data-testid="rolls-dmm-frontpanel">
              <div className="vc-rolls-faceplate">
                <div className="vc-rolls-brand-row eng-ltr" dir="ltr">
                  <span className="vc-rolls-brand">ROLLS</span>
                  <span className="vc-rolls-model">MU118 • TRUE RMS</span>
                </div>

                {/* Backlit High-Contrast Digital LCD with All 5 Annunciators */}
                <div
                  className={`vc-sch-dmm-lcd eng-ltr ${backlightOn && mode !== 'OFF' ? 'backlit' : 'dimmed'}`}
                  data-testid="dmm-lcd-readout"
                >
                  <div className="vc-sch-dmm-lcd-top">
                    <span
                      className="vc-badge"
                      style={{
                        background: mode === 'OFF' ? 'rgba(148,163,184,0.12)' : 'rgba(52,211,153,0.16)',
                        color: mode === 'OFF' ? '#64748b' : '#34d399',
                        borderColor: mode === 'OFF' ? 'rgba(148,163,184,0.25)' : 'rgba(52,211,153,0.4)',
                        fontSize: 9.2,
                      }}
                    >
                      {mode === 'OFF'
                        ? 'OFF'
                        : `${autoRange ? 'AUTO' : `MAN R${manualRangeIdx}`} • ${mode}`}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      {relActive && mode !== 'OFF' && (
                        <span className="vc-badge vc-badge-accent" style={{ fontSize: 9 }}>
                          REL Δ
                        </span>
                      )}
                      {minMaxMode !== 'live' && mode !== 'OFF' && (
                        <span className="vc-badge" style={{ fontSize: 9, color: '#c084fc', borderColor: '#c084fc' }}>
                          {minMaxMode.toUpperCase()}
                        </span>
                      )}
                      {mode === 'CONT' && liveReading.continuity && (
                        <span className="vc-badge vc-badge-emerald" style={{ gap: 3, fontSize: 9 }}>
                          <Volume2 size={10} /> BEEP
                        </span>
                      )}
                      {hold && mode !== 'OFF' && (
                        <span
                          className="vc-badge"
                          style={{
                            background: 'rgba(250,204,21,0.2)',
                            color: '#facc15',
                            borderColor: 'rgba(250,204,21,0.5)',
                            fontSize: 9,
                          }}
                        >
                          HOLD
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="vc-sch-dmm-lcd-main" style={{ opacity: mode === 'OFF' ? 0.32 : 1 }}>
                    <span className="vc-sch-dmm-digits">{display.num}</span>
                    <span className="vc-sch-dmm-unit">{display.unitStr}</span>
                  </div>

                  <div className="vc-sch-dmm-lcd-sub">{display.sub}</div>
                </div>

                {/* ALL 5 Working Tactile Front-Panel Buttons: HOLD | REL Δ | MIN/MAX | RANGE | LIGHT */}
                <div className="vc-rolls-5btn-grid eng-ltr" dir="ltr">
                  <button
                    type="button"
                    className={`vc-rolls-fn-btn ${hold ? 'active' : ''}`}
                    onClick={handleToggleHold}
                    disabled={mode === 'OFF'}
                    data-testid="dmm-hold-btn"
                  >
                    {hold ? <Play size={10} /> : <Pause size={10} />}
                    <span>HOLD</span>
                  </button>
                  <button
                    type="button"
                    className={`vc-rolls-fn-btn ${relActive ? 'active' : ''}`}
                    onClick={handleToggleRel}
                    disabled={mode === 'OFF'}
                    data-testid="dmm-rel-btn"
                  >
                    <span>REL Δ</span>
                  </button>
                  <button
                    type="button"
                    className={`vc-rolls-fn-btn ${minMaxMode !== 'live' ? 'active' : ''}`}
                    onClick={handleCycleMinMax}
                    disabled={mode === 'OFF'}
                    data-testid="dmm-minmax-btn"
                  >
                    <span>{minMaxMode === 'live' ? 'MIN/MAX' : minMaxMode.toUpperCase()}</span>
                  </button>
                  <button
                    type="button"
                    className={`vc-rolls-fn-btn ${!autoRange ? 'active' : ''}`}
                    onClick={handleCycleRange}
                    disabled={mode === 'OFF'}
                    data-testid="dmm-range-btn"
                  >
                    <span>{autoRange ? 'RANGE' : `R${manualRangeIdx}`}</span>
                  </button>
                  <button
                    type="button"
                    className={`vc-rolls-fn-btn ${backlightOn ? 'active-amber' : ''}`}
                    onClick={() => setBacklightOn((v) => !v)}
                    data-testid="dmm-light-btn"
                  >
                    <Sun size={10} />
                    <span>LIGHT</span>
                  </button>
                </div>

                {/* Full 360° 9-Detent Clickable Rotary Function Dial SVG */}
                <div className="vc-rolls-dial-wrap">
                  <svg
                    viewBox="-124 -124 248 248"
                    className="vc-rolls-dial-svg eng-ltr"
                    direction="ltr"
                    data-testid="dmm-rotary-dial"
                    data-dial-angle={activeDial.angleDeg}
                  >
                    {/* Crisp 360° Bezel Track */}
                    <circle
                      cx={0}
                      cy={0}
                      r={74}
                      fill="none"
                      stroke="rgba(148,163,184,0.22)"
                      strokeWidth={2}
                    />

                    {/* ALL 9 Clickable Detents (40° CW spacing) */}
                    {DIAL_POSITIONS.map((pos) => {
                      const rad = ((pos.angleDeg - 90) * Math.PI) / 180;
                      const lx = Math.cos(rad) * 98;
                      const ly = Math.sin(rad) * 98;
                      const tx1 = Math.cos(rad) * 58;
                      const ty1 = Math.sin(rad) * 58;
                      const tx2 = Math.cos(rad) * 69;
                      const ty2 = Math.sin(rad) * 69;
                      const isSel = pos.id === mode;
                      return (
                        <g
                          key={pos.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setMode(pos.id)}
                          data-testid={`dmm-dial-${pos.id.toLowerCase()}`}
                        >
                          <line
                            x1={tx1}
                            y1={ty1}
                            x2={tx2}
                            y2={ty2}
                            stroke={isSel ? pos.accent : '#64748b'}
                            strokeWidth={isSel ? 3.2 : 1.7}
                            strokeLinecap="round"
                          />
                          <rect
                            x={lx - 20}
                            y={ly - 11.5}
                            width={40}
                            height={23}
                            rx={6}
                            fill={isSel ? `${pos.accent}30` : 'rgba(15,23,42,0.55)'}
                            stroke={isSel ? pos.accent : 'rgba(148,163,184,0.25)'}
                            strokeWidth={isSel ? 1.4 : 0.8}
                          />
                          <text
                            x={lx}
                            y={ly + 4}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="800"
                            fill={isSel ? pos.accent : '#f1f5f9'}
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {pos.short}
                          </text>
                        </g>
                      );
                    })}

                    {/* Center Rotating Selector Knob */}
                    <g style={{ cursor: 'pointer' }} onClick={handleCycleDial}>
                      <circle cx={0} cy={0} r={48} fill="#182232" stroke="#475569" strokeWidth={2.4} />
                      <circle cx={0} cy={0} r={40} fill="#0f172a" stroke="#334155" strokeWidth={1.5} />
                      <g
                        style={{
                          transform: `rotate(${activeDial.angleDeg}deg)`,
                          transition: 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        <rect
                          x={-7.5}
                          y={-36}
                          width={15}
                          height={72}
                          rx={7.5}
                          fill="#1e293b"
                          stroke={activeDial.accent}
                          strokeWidth={1.8}
                        />
                        <polygon points="0,-34 -4.5,-22 4.5,-22" fill="#ffffff" />
                      </g>
                    </g>
                  </svg>
                </div>

                {/* Bottom Banana Jack Ports (10A MAX | mA | COM − | VΩmA Hz ▶|) */}
                <div className="vc-rolls-jacks eng-ltr" dir="ltr">
                  <div className="vc-rolls-jack">
                    <span className="vc-rolls-socket socket-dark" />
                    <span>10A MAX</span>
                  </div>
                  <div className="vc-rolls-jack">
                    <span className="vc-rolls-socket socket-black" />
                    <span>COM (−)</span>
                  </div>
                  <div className="vc-rolls-jack">
                    <span className="vc-rolls-socket socket-red" />
                    <span>VΩmA Hz</span>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: 9-MODE QUICK RANGE BUTTONS + PROBE LEADS + LIVE BRANCH TELEMETRY */}
            <div className="vc-dmm2d-side">
              {/* 9-Mode Range Quick Selector */}
              <div className="vc-dmm2d-card">
                <div className="vc-field-label">
                  <span>{lang === 'fa' ? 'حالت‌های چرخان مولتی‌متر (۹ حالت)' : '9-Mode Function Selector'}</span>
                  <span className="vc-badge eng-ltr" style={{ color: activeDial.accent, borderColor: activeDial.accent }}>
                    {activeDial.id}
                  </span>
                </div>
                <div className="vc-dmm2d-mode-grid">
                  {DIAL_POSITIONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`vc-sch-dmm-mode-btn ${mode === m.id ? 'active' : ''}`}
                      onClick={() => setMode(m.id)}
                      data-testid={`dmm-mode-${m.id.toLowerCase()}`}
                    >
                      <span className="eng-ltr" style={{ color: mode === m.id ? m.accent : undefined, fontWeight: 800 }}>
                        {m.short}
                      </span>
                      <span style={{ fontSize: 10 }}>
                        {lang === 'fa' ? m.labelFa : m.labelEn}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Red (+) & Black (−) Probe Node Selectors */}
              <div className="vc-dmm2d-card">
                <div className="vc-sch-dmm-probes-grid">
                  <div className="vc-field" style={{ gap: 4 }}>
                    <label
                      htmlFor="dmm-pos-select"
                      className="vc-field-label"
                      style={{ color: '#ef4444' }}
                    >
                      {t.schDmmSelectPos}
                    </label>
                    <select
                      id="dmm-pos-select"
                      className="vc-input eng-ltr"
                      style={{ height: 32, fontSize: 12 }}
                      value={posNetId}
                      onChange={(e) => setPosNetId(e.target.value)}
                      data-testid="dmm-pos-select"
                    >
                      {netList.map((n) => (
                        <option key={n.netId} value={n.netId}>
                          {n.label} ({n.voltageV.toFixed(2)} V)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="vc-field" style={{ gap: 4 }}>
                    <label htmlFor="dmm-neg-select" className="vc-field-label">
                      {t.schDmmSelectNeg}
                    </label>
                    <select
                      id="dmm-neg-select"
                      className="vc-input eng-ltr"
                      style={{ height: 32, fontSize: 12 }}
                      value={negNetId}
                      onChange={(e) => setNegNetId(e.target.value)}
                      data-testid="dmm-neg-select"
                    >
                      {netList.map((n) => (
                        <option key={n.netId} value={n.netId}>
                          {n.label} ({n.voltageV.toFixed(2)} V)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {mode === 'DCA' && measurableParts.length > 0 && (
                  <div className="vc-field" style={{ gap: 4, marginTop: 8 }}>
                    <label htmlFor="dmm-part-select" className="vc-field-label">
                      {lang === 'fa' ? 'قطعه مسیر جریان (سری)' : 'Branch Component (Series Ammeter)'}
                    </label>
                    <select
                      id="dmm-part-select"
                      className="vc-input eng-ltr"
                      style={{ height: 32, fontSize: 12 }}
                      value={selectedCurrentNodeId}
                      onChange={(e) => setSelectedCurrentNodeId(e.target.value)}
                      data-testid="dmm-part-select"
                    >
                      {measurableParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.designator} ({p.value || p.catalogId})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Compact All-Parts Operating Point Telemetry Table */}
              {measurableParts.length > 0 && (
                <div className="vc-dmm2d-card vc-dmm2d-table-card">
                  <div className="vc-pspice-table-title">{t.pspicePartsTable}</div>
                  <div className="vc-dmm2d-table-scroll vc-scroll">
                    <table className="vc-pspice-table eng-ltr" dir="ltr">
                      <thead>
                        <tr>
                          <th>Part</th>
                          <th>Value</th>
                          <th>I</th>
                          <th>P</th>
                        </tr>
                      </thead>
                      <tbody>
                        {measurableParts.map((n) => {
                          const cur = schematicSim?.componentCurrentsA[n.id] ?? 0;
                          const pwr = schematicSim?.componentPowerW[n.id] ?? 0;
                          const fI = formatDmmValue('DCA', cur, true, 0);
                          return (
                            <tr
                              key={n.id}
                              style={{ cursor: 'pointer' }}
                              onClick={() => {
                                setSelectedCurrentNodeId(n.id);
                                setMode('DCA');
                              }}
                            >
                              <td style={{ fontWeight: 700, color: 'var(--accent)' }}>
                                <MathText text={formatDesignatorMath(n.designator)} />
                              </td>
                              <td>{n.value || n.catalogId}</td>
                              <td style={{ color: '#22d3ee' }}>
                                {fI.num} {fI.unitStr}
                              </td>
                              <td style={{ color: '#fb923c' }}>
                                {Math.abs(pwr) < 1
                                  ? `${(pwr * 1000).toFixed(1)} mW`
                                  : `${pwr.toFixed(2)} W`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
