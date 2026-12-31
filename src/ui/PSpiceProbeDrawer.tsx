/**
 * CircuitLoft — Dedicated Full-Page Waveform Analyzer, Engineering Math Calculator & 2D RIGOL Oscilloscope
 *
 * Strictly code-split into Vite's lazy `'schematic-studio'` chunk (0 bytes on boot).
 * - `schematicInstrumentView === 'analyzer'`: TRUE FULL-PAGE (`100vw × 100vh`) Full-Width Waveform Analyzer
 *   with 3 organized Top Toolbar tool popovers:
 *     1. Display & Graph Markers (custom mini waveform graph icon — Peak Max, Trough Min, RMS/Avg lines,
 *        Pk-Pk band, interactive Click-to-Pin point markers M1..Mn, grid & sample dots, trace visibility)
 *     2. Calculator & Circuit Signals (`V(N1) / I(R1)` -> `Ω`, `V * I` -> `W`, presets, keypad, live signals)
 *     3. Analysis Settings & Types (Transient, AC Bode, Harmonic FFT + THD%, Step Response, DC Sweep, DC Bias
 *        with Start / Stop / Step controls)
 * - `schematicInstrumentView === 'scope'`: Authentic 2D RIGOL DS1054Z Oscilloscope front panel.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Calculator,
  ChevronDown,
  Delete,
  Download,
  Eye,
  EyeOff,
  MapPin,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  TrendingUp,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import type { PSpiceAnalysisKind, PSpiceTrace } from '../core/schematic';
import {
  buildWaveformCalcPresets,
  evaluateWaveformExpression,
} from '../core/schematic';
import { formatNoNegZero, formatWaveformUnit, normalizeZero } from '../core/colorCodes';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { MathText } from './MathText';
import { PSpiceRigolScopePanel } from './PSpiceRigolScopePanel';

const PLOT_W = 1220;
const PLOT_H = 470;
const PAD_L = 70;
const PAD_R = 72;
const PAD_T = 26;
const PAD_B = 36;
const INNER_W = PLOT_W - PAD_L - PAD_R;
const INNER_H = PLOT_H - PAD_T - PAD_B;

const COMPUTED_TRACE_COLORS = [
  '#e879f9',
  '#22d3ee',
  '#facc15',
  '#34d399',
  '#fb923c',
  '#a78bfa',
  '#f43f5e',
  '#38bdf8',
];

const CALC_OPERATORS: Array<{ label: string; insert: string }> = [
  { label: '+', insert: ' + ' },
  { label: '−', insert: ' - ' },
  { label: '×', insert: ' * ' },
  { label: '÷', insert: ' / ' },
  { label: '^', insert: '^' },
  { label: '(', insert: '(' },
  { label: ')', insert: ')' },
];

const CALC_FUNCTIONS: Array<{ label: string; insert: string; tipFa: string; tipEn: string }> = [
  { label: 'ABS', insert: 'ABS(', tipFa: 'قدرمطلق', tipEn: 'Absolute value' },
  { label: 'SQRT', insert: 'SQRT(', tipFa: 'جذر', tipEn: 'Square root' },
  { label: 'DB', insert: 'DB(', tipFa: 'دسی‌بل 20·log10', tipEn: '20·log10(|x|)' },
  { label: 'LOG10', insert: 'LOG10(', tipFa: 'لگاریتم پایه ۱۰', tipEn: 'Base-10 logarithm' },
  { label: 'AVG', insert: 'AVG(', tipFa: 'میانگین متحرک', tipEn: 'Running average' },
  { label: 'RMS', insert: 'RMS(', tipFa: 'مقدار مؤثر RMS', tipEn: 'Running RMS' },
  { label: 'DERIV', insert: 'DERIV(', tipFa: 'مشتق نسبت به X', tipEn: 'Derivative d/dx' },
  { label: 'INTEG', insert: 'INTEG(', tipFa: 'انتگرال نسبت به X', tipEn: 'Integral ∫dx' },
  { label: 'SIN', insert: 'SIN(', tipFa: 'سینوس', tipEn: 'Sine (rad)' },
  { label: 'COS', insert: 'COS(', tipFa: 'کسینوس', tipEn: 'Cosine (rad)' },
];

type WfToolbarMenu = 'display' | 'calc' | 'settings' | null;

interface StoredFormulaSpec {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
}

interface PinnedGraphMarker {
  id: string;
  code: string;
  sampleIdx: number;
  traceId: string;
  color: string;
}

/** Custom-designed mini waveform SVG icon for the Display & Markers topbar tool */
const MiniWaveformGraphIcon: React.FC = () => (
  <svg
    width="26"
    height="16"
    viewBox="0 0 26 16"
    fill="none"
    aria-hidden="true"
    className="vc-wf-graph-icon"
  >
    <rect x="0.8" y="0.8" width="24.4" height="14.4" rx="3" fill="#091322" stroke="#38bdf8" strokeOpacity="0.5" strokeWidth="1" />
    <line x1="3" y1="8" x2="23" y2="8" stroke="#475569" strokeWidth="0.7" strokeDasharray="1.5 1.5" />
    <path
      d="M3 9.5 C5.2 2.2, 8.2 2.2, 10.6 8 C13 13.8, 16 13.8, 18.4 8 C20.2 3.8, 21.8 4.2, 23 7.5"
      stroke="#22d3ee"
      strokeWidth="1.5"
      strokeLinecap="round"
      fill="none"
    />
    <circle cx="6.8" cy="3.6" r="1.7" fill="#facc15" stroke="#070c14" strokeWidth="0.6" />
    <circle cx="14.5" cy="12.4" r="1.7" fill="#fb7185" stroke="#070c14" strokeWidth="0.6" />
  </svg>
);

function formatEngUnit(val: number, unit: string): string {
  return formatWaveformUnit(val, unit);
}

function formatAxisNum(rawVal: number, unit: string): string {
  if (!Number.isFinite(rawVal)) return '0';
  const val = normalizeZero(rawVal, 1e-15);
  const abs = Math.abs(val);
  if (abs === 0) return unit === 'dB' ? '0dB' : unit ? `0${unit}` : '0';
  if (unit === 'Hz') {
    if (abs >= 1e6) return `${Number(formatNoNegZero(val / 1e6, 1))}M`;
    if (abs >= 1e3) return `${Number(formatNoNegZero(val / 1e3, 1))}k`;
    return `${Math.round(val) || 0}`;
  }
  if (unit === 's') {
    if (abs < 1e-6) return `${Number(formatNoNegZero(val * 1e9, 0))}ns`;
    if (abs < 1e-3) return `${Number(formatNoNegZero(val * 1e6, 0))}µs`;
    if (abs < 1) return `${Number(formatNoNegZero(val * 1e3, 1))}ms`;
    return `${Number(formatNoNegZero(val, 2))}s`;
  }
  if (unit === 'dB') return `${Math.round(val) || 0}dB`;
  if (unit === 'A') {
    if (abs < 1e-3) return `${Number(formatNoNegZero(val * 1e6, 0))}µA`;
    if (abs < 1) return `${Number(formatNoNegZero(val * 1e3, 1))}mA`;
    return `${formatNoNegZero(val, 2)}A`;
  }
  if (unit === 'W') {
    if (abs < 1e-3) return `${Number(formatNoNegZero(val * 1e6, 0))}µW`;
    if (abs < 1) return `${Number(formatNoNegZero(val * 1e3, 1))}mW`;
    return `${formatNoNegZero(val, 2)}W`;
  }
  if (unit === 'Ω') {
    if (abs >= 1e6) return `${Number(formatNoNegZero(val / 1e6, 2))}MΩ`;
    if (abs >= 1e3) return `${Number(formatNoNegZero(val / 1e3, 2))}kΩ`;
    return `${Number(formatNoNegZero(val, abs >= 10 ? 1 : 2))}Ω`;
  }
  if (unit === 'J') {
    if (abs < 1e-3) return `${Number(formatNoNegZero(val * 1e6, 1))}µJ`;
    if (abs < 1) return `${Number(formatNoNegZero(val * 1e3, 1))}mJ`;
    return `${formatNoNegZero(val, 2)}J`;
  }
  if (unit === 'V/s') {
    if (abs >= 1e6) return `${Number(formatNoNegZero(val / 1e6, 1))}MV/s`;
    if (abs >= 1e3) return `${Number(formatNoNegZero(val / 1e3, 1))}kV/s`;
    return `${Number(formatNoNegZero(val, 1))}V/s`;
  }
  if (unit === 'V') {
    if (abs > 0 && abs < 0.05) return `${Number(formatNoNegZero(val * 1e3, 1))}mV`;
    return `${Number(formatNoNegZero(val, abs >= 10 ? 1 : 2))}V`;
  }
  return `${Number(formatNoNegZero(val, abs >= 10 ? 1 : 2))}`;
}

function formatDesignatorMath(desig: string): string {
  const m = desig.match(/^([A-Za-z]{1,4})(\d+)$/);
  if (m && m[1].toUpperCase() !== 'CH' && m[1].toUpperCase() !== 'GND') {
    return `${m[1]}_${m[2]}`;
  }
  return desig;
}

