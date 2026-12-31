/**
 * CircuitLoft — Interactive RIGOL DS1054Z 4CH Digital Oscilloscope Controller
 *
 * Implements:
 * - Loads fixed rigol_ds1054z.glb (clean neutral Screen_Display, zero demo animations)
 * - Drives live 1280x768 IPS LCD CanvasTexture strictly from SignalSourceProvider:
 *     * Disconnected channels render realistic flat 0V thermal noise-floor baseline (NEVER fake waveforms!)
 *     * Probing front 1 kHz CAL lug renders authentic 1 kHz 3.0 Vpp calibration square wave
 *     * Probing breadboard holes displays probed hole/net name & live baseline/signal
 * - Ergonomic DAW-style 3D front-panel controls:
 *     * Hover highlight ring + floating control label callback
 *     * Mouse wheel over knobs steps 1-2-5 calibrated detents while blocking OrbitControls zoom
 *     * Vertical drag up/down over knobs rotates smoothly while blocking OrbitControls orbit
 *     * Short click on knobs performs encoder push-click (zero offset / zero delay / 50% trig)
 *     * Double-click on knobs emits exact numeric edit request to synced React DAW Mini-HUD
 * - 100% bidirectional synchronization of 3D knob angles & backlit CH1-CH4 / RUN-STOP LEDs with store.rigol!
 */

