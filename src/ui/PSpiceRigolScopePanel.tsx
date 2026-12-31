/**
 * CircuitLoft — Phase 12 Authentic Hardware-Style 2D RIGOL DS1054Z Oscilloscope Front Panel
 *
 * Strictly code-split into Vite's lazy `'schematic-studio'` chunk (matches `/src/ui/PSpice`).
 * Renders a razor-sharp 12×8 division jet-black CRT oscilloscope graticule with glowing
 * 4-channel waveforms (`CH1` yellow, `CH2` cyan, `CH3` magenta, `CH4` blue), live MEASURE HUD,
 * interactive dual cursors (`A / B`, `ΔX`, `ΔY`, `1/ΔX`), and a tactile RIGOL DS1054Z hardware
 * control bay (`RUN/STOP`, `SINGLE`, `AUTO`, `CH1–CH4`, `V/div`, `Time/div`, `TRIG LEVEL`).
 */

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Gauge,
  LayoutGrid,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  RIGOL_MEASUREMENT_CATALOG,
  type RigolMeasurementId,
} from '../core/contracts';
import {
  sampleSchematicScope2D,
  SCOPE_2D_TIME_SCALES_US,
  type SchematicScope2DResult,
} from '../core/schematic';
import { getTranslations } from '../i18n/translations';
import {
  RIGOL_V_SCALES,
  useStudioStore,
} from '../store/useStudioStore';
import { InteractiveRotaryKnob } from './InteractiveRotaryKnob';

const V_SCALES = RIGOL_V_SCALES;
const T_SCALES_US = SCOPE_2D_TIME_SCALES_US;

const CH_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: '#facc15',
  2: '#22d3ee',
  3: '#e879f9',
  4: '#3b82f6',
};

const CRT_W = 720;
const CRT_H = 384;
const DIV_X = 12;
const DIV_Y = 8;
const CELL_W = CRT_W / DIV_X; // 60
const CELL_H = CRT_H / DIV_Y; // 48

function formatVDiv(v: number): string {
  if (v < 1) return `${Math.round(v * 1000)} mV`;
  return `${v.toFixed(v < 10 ? 2 : 1)} V`;
}

function formatTDiv(us: number): string {
  if (us < 1) return `${Math.round(us * 1000)} ns`;
  if (us < 1000) return `${Number(us.toFixed(2))} µs`;
  return `${Number((us / 1000).toFixed(2))} ms`;
}

function formatEngVal(val: number | null, unit: string): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (unit === 'Hz') {
    if (abs >= 1e6) return `${(val / 1e6).toFixed(2)} MHz`;
    if (abs >= 1e3) return `${(val / 1e3).toFixed(2)} kHz`;
    return `${val.toFixed(abs >= 100 ? 1 : 2)} Hz`;
  }
  if (unit === 's') {
    if (abs < 1e-6) return `${(val * 1e9).toFixed(1)} ns`;
    if (abs < 1e-3) return `${(val * 1e6).toFixed(1)} µs`;
    if (abs < 1) return `${(val * 1e3).toFixed(2)} ms`;
    return `${val.toFixed(3)} s`;
  }
  if (unit === '%') return `${val.toFixed(1)}%`;
  if (abs === 0) return `0.00 ${unit}`;
  if (abs < 1) return `${(val * 1000).toFixed(1)} m${unit}`;
  return `${val.toFixed(abs >= 10 ? 2 : 3)} ${unit}`;
}