export const PSpiceProbeDrawer: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const schematicDoc = useStudioStore((s) => s.schematicDoc);
  const pspiceProfile = useStudioStore((s) => s.pspiceProfile);
  const pspiceResult = useStudioStore((s) => s.pspiceResult);
  const schematicInstrumentView = useStudioStore((s) => s.schematicInstrumentView);

  const setPspiceProfile = useStudioStore((s) => s.setPspiceProfile);
  const runPspiceAnalysis = useStudioStore((s) => s.runPspiceAnalysis);
  const openSchematicInstrument = useStudioStore((s) => s.openSchematicInstrument);
  const closeSchematicInstrument = useStudioStore((s) => s.closeSchematicInstrument);
  const removeSchematicProbe = useStudioStore((s) => s.removeSchematicProbe);

  const isOpen =
    schematicInstrumentView === 'scope' || schematicInstrumentView === 'analyzer';
  const panelTab: 'rigol' | 'analyzer' =
    schematicInstrumentView === 'analyzer' ? 'analyzer' : 'rigol';

  const svgRef = useRef<SVGSVGElement | null>(null);
  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const topbarToolsRef = useRef<HTMLDivElement | null>(null);
  const [cursorAIdx, setCursorAIdx] = useState<number | null>(null);
  const [cursorBIdx, setCursorBIdx] = useState<number | null>(null);
  const draggingCursorRef = useRef<'A' | 'B' | null>(null);

  // Active Topbar Tool Popover ('display' | 'calc' | 'settings' | null)
  const [openMenu, setOpenMenu] = useState<WfToolbarMenu>(null);

  // Display & Graph Marker Tools state
  const [showPeakMax, setShowPeakMax] = useState<boolean>(true);
  const [showPeakMin, setShowPeakMin] = useState<boolean>(true);
  const [showRmsAvg, setShowRmsAvg] = useState<boolean>(false);
  const [showPkPkBand, setShowPkPkBand] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showSampleDots, setShowSampleDots] = useState<boolean>(false);
  const [pinMarkerMode, setPinMarkerMode] = useState<boolean>(false);
  const [pinnedMarkers, setPinnedMarkers] = useState<PinnedGraphMarker[]>([]);
  const markerSeqRef = useRef<number>(1);

  // Waveform Calculator state
  const [formulaDraft, setFormulaDraft] = useState('');
  const [storedFormulas, setStoredFormulas] = useState<StoredFormulaSpec[]>([]);
  const [extraSignalIds, setExtraSignalIds] = useState<string[]>([]);
  const [hiddenTraceIds, setHiddenTraceIds] = useState<Record<string, boolean>>({});
  const [activeCursorTraceId, setActiveCursorTraceId] = useState<string | null>(null);
  const [signalFilter, setSignalFilter] = useState<'all' | 'V' | 'I' | 'W'>('all');

  // Close open topbar popover on outside click
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (topbarToolsRef.current && target && !topbarToolsRef.current.contains(target)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [openMenu]);

  // Close cleanly on Escape (first close popover / pin mode, then close analyzer)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
        ) {
          target.blur();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        if (pinMarkerMode) {
          setPinMarkerMode(false);
          return;
        }
        closeSchematicInstrument();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, openMenu, pinMarkerMode, closeSchematicInstrument]);

  // Reset cursors & pinned markers when analysis domain or sample length changes
  useEffect(() => {
    const n = pspiceResult?.xValues.length ?? 0;
    if (n > 2) {
      setCursorAIdx(Math.floor(n * 0.35));
      setCursorBIdx(null);
    } else {
      setCursorAIdx(null);
      setCursorBIdx(null);
    }
    setPinnedMarkers([]);
    markerSeqRef.current = 1;
  }, [pspiceResult?.kind, pspiceResult?.xValues.length]);

  const sweepableSources = useMemo(
    () =>
      schematicDoc.nodes.filter(
        (n) => n.sourceKind === 'dc-psu' || n.sourceKind === 'ac-source'
      ),
    [schematicDoc.nodes]
  );

  // Catalog of all circuit signals (probed + unprobed V/I/W) for calculator chips & adding to chart
  const signalCatalog = useMemo<PSpiceTrace[]>(() => {
    if (!pspiceResult) return [];
    const map = new Map<string, PSpiceTrace>();
    for (const tr of pspiceResult.traces) {
      map.set(tr.label.toUpperCase(), tr);
    }
    for (const sig of pspiceResult.availableSignals ?? []) {
      const k = sig.label.toUpperCase();
      if (!map.has(k)) map.set(k, sig);
    }
    return Array.from(map.values());
  }, [pspiceResult]);

  // Re-evaluate all saved calculator formulas whenever simulation result updates
  const evaluatedComputed = useMemo(() => {
    const out: Array<{
      spec: StoredFormulaSpec;
      trace: PSpiceTrace | null;
      errorFa?: string;
      errorEn?: string;
    }> = [];
    const builtTraces: PSpiceTrace[] = [];
    for (const spec of storedFormulas) {
      const res = evaluateWaveformExpression(
        spec.expression,
        pspiceResult,
        builtTraces,
        spec.color,
        spec.id
      );
      if (res.ok) {
        builtTraces.push(res.trace);
        out.push({ spec, trace: res.trace });
      } else {
        out.push({ spec, trace: null, errorFa: res.errorFa, errorEn: res.errorEn });
      }
    }
    return out;
  }, [storedFormulas, pspiceResult]);

  const computedTraces = useMemo(
    () =>
      evaluatedComputed
        .filter((item): item is { spec: StoredFormulaSpec; trace: PSpiceTrace } =>
          Boolean(item.trace)
        )
        .map((item) => item.trace),
    [evaluatedComputed]
  );

  // Live instant preview while user edits formulaDraft
  const liveFormulaPreview = useMemo(() => {
    if (!formulaDraft.trim()) return null;
    return evaluateWaveformExpression(
      formulaDraft,
      pspiceResult,
      computedTraces,
      '#e879f9',
      '__preview__'
    );
  }, [formulaDraft, pspiceResult, computedTraces]);

  // Smart one-click presets (R = V/I, P = V*I, V1 - V2, V2/V1, dB, dV/dt, ∫P dt)
  const calcPresets = useMemo(
    () => buildWaveformCalcPresets(pspiceResult),
    [pspiceResult]
  );

  // Combine probed traces + extra toggled catalog signals + computed math traces
  const allManagedTraces = useMemo<
    Array<{ trace: PSpiceTrace; source: 'probe' | 'signal' | 'computed'; formula?: string; visible: boolean }>
  >(() => {
    const items: Array<{
      trace: PSpiceTrace;
      source: 'probe' | 'signal' | 'computed';
      formula?: string;
      visible: boolean;
    }> = [];
    const seenIds = new Set<string>();

    for (const tr of pspiceResult?.traces ?? []) {
      seenIds.add(tr.id);
      items.push({
        trace: tr,
        source: 'probe',
        visible: !hiddenTraceIds[tr.id],
      });
    }

    for (const sigId of extraSignalIds) {
      if (seenIds.has(sigId)) continue;
      const found = signalCatalog.find((s) => s.id === sigId);
      if (found) {
        seenIds.add(found.id);
        items.push({
          trace: found,
          source: 'signal',
          visible: !hiddenTraceIds[found.id],
        });
      }
    }

    for (const item of evaluatedComputed) {
      if (item.trace) {
        items.push({
          trace: item.trace,
          source: 'computed',
          formula: item.spec.expression,
          visible: item.spec.visible,
        });
      }
    }

    return items;
  }, [pspiceResult, extraSignalIds, signalCatalog, evaluatedComputed, hiddenTraceIds]);

  const visibleTraces = useMemo(
    () => allManagedTraces.filter((item) => item.visible).map((item) => item.trace),
    [allManagedTraces]
  );

  const plotGeom = useMemo(() => {
    if (!pspiceResult || pspiceResult.kind === 'bias' || pspiceResult.xValues.length < 2) {
      return null;
    }
    const xs = pspiceResult.xValues;
    const traces = visibleTraces;
    const isLog = pspiceResult.xLogScale;
    const isDiscrete = Boolean(pspiceResult.isDiscreteSpectrum || pspiceResult.kind === 'harmonic');

    const minXRaw = Math.max(isLog ? 1e-3 : -Infinity, xs[0]);
    const maxXRaw = Math.max(minXRaw + (isLog ? 1 : 1e-9), xs[xs.length - 1]);
    const logMin = isLog ? Math.log10(minXRaw) : 0;
    const logMax = isLog ? Math.log10(maxXRaw) : 1;

    const mapX = (x: number): number => {
      if (isLog) {
        const lx = Math.log10(Math.max(1e-3, x));
        return PAD_L + ((lx - logMin) / Math.max(1e-6, logMax - logMin)) * INNER_W;
      }
      if (isDiscrete) {
        const padFrac = 0.03;
        const t = (x - minXRaw) / Math.max(1e-12, maxXRaw - minXRaw);
        return PAD_L + (padFrac + t * (1 - 2 * padFrac)) * INNER_W;
      }
      return PAD_L + ((x - minXRaw) / Math.max(1e-12, maxXRaw - minXRaw)) * INNER_W;
    };

    const primaryUnit: PSpiceTrace['unit'] = traces[0]?.unit ?? 'V';
    const secondaryTraces =
      pspiceResult.kind !== 'ac-sweep'
        ? traces.filter((tr) => tr.unit !== primaryUnit)
        : [];

    const unitRanges = new Map<string, { min: number; max: number }>();
    const computeUnitRange = (unitTraces: PSpiceTrace[], unitKey: string): { min: number; max: number } => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const tr of unitTraces) {
        for (const v of tr.values) {
          if (Number.isFinite(v)) {
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
        return { min: isDiscrete ? 0 : -1, max: 1 };
      }
      if (isDiscrete) {
        return { min: 0, max: Math.max(0.1, hi * 1.16) };
      }
      if (pspiceResult.kind === 'ac-sweep' && unitKey === 'dB') {
        return {
          min: Math.min(-40, Math.floor(lo / 10) * 10),
          max: Math.max(3, Math.ceil(hi / 5) * 5),
        };
      }
      if (Math.abs(hi - lo) < 1e-9) {
        const span = Math.max(Math.abs(hi) * 0.25, unitKey === 'A' || unitKey === 'W' ? 1e-3 : 0.5);
        return { min: lo - span, max: hi + span };
      }
      const pad = (hi - lo) * 0.14;
      return {
        min: lo >= 0 && unitKey !== 'V' && unitKey !== 'dB' ? Math.max(0, lo - pad * 0.4) : lo - pad,
        max: hi + pad,
      };
    };

    const groupedByUnit = new Map<string, PSpiceTrace[]>();
    for (const tr of traces) {
      const list = groupedByUnit.get(tr.unit) ?? [];
      list.push(tr);
      groupedByUnit.set(tr.unit, list);
    }
    for (const [u, list] of groupedByUnit.entries()) {
      unitRanges.set(u, computeUnitRange(list, u));
    }

    const primRange = unitRanges.get(primaryUnit) ?? { min: -1, max: 1 };
    const minY = primRange.min;
    const maxY = primRange.max;

    const mapYForUnit = (y: number, unit: string): number => {
      const r = unitRanges.get(unit) ?? primRange;
      return PAD_T + INNER_H - ((y - r.min) / Math.max(1e-12, r.max - r.min)) * INNER_H;
    };
    const mapY = (y: number): number => mapYForUnit(y, primaryUnit);

    let hasSecondaryY = false;
    let secondaryUnit: PSpiceTrace['unit'] = 'A';
    let secondaryColor = '#e879f9';
    let minY2 = 0;
    let maxY2 = 1;
    let activeSecondaryTrace: PSpiceTrace | null = null;
    if (secondaryTraces.length > 0) {
      hasSecondaryY = true;
      activeSecondaryTrace =
        secondaryTraces.find((tr) => tr.id === activeCursorTraceId) ??
        secondaryTraces[secondaryTraces.length - 1];
      secondaryUnit = activeSecondaryTrace.unit;
      secondaryColor = activeSecondaryTrace.color;
      const r2 = unitRanges.get(secondaryUnit) ?? { min: 0, max: 1 };
      minY2 = r2.min;
      maxY2 = r2.max;
    }
    const mapY2 = (y: number): number => mapYForUnit(y, secondaryUnit);

    let hasPhase = false;
    let minPh = -180;
    let maxPh = 180;
    if (pspiceResult.kind === 'ac-sweep') {
      const allPh: number[] = [];
      for (const tr of traces) {
        if (tr.phaseDeg && tr.phaseDeg.length === xs.length) {
          hasPhase = true;
          for (const p of tr.phaseDeg) if (Number.isFinite(p)) allPh.push(p);
        }
      }
      if (allPh.length > 0) {
        const lo = Math.min(...allPh);
        const hi = Math.max(...allPh);
        if (lo >= -95 && hi <= 95) {
          minPh = -90;
          maxPh = 90;
        }
      }
    }
    const mapPhaseY = (deg: number): number =>
      PAD_T + INNER_H - ((deg - minPh) / Math.max(1, maxPh - minPh)) * INNER_H;

    const xTicks: Array<{ xVal: number; px: number; major: boolean; label?: string }> = [];
    if (isDiscrete) {
      const stride = xs.length > 16 ? 2 : 1;
      for (let i = 0; i < xs.length; i++) {
        xTicks.push({
          xVal: xs[i],
          px: mapX(xs[i]),
          major: i % stride === 0,
          label:
            i % stride === 0
              ? i === 0
                ? 'DC'
                : `${i}f₀`
              : undefined,
        });
      }
    } else if (isLog) {
      const dStart = Math.floor(logMin);
      const dEnd = Math.ceil(logMax);
      for (let d = dStart; d <= dEnd; d++) {
        const base = Math.pow(10, d);
        for (let m = 1; m <= 9; m++) {
          const f = base * m;
          if (f < minXRaw * 0.999 || f > maxXRaw * 1.001) continue;
          xTicks.push({
            xVal: f,
            px: mapX(f),
            major: m === 1,
            label: m === 1 ? formatAxisNum(f, pspiceResult.xUnit) : undefined,
          });
        }
      }
    } else {
      const count = 8;
      for (let i = 0; i <= count; i++) {
        const xv = minXRaw + ((maxXRaw - minXRaw) * i) / count;
        xTicks.push({
          xVal: xv,
          px: mapX(xv),
          major: true,
          label: formatAxisNum(xv, pspiceResult.xUnit),
        });
      }
    }

    const yTicks: Array<{ yVal: number; py: number; label: string }> = [];
    const yCount = 5;
    for (let i = 0; i <= yCount; i++) {
      const yv = minY + ((maxY - minY) * i) / yCount;
      yTicks.push({
        yVal: yv,
        py: mapY(yv),
        label: formatAxisNum(yv, primaryUnit),
      });
    }

    const y2Ticks: Array<{ yVal: number; py: number; label: string }> = [];
    if (hasSecondaryY) {
      for (let i = 0; i <= yCount; i++) {
        const yv = minY2 + ((maxY2 - minY2) * i) / yCount;
        y2Ticks.push({
          yVal: yv,
          py: mapY2(yv),
          label: formatAxisNum(yv, secondaryUnit),
        });
      }
    }

    const cutoffTrace = traces.find(
      (tr) => typeof tr.cutoffHz === 'number' && Number.isFinite(tr.cutoffHz) && tr.cutoffHz > 0
    );

    // Precompute exact peak max & trough min sample indices per visible trace
    const traceExtrema = traces.map((tr) => {
      let maxIdx = 0;
      let minIdx = 0;
      let maxVal = -Infinity;
      let minVal = Infinity;
      const startIdx = isDiscrete && tr.values.length > 1 ? 1 : 0;
      for (let i = startIdx; i < tr.values.length; i++) {
        const v = tr.values[i];
        if (!Number.isFinite(v)) continue;
        if (v > maxVal) {
          maxVal = v;
          maxIdx = i;
        }
        if (v < minVal) {
          minVal = v;
          minIdx = i;
        }
      }
      return {
        traceId: tr.id,
        maxIdx,
        minIdx,
        maxVal: Number.isFinite(maxVal) ? maxVal : tr.max,
        minVal: Number.isFinite(minVal) ? minVal : tr.min,
      };
    });

    return {
      xs,
      traces,
      primaryUnit,
      isLog,
      isDiscrete,
      minXRaw,
      maxXRaw,
      logMin,
      logMax,
      minY,
      maxY,
      hasSecondaryY,
      secondaryUnit,
      secondaryColor,
      secondaryTrace: activeSecondaryTrace,
      mapY2,
      mapYForUnit,
      y2Ticks,
      hasPhase,
      minPh,
      maxPh,
      mapX,
      mapY,
      mapPhaseY,
      xTicks,
      yTicks,
      cutoffHz: cutoffTrace?.cutoffHz ?? null,
      traceExtrema,
    };
  }, [pspiceResult, visibleTraces, activeCursorTraceId]);

  const clientXToSampleIdx = useCallback(
    (clientX: number): number | null => {
      const svg = svgRef.current;
      if (!svg || !plotGeom) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 1) return null;
      const svgX = ((clientX - rect.left) / rect.width) * PLOT_W;

      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < plotGeom.xs.length; i++) {
        const px = plotGeom.mapX(plotGeom.xs[i]);
        const d = Math.abs(px - svgX);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    },
    [plotGeom]
  );

  // Pick active trace for cursors & point markers
  const primaryTrace: PSpiceTrace | undefined =
    visibleTraces.find((tr) => tr.id === activeCursorTraceId) ?? visibleTraces[0];

  const handlePlotPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = clientXToSampleIdx(e.clientX);
    if (idx === null) return;
    if (e.button === 0 && pinMarkerMode && primaryTrace) {
      e.preventDefault();
      const seq = markerSeqRef.current++;
      setPinnedMarkers((prev) => [
        ...prev,
        {
          id: `mk_${Date.now()}_${seq}`,
          code: `M${seq}`,
          sampleIdx: idx,
          traceId: primaryTrace.id,
          color: COMPUTED_TRACE_COLORS[(seq - 1) % COMPUTED_TRACE_COLORS.length],
        },
      ]);
      return;
    }
    if (e.button === 2 || e.shiftKey) {
      e.preventDefault();
      draggingCursorRef.current = 'B';
      setCursorBIdx(idx);
    } else if (e.button === 0) {
      draggingCursorRef.current = 'A';
      setCursorAIdx(idx);
    }
  };

  const handlePlotPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingCursorRef.current) return;
    const idx = clientXToSampleIdx(e.clientX);
    if (idx === null) return;
    if (draggingCursorRef.current === 'A') setCursorAIdx(idx);
    else setCursorBIdx(idx);
  };

  const handlePlotPointerUp = () => {
    draggingCursorRef.current = null;
  };

  // Calculator helper actions
  const appendToFormula = useCallback((token: string) => {
    setFormulaDraft((prev) => {
      const trimmed = prev.trimEnd();
      if (!trimmed) return token.trimStart();
      const needsSpace =
        /[A-Za-z0-9)]$/.test(trimmed) && /^[A-Za-z0-9]/.test(token.trimStart());
      return needsSpace ? `${trimmed} * ${token.trimStart()}` : `${prev}${token}`;
    });
    window.requestAnimationFrame(() => formulaInputRef.current?.focus());
  }, []);

  const addFormulaToChart = useCallback(
    (exprOverride?: string) => {
      const expr = (exprOverride ?? formulaDraft).trim();
      if (!expr) return;
      const check = evaluateWaveformExpression(expr, pspiceResult, computedTraces);
      if (!check.ok || !check.trace) {
        if (exprOverride) setFormulaDraft(exprOverride);
        return;
      }
      const existing = storedFormulas.find(
        (f) => f.expression.replace(/\s+/g, '').toUpperCase() === expr.replace(/\s+/g, '').toUpperCase()
      );
      if (existing) {
        setStoredFormulas((prev) =>
          prev.map((f) => (f.id === existing.id ? { ...f, visible: true } : f))
        );
        setActiveCursorTraceId(existing.id);
        setFormulaDraft(expr);
        return;
      }
      const id = `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const color = COMPUTED_TRACE_COLORS[storedFormulas.length % COMPUTED_TRACE_COLORS.length];
      setStoredFormulas((prev) => [...prev, { id, expression: expr, color, visible: true }]);
      setActiveCursorTraceId(id);
      if (!exprOverride) {
        setFormulaDraft('');
      } else {
        setFormulaDraft(exprOverride);
      }
    },
    [formulaDraft, pspiceResult, computedTraces, storedFormulas]
  );

  const toggleExtraSignal = useCallback((sigId: string) => {
    setExtraSignalIds((prev) =>
      prev.includes(sigId) ? prev.filter((id) => id !== sigId) : [...prev, sigId]
    );
    setHiddenTraceIds((prev) => {
      if (!prev[sigId]) return prev;
      const next = { ...prev };
      delete next[sigId];
      return next;
    });
  }, []);

  const handleExportCsv = useCallback(() => {
    if (!pspiceResult || visibleTraces.length === 0) return;
    const header = [`${pspiceResult.xLabel} (${pspiceResult.xUnit})`, ...visibleTraces.map((tr) => `${tr.label} (${tr.unit || '1'})`)];
    const rows: string[] = [header.join(',')];
    for (let i = 0; i < pspiceResult.xValues.length; i++) {
      const cols = [
        String(pspiceResult.xValues[i]),
        ...visibleTraces.map((tr) => {
          const v = tr.values[i];
          return Number.isFinite(v) ? String(v) : '';
        }),
      ];
      rows.push(cols.join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `circuitloft-waveforms-${pspiceResult.kind}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [pspiceResult, visibleTraces]);

  if (!isOpen) return null;

  const t = getTranslations(lang);
  const isFa = lang === 'fa';
  const activeKind = pspiceProfile.kind;

  const analysisModes: Array<{
    id: PSpiceAnalysisKind;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    { id: 'transient', label: t.pspiceTabTransient, shortLabel: 'Transient', icon: <Waves size={13} /> },
    { id: 'ac-sweep', label: t.pspiceTabAcBode, shortLabel: 'AC Bode', icon: <Activity size={13} /> },
    {
      id: 'harmonic',
      label: isFa ? 'تحلیل هارمونیک (FFT)' : 'Harmonic (FFT)',
      shortLabel: 'Harmonic',
      icon: <BarChart3 size={13} />,
    },
    {
      id: 'step',
      label: isFa ? 'پاسخ پله (Step)' : 'Step Response',
      shortLabel: 'Step',
      icon: <Zap size={13} />,
    },
    { id: 'dc-sweep', label: t.pspiceTabDcSweep, shortLabel: 'DC Sweep', icon: <TrendingUp size={13} /> },
    { id: 'bias', label: t.pspiceTabBias, shortLabel: 'DC Bias', icon: <Table2 size={13} /> },
  ];

  const activeModeMeta =
    analysisModes.find((m) => m.id === activeKind) ?? analysisModes[0];

  const activeDisplayCount =
    (showPeakMax ? 1 : 0) +
    (showPeakMin ? 1 : 0) +
    (showRmsAvg ? 1 : 0) +
    (showPkPkBand ? 1 : 0) +
    pinnedMarkers.length;

  const xA = cursorAIdx !== null && plotGeom ? plotGeom.xs[cursorAIdx] : null;
  const yA =
    cursorAIdx !== null && primaryTrace && Number.isFinite(primaryTrace.values[cursorAIdx])
      ? primaryTrace.values[cursorAIdx]
      : null;
  const phA =
    cursorAIdx !== null && primaryTrace?.phaseDeg ? primaryTrace.phaseDeg[cursorAIdx] : null;
  const xB = cursorBIdx !== null && plotGeom ? plotGeom.xs[cursorBIdx] : null;
  const yB =
    cursorBIdx !== null && primaryTrace && Number.isFinite(primaryTrace.values[cursorBIdx])
      ? primaryTrace.values[cursorBIdx]
      : null;
  const dx = xA !== null && xB !== null ? xB - xA : null;
  const dy = yA !== null && yB !== null ? yB - yA : null;

  const filteredSignals = signalCatalog.filter((sig) => {
    if (signalFilter === 'all') return true;
    if (signalFilter === 'V') return sig.unit === 'V' || sig.unit === 'dB';
    if (signalFilter === 'I') return sig.unit === 'A';
    return sig.unit === 'W';
  });

  // Compute displayed Step values dynamically when explicit override is unset
  const tranStartDisplay = pspiceProfile.tranStartMs ?? 0;
  const tranStopDisplay = pspiceProfile.tranStopMs || 20;
  const tranStepDisplay =
    pspiceProfile.tranStepMs ??
    Number(((tranStopDisplay - tranStartDisplay) / Math.max(1, (pspiceProfile.tranPoints || 160) - 1)).toPrecision(3));

  const dcStepDisplay =
    pspiceProfile.dcStepV ??
    Number((Math.abs(pspiceProfile.dcStopV - pspiceProfile.dcStartV) / Math.max(1, (pspiceProfile.dcSteps || 61) - 1)).toPrecision(3));

  const acDecades = Math.max(0.25, Math.log10(Math.max(2, pspiceProfile.acStopHz) / Math.max(0.1, pspiceProfile.acStartHz)));
  const acPtsPerDecDisplay =
    pspiceProfile.acPtsPerDec ?? Math.max(4, Math.round((pspiceProfile.acPoints || 80) / acDecades));

  const stepDelayDisplay = pspiceProfile.stepDelayMs ?? 1;
  const stepStopDisplay = pspiceProfile.stepStopMs ?? 10;
  const stepStepDisplay = pspiceProfile.stepStepMs ?? Number((stepStopDisplay / 159).toPrecision(3));

  // =========================================================================
  // MODE 1: AUTHENTIC 2D RIGOL OSCILLOSCOPE MODAL
  // =========================================================================
  if (panelTab === 'rigol') {
    return (
      <div
        className="vc-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={t.schScopeTitle}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeSchematicInstrument();
        }}
      >
        <section
          className="vc-sch-inst-modal vc-sch-scope-modal"
          data-testid="sch-scope-modal"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="vc-sch-inst-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 30, paddingInline: 10, fontSize: 11.5 }}
                onClick={() => closeSchematicInstrument()}
                data-testid="sch-scope-back-btn"
              >
                {isFa ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
                <span>{t.schBackToSchematic}</span>
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Activity size={16} style={{ color: '#38bdf8' }} />
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {t.schScopeTitle}
                </span>
              </div>
            </div>

            <div className="vc-mode-switcher" role="tablist" aria-label="Instrument Mode">
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="vc-mode-switch-btn active"
                onClick={() => openSchematicInstrument('scope')}
                data-testid="scope-tab-rigol"
              >
                <Activity size={13} />
                <span>{t.schScopeTabRigol}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={false}
                className="vc-mode-switch-btn"
                onClick={() => openSchematicInstrument('analyzer')}
                data-testid="scope-tab-pspice"
              >
                <Calculator size={13} />
                <span>{t.schScopeTabPspice}</span>
              </button>
            </div>

            <button
              type="button"
              className="vc-btn vc-code-close-btn"
              onClick={() => closeSchematicInstrument()}
              aria-label={t.pickClose}
              title={t.pickClose}
              data-testid="pspice-drawer-close-btn"
            >
              <X size={15} />
            </button>
          </div>

          <PSpiceRigolScopePanel />
        </section>
      </div>
    );
  }

  // =========================================================================
  // MODE 2: FULL-WIDTH WAVEFORM ANALYZER WITH 3 CLEAN TOPBAR TOOL SECTIONS
  // =========================================================================
  return (
    <section
      className="vc-waveform-fullpage"
      role="dialog"
      aria-modal="true"
      aria-label={t.pspiceDrawerTitle}
      data-testid="waveform-analyzer-page"
    >
      {/* SINGLE CLEAN TOPBAR: Back + 3 Organized Tool Popovers (Display/Markers, Calculator, Analysis Settings) + Run/CSV/RIGOL */}
      <header className="vc-wf-topbar">
        <div className="vc-wf-topbar-left">
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 32, paddingInline: 10, fontSize: 11.5 }}
            onClick={() => closeSchematicInstrument()}
            data-testid="sch-scope-back-btn"
          >
            {isFa ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
            <span>{t.schBackToSchematic}</span>
          </button>
        </div>

        {/* 3 ORGANIZED TOPBAR TOOL SECTIONS (REPLACES BULKY RIGHT SIDEBAR & SECOND BAR) */}
        <div className="vc-wf-tool-strip" ref={topbarToolsRef}>
          {/* TOOL 1: DISPLAY & GRAPH MARKERS (CUSTOM MINI WAVEFORM SVG ICON) */}
          <div className="vc-wf-tool-anchor">
            <button
              type="button"
              className={`vc-wf-tool-btn ${openMenu === 'display' ? 'open' : ''} ${pinMarkerMode ? 'pin-active' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'display' ? null : 'display'))}
              aria-expanded={openMenu === 'display'}
              data-testid="wf-tool-display"
            >
              <MiniWaveformGraphIcon />
              <span>{isFa ? 'وسایل نمایش نمودار' : 'Display & Markers'}</span>
              {activeDisplayCount > 0 && (
                <span className="vc-wf-tool-badge eng-ltr">{activeDisplayCount}</span>
              )}
              <ChevronDown size={12} className="vc-wf-chev" />
            </button>

            {openMenu === 'display' && (
              <div
                className="vc-wf-popover vc-wf-popover-display"
                role="dialog"
                aria-label={isFa ? 'وسایل نمایش و نشانگرهای نمودار' : 'Waveform Display & Markers'}
                data-testid="wf-popover-display"
              >
                <div className="vc-wf-pop-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <MiniWaveformGraphIcon />
                    <strong>{isFa ? 'وسایل نمایش و نشانگرهای نمودار' : 'Display & Graph Markers'}</strong>
                  </div>
                  <button
                    type="button"
                    className="vc-wf-icon-btn"
                    onClick={() => setOpenMenu(null)}
                    aria-label="Close"
                  >
                    <X size={12} />
                  </button>
                </div>

                <div className="vc-wf-pop-section">
                  <div className="vc-wf-sublabel">
                    {isFa ? 'نشانگرهای خودکار پیک، سقف، کف و مرجع' : 'Auto Peak, Trough & Reference Overlays'}
                  </div>
                  <div className="vc-wf-toggle-grid">
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showPeakMax ? 'active amber' : ''}`}
                      onClick={() => setShowPeakMax((v) => !v)}
                      aria-pressed={showPeakMax}
                      data-testid="wf-opt-max"
                    >
                      <span className="vc-wf-dot" style={{ background: '#facc15' }} />
                      <span>{isFa ? 'پیک بیشینه (سقف Max)' : 'Peak Max'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showPeakMin ? 'active rose' : ''}`}
                      onClick={() => setShowPeakMin((v) => !v)}
                      aria-pressed={showPeakMin}
                      data-testid="wf-opt-min"
                    >
                      <span className="vc-wf-dot" style={{ background: '#fb7185' }} />
                      <span>{isFa ? 'کمینه (کف Min)' : 'Trough Min'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showRmsAvg ? 'active violet' : ''}`}
                      onClick={() => setShowRmsAvg((v) => !v)}
                      aria-pressed={showRmsAvg}
                      data-testid="wf-opt-rms-avg"
                    >
                      <span className="vc-wf-dot" style={{ background: '#a78bfa' }} />
                      <span>{isFa ? 'خطوط RMS و میانگین' : 'RMS & Avg Lines'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showPkPkBand ? 'active cyan' : ''}`}
                      onClick={() => setShowPkPkBand((v) => !v)}
                      aria-pressed={showPkPkBand}
                      data-testid="wf-opt-pkpk"
                    >
                      <span className="vc-wf-dot" style={{ background: '#22d3ee' }} />
                      <span>{isFa ? 'باند پیک‌تا‌پیک (Pk-Pk)' : 'Pk-Pk Band'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showGrid ? 'active' : ''}`}
                      onClick={() => setShowGrid((v) => !v)}
                      aria-pressed={showGrid}
                      data-testid="wf-opt-grid"
                    >
                      <span>{isFa ? 'شبکه گرید' : 'Grid Lines'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-wf-toggle-pill ${showSampleDots ? 'active' : ''}`}
                      onClick={() => setShowSampleDots((v) => !v)}
                      aria-pressed={showSampleDots}
                      data-testid="wf-opt-dots"
                    >
                      <span>{isFa ? 'نقاط نمونه‌برداری' : 'Sample Points'}</span>
                    </button>
                  </div>
                </div>

                <div className="vc-wf-pop-section">
                  <div className="vc-wf-sublabel-row">
                    <span className="vc-wf-sublabel">
                      {isFa ? 'مارک‌گذاری نقاط روی نمودار' : 'Pin Custom Points on Graph'}
                    </span>
                    {pinnedMarkers.length > 0 && (
                      <button
                        type="button"
                        className="vc-wf-mini-clear"
                        onClick={() => {
                          setPinnedMarkers([]);
                          markerSeqRef.current = 1;
                        }}
                        data-testid="wf-clear-markers-btn"
                      >
                        <Trash2 size={10} />
                        <span>{isFa ? 'پاک‌کردن همه' : 'Clear All'}</span>
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`vc-wf-pin-mode-btn ${pinMarkerMode ? 'active' : ''}`}
                    onClick={() => {
                      setPinMarkerMode((v) => !v);
                      if (!pinMarkerMode) setOpenMenu(null);
                    }}
                    aria-pressed={pinMarkerMode}
                    data-testid="wf-opt-pin-mode"
                  >
                    <MapPin size={13} />
                    <span>
                      {pinMarkerMode
                        ? isFa
                          ? 'حالت مارک‌گذاری فعال است (کلیک روی نمودار = ثبت نقطه)'
                          : 'Pin-Mark Mode Active (Click Plot to Drop Marker)'
                        : isFa
                          ? 'فعال‌سازی مارک کردن نقطه روی نمودار (M1, M2...)'
                          : 'Enable Click-to-Mark Point Mode (M1, M2...)'}
                    </span>
                  </button>

                  {pinnedMarkers.length > 0 && (
                    <div className="vc-wf-marker-list eng-ltr">
                      {pinnedMarkers.map((mk) => {
                        const tr = visibleTraces.find((tItem) => tItem.id === mk.traceId) ?? primaryTrace;
                        const xv = plotGeom?.xs[mk.sampleIdx];
                        const yv = tr?.values[mk.sampleIdx];
                        return (
                          <div key={mk.id} className="vc-wf-marker-chip">
                            <span className="vc-wf-dot" style={{ background: mk.color }} />
                            <strong>{mk.code}</strong>
                            <span>
                              {xv !== undefined ? formatEngUnit(xv, pspiceResult!.xUnit) : '—'} ·{' '}
                              {yv !== undefined && tr ? formatEngUnit(yv, tr.unit) : '—'}
                            </span>
                            <button
                              type="button"
                              className="vc-wf-del-btn"
                              onClick={() => setPinnedMarkers((prev) => prev.filter((m) => m.id !== mk.id))}
                              aria-label={`Remove ${mk.code}`}
                            >
                              <X size={10} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Trace Visibility Toggles */}
                {allManagedTraces.length > 0 && (
                  <div className="vc-wf-pop-section">
                    <div className="vc-wf-sublabel">
                      {isFa ? 'نمایش / مخفی‌سازی منحنی‌ها' : 'Show / Hide Traces'}
                    </div>
                    <div className="vc-wf-trace-list vc-scroll" style={{ maxHeight: 140 }}>
                      {allManagedTraces.map(({ trace, source, visible }) => (
                        <div
                          key={`disp-${trace.id}`}
                          className={`vc-wf-trace-row ${primaryTrace?.id === trace.id ? 'active-cursor' : ''} ${visible ? '' : 'dimmed'}`}
                          onClick={() => setActiveCursorTraceId(trace.id)}
                        >
                          <button
                            type="button"
                            className="vc-wf-eye-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (source === 'computed') {
                                setStoredFormulas((prev) =>
                                  prev.map((f) => (f.id === trace.id ? { ...f, visible: !f.visible } : f))
                                );
                              } else {
                                setHiddenTraceIds((prev) => ({ ...prev, [trace.id]: !prev[trace.id] }));
                              }
                            }}
                          >
                            {visible ? <Eye size={12} /> : <EyeOff size={12} />}
                          </button>
                          <span className="vc-wf-dot" style={{ background: trace.color }} />
                          <span className="vc-wf-trace-name eng-ltr" style={{ flex: 1 }}>
                            {trace.label}
                          </span>
                          <span className="vc-wf-unit-mini eng-ltr">{trace.unit || '1'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* TOOL 2: CALCULATOR, FORMULAS & LIVE SIGNALS */}
          <div className="vc-wf-tool-anchor">
            <button
              type="button"
              className={`vc-wf-tool-btn ${openMenu === 'calc' ? 'open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'calc' ? null : 'calc'))}
              aria-expanded={openMenu === 'calc'}
              data-testid="wf-tool-calc"
            >
              <Calculator size={14} style={{ color: '#e879f9' }} />
              <span>{isFa ? 'محاسبات و فرمول‌ها' : 'Calculator & Signals'}</span>
              {computedTraces.length > 0 && (
                <span className="vc-wf-tool-badge eng-ltr">{computedTraces.length}</span>
              )}
              <ChevronDown size={12} className="vc-wf-chev" />
            </button>

            {openMenu === 'calc' && (
              <div
                className="vc-wf-popover vc-wf-popover-calc vc-scroll"
                role="dialog"
                aria-label={isFa ? 'ماشین‌حساب نمودار و سیگنال‌ها' : 'Waveform Calculator & Signals'}
                data-testid="wf-popover-calc"
              >
                <div className="vc-wf-pop-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calculator size={14} style={{ color: '#e879f9' }} />
                    <strong>{isFa ? 'ماشین‌حساب نمودار و فرمول‌ها' : 'Waveform Math Calculator'}</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="vc-wf-hint-pill eng-ltr">V ÷ I · V × I · dB</span>
                    <button
                      type="button"
                      className="vc-wf-icon-btn"
                      onClick={() => setOpenMenu(null)}
                      aria-label="Close"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                {/* Formula Input Row */}
                <div className="vc-wf-formula-row" dir="ltr">
                  <input
                    ref={formulaInputRef}
                    type="text"
                    className="vc-wf-formula-input eng-ltr"
                    value={formulaDraft}
                    onChange={(e) => setFormulaDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addFormulaToChart();
                      }
                    }}
                    placeholder={isFa ? 'مثلاً: V(N1) / I(R1)' : 'e.g. V(N1) / I(R1)'}
                    aria-label="Waveform Calculator Formula"
                    data-testid="wf-calc-input"
                  />
                  <button
                    type="button"
                    className="vc-wf-icon-btn"
                    onClick={() => setFormulaDraft((p) => p.slice(0, -1))}
                    title={isFa ? 'پاک‌کردن کاراکتر آخر' : 'Backspace'}
                  >
                    <Delete size={13} />
                  </button>
                  <button
                    type="button"
                    className="vc-wf-icon-btn"
                    onClick={() => setFormulaDraft('')}
                    title={isFa ? 'پاک‌کردن فرمول' : 'Clear'}
                  >
                    <X size={13} />
                  </button>
                </div>

                {liveFormulaPreview && (
                  <div
                    className={`vc-wf-preview-bar ${liveFormulaPreview.ok ? 'ok' : 'err'}`}
                    data-testid="wf-calc-preview"
                  >
                    {liveFormulaPreview.ok ? (
                      <>
                        <div className="vc-wf-preview-top eng-ltr">
                          <span className="vc-wf-unit-tag">
                            {liveFormulaPreview.trace.unit || 'ratio'}
                          </span>
                          <strong>
                            Avg: {formatEngUnit(liveFormulaPreview.trace.avg, liveFormulaPreview.trace.unit)}
                          </strong>
                          <span>
                            RMS: {formatEngUnit(liveFormulaPreview.trace.rms, liveFormulaPreview.trace.unit)}
                          </span>
                        </div>
                        <div className="vc-wf-preview-sub eng-ltr">
                          Min: {formatEngUnit(liveFormulaPreview.trace.min, liveFormulaPreview.trace.unit)} · Max:{' '}
                          {formatEngUnit(liveFormulaPreview.trace.max, liveFormulaPreview.trace.unit)}
                        </div>
                      </>
                    ) : (
                      <span style={{ fontSize: 11 }}>
                        {isFa ? liveFormulaPreview.errorFa : liveFormulaPreview.errorEn}
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="vc-wf-add-btn"
                  disabled={!liveFormulaPreview?.ok}
                  onClick={() => addFormulaToChart()}
                  data-testid="wf-calc-add-btn"
                >
                  <Plus size={14} />
                  <span>{isFa ? 'افزودن فرمول به نمودار' : 'Add Formula to Plot'}</span>
                </button>

                {calcPresets.length > 0 && (
                  <div className="vc-wf-subsection">
                    <div className="vc-wf-sublabel">
                      <Sparkles size={11} style={{ color: '#facc15' }} />
                      <span>{isFa ? 'محاسبات سریع مهندسی (یک‌کلیک)' : 'Quick Engineering Presets'}</span>
                    </div>
                    <div className="vc-wf-presets-grid" data-testid="wf-calc-presets">
                      {calcPresets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className="vc-wf-preset-btn"
                          onClick={() => addFormulaToChart(preset.formula)}
                          title={isFa ? preset.descFa : preset.descEn}
                          data-testid={`wf-preset-${preset.id}`}
                        >
                          <span className="vc-wf-preset-title">
                            {isFa ? preset.labelFa : preset.labelEn}
                          </span>
                          <span className="vc-wf-preset-expr eng-ltr">{preset.formula}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="vc-wf-subsection">
                  <div className="vc-wf-op-row eng-ltr">
                    {CALC_OPERATORS.map((op) => (
                      <button
                        key={op.label}
                        type="button"
                        className="vc-wf-key-btn op"
                        onClick={() => appendToFormula(op.insert)}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>
                  <div className="vc-wf-fn-grid eng-ltr">
                    {CALC_FUNCTIONS.map((fn) => (
                      <button
                        key={fn.label}
                        type="button"
                        className="vc-wf-key-btn fn"
                        title={isFa ? fn.tipFa : fn.tipEn}
                        onClick={() => appendToFormula(fn.insert)}
                      >
                        {fn.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clickable Circuit Signals */}
                <div className="vc-wf-subsection">
                  <div className="vc-wf-sublabel-row">
                    <span className="vc-wf-sublabel">
                      {isFa ? 'سیگنال‌های زنده مدار (کلیک برای درج)' : 'Circuit Signals (Click to Insert)'}
                    </span>
                    <div className="vc-wf-sig-filter">
                      {(['all', 'V', 'I', 'W'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          className={`vc-wf-filter-btn ${f === 'all' ? '' : 'eng-ltr'} ${signalFilter === f ? 'active' : ''}`}
                          onClick={() => setSignalFilter(f)}
                        >
                          {f === 'all' ? (isFa ? 'همه' : 'All') : f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div
                    className={`vc-wf-sig-chips ${filteredSignals.length > 0 ? 'eng-ltr' : ''}`}
                    data-testid="wf-signal-chips"
                  >
                    {filteredSignals.length === 0 ? (
                      <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        {isFa ? 'ابتدا تحلیل را اجرا کنید' : 'Run analysis to inspect circuit signals'}
                      </span>
                    ) : (
                      filteredSignals.map((sig) => {
                        const isPlotted =
                          Boolean(pspiceResult?.traces.some((tr) => tr.id === sig.id)) ||
                          extraSignalIds.includes(sig.id);
                        return (
                          <div key={sig.id} className={`vc-wf-sig-chip ${isPlotted ? 'plotted' : ''}`}>
                            <button
                              type="button"
                              className="vc-wf-sig-insert"
                              onClick={() => appendToFormula(sig.label)}
                              data-testid={`wf-sig-insert-${sig.label}`}
                            >
                              <span className="vc-wf-dot" style={{ background: sig.color }} />
                              <span>{sig.label}</span>
                            </button>
                            {!pspiceResult?.traces.some((tr) => tr.id === sig.id) && (
                              <button
                                type="button"
                                className={`vc-wf-sig-plot-toggle ${isPlotted ? 'active' : ''}`}
                                onClick={() => toggleExtraSignal(sig.id)}
                                title={isFa ? 'رسم مستقیم روی نمودار' : 'Plot directly on chart'}
                              >
                                {isPlotted ? <Eye size={10} /> : <Plus size={10} />}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Active & Computed Traces */}
                <div className="vc-wf-subsection" data-testid="wf-active-traces-card">
                  <div className="vc-wf-sublabel-row">
                    <span className="vc-wf-sublabel">
                      {isFa ? 'نمودارهای فعال و محاسبه‌شده' : 'Active & Computed Traces'}
                    </span>
                    <span className="vc-wf-hint-pill eng-ltr">{allManagedTraces.length}</span>
                  </div>
                  {allManagedTraces.length === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 2px' }}>
                      {t.pspiceNoTraces}
                    </div>
                  ) : (
                    <div className="vc-wf-trace-list">
                      {allManagedTraces.map(({ trace, source, visible }) => {
                        const isActiveCursor = primaryTrace?.id === trace.id;
                        return (
                          <div
                            key={trace.id}
                            className={`vc-wf-trace-row ${isActiveCursor ? 'active-cursor' : ''} ${visible ? '' : 'dimmed'}`}
                            onClick={() => setActiveCursorTraceId(trace.id)}
                            data-testid={`pspice-trace-chip-${trace.id}`}
                          >
                            <button
                              type="button"
                              className="vc-wf-eye-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (source === 'computed') {
                                  setStoredFormulas((prev) =>
                                    prev.map((f) => (f.id === trace.id ? { ...f, visible: !f.visible } : f))
                                  );
                                } else {
                                  setHiddenTraceIds((prev) => ({ ...prev, [trace.id]: !prev[trace.id] }));
                                }
                              }}
                            >
                              {visible ? <Eye size={12} /> : <EyeOff size={12} />}
                            </button>
                            <span className="vc-wf-dot" style={{ background: trace.color }} />
                            <div className="vc-wf-trace-meta">
                              <div className="vc-wf-trace-name eng-ltr" title={trace.label}>
                                {trace.label}
                              </div>
                              <div className="vc-wf-trace-stats eng-ltr">
                                {source === 'computed' && <span className="vc-wf-fx-badge">ƒx</span>}
                                <span>Avg {formatEngUnit(trace.avg, trace.unit)}</span>
                              </div>
                            </div>
                            <span className="vc-wf-unit-mini eng-ltr">{trace.unit || '1'}</span>
                            {(source === 'computed' || source === 'signal' || trace.probeId) && (
                              <button
                                type="button"
                                className="vc-wf-del-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (source === 'computed') {
                                    setStoredFormulas((prev) => prev.filter((f) => f.id !== trace.id));
                                  } else if (source === 'signal') {
                                    setExtraSignalIds((prev) => prev.filter((id) => id !== trace.id));
                                  } else if (trace.probeId) {
                                    removeSchematicProbe(trace.probeId);
                                  }
                                }}
                                data-testid={
                                  trace.probeId
                                    ? `pspice-trace-remove-${trace.probeId}`
                                    : `wf-trace-remove-${trace.id}`
                                }
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* TOOL 3: ANALYSIS SETTINGS & TYPE (6 MODES INCL. HARMONIC FFT + STEP + START / STOP / STEP) */}
          <div className="vc-wf-tool-anchor">
            <button
              type="button"
              className={`vc-wf-tool-btn ${openMenu === 'settings' ? 'open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'settings' ? null : 'settings'))}
              aria-expanded={openMenu === 'settings'}
              data-testid="wf-tool-settings"
            >
              <SlidersHorizontal size={14} style={{ color: '#38bdf8' }} />
              <span>{isFa ? 'تنظیمات و نوع تحلیل' : 'Analysis & Settings'}</span>
              <span className="vc-wf-mode-chip eng-ltr">{activeModeMeta.shortLabel}</span>
              <ChevronDown size={12} className="vc-wf-chev" />
            </button>

            {openMenu === 'settings' && (
              <div
                className="vc-wf-popover vc-wf-popover-settings"
                role="dialog"
                aria-label={isFa ? 'تنظیمات نوع تحلیل و بازه' : 'Analysis Type & Sweep Settings'}
                data-testid="wf-popover-settings"
              >
                <div className="vc-wf-pop-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <SlidersHorizontal size={14} style={{ color: '#38bdf8' }} />
                    <strong>{isFa ? 'نوع تحلیل و تنظیمات شروع / پایان / استپ' : 'Analysis Type & Start / Stop / Step'}</strong>
                  </div>
                  <button
                    type="button"
                    className="vc-wf-icon-btn"
                    onClick={() => setOpenMenu(null)}
                    aria-label="Close"
                  >
                    <X size={12} />
                  </button>
                </div>

                {/* 6 Analysis Types (4 Classic + Harmonic FFT + Step Response) */}
                <div className="vc-wf-pop-section">
                  <div className="vc-wf-sublabel">{isFa ? 'انتخاب نوع تحلیل' : 'Analysis Domain'}</div>
                  <div className="vc-wf-mode-grid" role="tablist">
                    {analysisModes.map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={activeKind === mode.id}
                        className={`vc-wf-mode-btn ${activeKind === mode.id ? 'active' : ''}`}
                        onClick={() => runPspiceAnalysis(mode.id, 'analyzer')}
                        data-testid={`pspice-tab-${mode.id}`}
                      >
                        {mode.icon}
                        <span>{mode.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Start / Stop / Step Parameter Controls */}
                {activeKind !== 'bias' && (
                  <div className="vc-wf-pop-section">
                    <div className="vc-wf-sublabel">
                      {isFa ? 'بازه و گام شبیه‌سازی (Start / Stop / Step)' : 'Sweep Range & Step (Start / Stop / Step)'}
                    </div>

                    {activeKind === 'transient' && (
                      <div className="vc-wf-param-grid" dir="ltr">
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'شروع (ms)' : 'Start (ms)'}</span>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            className="vc-pspice-input eng-ltr"
                            value={tranStartDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ tranStartMs: Math.max(0, Number(e.target.value) || 0) })
                            }
                            data-testid="wf-param-start"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'پایان (ms)' : 'Stop (ms)'}</span>
                          <input
                            type="number"
                            min={0.01}
                            max={5000}
                            step={1}
                            className="vc-pspice-input eng-ltr"
                            value={tranStopDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ tranStopMs: Math.max(0.01, Number(e.target.value) || 10) })
                            }
                            data-testid="pspice-tran-stop"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'استپ (ms)' : 'Step (ms)'}</span>
                          <input
                            type="number"
                            min={0.001}
                            step={0.05}
                            className="vc-pspice-input eng-ltr"
                            value={tranStepDisplay}
                            onChange={(e) => {
                              const stepVal = Math.max(0.001, Number(e.target.value) || 0.1);
                              setPspiceProfile({ tranStepMs: stepVal });
                            }}
                            data-testid="wf-param-step"
                          />
                        </label>
                      </div>
                    )}

                    {activeKind === 'ac-sweep' && (
                      <div className="vc-wf-param-grid" dir="ltr">
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'شروع (Hz)' : 'Start (Hz)'}</span>
                          <input
                            type="number"
                            min={1}
                            max={1000000}
                            className="vc-pspice-input eng-ltr"
                            value={pspiceProfile.acStartHz}
                            onChange={(e) =>
                              setPspiceProfile({ acStartHz: Math.max(1, Number(e.target.value) || 10) })
                            }
                            data-testid="pspice-ac-start"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'پایان (Hz)' : 'Stop (Hz)'}</span>
                          <input
                            type="number"
                            min={10}
                            max={100000000}
                            className="vc-pspice-input eng-ltr"
                            value={pspiceProfile.acStopHz}
                            onChange={(e) =>
                              setPspiceProfile({ acStopHz: Math.max(10, Number(e.target.value) || 1000000) })
                            }
                            data-testid="pspice-ac-stop"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'استپ (نقطه/دهه)' : 'Step (pts/dec)'}</span>
                          <input
                            type="number"
                            min={4}
                            max={100}
                            step={4}
                            className="vc-pspice-input eng-ltr"
                            value={acPtsPerDecDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ acPtsPerDec: Math.max(4, Math.min(100, Number(e.target.value) || 16)) })
                            }
                            data-testid="wf-param-step"
                          />
                        </label>
                      </div>
                    )}

                    {activeKind === 'harmonic' && (
                      <div className="vc-wf-param-grid" dir="ltr">
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'پایه f₀ (Hz، 0=خودکار)' : 'Fund f₀ (0=Auto)'}</span>
                          <input
                            type="number"
                            min={0}
                            step={10}
                            className="vc-pspice-input eng-ltr"
                            value={pspiceProfile.harmonicFundHz ?? 0}
                            onChange={(e) =>
                              setPspiceProfile({ harmonicFundHz: Math.max(0, Number(e.target.value) || 0) })
                            }
                            data-testid="wf-param-start"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'تعداد هارمونیک' : 'Max Harmonic'}</span>
                          <input
                            type="number"
                            min={3}
                            max={31}
                            step={1}
                            className="vc-pspice-input eng-ltr"
                            value={pspiceProfile.harmonicMaxOrder ?? 15}
                            onChange={(e) =>
                              setPspiceProfile({
                                harmonicMaxOrder: Math.max(3, Math.min(31, Math.round(Number(e.target.value) || 15))),
                              })
                            }
                            data-testid="wf-param-stop"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'گام هارمونیک' : 'Harmonic Step'}</span>
                          <input
                            type="text"
                            readOnly
                            className="vc-pspice-input eng-ltr"
                            value="1 × f₀"
                            data-testid="wf-param-step"
                          />
                        </label>
                      </div>
                    )}

                    {activeKind === 'step' && (
                      <div className="vc-wf-param-grid" dir="ltr">
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'تاخیر پله (ms)' : 'Delay (ms)'}</span>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            className="vc-pspice-input eng-ltr"
                            value={stepDelayDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ stepDelayMs: Math.max(0, Number(e.target.value) || 0) })
                            }
                            data-testid="wf-param-start"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'پایان (ms)' : 'Stop (ms)'}</span>
                          <input
                            type="number"
                            min={0.1}
                            max={5000}
                            step={1}
                            className="vc-pspice-input eng-ltr"
                            value={stepStopDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ stepStopMs: Math.max(0.1, Number(e.target.value) || 10) })
                            }
                            data-testid="wf-param-stop"
                          />
                        </label>
                        <label className="vc-wf-param-box">
                          <span>{isFa ? 'استپ (ms)' : 'Step (ms)'}</span>
                          <input
                            type="number"
                            min={0.001}
                            step={0.02}
                            className="vc-pspice-input eng-ltr"
                            value={stepStepDisplay}
                            onChange={(e) =>
                              setPspiceProfile({ stepStepMs: Math.max(0.001, Number(e.target.value) || 0.05) })
                            }
                            data-testid="wf-param-step"
                          />
                        </label>
                      </div>
                    )}

                    {activeKind === 'dc-sweep' && (
                      <>
                        {sweepableSources.length > 0 && (
                          <label className="vc-wf-param-box" style={{ marginBottom: 8 }}>
                            <span>{t.pspiceSweepSource}</span>
                            <select
                              className="vc-pspice-input eng-ltr"
                              value={pspiceProfile.sweepSourceId ?? sweepableSources[0]?.id ?? ''}
                              onChange={(e) => setPspiceProfile({ sweepSourceId: e.target.value })}
                              data-testid="pspice-dc-source-select"
                            >
                              {sweepableSources.map((src) => (
                                <option key={src.id} value={src.id}>
                                  {src.designator}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <div className="vc-wf-param-grid" dir="ltr">
                          <label className="vc-wf-param-box">
                            <span>{isFa ? 'شروع (V)' : 'Start (V)'}</span>
                            <input
                              type="number"
                              step={0.5}
                              className="vc-pspice-input eng-ltr"
                              value={pspiceProfile.dcStartV}
                              onChange={(e) => setPspiceProfile({ dcStartV: Number(e.target.value) || 0 })}
                              data-testid="pspice-dc-start"
                            />
                          </label>
                          <label className="vc-wf-param-box">
                            <span>{isFa ? 'پایان (V)' : 'Stop (V)'}</span>
                            <input
                              type="number"
                              step={0.5}
                              className="vc-pspice-input eng-ltr"
                              value={pspiceProfile.dcStopV}
                              onChange={(e) => setPspiceProfile({ dcStopV: Number(e.target.value) || 12 })}
                              data-testid="pspice-dc-stop"
                            />
                          </label>
                          <label className="vc-wf-param-box">
                            <span>{isFa ? 'استپ (V)' : 'Step (V)'}</span>
                            <input
                              type="number"
                              min={0.01}
                              step={0.1}
                              className="vc-pspice-input eng-ltr"
                              value={dcStepDisplay}
                              onChange={(e) =>
                                setPspiceProfile({ dcStepV: Math.max(0.01, Number(e.target.value) || 0.2) })
                              }
                              data-testid="wf-param-step"
                            />
                          </label>
                        </div>
                      </>
                    )}

                    <button
                      type="button"
                      className="vc-wf-add-btn"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        runPspiceAnalysis(activeKind, 'analyzer');
                        setOpenMenu(null);
                      }}
                      data-testid="wf-settings-apply-btn"
                    >
                      <Play size={13} />
                      <span>{isFa ? 'اعمال بازه و اجرای تحلیل' : 'Apply Range & Run Analysis'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT UTILITY ACTIONS: RIGOL Switch + CSV + Run + Close */}
        <div className="vc-wf-topbar-right">
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 32, paddingInline: 9, fontSize: 11.5 }}
            onClick={() => openSchematicInstrument('scope')}
            data-testid="scope-tab-rigol"
          >
            <Activity size={13} style={{ color: '#38bdf8' }} />
            <span>{isFa ? 'اسیلوسکوپ RIGOL' : 'RIGOL Scope'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 32, paddingInline: 9, fontSize: 11.5 }}
            disabled={!pspiceResult || visibleTraces.length === 0}
            onClick={handleExportCsv}
            title={isFa ? 'خروجی جدول داده‌ها (CSV)' : 'Export Waveform Data (CSV)'}
            data-testid="wf-export-csv-btn"
          >
            <Download size={13} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-autobuild"
            style={{ height: 32, paddingInline: 12, fontSize: 12 }}
            onClick={() => runPspiceAnalysis(activeKind, 'analyzer')}
            data-testid="pspice-drawer-run-btn"
          >
            <Play size={13} />
            <span>{t.pspiceRun}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-code-close-btn"
            onClick={() => closeSchematicInstrument()}
            aria-label={t.pickClose}
            title={t.pickClose}
            data-testid="pspice-drawer-close-btn"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* 100% FULL-WIDTH WAVEFORM STAGE (ZERO SIDEBAR CLUTTER!) */}
      <div className="vc-wf-full-stage">
        <main className="vc-wf-main">
          {activeKind === 'bias' ? (
            <div className="vc-wf-bias-wrap vc-scroll" data-testid="pspice-bias-table">
              {computedTraces.length > 0 && (
                <div className="vc-wf-bias-calc-strip" data-testid="wf-bias-computed-strip">
                  {computedTraces.map((tr) => (
                    <div
                      key={tr.id}
                      className="vc-wf-bias-calc-card"
                      style={{ borderColor: `${tr.color}88` }}
                    >
                      <span className="vc-wf-bias-calc-expr eng-ltr" style={{ color: tr.color }}>
                        ƒx {tr.label}
                      </span>
                      <strong className="vc-wf-bias-calc-val eng-ltr">
                        {formatEngUnit(tr.avg, tr.unit)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="vc-pspice-bias-grid">
                <div className="vc-pspice-table-card">
                  <div className="vc-pspice-table-title">{t.pspiceNodesTable}</div>
                  <table className="vc-pspice-table">
                    <thead>
                      <tr>
                        <th>Node</th>
                        <th style={{ textAlign: 'right' }}>Voltage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(pspiceResult?.biasNodes ?? []).map((row) => (
                        <tr key={row.netId}>
                          <td className="eng-ltr" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                            {row.netId}
                          </td>
                          <td className="eng-ltr" style={{ textAlign: 'right', fontWeight: 700 }}>
                            {formatEngUnit(row.voltageV, 'V')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="vc-pspice-table-card">
                  <div className="vc-pspice-table-title">{t.pspicePartsTable}</div>
                  <table className="vc-pspice-table">
                    <thead>
                      <tr>
                        <th>Part</th>
                        <th style={{ textAlign: 'right' }}>V</th>
                        <th style={{ textAlign: 'right' }}>I</th>
                        <th style={{ textAlign: 'right' }}>P</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(pspiceResult?.biasComponents ?? []).map((row) => (
                        <tr key={row.id}>
                          <td className="eng-ltr" style={{ fontWeight: 800 }}>
                            <MathText text={formatDesignatorMath(row.designator)} />
                          </td>
                          <td className="eng-ltr" style={{ textAlign: 'right', color: '#38bdf8' }}>
                            {formatEngUnit(row.voltageV, 'V')}
                          </td>
                          <td className="eng-ltr" style={{ textAlign: 'right', color: '#34d399' }}>
                            {formatEngUnit(row.currentA, 'A')}
                          </td>
                          <td className="eng-ltr" style={{ textAlign: 'right', color: '#fbbf24' }}>
                            {formatEngUnit(row.powerW, 'W')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="vc-pspice-plot-col">
              {/* Top Legend, Special Analysis Badges (THD% / Cutoff / Step) & Pin-Mode Banner */}
              <div className="vc-pspice-legend-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                  {visibleTraces.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      className={`vc-pspice-trace-chip eng-ltr ${primaryTrace?.id === tr.id ? 'cursor-focus' : ''}`}
                      style={{ borderColor: `${tr.color}99`, cursor: 'pointer' }}
                      onClick={() => setActiveCursorTraceId(tr.id)}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: tr.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ color: '#e2ecf8', fontWeight: 700 }}>{tr.label}</span>
                      {tr.unit && (
                        <span style={{ color: tr.color, fontSize: 9.5, fontWeight: 800 }}>
                          [{tr.unit}]
                        </span>
                      )}
                    </button>
                  ))}

                  {activeKind === 'ac-sweep' && plotGeom?.hasPhase && (
                    <span
                      className="vc-pspice-trace-chip eng-ltr"
                      style={{ borderColor: 'rgba(148,163,184,0.35)' }}
                    >
                      <span style={{ width: 12, borderTop: '2px dashed #94a3b8' }} />
                      <span style={{ color: '#94a3b8' }}>{t.pspicePhase}</span>
                    </span>
                  )}

                  {pinMarkerMode && (
                    <span className="vc-wf-pin-hint-pill">
                      <MapPin size={11} />
                      <span>
                        {isFa
                          ? 'حالت مارک فعال: روی نمودار کلیک کنید (Esc خروج)'
                          : 'Pin-Mark Mode: Click plot to drop marker (Esc exit)'}
                      </span>
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  {activeKind === 'ac-sweep' && plotGeom?.cutoffHz && (
                    <span
                      className="vc-badge vc-badge-emerald eng-ltr"
                      style={{ fontSize: 11, fontWeight: 800, gap: 4 }}
                      data-testid="pspice-bode-cutoff"
                    >
                      <MathText text="$f_c$ (-3 dB):" />
                      <span>{formatEngUnit(plotGeom.cutoffHz, 'Hz')}</span>
                    </span>
                  )}
                  {activeKind === 'harmonic' && primaryTrace && primaryTrace.thdPercent !== undefined && primaryTrace.thdPercent !== null && (
                    <span
                      className="vc-badge vc-badge-emerald eng-ltr"
                      style={{ fontSize: 11, fontWeight: 800, gap: 5 }}
                      data-testid="wf-harmonic-thd-badge"
                    >
                      <span>THD: {primaryTrace.thdPercent.toFixed(2)}%</span>
                      {primaryTrace.fundamentalHz ? (
                        <span>· f₀={formatEngUnit(primaryTrace.fundamentalHz, 'Hz')}</span>
                      ) : null}
                    </span>
                  )}
                  {activeKind === 'step' && primaryTrace && (
                    <span
                      className="vc-badge vc-badge-emerald eng-ltr"
                      style={{ fontSize: 11, fontWeight: 800, gap: 5 }}
                      data-testid="wf-step-metrics-badge"
                    >
                      <span>
                        t_r: {primaryTrace.riseTimeS ? formatEngUnit(primaryTrace.riseTimeS, 's') : '—'}
                      </span>
                      <span>· OS: {(primaryTrace.overshootPct ?? 0).toFixed(1)}%</span>
                    </span>
                  )}
                  {pspiceResult && (
                    <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                      {isFa ? pspiceResult.summaryNoteFa : pspiceResult.summaryNoteEn}
                    </span>
                  )}
                </div>
              </div>

              {/* Full-Width Interactive SVG Plot Canvas */}
              <div className="vc-pspice-plot-stage">
                {plotGeom && plotGeom.traces.length > 0 ? (
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
                    preserveAspectRatio="none"
                    className="vc-pspice-svg eng-ltr"
                    direction="ltr"
                    style={{
                      direction: 'ltr',
                      unicodeBidi: 'isolate',
                      cursor: pinMarkerMode ? 'cell' : 'crosshair',
                    }}
                    onPointerDown={handlePlotPointerDown}
                    onPointerMove={handlePlotPointerMove}
                    onPointerUp={handlePlotPointerUp}
                    onPointerLeave={handlePlotPointerUp}
                    onContextMenu={(e) => e.preventDefault()}
                    data-testid="pspice-plot-svg"
                  >
                    {/* X-Axis Grid & Labels */}
                    {plotGeom.xTicks.map((tk, i) => (
                      <g key={`xt-${i}`}>
                        {showGrid && (
                          <line
                            x1={tk.px}
                            y1={PAD_T}
                            x2={tk.px}
                            y2={PAD_T + INNER_H}
                            stroke={tk.major ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.08)'}
                            strokeWidth={tk.major ? 0.9 : 0.6}
                          />
                        )}
                        {tk.label && (
                          <text
                            x={tk.px}
                            y={PLOT_H - 11}
                            textAnchor="middle"
                            fontSize="10.4"
                            fill="#94a3b8"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {tk.label}
                          </text>
                        )}
                      </g>
                    ))}

                    {/* Y-Axis Grid & Labels */}
                    {plotGeom.yTicks.map((tk, i) => (
                      <g key={`yt-${i}`}>
                        {showGrid && (
                          <line
                            x1={PAD_L}
                            y1={tk.py}
                            x2={PAD_L + INNER_W}
                            y2={tk.py}
                            stroke="rgba(56, 189, 248, 0.16)"
                            strokeWidth={0.8}
                          />
                        )}
                        <text
                          x={PAD_L - 8}
                          y={tk.py + 3.5}
                          textAnchor="end"
                          fontSize="10.2"
                          fill="#94a3b8"
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                        >
                          {tk.label}
                        </text>
                      </g>
                    ))}

                    {plotGeom.hasPhase &&
                      [plotGeom.minPh, 0, plotGeom.maxPh].map((deg) => {
                        const py = plotGeom.mapPhaseY(deg);
                        return (
                          <text
                            key={`ph-${deg}`}
                            x={PAD_L + INNER_W + 8}
                            y={py + 3.5}
                            textAnchor="start"
                            fontSize="10"
                            fill="#94a3b8"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {deg}°
                          </text>
                        );
                      })}

                    {!plotGeom.hasPhase &&
                      plotGeom.hasSecondaryY &&
                      plotGeom.y2Ticks.map((tk, i) => (
                        <text
                          key={`y2t-${i}`}
                          x={PAD_L + INNER_W + 8}
                          y={tk.py + 3.5}
                          textAnchor="start"
                          fontSize="10"
                          fontWeight="700"
                          fill={plotGeom.secondaryColor}
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                        >
                          {tk.label}
                        </text>
                      ))}

                    <rect
                      x={PAD_L}
                      y={PAD_T}
                      width={INNER_W}
                      height={INNER_H}
                      fill="none"
                      stroke="rgba(148, 163, 184, 0.36)"
                      strokeWidth={1.1}
                    />

                    {/* Optional Pk-Pk Band Overlay on Primary Trace */}
                    {showPkPkBand && primaryTrace && !plotGeom.isDiscrete && (() => {
                      const yHi = plotGeom.mapYForUnit(primaryTrace.max, primaryTrace.unit);
                      const yLo = plotGeom.mapYForUnit(primaryTrace.min, primaryTrace.unit);
                      const topY = Math.min(yHi, yLo);
                      const h = Math.max(1, Math.abs(yLo - yHi));
                      return (
                        <g pointerEvents="none" data-testid="wf-overlay-pkpk">
                          <rect
                            x={PAD_L}
                            y={topY}
                            width={INNER_W}
                            height={h}
                            fill="#22d3ee"
                            fillOpacity={0.08}
                          />
                          <line x1={PAD_L} y1={yHi} x2={PAD_L + INNER_W} y2={yHi} stroke="#22d3ee" strokeWidth={0.9} strokeDasharray="3 3" opacity={0.6} />
                          <line x1={PAD_L} y1={yLo} x2={PAD_L + INNER_W} y2={yLo} stroke="#22d3ee" strokeWidth={0.9} strokeDasharray="3 3" opacity={0.6} />
                          <text
                            x={PAD_L + INNER_W - 8}
                            y={topY + h / 2 + 3.5}
                            textAnchor="end"
                            fontSize="10.2"
                            fontWeight="800"
                            fill="#67e8f9"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            Pk-Pk: {formatEngUnit(primaryTrace.vpp, primaryTrace.unit)}
                          </text>
                        </g>
                      );
                    })()}

                    {/* Optional RMS & AVG Horizontal Reference Lines */}
                    {showRmsAvg && primaryTrace && !plotGeom.isDiscrete && (() => {
                      const yRms = plotGeom.mapYForUnit(primaryTrace.rms, primaryTrace.unit);
                      const yAvg = plotGeom.mapYForUnit(primaryTrace.avg, primaryTrace.unit);
                      return (
                        <g pointerEvents="none" data-testid="wf-overlay-rms-avg">
                          <line
                            x1={PAD_L}
                            y1={yRms}
                            x2={PAD_L + INNER_W}
                            y2={yRms}
                            stroke="#fbbf24"
                            strokeWidth={1.2}
                            strokeDasharray="6 4"
                            opacity={0.85}
                          />
                          <rect x={PAD_L + 6} y={yRms - 14} width={114} height={15} rx={3} fill="#070c14" fillOpacity={0.84} stroke="#fbbf24" strokeWidth={0.8} />
                          <text
                            x={PAD_L + 11}
                            y={yRms - 3.5}
                            fontSize="9.5"
                            fontWeight="800"
                            fill="#fde047"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            RMS: {formatEngUnit(primaryTrace.rms, primaryTrace.unit)}
                          </text>

                          <line
                            x1={PAD_L}
                            y1={yAvg}
                            x2={PAD_L + INNER_W}
                            y2={yAvg}
                            stroke="#a78bfa"
                            strokeWidth={1.2}
                            strokeDasharray="3 3"
                            opacity={0.85}
                          />
                          <rect x={PAD_L + 128} y={yAvg - 14} width={114} height={15} rx={3} fill="#070c14" fillOpacity={0.84} stroke="#a78bfa" strokeWidth={0.8} />
                          <text
                            x={PAD_L + 133}
                            y={yAvg - 3.5}
                            fontSize="9.5"
                            fontWeight="800"
                            fill="#ddd6fe"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            AVG: {formatEngUnit(primaryTrace.avg, primaryTrace.unit)}
                          </text>
                        </g>
                      );
                    })()}

                    {/* AC -3 dB Cutoff Indicator */}
                    {activeKind === 'ac-sweep' &&
                      plotGeom.cutoffHz &&
                      (() => {
                        const cx = plotGeom.mapX(plotGeom.cutoffHz);
                        const y3db = plotGeom.mapY((primaryTrace?.max ?? 0) - 3);
                        return (
                          <g pointerEvents="none">
                            <line
                              x1={PAD_L}
                              y1={y3db}
                              x2={PAD_L + INNER_W}
                              y2={y3db}
                              stroke="#34d399"
                              strokeWidth={1.1}
                              strokeDasharray="4 3"
                              opacity={0.55}
                            />
                            <line
                              x1={cx}
                              y1={PAD_T}
                              x2={cx}
                              y2={PAD_T + INNER_H}
                              stroke="#34d399"
                              strokeWidth={1.4}
                              strokeDasharray="4 3"
                              opacity={0.85}
                            />
                            <circle
                              cx={cx}
                              cy={y3db}
                              r={4.8}
                              fill="#34d399"
                              stroke="#070c14"
                              strokeWidth={1.5}
                            />
                          </g>
                        );
                      })()}

                    {/* Waveforms: Discrete Harmonic Bars OR Continuous Curves */}
                    {plotGeom.traces.map((tr, traceIdx) => {
                      const isFocused = primaryTrace?.id === tr.id;
                      if (plotGeom.isDiscrete) {
                        const basePy = plotGeom.mapYForUnit(0, tr.unit);
                        const groupCount = Math.max(1, plotGeom.traces.length);
                        const barW = Math.max(
                          6,
                          Math.min(20, (INNER_W / Math.max(6, plotGeom.xs.length * 1.9)) / groupCount)
                        );
                        const groupOffset = (traceIdx - (groupCount - 1) / 2) * (barW + 2);
                        return (
                          <g key={tr.id}>
                            {plotGeom.xs.map((xv, i) => {
                              const yv = tr.values[i];
                              if (!Number.isFinite(yv)) return null;
                              const cx = plotGeom.mapX(xv) + groupOffset;
                              const topPy = plotGeom.mapYForUnit(yv, tr.unit);
                              const h = Math.max(1.5, basePy - topPy);
                              return (
                                <g key={`${tr.id}-bar-${i}`}>
                                  <rect
                                    x={cx - barW / 2}
                                    y={topPy}
                                    width={barW}
                                    height={h}
                                    rx={2}
                                    fill={tr.color}
                                    fillOpacity={isFocused ? 0.85 : 0.62}
                                    stroke={tr.color}
                                    strokeWidth={1}
                                  />
                                  {yv > tr.max * 0.08 && (
                                    <text
                                      x={cx}
                                      y={Math.max(PAD_T + 10, topPy - 4)}
                                      textAnchor="middle"
                                      fontSize="8.8"
                                      fontWeight="700"
                                      fill={tr.color}
                                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                    >
                                      {formatAxisNum(yv, tr.unit)}
                                    </text>
                                  )}
                                </g>
                              );
                            })}
                          </g>
                        );
                      }

                      const pts = plotGeom.xs
                        .map((xv, i) => {
                          const yv = tr.values[i];
                          if (!Number.isFinite(yv)) return null;
                          return `${plotGeom.mapX(xv).toFixed(1)},${plotGeom.mapYForUnit(yv, tr.unit).toFixed(1)}`;
                        })
                        .filter(Boolean)
                        .join(' ');

                      const phPts =
                        plotGeom.hasPhase && tr.phaseDeg
                          ? plotGeom.xs
                              .map((xv, i) => {
                                const pv = tr.phaseDeg![i];
                                if (!Number.isFinite(pv)) return null;
                                return `${plotGeom.mapX(xv).toFixed(1)},${plotGeom.mapPhaseY(pv).toFixed(1)}`;
                              })
                              .filter(Boolean)
                              .join(' ')
                          : null;

                      return (
                        <g key={tr.id}>
                          {phPts && (
                            <polyline
                              points={phPts}
                              fill="none"
                              stroke={tr.color}
                              strokeWidth={1.5}
                              strokeDasharray="5 3"
                              opacity={0.68}
                            />
                          )}
                          <polyline
                            points={pts}
                            fill="none"
                            stroke={tr.color}
                            strokeWidth={isFocused ? 2.8 : 2.1}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                          {showSampleDots &&
                            plotGeom.xs.map((xv, i) => {
                              const yv = tr.values[i];
                              if (!Number.isFinite(yv)) return null;
                              if (plotGeom.xs.length > 100 && i % 2 !== 0) return null;
                              return (
                                <circle
                                  key={`${tr.id}-pt-${i}`}
                                  cx={plotGeom.mapX(xv)}
                                  cy={plotGeom.mapYForUnit(yv, tr.unit)}
                                  r={2.2}
                                  fill={tr.color}
                                  stroke="#070c14"
                                  strokeWidth={0.7}
                                />
                              );
                            })}
                        </g>
                      );
                    })}

                    {/* Auto Peak MAX (سقف) & Trough MIN (کف) Callout Flags */}
                    {(showPeakMax || showPeakMin) &&
                      plotGeom.traceExtrema.map((ex, idx) => {
                        const tr = plotGeom.traces[idx];
                        if (!tr) return null;
                        // Show on focused trace (or first 2 traces so graph stays crisp)
                        if (primaryTrace && tr.id !== primaryTrace.id && idx >= 2) return null;
                        const maxX = plotGeom.mapX(plotGeom.xs[ex.maxIdx] ?? 0);
                        const maxY = plotGeom.mapYForUnit(ex.maxVal, tr.unit);
                        const minX = plotGeom.mapX(plotGeom.xs[ex.minIdx] ?? 0);
                        const minY = plotGeom.mapYForUnit(ex.minVal, tr.unit);
                        const maxTag = `MAX ${formatEngUnit(ex.maxVal, tr.unit)}`;
                        const minTag = `MIN ${formatEngUnit(ex.minVal, tr.unit)}`;
                        const maxBoxW = Math.max(76, maxTag.length * 6.2 + 12);
                        const minBoxW = Math.max(76, minTag.length * 6.2 + 12);
                        const clampedMaxX = Math.max(PAD_L + maxBoxW / 2 + 2, Math.min(PAD_L + INNER_W - maxBoxW / 2 - 2, maxX));
                        const clampedMinX = Math.max(PAD_L + minBoxW / 2 + 2, Math.min(PAD_L + INNER_W - minBoxW / 2 - 2, minX));
                        const maxBoxY = Math.max(PAD_T + 3, maxY - 24);
                        const minBoxY = Math.min(PAD_T + INNER_H - 19, minY + 9);
                        return (
                          <g key={`ext-${tr.id}`} pointerEvents="none">
                            {showPeakMax && (
                              <g data-testid={`wf-peak-max-${tr.id}`}>
                                <circle cx={maxX} cy={maxY} r={4.6} fill="#facc15" stroke="#070c14" strokeWidth={1.4} />
                                <rect
                                  x={clampedMaxX - maxBoxW / 2}
                                  y={maxBoxY}
                                  width={maxBoxW}
                                  height={16}
                                  rx={4}
                                  fill="#070c14"
                                  fillOpacity={0.9}
                                  stroke="#facc15"
                                  strokeWidth={1}
                                />
                                <text
                                  x={clampedMaxX}
                                  y={maxBoxY + 11.2}
                                  textAnchor="middle"
                                  fontSize="9.3"
                                  fontWeight="800"
                                  fill="#fde047"
                                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                >
                                  {maxTag}
                                </text>
                              </g>
                            )}
                            {showPeakMin && !plotGeom.isDiscrete && Math.abs(ex.maxVal - ex.minVal) > 1e-6 && (
                              <g data-testid={`wf-peak-min-${tr.id}`}>
                                <circle cx={minX} cy={minY} r={4.6} fill="#fb7185" stroke="#070c14" strokeWidth={1.4} />
                                <rect
                                  x={clampedMinX - minBoxW / 2}
                                  y={minBoxY}
                                  width={minBoxW}
                                  height={16}
                                  rx={4}
                                  fill="#070c14"
                                  fillOpacity={0.9}
                                  stroke="#fb7185"
                                  strokeWidth={1}
                                />
                                <text
                                  x={clampedMinX}
                                  y={minBoxY + 11.2}
                                  textAnchor="middle"
                                  fontSize="9.3"
                                  fontWeight="800"
                                  fill="#fda4af"
                                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                >
                                  {minTag}
                                </text>
                              </g>
                            )}
                          </g>
                        );
                      })}

                    {/* User Pinned Point Markers (M1, M2, ...) */}
                    {pinnedMarkers.map((mk) => {
                      const tr = visibleTraces.find((item) => item.id === mk.traceId) ?? primaryTrace;
                      if (!tr || mk.sampleIdx >= plotGeom.xs.length) return null;
                      const xv = plotGeom.xs[mk.sampleIdx];
                      const yv = tr.values[mk.sampleIdx];
                      if (!Number.isFinite(yv)) return null;
                      const px = plotGeom.mapX(xv);
                      const py = plotGeom.mapYForUnit(yv, tr.unit);
                      const tag = `${mk.code}: ${formatEngUnit(yv, tr.unit)}`;
                      const w = Math.max(76, tag.length * 6.1 + 12);
                      const bx = Math.max(PAD_L + w / 2 + 2, Math.min(PAD_L + INNER_W - w / 2 - 2, px));
                      const by = py > PAD_T + 34 ? py - 26 : py + 12;
                      return (
                        <g key={mk.id} pointerEvents="none" data-testid={`wf-pinned-${mk.code}`}>
                          <line x1={px} y1={PAD_T} x2={px} y2={PAD_T + INNER_H} stroke={mk.color} strokeWidth={0.9} strokeDasharray="2 3" opacity={0.5} />
                          <polygon
                            points={`${px},${py - 6} ${px + 6},${py} ${px},${py + 6} ${px - 6},${py}`}
                            fill={mk.color}
                            stroke="#070c14"
                            strokeWidth={1.3}
                          />
                          <rect x={bx - w / 2} y={by} width={w} height={16} rx={4} fill="#070c14" fillOpacity={0.92} stroke={mk.color} strokeWidth={1.1} />
                          <text
                            x={bx}
                            y={by + 11.2}
                            textAnchor="middle"
                            fontSize="9.3"
                            fontWeight="800"
                            fill={mk.color}
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {tag}
                          </text>
                        </g>
                      );
                    })}

                    {/* Cursor A & B */}
                    {cursorAIdx !== null && xA !== null && yA !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={plotGeom.mapX(xA)}
                          y1={PAD_T}
                          x2={plotGeom.mapX(xA)}
                          y2={PAD_T + INNER_H}
                          stroke="#22d3ee"
                          strokeWidth={1.35}
                          strokeDasharray="3 2"
                        />
                        <circle
                          cx={plotGeom.mapX(xA)}
                          cy={primaryTrace ? plotGeom.mapYForUnit(yA, primaryTrace.unit) : plotGeom.mapY(yA)}
                          r={4.8}
                          fill="#22d3ee"
                          stroke="#070c14"
                          strokeWidth={1.4}
                        />
                      </g>
                    )}

                    {cursorBIdx !== null && xB !== null && yB !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={plotGeom.mapX(xB)}
                          y1={PAD_T}
                          x2={plotGeom.mapX(xB)}
                          y2={PAD_T + INNER_H}
                          stroke="#f472b6"
                          strokeWidth={1.35}
                          strokeDasharray="3 2"
                        />
                        <circle
                          cx={plotGeom.mapX(xB)}
                          cy={primaryTrace ? plotGeom.mapYForUnit(yB, primaryTrace.unit) : plotGeom.mapY(yB)}
                          r={4.8}
                          fill="#f472b6"
                          stroke="#070c14"
                          strokeWidth={1.4}
                        />
                      </g>
                    )}
                  </svg>
                ) : (
                  <div className="vc-pspice-empty">{t.pspiceNoTraces}</div>
                )}
              </div>

              {/* Cursor A/B Telemetry Strip */}
              {primaryTrace && (
                <div className="vc-pspice-telemetry" dir="ltr" data-testid="pspice-cursor-readout">
                  <span className="eng-ltr" style={{ color: primaryTrace.color, fontWeight: 800 }}>
                    {primaryTrace.label}
                  </span>
                  {xA !== null && yA !== null && (
                    <span className="eng-ltr" style={{ color: '#22d3ee' }}>
                      <strong>A:</strong> {formatEngUnit(xA, pspiceResult!.xUnit)} •{' '}
                      {formatEngUnit(yA, primaryTrace.unit)}
                      {phA !== null ? ` (${phA.toFixed(1)}°)` : ''}
                    </span>
                  )}
                  {xB !== null && yB !== null && (
                    <span className="eng-ltr" style={{ color: '#f472b6' }}>
                      <strong>B:</strong> {formatEngUnit(xB, pspiceResult!.xUnit)} •{' '}
                      {formatEngUnit(yB, primaryTrace.unit)}
                    </span>
                  )}
                  {dx !== null && dy !== null && (
                    <span className="eng-ltr" style={{ color: '#facc15' }}>
                      <strong>ΔX:</strong> {formatEngUnit(dx, pspiceResult!.xUnit)} •{' '}
                      <strong>ΔY:</strong> {formatEngUnit(dy, primaryTrace.unit)}
                      {pspiceResult!.xUnit === 's' && Math.abs(dx) > 1e-9
                        ? ` • 1/ΔX: ${formatEngUnit(1 / Math.abs(dx), 'Hz')}`
                        : ''}
                      {Math.abs(dx) > 1e-12
                        ? ` • ΔY/ΔX: ${formatEngUnit(dy / dx, '')}`
                        : ''}
                    </span>
                  )}
                  <span
                    dir={isFa ? 'rtl' : 'ltr'}
                    style={{
                      marginInlineStart: 'auto',
                      color: '#94a3b8',
                      unicodeBidi: 'isolate',
                      fontFamily: isFa ? 'var(--font-fa)' : 'var(--font-en)',
                    }}
                  >
                    {pinMarkerMode
                      ? isFa
                        ? 'کلیک روی نمودار: ثبت نقطه مارک M1, M2...'
                        : 'Click plot: drop point marker M1, M2...'
                      : isFa
                        ? 'چپ‌کلیک: نشانگر A · راست‌کلیک/Shift: نشانگر B'
                        : 'Left-click: Cursor A · Right-click/Shift: Cursor B'}
                  </span>
                </div>
              )}

              {/* Compact Multi-Trace Statistics Table */}
              {visibleTraces.length > 0 && (
                <div className="vc-wf-stats-strip vc-scroll" data-testid="wf-stats-table">
                  <table className="vc-wf-stats-table eng-ltr">
                    <thead>
                      <tr>
                        <th>Signal</th>
                        <th>At A</th>
                        <th>Avg</th>
                        <th>RMS</th>
                        <th>Min</th>
                        <th>Max</th>
                        <th>{activeKind === 'harmonic' ? 'THD' : 'Pk-Pk'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTraces.map((tr) => {
                        const valAtA =
                          cursorAIdx !== null && Number.isFinite(tr.values[cursorAIdx])
                            ? tr.values[cursorAIdx]
                            : NaN;
                        return (
                          <tr
                            key={tr.id}
                            className={primaryTrace?.id === tr.id ? 'active-row' : ''}
                            onClick={() => setActiveCursorTraceId(tr.id)}
                          >
                            <td style={{ color: tr.color, fontWeight: 800 }}>{tr.label}</td>
                            <td>{Number.isFinite(valAtA) ? formatEngUnit(valAtA, tr.unit) : '—'}</td>
                            <td>{formatEngUnit(tr.avg, tr.unit)}</td>
                            <td>{formatEngUnit(tr.rms, tr.unit)}</td>
                            <td>{formatEngUnit(tr.min, tr.unit)}</td>
                            <td>{formatEngUnit(tr.max, tr.unit)}</td>
                            <td>
                              {activeKind === 'harmonic' && tr.thdPercent !== undefined && tr.thdPercent !== null
                                ? `${tr.thdPercent.toFixed(2)}%`
                                : tr.unit === 'dB'
                                  ? '—'
                                  : formatEngUnit(tr.vpp, tr.unit)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </section>
  );
};