import * as THREE from 'three';
import {
  DEFAULT_RIGOL_MEASUREMENTS,
  MAX_RIGOL_MEASUREMENTS,
  defaultPhase1SignalProvider,
  type RigolChannelId,
  type RigolMeasurementId,
  type SignalSourceProvider,
  type WaveformSampleFrame,
} from '../core/contracts';
import { makeHoleKey } from '../core/breadboardGeometry';
import { computeRigolWaveformMeasurements } from '../core/simulation';
import {
  checkWorkbenchEntityCollision,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import type { PlacedInstrument, RigolState } from '../core/types';
import {
  RIGOL_TIME_SCALES_US,
  RIGOL_V_SCALES,
  useStudioStore,
} from '../store/useStudioStore';
import {
  AssetLoader,
  createContactShadowPlane,
  createGhostFromTemplate,
  disposeObjectSubtree,
  setGhostTint,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import type { AudioFoley } from './AudioFoley';
import { classifyKnobSide, formatKnobSideHint, type KnobSide } from './knobInteraction';
import type { Aabb3 } from './wireCollisionSolver';
import type { RigolProbeAnchors } from './WireRouter3D';
import { getInstrumentSupportSurfaceY } from './WorkbenchEnvironment';

export interface RigolHoverOverlay {
  instrumentId: string;
  controlId: string;
  controlType: 'knob' | 'button' | 'bnc' | 'cal-lug';
  titleEn: string;
  titleFa: string;
  hintEn: string;
  hintFa: string;
  clientX: number;
  clientY: number;
}

const CH_COLORS: Record<RigolChannelId, { hex: string; glow: string; led: number }> = {
  1: { hex: '#ffe81e', glow: 'rgba(255,224,20,0.45)', led: 0xffd814 },
  2: { hex: '#14ebff', glow: 'rgba(0,218,255,0.45)', led: 0x08d8ff },
  3: { hex: '#ff37cd', glow: 'rgba(255,35,195,0.45)', led: 0xff26be },
  4: { hex: '#4191ff', glow: 'rgba(55,135,255,0.45)', led: 0x2b7bff },
};

const CONTROL_LABELS: Record<
  string,
  { titleEn: string; titleFa: string; hintEn: string; hintFa: string }
> = {
  Btn_Power: {
    titleEn: 'POWER',
    titleFa: 'دکمه پاور',
    hintEn: 'Click: Power ON / Standby',
    hintFa: 'کلیک: روشن / استندبای',
  },
  Btn_Auto: {
    titleEn: 'AUTO',
    titleFa: 'تنظیم خودکار (AUTO)',
    hintEn: 'Click: Auto-scale active signal',
    hintFa: 'کلیک: تنظیم خودکار مقیاس و تریگر',
  },
  Btn_RunStop: {
    titleEn: 'RUN / STOP',
    titleFa: 'اجرا / توقف (RUN/STOP)',
    hintEn: 'Click: Run or freeze capture',
    hintFa: 'کلیک: اجرا (سبز) / فریز (قرمز)',
  },
  Btn_Single: {
    titleEn: 'SINGLE',
    titleFa: 'تک‌شات (SINGLE)',
    hintEn: 'Click: Arm single trigger',
    hintFa: 'کلیک: ثبت تک‌شات',
  },
  Btn_Measure: {
    titleEn: 'MEASURE',
    titleFa: 'اندازه‌گیری (MEASURE)',
    hintEn: 'Click: Toggle on-screen MEASURE menu & telemetry',
    hintFa: 'کلیک: باز/بستن منوی اندازه‌گیری روی صفحه',
  },
  Btn_Cursor: {
    titleEn: 'CURSOR',
    titleFa: 'کرسر (CURSOR)',
    hintEn: 'Click: Toggle ΔT / ΔV cursors',
    hintFa: 'کلیک: نمایش/مخفی کرسرهای ΔT و ΔV',
  },
  Btn_Display: {
    titleEn: 'DISPLAY',
    titleFa: 'تنظیمات نمایش (DISPLAY)',
    hintEn: 'Click: Toggle Display menu (Vectors/Dots, Persist, Grid, BW)',
    hintFa: 'کلیک: منوی تنظیمات نمایش (وکتور/نقطه، ماندگاری، شبکه)',
  },
  Btn_Utility: {
    titleEn: 'UTILITY',
    titleFa: 'تنظیمات سریع (UTILITY)',
    hintEn: 'Click: Cycle Grid brightness / Vectors-Dots / Persistence',
    hintFa: 'کلیک: چرخش روشنایی شبکه، مد نقطه/وکتور و ماندگاری',
  },
  Btn_Default: {
    titleEn: 'DEFAULT (Factory Reset)',
    titleFa: 'بازنشانی کارخانه (DEFAULT)',
    hintEn: 'Click: Restore factory RIGOL DS1054Z settings',
    hintFa: 'کلیک: بازگشت به تنظیمات پیش‌فرض کارخانه',
  },
  Btn_Mode: {
    titleEn: 'TRIGGER MODE',
    titleFa: 'مد تریگر',
    hintEn: 'Click: Cycle AUTO / NORM & trigger channel',
    hintFa: 'کلیک: تغییر مد و کانال تریگر',
  },
  Btn_CH1: {
    titleEn: 'CH1 (Yellow)',
    titleFa: 'کانال ۱ (زرد)',
    hintEn: 'Click: Select / Toggle CH1',
    hintFa: 'کلیک: انتخاب یا روشن/خاموش کانال ۱',
  },
  Btn_CH2: {
    titleEn: 'CH2 (Cyan)',
    titleFa: 'کانال ۲ (فیروزه‌ای)',
    hintEn: 'Click: Select / Toggle CH2',
    hintFa: 'کلیک: انتخاب یا روشن/خاموش کانال ۲',
  },
  Btn_CH3: {
    titleEn: 'CH3 (Magenta)',
    titleFa: 'کانال ۳ (سرخابی)',
    hintEn: 'Click: Select / Toggle CH3',
    hintFa: 'کلیک: انتخاب یا روشن/خاموش کانال ۳',
  },
  Btn_CH4: {
    titleEn: 'CH4 (Blue)',
    titleFa: 'کانال ۴ (آبی)',
    hintEn: 'Click: Select / Toggle CH4',
    hintFa: 'کلیک: انتخاب یا روشن/خاموش کانال ۴',
  },
  Knob_Vertical_Scale: {
    titleEn: 'Vertical SCALE (V/div)',
    titleFa: 'مقیاس عمودی (V/div)',
    hintEn: 'Click Left/Right: ±1 step • Drag / Wheel • DblClick: exact',
    hintFa: 'کلیک چپ/راست: ۱ گام • درگ / اسکرول • دابل‌کلیک: دقیق',
  },
  Knob_Vertical_Position: {
    titleEn: 'Vertical POSITION',
    titleFa: 'جابجایی عمودی',
    hintEn: 'Click Left/Right: ±0.05 div • Drag / Wheel • DblClick: exact',
    hintFa: 'کلیک چپ/راست: ±0.05 div • درگ / اسکرول • دابل‌کلیک: دقیق',
  },
  Knob_Horizontal_Scale: {
    titleEn: 'Horizontal SCALE (Time/div)',
    titleFa: 'مقیاس زمان (Time/div)',
    hintEn: 'Click Left/Right: ±1 step • Drag / Wheel • DblClick: exact',
    hintFa: 'کلیک چپ/راست: ۱ گام • درگ / اسکرول • دابل‌کلیک: دقیق',
  },
  Knob_Horizontal_Position: {
    titleEn: 'Horizontal POSITION',
    titleFa: 'جابجایی افقی (Delay)',
    hintEn: 'Click Left/Right: ±0.05 div • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±0.05 div • درگ / اسکرول',
  },
  Knob_Trigger_Level: {
    titleEn: 'Trigger LEVEL',
    titleFa: 'سطح تریگر (LEVEL)',
    hintEn: 'Click Left/Right: ±0.05 div • Drag / Wheel • DblClick: exact',
    hintFa: 'کلیک چپ/راست: ±0.05 div • درگ / اسکرول • دابل‌کلیک: دقیق',
  },
  Scope_CAL_Hook_0: {
    titleEn: '1 kHz CAL (3.0 Vpp)',
    titleFa: 'پایه کالیبراسیون 1 kHz',
    hintEn: 'Click: Connect / Disconnect active probe to 1 kHz CAL',
    hintFa: 'کلیک: اتصال/قطع پراب کانال فعال به موج مربعی 1 kHz',
  },
  BNC_CH1: {
    titleEn: 'BNC CH1 Input',
    titleFa: 'ورودی BNC کانال ۱',
    hintEn: 'Click: Select CH1 probe tool',
    hintFa: 'کلیک: انتخاب ابزار پراب کانال ۱',
  },
  BNC_CH2: {
    titleEn: 'BNC CH2 Input',
    titleFa: 'ورودی BNC کانال ۲',
    hintEn: 'Click: Select CH2 probe tool',
    hintFa: 'کلیک: انتخاب ابزار پراب کانال ۲',
  },
  BNC_CH3: {
    titleEn: 'BNC CH3 Input',
    titleFa: 'ورودی BNC کانال ۳',
    hintEn: 'Click: Select CH3 probe tool',
    hintFa: 'کلیک: انتخاب ابزار پراب کانال ۳',
  },
  BNC_CH4: {
    titleEn: 'BNC CH4 Input',
    titleFa: 'ورودی BNC کانال ۴',
    hintEn: 'Click: Select CH4 probe tool',
    hintFa: 'کلیک: انتخاب ابزار پراب کانال ۴',
  },
};

function fmtVolts(v: number): string {
  if (v < 1.0) return `${Math.round(v * 1000)}mV`;
  return v >= 10 ? `${v.toFixed(1)}V` : `${v.toFixed(2)}V`;
}

function fmtTimeUs(us: number): string {
  if (us < 0.0005) return '0ns';
  if (us < 1.0) {
    const ns = us * 1000;
    const rounded = Math.round(ns);
    return Math.abs(ns - rounded) < 0.05 || ns >= 10 ? `${rounded}ns` : `${ns.toFixed(1)}ns`;
  }
  if (us >= 1_000_000) return `${(us / 1_000_000).toFixed(2)}s`;
  if (us >= 1_000) return `${(us / 1_000).toFixed(2)}ms`;
  return `${us >= 10 ? us.toFixed(0) : us.toFixed(1)}us`;
}

function fmtFreq(hz: number | null): string {
  if (hz === null || !Number.isFinite(hz) || hz <= 0) return '----';
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(2)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

function fmtVoltsMetric(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '----';
  const av = Math.abs(v);
  if (av < 1e-4) return '0.0 mV';
  if (av < 0.5) return `${(v * 1000).toFixed(1)} mV`;
  if (av < 10) return `${v.toFixed(2)} V`;
  return `${v.toFixed(1)} V`;
}

function fmtTimeSecMetric(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return '----';
  if (sec < 1e-6) return `${(sec * 1e9).toFixed(1)} ns`;
  if (sec < 1e-3) return `${(sec * 1e6).toFixed(1)} µs`;
  if (sec < 1) return `${(sec * 1e3).toFixed(2)} ms`;
  return `${sec.toFixed(2)} s`;
}

const MEASURE_LABELS: Record<RigolMeasurementId, string> = {
  vpp: 'Vpp',
  vmax: 'Vmax',
  vmin: 'Vmin',
  vamp: 'Vamp',
  vtop: 'Vtop',
  vbase: 'Vbase',
  vavg: 'Vavg',
  vrms: 'Vrms',
  freq: 'Freq',
  period: 'Period',
  duty: 'Duty+',
  negDuty: 'Duty-',
  posWidth: '+Width',
  rise: 'Rise',
  fall: 'Fall',
};

const ALL_MEASURE_ORDER: readonly RigolMeasurementId[] = [
  'vpp',
  'vmax',
  'vmin',
  'vamp',
  'vtop',
  'vbase',
  'vavg',
  'vrms',
  'freq',
  'period',
  'duty',
  'negDuty',
  'posWidth',
  'rise',
  'fall',
];

type ComputedScopeMetrics = Record<RigolMeasurementId, string>;

/**
 * Apply authentic channel coupling (DC / AC / GND) and true sample-rate-based 20 MHz 1-pole
 * analog bandwidth limit BEFORE both trigger crossing detection and 15-metric MEASURE computation.
 */
export function conditionRigolFrame(
  frame: WaveformSampleFrame,
  totalSpanS: number,
  coupling: 'DC' | 'AC' | 'GND',
  bwLimit: boolean
): WaveformSampleFrame {
  const n = frame.samplesV.length;
  const effectiveSampleRateHz = Math.max(1, (n - 1) / Math.max(totalSpanS, 1e-12));
  const out = new Float32Array(n);

  if (coupling === 'GND') {
    return {
      ...frame,
      samplesV: out,
      sampleRateHz: effectiveSampleRateHz,
      vpp: 0,
      vmax: 0,
      vmin: 0,
      vavg: 0,
      frequencyHz: null,
    };
  }

  const dcOffset = coupling === 'AC' ? frame.vavg : 0;
  for (let i = 0; i < n; i++) {
    out[i] = frame.samplesV[i] - dcOffset;
  }

  // Real 20 MHz RC low-pass filter based on actual sampling interval dt (not fixed screen pixels!)
  if (bwLimit && n >= 4) {
    const dt = totalSpanS / Math.max(1, n - 1);
    const rc = 1 / (2 * Math.PI * 20e6);
    const alpha = dt / (rc + dt);
    if (alpha < 0.995) {
      let y = out[0];
      for (let i = 1; i < n; i++) {
        y = y + alpha * (out[i] - y);
        out[i] = y;
      }
    }
  }

  let vmin = Infinity;
  let vmax = -Infinity;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = out[i];
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
    sum += v;
  }
  return {
    ...frame,
    samplesV: out,
    sampleRateHz: effectiveSampleRateHz,
    vmin: n > 0 ? vmin : 0,
    vmax: n > 0 ? vmax : 0,
    vpp: n > 0 ? vmax - vmin : 0,
    vavg: n > 0 ? sum / n : 0,
  };
}

/**
 * Real edge-crossing trigger detector with linear interpolation (rising or falling slope)
 * on post-coupling samples. Locks the crossing closest to screen center (`(n - 1) / 2`).
 */
export function findRigolTriggerCrossing(
  samples: ArrayLike<number>,
  trigLevel: number,
  trigSlope: 'rising' | 'falling'
): { triggered: boolean; crossPos: number } {
  const n = samples.length;
  const center = (n - 1) * 0.5;
  if (n < 4) return { triggered: false, crossPos: center };

  let bestPos = center;
  let bestDist = Infinity;
  let found = false;

  for (let i = 1; i < n; i++) {
    const v0 = samples[i - 1];
    const v1 = samples[i];
    const hit =
      trigSlope === 'rising'
        ? v0 < trigLevel && v1 >= trigLevel
        : v0 > trigLevel && v1 <= trigLevel;
    if (!hit) continue;
    const denom = v1 - v0;
    const frac = Math.abs(denom) > 1e-12 ? Math.max(0, Math.min(1, (trigLevel - v0) / denom)) : 0;
    const pos = i - 1 + frac;
    const dist = Math.abs(pos - center);
    if (dist < bestDist) {
      bestDist = dist;
      bestPos = pos;
      found = true;
    }
  }
  return { triggered: found, crossPos: bestPos };
}

/**
 * Compute ALL 15 authentic RIGOL DS1054Z oscilloscope measurements by delegating directly
 * to `computeRigolWaveformMeasurements` in `src/core/simulation/mnaEngine.ts` (respecting DC/AC/GND coupling & 20 MHz BW limit).
 */
function computeAllWaveformMeasurements(
  frame: WaveformSampleFrame | undefined,
  totalSpanS: number,
  coupling: 'DC' | 'AC' | 'GND',
  bwLimit = false
): ComputedScopeMetrics {
  const off: ComputedScopeMetrics = {
    vpp: 'OFF',
    vmax: 'OFF',
    vmin: 'OFF',
    vamp: 'OFF',
    vtop: 'OFF',
    vbase: 'OFF',
    vavg: 'OFF',
    vrms: 'OFF',
    freq: 'OFF',
    period: 'OFF',
    duty: 'OFF',
    negDuty: 'OFF',
    posWidth: 'OFF',
    rise: 'OFF',
    fall: 'OFF',
  };
  if (!frame || frame.samplesV.length < 4) return off;

  const coupledFrame = conditionRigolFrame(frame, totalSpanS, coupling, bwLimit);

  const m = computeRigolWaveformMeasurements(coupledFrame);
  return {
    vpp: fmtVoltsMetric(m.vpp),
    vmax: fmtVoltsMetric(m.vmax),
    vmin: fmtVoltsMetric(m.vmin),
    vamp: fmtVoltsMetric(m.vamp),
    vtop: fmtVoltsMetric(m.vtop),
    vbase: fmtVoltsMetric(m.vbase),
    vavg: fmtVoltsMetric(m.vavg),
    vrms: fmtVoltsMetric(m.vrms),
    freq: fmtFreq(m.freq),
    period: fmtTimeSecMetric(m.period),
    duty: m.duty !== null && Number.isFinite(m.duty) ? `${m.duty.toFixed(1)}%` : '----',
    negDuty: m.negDuty !== null && Number.isFinite(m.negDuty) ? `${m.negDuty.toFixed(1)}%` : '----',
    posWidth: fmtTimeSecMetric(m.posWidth),
    rise: fmtTimeSecMetric(m.rise),
    fall: fmtTimeSecMetric(m.fall),
  };
}

function drawRoundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function findNearestSeqIndex(val: number, seq: readonly number[]): number {
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < seq.length; i++) {
    const d = Math.abs(Math.log10(seq[i]) - Math.log10(Math.max(val, 1e-12)));
    if (d < bestDiff) {
      bestDiff = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface ButtonBinding {
  id: string;
  pivot: THREE.Object3D;
  mats: THREE.MeshStandardMaterial[];
  baseZ: number;
  pressAnim: number;
  flashTimer: number;
}

interface KnobBinding {
  id: string;
  pivot: THREE.Object3D;
  baseZ: number;
  curAngle: number;
  targetAngle: number;
  pressAnim: number;
  detentAccum: number;
}

interface ManagedRigol {
  id: string;
  root: THREE.Group;
  model: THREE.Group | null;
  screenMesh: THREE.Mesh | null;
  buttons: Record<string, ButtonBinding>;
  knobs: Record<string, KnobBinding>;
  interactiveMeshes: THREE.Object3D[];
  bodyMeshes: THREE.Object3D[];
  bncLocalPos: Record<RigolChannelId, THREE.Vector3>;
  calLugLocalPos: THREE.Vector3;
  worldBox: THREE.Box3;
  hoverRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  dropTime: number;
  loading: boolean;
}

export interface InteractiveHitInfo {
  instrumentId: string;
  controlId: string;
  controlType: 'knob' | 'button' | 'bnc' | 'cal-lug';
  pivot: THREE.Object3D;
}

export class RigolController {
  readonly group = new THREE.Group();

  private readonly placedGroup = new THREE.Group();
  private readonly managed = new Map<string, ManagedRigol>();

  // Ghost preview for placing RIGOL DS1054Z onto the empty bench
  private readonly ghostGroup = new THREE.Group();
  private ghostModel: THREE.Group | null = null;
  private ghostLoading = false;
  private lastGhostPos: {
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null = null;

  // Live 1280x768 IPS LCD Canvas & Three.js Texture + Offscreen Static Graticule Cache
  private readonly screenCanvas: HTMLCanvasElement;
  private readonly screenCtx: CanvasRenderingContext2D;
  private readonly staticBackdropCanvas: HTMLCanvasElement;
  private readonly staticBackdropCtx: CanvasRenderingContext2D;
  private staticBackdropKey = '';
  private utilityCycleStep = 0;
  private readonly screenTex: THREE.CanvasTexture;
  private readonly screenMat: THREE.MeshStandardMaterial;

  private signalProvider: SignalSourceProvider = defaultPhase1SignalProvider;
  private simTime = 0;
  private frozenTime = 0;
  private capturedFrames: Partial<Record<RigolChannelId, WaveformSampleFrame>> = {};
  private hasCapturedFrames = false;
  private screenAccum = 0;
  private trigOverlayTimer = 0;
  private autoSetToastTimer = 0;
  private lastAutoSetSeenAt = 0;
  private lastRigolSig = '';

  // Active DAW vertical knob drag state + camera-projected left/right click side
  private activeKnobDrag: {
    instrumentId: string;
    controlId: string;
    lastX: number;
    lastY: number;
    totalMove: number;
    dragAccum: number;
    clickSide: KnobSide;
  } | null = null;

  private envIntensity = 0.96;
  private maxAnisotropy = 16;
  private visualDirty = false;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley,
    maxAnisotropy: number,
    private readonly onGeometryReady?: () => void
  ) {
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = 'RigolController';
    this.placedGroup.name = 'PlacedRigolInstruments';
    this.group.add(this.placedGroup);

    this.ghostGroup.name = 'RigolGhost';
    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);

    // Build crisp 1280x768 RIGOL DS1054Z IPS LCD CanvasTexture (full mipmaps + 8x anisotropy -> razor-sharp at bench view!)
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 1280;
    this.screenCanvas.height = 768;
    this.screenCtx = this.screenCanvas.getContext('2d', { alpha: false })!;

    this.staticBackdropCanvas = document.createElement('canvas');
    this.staticBackdropCanvas.width = 1280;
    this.staticBackdropCanvas.height = 768;
    this.staticBackdropCtx = this.staticBackdropCanvas.getContext('2d', { alpha: false })!;

    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.flipY = false;
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.generateMipmaps = true;
    this.screenTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.screenTex.magFilter = THREE.LinearFilter;
    this.screenTex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

    this.screenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Scope_Screen_Live',
      color: 0x05070a,
      roughness: 0.14,
      metalness: 0.05,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.screenTex,
      emissiveIntensity: 1.28,
    });
    this.screenMat.userData.sharedMaterial = true;
    this.screenMat.userData.envBoost = 0.5;
    this.screenMat.userData.skipFlirOverride = true;

    scene.add(this.group);
    this.renderScopeScreen();
  }

  hasInstrument(id: string): boolean {
    return this.managed.has(id);
  }

  setSignalSourceProvider(provider: SignalSourceProvider): void {
    this.signalProvider = provider;
    this.renderScopeScreen();
  }

  getScreenCanvas(): HTMLCanvasElement {
    return this.screenCanvas;
  }

  setEnvIntensity(intensity: number): void {
    this.envIntensity = intensity;
    updateSubtreeEnvIntensity(this.placedGroup, intensity);
  }

  /** Sync placed RIGOL instruments & LED/knob state from Zustand store */
  syncFromStore(instruments: PlacedInstrument[], playDropSound = true): void {
    const rigols = instruments.filter((i) => i.catalogId === 'inst-rigol-ds1054z');
    const incomingIds = new Set(rigols.map((r) => r.id));

    for (const [id, entry] of this.managed.entries()) {
      if (!incomingIds.has(id)) {
        if (this.activeKnobDrag?.instrumentId === id) {
          this.activeKnobDrag = null;
        }
        this.placedGroup.remove(entry.root);
        if (entry.model) disposeObjectSubtree(entry.model);
        entry.hoverRing.geometry.dispose();
        (entry.hoverRing.material as THREE.Material).dispose();
        entry.contactShadow.geometry.dispose();
        (entry.contactShadow.material as THREE.Material).dispose();
        this.managed.delete(id);
      }
    }

    let addedAny = false;
    for (const inst of rigols) {
      let entry = this.managed.get(inst.id);
      if (!entry) {
        const root = new THREE.Group();
        root.name = `RIGOL_${inst.id}`;
        root.userData = { entityKind: 'instrument', entityId: inst.id };
        root.position.set(inst.x, inst.y + 0.022, inst.z);
        root.rotation.y = inst.rotationY;

        const hoverRing = new THREE.Mesh(
          new THREE.RingGeometry(0.0082, 0.0102, 28),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        hoverRing.visible = false;
        hoverRing.renderOrder = 20;
        root.add(hoverRing);

        const contactShadow = createContactShadowPlane(0.365, 0.188, 0, -0.056, 0.78);
        root.add(contactShadow);

        this.placedGroup.add(root);

        entry = {
          id: inst.id,
          root,
          model: null,
          screenMesh: null,
          buttons: {},
          knobs: {},
          interactiveMeshes: [],
          bodyMeshes: [],
          bncLocalPos: {
            1: new THREE.Vector3(0.012, 0.033, 0.0132),
            2: new THREE.Vector3(0.046, 0.033, 0.0132),
            3: new THREE.Vector3(0.08, 0.033, 0.0132),
            4: new THREE.Vector3(0.114, 0.033, 0.0132),
          },
          calLugLocalPos: new THREE.Vector3(0.1425, 0.0355, 0.0043),
          worldBox: new THREE.Box3(),
          hoverRing,
          contactShadow,
          dropTime: 0,
          loading: true,
        };
        this.refreshWorldBox(entry);
        this.managed.set(inst.id, entry);
        addedAny = true;
        void this.loadRigolGlb(entry);
      } else {
        const seatY = getInstrumentSupportSurfaceY(inst.x, inst.z);
        entry.root.position.x = inst.x;
        if (entry.dropTime >= 0.3) entry.root.position.y = seatY;
        entry.root.position.z = inst.z;
        entry.root.rotation.y = inst.rotationY;
        this.refreshWorldBox(entry);
      }
    }

    if (addedAny && playDropSound) {
      this.audio.playDovetailSnap();
    }

    this.syncHardwareFromRigolState(useStudioStore.getState().rigol);
  }

  private async loadRigolGlb(entry: ManagedRigol): Promise<void> {
    try {
      const model = await AssetLoader.loadSceneClone('/models/rigol_ds1054z.glb', {
        envIntensity: this.envIntensity,
        maxAnisotropy: this.maxAnisotropy,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
        // Only primary outer housing shells cast shadows (skip tiny buttons, pockets, BNC pins & vents!)
        castShadowFilter: (mesh) => {
          const n = mesh.name.toLowerCase();
          return (
            n.includes('shell') ||
            n.includes('chassis') ||
            n.includes('static') ||
            n.includes('bezel') ||
            n.includes('handle')
          );
        },
      });

      if (this.disposed || this.managed.get(entry.id) !== entry) {
        disposeObjectSubtree(model);
        return;
      }

      // Sync exact BNC & CAL coordinates from manifest if loaded
      const manifestAsset = AssetLoader.getManifestAssetByGlb('/models/rigol_ds1054z.glb');
      const interactiveMeta = manifestAsset?.interactiveNodes;
      const screenName = interactiveMeta?.screenMeshName ?? 'Screen_Display';
      const calNodeName = interactiveMeta?.calLug?.signalNodeName ?? 'Scope_CAL_Hook_0';

      if (interactiveMeta?.bncJackNodes) {
        for (const bnc of interactiveMeta.bncJackNodes) {
          entry.bncLocalPos[bnc.channel] = new THREE.Vector3(...bnc.plugTipPos);
        }
      }
      if (interactiveMeta?.calLug?.signalPos) {
        entry.calLugLocalPos.set(...interactiveMeta.calLug.signalPos);
      }

      // Traverse GLB hierarchy & bind Screen_Display, all 11 Pivot_Btn_*, 5 Pivot_Knob_*, BNCs & CAL lug!
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.userData.entityKind = 'instrument';
          obj.userData.entityId = entry.id;
          entry.bodyMeshes.push(obj);
        }

        if (obj.name === screenName && obj instanceof THREE.Mesh) {
          obj.material = this.screenMat;
          entry.screenMesh = obj;
        }

        // Bind backlit interactive buttons
        if (obj.name.startsWith('Pivot_Btn_')) {
          const id = obj.name.replace('Pivot_', '');
          const mats: THREE.MeshStandardMaterial[] = [];
          obj.traverse((c) => {
            if (c instanceof THREE.Mesh && c.material) {
              const rawMats = Array.isArray(c.material) ? c.material : [c.material];
              const cloned = rawMats.map((m) => {
                const cm = m.clone();
                if (cm instanceof THREE.MeshStandardMaterial) {
                  if (cm.map) cm.emissiveMap = cm.map;
                  cm.emissive = new THREE.Color(0x000000);
                  cm.emissiveIntensity = 0;
                  mats.push(cm);
                }
                return cm;
              });
              c.material = Array.isArray(c.material) ? cloned : cloned[0];
              c.userData.controlId = id;
              c.userData.controlType = 'button';
              c.userData.instrumentId = entry.id;
              c.userData.controlPivot = obj;
              entry.interactiveMeshes.push(c);
            }
          });
          if (mats.length > 0) {
            entry.buttons[id] = {
              id,
              pivot: obj,
              mats,
              baseZ: obj.position.z,
              pressAnim: 0,
              flashTimer: 0,
            };
          }
        }

        // Bind rotary encoder knobs
        if (obj.name.startsWith('Pivot_Knob_')) {
          const id = obj.name.replace('Pivot_', '');
          obj.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.userData.controlId = id;
              c.userData.controlType = 'knob';
              c.userData.instrumentId = entry.id;
              c.userData.controlPivot = obj;
              entry.interactiveMeshes.push(c);
            }
          });
          entry.knobs[id] = {
            id,
            pivot: obj,
            baseZ: obj.position.z,
            curAngle: 0,
            targetAngle: 0,
            pressAnim: 0,
            detentAccum: 0,
          };
        }

        // Bind 1 kHz CAL signal lug
        if (obj.name === calNodeName || obj.name === 'Scope_CAL_Recess') {
          obj.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.userData.controlId = 'Scope_CAL_Hook_0';
              c.userData.controlType = 'cal-lug';
              c.userData.instrumentId = entry.id;
              c.userData.controlPivot = obj;
              entry.interactiveMeshes.push(c);
            }
          });
        }

        // Bind BNC jacks for direct probe selection
        const bncMatch = /^BNC_CH([1-4])/.exec(obj.name);
        if (bncMatch) {
          const bncId = `BNC_CH${bncMatch[1]}`;
          obj.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.userData.controlId = bncId;
              c.userData.controlType = 'bnc';
              c.userData.instrumentId = entry.id;
              c.userData.controlPivot = obj;
              entry.interactiveMeshes.push(c);
            }
          });
        }
      });

      // Ensure all 4 BNC jacks & CAL lug remain clickable even when static BNC barrels are merged into chassis!
      const boundBncIds = new Set(
        entry.interactiveMeshes
          .filter((m) => m.userData.controlType === 'bnc')
          .map((m) => m.userData.controlId as string)
      );
      const hitProxyMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      });
      for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
        const bncId = `BNC_CH${ch}`;
        if (!boundBncIds.has(bncId)) {
          const proxyGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.016, 10);
          proxyGeo.rotateX(Math.PI / 2);
          const proxy = new THREE.Mesh(proxyGeo, hitProxyMat);
          const pos = entry.bncLocalPos[ch];
          proxy.position.set(pos.x, pos.y, pos.z - 0.004);
          proxy.userData = {
            controlId: bncId,
            controlType: 'bnc',
            instrumentId: entry.id,
            controlPivot: proxy,
            skipEnvUpdate: true,
          };
          model.add(proxy);
          entry.interactiveMeshes.push(proxy);
        }
      }

      entry.root.add(model);
      entry.model = model;
      entry.loading = false;
      this.refreshWorldBox(entry);

      this.syncHardwareFromRigolState(useStudioStore.getState().rigol);
      this.renderScopeScreen();
      this.onGeometryReady?.();
    } catch (err) {
      console.error('[RigolController] Failed to load rigol_ds1054z.glb:', err);
    }
  }

  /** Sync 3D LEDs & physical 3D knob angles bidirectionally with store.rigol (including Mini-HUD edits!) */
  syncHardwareFromRigolState(rigol: RigolState): void {
    const chAct = rigol.channels[rigol.activeCh];
    const vIdx = findNearestSeqIndex(chAct.vScale, RIGOL_V_SCALES);
    const tIdx = findNearestSeqIndex(rigol.timeScaleUs, RIGOL_TIME_SCALES_US);

    for (const entry of this.managed.values()) {
      // 1. Update backlit LEDs
      const setLED = (id: string, colorHex: number, intensity: number) => {
        const b = entry.buttons[id];
        if (!b) return;
        for (const m of b.mats) {
          m.emissive.setHex(colorHex);
          m.emissiveIntensity = intensity;
        }
      };

      if (!rigol.power) {
        for (const id of Object.keys(entry.buttons)) setLED(id, 0x000000, 0);
        setLED('Btn_Power', 0xff8c1a, 0.7);
      } else {
        setLED('Btn_Power', 0x22e568, 0.88);
        setLED('Btn_RunStop', rigol.running ? 0x18e058 : 0xf4221c, rigol.running ? 1.05 : 1.38);
        setLED(
          'Btn_Single',
          0xffa014,
          rigol.singleArmed ? 1.25 : entry.buttons['Btn_Single']?.flashTimer > 0 ? 1.1 : 0.08
        );
        setLED('Btn_Auto', 0x99d6ff, entry.buttons['Btn_Auto']?.flashTimer > 0 ? 1.25 : 0.1);
        setLED('Btn_Measure', 0x4da6ff, rigol.measureMenuOpen ? 1.05 : rigol.showMeasure ? 0.65 : 0.06);
        setLED('Btn_Cursor', 0x4da6ff, rigol.showCursor ? 0.85 : 0.06);
        setLED('Btn_Display', 0x4da6ff, rigol.displayMenuOpen ? 1.05 : 0.08);
        setLED(
          'Btn_Utility',
          0x4da6ff,
          entry.buttons['Btn_Utility']?.flashTimer > 0
            ? 1.15
            : rigol.persistence || rigol.displayVectors === false
              ? 0.68
              : 0.08
        );
        setLED(
          'Btn_Default',
          0xffa014,
          entry.buttons['Btn_Default']?.flashTimer > 0 ? 1.35 : 0.14
        );
        setLED(
          'Btn_Mode',
          CH_COLORS[rigol.trigCh].led,
          0.38 + (entry.buttons['Btn_Mode']?.flashTimer > 0 ? 0.7 : 0)
        );

        for (const c of [1, 2, 3, 4] as RigolChannelId[]) {
          const ch = rigol.channels[c];
          const inten = !ch.enabled ? 0.02 : c === rigol.activeCh ? 1.22 : 0.48;
          setLED(`Btn_CH${c}`, CH_COLORS[c].led, inten);
        }
      }

      // 2. Sync physical 3D knob angles directly from store state!
      if (entry.knobs.Knob_Vertical_Scale) {
        entry.knobs.Knob_Vertical_Scale.targetAngle = (vIdx - 9) * (Math.PI / 6);
      }
      if (entry.knobs.Knob_Horizontal_Scale) {
        entry.knobs.Knob_Horizontal_Scale.targetAngle = (tIdx - 14) * (Math.PI / 6);
      }
      if (entry.knobs.Knob_Vertical_Position) {
        entry.knobs.Knob_Vertical_Position.targetAngle = -chAct.offsetDivs * 0.95;
      }
      if (entry.knobs.Knob_Horizontal_Position) {
        entry.knobs.Knob_Horizontal_Position.targetAngle = -rigol.hPosDivs * 0.85;
      }
      if (entry.knobs.Knob_Trigger_Level) {
        const trigVScale = rigol.channels[rigol.trigCh].vScale || 1;
        entry.knobs.Knob_Trigger_Level.targetAngle = -(rigol.trigLevel / trigVScale) * 0.7;
      }
    }

    // Detect real hardware :AUToscale confirmation pulse (from 3D Btn_Auto OR Mini-HUD AUTO button!)
    if (rigol.lastAutoSetAt && rigol.lastAutoSetAt !== this.lastAutoSetSeenAt) {
      this.lastAutoSetSeenAt = rigol.lastAutoSetAt;
      this.autoSetToastTimer = 1.45;
      for (const entry of this.managed.values()) {
        if (entry.buttons['Btn_Auto']) {
          entry.buttons['Btn_Auto'].flashTimer = 0.55;
        }
      }
    }

    const sig = JSON.stringify(rigol);
    if (sig !== this.lastRigolSig) {
      this.lastRigolSig = sig;
      this.renderScopeScreen();
    }
  }

  /** Ghost preview when placing or moving a RIGOL DS1054Z onto the bench (cursor-tracking + hard 3D collision check!) */
  updatePlacementGhost(
    active: boolean,
    worldPos: THREE.Vector3 | null,
    rotationDeg: 0 | 90 | 180 | 270,
    excludeId?: string
  ): {
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    if (!active || !worldPos) {
      this.ghostGroup.visible = false;
      this.lastGhostPos = null;
      return null;
    }

    if (!this.ghostModel && !this.ghostLoading) {
      this.ghostLoading = true;
      void AssetLoader.loadGltf('/models/rigol_ds1054z.glb').then((gltf) => {
        if (this.disposed) return;
        this.ghostModel = createGhostFromTemplate(gltf.scene, 0x38bdf8, 0.5);
        this.ghostGroup.add(this.ghostModel);
      });
    }

    const rotY = (rotationDeg * Math.PI) / 180;
    const state = useStudioStore.getState();
    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'instrument',
        catalogId: 'inst-rigol-ds1054z',
        x: worldPos.x,
        z: worldPos.z,
        rotationY: rotY,
        excludeId,
      },
      {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      }
    );
    const valid = !collision.blocked;

    this.ghostGroup.visible = true;
    const ghostBaseY = getInstrumentSupportSurfaceY(worldPos.x, worldPos.z);
    this.ghostGroup.position.set(worldPos.x, ghostBaseY + 0.002, worldPos.z);
    this.ghostGroup.rotation.y = rotY;
    if (this.ghostModel) {
      setGhostTint(this.ghostModel, valid ? 0x38bdf8 : 0xff3b4e, valid ? 0.52 : 0.66);
    }

    this.lastGhostPos = { x: worldPos.x, z: worldPos.z, rotationY: rotY, valid, collision };
    return this.lastGhostPos;
  }

  hidePlacementGhost(): void {
    this.ghostGroup.visible = false;
    this.lastGhostPos = null;
  }

  getLastGhostPlacement(): {
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    return this.lastGhostPos;
  }

  /** Provide live world-space BNC & CAL lug positions for WireRouter3D coaxial probe cables */
  getPrimaryProbeAnchors(): RigolProbeAnchors | null {
    const first = this.managed.values().next().value as ManagedRigol | undefined;
    if (!first) return null;

    return {
      getBncWorldPosition: (ch) => {
        const local = first.bncLocalPos[ch];
        if (!local) return null;
        first.root.updateMatrixWorld(true);
        return local.clone().applyMatrix4(first.root.matrixWorld);
      },
      getBncForwardDir: () => {
        return new THREE.Vector3(0, 0, 1).applyQuaternion(first.root.quaternion).normalize();
      },
      getCalLugWorldPosition: () => {
        first.root.updateMatrixWorld(true);
        return first.calLugLocalPos.clone().applyMatrix4(first.root.matrixWorld);
      },
    };
  }

  /** Compute ideal Focus-Lock camera position & target framing the full RIGOL panel cleanly above the 2-row HUD box */
  getFocusCameraPose(instrumentId?: string): { pos: THREE.Vector3; target: THREE.Vector3 } | null {
    const entry = instrumentId
      ? this.managed.get(instrumentId)
      : (this.managed.values().next().value as ManagedRigol | undefined);
    if (!entry) return null;

    entry.root.updateMatrixWorld(true);
    // Seated so top bezel clears TopBar & bottom rubber feet sit right above the compact ~108px 2-row RIGOL HUD
    const localTarget = new THREE.Vector3(0.0, 0.080, 0.005);
    const localPos = new THREE.Vector3(0.0, 0.094, 0.498);
    return {
      pos: localPos.applyMatrix4(entry.root.matrixWorld),
      target: localTarget.applyMatrix4(entry.root.matrixWorld),
    };
  }

  /**
   * Compute 3rd Camera View ('rigol-screen'): dead-on perpendicular close-up framing ONLY
   * the 1280x768 RIGOL IPS LCD cleanly clear of TopBar & the compact 2-row RigolMiniHud.
   */
  getScreenFocusCameraPose(
    instrumentId?: string
  ): { pos: THREE.Vector3; target: THREE.Vector3 } | null {
    const entry = instrumentId
      ? this.managed.get(instrumentId)
      : (this.managed.values().next().value as ManagedRigol | undefined);
    if (!entry) return null;

    entry.root.updateMatrixWorld(true);
    const screenBounds = AssetLoader.getManifestAssetByGlb('/models/rigol_ds1054z.glb')?.interactiveNodes?.screenBounds;
    const cx = screenBounds?.center?.[0] ?? -0.06;
    const cy = screenBounds?.center?.[1] ?? 0.101;
    const cz = screenBounds?.center?.[2] ?? 0.00065;
    const screenH = screenBounds?.size?.[1] ?? 0.096;

    // 34° vertical FOV -> screen framed cleanly in the clear window between TopBar & compact 2-row RigolMiniHud
    const halfFovTan = Math.tan((34 * Math.PI) / 360);
    const dist = Math.max(0.22, screenH / 0.60 / (2 * halfFovTan));
    const localTarget = new THREE.Vector3(cx, cy - screenH * 0.055, cz);
    const localPos = new THREE.Vector3(cx, cy - screenH * 0.048, cz + dist);
    return {
      pos: localPos.applyMatrix4(entry.root.matrixWorld),
      target: localTarget.applyMatrix4(entry.root.matrixWorld),
    };
  }

  private refreshWorldBox(entry: ManagedRigol): void {
    entry.root.updateMatrixWorld(true);
    // Exact RIGOL DS1054Z local bounds from asset-manifest.json expanded slightly for BNC plugs
    const min = new THREE.Vector3(-0.162, -0.002, -0.126);
    const max = new THREE.Vector3(0.162, 0.202, 0.025);
    entry.worldBox.set(min, max).applyMatrix4(entry.root.matrixWorld);
  }

  /** Export oscilloscope chassis 3D AABBs for WireRouter3D's global cable-obstacle solver */
  getObstacleAabbs(): Aabb3[] {
    const out: Aabb3[] = [];
    for (const entry of this.managed.values()) {
      if (entry.worldBox.isEmpty()) continue;
      out.push({
        id: entry.id,
        kind: 'instrument',
        minX: entry.worldBox.min.x,
        minY: entry.worldBox.min.y,
        minZ: entry.worldBox.min.z,
        maxX: entry.worldBox.max.x,
        maxY: entry.worldBox.max.y,
        maxZ: entry.worldBox.max.z,
      });
    }
    return out;
  }

  getBodyRaycastTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      for (const m of entry.bodyMeshes) out.push(m);
    }
    return out;
  }

  /** Broadphase Box3-culled LCD screen raycast for 1-click zoom onto RIGOL display after initial focus */
  raycastScreenId(raycaster: THREE.Raycaster): string | null {
    if (this.managed.size === 0) return null;
    for (const entry of this.managed.values()) {
      if (!entry.screenMesh) continue;
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      const hits = raycaster.intersectObject(entry.screenMesh, false);
      if (hits.length > 0) return entry.id;
    }
    return null;
  }

  /** Broadphase Box3-culled body raycast (zero triangle testing when cursor isn't over RIGOL!) */
  raycastBodyId(raycaster: THREE.Raycaster): string | null {
    if (this.managed.size === 0) return null;
    for (const entry of this.managed.values()) {
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      if (entry.bodyMeshes.length === 0) continue;
      const hits = raycaster.intersectObjects(entry.bodyMeshes, false);
      if (hits.length > 0) return entry.id;
    }
    return null;
  }

  /** Broadphase Box3-culled raycast across interactive knobs, buttons, BNC jacks & CAL lug */
  raycastInteractive(raycaster: THREE.Raycaster): InteractiveHitInfo | null {
    if (this.managed.size === 0) return null;
    const candidateMeshes: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      for (const m of entry.interactiveMeshes) candidateMeshes.push(m);
    }
    if (candidateMeshes.length === 0) return null;

    const hits = raycaster.intersectObjects(candidateMeshes, false);
    if (hits.length === 0) return null;
    const u = hits[0].object.userData;
    if (!u.controlId || !u.controlType || !u.instrumentId) return null;
    return {
      instrumentId: u.instrumentId as string,
      controlId: u.controlId as string,
      controlType: u.controlType as InteractiveHitInfo['controlType'],
      pivot: u.controlPivot as THREE.Object3D,
    };
  }

  /** Position crisp 3D hover highlight ring on the hovered knob/button/CAL lug and build side-aware hover overlay info */
  setHoveredControl(
    hit: InteractiveHitInfo | null,
    clientX: number,
    clientY: number,
    pointerNdcX?: number,
    camera?: THREE.Camera | null
  ): RigolHoverOverlay | null {
    for (const entry of this.managed.values()) {
      entry.hoverRing.visible = false;
    }
    if (!hit) return null;

    const entry = this.managed.get(hit.instrumentId);
    if (entry) {
      entry.root.updateMatrixWorld(true);
      let localPos = new THREE.Vector3();
      if (hit.controlId === 'Scope_CAL_Hook_0') {
        localPos.copy(entry.calLugLocalPos);
        localPos.z += 0.004;
        entry.hoverRing.scale.setScalar(0.85);
      } else if (hit.controlType === 'bnc') {
        const ch = Number(hit.controlId.replace('BNC_CH', '')) as RigolChannelId;
        localPos.copy(entry.bncLocalPos[ch] ?? new THREE.Vector3());
        localPos.z += 0.002;
        entry.hoverRing.scale.setScalar(1.1);
      } else {
        const worldPos = new THREE.Vector3();
        hit.pivot.getWorldPosition(worldPos);
        localPos = entry.root.worldToLocal(worldPos);
        localPos.z += hit.controlType === 'knob' ? 0.0155 : 0.0055;
        entry.hoverRing.scale.setScalar(hit.controlType === 'knob' ? 1.25 : 0.88);
      }
      entry.hoverRing.position.copy(localPos);
      entry.hoverRing.visible = true;
    }

    const meta = CONTROL_LABELS[hit.controlId] ?? {
      titleEn: hit.controlId,
      titleFa: hit.controlId,
      hintEn: '',
      hintFa: '',
    };

    let hintEn = meta.hintEn;
    let hintFa = meta.hintFa;

    if (hit.controlType === 'knob' && camera && pointerNdcX !== undefined) {
      const side = classifyKnobSide(hit.pivot, pointerNdcX, camera);
      const rigol = useStudioStore.getState().rigol;
      if (hit.controlId === 'Knob_Vertical_Scale') {
        const h = formatKnobSideHint(
          side,
          '−1 step (coarser V/div)',
          '+1 step (finer V/div)',
          '۱ گام درشت‌تر (V/div)',
          '۱ گام ریزتر (V/div)',
          'DblClick: exact',
          'دابل‌کلیک: عدد دقیق'
        );
        hintEn = h.hintEn;
        hintFa = h.hintFa;
      } else if (hit.controlId === 'Knob_Horizontal_Scale') {
        const h = formatKnobSideHint(
          side,
          '−1 step (slower T/div)',
          '+1 step (faster T/div)',
          '۱ گام کندتر (Time/div)',
          '۱ گام سریع‌تر (Time/div)',
          'DblClick: exact',
          'دابل‌کلیک: عدد دقیق'
        );
        hintEn = h.hintEn;
        hintFa = h.hintFa;
      } else if (hit.controlId === 'Knob_Vertical_Position') {
        const h = formatKnobSideHint(
          side,
          '−0.05 div',
          '+0.05 div',
          '−0.05 div',
          '+0.05 div',
          'DblClick: exact',
          'دابل‌کلیک: عدد دقیق'
        );
        hintEn = h.hintEn;
        hintFa = h.hintFa;
      } else if (hit.controlId === 'Knob_Horizontal_Position') {
        const h = formatKnobSideHint(side, '−0.05 div', '+0.05 div');
        hintEn = h.hintEn;
        hintFa = h.hintFa;
      } else if (hit.controlId === 'Knob_Trigger_Level') {
        const trigVScale = rigol.channels[rigol.trigCh]?.vScale || 1;
        const stepStr = fmtVoltsMetric(0.05 * trigVScale);
        const h = formatKnobSideHint(
          side,
          `−${stepStr}`,
          `+${stepStr}`,
          `−${stepStr}`,
          `+${stepStr}`,
          'DblClick: exact',
          'دابل‌کلیک: عدد دقیق'
        );
        hintEn = h.hintEn;
        hintFa = h.hintFa;
      }
    }

    return {
      instrumentId: hit.instrumentId,
      controlId: hit.controlId,
      controlType: hit.controlType,
      titleEn: meta.titleEn,
      titleFa: meta.titleFa,
      hintEn,
      hintFa,
      clientX,
      clientY,
    };
  }

  /** Handle click on a button, BNC jack, or 1 kHz CAL lug */
  handleControlClick(hit: InteractiveHitInfo): void {
    const store = useStudioStore.getState();
    const entry = this.managed.get(hit.instrumentId);

    if (hit.controlType === 'cal-lug') {
      const ch =
        store.activeTool === 'probe' ? store.probeChannelToConnect : store.rigol.activeCh;
      store.toggleRigolCalProbe(ch);
      this.audio.playWirePlug();
      return;
    }

    if (hit.controlType === 'bnc') {
      const ch = Number(hit.controlId.replace('BNC_CH', '')) as RigolChannelId;
      store.setRigolActiveChannel(ch);
      store.setProbeChannelToConnect(ch);
      store.setActiveTool('probe');
      this.audio.playButtonClick('button');
      return;
    }

    if (hit.controlType !== 'button') return;

    const btn = entry?.buttons[hit.controlId];
    if (btn) btn.pressAnim = 1.0;

    if (hit.controlId === 'Btn_Power') {
      this.audio.playButtonClick('power');
      store.toggleRigolPower();
      return;
    }

    this.audio.playButtonClick('button');
    if (!store.rigol.power) return;

    if (hit.controlId === 'Btn_RunStop') {
      if (store.rigol.running) this.frozenTime = this.simTime;
      store.toggleRigolRunStop();
    } else if (hit.controlId === 'Btn_Auto') {
      if (btn) btn.flashTimer = 0.45;
      store.triggerRigolAuto();
    } else if (hit.controlId === 'Btn_Single') {
      if (btn) btn.flashTimer = 0.45;
      store.triggerRigolSingle();
    } else if (hit.controlId === 'Btn_Measure') {
      store.toggleRigolMeasureMenu();
    } else if (hit.controlId === 'Btn_Cursor') {
      store.toggleRigolCursor();
    } else if (hit.controlId === 'Btn_Display') {
      store.toggleRigolDisplayMenu();
    } else if (hit.controlId === 'Btn_Utility') {
      if (btn) btn.flashTimer = 0.42;
      this.utilityCycleStep = (this.utilityCycleStep + 1) % 4;
      if (this.utilityCycleStep === 1) {
        store.setRigolGridBrightness(0.95);
      } else if (this.utilityCycleStep === 2) {
        store.toggleRigolDisplayVectors();
      } else if (this.utilityCycleStep === 3) {
        store.toggleRigolPersistence();
      } else {
        store.setRigolGridBrightness(0.65);
        if (store.rigol.displayVectors === false) store.toggleRigolDisplayVectors();
        if (store.rigol.persistence) store.toggleRigolPersistence();
      }
    } else if (hit.controlId === 'Btn_Default') {
      if (btn) btn.flashTimer = 0.55;
      this.utilityCycleStep = 0;
      store.resetRigolDefaults();
    } else if (hit.controlId === 'Btn_Mode') {
      if (btn) btn.flashTimer = 0.35;
      if (store.rigol.trigMode === 'AUTO') {
        store.setRigolTrigMode('NORMAL');
      } else {
        store.setRigolTrigMode('AUTO');
        store.setRigolTrigChannel(((store.rigol.trigCh % 4) + 1) as RigolChannelId);
      }
      this.trigOverlayTimer = 1.6;
    } else if (hit.controlId.startsWith('Btn_CH')) {
      const ch = Number(hit.controlId.replace('Btn_CH', '')) as RigolChannelId;
      const chState = store.rigol.channels[ch];
      if (!chState.enabled) {
        store.toggleRigolChannel(ch);
      } else if (store.rigol.activeCh !== ch) {
        store.setRigolActiveChannel(ch);
      } else {
        store.toggleRigolChannel(ch);
      }
    }
  }

  /** Mouse wheel over a RIGOL knob: steps calibrated 1-2-5 detents without zooming OrbitControls! */
  handleKnobWheel(hit: InteractiveHitInfo, deltaY: number): boolean {
    if (hit.controlType !== 'knob') return false;
    const dir = deltaY < 0 ? 1 : -1; // Scroll up = CW (+)
    this.applyKnobDelta(hit.instrumentId, hit.controlId, dir, true);
    return true;
  }

  /** Double-click a knob -> open exact numeric input inside the synced DAW Mini-HUD! */
  handleKnobDoubleClick(hit: InteractiveHitInfo): boolean {
    if (hit.controlType !== 'knob') return false;
    const store = useStudioStore.getState();
    const activeCh = store.rigol.activeCh;

    if (hit.controlId === 'Knob_Vertical_Scale') {
      store.requestRigolExactEdit({ field: 'vScale', channel: activeCh });
    } else if (hit.controlId === 'Knob_Horizontal_Scale') {
      store.requestRigolExactEdit({ field: 'timeScaleUs' });
    } else if (hit.controlId === 'Knob_Trigger_Level') {
      store.requestRigolExactEdit({ field: 'trigLevel', channel: store.rigol.trigCh });
    } else if (hit.controlId === 'Knob_Vertical_Position') {
      store.requestRigolExactEdit({ field: 'offsetDivs', channel: activeCh });
    } else {
      store.requestRigolExactEdit({ field: 'timeScaleUs' });
    }
    this.audio.playButtonClick('button');
    return true;
  }

  beginKnobDrag(
    hit: InteractiveHitInfo,
    clientX: number,
    clientY: number,
    clickSide: KnobSide = 1
  ): boolean {
    if (hit.controlType !== 'knob') return false;
    this.activeKnobDrag = {
      instrumentId: hit.instrumentId,
      controlId: hit.controlId,
      lastX: clientX,
      lastY: clientY,
      totalMove: 0,
      dragAccum: 0,
      clickSide,
    };
    return true;
  }

  /** DAW-style vertical drag up/down (up = CW / increase, down = CCW / decrease) */
  moveKnobDrag(clientX: number, clientY: number): boolean {
    if (!this.activeKnobDrag) return false;
    const dx = clientX - this.activeKnobDrag.lastX;
    const dy = clientY - this.activeKnobDrag.lastY;
    this.activeKnobDrag.lastX = clientX;
    this.activeKnobDrag.lastY = clientY;
    this.activeKnobDrag.totalMove += Math.hypot(dx, dy);

    // Primary DAW axis is vertical up/down (-dy), plus gentle horizontal assistance (+dx * 0.35)
    const rawDelta = -dy + dx * 0.35;
    const isStepped =
      this.activeKnobDrag.controlId === 'Knob_Vertical_Scale' ||
      this.activeKnobDrag.controlId === 'Knob_Horizontal_Scale';

    if (isStepped) {
      this.activeKnobDrag.dragAccum += rawDelta;
      const pxPerStep = 22;
      while (Math.abs(this.activeKnobDrag.dragAccum) >= pxPerStep) {
        const dir = Math.sign(this.activeKnobDrag.dragAccum);
        this.activeKnobDrag.dragAccum -= dir * pxPerStep;
        this.applyKnobDelta(
          this.activeKnobDrag.instrumentId,
          this.activeKnobDrag.controlId,
          dir,
          true
        );
      }
    } else {
      this.applyKnobDelta(
        this.activeKnobDrag.instrumentId,
        this.activeKnobDrag.controlId,
        rawDelta * 0.014,
        false
      );
    }
    return true;
  }

  endKnobDrag(): boolean {
    if (!this.activeKnobDrag) return false;
    const { instrumentId, controlId, totalMove, clickSide } = this.activeKnobDrag;
    this.activeKnobDrag = null;

    // Short click (< 5 px drag) = Universal left/right half atomic click-step!
    if (totalMove < 5) {
      this.stepClickKnob(instrumentId, controlId, clickSide);
    }
    return true;
  }

  isDraggingKnob(): boolean {
    return this.activeKnobDrag !== null;
  }

  private applyKnobDelta(
    instrumentId: string,
    knobId: string,
    amount: number,
    isStepClick: boolean
  ): void {
    const store = useStudioStore.getState();
    const rigol = store.rigol;
    const entry = this.managed.get(instrumentId);
    const knob = entry?.knobs[knobId];

    if (isStepClick) {
      this.audio.playDetentTick();
    } else if (knob) {
      knob.detentAccum += Math.abs(amount);
      if (knob.detentAccum >= 0.35) {
        knob.detentAccum = 0;
        this.audio.playDetentTick();
      }
    }

    if (!rigol.power) return;

    const dir = Math.sign(amount) as 1 | -1 | 0;
    if (dir === 0) return;
    if (knobId === 'Knob_Vertical_Scale') {
      // CW (+) = zoom in (smaller V/div), CCW (-) = zoom out (larger V/div)
      store.stepRigolChannelVScale(rigol.activeCh, -dir);
    } else if (knobId === 'Knob_Horizontal_Scale') {
      // CW (+) = zoom in (faster time/div), CCW (-) = zoom out (slower time/div)
      store.stepRigolTimeScale(-dir);
    } else if (knobId === 'Knob_Vertical_Position') {
      if (isStepClick) {
        store.stepRigolChannelOffset(rigol.activeCh, dir);
      } else {
        const ch = rigol.channels[rigol.activeCh];
        store.setRigolChannelOffset(rigol.activeCh, ch.offsetDivs + amount * 1.4);
      }
    } else if (knobId === 'Knob_Horizontal_Position') {
      if (isStepClick) {
        store.stepRigolHPos(dir);
      } else {
        store.setRigolHPos(rigol.hPosDivs + amount * 1.6);
      }
    } else if (knobId === 'Knob_Trigger_Level') {
      if (isStepClick) {
        store.stepRigolTrigLevel(dir);
      } else {
        const trigVScale = rigol.channels[rigol.trigCh].vScale || 1;
        store.setRigolTrigLevel(rigol.trigLevel + amount * 0.8 * trigVScale);
      }
      this.trigOverlayTimer = 1.6;
    }
  }

  /** Universal Left-Half (-1) / Right-Half (+1) short click-step by 1 smallest atomic unit */
  private stepClickKnob(instrumentId: string, knobId: string, side: KnobSide): void {
    const entry = this.managed.get(instrumentId);
    const knob = entry?.knobs[knobId];
    if (knob) {
      knob.pressAnim = 1.0;
      knob.targetAngle -= side * 0.18;
    }
    this.audio.playDetentTick();

    const store = useStudioStore.getState();
    const rigol = store.rigol;
    if (!rigol.power) return;

    if (knobId === 'Knob_Vertical_Scale') {
      store.stepRigolChannelVScale(rigol.activeCh, -side);
    } else if (knobId === 'Knob_Horizontal_Scale') {
      store.stepRigolTimeScale(-side);
    } else if (knobId === 'Knob_Vertical_Position') {
      store.stepRigolChannelOffset(rigol.activeCh, side);
    } else if (knobId === 'Knob_Horizontal_Position') {
      store.stepRigolHPos(side);
    } else if (knobId === 'Knob_Trigger_Level') {
      store.stepRigolTrigLevel(side);
      this.trigOverlayTimer = 1.6;
    }
  }

  /** Pre-render static IPS LCD chrome + 12x8 dotted graticule once onto offscreen cache */
  private ensureStaticBackdrop(showMeasure: boolean, gridBrightness: number): void {
    const gb = THREE.MathUtils.clamp(gridBrightness, 0.15, 1.0);
    const key = `${showMeasure ? 1 : 0}|${gb.toFixed(2)}`;
    if (this.staticBackdropKey === key) return;
    this.staticBackdropKey = key;

    const ctx = this.staticBackdropCtx;
    const W = this.staticBackdropCanvas.width;
    const H = this.staticBackdropCanvas.height;
    const cols = 12;
    const rows = 8;

    // Deep charcoal IPS LCD backdrop
    ctx.fillStyle = '#080b10';
    ctx.fillRect(0, 0, W, H);

    // Top Status Bar static chrome (taller 58px high-contrast header for bench readability!)
    ctx.fillStyle = '#111824';
    ctx.fillRect(0, 0, W, 58);
    ctx.strokeStyle = '#3b4c63';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 58);
    ctx.lineTo(W, 58);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px "Segoe UI", sans-serif';
    ctx.fillText('RIGOL', 16, 40);

    ctx.fillStyle = '#9bb4ce';
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText('1.00GSa/s', 428, 38);

    // Memory bar frame + trigger center triangle
    ctx.fillStyle = '#0e1622';
    ctx.strokeStyle = '#5a6e86';
    ctx.lineWidth = 1.8;
    ctx.fillRect(574, 15, 192, 26);
    ctx.strokeRect(574, 15, 192, 26);
    ctx.fillStyle = '#ff911e';
    ctx.beginPath();
    ctx.moveTo(670, 14);
    ctx.lineTo(662, 4);
    ctx.lineTo(678, 4);
    ctx.closePath();
    ctx.fill();

    // Graticule Plot Bounds (slightly wider MEASURE sidebar on right for larger bench-legible digits!)
    const gx0 = 48;
    const gy0 = 68;
    const gx1 = showMeasure ? 1018 : W - 26;
    const gy1 = 692;
    const gw = gx1 - gx0;
    const gh = gy1 - gy0;

    ctx.fillStyle = '#04070b';
    ctx.fillRect(gx0, gy0, gw, gh);
    ctx.strokeStyle = `rgba(116, 148, 184, ${(0.35 + gb * 0.55).toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(gx0, gy0, gw, gh);

    const gridLineCol = `rgba(92, 128, 168, ${(0.14 + gb * 0.42).toFixed(2)})`;
    const midLineCol = `rgba(128, 164, 204, ${(0.28 + gb * 0.52).toFixed(2)})`;
    const tickCol = `rgba(148, 184, 224, ${(0.34 + gb * 0.54).toFixed(2)})`;

    for (let c = 1; c < cols; c++) {
      const x = gx0 + (c * gw) / cols;
      const isMid = c === cols / 2;
      ctx.strokeStyle = isMid ? midLineCol : gridLineCol;
      ctx.lineWidth = isMid ? 1.3 : 1;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(x, gy0);
      ctx.lineTo(x, gy1);
      ctx.stroke();
      ctx.setLineDash([]);
      if (isMid) {
        ctx.strokeStyle = tickCol;
        ctx.beginPath();
        for (let t = 0; t <= rows * 5; t++) {
          const ty = gy0 + (t * gh) / (rows * 5);
          ctx.moveTo(x - 4, ty);
          ctx.lineTo(x + 4, ty);
        }
        ctx.stroke();
      }
    }
    for (let r = 1; r < rows; r++) {
      const y = gy0 + (r * gh) / rows;
      const isMid = r === rows / 2;
      ctx.strokeStyle = isMid ? midLineCol : gridLineCol;
      ctx.lineWidth = isMid ? 1.3 : 1;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(gx0, y);
      ctx.lineTo(gx1, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (isMid) {
        ctx.strokeStyle = tickCol;
        ctx.beginPath();
        for (let t = 0; t <= cols * 5; t++) {
          const tx = gx0 + (t * gw) / (cols * 5);
          ctx.moveTo(tx, y - 4);
          ctx.lineTo(tx, y + 4);
        }
        ctx.stroke();
      }
    }

    // Measure sidebar static frame
    if (showMeasure) {
      const sx0 = 1034;
      const sw = W - sx0 - 10;
      ctx.fillStyle = '#0c111a';
      ctx.strokeStyle = '#334459';
      ctx.lineWidth = 1.8;
      ctx.fillRect(sx0, gy0, sw, gh);
      ctx.strokeRect(sx0, gy0, sw, gh);
      ctx.fillStyle = '#1b2738';
      ctx.fillRect(sx0, gy0, sw, 40);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 21px "Segoe UI", sans-serif';
      ctx.fillText('MEASURE', sx0 + 14, gy0 + 28);
    }

    // Bottom Channel Status Footer static chrome
    ctx.fillStyle = '#0f141e';
    ctx.fillRect(0, 702, W, H - 702);
    ctx.strokeStyle = '#38485e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 702);
    ctx.lineTo(W, 702);
    ctx.stroke();
  }

  /** Render live 1280x768 IPS LCD waveform screen driven strictly by SignalSourceProvider */
  renderScopeScreen(): void {
    const ctx = this.screenCtx;
    const W = this.screenCanvas.width;
    const H = this.screenCanvas.height;
    const state = useStudioStore.getState();
    const rigol = state.rigol;

    if (!rigol.power) {
      ctx.fillStyle = '#06080c';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.font = '600 26px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STANDBY  —  Press POWER', W / 2, H / 2);
      ctx.textAlign = 'left';
      this.screenTex.needsUpdate = true;
      this.visualDirty = true;
      return;
    }

    const showRightSidebar = Boolean(rigol.showMeasure || rigol.displayMenuOpen || rigol.measureMenuOpen);
    const gridBrightness = rigol.gridBrightness ?? 0.65;
    const isVectors = rigol.displayVectors !== false;
    const isPersist = Boolean(rigol.persistence);
    const isBwLimit = Boolean(rigol.bwLimit);

    // Blit pre-rendered static graticule + chrome in 1 fast GPU/Canvas2D copy!
    this.ensureStaticBackdrop(showRightSidebar, gridBrightness);
    ctx.drawImage(this.staticBackdropCanvas, 0, 0);

    const cols = 12;
    const rows = 8;
    const totalSpanS = (rigol.timeScaleUs * 1e-6) * cols;
    const timeNow = rigol.running ? this.simTime : this.frozenTime;
    const nPts = 380;

    // Sample all enabled channels PLUS rigol.trigCh (even if trigCh display is OFF!) when running;
    // when STOPped, preserve the captured snapshot so bench changes never wipe a frozen trace!
    const sampleLiveFrames = (): Partial<Record<RigolChannelId, WaveformSampleFrame>> => {
      const sampled: Partial<Record<RigolChannelId, WaveformSampleFrame>> = {};
      for (const chNum of [1, 2, 3, 4] as RigolChannelId[]) {
        const ch = rigol.channels[chNum];
        if (!ch.enabled && chNum !== rigol.trigCh) continue;
        let netId: string | null = null;
        if (ch.probeTarget?.kind === 'hole') {
          const hKey = makeHoleKey(ch.probeTarget.boardId, ch.probeTarget.holeId);
          netId = state.netlist.holeToNet[hKey] ?? null;
        } else if (ch.probeTarget?.kind === 'cal-lug') {
          netId = 'CAL_1KHZ';
        }
        sampled[chNum] = this.signalProvider.sampleChannel(
          chNum,
          ch.probeTarget,
          totalSpanS,
          nPts,
          timeNow,
          netId
        );
      }
      return sampled;
    };

    let frames: Partial<Record<RigolChannelId, WaveformSampleFrame>>;
    let effectiveRunning = rigol.running;
    let effectiveSingleArmed = rigol.singleArmed;
    let trigLocked = false;
    let trigCrossPos = (nPts - 1) * 0.5;
    let suppressDisplayWait = false;

    if (rigol.running) {
      const liveFrames = sampleLiveFrames();
      const rawTrigFrame = liveFrames[rigol.trigCh];
      const trigChCfg = rigol.channels[rigol.trigCh];
      const condTrig = rawTrigFrame
        ? conditionRigolFrame(rawTrigFrame, totalSpanS, trigChCfg.coupling, isBwLimit)
        : null;
      const trigEval =
        condTrig && condTrig.vpp > 0.02
          ? findRigolTriggerCrossing(condTrig.samplesV, rigol.trigLevel, rigol.trigSlope)
          : { triggered: false, crossPos: (nPts - 1) * 0.5 };
      trigLocked = trigEval.triggered;
      trigCrossPos = trigEval.crossPos;

      if (rigol.singleArmed) {
        if (trigLocked) {
          this.capturedFrames = liveFrames;
          this.hasCapturedFrames = true;
          this.frozenTime = this.simTime;
          frames = liveFrames;
          effectiveRunning = false;
          effectiveSingleArmed = false;
          // Latch STOP cleanly in store upon first valid SINGLE trigger capture!
          useStudioStore.setState((s) => ({
            rigol: { ...s.rigol, running: false, singleArmed: false },
          }));
        } else {
          // Remain armed in WAIT holding previous capture (or blank if none)
          frames = this.hasCapturedFrames ? this.capturedFrames : {};
          suppressDisplayWait = !this.hasCapturedFrames;
        }
      } else if (rigol.trigMode === 'NORMAL') {
        if (trigLocked) {
          this.capturedFrames = liveFrames;
          this.hasCapturedFrames = true;
          frames = liveFrames;
        } else {
          // NORMAL hold: keep last triggered frame without free-running roll!
          frames = this.hasCapturedFrames ? this.capturedFrames : {};
          suppressDisplayWait = !this.hasCapturedFrames;
        }
      } else {
        // AUTO mode: always display & refresh snapshot
        this.capturedFrames = liveFrames;
        this.hasCapturedFrames = true;
        frames = liveFrames;
      }
    } else {
      // STOP mode: render frozen snapshot (capture once only if never captured yet)
      if (!this.hasCapturedFrames) {
        this.capturedFrames = sampleLiveFrames();
        this.hasCapturedFrames = true;
      }
      frames = this.capturedFrames;
      const rawTrigFrame = frames[rigol.trigCh];
      const trigChCfg = rigol.channels[rigol.trigCh];
      if (rawTrigFrame) {
        const condTrig = conditionRigolFrame(rawTrigFrame, totalSpanS, trigChCfg.coupling, isBwLimit);
        const trigEval =
          condTrig.vpp > 0.02
            ? findRigolTriggerCrossing(condTrig.samplesV, rigol.trigLevel, rigol.trigSlope)
            : { triggered: false, crossPos: (nPts - 1) * 0.5 };
        trigLocked = trigEval.triggered;
        trigCrossPos = trigEval.crossPos;
      }
    }

    // --- Dynamic Top Bar Elements ---
    let stLabel = "T'D";
    let stBg = '#168238';
    if (!effectiveRunning) {
      stLabel = 'STOP';
      stBg = '#c62828';
    } else if (effectiveSingleArmed) {
      stLabel = 'WAIT';
      stBg = '#d97706';
    } else if (!trigLocked) {
      stLabel = rigol.trigMode === 'NORMAL' ? 'WAIT' : 'AUTO';
      stBg = '#b45309';
    }

    ctx.fillStyle = stBg;
    drawRoundedRect(ctx, 128, 10, 92, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(stLabel, 174, 37);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 26px Consolas, monospace';
    ctx.fillText(`H ${fmtTimeUs(rigol.timeScaleUs)}`, 236, 38);

    // Memory bar active fill
    const barW = Math.max(22, Math.min(156, 66 / Math.sqrt(Math.max(rigol.timeScaleUs / 100, 0.05))));
    const barX = 574 + 96 - barW / 2 - THREE.MathUtils.clamp(rigol.hPosDivs * 11, -72, 72);
    ctx.fillStyle = '#3888db';
    ctx.fillRect(barX, 17, barW, 22);

    const delayUs = rigol.hPosDivs * rigol.timeScaleUs;
    ctx.fillStyle = '#e2eef8';
    ctx.font = 'bold 23px Consolas, monospace';
    ctx.fillText(`D ${delayUs >= 0 ? '+' : '-'}${fmtTimeUs(Math.abs(delayUs))}`, 784, 37);

    // Trigger badge
    const trigCol = CH_COLORS[rigol.trigCh].hex;
    ctx.fillStyle = trigCol;
    drawRoundedRect(ctx, 1020, 10, 38, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#080b10';
    ctx.font = 'bold 25px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(rigol.trigCh), 1039, 37);
    ctx.textAlign = 'left';
    ctx.fillStyle = trigCol;
    ctx.font = 'bold 25px Consolas, monospace';
    ctx.fillText(
      `T ${rigol.trigLevel >= 0 ? '+' : ''}${rigol.trigLevel.toFixed(2)}V`,
      1068,
      38
    );

    const gx0 = 48;
    const gy0 = 68;
    const gx1 = showRightSidebar ? 1018 : W - 26;
    const gy1 = 692;
    const gw = gx1 - gx0;
    const gh = gy1 - gy0;

    // --- Live Waveform Traces inside clipped graticule ---
    ctx.save();
    ctx.beginPath();
    ctx.rect(gx0 + 1, gy0 + 1, gw - 2, gh - 2);
    ctx.clip();

    const divPxY = gh / rows;
    const centerY = gy0 + gh * 0.5;

    for (const chNum of [1, 2, 3, 4] as RigolChannelId[]) {
      const ch = rigol.channels[chNum];
      const rawFrame = frames[chNum];
      if (!ch.enabled || !rawFrame || suppressDisplayWait) continue;

      const condFrame = conditionRigolFrame(rawFrame, totalSpanS, ch.coupling, isBwLimit);
      const col = CH_COLORS[chNum];
      const vPerDiv = Math.max(ch.vScale, 1e-4);
      const yZero = centerY - ch.offsetDivs * divPxY;
      const samples = condFrame.samplesV;
      const len = samples.length;

      // Exact edge-locked horizontal trigger shift + user H-delay (no fake half-cycle flip & no wrap corruption!)
      const delayFrac = rigol.hPosDivs / cols;
      const cyclesOnScreen = condFrame.frequencyHz ? totalSpanS * condFrame.frequencyHz : 0;
      const cycleSamples = cyclesOnScreen > 0.01 ? len / cyclesOnScreen : 0;
      const trigAlignShift = trigLocked ? (len - 1) * 0.5 - trigCrossPos : 0;
      const rollSamples =
        effectiveRunning && rigol.trigMode === 'AUTO' && !trigLocked && condFrame.connected && cycleSamples >= 4
          ? ((timeNow * 1.4) % 1) * cycleSamples
          : 0;
      const delaySamples = delayFrac * len;
      const totalShift = trigAlignShift + delaySamples + rollSamples;

      const sampleVoltageAt = (i: number, extraShift = 0): number => {
        let sPos = i - totalShift - extraShift;
        if (cycleSamples >= 4 && cycleSamples <= len) {
          // Periodic signal with >= 1 full cycle captured: seamless cyclic phase lookup
          sPos = ((sPos % cycleSamples) + cycleSamples) % cycleSamples;
          if (sPos > len - 1) sPos = len - 1;
        } else {
          // Partial cycle or non-periodic wave: clamp cleanly without bogus wrap-around seam!
          sPos = Math.max(0, Math.min(len - 1, sPos));
        }
        const i0 = Math.max(0, Math.min(len - 2, Math.floor(sPos)));
        const frac = Math.max(0, Math.min(1, sPos - i0));
        return samples[i0] * (1 - frac) + samples[i0 + 1] * frac;
      };

      const drawTrace = (width: number, strokeStyle: string, extraShift = 0) => {
        if (!isVectors) {
          ctx.fillStyle = strokeStyle;
          const dotSz = Math.max(2.6, width * 0.95);
          const half = dotSz * 0.5;
          for (let i = 0; i < len; i += 2) {
            const x = gx0 + (i / (len - 1)) * gw;
            const y = yZero - (sampleVoltageAt(i, extraShift) / vPerDiv) * divPxY;
            ctx.fillRect(x - half, y - half, dotSz, dotSz);
          }
          return;
        }

        ctx.beginPath();
        let started = false;
        for (let i = 0; i < len; i++) {
          const x = gx0 + (i / (len - 1)) * gw;
          const y = yZero - (sampleVoltageAt(i, extraShift) / vPerDiv) * divPxY;
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.stroke();
      };

      // Phosphor persistence afterglow trails when Persistence is ON
      if (isPersist) {
        drawTrace(isVectors ? 10.5 : 4.2, col.glow, 4);
        drawTrace(isVectors ? 8.2 : 3.6, col.glow, -3);
      }
      drawTrace(7.8, col.glow);
      drawTrace(chNum === rigol.activeCh ? 3.5 : 2.6, col.hex);
    }

    if (isPersist || !isVectors || isBwLimit) {
      const tags: string[] = [];
      if (!isVectors) tags.push('DOTS');
      if (isPersist) tags.push('PERSIST');
      if (isBwLimit) tags.push('20MHz BW');
      ctx.fillStyle = 'rgba(10, 15, 24, 0.84)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      const badgeW = tags.join(' · ').length * 11.2 + 24;
      drawRoundedRect(ctx, gx1 - badgeW - 12, gy0 + 10, badgeW, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 16px Consolas, monospace';
      ctx.fillText(tags.join(' · '), gx1 - badgeW, gy0 + 30);
    }

    // Trigger level dashed line
    const trigChState = rigol.channels[rigol.trigCh];
    const trigVDiv = Math.max(trigChState.vScale, 1e-4);
    const trigY = centerY - (trigChState.offsetDivs + rigol.trigLevel / trigVDiv) * divPxY;
    if (trigY >= gy0 && trigY <= gy1) {
      ctx.strokeStyle =
        this.trigOverlayTimer > 0 ? 'rgba(255, 175, 40, 0.9)' : 'rgba(255, 165, 35, 0.26)';
      ctx.lineWidth = this.trigOverlayTimer > 0 ? 2 : 1.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(gx0, trigY);
      ctx.lineTo(gx1, trigY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Optional Cursors Overlay (Btn_Cursor)
    if (rigol.showCursor) {
      const cxA = gx0 + gw * 0.3;
      const cxB = gx0 + gw * 0.7;
      const cyA = gy0 + gh * 0.25;
      const cyB = gy0 + gh * 0.55;
      ctx.strokeStyle = 'rgba(255, 235, 80, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cxA, gy0);
      ctx.lineTo(cxA, gy1);
      ctx.moveTo(cxB, gy0);
      ctx.lineTo(cxB, gy1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(80, 230, 255, 0.8)';
      ctx.beginPath();
      ctx.moveTo(gx0, cyA);
      ctx.lineTo(gx1, cyA);
      ctx.moveTo(gx0, cyB);
      ctx.lineTo(gx1, cyB);
      ctx.stroke();
      ctx.setLineDash([]);

      const dtUs = 0.4 * cols * rigol.timeScaleUs;
      const actCh = rigol.channels[rigol.activeCh];
      const dv = 0.3 * rows * actCh.vScale;
      ctx.fillStyle = 'rgba(10, 15, 24, 0.9)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, gx0 + 14, gy0 + 12, 290, 74, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 17px Consolas, monospace';
      ctx.fillText(
        `ΔX: ${fmtTimeUs(dtUs)}  (${fmtFreq(1e6 / Math.max(dtUs, 1e-6))})`,
        gx0 + 24,
        gy0 + 38
      );
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(`ΔY(CH${rigol.activeCh}): ${fmtVolts(dv)}`, gx0 + 24, gy0 + 68);
    }

    // Precompute active channel's 15 RIGOL measurements once (shared by Right Sidebar & ALL MEASURE table!)
    const actChState = rigol.channels[rigol.activeCh];
    const actFrame = frames[rigol.activeCh];
    const actColor = CH_COLORS[rigol.activeCh].hex;
    const computedActiveMetrics =
      showRightSidebar || rigol.showAllMeasure
        ? computeAllWaveformMeasurements(actFrame, totalSpanS, actChState?.coupling ?? 'DC', isBwLimit)
        : null;

    // Optional Phase 35 "ALL MEASURE" 15-metric compact readout overlay table inside lower graticule!
    if (rigol.showAllMeasure && computedActiveMetrics) {
      const tblW = gw - 18;
      const tblH = 148;
      const tblX = gx0 + 9;
      const tblY = gy1 - tblH - 8;

      ctx.fillStyle = 'rgba(6, 11, 20, 0.9)';
      ctx.strokeStyle = actFrame ? actColor : '#38bdf8';
      ctx.lineWidth = 1.6;
      drawRoundedRect(ctx, tblX, tblY, tblW, tblH, 7);
      ctx.fill();
      ctx.stroke();

      // Header strip
      ctx.fillStyle = 'rgba(18, 30, 48, 0.92)';
      ctx.fillRect(tblX + 2, tblY + 2, tblW - 4, 24);
      ctx.fillStyle = actColor;
      ctx.font = 'bold 14px Consolas, monospace';
      const srcTag = actFrame ? actFrame.sourceLabel.slice(0, 20) : 'OFF';
      ctx.fillText(`ALL MEASURE (15)  ·  CH${rigol.activeCh}  ·  ${srcTag}`, tblX + 12, tblY + 19);

      const gridCols = 5;
      const gridRows = 3;
      const cellW = (tblW - 14) / gridCols;
      const cellH = (tblH - 32) / gridRows;
      for (let idx = 0; idx < ALL_MEASURE_ORDER.length; idx++) {
        const key = ALL_MEASURE_ORDER[idx];
        const c = idx % gridCols;
        const r = Math.floor(idx / gridCols);
        const cx = tblX + 7 + c * cellW;
        const cy = tblY + 29 + r * cellH;
        const val = computedActiveMetrics[key];
        const inactive = val === 'OFF' || val === '----';

        ctx.fillStyle = 'rgba(16, 24, 38, 0.85)';
        ctx.strokeStyle = '#243449';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, cx + 2, cy + 2, cellW - 4, cellH - 4, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.fillText(MEASURE_LABELS[key], cx + 8, cy + 16);

        ctx.fillStyle = inactive ? '#64748b' : actColor;
        ctx.font = 'bold 15px Consolas, monospace';
        ctx.fillText(val.slice(0, 11), cx + 8, cy + 32);
      }
    }

    // Temporary AUTO-SET confirmation badge (~1.45 s) after hardware :AUToscale completes!
    if (this.autoSetToastTimer > 0) {
      const fade = Math.min(1, this.autoSetToastTimer / 0.35);
      const badgeW = 244;
      const badgeH = 38;
      const bx = gx0 + (gw - badgeW) * 0.5;
      const by = gy0 + 14;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(6, 46, 36, 0.94)';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, bx, by, badgeW, badgeH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6ee7b7';
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('✓ AUTO-SET LOCKED', bx + badgeW * 0.5, by + 26);
      ctx.textAlign = 'left';
      ctx.restore();
    }

    ctx.restore();

    // Left-margin Channel 0V Ground Reference Arrows
    for (const chNum of [1, 2, 3, 4] as RigolChannelId[]) {
      const ch = rigol.channels[chNum];
      if (!ch.enabled) continue;
      const yZero = THREE.MathUtils.clamp(
        centerY - ch.offsetDivs * divPxY,
        gy0 + 12,
        gy1 - 12
      );
      ctx.fillStyle = CH_COLORS[chNum].hex;
      ctx.beginPath();
      ctx.moveTo(10, yZero - 11);
      ctx.lineTo(35, yZero - 11);
      ctx.lineTo(44, yZero);
      ctx.lineTo(35, yZero + 11);
      ctx.lineTo(10, yZero + 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0a0c10';
      ctx.font = 'bold 17px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(chNum), 23, yZero + 6);
      ctx.textAlign = 'left';
    }

    // Right-edge Trigger Level Pointer
    const trigYClamped = THREE.MathUtils.clamp(trigY, gy0 + 8, gy1 - 8);
    ctx.fillStyle = '#ffa01e';
    ctx.beginPath();
    ctx.moveTo(gx1 + 2, trigYClamped);
    ctx.lineTo(gx1 + 15, trigYClamped - 8);
    ctx.lineTo(gx1 + 15, trigYClamped + 8);
    ctx.closePath();
    ctx.fill();

    // --- Right-side Authentic RIGOL Softkey Panel (DISPLAY Menu / MEASURE Menu / Live MEASURE Telemetry!) ---
    if (showRightSidebar) {
      const sx0 = 1034;
      const sw = W - sx0 - 10;

      if (rigol.displayMenuOpen) {
        // Authentic RIGOL DISPLAY Softkey Menu
        ctx.fillStyle = '#1b2b44';
        ctx.fillRect(sx0, gy0, sw, 40);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = 'bold 21px "Segoe UI", sans-serif';
        ctx.fillText('DISPLAY MENU', sx0 + 14, gy0 + 28);

        const softkeys: Array<{ title: string; value: string; active: boolean }> = [
          { title: 'Type', value: isVectors ? 'Vectors' : 'Dots', active: !isVectors },
          { title: 'Persist Time', value: isPersist ? 'ON (Min)' : 'OFF', active: isPersist },
          { title: 'Grid Bright', value: `${Math.round(gridBrightness * 100)}%`, active: gridBrightness > 0.7 },
          { title: 'BW Limit', value: isBwLimit ? '20 MHz' : 'Full', active: isBwLimit },
          {
            title: `CH${rigol.activeCh} Probe`,
            value: `${rigol.channels[rigol.activeCh].probeAttenuation}X · ${rigol.channels[rigol.activeCh].coupling}`,
            active: true,
          },
        ];

        let cy = gy0 + 54;
        for (const sk of softkeys) {
          ctx.fillStyle = sk.active ? '#162840' : '#111824';
          ctx.strokeStyle = sk.active ? '#38bdf8' : '#304056';
          ctx.lineWidth = 1.8;
          drawRoundedRect(ctx, sx0 + 8, cy, sw - 16, 102, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 18px "Segoe UI", sans-serif';
          ctx.fillText(sk.title, sx0 + 22, cy + 34);

          ctx.fillStyle = sk.active ? '#38bdf8' : '#f1f5f9';
          ctx.font = 'bold 26px Consolas, monospace';
          ctx.fillText(sk.value, sx0 + 22, cy + 78);
          cy += 114;
        }
      } else {
        if (rigol.measureMenuOpen) {
          ctx.fillStyle = '#1b2b44';
          ctx.fillRect(sx0, gy0, sw, 40);
          ctx.fillStyle = '#fde047';
          ctx.font = 'bold 20px "Segoe UI", sans-serif';
          ctx.fillText('MEASURE MENU', sx0 + 14, gy0 + 28);
        }

        const computed =
          computedActiveMetrics ??
          computeAllWaveformMeasurements(actFrame, totalSpanS, actChState?.coupling ?? 'DC');

        // Compact active-channel source header chip
        const srcLabel = actFrame ? actFrame.sourceLabel : 'OFF';
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = actFrame ? actColor : '#334155';
        ctx.lineWidth = 1.6;
        drawRoundedRect(ctx, sx0 + 8, gy0 + 44, sw - 16, 34, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = actFrame ? actColor : '#64748b';
        ctx.font = 'bold 17px Consolas, monospace';
        ctx.fillText(`CH${rigol.activeCh} · ${srcLabel.slice(0, 12)}`, sx0 + 18, gy0 + 67);

        // Render ONLY the user's selected metrics (up to MAX_RIGOL_MEASUREMENTS = 6 clean bold cards!)
        const rawSelected = rigol.selectedMeasurements;
        const validKeys = new Set<string>(Object.keys(MEASURE_LABELS));
        const selected: RigolMeasurementId[] = Array.isArray(rawSelected)
          ? rawSelected
              .filter((k): k is RigolMeasurementId => validKeys.has(k))
              .slice(0, MAX_RIGOL_MEASUREMENTS)
          : [...DEFAULT_RIGOL_MEASUREMENTS];

        if (selected.length === 0) {
          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 17px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('No metrics selected', sx0 + sw * 0.5, gy0 + 160);
          ctx.textAlign = 'left';
        } else {
          const isSix = selected.length >= 6;
          const cardH = isSix ? 82 : 96;
          const cardGap = isSix ? 7 : 10;
          let cy = gy0 + 86;
          for (const key of selected) {
            const title = `CH${rigol.activeCh} ${MEASURE_LABELS[key]}`;
            const val = computed[key];
            const isInactive = val === 'OFF' || val === '----';

            ctx.fillStyle = '#121926';
            ctx.strokeStyle = rigol.measureMenuOpen ? '#475569' : '#304056';
            ctx.lineWidth = 1.6;
            drawRoundedRect(ctx, sx0 + 8, cy, sw - 16, cardH, 8);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = isInactive ? '#475569' : actColor;
            ctx.fillRect(sx0 + 8, cy + 6, 6, cardH - 12);

            ctx.fillStyle = '#cbd5e1';
            ctx.font = isSix ? 'bold 17px "Segoe UI", sans-serif' : 'bold 19px "Segoe UI", sans-serif';
            ctx.fillText(title, sx0 + 23, cy + (isSix ? 26 : 31));

            ctx.fillStyle = isInactive ? '#64748b' : actColor;
            ctx.font = isSix
              ? val.length > 10
                ? 'bold 21px Consolas, monospace'
                : 'bold 25px Consolas, monospace'
              : val.length > 11
                ? 'bold 23px Consolas, monospace'
                : val.length > 8
                  ? 'bold 26px Consolas, monospace'
                  : 'bold 29px Consolas, monospace';
            ctx.fillText(val.slice(0, 15), sx0 + 23, cy + (isSix ? 63 : 73));

            cy += cardH + cardGap;
          }
        }
      }
    }

    // --- Bottom Channel Status Footer (bold bench-readable CH1..CH4 badges!) ---
    let fx = 28;
    for (const chNum of [1, 2, 3, 4] as RigolChannelId[]) {
      const ch = rigol.channels[chNum];
      const isAct = chNum === rigol.activeCh;
      if (isAct) {
        ctx.strokeStyle = CH_COLORS[chNum].hex;
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, fx - 6, 710, 200, 50, 7);
        ctx.stroke();
      }
      ctx.fillStyle = ch.enabled ? CH_COLORS[chNum].hex : '#334155';
      drawRoundedRect(ctx, fx, 715, 38, 40, 5);
      ctx.fill();
      ctx.fillStyle = ch.enabled ? '#080b10' : '#94a3b8';
      ctx.font = 'bold 25px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(chNum), fx + 19, 744);
      ctx.textAlign = 'left';

      ctx.fillStyle = ch.enabled ? '#f8fafc' : '#64748b';
      ctx.font = 'bold 23px Consolas, monospace';
      const bwTag = ch.enabled && isBwLimit ? ' B' : '';
      const label = ch.enabled ? `${fmtVolts(ch.vScale)} ${ch.coupling}${bwTag}` : 'OFF';
      ctx.fillText(label, fx + 46, 744);
      fx += 214;
    }

    ctx.fillStyle = rigol.running ? '#4ade80' : '#f87171';
    ctx.font = 'bold 23px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${rigol.running ? 'RUN' : 'STOP'}  •  ${rigol.trigMode} ${rigol.trigSlope === 'rising' ? '↑' : '↓'} CH${rigol.trigCh}`,
      W - 22,
      744
    );
    ctx.textAlign = 'left';

    this.screenTex.needsUpdate = true;
    this.visualDirty = true;
  }

  /** Consume visual dirty flag for Smart CAD Render-On-Demand */
  consumeVisualDirty(): boolean {
    const dirty = this.visualDirty;
    this.visualDirty = false;
    return dirty;
  }

  /**
   * Advance 60fps mechanical button/knob springs & adaptive live oscilloscope LCD refresh.
   * Returns true if a shadow-casting RIGOL chassis moved this frame.
   */
  update(dt: number, isFocused = false, isOrbitDragging = false): boolean {
    if (this.managed.size === 0) return false;

    const storeState = useStudioStore.getState();
    const rigol = storeState.rigol;
    if (rigol.power && rigol.running) {
      this.simTime += dt;
    }
    const prevTrigTimer = this.trigOverlayTimer;
    if (this.trigOverlayTimer > 0) {
      this.trigOverlayTimer = Math.max(0, this.trigOverlayTimer - dt);
    }
    const prevAutoToast = this.autoSetToastTimer;
    if (this.autoSetToastTimer > 0) {
      this.autoSetToastTimer = Math.max(0, this.autoSetToastTimer - dt);
    }

    let ledDirty = false;
    let chassisMoved = false;
    for (const entry of this.managed.values()) {
      const seatY = getInstrumentSupportSurfaceY(entry.root.position.x, entry.root.position.z);
      // Drop-settle entrance animation onto ESD mat (Y=0) or outer lab desk (Y=-BENCH_MAT_THICKNESS)
      if (entry.dropTime < 0.3) {
        entry.dropTime = Math.min(0.3, entry.dropTime + dt);
        const u = entry.dropTime / 0.3;
        entry.root.position.y = seatY + 0.022 * Math.pow(1 - u, 2.6);
        chassisMoved = true;
        if (entry.dropTime >= 0.3) {
          entry.root.position.y = seatY;
          this.refreshWorldBox(entry);
        }
      } else if (Math.abs(entry.root.position.y - seatY) > 1e-5) {
        entry.root.position.y = seatY;
        this.refreshWorldBox(entry);
        chassisMoved = true;
      }

      // Smooth mechanical press & flash decay on all 11 panel buttons
      for (const b of Object.values(entry.buttons)) {
        if (b.pressAnim > 0) {
          b.pressAnim = Math.max(0, b.pressAnim - dt * 5.6);
          b.pivot.position.z = b.baseZ - 0.0024 * Math.sin(b.pressAnim * Math.PI);
          this.visualDirty = true;
        } else {
          b.pivot.position.z = b.baseZ;
        }
        if (b.flashTimer > 0) {
          b.flashTimer = Math.max(0, b.flashTimer - dt);
          if (b.flashTimer === 0) ledDirty = true;
        }
      }

      // Smooth rotational interpolation & push-click spring on all 5 knobs
      for (const k of Object.values(entry.knobs)) {
        const diff = k.targetAngle - k.curAngle;
        if (Math.abs(diff) > 0.0005) {
          k.curAngle += diff * Math.min(1, dt * 18);
          k.pivot.rotation.z = k.curAngle;
          this.visualDirty = true;
        } else if (k.curAngle !== k.targetAngle) {
          k.curAngle = k.targetAngle;
          k.pivot.rotation.z = k.targetAngle;
          this.visualDirty = true;
        }
        if (k.pressAnim > 0) {
          k.pressAnim = Math.max(0, k.pressAnim - dt * 5.8);
          k.pivot.position.z = k.baseZ - 0.0022 * Math.sin(k.pressAnim * Math.PI);
          this.visualDirty = true;
        } else {
          k.pivot.position.z = k.baseZ;
        }
      }
    }

    if (ledDirty) {
      this.syncHardwareFromRigolState(rigol);
      this.visualDirty = true;
    }

    // Adaptive GPU texture upload cadence (Phase 10 60 FPS steady-state optimization):
    // - 0 uploads/sec when off, stopped, orbiting unfocused, or probing only steady DC / disconnected channels
    //   (instant redraw still fires on ANY state, knob, probe, or circuit mutation!)
    // - 15 fps when focused on RIGOL with an active signal or trigger overlay
    // - ~4.5 fps (0.22 s) when unfocused with a live time-varying AC / CAL / PWM signal
    let hasConnectedEnabledCh = false;
    let hasTimeVaryingSignal = false;
    const acActive = storeState.acSource.power && storeState.acSource.outputEnabled;
    const simWaveforms = storeState.simResult.transientWaveforms;

    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const c = rigol.channels[ch];
      if (!c.enabled || !c.probeTarget || c.probeTarget.kind === 'disconnected') continue;
      hasConnectedEnabledCh = true;
      if (c.probeTarget.kind === 'cal-lug' || acActive) {
        hasTimeVaryingSignal = true;
        break;
      }
      if (c.probeTarget.kind === 'hole' && simWaveforms) {
        const hk = makeHoleKey(c.probeTarget.boardId, c.probeTarget.holeId);
        const netId = storeState.netlist.holeToNet[hk];
        const wf = netId ? simWaveforms[netId] : undefined;
        const vals = wf?.voltagesV;
        if (vals && vals.length >= 2) {
          let minV = vals[0];
          let maxV = vals[0];
          for (let i = 1; i < vals.length; i++) {
            const v = vals[i];
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
          if (maxV - minV > 0.02) {
            hasTimeVaryingSignal = true;
            break;
          }
        }
      }
    }

    if (!hasTimeVaryingSignal && hasConnectedEnabledCh && storeState.simResult.iotTelemetry) {
      for (const comp of storeState.components) {
        if (comp.catalogId !== 'arduino-uno-r3' && comp.catalogId !== 'esp32-devkit-v1') continue;
        const tel = storeState.simResult.iotTelemetry[comp.id];
        if (!tel?.powered || comp.burnedOut) continue;
        const prog = String(comp.iotConfig?.program ?? '');
        if (prog === 'blink' || prog === 'pwm-servo' || (prog === 'custom-code' && tel.sketchRunning !== false)) {
          hasTimeVaryingSignal = true;
          break;
        }
      }
    }

    if (
      ((prevTrigTimer > 0 && this.trigOverlayTimer === 0) ||
        (prevAutoToast > 0 && this.autoSetToastTimer === 0)) &&
      rigol.power
    ) {
      this.renderScopeScreen();
    } else if (
      rigol.power &&
      (this.trigOverlayTimer > 0 ||
        this.autoSetToastTimer > 0 ||
        (rigol.running && hasConnectedEnabledCh))
    ) {
      const shouldPeriodicRedraw =
        this.trigOverlayTimer > 0 ||
        this.autoSetToastTimer > 0 ||
        (hasTimeVaryingSignal && (!isOrbitDragging || isFocused)) ||
        (isFocused && !isOrbitDragging);
      if (shouldPeriodicRedraw) {
        const targetInterval =
          isFocused || this.trigOverlayTimer > 0 || this.autoSetToastTimer > 0 ? 1 / 15 : 0.22;
        this.screenAccum += dt;
        if (this.screenAccum >= targetInterval) {
          this.screenAccum = 0;
          this.renderScopeScreen();
        }
      }
    }

    return chassisMoved;
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.managed.values()) {
      if (entry.model) disposeObjectSubtree(entry.model);
      entry.hoverRing.geometry.dispose();
      (entry.hoverRing.material as THREE.Material).dispose();
      entry.contactShadow.geometry.dispose();
      (entry.contactShadow.material as THREE.Material).dispose();
    }
    this.managed.clear();
    if (this.ghostModel) {
      disposeObjectSubtree(this.ghostModel);
      this.ghostModel = null;
    }
    this.screenTex.dispose();
    this.screenMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