function nearestLogIndex(arr: readonly number[], val: number): number {
  const safeVal = Math.max(val, 1e-12);
  const logVal = Math.log10(safeVal);
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(Math.log10(Math.max(arr[i], 1e-12)) - logVal);
    if (d < bestDiff) {
      bestDiff = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Pure functional-updater helper for V/DIV knob across 1X (1mV..10V) and 10X (10mV..100V).
 * Unified RIGOL direction: CW (+1) zooms IN (smaller V/div); CCW (-1) zooms OUT (larger V/div).
 */
export function stepScopeVScale(
  currentV: number,
  dir: -1 | 1,
  probeAtten: 1 | 10 = 10
): number {
  const minV = 0.001 * probeAtten - 1e-9;
  const maxV = 10 * probeAtten + 1e-9;
  const allowed = V_SCALES.filter((v) => v >= minV && v <= maxV);
  if (allowed.length === 0) return currentV;
  const idx = nearestLogIndex(allowed, currentV);
  const nextIdx = Math.max(0, Math.min(allowed.length - 1, idx - dir));
  return allowed[nextIdx];
}

/**
 * Pure functional-updater helper for TIME/DIV knob across full 0.5 µs .. 100 ms (17 steps).
 * Unified RIGOL direction: CW (+1) zooms IN (smaller Time/div); CCW (-1) zooms OUT (larger Time/div).
 */
export function stepScopeTimeScaleUs(currentUs: number, dir: -1 | 1): number {
  const idx = nearestLogIndex(T_SCALES_US, currentUs);
  const nextIdx = Math.max(0, Math.min(T_SCALES_US.length - 1, idx - dir));
  return T_SCALES_US[nextIdx];
}

/**
 * Smart trigger level envelope: NEVER locks at ±0.20 V on 50 mV/div!
 * Always covers at least 5 divisions, 1.3× actual peak signal amplitude, and ≥ ±1.0 V.
 */
export function computeScopeTrigLimitV(vScaleV: number, maxSignalAbsV: number): number {
  const safeVScale = Number.isFinite(vScaleV) && vScaleV > 0 ? vScaleV : 1;
  const safeSig = Number.isFinite(maxSignalAbsV) && maxSignalAbsV > 0 ? maxSignalAbsV : 0;
  return Math.max(safeVScale * 5, safeSig * 1.3, 1.0);
}

/**
 * Smooth scale-aware trigger level step (5× faster with Shift), clamped to `±computeScopeTrigLimitV`.
 */
export function stepScopeTrigLevelV(
  currentV: number,
  dir: -1 | 1,
  vScaleV: number,
  maxSignalAbsV: number,
  shiftKey = false
): number {
  const limit = computeScopeTrigLimitV(vScaleV, maxSignalAbsV);
  const effSpan = Math.max(vScaleV, maxSignalAbsV / 5);
  const baseStep = Math.max(0.005, effSpan * 0.05);
  const step = shiftKey ? baseStep * 5 : baseStep;
  const rawNext = (Number.isFinite(currentV) ? currentV : 0) + dir * step;
  const clamped = Math.max(-limit, Math.min(limit, rawNext));
  return Number(clamped.toFixed(3));
}

/** Parse direct-typed trigger voltage text (`"2.5"`, `"-1.2V"`, `"500mV"`, `"350 mV"`). */
export function parseScopeVoltageInput(raw: string): number | null {
  const s = raw.trim().replace(/,/g, '.');
  const m = s.match(/^([+-]?\d+(?:\.\d+)?)\s*(mv|v)?$/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (m[2] ?? 'v').toLowerCase();
  return unit === 'mv' ? num / 1000 : num;
}

/**
 * Condition raw circuit voltages for CRT & MEASURE display (coupling + optional 20MHz BW limit).
 * Both 1X and 10X probes ALWAYS report exact 1:1 true circuit voltage (ZERO false ×10 multiplication!).
 */
export function conditionScopeChannelSamples(
  raw: readonly number[],
  coupling: 'DC' | 'AC' | 'GND',
  vavg: number,
  bwLimit: boolean,
  dtS: number
): number[] {
  if (coupling === 'GND') return raw.map(() => 0);
  let arr = coupling === 'AC' ? raw.map((v) => v - vavg) : raw.slice();
  if (bwLimit && arr.length > 4 && dtS > 0) {
    const fcHz = 20_000_000;
    const rc = 1 / (2 * Math.PI * fcHz);
    const alpha = dtS / (rc + dtS);
    if (alpha < 0.995) {
      const out = new Array<number>(arr.length);
      out[0] = arr[0];
      for (let i = 1; i < arr.length; i++) {
        out[i] = out[i - 1] + alpha * (arr[i] - out[i - 1]);
      }
      arr = out;
    }
  }
  return arr;
}

type Scope2DMetricId = RigolMeasurementId;

const VOLTAGE_2D_METRICS = RIGOL_MEASUREMENT_CATALOG.filter((m) => m.unit === 'V');
const TIME_2D_METRICS = RIGOL_MEASUREMENT_CATALOG.filter((m) => m.unit !== 'V');

const DEFAULT_2D_METRICS: Scope2DMetricId[] = ['vpp', 'vmax', 'vmin', 'vrms', 'vavg', 'freq', 'period', 'duty'];

export const PSpiceRigolScopePanel: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const schematicDoc = useStudioStore((s) => s.schematicDoc);
  const schematicSim = useStudioStore((s) => s.schematicSim);
  const globalFidelity = useStudioStore((s) => s.globalFidelity);

  const t = getTranslations(lang);

  const [running, setRunning] = useState(true);
  const [singleShot, setSingleShot] = useState(false);
  const [singleArmed, setSingleArmed] = useState(false);
  const [activeCh, setActiveCh] = useState<1 | 2 | 3 | 4>(1);
  const [trigCh, setTrigCh] = useState<1 | 2 | 3 | 4>(1);
  const [chEnabled, setChEnabled] = useState<Record<1 | 2 | 3 | 4, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
  });
  const [chVScale, setChVScale] = useState<Record<1 | 2 | 3 | 4, number>>({
    1: 2,
    2: 2,
    3: 2,
    4: 2,
  });
  const [chOffsetDiv, setChOffsetDiv] = useState<Record<1 | 2 | 3 | 4, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [chCoupling, setChCoupling] = useState<Record<1 | 2 | 3 | 4, 'DC' | 'AC' | 'GND'>>({
    1: 'DC',
    2: 'DC',
    3: 'DC',
    4: 'DC',
  });
  // Real RIGOL 10X probe default: probe attenuates by 1/10 & scope compensates x10 so 5V reads 5.00V!
  const [chProbeAtten, setChProbeAtten] = useState<Record<1 | 2 | 3 | 4, 1 | 10>>({
    1: 10,
    2: 10,
    3: 10,
    4: 10,
  });
  const [channelNets, setChannelNets] = useState<Partial<Record<1 | 2 | 3 | 4, string | null>>>({});
  const [timeScaleUs, setTimeScaleUs] = useState<number | undefined>(undefined);
  const [trigLevelV, setTrigLevelV] = useState<number | undefined>(undefined);
  const [trigSlope, setTrigSlope] = useState<'rising' | 'falling'>('rising');
  const [cursorsOn, setCursorsOn] = useState(true);
  const [cursorAIdx, setCursorAIdx] = useState<number>(64);
  const [cursorBIdx, setCursorBIdx] = useState<number>(172);
  const [frozenResult, setFrozenResult] = useState<SchematicScope2DResult | null>(null);

  // Phase 16 & 35: Full 15-Metric RIGOL MEASURE, ALL MEASURE, DISPLAY & AUTO Flash controls
  const [showMeasureHud, setShowMeasureHud] = useState(true);
  const [showAllMeasure, setShowAllMeasure] = useState(false);
  const [autoFlash, setAutoFlash] = useState(false);
  const [activeMenu, setActiveMenu] = useState<'none' | 'measure' | 'display'>('none');
  const [selectedMetrics, setSelectedMetrics] = useState<Scope2DMetricId[]>(DEFAULT_2D_METRICS);
  const [gridBrightness, setGridBrightness] = useState(0.65);
  const [displayVectors, setDisplayVectors] = useState(true);
  const [persistence, setPersistence] = useState(false);
  const [bwLimit, setBwLimit] = useState(false);
  const [trigEditDraft, setTrigEditDraft] = useState<string | null>(null);
  const [trigEditInvalid, setTrigEditInvalid] = useState(false);
  const autoFlashTimerRef = useRef<number | null>(null);
  const trigInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (autoFlashTimerRef.current !== null) window.clearTimeout(autoFlashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (trigEditDraft !== null) {
      const id = window.setTimeout(() => {
        trigInputRef.current?.focus();
        trigInputRef.current?.select();
      }, 10);
      return () => window.clearTimeout(id);
    }
  }, [trigEditDraft !== null]);

  const crtSvgRef = useRef<SVGSVGElement | null>(null);
  const draggingCursorRef = useRef<'A' | 'B' | null>(null);
  const autoScaledRevRef = useRef<number>(-1);

  const trigCoupling = chCoupling[trigCh];

  // Defer heavy synchronous MNA transient sampling during fast continuous rotary-knob drags
  // so knob angles, TIME/DIV readout, and orange trigger line stay locked at buttery 60 FPS!
  const deferredTimeScaleUs = useDeferredValue(timeScaleUs);
  const deferredTrigLevelV = useDeferredValue(trigLevelV);

  const liveResult = useMemo<SchematicScope2DResult>(
    () =>
      sampleSchematicScope2D(
        schematicDoc,
        {
          timeScaleUs: deferredTimeScaleUs,
          samplePoints: 260,
          trigCh,
          trigLevelV: deferredTrigLevelV,
          trigSlope,
          trigCoupling,
          channelNets,
        },
        globalFidelity
      ),
    [
      schematicDoc,
      deferredTimeScaleUs,
      trigCh,
      deferredTrigLevelV,
      trigSlope,
      trigCoupling,
      channelNets,
      globalFidelity,
    ]
  );

  // If SINGLE is armed and waiting for an edge, freeze immediately once a valid trigger crossing occurs
  useEffect(() => {
    if (singleArmed && liveResult.triggered) {
      setFrozenResult(liveResult);
      setRunning(false);
      setSingleShot(true);
      setSingleArmed(false);
    }
  }, [singleArmed, liveResult]);

  // Auto-scale cleanly on initial open / document revision change so waveform ALWAYS fills the screen!
  useEffect(() => {
    if (autoScaledRevRef.current === schematicDoc.revision) return;
    autoScaledRevRef.current = schematicDoc.revision;

    setTimeScaleUs(liveResult.suggestedTimeScaleUs);
    const nextV: Record<1 | 2 | 3 | 4, number> = { 1: 2, 2: 2, 3: 2, 4: 2 };
    let firstConnected: 1 | 2 | 3 | 4 = 1;
    let found = false;
    for (const ch of [1, 2, 3, 4] as const) {
      const c = liveResult.channels[ch];
      nextV[ch] = c.connected ? c.suggestedVScale : 2;
      if (c.connected && !found) {
        firstConnected = ch;
        found = true;
      }
    }
    setChVScale(nextV);
    setActiveCh(firstConnected);
    setTrigCh(firstConnected);
    const fc = liveResult.channels[firstConnected];
    if (fc.connected) {
      setTrigLevelV(Number((0.5 * (fc.vmax + fc.vmin)).toFixed(2)));
    }
  }, [schematicDoc.revision, liveResult]);

  const scope = !running && frozenResult ? frozenResult : liveResult;

  const netList = useMemo(() => schematicSim?.nodeNetList ?? [], [schematicSim?.nodeNetList]);

  const handleAutoSet = useCallback(() => {
    const resetCoupling: Record<1 | 2 | 3 | 4, 'DC' | 'AC' | 'GND'> = {
      1: chCoupling[1] === 'GND' ? 'DC' : chCoupling[1],
      2: chCoupling[2] === 'GND' ? 'DC' : chCoupling[2],
      3: chCoupling[3] === 'GND' ? 'DC' : chCoupling[3],
      4: chCoupling[4] === 'GND' ? 'DC' : chCoupling[4],
    };
    setChCoupling(resetCoupling);
    const fresh = sampleSchematicScope2D(
      schematicDoc,
      { samplePoints: 260, trigCh, trigSlope, trigCoupling: resetCoupling[trigCh], channelNets },
      globalFidelity
    );
    setTimeScaleUs(fresh.suggestedTimeScaleUs);
    const nextV: Record<1 | 2 | 3 | 4, number> = { 1: 2, 2: 2, 3: 2, 4: 2 };
    for (const ch of [1, 2, 3, 4] as const) {
      const atten = chProbeAtten[ch];
      const sug = fresh.channels[ch].connected ? fresh.channels[ch].suggestedVScale : 2;
      nextV[ch] = Math.max(0.001 * atten, Math.min(10 * atten, sug));
    }
    setChVScale(nextV);
    setChOffsetDiv({ 1: 0, 2: 0, 3: 0, 4: 0 });
    const ac = fresh.channels[trigCh].connected ? fresh.channels[trigCh] : fresh.channels[1];
    const trigMid = resetCoupling[trigCh] === 'AC' ? 0 : 0.5 * (ac.vmax + ac.vmin);
    setTrigLevelV(Number(trigMid.toFixed(2)));
    setRunning(true);
    setSingleShot(false);
    setSingleArmed(false);
    setFrozenResult(null);
    setAutoFlash(true);
    if (autoFlashTimerRef.current !== null) window.clearTimeout(autoFlashTimerRef.current);
    autoFlashTimerRef.current = window.setTimeout(() => {
      setAutoFlash(false);
      autoFlashTimerRef.current = null;
    }, 650);
  }, [schematicDoc, trigCh, trigSlope, chCoupling, chProbeAtten, channelNets, globalFidelity]);

  const handleToggleRun = () => {
    if (running || singleArmed) {
      setFrozenResult(liveResult);
      setRunning(false);
      setSingleShot(false);
      setSingleArmed(false);
    } else {
      setRunning(true);
      setSingleShot(false);
      setSingleArmed(false);
      setFrozenResult(null);
    }
  };

  const handleSingle = () => {
    if (liveResult.triggered) {
      setFrozenResult(liveResult);
      setRunning(false);
      setSingleShot(true);
      setSingleArmed(false);
    } else {
      // Arm single-shot without falsely freezing an untriggered waveform
      setRunning(true);
      setSingleShot(false);
      setSingleArmed(true);
      setFrozenResult(null);
    }
  };

  const handleFactoryDefault = () => {
    setRunning(true);
    setSingleShot(false);
    setSingleArmed(false);
    setFrozenResult(null);
    setActiveCh(1);
    setTrigCh(1);
    setChEnabled({ 1: true, 2: true, 3: true, 4: true });
    setChVScale({ 1: 2, 2: 2, 3: 2, 4: 2 });
    setChOffsetDiv({ 1: 0, 2: 0, 3: 0, 4: 0 });
    setChCoupling({ 1: 'DC', 2: 'DC', 3: 'DC', 4: 'DC' });
    setChProbeAtten({ 1: 10, 2: 10, 3: 10, 4: 10 });
    setChannelNets({});
    setTimeScaleUs(liveResult.suggestedTimeScaleUs);
    setTrigLevelV(0);
    setTrigSlope('rising');
    setCursorsOn(true);
    setShowMeasureHud(true);
    setSelectedMetrics(DEFAULT_2D_METRICS);
    setGridBrightness(0.65);
    setDisplayVectors(true);
    setPersistence(false);
    setBwLimit(false);
    setActiveMenu('none');
  };

  const toggleMetric = (id: Scope2DMetricId) => {
    setSelectedMetrics((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((m) => m !== id) : prev) : [...prev, id]
    );
  };

  const transformChannelSamples = (
    ch: 1 | 2 | 3 | 4,
    raw: number[],
    vavg: number,
    dtS: number
  ): number[] => conditionScopeChannelSamples(raw, chCoupling[ch], vavg, bwLimit, dtS);

  // Always-fresh refs for functional rotary-knob updaters (zero stale closures during rapid continuous drag!)
  const displayTimeScaleUs = timeScaleUs ?? scope.timeScaleUs;
  const fallbackTimeScaleRef = useRef<number>(displayTimeScaleUs);
  fallbackTimeScaleRef.current = displayTimeScaleUs;

  const trigChanData = scope.channels[trigCh];
  const trigMaxSignalAbsV = trigChanData.connected
    ? Math.max(Math.abs(trigChanData.vmax), Math.abs(trigChanData.vmin), trigChanData.vpp * 0.5)
    : 0;
  const trigLimitV = computeScopeTrigLimitV(chVScale[trigCh], trigMaxSignalAbsV);
  const trigMetaRef = useRef<{ vScale: number; maxAbs: number }>({
    vScale: chVScale[trigCh],
    maxAbs: trigMaxSignalAbsV,
  });
  trigMetaRef.current = { vScale: chVScale[trigCh], maxAbs: trigMaxSignalAbsV };

  const activeChRef = useRef(activeCh);
  activeChRef.current = activeCh;
  const chProbeAttenRef = useRef(chProbeAtten);
  chProbeAttenRef.current = chProbeAtten;

  // Unified RIGOL hardware knob direction: CW (+1) zooms IN (smaller V/div and smaller Time/div)
  // Pure functional updaters ensure rapid drag ticks accumulate every single step cleanly!
  const stepVDiv = useCallback((dir: -1 | 1) => {
    const ch = activeChRef.current;
    const atten = chProbeAttenRef.current[ch];
    setChVScale((prev) => ({
      ...prev,
      [ch]: stepScopeVScale(prev[ch], dir, atten),
    }));
  }, []);

  const stepTDiv = useCallback((dir: -1 | 1) => {
    setTimeScaleUs((prev) => stepScopeTimeScaleUs(prev ?? fallbackTimeScaleRef.current, dir));
  }, []);

  const stepOffsetDiv = useCallback((dir: -1 | 1, opts?: { shiftKey?: boolean }) => {
    const ch = activeChRef.current;
    const step = opts?.shiftKey ? 0.25 : 0.05;
    setChOffsetDiv((prev) => ({
      ...prev,
      [ch]: Math.max(-4, Math.min(4, Number((prev[ch] + dir * step).toFixed(2)))),
    }));
  }, []);

  const stepTrigLevel = useCallback((dir: -1 | 1, opts?: { shiftKey?: boolean }) => {
    const { vScale, maxAbs } = trigMetaRef.current;
    setTrigLevelV((prev) =>
      stepScopeTrigLevelV(prev ?? 0, dir, vScale, maxAbs, Boolean(opts?.shiftKey))
    );
  }, []);

  const openTrigDirectEdit = useCallback(() => {
    setTrigEditInvalid(false);
    setTrigEditDraft((trigLevelV ?? 0).toFixed(2));
  }, [trigLevelV]);

  const commitTrigDirectEdit = useCallback(() => {
    if (trigEditDraft === null) return;
    const parsed = parseScopeVoltageInput(trigEditDraft);
    if (parsed === null) {
      setTrigEditInvalid(true);
      return;
    }
    const maxDirect = Math.max(trigLimitV, 300);
    const clamped = Math.max(-maxDirect, Math.min(maxDirect, parsed));
    setTrigLevelV(Number(clamped.toFixed(3)));
    setTrigEditDraft(null);
    setTrigEditInvalid(false);
  }, [trigEditDraft, trigLimitV]);

  // Interactive cursor dragging on the 12x8 CRT screen
  const clientXToSample = useCallback(
    (clientX: number): number => {
      const svg = crtSvgRef.current;
      const n = scope.timesS.length;
      if (!svg || n < 2) return 0;
      const rect = svg.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(frac * (n - 1));
    },
    [scope.timesS.length]
  );

  const handleCrtPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!cursorsOn) return;
    const idx = clientXToSample(e.clientX);
    if (e.shiftKey) {
      draggingCursorRef.current = 'B';
      setCursorBIdx(idx);
    } else {
      const distA = Math.abs(idx - cursorAIdx);
      const distB = Math.abs(idx - cursorBIdx);
      if (distB < distA && distB < 14) {
        draggingCursorRef.current = 'B';
        setCursorBIdx(idx);
      } else {
        draggingCursorRef.current = 'A';
        setCursorAIdx(idx);
      }
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleCrtPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingCursorRef.current) return;
    const idx = clientXToSample(e.clientX);
    if (draggingCursorRef.current === 'A') setCursorAIdx(idx);
    else setCursorBIdx(idx);
  };

  const handleCrtPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingCursorRef.current) {
      draggingCursorRef.current = null;
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const dtSampleS =
    scope.timesS.length >= 2 ? Math.max(1e-12, scope.timesS[1] - scope.timesS[0]) : 1e-6;
  const activeChanData = scope.channels[activeCh];
  const activeSamples = activeChanData.connected
    ? transformChannelSamples(activeCh, activeChanData.voltagesV, activeChanData.vavg, dtSampleS)
    : [];
  const activeCoupling = chCoupling[activeCh];
  const effectiveTrigV = trigLevelV ?? 0;
  const activeVScale = chVScale[activeCh];
  const vToY = (volts: number, ch: 1 | 2 | 3 | 4): number => {
    const divFromCenter = volts / Math.max(1e-4, chVScale[ch]) + chOffsetDiv[ch];
    return CRT_H / 2 - divFromCenter * CELL_H;
  };
  const trigY = Math.max(8, Math.min(CRT_H - 8, vToY(effectiveTrigV, trigCh)));

  const nSamples = Math.max(2, scope.timesS.length);
  const idxA = Math.max(0, Math.min(nSamples - 1, cursorAIdx));
  const idxB = Math.max(0, Math.min(nSamples - 1, cursorBIdx));
  const xAPx = (idxA / (nSamples - 1)) * CRT_W;
  const xBPx = (idxB / (nSamples - 1)) * CRT_W;
  const tA = scope.timesS[idxA] ?? 0;
  const tB = scope.timesS[idxB] ?? 0;
  const vA = activeChanData.connected ? (activeSamples[idxA] ?? 0) : null;
  const vB = activeChanData.connected ? (activeSamples[idxB] ?? 0) : null;
  const dT = Math.abs(tB - tA);
  const dV = vA !== null && vB !== null ? vB - vA : null;

  const vKnobAngle = -135 + (nearestLogIndex(V_SCALES, activeVScale) / Math.max(1, V_SCALES.length - 1)) * 270;
  const tKnobAngle =
    -135 + (nearestLogIndex(T_SCALES_US, displayTimeScaleUs) / Math.max(1, T_SCALES_US.length - 1)) * 270;
  const trigKnobAngle = Math.max(
    -135,
    Math.min(135, (effectiveTrigV / Math.max(0.25, trigLimitV)) * 135)
  );

  // Compute all 15 authentic RIGOL DS1054Z measurements on conditioned (coupling + BW-limit) samples!
  const metricValues = useMemo<Record<Scope2DMetricId, { label: string; text: string }>>(() => {
    const isGnd = activeCoupling === 'GND';
    const isAc = activeCoupling === 'AC';
    const connected = activeChanData.connected;
    let vmax = isGnd ? 0 : isAc ? activeChanData.vmax - activeChanData.vavg : activeChanData.vmax;
    let vmin = isGnd ? 0 : isAc ? activeChanData.vmin - activeChanData.vavg : activeChanData.vmin;
    let vpp = isGnd ? 0 : activeChanData.vpp;
    let vavg = isAc || isGnd ? 0 : activeChanData.vavg;
    let vrms = isGnd
      ? 0
      : isAc
        ? Math.sqrt(Math.max(0, activeChanData.vrms * activeChanData.vrms - activeChanData.vavg * activeChanData.vavg))
        : activeChanData.vrms;
    if (connected && !isGnd && bwLimit && activeSamples.length >= 4) {
      let mn = Infinity;
      let mx = -Infinity;
      let sum = 0;
      let sq = 0;
      for (let i = 0; i < activeSamples.length; i++) {
        const v = activeSamples[i];
        if (v < mn) mn = v;
        if (v > mx) mx = v;
        sum += v;
        sq += v * v;
      }
      vmax = mx;
      vmin = mn;
      vpp = mx - mn;
      vavg = sum / activeSamples.length;
      vrms = Math.sqrt(sq / activeSamples.length);
    }
    const vamp = isGnd ? 0 : bwLimit ? vpp : (activeChanData.vamp ?? activeChanData.vpp);
    const vtop = isGnd ? 0 : isAc ? (activeChanData.vtop ?? activeChanData.vmax) - activeChanData.vavg : (activeChanData.vtop ?? activeChanData.vmax);
    const vbase = isGnd ? 0 : isAc ? (activeChanData.vbase ?? activeChanData.vmin) - activeChanData.vavg : (activeChanData.vbase ?? activeChanData.vmin);

    return {
      vpp: { label: 'Vpp', text: connected ? formatEngVal(vpp, 'V') : '—' },
      vmax: { label: 'Vmax', text: connected ? formatEngVal(vmax, 'V') : '—' },
      vmin: { label: 'Vmin', text: connected ? formatEngVal(vmin, 'V') : '—' },
      vamp: { label: 'Vamp', text: connected ? formatEngVal(vamp, 'V') : '—' },
      vtop: { label: 'Vtop', text: connected ? formatEngVal(vtop, 'V') : '—' },
      vbase: { label: 'Vbase', text: connected ? formatEngVal(vbase, 'V') : '—' },
      vavg: { label: 'Vavg', text: connected ? formatEngVal(vavg, 'V') : '—' },
      vrms: { label: 'Vrms', text: connected ? formatEngVal(vrms, 'V') : '—' },
      freq: { label: 'Freq', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.freqHz, 'Hz') },
      period: { label: 'Period', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.periodS, 's') },
      duty: { label: 'Duty+', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.dutyPct, '%') },
      negDuty: { label: 'Duty-', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.negDutyPct ?? null, '%') },
      posWidth: { label: '+Width', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.posWidthS ?? null, 's') },
      rise: { label: 'Rise', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.riseTimeS ?? null, 's') },
      fall: { label: 'Fall', text: !connected || isGnd ? '—' : formatEngVal(activeChanData.fallTimeS ?? null, 's') },
    };
  }, [activeChanData, activeCoupling, bwLimit, activeSamples]);

  return (
    <div className="vc-rigol2d-frame" data-testid="rigol-2d-frontpanel">
      {/* LEFT MAIN CRT DISPLAY + MEASURE HUD + CURSOR TELEMETRY */}
      <div className="vc-rigol2d-screen-col">
        <div className="vc-rigol2d-bezel-inner eng-ltr" dir="ltr">
          {/* Top RIGOL DS1054Z CRT Status Bar */}
          <div className="vc-rigol2d-crt-header">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className="vc-rigol2d-brand">RIGOL</span>
              <span className="vc-rigol2d-model">DS1054Z</span>
              <span
                className={`vc-rigol2d-status-pill ${
                  !running ? 'stop' : singleArmed ? 'run' : scope.triggered ? 'trig' : 'run'
                }`}
                data-testid="rigol2d-run-status"
              >
                {!running
                  ? singleShot
                    ? 'SINGLE'
                    : 'STOP'
                  : singleArmed
                    ? 'WAIT'
                    : scope.triggered
                      ? "T'D"
                      : 'AUTO'}
              </span>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 11 }}>
              <span style={{ color: '#94a3b8' }}>
                H <strong style={{ color: '#e2ecf8' }} data-testid="rigol2d-crt-tdiv">{formatTDiv(displayTimeScaleUs)}/div</strong>
              </span>
              <button
                type="button"
                className="vc-rigol2d-crt-trig-btn"
                onClick={openTrigDirectEdit}
                title={lang === 'fa' ? 'کلیک برای تایپ مستقیم ولتاژ تریگر' : 'Click to type trigger voltage'}
                data-testid="rigol2d-crt-trig-btn"
              >
                T CH{trigCh} {trigSlope === 'rising' ? '↗' : '↘'} {effectiveTrigV.toFixed(2)}V
              </button>
            </div>
          </div>

          {/* Center CRT Body: 12×8 Graticule SVG + Live MEASURE Sidebar */}
          <div className="vc-rigol2d-crt-main">
            <div className="vc-rigol2d-crt-stage">
              <svg
                ref={crtSvgRef}
                viewBox={`0 0 ${CRT_W} ${CRT_H}`}
                className="vc-rigol2d-crt-svg eng-ltr"
                direction="ltr"
                preserveAspectRatio="none"
                onPointerDown={handleCrtPointerDown}
                onPointerMove={handleCrtPointerMove}
                onPointerUp={handleCrtPointerUp}
                data-testid="rigol2d-crt-svg"
              >
                {/* Jet-black CRT backdrop */}
                <rect x={0} y={0} width={CRT_W} height={CRT_H} fill="#040811" />

                {/* 12 × 8 Major Graticule Grid (Live Grid Brightness) */}
                {Array.from({ length: DIV_X + 1 }, (_, i) => {
                  const x = i * CELL_W;
                  const isCenter = i === DIV_X / 2;
                  return (
                    <line
                      key={`gx-${i}`}
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={CRT_H}
                      stroke={`rgba(148,163,184,${(isCenter ? 0.52 : 0.24) * gridBrightness})`}
                      strokeWidth={isCenter ? 1.15 : 0.8}
                      strokeDasharray={isCenter ? undefined : '2 3'}
                    />
                  );
                })}
                {Array.from({ length: DIV_Y + 1 }, (_, j) => {
                  const y = j * CELL_H;
                  const isCenter = j === DIV_Y / 2;
                  return (
                    <line
                      key={`gy-${j}`}
                      x1={0}
                      y1={y}
                      x2={CRT_W}
                      y2={y}
                      stroke={`rgba(148,163,184,${(isCenter ? 0.52 : 0.24) * gridBrightness})`}
                      strokeWidth={isCenter ? 1.15 : 0.8}
                      strokeDasharray={isCenter ? undefined : '2 3'}
                    />
                  );
                })}

                {/* Center axis fine graduation ticks */}
                {Array.from({ length: DIV_X * 5 + 1 }, (_, k) => {
                  const x = (k * CELL_W) / 5;
                  return (
                    <line
                      key={`tx-${k}`}
                      x1={x}
                      y1={CRT_H / 2 - 3.5}
                      x2={x}
                      y2={CRT_H / 2 + 3.5}
                      stroke="rgba(148,163,184,0.3)"
                      strokeWidth={0.8}
                    />
                  );
                })}
                {Array.from({ length: DIV_Y * 5 + 1 }, (_, k) => {
                  const y = (k * CELL_H) / 5;
                  return (
                    <line
                      key={`ty-${k}`}
                      x1={CRT_W / 2 - 3.5}
                      y1={y}
                      x2={CRT_W / 2 + 3.5}
                      y2={y}
                      stroke="rgba(148,163,184,0.3)"
                      strokeWidth={0.8}
                    />
                  );
                })}

                {/* Trigger Level Dashed Line + Right-Edge Orange Trigger Pointer */}
                <line
                  x1={0}
                  y1={trigY}
                  x2={CRT_W}
                  y2={trigY}
                  stroke="rgba(251,146,60,0.45)"
                  strokeWidth={1}
                  strokeDasharray="5 4"
                />
                <polygon
                  points={`${CRT_W - 14},${trigY} ${CRT_W},${trigY - 6} ${CRT_W},${trigY + 6}`}
                  fill="#fb923c"
                />
                <text x={CRT_W - 6} y={trigY + 3} textAnchor="middle" fontSize="8" fontWeight="900" fill="#09101c">
                  T
                </text>

                {/* Glowing Live Waveforms for CH1–CH4 (Vectors / Dots + Persistence + AC/DC/GND Coupling) */}
                {([1, 2, 3, 4] as const).map((ch) => {
                  const data = scope.channels[ch];
                  if (!chEnabled[ch] || !data.connected || data.voltagesV.length < 2) return null;
                  const samples = transformChannelSamples(ch, data.voltagesV, data.vavg, dtSampleS);
                  const coords = samples.map((v, idx) => ({
                    x: (idx / (samples.length - 1)) * CRT_W,
                    y: Math.max(-40, Math.min(CRT_H + 40, vToY(v, ch))),
                  }));
                  const pts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                  const zeroY = Math.max(10, Math.min(CRT_H - 10, vToY(0, ch)));
                  return (
                    <g key={`ch-${ch}`} data-testid={`rigol2d-trace-ch${ch}`}>
                      {persistence && (
                        <polyline
                          points={pts}
                          fill="none"
                          stroke={CH_COLORS[ch]}
                          strokeWidth={11}
                          strokeOpacity={0.14}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {displayVectors ? (
                        <>
                          {/* Soft phosphor halo */}
                          <polyline
                            points={pts}
                            fill="none"
                            stroke={CH_COLORS[ch]}
                            strokeWidth={5.2}
                            strokeOpacity={0.22}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {/* Crisp beam core */}
                          <polyline
                            points={pts}
                            fill="none"
                            stroke={CH_COLORS[ch]}
                            strokeWidth={ch === activeCh ? 2.3 : 1.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </>
                      ) : (
                        coords
                          .filter((_, i) => i % 2 === 0)
                          .map((c, i) => (
                            <circle
                              key={i}
                              cx={c.x}
                              cy={c.y}
                              r={ch === activeCh ? 2.0 : 1.5}
                              fill={CH_COLORS[ch]}
                            />
                          ))
                      )}
                      {/* Left-edge ground reference flag */}
                      <polygon
                        points={`0,${zeroY - 6} 14,${zeroY - 6} 20,${zeroY} 14,${zeroY + 6} 0,${zeroY + 6}`}
                        fill={CH_COLORS[ch]}
                      />
                      <text x={7.5} y={zeroY + 3} textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#060d18">
                        {ch}
                      </text>
                    </g>
                  );
                })}

                {/* Interactive Dual Cursors A & B */}
                {cursorsOn && (
                  <g pointerEvents="none">
                    <line
                      x1={xAPx}
                      y1={0}
                      x2={xAPx}
                      y2={CRT_H}
                      stroke="#facc15"
                      strokeWidth={1.15}
                      strokeDasharray="4 3"
                    />
                    <rect x={Math.min(CRT_W - 18, xAPx + 3)} y={5} width={15} height={14} rx={3} fill="#facc15" />
                    <text
                      x={Math.min(CRT_W - 10.5, xAPx + 10.5)}
                      y={15}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="900"
                      fill="#060d18"
                    >
                      A
                    </text>

                    <line
                      x1={xBPx}
                      y1={0}
                      x2={xBPx}
                      y2={CRT_H}
                      stroke="#38bdf8"
                      strokeWidth={1.15}
                      strokeDasharray="4 3"
                    />
                    <rect x={Math.min(CRT_W - 18, xBPx + 3)} y={5} width={15} height={14} rx={3} fill="#38bdf8" />
                    <text
                      x={Math.min(CRT_W - 10.5, xBPx + 10.5)}
                      y={15}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="900"
                      fill="#060d18"
                    >
                      B
                    </text>
                  </g>
                )}
              </svg>

              {/* Phase 35: On-CRT ALL MEASURE 15-Metric Table Overlay */}
              {showAllMeasure && (
                <div className="vc-rigol2d-all-meas-overlay" data-testid="rigol2d-all-measure-overlay">
                  <div className="vc-rigol2d-all-meas-head" style={{ color: CH_COLORS[activeCh] }}>
                    <span>ALL MEASURE · CH{activeCh}</span>
                    <span>{activeChanData.connected ? activeChanData.label : 'UNCONNECTED'}</span>
                  </div>
                  <div className="vc-rigol2d-all-meas-grid">
                    {RIGOL_MEASUREMENT_CATALOG.map((m) => (
                      <div key={m.id} className="vc-rigol2d-all-meas-cell">
                        <span>{metricValues[m.id].label}</span>
                        <strong>{metricValues[m.id].text}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Right-Side MEASURE HUD Strip (with selectable 15 metrics + ALL MEASURE) */}
            {showMeasureHud && (
              <div className="vc-rigol2d-measure-col" data-testid="rigol2d-measure-hud">
                <div
                  className="vc-rigol2d-measure-head"
                  style={{ color: CH_COLORS[activeCh] }}
                >
                  MEASURE • CH{activeCh} ({activeCoupling}{bwLimit ? '·BW' : ''})
                </div>
                <div className="vc-rigol2d-measure-net">
                  {activeChanData.connected ? activeChanData.label : 'UNCONNECTED'}
                </div>
                <div className="vc-rigol2d-measure-list">
                  {selectedMetrics.map((mId) => (
                    <div key={mId} className="vc-rigol2d-m-row">
                      <span>{metricValues[mId].label}</span>
                      <strong>{metricValues[mId].text}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom CRT Channel Scale Bar + Cursor Readout Strip */}
          <div className="vc-rigol2d-crt-footer">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {([1, 2, 3, 4] as const).map((ch) => {
                const cData = scope.channels[ch];
                const isOn = chEnabled[ch] && cData.connected;
                return (
                  <button
                    key={ch}
                    type="button"
                    className={`vc-rigol2d-ch-pill ${activeCh === ch ? 'selected' : ''} ${isOn ? 'on' : ''}`}
                    style={{
                      borderColor: activeCh === ch ? CH_COLORS[ch] : undefined,
                      color: isOn ? CH_COLORS[ch] : '#64748b',
                    }}
                    onClick={() => setActiveCh(ch)}
                  >
                    <strong>CH{ch}</strong>
                    <span>
                      {isOn
                        ? `${formatVDiv(chVScale[ch])} ${chCoupling[ch]} ${chProbeAtten[ch]}×`
                        : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>

            {cursorsOn && (
              <div className="vc-rigol2d-cursor-strip" data-testid="rigol2d-cursors-readout">
                <span style={{ color: '#facc15' }}>
                  A: {formatEngVal(tA, 's')} ({vA !== null ? formatEngVal(vA, 'V') : '—'})
                </span>
                <span style={{ color: '#38bdf8' }}>
                  B: {formatEngVal(tB, 's')} ({vB !== null ? formatEngVal(vB, 'V') : '—'})
                </span>
                <span style={{ color: '#34d399', fontWeight: 800 }}>
                  ΔX: {formatEngVal(dT, 's')}
                  {dT > 1e-9 ? ` (${formatEngVal(1 / dT, 'Hz')})` : ''}
                </span>
                {dV !== null && (
                  <span style={{ color: '#f472b6', fontWeight: 800 }}>
                    ΔY: {formatEngVal(dV, 'V')}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT TACTILE RIGOL DS1054Z HARDWARE CONTROL BAY */}
      <aside className="vc-rigol2d-controls" aria-label="RIGOL DS1054Z Hardware Controls">
        {/* Top Illumination Row: RUN/STOP, AUTO, SINGLE */}
        <div className="vc-rigol2d-ctrl-group">
          <div className="vc-rigol2d-ctrl-row">
            <button
              type="button"
              className={`vc-rigol2d-hw-btn ${running ? 'hw-run' : 'hw-stop'}`}
              onClick={handleToggleRun}
              data-testid="rigol2d-run-btn"
            >
              {running ? <Pause size={12} /> : <Play size={12} />}
              <span className="eng-ltr">{running ? t.schScopeStop : t.schScopeRun}</span>
            </button>
            <button
              type="button"
              className={`vc-rigol2d-hw-btn hw-auto ${autoFlash ? 'flash' : ''}`}
              onClick={handleAutoSet}
              data-testid="rigol2d-auto-btn"
              data-auto-flash={autoFlash ? 'true' : 'false'}
            >
              <Sparkles size={12} />
              <span className="eng-ltr">{t.schScopeAuto}</span>
            </button>
            <button
              type="button"
              className={`vc-rigol2d-hw-btn ${singleShot ? 'hw-single' : ''}`}
              onClick={handleSingle}
              data-testid="rigol2d-single-btn"
            >
              <Zap size={12} />
              <span className="eng-ltr">{t.schScopeSingle}</span>
            </button>
          </div>
        </div>

        {/* CH1–CH4 Selector + Net Routing */}
        <div className="vc-rigol2d-ctrl-group">
          <div className="vc-rigol2d-ctrl-label">CHANNELS (CH1 – CH4)</div>
          <div className="vc-rigol2d-ch-grid">
            {([1, 2, 3, 4] as const).map((ch) => {
              const isAct = activeCh === ch;
              const enabled = chEnabled[ch];
              return (
                <button
                  key={ch}
                  type="button"
                  className={`vc-rigol2d-ch-btn ${isAct ? 'active' : ''}`}
                  style={{
                    borderColor: isAct ? CH_COLORS[ch] : undefined,
                    color: enabled ? CH_COLORS[ch] : '#64748b',
                    background: isAct ? `${CH_COLORS[ch]}22` : undefined,
                  }}
                  onClick={() => {
                    if (activeCh === ch) {
                      setChEnabled((prev) => ({ ...prev, [ch]: !prev[ch] }));
                    } else {
                      setActiveCh(ch);
                      setChEnabled((prev) => ({ ...prev, [ch]: true }));
                    }
                  }}
                  data-testid={`rigol2d-ch${ch}-btn`}
                >
                  <span className="eng-ltr">CH{ch}</span>
                  <span style={{ fontSize: 8.5, opacity: 0.85 }}>{enabled ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>

          {netList.length > 0 && (
            <select
              className="vc-input eng-ltr"
              style={{ height: 28, fontSize: 11, marginTop: 4 }}
              value={channelNets[activeCh] ?? ''}
              onChange={(e) =>
                setChannelNets((prev) => ({
                  ...prev,
                  [activeCh]: e.target.value || null,
                }))
              }
              aria-label={`CH${activeCh} Probe Source`}
              data-testid="rigol2d-ch-net-select"
            >
              <option value="">
                Auto ({activeChanData.connected ? activeChanData.label : 'Unassigned'})
              </option>
              {netList.map((n) => (
                <option key={n.netId} value={n.netId}>
                  {n.label} ({n.voltageV.toFixed(2)} V)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* PHASE 35: UNIVERSAL INTERACTIVE ROTARY KNOBS (V/div, Time/div, Vertical POS, Trigger) */}
        <div className="vc-rigol2d-ctrl-group">
          <div className="vc-rigol2d-knobs-2x2" dir="ltr">
            <InteractiveRotaryKnob
              label="V/DIV"
              sublabel={`CH${activeCh}`}
              valueText={`${formatVDiv(activeVScale)}`}
              angleDeg={vKnobAngle}
              accent={CH_COLORS[activeCh]}
              size="md"
              onStep={stepVDiv}
              testId="rigol2d-knob-vdiv"
            />
            <InteractiveRotaryKnob
              label="TIME/DIV"
              valueText={formatTDiv(displayTimeScaleUs)}
              angleDeg={tKnobAngle}
              accent="#38bdf8"
              size="md"
              onStep={stepTDiv}
              testId="rigol2d-knob-tdiv"
            />
            <InteractiveRotaryKnob
              label="V.POS"
              sublabel="Shift×5"
              valueText={`${chOffsetDiv[activeCh].toFixed(2)} div`}
              angleDeg={chOffsetDiv[activeCh] * 36}
              accent={CH_COLORS[activeCh]}
              size="sm"
              onStep={stepOffsetDiv}
              testId="rigol2d-knob-offset"
            />
            <InteractiveRotaryKnob
              label="TRIG LVL"
              sublabel={`CH${trigCh} · Shift×5`}
              valueText={`${effectiveTrigV.toFixed(2)} V`}
              angleDeg={trigKnobAngle}
              accent="#fb923c"
              size="sm"
              onStep={stepTrigLevel}
              onValueClick={openTrigDirectEdit}
              valueTestId="rigol2d-trig-val-btn"
              valueSlot={
                trigEditDraft !== null ? (
                  <input
                    ref={trigInputRef}
                    type="text"
                    className={`vc-rigol2d-trig-inline-input eng-ltr ${trigEditInvalid ? 'invalid' : ''}`}
                    value={trigEditDraft}
                    onChange={(e) => {
                      setTrigEditDraft(e.target.value);
                      setTrigEditInvalid(false);
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitTrigDirectEdit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setTrigEditDraft(null);
                        setTrigEditInvalid(false);
                      }
                    }}
                    onBlur={commitTrigDirectEdit}
                    aria-label="Trigger Voltage (V)"
                    data-testid="rigol2d-trig-input"
                  />
                ) : undefined
              }
              title={
                lang === 'fa'
                  ? 'درگ / اسکرول برای تنظیم ولتاژ تریگر (با Shift پنج‌برابر سریع‌تر) — روی عدد کلیک کنید تا مستقیم تایپ شود'
                  : 'Drag/wheel to adjust trigger voltage (Shift for 5× faster) — click value to type directly'
              }
              testId="rigol2d-knob-trig"
            />
          </div>
          <div className="vc-rigol2d-ctrl-row" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="vc-rigol2d-hw-btn"
              onClick={() => setTrigCh((c) => ((c % 4) + 1) as 1 | 2 | 3 | 4)}
              title={lang === 'fa' ? 'تغییر کانال تریگر (مستقل از کانال فعال)' : 'Cycle Trigger Source Channel'}
              data-testid="rigol2d-trig-src-btn"
            >
              <span className="eng-ltr" style={{ color: CH_COLORS[trigCh], fontWeight: 800 }}>
                SRC CH{trigCh}
              </span>
            </button>
            <button
              type="button"
              className="vc-rigol2d-hw-btn"
              onClick={() => setTrigSlope((s) => (s === 'rising' ? 'falling' : 'rising'))}
              data-testid="rigol2d-trig-slope-btn"
            >
              {trigSlope === 'rising' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              <span className="eng-ltr">{trigSlope === 'rising' ? 'RISE' : 'FALL'}</span>
            </button>
            <button
              type="button"
              className={`vc-rigol2d-hw-btn ${cursorsOn ? 'hw-auto' : ''}`}
              onClick={() => setCursorsOn((v) => !v)}
              data-testid="rigol2d-cursors-btn"
            >
              <Crosshair size={12} />
              <span className="eng-ltr">CURSORS</span>
            </button>
          </div>
        </div>

        {/* PHASE 16: MEASURE, DISPLAY & DEFAULT HARDWARE SOFTKEY MENU */}
        <div className="vc-rigol2d-ctrl-group">
          <div className="vc-rigol2d-ctrl-label">
            <span>MENU &amp; SYSTEM</span>
            <span className="eng-ltr" style={{ color: '#94a3b8' }}>
              {bwLimit ? '20M BWL' : 'FULL BW'}
            </span>
          </div>
          <div className="vc-rigol2d-ctrl-row">
            <button
              type="button"
              className={`vc-rigol2d-hw-btn ${activeMenu === 'measure' ? 'hw-auto' : ''}`}
              onClick={() => setActiveMenu((m) => (m === 'measure' ? 'none' : 'measure'))}
              data-testid="rigol2d-measure-btn"
            >
              <Gauge size={11} />
              <span className="eng-ltr">MEASURE</span>
            </button>
            <button
              type="button"
              className={`vc-rigol2d-hw-btn ${activeMenu === 'display' ? 'hw-auto' : ''}`}
              onClick={() => setActiveMenu((m) => (m === 'display' ? 'none' : 'display'))}
              data-testid="rigol2d-display-btn"
            >
              <Monitor size={11} />
              <span className="eng-ltr">DISPLAY</span>
            </button>
            <button
              type="button"
              className="vc-rigol2d-hw-btn hw-default"
              onClick={handleFactoryDefault}
              title={lang === 'fa' ? 'بازنشانی کارخانه (DEFAULT)' : 'Factory Default Reset'}
              data-testid="rigol2d-default-btn"
            >
              <RotateCcw size={11} />
              <span className="eng-ltr">DEFAULT</span>
            </button>
          </div>

          {activeMenu === 'measure' && (
            <div className="vc-rigol2d-subpanel eng-ltr" dir="ltr" data-testid="rigol2d-measure-menu">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className={`vc-chip ${showMeasureHud ? 'active' : ''}`}
                  onClick={() => setShowMeasureHud((v) => !v)}
                >
                  SIDEBAR: {showMeasureHud ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  className={`vc-chip ${showAllMeasure ? 'active' : ''}`}
                  aria-pressed={showAllMeasure}
                  onClick={() => setShowAllMeasure((v) => !v)}
                  data-testid="rigol2d-all-measure-btn"
                >
                  <LayoutGrid size={10} />
                  ALL MEASURE (15)
                </button>
              </div>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8' }}>VOLTAGE (8)</div>
              <div className="vc-chip-row">
                {VOLTAGE_2D_METRICS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`vc-chip ${selectedMetrics.includes(m.id) ? 'active' : ''}`}
                    onClick={() => toggleMetric(m.id)}
                    data-testid={`rigol2d-metric-${m.id}`}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8' }}>TIME / EDGE (7)</div>
              <div className="vc-chip-row">
                {TIME_2D_METRICS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`vc-chip ${selectedMetrics.includes(m.id) ? 'active' : ''}`}
                    onClick={() => toggleMetric(m.id)}
                    data-testid={`rigol2d-metric-${m.id}`}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeMenu === 'display' && (
            <div className="vc-rigol2d-subpanel eng-ltr" dir="ltr" data-testid="rigol2d-display-menu">
              <div className="vc-field" style={{ gap: 2 }}>
                <div className="vc-field-label" style={{ fontSize: 10 }}>
                  <span>GRID BRIGHTNESS</span>
                  <span>{Math.round(gridBrightness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={Math.round(gridBrightness * 100)}
                  onChange={(e) => setGridBrightness(Number(e.target.value) / 100)}
                  className="vc-learn-range"
                  data-testid="rigol2d-grid-slider"
                />
              </div>

              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`vc-chip ${displayVectors ? 'active' : ''}`}
                  onClick={() => setDisplayVectors((v) => !v)}
                  data-testid="rigol2d-vectors-btn"
                >
                  <SlidersHorizontal size={10} />
                  {displayVectors ? 'VECTORS' : 'DOTS'}
                </button>
                <button
                  type="button"
                  className={`vc-chip ${persistence ? 'active' : ''}`}
                  onClick={() => setPersistence((v) => !v)}
                  data-testid="rigol2d-persist-btn"
                >
                  PERSIST: {persistence ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  className={`vc-chip ${bwLimit ? 'active' : ''}`}
                  onClick={() => setBwLimit((v) => !v)}
                  data-testid="rigol2d-bwl-btn"
                >
                  BW 20M: {bwLimit ? 'ON' : 'OFF'}
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <div className="vc-seg">
                  {(['DC', 'AC', 'GND'] as const).map((cp) => (
                    <button
                      key={cp}
                      type="button"
                      className={`vc-seg-btn ${chCoupling[activeCh] === cp ? 'active' : ''}`}
                      style={{ fontSize: 10, paddingInline: 6 }}
                      onClick={() => setChCoupling((p) => ({ ...p, [activeCh]: cp }))}
                      data-testid={`rigol2d-cpl-${cp.toLowerCase()}`}
                    >
                      {cp}
                    </button>
                  ))}
                </div>
                <div className="vc-seg">
                  {([1, 10] as const).map((att) => (
                    <button
                      key={att}
                      type="button"
                      className={`vc-seg-btn ${chProbeAtten[activeCh] === att ? 'active' : ''}`}
                      style={{ fontSize: 10, paddingInline: 6 }}
                      onClick={() => {
                        setChProbeAtten((p) => ({ ...p, [activeCh]: att }));
                        setChVScale((prev) => ({
                          ...prev,
                          [activeCh]: Math.max(0.001 * att, Math.min(10 * att, prev[activeCh])),
                        }));
                      }}
                      data-testid={`rigol2d-probe-${att}x`}
                    >
                      {att}×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
