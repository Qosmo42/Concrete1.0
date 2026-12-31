/**
 * CircuitLoft — Interactive 3D Bench Instruments Controller (Phase 2)
 *
 * Manages three photorealistic interactive lab instruments from /models/:
 * 1. MATRIX MPS-3005H-3 (matrix_mps3005h3.glb) — Dual+Aux DC Power Supply
 *    - Live 1024x192 7-segment LED CanvasTexture (V_set / V_out / I_out / CV / CC / SHORT)
 *    - Hardware status LEDs, DAW wheel/drag Voltage & Current knobs, Output/Power/Track buttons
 *    - Clickable banana binding posts (CH1+/CH1-/CH2+/CH2-) triggering unified lead-connect mode
 * 2. APS-500X (aps_500x.glb) — Programmable AC Power Source
 *    - Live 800x576 TFT CanvasTexture with cached static chrome, live Vrms/Freq/Wave/Irms/VA
 *      readouts, animated dual-trace V/I scope plot & flashing OCP SHORT alarm
 *    - DAW wheel/drag encoder dial + front-panel mode/wave/preset/output buttons + L/N posts
 * 3. ROLLS MU118 (rolls_mu118.glb) — True-RMS Digital Multimeter
 *    - Live 640x360 reflective/EL-backlit 7-segment LCD showing real DCV/ACV/OHM/CONT readout
 *    - Clickable & scrollable 360° rotary selector dial, HOLD & Backlight buttons, VΩ/COM jacks
 *
 * Intel UHD 620 Optimized:
 * - All CanvasTextures use generateMipmaps=false, LinearFilter, anisotropy=1
 * - Change-driven uploads (0 uploads/sec at idle; capped adaptive rate for animated AC trace)
 * - Box3-culled raycasting on all interactive controls & instrument bodies
 */

import * as THREE from 'three';
import { getDmmBargraphFullScale } from '../core/simulation/mnaEngine';
import type {
  AcSourceState,
  FuncGenState,
  LeadConnectTarget,
  MultimeterMode,
  MultimeterState,
  PlacedInstrument,
  PsuState,
  RfFieldMeterState,
  SpectrumAnalyzerState,
} from '../core/types';
import type {
  RfFieldMeterTelemetry,
  SpectrumAnalyzerTelemetry,
} from '../core/contracts';
import {
  renderFuncGenScreen,
  renderRfFieldMeterScreen,
  renderSpectrumScreen,
} from './rfInstrumentScreens';
import {
  checkWorkbenchEntityCollision,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import { useStudioStore } from '../store/useStudioStore';
import type { Aabb3 } from './wireCollisionSolver';
import {
  AssetLoader,
  createContactShadowPlane,
  createGhostFromTemplate,
  disposeObjectSubtree,
  setGhostTint,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import type { AudioFoley } from './AudioFoley';
import {
  classifyKnobSide,
  describeAcFreqAtomicStep,
  formatAcFrequency,
  formatKnobSideHint,
  type KnobSide,
} from './knobInteraction';
import type { RigolHoverOverlay } from './RigolController';
import { getInstrumentSupportSurfaceY } from './WorkbenchEnvironment';

export type BenchInstrumentCatalogId =
  | 'inst-matrix-psu'
  | 'inst-aps-500x'
  | 'inst-rolls-mu118'
  | 'inst-rigol-dg1022z'
  | 'inst-rigol-dsa815'
  | 'inst-rf-field-meter';

export function isPhase2BenchInstrument(catalogId: string): catalogId is BenchInstrumentCatalogId {
  return (
    catalogId === 'inst-matrix-psu' ||
    catalogId === 'inst-aps-500x' ||
    catalogId === 'inst-rolls-mu118' ||
    catalogId === 'inst-rigol-dg1022z' ||
    catalogId === 'inst-rigol-dsa815' ||
    catalogId === 'inst-rf-field-meter'
  );
}

interface LocalFootprintXZ {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Exact local XZ footprints (meters) from asset-manifest.json v2.0.0 */
const INSTRUMENT_FOOTPRINTS_XZ: Record<string, LocalFootprintXZ> = {
  'inst-rigol-ds1054z': { minX: -0.157, maxX: 0.157, minZ: -0.122, maxZ: 0.018 },
  'inst-matrix-psu': { minX: -0.13, maxX: 0.13, minZ: -0.255, maxZ: 0.017 },
  'inst-aps-500x': { minX: -0.12, maxX: 0.12, minZ: -0.232, maxZ: 0.017 },
  'inst-rolls-mu118': { minX: -0.031, maxX: 0.031, minZ: -0.031, maxZ: 0.009 },
  'inst-rigol-dg1022z': { minX: -0.132, maxX: 0.132, minZ: -0.168, maxZ: 0.016 },
  'inst-rigol-dsa815': { minX: -0.156, maxX: 0.156, minZ: -0.135, maxZ: 0.018 },
  'inst-rf-field-meter': { minX: -0.04, maxX: 0.04, minZ: -0.034, maxZ: 0.004 },
};

function computeInstrumentWorldAabbXZ(
  catalogId: string,
  x: number,
  z: number,
  rotationY: number
): LocalFootprintXZ {
  const fp = INSTRUMENT_FOOTPRINTS_XZ[catalogId] ?? {
    minX: -0.14,
    maxX: 0.14,
    minZ: -0.2,
    maxZ: 0.02,
  };
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const corners: Array<[number, number]> = [
    [fp.minX, fp.minZ],
    [fp.minX, fp.maxZ],
    [fp.maxX, fp.minZ],
    [fp.maxX, fp.maxZ],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    // Matches Three.js +Y rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return { minX, maxX, minZ, maxZ };
}

function aabbOverlapsXZ(a: LocalFootprintXZ, b: LocalFootprintXZ, clearance: number): boolean {
  return (
    a.maxX + clearance > b.minX &&
    a.minX - clearance < b.maxX &&
    a.maxZ + clearance > b.minZ &&
    a.minZ - clearance < b.maxZ
  );
}

/**
 * Clean XZ AABB anti-overlap resolver for bench instruments (PSU, RIGOL, AC Source, Multimeter, RF Instruments).
 * Ensures placed instruments NEVER clip or stab through one another across the expanded 2.28 m × 1.32 m lab desk!
 */
export function resolveInstrumentNonOverlap(
  catalogId: string,
  desiredX: number,
  desiredZ: number,
  rotationY: number,
  existing: PlacedInstrument[],
  excludeId?: string,
  clearance = 0.026
): { x: number; z: number } {
  const MIN_X = -0.96;
  const MAX_X = 0.96;
  const MIN_Z = -0.5;
  const MAX_Z = 0.44;

  let cx = THREE.MathUtils.clamp(desiredX, MIN_X, MAX_X);
  let cz = THREE.MathUtils.clamp(desiredZ, MIN_Z, MAX_Z);

  const obstacles = existing
    .filter((inst) => inst.id !== excludeId)
    .map((inst) => computeInstrumentWorldAabbXZ(inst.catalogId, inst.x, inst.z, inst.rotationY));

  if (obstacles.length === 0) return { x: cx, z: cz };

  const hasAnyOverlap = (tx: number, tz: number) => {
    const box = computeInstrumentWorldAabbXZ(catalogId, tx, tz, rotationY);
    for (const obs of obstacles) {
      if (aabbOverlapsXZ(box, obs, clearance)) return true;
    }
    return false;
  };

  if (!hasAnyOverlap(cx, cz)) return { x: cx, z: cz };

  // Iterative minimum-displacement push-out along X / Z axes
  const eps = 0.002;
  for (let pass = 0; pass < 6; pass++) {
    const candBox = computeInstrumentWorldAabbXZ(catalogId, cx, cz, rotationY);
    const hitObs = obstacles.find((obs) => aabbOverlapsXZ(candBox, obs, clearance));
    if (!hitObs) return { x: cx, z: cz };

    const relMinX = candBox.minX - cx;
    const relMaxX = candBox.maxX - cx;
    const relMinZ = candBox.minZ - cz;
    const relMaxZ = candBox.maxZ - cz;

    const options: Array<{ x: number; z: number }> = [
      { x: hitObs.minX - clearance - eps - relMaxX, z: cz },
      { x: hitObs.maxX + clearance + eps - relMinX, z: cz },
      { x: cx, z: hitObs.maxZ + clearance + eps - relMinZ },
      { x: cx, z: hitObs.minZ - clearance - eps - relMaxZ },
    ].filter((p) => p.x >= MIN_X - 0.02 && p.x <= MAX_X + 0.02 && p.z >= MIN_Z - 0.02 && p.z <= MAX_Z + 0.02);

    if (options.length === 0) break;

    // Prefer options with zero remaining overlaps, closest to user's pointer!
    options.sort((a, b) => {
      const aFree = hasAnyOverlap(a.x, a.z) ? 1 : 0;
      const bFree = hasAnyOverlap(b.x, b.z) ? 1 : 0;
      if (aFree !== bFree) return aFree - bFree;
      return Math.hypot(a.x - desiredX, a.z - desiredZ) - Math.hypot(b.x - desiredX, b.z - desiredZ);
    });

    cx = THREE.MathUtils.clamp(options[0].x, MIN_X, MAX_X);
    cz = THREE.MathUtils.clamp(options[0].z, MIN_Z, MAX_Z);
    if (!hasAnyOverlap(cx, cz)) return { x: cx, z: cz };
  }

  // Fallback: pick closest collision-free slot across the expanded 2.28 m lab bench
  let bestSlot: { x: number; z: number; dist: number } | null = null;
  const candidateZs = [cz, -0.2, -0.42, 0.04, 0.16, 0.3];
  for (const tz of candidateZs) {
    for (let tx = MIN_X; tx <= MAX_X + 0.001; tx += 0.04) {
      if (hasAnyOverlap(tx, tz)) continue;
      const dist = Math.hypot(tx - desiredX, tz - desiredZ);
      if (!bestSlot || dist < bestSlot.dist) {
        bestSlot = { x: tx, z: tz, dist };
      }
    }
  }
  return bestSlot ? { x: bestSlot.x, z: bestSlot.z } : { x: cx, z: cz };
}

const INSTRUMENT_GLB: Record<BenchInstrumentCatalogId, string> = {
  'inst-matrix-psu': '/models/matrix_mps3005h3.glb',
  'inst-aps-500x': '/models/aps_500x.glb',
  'inst-rolls-mu118': '/models/rolls_mu118.glb',
  'inst-rigol-dg1022z': '/models/rigol_dg1022z.glb',
  'inst-rigol-dsa815': '/models/rigol_dsa815_lite.glb',
  'inst-rf-field-meter': '/models/rf_field_meter.glb',
};

// Exact 9-detent 40° CW dial angles matching rolls_mu118.glb (#257)
const DMM_DIAL_ANGLES: Record<MultimeterMode, number> = {
  OFF: 0.0,
  DCV: -0.698,
  ACV: -1.396,
  mV: -2.094,
  HZ: -2.793,
  DCA: 2.793,
  DIODE: 2.094,
  CONT: 1.396,
  OHM: 0.698,
};

export interface BenchLeadAnchorPoint {
  pos: THREE.Vector3;
  forward: THREE.Vector3;
}

export interface BenchLeadAnchors {
  getPsuTerminal: (ch: 1 | 2, polarity: 'pos' | 'neg') => BenchLeadAnchorPoint | null;
  getAcTerminal: (terminal: 'hot' | 'neutral') => BenchLeadAnchorPoint | null;
  getDmmTerminal: (terminal: 'red' | 'black') => BenchLeadAnchorPoint | null;
  getFuncGenTerminal: (ch: 1 | 2) => BenchLeadAnchorPoint | null;
  getSpectrumTerminal: (port: 'rfin' | 'tgout') => BenchLeadAnchorPoint | null;
}

export interface BenchInteractiveHit {
  instrumentId: string;
  catalogId: BenchInstrumentCatalogId;
  controlId: string;
  controlType: 'knob' | 'button' | 'bnc';
  pivot: THREE.Object3D;
}

interface ButtonBinding {
  id: string;
  pivot: THREE.Object3D;
  baseZ: number;
  pressAnim: number;
  mats: THREE.MeshStandardMaterial[];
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

interface ManagedBenchInstrument {
  id: string;
  catalogId: BenchInstrumentCatalogId;
  root: THREE.Group;
  model: THREE.Group | null;
  buttons: Record<string, ButtonBinding>;
  knobs: Record<string, KnobBinding>;
  leds: Record<string, THREE.MeshStandardMaterial>;
  interactiveMeshes: THREE.Object3D[];
  bodyMeshes: THREE.Object3D[];
  terminalLocalPos: Record<string, THREE.Vector3>;
  worldBox: THREE.Box3;
  hoverRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  dropTime: number;
  loading: boolean;
}

interface ControlLabelMeta {
  titleEn: string;
  titleFa: string;
  hintEn: string;
  hintFa: string;
}

const CONTROL_LABELS: Record<string, ControlLabelMeta> = {
  // PSU
  'inst-matrix-psu:Btn_Power': {
    titleEn: 'PSU POWER',
    titleFa: 'دکمه پاور منبع تغذیه',
    hintEn: 'Click: Power ON / OFF',
    hintFa: 'کلیک: روشن / خاموش منبع تغذیه',
  },
  'inst-matrix-psu:Btn_Output1': {
    titleEn: 'MASTER OUTPUT (CH1 & CH2)',
    titleFa: 'خروجی اصلی (CH1 و CH2)',
    hintEn: 'Click: Select CH1 & toggle dual-channel DC output',
    hintFa: 'کلیک: انتخاب CH1 و روشن/خاموش کردن خروجی DC',
  },
  'inst-matrix-psu:Btn_Output2': {
    titleEn: 'MASTER OUTPUT (CH1 & CH2)',
    titleFa: 'خروجی اصلی (CH1 و CH2)',
    hintEn: 'Click: Select CH2 & toggle dual-channel DC output',
    hintFa: 'کلیک: انتخاب CH2 و روشن/خاموش کردن خروجی DC',
  },
  'inst-matrix-psu:Btn_TrackMode': {
    titleEn: 'ACTIVE CHANNEL (CH1 / CH2)',
    titleFa: 'انتخاب کانال فعال (CH1 / CH2)',
    hintEn: 'Click: Switch active PSU channel',
    hintFa: 'کلیک: تغییر کانال فعال منبع تغذیه',
  },
  'inst-matrix-psu:Knob_CH1_Voltage': {
    titleEn: 'CH1 VOLTAGE COARSE (±1.0 V)',
    titleFa: 'ولتاژ کانال ۱ — درشت (COARSE ±1V)',
    hintEn: 'Click Left/Right: ±1.0 V • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±1.0 V • درگ / اسکرول',
  },
  'inst-matrix-psu:Knob_CH1_Voltage_Fine': {
    titleEn: 'CH1 VOLTAGE FINE (±0.1 V)',
    titleFa: 'ولتاژ کانال ۱ — دقیق (FINE ±0.1V)',
    hintEn: 'Click Left/Right: ±0.1 V • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±0.1 V • درگ / اسکرول',
  },
  'inst-matrix-psu:Knob_CH1_Current': {
    titleEn: 'CH1 CURRENT LIMIT (±0.05 A)',
    titleFa: 'محدودیت جریان کانال ۱ (±0.05 A)',
    hintEn: 'Click Left/Right: ±0.05 A • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±0.05 A • درگ / اسکرول',
  },
  'inst-matrix-psu:Knob_CH2_Voltage': {
    titleEn: 'CH2 VOLTAGE COARSE (±1.0 V)',
    titleFa: 'ولتاژ کانال ۲ — درشت (COARSE ±1V)',
    hintEn: 'Click Left/Right: ±1.0 V • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±1.0 V • درگ / اسکرول',
  },
  'inst-matrix-psu:Knob_CH2_Voltage_Fine': {
    titleEn: 'CH2 VOLTAGE FINE (±0.1 V)',
    titleFa: 'ولتاژ کانال ۲ — دقیق (FINE ±0.1V)',
    hintEn: 'Click Left/Right: ±0.1 V • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±0.1 V • درگ / اسکرول',
  },
  'inst-matrix-psu:Knob_CH2_Current': {
    titleEn: 'CH2 CURRENT LIMIT (±0.05 A)',
    titleFa: 'محدودیت جریان کانال ۲ (±0.05 A)',
    hintEn: 'Click Left/Right: ±0.05 A • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±0.05 A • درگ / اسکرول',
  },
  'inst-matrix-psu:Term_CH1_Pos': {
    titleEn: 'PSU CH1+ Red Binding Post',
    titleFa: 'ترمینال مثبت کانال ۱ (قرمز +)',
    hintEn: 'Click: Connect Red (+) cable to breadboard',
    hintFa: 'کلیک: اتصال کابل قرمز (+) به بردبورد',
  },
  'inst-matrix-psu:Term_CH1_Neg': {
    titleEn: 'PSU CH1− Black Binding Post',
    titleFa: 'ترمینال منفی کانال ۱ (مشکی −)',
    hintEn: 'Click: Connect Black (−) cable to breadboard',
    hintFa: 'کلیک: اتصال کابل مشکی (−) به بردبورد',
  },
  'inst-matrix-psu:Term_CH2_Pos': {
    titleEn: 'PSU CH2+ Red Binding Post',
    titleFa: 'ترمینال مثبت کانال ۲ (قرمز +)',
    hintEn: 'Click: Connect CH2 (+) cable to breadboard',
    hintFa: 'کلیک: اتصال کابل مثبت کانال ۲ به بردبورد',
  },
  'inst-matrix-psu:Term_CH2_Neg': {
    titleEn: 'PSU CH2− Black Binding Post',
    titleFa: 'ترمینال منفی کانال ۲ (مشکی −)',
    hintEn: 'Click: Connect CH2 (−) cable to breadboard',
    hintFa: 'کلیک: اتصال کابل منفی کانال ۲ به بردبورد',
  },

  // APS-500X AC Function / Power Source (Phase 35 Clean Redesigned Front Panel)
  'inst-aps-500x:Btn_Power': {
    titleEn: 'AC SOURCE POWER',
    titleFa: 'پاور منبع متناوب APS-500X',
    hintEn: 'Click: Power ON / OFF',
    hintFa: 'کلیک: روشن / خاموش',
  },
  'inst-aps-500x:Btn_AC_Output': {
    titleEn: 'AC OUTPUT ON / OFF',
    titleFa: 'کلید خروجی متناوب (AC OUT)',
    hintEn: 'Click: Energize / Cut AC Output',
    hintFa: 'کلیک: وصل / قطع خروجی متناوب',
  },
  'inst-aps-500x:Knob_AC_Vrms': {
    titleEn: 'AC VOLTAGE (VRMS · 0.1–300 V)',
    titleFa: 'ولتاژ متناوب (VRMS · ۰.۱ تا ۳۰۰ ولت)',
    hintEn: 'Click Left/Right: ±1.0 V (FINE: ±0.1 V) • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ±1.0 V (دقیق: ±0.1 V) • درگ / اسکرول',
  },
  'inst-aps-500x:Knob_AC_Freq': {
    titleEn: 'AC FREQUENCY (10 Hz – 10 MHz)',
    titleFa: 'فرکانس متناوب (۱۰ هرتز تا ۱۰ مگاهرتز)',
    hintEn: 'Click Left/Right: ±1 atomic step • Drag / Wheel',
    hintFa: 'کلیک چپ/راست: ۱ گام فرکانس • درگ / اسکرول',
  },
  'inst-aps-500x:Btn_Wave_Sine': {
    titleEn: 'WAVEFORM: SINE (~)',
    titleFa: 'شکل موج سینوسی (~)',
    hintEn: 'Click: Select pure Sine wave',
    hintFa: 'کلیک: انتخاب موج سینوسی',
  },
  'inst-aps-500x:Btn_Wave_Square': {
    titleEn: 'WAVEFORM: SQUARE (⊓)',
    titleFa: 'شکل موج مربعی (⊓)',
    hintEn: 'Click: Select Square wave',
    hintFa: 'کلیک: انتخاب موج مربعی',
  },
  'inst-aps-500x:Btn_Wave_Triangle': {
    titleEn: 'WAVEFORM: TRIANGLE (∧)',
    titleFa: 'شکل موج مثلثی (∧)',
    hintEn: 'Click: Select Triangle wave',
    hintFa: 'کلیک: انتخاب موج مثلثی',
  },
  'inst-aps-500x:Btn_Range_Down': {
    titleEn: 'FREQUENCY DECADE ÷10',
    titleFa: 'کاهش رنج فرکانس (÷۱۰)',
    hintEn: 'Click: Divide frequency by 10',
    hintFa: 'کلیک: تقسیم فرکانس بر ۱۰',
  },
  'inst-aps-500x:Btn_Range_Up': {
    titleEn: 'FREQUENCY DECADE ×10',
    titleFa: 'افزایش رنج فرکانس (×۱۰)',
    hintEn: 'Click: Multiply frequency by 10',
    hintFa: 'کلیک: ضرب فرکانس در ۱۰',
  },
  'inst-aps-500x:Btn_Fine': {
    titleEn: 'FINE STEP MODE (÷10 Step)',
    titleFa: 'حالت تنظیم دقیق (FINE)',
    hintEn: 'Click: Toggle FINE step for Vrms & Frequency knobs',
    hintFa: 'کلیک: تغییر گام دقیق/عادی برای ولتاژ و فرکانس',
  },
  'inst-aps-500x:Term_AC_Hot': {
    titleEn: 'AC LINE (L — Red Hot)',
    titleFa: 'ترمینال فاز متناوب (L — قرمز)',
    hintEn: 'Click: Connect AC Hot (L) lead to breadboard',
    hintFa: 'کلیک: اتصال سیم فاز (L) به بردبورد',
  },
  'inst-aps-500x:Term_AC_Neutral': {
    titleEn: 'AC NEUTRAL (N — Blue)',
    titleFa: 'ترمینال نول متناوب (N — آبی)',
    hintEn: 'Click: Connect AC Neutral (N) lead to breadboard',
    hintFa: 'کلیک: اتصال سیم نول (N) به بردبورد',
  },

  // Multimeter
  'inst-rolls-mu118:Dial_Selector': {
    titleEn: 'ROTARY MODE DIAL (OFF / DCV / ACV / mV / Hz / mA / ▶| / 🔊 / Ω)',
    titleFa: 'سلکتور چرخشی ۹ حالته مولتی‌متر (DCV / ACV / mV / Hz / mA / دیود / بوق / Ω)',
    hintEn: 'Click / Wheel / Drag to step through all 9 DMM ranges',
    hintFa: 'کلیک یا اسکرول برای تغییر بین ۹ حالت مولتی‌متر',
  },
  'inst-rolls-mu118:Btn_HoldSel': {
    titleEn: 'DATA HOLD',
    titleFa: 'تثبیت عدد (HOLD)',
    hintEn: 'Click: Freeze / Release DMM display reading',
    hintFa: 'کلیک: قفل / آزادسازی عدد نمایشگر',
  },
  'inst-rolls-mu118:Btn_Backlight': {
    titleEn: 'LCD BACKLIGHT',
    titleFa: 'نور پس‌زمینه نمایشگر',
    hintEn: 'Click: Toggle ice-cyan EL backlight',
    hintFa: 'کلیک: روشن/خاموش نور پس‌زمینه LCD',
  },
  'inst-rolls-mu118:Term_DMM_Red': {
    titleEn: 'DMM RED PROBE (VΩmA)',
    titleFa: 'جک پراب قرمز مولتی‌متر (VΩ)',
    hintEn: 'Click: Connect Red probe to breadboard hole',
    hintFa: 'کلیک: اتصال پراب قرمز به بردبورد',
  },
  'inst-rolls-mu118:Term_DMM_Black': {
    titleEn: 'DMM BLACK PROBE (COM)',
    titleFa: 'جک پراب مشکی مولتی‌متر (COM)',
    hintEn: 'Click: Connect Black COM probe to breadboard',
    hintFa: 'کلیک: اتصال پراب مشکی (COM) به بردبورد',
  },
};

function drawRoundRect(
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

const SEG_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  '-': [0, 0, 0, 0, 0, 0, 1],
  O: [1, 1, 1, 1, 1, 1, 0],
  L: [0, 0, 0, 1, 1, 1, 0],
  F: [1, 0, 0, 0, 1, 1, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

function drawSevenSegDigit(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  w: number,
  h: number,
  thick: number,
  onColor: string,
  offColor: string,
  slant = 0.08
): void {
  const segs = SEG_MAP[ch] ?? SEG_MAP[' '];
  const halfH = h * 0.5;
  const g = thick * 0.45;
  const pts: Array<[number, number, number, number]> = [
    [x + g, y, w - g * 2, thick], // A top
    [x + w - thick, y + g, thick, halfH - g * 1.5], // B top-right
    [x + w - thick, y + halfH + g * 0.5, thick, halfH - g * 1.5], // C bot-right
    [x + g, y + h - thick, w - g * 2, thick], // D bottom
    [x, y + halfH + g * 0.5, thick, halfH - g * 1.5], // E bot-left
    [x, y + g, thick, halfH - g * 1.5], // F top-left
    [x + g, y + halfH - thick * 0.5, w - g * 2, thick], // G mid
  ];

  ctx.save();
  ctx.transform(1, 0, -slant, 1, slant * (y + h * 0.5), 0);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = segs[i] ? onColor : offColor;
    const [sx, sy, sw, sh] = pts[i];
    ctx.fillRect(sx, sy, sw, sh);
  }
  ctx.restore();
}

function drawSevenSegString(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  digitW: number,
  digitH: number,
  gap: number,
  thick: number,
  onColor: string,
  offColor: string,
  slant = 0.08
): void {
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '.') {
      ctx.fillStyle = onColor;
      ctx.beginPath();
      ctx.arc(cursor - gap * 0.35, y + digitH - thick * 0.45, thick * 0.55, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    drawSevenSegDigit(ctx, ch, cursor, y, digitW, digitH, thick, onColor, offColor, slant);
    cursor += digitW + gap;
  }
}

export class BenchInstrumentsController {
  readonly group = new THREE.Group();

  private readonly placedGroup = new THREE.Group();
  private readonly managed = new Map<string, ManagedBenchInstrument>();

  // Ghost preview for placing any of the 3 bench instruments
  private readonly ghostGroup = new THREE.Group();
  private ghostModel: THREE.Group | null = null;
  private ghostCatalogId: BenchInstrumentCatalogId | null = null;
  private ghostLoadingId: BenchInstrumentCatalogId | null = null;
  private lastGhostPos: {
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null = null;

  // --- Shared live textures (one per instrument type, generateMipmaps=false!) ---
  private readonly psuCanvas: HTMLCanvasElement;
  private readonly psuCtx: CanvasRenderingContext2D;
  private readonly psuTex: THREE.CanvasTexture;
  private readonly psuScreenMat: THREE.MeshStandardMaterial;
  private lastPsuScreenSig = '';

  private readonly acCanvas: HTMLCanvasElement;
  private readonly acCtx: CanvasRenderingContext2D;
  private readonly acStaticCanvas: HTMLCanvasElement;
  private readonly acStaticCtx: CanvasRenderingContext2D;
  private readonly acTex: THREE.CanvasTexture;
  private readonly acScreenMat: THREE.MeshStandardMaterial;
  private lastAcScreenSig = '';
  private acWavePhase = 0;
  private acScreenAccum = 0;

  private readonly dmmCanvas: HTMLCanvasElement;
  private readonly dmmCtx: CanvasRenderingContext2D;
  private readonly dmmTex: THREE.CanvasTexture;
  private readonly dmmScreenMat: THREE.MeshStandardMaterial;
  private dmmBacklightOn = false;
  private lastDmmScreenSig = '';

  // Phase 55: Live CanvasTextures for RIGOL DG1022Z, RIGOL DSA815-TG (+ Waterfall), and 3-Axis RF Field Meter
  private readonly fgCanvas: HTMLCanvasElement;
  private readonly fgCtx: CanvasRenderingContext2D;
  private readonly fgTex: THREE.CanvasTexture;
  private readonly fgScreenMat: THREE.MeshStandardMaterial;
  private fgWavePhase = 0;
  private fgScreenAccum = 0;
  private lastFgScreenSig = '';

  private readonly saCanvas: HTMLCanvasElement;
  private readonly saCtx: CanvasRenderingContext2D;
  private readonly saWaterfallCanvas: HTMLCanvasElement;
  private readonly saWaterfallCtx: CanvasRenderingContext2D;
  private readonly saTex: THREE.CanvasTexture;
  private readonly saScreenMat: THREE.MeshStandardMaterial;
  private saScreenAccum = 0;
  private lastSaScreenSig = '';

  private readonly rfmCanvas: HTMLCanvasElement;
  private readonly rfmCtx: CanvasRenderingContext2D;
  private readonly rfmTex: THREE.CanvasTexture;
  private readonly rfmScreenMat: THREE.MeshStandardMaterial;
  private lastRfmScreenSig = '';

  // Active DAW vertical knob drag state + camera-projected left/right click side
  private activeKnobDrag: {
    instrumentId: string;
    catalogId: BenchInstrumentCatalogId;
    controlId: string;
    lastX: number;
    lastY: number;
    totalMove: number;
    dragAccum: number;
    clickSide: KnobSide;
  } | null = null;

  private blinkClock = 0;
  private screenUpdatedFlag = false;
  private lastDetentAudioMs = 0;
  private lastPsuScreenUploadMs = 0;
  private envIntensity = 0.96;
  private maxAnisotropy = 16;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley,
    maxAnisotropy: number,
    private readonly onGeometryReady?: () => void
  ) {
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = 'BenchInstrumentsController';
    this.placedGroup.name = 'PlacedBenchInstruments';
    this.group.add(this.placedGroup);

    this.ghostGroup.name = 'BenchInstrumentGhost';
    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);

    const lcdAniso = Math.min(8, Math.max(1, maxAnisotropy));

    // 1. PSU 1024x192 LED Display CanvasTexture (generateMipmaps=false -> zero GPU mipmap stall during knob drag!)
    this.psuCanvas = document.createElement('canvas');
    this.psuCanvas.width = 1024;
    this.psuCanvas.height = 192;
    this.psuCtx = this.psuCanvas.getContext('2d', { alpha: false })!;
    this.psuTex = new THREE.CanvasTexture(this.psuCanvas);
    this.psuTex.flipY = false;
    this.psuTex.colorSpace = THREE.SRGBColorSpace;
    this.psuTex.generateMipmaps = false;
    this.psuTex.minFilter = THREE.LinearFilter;
    this.psuTex.magFilter = THREE.LinearFilter;
    this.psuTex.anisotropy = lcdAniso;
    this.psuScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_PSU_LiveDisplay',
      map: this.psuTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.psuTex,
      emissiveIntensity: 1.12,
      roughness: 0.16,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    this.psuScreenMat.userData.sharedMaterial = true;
    this.psuScreenMat.userData.skipFlirOverride = true;

    // 2. AC Source 800x576 TFT Display CanvasTexture + Static Backdrop Cache
    this.acCanvas = document.createElement('canvas');
    this.acCanvas.width = 800;
    this.acCanvas.height = 576;
    this.acCtx = this.acCanvas.getContext('2d', { alpha: false })!;
    this.acStaticCanvas = document.createElement('canvas');
    this.acStaticCanvas.width = 800;
    this.acStaticCanvas.height = 576;
    this.acStaticCtx = this.acStaticCanvas.getContext('2d', { alpha: false })!;
    this.bakeAcStaticBackdrop();

    this.acTex = new THREE.CanvasTexture(this.acCanvas);
    this.acTex.flipY = false;
    this.acTex.colorSpace = THREE.SRGBColorSpace;
    this.acTex.generateMipmaps = false;
    this.acTex.minFilter = THREE.LinearFilter;
    this.acTex.magFilter = THREE.LinearFilter;
    this.acTex.anisotropy = lcdAniso;
    this.acScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_APS_LiveDisplay',
      map: this.acTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.acTex,
      emissiveIntensity: 1.0,
      roughness: 0.18,
      metalness: 0.04,
      envMapIntensity: 0.3,
    });
    this.acScreenMat.userData.sharedMaterial = true;
    this.acScreenMat.userData.skipFlirOverride = true;

    // 3. DMM 640x360 LCD CanvasTexture
    this.dmmCanvas = document.createElement('canvas');
    this.dmmCanvas.width = 640;
    this.dmmCanvas.height = 360;
    this.dmmCtx = this.dmmCanvas.getContext('2d', { alpha: false })!;
    this.dmmTex = new THREE.CanvasTexture(this.dmmCanvas);
    this.dmmTex.flipY = false;
    this.dmmTex.colorSpace = THREE.SRGBColorSpace;
    this.dmmTex.generateMipmaps = true;
    this.dmmTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.dmmTex.magFilter = THREE.LinearFilter;
    this.dmmTex.anisotropy = lcdAniso;
    this.dmmScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_DMM_LiveLCD',
      map: this.dmmTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.dmmTex,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.04,
      envMapIntensity: 0.4,
    });
    this.dmmScreenMat.userData.sharedMaterial = true;
    this.dmmScreenMat.userData.skipFlirOverride = true;

    // 4. Phase 55: RIGOL DG1022Z 1024x640 Dual-Channel DDS Display
    this.fgCanvas = document.createElement('canvas');
    this.fgCanvas.width = 1024;
    this.fgCanvas.height = 640;
    this.fgCtx = this.fgCanvas.getContext('2d', { alpha: false })!;
    this.fgTex = new THREE.CanvasTexture(this.fgCanvas);
    this.fgTex.flipY = false;
    this.fgTex.colorSpace = THREE.SRGBColorSpace;
    this.fgTex.generateMipmaps = false;
    this.fgTex.minFilter = THREE.LinearFilter;
    this.fgTex.magFilter = THREE.LinearFilter;
    this.fgTex.anisotropy = lcdAniso;
    this.fgScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_DG1022Z_LiveDisplay',
      map: this.fgTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.fgTex,
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.04,
      envMapIntensity: 0.28,
    });
    this.fgScreenMat.userData.sharedMaterial = true;
    this.fgScreenMat.userData.skipFlirOverride = true;

    // 5. Phase 55: RIGOL DSA815-TG 1280x800 Spectrum Analyzer + Waterfall Display
    this.saCanvas = document.createElement('canvas');
    this.saCanvas.width = 1280;
    this.saCanvas.height = 800;
    this.saCtx = this.saCanvas.getContext('2d', { alpha: false })!;
    this.saWaterfallCanvas = document.createElement('canvas');
    this.saWaterfallCanvas.width = 256;
    this.saWaterfallCanvas.height = 128;
    this.saWaterfallCtx = this.saWaterfallCanvas.getContext('2d', { alpha: false })!;
    this.saWaterfallCtx.fillStyle = '#071225';
    this.saWaterfallCtx.fillRect(0, 0, 256, 128);
    this.saTex = new THREE.CanvasTexture(this.saCanvas);
    this.saTex.flipY = false;
    this.saTex.colorSpace = THREE.SRGBColorSpace;
    this.saTex.generateMipmaps = false;
    this.saTex.minFilter = THREE.LinearFilter;
    this.saTex.magFilter = THREE.LinearFilter;
    this.saTex.anisotropy = lcdAniso;
    this.saScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_DSA815_LiveDisplay',
      map: this.saTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.saTex,
      emissiveIntensity: 1.08,
      roughness: 0.16,
      metalness: 0.04,
      envMapIntensity: 0.28,
    });
    this.saScreenMat.userData.sharedMaterial = true;
    this.saScreenMat.userData.skipFlirOverride = true;

    // 6. Phase 55: 3-Axis Handheld RF Field Meter 512x640 OLED Display
    this.rfmCanvas = document.createElement('canvas');
    this.rfmCanvas.width = 512;
    this.rfmCanvas.height = 640;
    this.rfmCtx = this.rfmCanvas.getContext('2d', { alpha: false })!;
    this.rfmTex = new THREE.CanvasTexture(this.rfmCanvas);
    this.rfmTex.flipY = false;
    this.rfmTex.colorSpace = THREE.SRGBColorSpace;
    this.rfmTex.generateMipmaps = false;
    this.rfmTex.minFilter = THREE.LinearFilter;
    this.rfmTex.magFilter = THREE.LinearFilter;
    this.rfmTex.anisotropy = lcdAniso;
    this.rfmScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_RFMeter_LiveDisplay',
      map: this.rfmTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.rfmTex,
      emissiveIntensity: 1.05,
      roughness: 0.18,
      metalness: 0.04,
      envMapIntensity: 0.3,
    });
    this.rfmScreenMat.userData.sharedMaterial = true;
    this.rfmScreenMat.userData.skipFlirOverride = true;

    scene.add(this.group);

    // Initial screen paint
    const st = useStudioStore.getState();
    this.renderPsuScreen(st.psu, true);
    this.renderAcScreen(st.acSource, true);
    this.renderDmmScreen(st.multimeter, true);
    this.syncFuncGenHardware(st.funcGen, true);
    this.syncSpectrumHardware(st.spectrumAnalyzer, st.simResult.spectrumTelemetry, true);
    this.syncRfFieldMeterHardware(st.rfFieldMeter, st.simResult.rfFieldMeterTelemetry, true);
  }

  setEnvIntensity(intensity: number): void {
    this.envIntensity = intensity;
    updateSubtreeEnvIntensity(this.placedGroup, intensity);
  }

  hasInstrument(id: string): boolean {
    return this.managed.has(id);
  }

  getBodyRaycastTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      for (const m of entry.bodyMeshes) out.push(m);
    }
    return out;
  }

  /** Sync placed PSU, AC Source, and Multimeter instances from store.instruments */
  syncFromStore(instruments: PlacedInstrument[], playDropSound = true): void {
    const mine = instruments.filter((i): i is PlacedInstrument & { catalogId: BenchInstrumentCatalogId } =>
      isPhase2BenchInstrument(i.catalogId)
    );
    const incomingIds = new Set(mine.map((i) => i.id));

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

    for (const inst of mine) {
      let entry = this.managed.get(inst.id);
      // Guard against deterministic ID reuse with a different instrument catalogId!
      if (entry && entry.catalogId !== inst.catalogId) {
        if (this.activeKnobDrag?.instrumentId === inst.id) {
          this.activeKnobDrag = null;
        }
        this.placedGroup.remove(entry.root);
        if (entry.model) disposeObjectSubtree(entry.model);
        entry.hoverRing.geometry.dispose();
        (entry.hoverRing.material as THREE.Material).dispose();
        entry.contactShadow.geometry.dispose();
        (entry.contactShadow.material as THREE.Material).dispose();
        this.managed.delete(inst.id);
        entry = undefined;
      }
      if (!entry) {
        entry = this.createManagedShell(inst);
        this.managed.set(inst.id, entry);
        this.placedGroup.add(entry.root);
        if (playDropSound) this.audio.playDovetailSnap();
        void this.loadInstrumentModel(entry);
      } else {
        const seatY = getInstrumentSupportSurfaceY(inst.x, inst.z);
        entry.root.position.set(inst.x, entry.dropTime < 0.3 ? entry.root.position.y : seatY, inst.z);
        entry.root.rotation.y = inst.rotationY;
        this.refreshWorldBox(entry);
      }
    }

    const st = useStudioStore.getState();
    this.syncPsuHardware(st.psu);
    this.syncAcHardware(st.acSource);
    this.syncDmmHardware(st.multimeter);
  }

  private createManagedShell(
    inst: PlacedInstrument & { catalogId: BenchInstrumentCatalogId }
  ): ManagedBenchInstrument {
    const root = new THREE.Group();
    root.name = `BenchInst_${inst.catalogId}_${inst.id}`;
    root.position.set(inst.x, 0.02, inst.z);
    root.rotation.set(0, inst.rotationY, 0);
    root.userData = { entityKind: 'instrument', entityId: inst.id, catalogId: inst.catalogId };

    const hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.0085, 0.0112, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    hoverRing.visible = false;
    hoverRing.renderOrder = 22;
    hoverRing.userData.skipFlirOverride = true;
    hoverRing.userData.skipEnvUpdate = true;
    root.add(hoverRing);

    // Grounded Cycles-style ambient occlusion contact shadow plane flush on ESD mat
    const contactShadow =
      inst.catalogId === 'inst-matrix-psu'
        ? createContactShadowPlane(0.312, 0.32, 0, -0.122, 0.78)
        : inst.catalogId === 'inst-aps-500x'
          ? createContactShadowPlane(0.292, 0.296, 0, -0.11, 0.78)
          : inst.catalogId === 'inst-rigol-dg1022z'
            ? createContactShadowPlane(0.31, 0.23, 0, -0.078, 0.76)
            : inst.catalogId === 'inst-rigol-dsa815'
              ? createContactShadowPlane(0.35, 0.195, 0, -0.06, 0.78)
              : inst.catalogId === 'inst-rf-field-meter'
                ? createContactShadowPlane(0.105, 0.072, 0, -0.015, 0.72)
                : createContactShadowPlane(0.088, 0.066, 0, -0.012, 0.72);
    root.add(contactShadow);

    // Populate default terminal local coordinates matching asset-manifest.json v2.0.0
    const terminalLocalPos: Record<string, THREE.Vector3> = {};
    if (inst.catalogId === 'inst-matrix-psu') {
      terminalLocalPos['CH1+'] = new THREE.Vector3(-0.045, 0.031, 0.0106);
      terminalLocalPos['CH1-'] = new THREE.Vector3(-0.065, 0.031, 0.0106);
      terminalLocalPos['CH2+'] = new THREE.Vector3(0.053, 0.031, 0.0106);
      terminalLocalPos['CH2-'] = new THREE.Vector3(0.033, 0.031, 0.0106);
    } else if (inst.catalogId === 'inst-aps-500x') {
      terminalLocalPos['L'] = new THREE.Vector3(-0.0175, 0.0325, 0.0106);
      terminalLocalPos['N'] = new THREE.Vector3(0.009, 0.0325, 0.0106);
    } else if (inst.catalogId === 'inst-rolls-mu118') {
      terminalLocalPos['VOhm'] = new THREE.Vector3(0.018768, 0.01766, 0.000238);
      terminalLocalPos['COM'] = new THREE.Vector3(0.006256, 0.01766, 0.000238);
    } else if (inst.catalogId === 'inst-rigol-dg1022z') {
      terminalLocalPos['Port_CH1'] = new THREE.Vector3(0.026, 0.031, 0.0132);
      terminalLocalPos['Port_CH2'] = new THREE.Vector3(0.062, 0.031, 0.0132);
    } else if (inst.catalogId === 'inst-rigol-dsa815') {
      terminalLocalPos['Port_RF_IN'] = new THREE.Vector3(0.0845, 0.0285, 0.0152);
      terminalLocalPos['Port_TG_OUT'] = new THREE.Vector3(0.1245, 0.0285, 0.0152);
    }

    return {
      id: inst.id,
      catalogId: inst.catalogId,
      root,
      model: null,
      buttons: {},
      knobs: {},
      leds: {},
      interactiveMeshes: [],
      bodyMeshes: [],
      terminalLocalPos,
      worldBox: new THREE.Box3(),
      hoverRing,
      contactShadow,
      dropTime: 0,
      loading: true,
    };
  }

  private async loadInstrumentModel(entry: ManagedBenchInstrument): Promise<void> {
    const glbPath = INSTRUMENT_GLB[entry.catalogId];
    try {
      const model = await AssetLoader.loadSceneClone(glbPath, {
        envIntensity: this.envIntensity,
        maxAnisotropy: this.maxAnisotropy,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
      });

      if (this.disposed || this.managed.get(entry.id) !== entry) {
        disposeObjectSubtree(model);
        return;
      }

      const manifestEntry = AssetLoader.getManifestAssetByGlb(glbPath);
      const inter = manifestEntry?.interactiveNodes;

      // Read exact terminal plugTipPos from manifest if available
      const rawTerms = inter?.terminals;
      if (Array.isArray(rawTerms)) {
        for (const t of rawTerms as Array<{ id?: string; plugTipPos?: [number, number, number] }>) {
          if (t.id && t.plugTipPos) {
            entry.terminalLocalPos[t.id] = new THREE.Vector3(...t.plugTipPos);
          }
        }
      }

      this.bindInstrumentNodes(entry, model);

      entry.root.add(model);
      entry.model = model;
      entry.loading = false;
      this.refreshWorldBox(entry);

      const st = useStudioStore.getState();
      if (entry.catalogId === 'inst-matrix-psu') {
        this.syncPsuHardware(st.psu);
        this.renderPsuScreen(st.psu, true);
      } else if (entry.catalogId === 'inst-aps-500x') {
        this.syncAcHardware(st.acSource);
        this.renderAcScreen(st.acSource, true);
      } else if (entry.catalogId === 'inst-rolls-mu118') {
        this.syncDmmHardware(st.multimeter);
        this.renderDmmScreen(st.multimeter, true);
      } else if (entry.catalogId === 'inst-rigol-dg1022z') {
        this.syncFuncGenHardware(st.funcGen, true);
      } else if (entry.catalogId === 'inst-rigol-dsa815') {
        this.syncSpectrumHardware(st.spectrumAnalyzer, st.simResult.spectrumTelemetry, true);
      } else if (entry.catalogId === 'inst-rf-field-meter') {
        this.syncRfFieldMeterHardware(st.rfFieldMeter, st.simResult.rfFieldMeterTelemetry, true);
      }

      this.onGeometryReady?.();
    } catch (err) {
      console.error(`[BenchInstrumentsController] Failed loading ${glbPath}:`, err);
    }
  }

  private bindInstrumentNodes(entry: ManagedBenchInstrument, model: THREE.Group): void {
    const screenName =
      entry.catalogId === 'inst-matrix-psu'
        ? 'LED_Display'
        : entry.catalogId === 'inst-rolls-mu118'
          ? 'LCD_Display'
          : 'Screen_Display';
    const screenMat =
      entry.catalogId === 'inst-matrix-psu'
        ? this.psuScreenMat
        : entry.catalogId === 'inst-aps-500x'
          ? this.acScreenMat
          : entry.catalogId === 'inst-rolls-mu118'
            ? this.dmmScreenMat
            : entry.catalogId === 'inst-rigol-dg1022z'
              ? this.fgScreenMat
              : entry.catalogId === 'inst-rigol-dsa815'
                ? this.saScreenMat
                : this.rfmScreenMat;

    const terminalNodeToId: Record<string, string> =
      entry.catalogId === 'inst-matrix-psu'
        ? {
            Post_CH1_Pos_Shroud: 'Term_CH1_Pos',
            Post_CH1_Neg_Shroud: 'Term_CH1_Neg',
            Post_CH2_Pos_Shroud: 'Term_CH2_Pos',
            Post_CH2_Neg_Shroud: 'Term_CH2_Neg',
          }
        : entry.catalogId === 'inst-aps-500x'
          ? {
              Post_L_Red_Shroud: 'Term_AC_Hot',
              Post_N_Blue_Shroud: 'Term_AC_Neutral',
            }
          : entry.catalogId === 'inst-rolls-mu118'
            ? {
                Jack_VOhm_MetalSleeve: 'Term_DMM_Red',
                Jack_COM_MetalSleeve: 'Term_DMM_Black',
              }
            : entry.catalogId === 'inst-rigol-dg1022z'
              ? {
                  Port_CH1: 'Port_CH1',
                  Port_CH1_Barrel: 'Port_CH1',
                  Port_CH2: 'Port_CH2',
                  Port_CH2_Barrel: 'Port_CH2',
                }
              : entry.catalogId === 'inst-rigol-dsa815'
                ? {
                    Port_RF_IN: 'Port_RF_IN',
                    Port_RF_IN_Barrel: 'Port_RF_IN',
                    Port_TG_OUT: 'Port_TG_OUT',
                    Port_TG_OUT_Barrel: 'Port_TG_OUT',
                  }
                : {};

    const ledNames = new Set(
      entry.catalogId === 'inst-matrix-psu'
        ? ['LED_CH1_CC', 'LED_CH1_CV', 'LED_CH2_CC', 'LED_CH2_CV', 'LED_CH3_Overload', 'LED_Track']
        : entry.catalogId === 'inst-aps-500x'
          ? ['LED_Power', 'LED_OVP', 'LED_OCP']
          : entry.catalogId === 'inst-rf-field-meter'
            ? ['LED_Signal_Lock', 'LED_Alarm']
            : []
    );

    const knobPivotPrefix = entry.catalogId === 'inst-rolls-mu118' ? 'Pivot_Dial_' : 'Pivot_Knob_';

    // Map pivots first
    const pivots = new Map<string, THREE.Object3D>();
    model.traverse((obj) => {
      if (obj.name.startsWith('Pivot_')) {
        pivots.set(obj.name, obj);
      }
    });

    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      // 1. Live Display Screen Mesh
      if (obj.name === screenName) {
        obj.material = screenMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.userData.skipEnvUpdate = true;
        obj.userData.skipFlirOverride = true;
        obj.userData.entityKind = 'instrument';
        obj.userData.entityId = entry.id;
        entry.bodyMeshes.push(obj);
        return;
      }

      // 2. Hardware Status LEDs
      if (ledNames.has(obj.name)) {
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const cloned = obj.material.clone();
          cloned.userData.skipFlirOverride = true;
          obj.material = cloned;
          entry.leds[obj.name] = cloned;
        }
        obj.userData.entityKind = 'instrument';
        obj.userData.entityId = entry.id;
        entry.bodyMeshes.push(obj);
        return;
      }

      // 3. Clickable Binding Posts / Probe Jacks
      const termId = terminalNodeToId[obj.name];
      if (termId) {
        obj.userData.instrumentId = entry.id;
        obj.userData.catalogId = entry.catalogId;
        obj.userData.controlId = termId;
        obj.userData.controlType = 'bnc';
        obj.userData.controlPivot = obj;
        entry.interactiveMeshes.push(obj);
        entry.bodyMeshes.push(obj);
        return;
      }

      // 4. Knobs & Multimeter Rotary Dial
      const parentName = obj.parent?.name ?? '';
      if (
        obj.name.startsWith('Knob_') ||
        obj.name === 'Dial_Rotor_Disc' ||
        parentName.startsWith(knobPivotPrefix)
      ) {
        const controlId =
          obj.name === 'Dial_Rotor_Disc' || parentName === 'Pivot_Dial_Selector'
            ? 'Dial_Selector'
            : obj.name.startsWith('Knob_')
              ? obj.name
              : parentName.replace(/^Pivot_/, '');
        const pivot = pivots.get(`Pivot_${controlId}`) ?? obj.parent ?? obj;
        if (!entry.knobs[controlId]) {
          entry.knobs[controlId] = {
            id: controlId,
            pivot,
            baseZ: pivot.position.z,
            curAngle: pivot.rotation.z,
            targetAngle: pivot.rotation.z,
            pressAnim: 0,
            detentAccum: 0,
          };
        }
        obj.userData.instrumentId = entry.id;
        obj.userData.catalogId = entry.catalogId;
        obj.userData.controlId = controlId;
        obj.userData.controlType = 'knob';
        obj.userData.controlPivot = pivot;
        entry.interactiveMeshes.push(obj);
        entry.bodyMeshes.push(obj);
        return;
      }

      // 5. Front Panel Buttons (capture dedicated emissive-capable materials for active backlit glow!)
      if (obj.name.startsWith('Btn_') || parentName.startsWith('Pivot_Btn_')) {
        const controlId = obj.name.startsWith('Btn_')
          ? obj.name
          : parentName.replace(/^Pivot_/, '');
        const pivot = pivots.get(`Pivot_${controlId}`) ?? obj.parent ?? obj;
        if (!entry.buttons[controlId]) {
          entry.buttons[controlId] = {
            id: controlId,
            pivot,
            baseZ: pivot.position.z,
            pressAnim: 0,
            mats: [],
          };
        }
        const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of rawMats) {
          if (m instanceof THREE.MeshStandardMaterial && !entry.buttons[controlId].mats.includes(m)) {
            entry.buttons[controlId].mats.push(m);
          }
        }
        obj.userData.instrumentId = entry.id;
        obj.userData.catalogId = entry.catalogId;
        obj.userData.controlId = controlId;
        obj.userData.controlType = 'button';
        obj.userData.controlPivot = pivot;
        entry.interactiveMeshes.push(obj);
        entry.bodyMeshes.push(obj);
        return;
      }

      // 6. Regular instrument chassis mesh (clicking enters Focus-Lock!)
      obj.userData.entityKind = 'instrument';
      obj.userData.entityId = entry.id;
      entry.bodyMeshes.push(obj);
    });
  }

  private refreshWorldBox(entry: ManagedBenchInstrument): void {
    entry.root.updateMatrixWorld(true);
    entry.worldBox.makeEmpty();
    if (entry.model) {
      entry.worldBox.setFromObject(entry.model);
      entry.worldBox.expandByScalar(0.005);
    } else {
      const c = entry.root.position;
      entry.worldBox.setFromCenterAndSize(
        new THREE.Vector3(c.x, 0.1, c.z - 0.1),
        new THREE.Vector3(0.28, 0.22, 0.28)
      );
    }
  }

  /** Compute ergonomic front-panel Focus-Lock camera pose for PSU, AC Source, or DMM */
  getFocusCameraPose(instrumentId: string): { pos: THREE.Vector3; target: THREE.Vector3 } | null {
    const entry = this.managed.get(instrumentId);
    if (!entry) return null;
    entry.root.updateMatrixWorld(true);

    let localPos: THREE.Vector3;
    let localTarget: THREE.Vector3;

    if (entry.catalogId === 'inst-matrix-psu') {
      localPos = new THREE.Vector3(0.0, 0.092, 0.43);
      localTarget = new THREE.Vector3(0.0, 0.08, 0.0);
    } else if (entry.catalogId === 'inst-aps-500x') {
      localPos = new THREE.Vector3(0.0, 0.105, 0.41);
      localTarget = new THREE.Vector3(0.0, 0.094, 0.0);
    } else if (entry.catalogId === 'inst-rigol-dg1022z') {
      localPos = new THREE.Vector3(0.0, 0.088, 0.39);
      localTarget = new THREE.Vector3(0.0, 0.072, 0.0);
    } else if (entry.catalogId === 'inst-rigol-dsa815') {
      localPos = new THREE.Vector3(0.0, 0.112, 0.46);
      localTarget = new THREE.Vector3(0.0, 0.096, 0.0);
    } else if (entry.catalogId === 'inst-rf-field-meter') {
      localPos = new THREE.Vector3(0.0, 0.098, 0.29);
      localTarget = new THREE.Vector3(0.0, 0.092, 0.0);
    } else {
      // Compact 0.68x ROLLS MU118 handheld DMM (upright facing +Z, height 0.1299 m, width 0.0611 m)
      localPos = new THREE.Vector3(0.0, 0.068, 0.285);
      localTarget = new THREE.Vector3(0.0, 0.056, 0.0);
    }

    return {
      pos: localPos.applyMatrix4(entry.root.matrixWorld),
      target: localTarget.applyMatrix4(entry.root.matrixWorld),
    };
  }

  /** Export chassis 3D AABBs for WireRouter3D's global cable-obstacle separation solver */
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

  /** World-space anchor provider for WireRouter3D to connect banana cables & test leads */
  getLeadAnchors(): BenchLeadAnchors {
    const findEntry = (catId: BenchInstrumentCatalogId) => {
      for (const e of this.managed.values()) {
        if (e.catalogId === catId) return e;
      }
      return null;
    };

    const resolve = (catId: BenchInstrumentCatalogId, termKey: string): BenchLeadAnchorPoint | null => {
      const entry = findEntry(catId);
      if (!entry) return null;
      const local = entry.terminalLocalPos[termKey];
      if (!local) return null;
      entry.root.updateMatrixWorld(true);
      const pos = local.clone().applyMatrix4(entry.root.matrixWorld);
      const forward = new THREE.Vector3(0, 0, 1)
        .applyQuaternion(entry.root.getWorldQuaternion(new THREE.Quaternion()))
        .normalize();
      return { pos, forward };
    };

    return {
      getPsuTerminal: (ch, polarity) =>
        resolve('inst-matrix-psu', ch === 1 ? (polarity === 'pos' ? 'CH1+' : 'CH1-') : polarity === 'pos' ? 'CH2+' : 'CH2-'),
      getAcTerminal: (terminal) =>
        resolve('inst-aps-500x', terminal === 'hot' ? 'L' : 'N'),
      getDmmTerminal: (terminal) =>
        resolve('inst-rolls-mu118', terminal === 'red' ? 'VOhm' : 'COM'),
      getFuncGenTerminal: (ch) =>
        resolve('inst-rigol-dg1022z', ch === 1 ? 'Port_CH1' : 'Port_CH2'),
      getSpectrumTerminal: (port) =>
        resolve('inst-rigol-dsa815', port === 'rfin' ? 'Port_RF_IN' : 'Port_TG_OUT'),
    };
  }

  // ==================== PLACEMENT GHOST PREVIEW ====================

  updatePlacementGhost(
    catalogId: BenchInstrumentCatalogId | null,
    worldPt: THREE.Vector3 | null,
    rotationDeg: number,
    excludeId?: string
  ): {
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    if (!catalogId || !worldPt) {
      this.hidePlacementGhost();
      return null;
    }

    if (this.ghostCatalogId !== catalogId && this.ghostLoadingId !== catalogId) {
      void this.ensureGhostModel(catalogId);
    }

    const rotY = (rotationDeg * Math.PI) / 180;
    const state = useStudioStore.getState();
    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'instrument',
        catalogId,
        x: worldPt.x,
        z: worldPt.z,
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
    const ghostBaseY = getInstrumentSupportSurfaceY(worldPt.x, worldPt.z);
    this.ghostGroup.position.set(worldPt.x, ghostBaseY + 0.002, worldPt.z);
    this.ghostGroup.rotation.set(0, rotY, 0);
    if (this.ghostModel) {
      setGhostTint(this.ghostModel, valid ? 0x38bdf8 : 0xff3b4e, valid ? 0.44 : 0.64);
    }
    this.lastGhostPos = { x: worldPt.x, z: worldPt.z, rotationY: rotY, valid, collision };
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

  private async ensureGhostModel(catalogId: BenchInstrumentCatalogId): Promise<void> {
    this.ghostLoadingId = catalogId;
    try {
      const gltf = await AssetLoader.loadGltf(INSTRUMENT_GLB[catalogId]);
      if (this.disposed || this.ghostLoadingId !== catalogId) return;
      if (this.ghostModel) {
        this.ghostGroup.remove(this.ghostModel);
        disposeObjectSubtree(this.ghostModel);
      }
      const ghost = createGhostFromTemplate(gltf.scene, 0x38bdf8, 0.44);
      setGhostTint(ghost, 0x38bdf8, 0.44);
      this.ghostModel = ghost;
      this.ghostCatalogId = catalogId;
      this.ghostGroup.add(ghost);
    } catch {
      // ignore
    }
  }

  // ==================== BOX3-CULLED RAYCASTING & DAW INTERACTION ====================

  raycastInteractive(raycaster: THREE.Raycaster): BenchInteractiveHit | null {
    if (this.managed.size === 0) return null;
    const candidates: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (entry.interactiveMeshes.length === 0) continue;
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      for (const m of entry.interactiveMeshes) candidates.push(m);
    }
    if (candidates.length === 0) return null;
    const hits = raycaster.intersectObjects(candidates, false);
    if (hits.length === 0) return null;

    const u = hits[0].object.userData;
    if (!u.instrumentId || !u.controlId || !u.catalogId) return null;
    return {
      instrumentId: u.instrumentId as string,
      catalogId: u.catalogId as BenchInstrumentCatalogId,
      controlId: u.controlId as string,
      controlType: u.controlType as 'knob' | 'button' | 'bnc',
      pivot: (u.controlPivot as THREE.Object3D) ?? hits[0].object,
    };
  }

  raycastBodyId(raycaster: THREE.Raycaster): string | null {
    if (this.managed.size === 0) return null;
    const candidates: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (entry.bodyMeshes.length === 0) continue;
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      for (const m of entry.bodyMeshes) candidates.push(m);
    }
    if (candidates.length === 0) return null;
    const hits = raycaster.intersectObjects(candidates, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.entityId as string | undefined) ?? null;
  }

  setHoveredControl(
    hit: BenchInteractiveHit | null,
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
      const ring = entry.hoverRing;
      entry.root.updateMatrixWorld(true);
      hit.pivot.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      hit.pivot.getWorldPosition(wp);
      entry.root.worldToLocal(wp);
      const isCompactDmm = entry.catalogId === 'inst-rolls-mu118';
      const isFineKnob = hit.controlId.endsWith('_Fine');
      ring.position.set(wp.x, wp.y, wp.z + (isCompactDmm ? 0.006 : isFineKnob ? 0.0095 : 0.0085));
      ring.scale.setScalar(
        hit.controlId === 'Dial_Selector'
          ? 1.5
          : isFineKnob
            ? 0.85
            : hit.controlType === 'knob'
              ? 1.15
              : hit.controlType === 'bnc'
                ? isCompactDmm
                  ? 0.52
                  : 0.72
                : isCompactDmm
                  ? 0.62
                  : 0.85
      );
      ring.visible = true;
    }

    const meta = CONTROL_LABELS[`${hit.catalogId}:${hit.controlId}`] ?? {
      titleEn: hit.controlId,
      titleFa: hit.controlId,
      hintEn: 'Click or Scroll',
      hintFa: 'کلیک یا اسکرول',
    };

    let hintEn = meta.hintEn;
    let hintFa = meta.hintFa;

    if (hit.controlType === 'knob' && camera && pointerNdcX !== undefined) {
      const side = classifyKnobSide(hit.pivot, pointerNdcX, camera);
      const st = useStudioStore.getState();
      if (hit.catalogId === 'inst-matrix-psu') {
        if (hit.controlId === 'Knob_CH1_Voltage' || hit.controlId === 'Knob_CH2_Voltage') {
          const h = formatKnobSideHint(side, '−1.0 V', '+1.0 V', '−1.0 V', '+1.0 V');
          hintEn = h.hintEn;
          hintFa = h.hintFa;
        } else if (
          hit.controlId === 'Knob_CH1_Voltage_Fine' ||
          hit.controlId === 'Knob_CH2_Voltage_Fine'
        ) {
          const h = formatKnobSideHint(side, '−0.1 V', '+0.1 V', '−0.1 V', '+0.1 V');
          hintEn = h.hintEn;
          hintFa = h.hintFa;
        } else if (hit.controlId === 'Knob_CH1_Current' || hit.controlId === 'Knob_CH2_Current') {
          const h = formatKnobSideHint(side, '−0.05 A', '+0.05 A', '−0.05 A', '+0.05 A');
          hintEn = h.hintEn;
          hintFa = h.hintFa;
        }
      } else if (hit.catalogId === 'inst-aps-500x') {
        const fine = Boolean(st.acSource.fineMode);
        if (hit.controlId === 'Knob_AC_Vrms') {
          const stepStr = fine ? '0.1 V' : '1.0 V';
          const h = formatKnobSideHint(side, `−${stepStr}`, `+${stepStr}`);
          hintEn = h.hintEn;
          hintFa = h.hintFa;
        } else if (hit.controlId === 'Knob_AC_Freq') {
          const stepLabel = describeAcFreqAtomicStep(st.acSource.freqHz, side, fine);
          const h = formatKnobSideHint(side, stepLabel, stepLabel);
          hintEn = h.hintEn;
          hintFa = h.hintFa;
        }
      } else if (hit.catalogId === 'inst-rolls-mu118' && hit.controlId === 'Dial_Selector') {
        const h = formatKnobSideHint(
          side,
          'Prev range (CCW)',
          'Next range (CW)',
          'رنج قبلی (پادساعتگرد)',
          'رنج بعدی (ساعتگرد)'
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

  handleControlClick(hit: BenchInteractiveHit): void {
    const entry = this.managed.get(hit.instrumentId);
    if (!entry) return;

    const btn = entry.buttons[hit.controlId];
    if (btn) btn.pressAnim = 1.0;

    const store = useStudioStore.getState();

    // Terminal clicks start unified breadboard lead placement!
    if (hit.controlType === 'bnc') {
      const target = this.terminalToLeadTarget(hit.catalogId, hit.controlId);
      if (target) {
        this.audio.playDetentTick();
        store.startConnectingLead(target);
      }
      return;
    }

    // --- MATRIX MPS-3005H-3 PSU Buttons ---
    if (hit.catalogId === 'inst-matrix-psu') {
      if (hit.controlId === 'Btn_Power') {
        this.audio.playButtonClick('power');
        store.togglePsuPower();
      } else if (hit.controlId === 'Btn_Output1') {
        this.audio.playButtonClick('power');
        store.setPsuActiveCh(1);
        store.togglePsuOutput();
      } else if (hit.controlId === 'Btn_Output2') {
        this.audio.playButtonClick('power');
        store.setPsuActiveCh(2);
        store.togglePsuOutput();
      } else if (hit.controlId === 'Btn_TrackMode') {
        this.audio.playButtonClick('button');
        store.setPsuActiveCh(store.psu.activeCh === 1 ? 2 : 1);
      }
      return;
    }

    // --- APS-500X AC Function / Power Source Clean Buttons (Phase 35) ---
    if (hit.catalogId === 'inst-aps-500x') {
      if (hit.controlId === 'Btn_Power') {
        this.audio.playButtonClick('power');
        store.toggleAcPower();
      } else if (hit.controlId === 'Btn_AC_Output') {
        this.audio.playButtonClick('power');
        store.toggleAcOutput();
      } else if (hit.controlId === 'Btn_Wave_Sine') {
        this.audio.playButtonClick('button');
        store.setAcWaveform('sine');
      } else if (hit.controlId === 'Btn_Wave_Square') {
        this.audio.playButtonClick('button');
        store.setAcWaveform('square');
      } else if (hit.controlId === 'Btn_Wave_Triangle') {
        this.audio.playButtonClick('button');
        store.setAcWaveform('triangle');
      } else if (hit.controlId === 'Btn_Range_Down') {
        this.audio.playDetentTick();
        store.stepAcFreqDecade(-1);
      } else if (hit.controlId === 'Btn_Range_Up') {
        this.audio.playDetentTick();
        store.stepAcFreqDecade(1);
      } else if (hit.controlId === 'Btn_Fine') {
        this.audio.playButtonClick('button');
        store.toggleAcFineMode();
      } else {
        this.audio.playButtonClick('button');
      }
      return;
    }

    // --- ROLLS MU118 DMM Buttons ---
    if (hit.catalogId === 'inst-rolls-mu118') {
      if (hit.controlId === 'Btn_HoldSel') {
        this.audio.playButtonClick('button');
        store.toggleDmmHold();
      } else if (hit.controlId === 'Btn_Backlight') {
        this.audio.playButtonClick('button');
        store.toggleDmmBacklight();
        const nextDmm = useStudioStore.getState().multimeter;
        this.dmmBacklightOn = Boolean(nextDmm.backlightOn);
        this.dmmScreenMat.emissiveIntensity =
          nextDmm.power && nextDmm.mode !== 'OFF' ? (this.dmmBacklightOn ? 0.96 : 0.35) : 0.08;
        this.renderDmmScreen(nextDmm, true);
      }
      return;
    }

    // --- RIGOL DG1022Z DDS Function Generator Buttons ---
    if (hit.catalogId === 'inst-rigol-dg1022z') {
      const ch = store.funcGen.activeCh;
      this.audio.playButtonClick(hit.controlId === 'Btn_Power' ? 'power' : 'button');
      if (hit.controlId === 'Btn_Power') store.toggleFuncGenPower();
      else if (hit.controlId === 'Btn_Ch1') store.toggleFuncGenChannel(1);
      else if (hit.controlId === 'Btn_Ch2') store.toggleFuncGenChannel(2);
      else if (hit.controlId === 'Btn_Sine') store.setFuncGenWaveform(ch, 'sine');
      else if (hit.controlId === 'Btn_Square') store.setFuncGenWaveform(ch, 'square');
      else if (hit.controlId === 'Btn_Ramp') store.setFuncGenWaveform(ch, 'ramp');
      else if (hit.controlId === 'Btn_Pulse') store.setFuncGenWaveform(ch, 'pulse');
      else if (hit.controlId === 'Btn_Noise') store.setFuncGenWaveform(ch, 'noise');
      else if (hit.controlId === 'Btn_Arb') store.setFuncGenWaveform(ch, 'triangle');
      else if (hit.controlId === 'Btn_Mod') {
        const order = ['none', 'AM', 'FM', 'FSK', 'PWM'] as const;
        const idx = order.indexOf(store.funcGen.modType);
        store.setFuncGenModType(order[(idx + 1) % order.length]);
      } else if (hit.controlId === 'Btn_Sweep') {
        store.setFuncGenSynthMode(store.funcGen.synthMode === 'sweep' ? 'cw' : 'sweep');
      } else if (hit.controlId === 'Btn_Utility') {
        store.toggleFuncGenLoadImpedance(ch);
      }
      return;
    }

    // --- RIGOL DSA815-TG RF Spectrum Analyzer Buttons ---
    if (hit.catalogId === 'inst-rigol-dsa815') {
      this.audio.playButtonClick(hit.controlId === 'Btn_Power' ? 'power' : 'button');
      if (hit.controlId === 'Btn_Power') store.toggleSpectrumPower();
      else if (hit.controlId === 'Btn_Preset') store.presetSpectrumAnalyzer();
      else if (hit.controlId === 'Btn_Auto') store.autoTuneSpectrumToPeak();
      else if (hit.controlId === 'Btn_Peak') store.stepSpectrumNextPeak();
      else if (hit.controlId === 'Btn_MkrTo') store.setSpectrumPeakToCenter();
      else if (hit.controlId === 'Btn_Marker') store.toggleSpectrumDeltaMarker();
      else if (hit.controlId === 'Btn_Freq') store.setSpectrumPeakToCenter();
      else if (hit.controlId === 'Btn_Span') {
        const cur = store.spectrumAnalyzer.spanHz;
        const next = cur >= 500_000_000 ? 2_000_000 : cur >= 50_000_000 ? 1_500_000_000 : cur * 5;
        store.setSpectrumSpanHz(next);
      } else if (hit.controlId === 'Btn_Ampt') {
        store.toggleSpectrumPreamp();
      } else if (hit.controlId === 'Btn_BW') {
        const rbws = [100, 1_000, 10_000, 100_000, 1_000_000];
        const idx = rbws.findIndex((r) => r >= store.spectrumAnalyzer.rbwHz);
        store.setSpectrumRbwHz(rbws[((idx < 0 ? 2 : idx) + 1) % rbws.length]);
      } else if (hit.controlId === 'Btn_Sweep') {
        store.toggleSpectrumZeroSpan();
      } else if (hit.controlId === 'Btn_TG') {
        store.toggleSpectrumTg();
      } else if (hit.controlId === 'Btn_Waterfall') {
        store.toggleSpectrumWaterfall();
      } else if (hit.controlId === 'Btn_AirSense') {
        store.toggleSpectrumAirSense();
      } else if (hit.controlId === 'Btn_Trace') {
        const modes = ['clear-write', 'max-hold', 'average', 'freeze'] as const;
        const cur = store.spectrumAnalyzer.traceMode ?? 'clear-write';
        store.setSpectrumTraceMode(modes[(modes.indexOf(cur) + 1) % modes.length]);
      }
      return;
    }

    // --- CIRCUITLOFT SMP-6G Handheld 3-Axis RF Field Analyzer Buttons ---
    if (hit.catalogId === 'inst-rf-field-meter') {
      this.audio.playButtonClick(hit.controlId === 'Btn_Power' ? 'power' : 'button');
      if (hit.controlId === 'Btn_Power') store.toggleRfFieldMeterPower();
      else if (hit.controlId === 'Btn_Mode') store.cycleRfFieldMeterMode();
      else if (hit.controlId === 'Btn_Axis') store.cycleRfFieldMeterAxis();
      else if (hit.controlId === 'Btn_Band') store.cycleRfFieldMeterBand();
      else if (hit.controlId === 'Btn_Peak') store.toggleRfFieldMeterPeakHold();
      else if (hit.controlId === 'Btn_Unit') store.toggleRfFieldMeterUnit();
      else if (hit.controlId === 'Btn_Hold') store.toggleRfFieldMeterFreeze();
      else if (hit.controlId === 'Btn_Alarm') store.cycleRfFieldMeterAlarmThreshold();
      else if (hit.controlId === 'Btn_Wave3D') store.toggleRfWaveView();
    }
  }

  private terminalToLeadTarget(
    catalogId: BenchInstrumentCatalogId,
    controlId: string
  ): LeadConnectTarget | null {
    if (catalogId === 'inst-matrix-psu') {
      if (controlId === 'Term_CH1_Pos') return { instrument: 'psu', channel: 1, polarity: 'pos' };
      if (controlId === 'Term_CH1_Neg') return { instrument: 'psu', channel: 1, polarity: 'neg' };
      if (controlId === 'Term_CH2_Pos') return { instrument: 'psu', channel: 2, polarity: 'pos' };
      if (controlId === 'Term_CH2_Neg') return { instrument: 'psu', channel: 2, polarity: 'neg' };
    } else if (catalogId === 'inst-aps-500x') {
      if (controlId === 'Term_AC_Hot') return { instrument: 'ac', terminal: 'hot' };
      if (controlId === 'Term_AC_Neutral') return { instrument: 'ac', terminal: 'neutral' };
    } else if (catalogId === 'inst-rolls-mu118') {
      if (controlId === 'Term_DMM_Red') return { instrument: 'dmm', terminal: 'red' };
      if (controlId === 'Term_DMM_Black') return { instrument: 'dmm', terminal: 'black' };
    } else if (catalogId === 'inst-rigol-dg1022z') {
      if (controlId === 'Port_CH1') return { instrument: 'funcgen', channel: 1, polarity: 'sig' };
      if (controlId === 'Port_CH2') return { instrument: 'funcgen', channel: 2, polarity: 'sig' };
    } else if (catalogId === 'inst-rigol-dsa815') {
      if (controlId === 'Port_RF_IN') return { instrument: 'spectrum', port: 'rfin' };
      if (controlId === 'Port_TG_OUT') return { instrument: 'spectrum', port: 'tgout' };
    }
    return null;
  }

  handleKnobWheel(hit: BenchInteractiveHit, deltaY: number): void {
    const dir: KnobSide = deltaY < 0 ? 1 : -1;
    this.applyKnobStep(hit.instrumentId, hit.catalogId, hit.controlId, dir);
  }

  beginKnobDrag(
    hit: BenchInteractiveHit,
    clientX: number,
    clientY: number,
    clickSide: KnobSide = 1
  ): void {
    this.activeKnobDrag = {
      instrumentId: hit.instrumentId,
      catalogId: hit.catalogId,
      controlId: hit.controlId,
      lastX: clientX,
      lastY: clientY,
      totalMove: 0,
      dragAccum: 0,
      clickSide,
    };
  }

  moveKnobDrag(clientX: number, clientY: number): boolean {
    if (!this.activeKnobDrag) return false;
    const dx = clientX - this.activeKnobDrag.lastX;
    const dy = this.activeKnobDrag.lastY - clientY; // Drag UP = increase
    this.activeKnobDrag.lastX = clientX;
    this.activeKnobDrag.lastY = clientY;
    this.activeKnobDrag.totalMove += Math.hypot(dx, dy);

    const rawDelta = dy + dx * 0.35;
    this.activeKnobDrag.dragAccum += rawDelta;
    const thresh = this.activeKnobDrag.controlId === 'Dial_Selector' ? 28 : 14;
    const totalSteps = Math.trunc(this.activeKnobDrag.dragAccum / thresh);
    if (totalSteps !== 0) {
      this.activeKnobDrag.dragAccum -= totalSteps * thresh;
      this.applyKnobSteps(
        this.activeKnobDrag.instrumentId,
        this.activeKnobDrag.catalogId,
        this.activeKnobDrag.controlId,
        totalSteps
      );
    }
    return true;
  }

  endKnobDrag(): boolean {
    if (!this.activeKnobDrag) return false;
    const { instrumentId, catalogId, controlId, totalMove, clickSide } = this.activeKnobDrag;
    this.activeKnobDrag = null;

    // Universal Left-Half (-1) / Right-Half (+1) short click-step by 1 smallest atomic unit!
    if (totalMove < 5) {
      const entry = this.managed.get(instrumentId);
      const knob = entry?.knobs[controlId];
      if (knob) knob.pressAnim = 1.0;
      this.applyKnobStep(instrumentId, catalogId, controlId, clickSide);
    }
    // Guarantee final crisp PSU display texture flush right when drag ends
    if (catalogId === 'inst-matrix-psu') {
      this.renderPsuScreen(useStudioStore.getState().psu, true);
    }
    return true;
  }

  isDraggingKnob(): boolean {
    return this.activeKnobDrag !== null;
  }

  private applyKnobStep(
    instrumentId: string,
    catalogId: BenchInstrumentCatalogId,
    controlId: string,
    dir: KnobSide
  ): void {
    this.applyKnobSteps(instrumentId, catalogId, controlId, dir);
  }

  private applyKnobSteps(
    instrumentId: string,
    catalogId: BenchInstrumentCatalogId,
    controlId: string,
    deltaSteps: number
  ): void {
    if (!Number.isFinite(deltaSteps) || deltaSteps === 0) return;
    const store = useStudioStore.getState();
    const entry = this.managed.get(instrumentId);
    const knob = entry?.knobs[controlId];
    const dir: KnobSide = deltaSteps >= 0 ? 1 : -1;

    // Only apply free spin to non-PSU knobs; PSU knobs track exact mechanical stop angle in syncPsuHardware
    if (knob && controlId !== 'Dial_Selector' && catalogId !== 'inst-matrix-psu') {
      knob.targetAngle -= deltaSteps * 0.24;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastDetentAudioMs >= 42) {
      this.lastDetentAudioMs = nowMs;
      this.audio.playDetentTick();
    }

    if (catalogId === 'inst-matrix-psu') {
      if (!store.psu.power) return;
      if (controlId === 'Knob_CH1_Voltage') {
        if (store.psu.activeCh !== 1) store.setPsuActiveCh(1);
        store.stepPsuVoltageCoarse(1, deltaSteps);
      } else if (controlId === 'Knob_CH1_Voltage_Fine') {
        if (store.psu.activeCh !== 1) store.setPsuActiveCh(1);
        store.stepPsuVoltageFine(1, deltaSteps);
      } else if (controlId === 'Knob_CH1_Current') {
        if (store.psu.activeCh !== 1) store.setPsuActiveCh(1);
        store.stepPsuCurrentAtomic(1, deltaSteps);
      } else if (controlId === 'Knob_CH2_Voltage') {
        if (store.psu.activeCh !== 2) store.setPsuActiveCh(2);
        store.stepPsuVoltageCoarse(2, deltaSteps);
      } else if (controlId === 'Knob_CH2_Voltage_Fine') {
        if (store.psu.activeCh !== 2) store.setPsuActiveCh(2);
        store.stepPsuVoltageFine(2, deltaSteps);
      } else if (controlId === 'Knob_CH2_Current') {
        if (store.psu.activeCh !== 2) store.setPsuActiveCh(2);
        store.stepPsuCurrentAtomic(2, deltaSteps);
      }
      return;
    }

    if (catalogId === 'inst-aps-500x') {
      if (!store.acSource.power) return;
      const clampedSteps = Math.min(Math.abs(deltaSteps), 6);
      if (controlId === 'Knob_AC_Vrms') {
        for (let i = 0; i < clampedSteps; i++) store.stepAcVrmsAtomic(dir);
      } else if (controlId === 'Knob_AC_Freq') {
        for (let i = 0; i < clampedSteps; i++) store.stepAcFreqAtomic(dir);
      }
      return;
    }

    if (catalogId === 'inst-rolls-mu118' && controlId === 'Dial_Selector') {
      store.stepDmmMode(dir >= 0 ? 1 : -1);
      return;
    }

    if (catalogId === 'inst-rigol-dg1022z' && controlId === 'Knob_Main_Dial') {
      if (!store.funcGen.power) return;
      const ch = store.funcGen.activeCh;
      const curF = (ch === 1 ? store.funcGen.ch1 : store.funcGen.ch2).freqHz;
      const exp = Math.floor(Math.log10(Math.max(10, curF)));
      const step = Math.pow(10, Math.max(0, exp - 1));
      store.setFuncGenFreqHz(ch, Math.max(1, Math.min(25_000_000, curF + deltaSteps * step)));
      return;
    }

    if (catalogId === 'inst-rigol-dsa815' && controlId === 'Knob_Center_Freq') {
      if (!store.spectrumAnalyzer.power) return;
      const curCf = store.spectrumAnalyzer.centerFreqHz;
      const step = Math.max(1_000, Math.round(store.spectrumAnalyzer.spanHz * 0.05));
      store.setSpectrumCenterFreqHz(
        Math.max(9_000, Math.min(1_500_000_000, curCf + deltaSteps * step))
      );
    }
  }

  // ==================== HARDWARE LEDs & KNOB SYNC ====================

  syncPsuHardware(psu: PsuState): void {
    const blinkOn = Math.floor(this.blinkClock * 6) % 2 === 0;
    for (const entry of this.managed.values()) {
      if (entry.catalogId !== 'inst-matrix-psu') continue;

      const setLed = (name: string, hex: number, intensity: number) => {
        const m = entry.leds[name];
        if (!m) return;
        m.emissive.setHex(hex);
        m.emissiveIntensity = intensity;
      };

      const on = psu.power && psu.outputEnabled;
      setLed('LED_CH1_CV', 0x22c55e, on && psu.ch1Mode === 'CV' ? 1.8 : 0.04);
      setLed(
        'LED_CH1_CC',
        psu.ch1Mode === 'SHORT' ? 0xef4444 : 0xf59e0b,
        on && psu.ch1Mode === 'SHORT' ? (blinkOn ? 2.4 : 0.2) : on && psu.ch1Mode === 'CC' ? 1.9 : 0.04
      );
      setLed('LED_CH2_CV', 0x22c55e, on && psu.ch2Mode === 'CV' ? 1.8 : 0.04);
      setLed(
        'LED_CH2_CC',
        psu.ch2Mode === 'SHORT' ? 0xef4444 : 0xf59e0b,
        on && psu.ch2Mode === 'SHORT' ? (blinkOn ? 2.4 : 0.2) : on && psu.ch2Mode === 'CC' ? 1.9 : 0.04
      );
      setLed('LED_CH3_Overload', 0xef4444, psu.shortActive && blinkOn ? 2.4 : 0.04);
      setLed('LED_Track', 0x38bdf8, psu.power ? 1.3 : 0.03);

      // Sync coarse (0..30 V) & fine (strictly 1 turn across 0.0..0.9 V) knob visual angles
      const ch1Int = Math.floor(psu.ch1V + 1e-6);
      const ch1Tenths = Math.min(9, Math.max(0, Math.round((psu.ch1V - ch1Int) * 10)));
      const ch2Int = Math.floor(psu.ch2V + 1e-6);
      const ch2Tenths = Math.min(9, Math.max(0, Math.round((psu.ch2V - ch2Int) * 10)));

      const k1v = entry.knobs['Knob_CH1_Voltage'];
      if (k1v) k1v.targetAngle = -(ch1Int / 30) * Math.PI * 1.65;
      const k1vf = entry.knobs['Knob_CH1_Voltage_Fine'];
      if (k1vf) k1vf.targetAngle = -(ch1Tenths / 9) * Math.PI * 1.5;
      const k1i = entry.knobs['Knob_CH1_Current'];
      if (k1i) k1i.targetAngle = -(psu.ch1ILim / 5) * Math.PI * 1.65;
      const k2v = entry.knobs['Knob_CH2_Voltage'];
      if (k2v) k2v.targetAngle = -(ch2Int / 30) * Math.PI * 1.65;
      const k2vf = entry.knobs['Knob_CH2_Voltage_Fine'];
      if (k2vf) k2vf.targetAngle = -(ch2Tenths / 9) * Math.PI * 1.5;
      const k2i = entry.knobs['Knob_CH2_Current'];
      if (k2i) k2i.targetAngle = -(psu.ch2ILim / 5) * Math.PI * 1.65;
    }

    this.renderPsuScreen(psu, false);
  }

  syncAcHardware(ac: AcSourceState): void {
    const blinkOn = Math.floor(this.blinkClock * 6) % 2 === 0;
    for (const entry of this.managed.values()) {
      if (entry.catalogId !== 'inst-aps-500x') continue;
      const setLed = (name: string, hex: number, intensity: number) => {
        const m = entry.leds[name];
        if (!m) return;
        m.emissive.setHex(hex);
        m.emissiveIntensity = intensity;
      };
      setLed('LED_Power', 0x22c55e, ac.power ? 1.8 : 0.03);
      setLed('LED_OCP', 0xef4444, ac.ocpShort ? (blinkOn ? 2.5 : 0.25) : 0.04);
      setLed('LED_OVP', 0xf59e0b, ac.outputEnabled && ac.vrms >= 200 ? 0.9 : 0.04);

      // Crisp emissive illumination on active waveform bank, FINE mode, and AC OUTPUT buttons!
      const setBtnGlow = (btnId: string, hex: number, intensity: number) => {
        const b = entry.buttons[btnId];
        if (!b) return;
        for (const m of b.mats) {
          m.emissive.setHex(hex);
          m.emissiveIntensity = intensity;
        }
      };
      setBtnGlow('Btn_Wave_Sine', 0x22d3ee, ac.power && ac.waveform === 'sine' ? 0.58 : 0.0);
      setBtnGlow('Btn_Wave_Square', 0x22d3ee, ac.power && ac.waveform === 'square' ? 0.58 : 0.0);
      setBtnGlow('Btn_Wave_Triangle', 0x22d3ee, ac.power && ac.waveform === 'triangle' ? 0.58 : 0.0);
      setBtnGlow('Btn_Fine', 0x38bdf8, ac.power && Boolean(ac.fineMode) ? 0.65 : 0.0);
      setBtnGlow(
        'Btn_AC_Output',
        ac.ocpShort ? 0xef4444 : 0x22c55e,
        ac.power ? (ac.ocpShort ? (blinkOn ? 1.2 : 0.2) : ac.outputEnabled ? 0.72 : 0.0) : 0.0
      );

      // Sync dedicated Vrms & Frequency rotary knob angles smoothly with store values!
      const kVrms = entry.knobs['Knob_AC_Vrms'];
      if (kVrms) {
        kVrms.targetAngle = -(ac.vrms * 0.22);
      }
      const kFreq = entry.knobs['Knob_AC_Freq'];
      if (kFreq) {
        const logF = Math.log10(Math.max(10, ac.freqHz));
        kFreq.targetAngle = -(logF - 1) * Math.PI * 1.45;
      }
    }
    this.renderAcScreen(ac, false);
  }

  syncDmmHardware(dmm: MultimeterState): void {
    const poweredOn = dmm.power && dmm.mode !== 'OFF';
    this.dmmBacklightOn = Boolean(dmm.backlightOn);
    this.dmmScreenMat.emissiveIntensity = poweredOn ? (this.dmmBacklightOn ? 0.96 : 0.35) : 0.08;
    for (const entry of this.managed.values()) {
      if (entry.catalogId !== 'inst-rolls-mu118') continue;
      const dial = entry.knobs['Dial_Selector'];
      if (dial) {
        dial.targetAngle = poweredOn ? (DMM_DIAL_ANGLES[dmm.mode] ?? 0) : DMM_DIAL_ANGLES.OFF;
      }
    }
    this.renderDmmScreen(dmm, false);
  }

  // ==================== LIVE 2D INSTRUMENT SCREENS (CHANGE-DRIVEN!) ====================

  private renderPsuScreen(psu: PsuState, force: boolean): void {
    const blink = psu.shortActive ? Math.floor(this.blinkClock * 5) % 2 : 0;
    const sig = [
      psu.power ? 1 : 0,
      psu.outputEnabled ? 1 : 0,
      psu.activeCh,
      psu.ch1V.toFixed(2),
      psu.ch1ILim.toFixed(2),
      psu.ch1ActualV.toFixed(2),
      psu.ch1ActualA.toFixed(3),
      psu.ch1Mode,
      psu.ch2V.toFixed(2),
      psu.ch2ILim.toFixed(2),
      psu.ch2ActualV.toFixed(2),
      psu.ch2ActualA.toFixed(3),
      psu.ch2Mode,
      blink,
    ].join('|');

    if (!force && sig === this.lastPsuScreenSig) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && this.activeKnobDrag && nowMs - this.lastPsuScreenUploadMs < 45) return;
    this.lastPsuScreenUploadMs = nowMs;
    this.lastPsuScreenSig = sig;

    const ctx = this.psuCtx;
    const W = this.psuCanvas.width;
    const H = this.psuCanvas.height;

    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    if (!psu.power) {
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MATRIX MPS-3005H-3   •   STANDBY', W / 2, H / 2 + 10);
      ctx.textAlign = 'left';
      this.psuTex.needsUpdate = true;
      this.screenUpdatedFlag = true;
      return;
    }

    const drawChannelBlock = (
      x0: number,
      chLabel: string,
      isActive: boolean,
      vSet: number,
      iLim: number,
      vAct: number,
      iAct: number,
      mode: PsuState['ch1Mode']
    ) => {
      const showLive = psu.outputEnabled && mode !== 'OFF';
      const vStr = (showLive ? vAct : vSet).toFixed(2).padStart(5, ' ');
      const iStr = (showLive ? iAct : iLim).toFixed(2).padStart(4, ' ');

      // Subtle active channel frame
      ctx.fillStyle = '#0d1118';
      drawRoundRect(ctx, x0, 12, 484, 168, 8);
      ctx.fill();
      ctx.strokeStyle =
        mode === 'SHORT'
          ? blink
            ? '#ef4444'
            : '#7f1d1d'
          : isActive
            ? '#334155'
            : '#18202c';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Header row: CH label + CV/CC/SHORT/SET badge
      ctx.fillStyle = isActive ? '#e2e8f0' : '#64748b';
      ctx.font = 'bold 20px "Segoe UI", sans-serif';
      ctx.fillText(chLabel, x0 + 16, 38);

      ctx.fillStyle = '#64748b';
      ctx.font = '16px Consolas, monospace';
      ctx.fillText(`SET ${vSet.toFixed(1)}V / ${iLim.toFixed(2)}A`, x0 + 82, 37);

      // Mode pill
      let pillBg = '#1e293b';
      let pillFg = '#94a3b8';
      let pillText = 'OUT OFF';
      if (mode === 'SHORT') {
        pillBg = blink ? '#dc2626' : '#7f1d1d';
        pillFg = '#ffffff';
        pillText = 'SHORT!';
      } else if (mode === 'CC') {
        pillBg = '#b45309';
        pillFg = '#fef3c7';
        pillText = 'CC LIM';
      } else if (mode === 'CV' && psu.outputEnabled) {
        pillBg = '#15803d';
        pillFg = '#dcfce7';
        pillText = 'CV ON';
      }
      ctx.fillStyle = pillBg;
      drawRoundRect(ctx, x0 + 366, 18, 104, 28, 6);
      ctx.fill();
      ctx.fillStyle = pillFg;
      ctx.font = 'bold 17px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pillText, x0 + 418, 38);
      ctx.textAlign = 'left';

      // Red Current 7-segment display (Left)
      drawSevenSegString(
        ctx,
        iStr,
        x0 + 18,
        66,
        36,
        74,
        10,
        7.5,
        mode === 'SHORT' ? '#ff2a3c' : showLive ? '#ff4040' : '#b83232',
        '#251014',
        0.1
      );
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.fillText('A', x0 + 168, 140);

      // Green Voltage 7-segment display (Right)
      drawSevenSegString(
        ctx,
        vStr,
        x0 + 216,
        66,
        38,
        74,
        10,
        7.5,
        mode === 'SHORT' ? '#f59e0b' : showLive ? '#22ff66' : '#1fa34a',
        '#0c2416',
        0.1
      );
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.fillText('V', x0 + 448, 140);

      // Sub-caption
      ctx.fillStyle = '#64748b';
      ctx.font = '14px Consolas, monospace';
      ctx.fillText(showLive ? 'LIVE OUTPUT' : 'SETPOINT PREVIEW', x0 + 18, 168);
      ctx.textAlign = 'right';
      ctx.fillStyle = showLive ? '#94a3b8' : '#475569';
      ctx.fillText(`P = ${(vAct * iAct).toFixed(2)} W`, x0 + 466, 168);
      ctx.textAlign = 'left';
    };

    drawChannelBlock(
      18,
      'CH1',
      psu.activeCh === 1,
      psu.ch1V,
      psu.ch1ILim,
      psu.ch1ActualV,
      psu.ch1ActualA,
      psu.ch1Mode
    );
    drawChannelBlock(
      522,
      'CH2',
      psu.activeCh === 2,
      psu.ch2V,
      psu.ch2ILim,
      psu.ch2ActualV,
      psu.ch2ActualA,
      psu.ch2Mode
    );

    this.psuTex.needsUpdate = true;
    this.screenUpdatedFlag = true;
  }

  private bakeAcStaticBackdrop(): void {
    const ctx = this.acStaticCtx;
    const W = this.acStaticCanvas.width;
    const H = this.acStaticCanvas.height;

    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    // Top bar
    ctx.fillStyle = '#101827';
    ctx.fillRect(0, 0, W, 62);
    ctx.strokeStyle = '#273549';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.lineTo(W, 62);
    ctx.stroke();

    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    ctx.fillText('APS-500X', 20, 41);

    // Dual-trace waveform frame
    const gx = 24;
    const gy = 330;
    const gw = W - 48;
    const gh = 220;
    ctx.fillStyle = '#04070c';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);

    // Grid lines
    ctx.strokeStyle = '#1a2434';
    ctx.lineWidth = 1;
    for (let c = 1; c < 8; c++) {
      const x = gx + (gw * c) / 8;
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x, gy + gh);
      ctx.stroke();
    }
    for (let r = 1; r < 4; r++) {
      const y = gy + (gh * r) / 4;
      ctx.strokeStyle = r === 2 ? '#334155' : '#1a2434';
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + gw, y);
      ctx.stroke();
    }
  }

  private renderAcScreen(ac: AcSourceState, force: boolean): void {
    const blink = ac.ocpShort ? Math.floor(this.blinkClock * 5) % 2 : 0;
    const fineMode = Boolean(ac.fineMode);
    const phaseBucket = ac.power && ac.outputEnabled ? Math.floor(this.acWavePhase * 12) : 0;
    const sig = [
      ac.power ? 1 : 0,
      ac.outputEnabled ? 1 : 0,
      ac.vrms.toFixed(1),
      ac.freqHz.toFixed(2),
      ac.waveform,
      ac.currentLimitA.toFixed(2),
      ac.actualVrms.toFixed(1),
      ac.actualIrms.toFixed(3),
      ac.ocpShort ? 1 : 0,
      fineMode ? 1 : 0,
      blink,
      phaseBucket,
    ].join('|');

    if (!force && sig === this.lastAcScreenSig) return;
    this.lastAcScreenSig = sig;

    const ctx = this.acCtx;
    const W = this.acCanvas.width;
    const H = this.acCanvas.height;

    if (!ac.power) {
      ctx.fillStyle = '#06090e';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 28px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('APS-500X   •   STANDBY', W / 2, H / 2);
      ctx.textAlign = 'left';
      this.acTex.needsUpdate = true;
      this.screenUpdatedFlag = true;
      return;
    }

    ctx.drawImage(this.acStaticCanvas, 0, 0);

    // Output / OCP status badge
    const outBg = ac.ocpShort
      ? blink
        ? '#dc2626'
        : '#7f1d1d'
      : ac.outputEnabled
        ? '#15803d'
        : '#334155';
    ctx.fillStyle = outBg;
    drawRoundRect(ctx, 174, 14, 144, 34, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ac.ocpShort ? 'OCP SHORT' : ac.outputEnabled ? 'OUT ON' : 'OUT OFF', 246, 37);

    // Waveform pill with crisp mini vector waveform icon!
    const wfX = 330;
    const wfW = 196;
    ctx.fillStyle = '#142238';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    drawRoundRect(ctx, wfX, 14, wfW, 34, 6);
    ctx.fill();
    ctx.stroke();

    // Draw sharp mini waveform glyph inside left side of badge
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const ix0 = wfX + 14;
    const iyMid = 31;
    const iw = 34;
    const ih = 9;
    ctx.beginPath();
    if (ac.waveform === 'square') {
      ctx.moveTo(ix0, iyMid + ih);
      ctx.lineTo(ix0, iyMid - ih);
      ctx.lineTo(ix0 + iw * 0.5, iyMid - ih);
      ctx.lineTo(ix0 + iw * 0.5, iyMid + ih);
      ctx.lineTo(ix0 + iw, iyMid + ih);
      ctx.lineTo(ix0 + iw, iyMid - ih);
    } else if (ac.waveform === 'triangle') {
      ctx.moveTo(ix0, iyMid);
      ctx.lineTo(ix0 + iw * 0.25, iyMid - ih);
      ctx.lineTo(ix0 + iw * 0.75, iyMid + ih);
      ctx.lineTo(ix0 + iw, iyMid);
    } else {
      for (let k = 0; k <= 24; k++) {
        const f = k / 24;
        const px = ix0 + f * iw;
        const py = iyMid - Math.sin(f * Math.PI * 2) * ih;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(ac.waveform.toUpperCase(), wfX + 58, 37);

    // Active Step & FINE Mode Badge
    const stepX = 538;
    const stepW = 242;
    ctx.fillStyle = fineMode ? '#0c2d48' : '#172033';
    ctx.strokeStyle = fineMode ? '#38bdf8' : '#334155';
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, stepX, 14, stepW, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fineMode ? '#7dd3fc' : '#facc15';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.textAlign = 'center';
    const nextStepStr = describeAcFreqAtomicStep(ac.freqHz, 1, fineMode).replace(/^\+/, '±');
    ctx.fillText(
      fineMode ? `FINE · ${nextStepStr}` : `STEP · ${nextStepStr}`,
      stepX + stepW * 0.5,
      37
    );
    ctx.textAlign = 'left';

    // Big Yellow Vrms & Auto-Formatted 10 Hz – 10.00 MHz Cyan Frequency readouts
    const dispV = ac.outputEnabled ? ac.actualVrms : ac.vrms;
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 88px Consolas, monospace';
    ctx.fillText(dispV.toFixed(1).padStart(5, ' '), 24, 174);
    ctx.fillStyle = '#eab308';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText('Vrms', 306, 174);

    const { valueStr: freqStr, unit: freqUnit } = formatAcFrequency(ac.freqHz);
    ctx.fillStyle = '#67e8f9';
    ctx.font = freqStr.length > 5 ? 'bold 68px Consolas, monospace' : 'bold 76px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(freqStr, 696, 172);
    ctx.fillStyle = '#06b6d4';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText(freqUnit, 776, 172);
    ctx.textAlign = 'left';

    // Mid telemetry cards (exact waveform crest factor: Square=1.0, Sine=√2, Triangle=√3)
    const va = dispV * ac.actualIrms;
    const acCf = ac.waveform === 'square' ? 1.0 : ac.waveform === 'triangle' ? Math.sqrt(3) : Math.SQRT2;
    const vpk = dispV * acCf;
    const cards: Array<[string, string, string]> = [
      ['I_OUT (RMS)', `${ac.actualIrms.toFixed(3)} A`, ac.ocpShort ? '#f87171' : '#38bdf8'],
      ['OCP LIMIT', `${ac.currentLimitA.toFixed(2)} A`, '#cbd5e1'],
      ['APPARENT VA', `${va.toFixed(1)} VA`, '#4ade80'],
      ['V_PEAK', `${vpk.toFixed(1)} Vpk`, '#fbbf24'],
    ];
    let cx = 24;
    for (const [label, val, col] of cards) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#243247';
      ctx.lineWidth = 1.5;
      drawRoundRect(ctx, cx, 214, 178, 92, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '15px "Segoe UI", sans-serif';
      ctx.fillText(label, cx + 14, 242);
      ctx.fillStyle = col;
      ctx.font = 'bold 25px Consolas, monospace';
      ctx.fillText(val, cx + 14, 284);
      cx += 191;
    }

    // LIVE Waveform Preview Box (ALWAYS full-height whenever power is ON — even when OUT OFF!)
    const gx = 24;
    const gy = 330;
    const gw = W - 48;
    const gh = 220;
    const midY = gy + gh * 0.5;
    const ampV = gh * 0.37;
    const ampI = ac.outputEnabled
      ? Math.min(gh * 0.34, Math.max(10, (ac.actualIrms / Math.max(ac.currentLimitA, 0.2)) * gh * 0.34))
      : 0;

    const evalWave = (u: number): number => {
      const p = ((u % 1) + 1) % 1;
      if (ac.waveform === 'square') return p < 0.5 ? 1 : -1;
      if (ac.waveform === 'triangle') return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
      return Math.sin(p * Math.PI * 2);
    };

    const drawWaveformPath = (phaseShift: number, amp: number) => {
      const samples = 240;
      ctx.beginPath();
      let prevVal = 0;
      for (let i = 0; i <= samples; i++) {
        const f = i / samples;
        const x = gx + f * gw;
        const v = evalWave(f * 2.5 + phaseShift);
        const y = midY - v * amp;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          // Crisp vertical transitions on square wave!
          if (ac.waveform === 'square' && Math.sign(v) !== Math.sign(prevVal)) {
            ctx.lineTo(x, midY - prevVal * amp);
          }
          ctx.lineTo(x, y);
        }
        prevVal = v;
      }
    };

    const wavePhase = ac.outputEnabled ? this.acWavePhase : 0;

    // Soft outer glow + crisp core waveform trace
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    drawWaveformPath(wavePhase, ampV);
    ctx.strokeStyle = ac.outputEnabled ? 'rgba(250, 204, 21, 0.35)' : 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 8.5;
    ctx.stroke();

    drawWaveformPath(wavePhase, ampV);
    ctx.strokeStyle = ac.outputEnabled ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Live Current trace when energized and carrying load current
    if (ac.outputEnabled && ac.actualIrms > 0.0005) {
      drawWaveformPath(wavePhase - 0.04, ampI);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();

    // Clear scope preview status caption pill
    const capText = ac.outputEnabled
      ? `LIVE  •  ${ac.waveform.toUpperCase()}  •  V(t) YELLOW  /  I(t) CYAN`
      : `PREVIEW  •  ${ac.waveform.toUpperCase()}  (OUTPUT STANDBY)`;
    ctx.fillStyle = 'rgba(7, 12, 22, 0.82)';
    drawRoundRect(ctx, gx + 10, gy + 8, Math.min(gw - 20, capText.length * 9.8 + 22), 26, 5);
    ctx.fill();
    ctx.fillStyle = ac.outputEnabled ? '#fde047' : '#7dd3fc';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.fillText(capText, gx + 20, gy + 26);

    this.acTex.needsUpdate = true;
    this.screenUpdatedFlag = true;
  }

  private renderDmmScreen(dmm: MultimeterState, force: boolean): void {
    const poweredOn = dmm.power && dmm.mode !== 'OFF';
    const backlight = Boolean(dmm.backlightOn ?? this.dmmBacklightOn);
    const displayStr = dmm.hold && dmm.heldDisplay ? dmm.heldDisplay : dmm.liveFormatted;
    const minMax = dmm.minMaxMode ?? 'live';
    const isAuto = dmm.autoRange !== false;
    const isRel = Boolean(dmm.relActive);

    const sig = [
      poweredOn ? 1 : 0,
      dmm.mode,
      dmm.hold ? 1 : 0,
      isRel ? 1 : 0,
      minMax,
      isAuto ? 1 : 0,
      displayStr,
      dmm.overload ? 1 : 0,
      dmm.continuityBeep ? 1 : 0,
      backlight ? 1 : 0,
    ].join('|');

    if (!force && sig === this.lastDmmScreenSig) return;
    this.lastDmmScreenSig = sig;

    const ctx = this.dmmCtx;
    const W = this.dmmCanvas.width;
    const H = this.dmmCanvas.height;

    // Olive reflective LCD vs glowing ice-cyan EL backlight
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (!poweredOn) {
      grad.addColorStop(0, '#788474');
      grad.addColorStop(1, '#687464');
    } else if (backlight) {
      grad.addColorStop(0, '#58e8fc');
      grad.addColorStop(1, '#22bed8');
    } else {
      grad.addColorStop(0, '#a6b49e');
      grad.addColorStop(1, '#8c9b84');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle LCD bezel inner shadow
    ctx.strokeStyle = 'rgba(15, 23, 20, 0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    if (!poweredOn) {
      this.dmmTex.needsUpdate = true;
      this.screenUpdatedFlag = true;
      return;
    }

    const ink = backlight ? '#041c25' : '#101812';
    const ghostInk = backlight ? 'rgba(4, 28, 37, 0.12)' : 'rgba(16, 24, 18, 0.10)';
    const bgInv = backlight ? '#58e8fc' : '#a6b49e';

    // Top annunciators: DC / AC / AUTO-MAN / REL Δ / MIN-MAX / HOLD + Mode badge
    const isDc = dmm.mode === 'DCV' || dmm.mode === 'mV' || dmm.mode === 'DCA';
    const isAc = dmm.mode === 'ACV';
    ctx.font = 'bold 23px Consolas, monospace';
    ctx.fillStyle = isDc ? ink : ghostInk;
    ctx.fillText('DC', 24, 44);
    ctx.fillStyle = isAc ? ink : ghostInk;
    ctx.fillText('AC', 68, 44);
    ctx.fillStyle = ink;
    ctx.fillText(isAuto ? 'AUTO' : 'MAN', 118, 44);

    let badgeX = 192;
    const drawInvPill = (text: string, w: number) => {
      ctx.fillStyle = ink;
      drawRoundRect(ctx, badgeX, 18, w, 32, 5);
      ctx.fill();
      ctx.fillStyle = bgInv;
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(text, badgeX + w * 0.5, 41);
      ctx.textAlign = 'left';
      badgeX += w + 8;
    };

    if (dmm.hold) drawInvPill('HOLD', 68);
    if (isRel) drawInvPill('REL Δ', 76);
    if (minMax !== 'live') drawInvPill(minMax.toUpperCase(), 58);

    // Top-right crisp mode label (DCV / ACV / mV / Ω / Vf / 🔊 / mA / Hz)
    const modeLabelMap: Record<MultimeterMode, string> = {
      OFF: 'OFF',
      DCV: 'DC V',
      ACV: 'AC V~',
      mV: 'DC mV',
      OHM: 'OHM Ω',
      DIODE: '▶| Vf',
      CONT: dmm.continuityBeep ? '🔊 CONT' : 'CONT',
      DCA: 'DC mA',
      HZ: 'FREQ Hz',
    };
    ctx.fillStyle = ink;
    ctx.font = 'bold 23px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(modeLabelMap[dmm.mode] ?? dmm.mode, W - 22, 44);
    ctx.textAlign = 'left';

    // Parse numeric digits and unit from active display string
    const parts = displayStr.trim().split(/\s+/);
    let numPart = parts[0] || '0.000';
    const defaultUnitByMode: Record<MultimeterMode, string> = {
      OFF: '',
      DCV: 'V',
      ACV: 'V~',
      mV: 'mV',
      OHM: 'Ω',
      DIODE: 'Vf',
      CONT: 'Ω',
      DCA: 'mA',
      HZ: 'Hz',
    };
    const unitPart = parts[1] ?? (dmm.liveUnit || defaultUnitByMode[dmm.mode] || '');
    const inRecordedMinMax =
      (dmm.minMaxMode === 'max' && dmm.maxValue !== null && dmm.maxValue !== undefined) ||
      (dmm.minMaxMode === 'min' && dmm.minValue !== null && dmm.minValue !== undefined);
    const isOverloadDisplay = (dmm.overload && !inRecordedMinMax) || numPart === 'OL';
    if (isOverloadDisplay) {
      numPart = ' OL ';
    } else if (numPart.replace('.', '').length > 6) {
      // Preserve significant integer digits; trim only excess decimal digits to fit 7-segment display
      const dotIdx = numPart.indexOf('.');
      if (dotIdx >= 0 && dotIdx < 6) {
        numPart = numPart.slice(0, 7);
      } else {
        numPart = numPart.slice(0, 6);
      }
    }

    // Render crisp bold 7-segment digits
    const digitCount = numPart.replace('.', '').length;
    const digitW = digitCount >= 6 ? 54 : digitCount >= 5 ? 64 : 76;
    const digitH = 148;
    const gap = digitCount >= 6 ? 12 : 18;
    const startX = 36;
    const startY = 92;

    drawSevenSegString(ctx, numPart, startX, startY, digitW, digitH, gap, 13, ink, ghostInk, 0.06);

    // Unit label on right
    ctx.fillStyle = ink;
    ctx.font = 'bold 46px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(unitPart, W - 24, 236);
    ctx.textAlign = 'left';

    // Bottom 40-tick analog bargraph scaled accurately to active DMM mode & SI units (DCA in Amps!)
    const barY = 296;
    const fullScale = getDmmBargraphFullScale(
      dmm.mode,
      dmm.liveReading,
      dmm.autoRange ?? true,
      dmm.manualRangeIdx ?? 0
    );
    const ratio =
      isOverloadDisplay || dmm.liveReading === null
        ? 0
        : Math.min(1, Math.abs(dmm.liveReading) / Math.max(1e-9, fullScale));
    const litTicks = Math.round(ratio * 40);
    for (let i = 0; i < 40; i++) {
      const tx = 28 + i * 14.5;
      const th = i % 5 === 0 ? 28 : 18;
      ctx.fillStyle = i < litTicks ? ink : ghostInk;
      ctx.fillRect(tx, barY + (28 - th), 9, th);
    }

    this.dmmTex.needsUpdate = true;
    this.screenUpdatedFlag = true;
  }

  // ==================== PHASE 55: TELECOM INSTRUMENT LIVE HARDWARE SYNCS ====================

  syncFuncGenHardware(fg: FuncGenState, force = false): void {
    const sig = [
      fg.power ? 1 : 0,
      fg.activeCh,
      fg.synthMode ?? 'cw',
      fg.modType,
      fg.modFreqHz,
      fg.modDepthPct,
      fg.sweepStartHz ?? 0,
      fg.sweepStopHz ?? 0,
      fg.burstCycles ?? 5,
      `${fg.ch1.enabled ? 1 : 0}:${fg.ch1.waveform}:${fg.ch1.freqHz}:${fg.ch1.vpp}:${fg.ch1.offsetV}:${fg.ch1.dutyPct ?? 50}:${fg.ch1.phaseDeg ?? 0}:${fg.ch1.load50Ohm ? 1 : 0}:${fg.ch1.inverted ? 1 : 0}:${fg.ch1.target?.holeId ?? ''}`,
      `${fg.ch2.enabled ? 1 : 0}:${fg.ch2.waveform}:${fg.ch2.freqHz}:${fg.ch2.vpp}:${fg.ch2.offsetV}:${fg.ch2.dutyPct ?? 50}:${fg.ch2.phaseDeg ?? 0}:${fg.ch2.load50Ohm ? 1 : 0}:${fg.ch2.inverted ? 1 : 0}:${fg.ch2.target?.holeId ?? ''}`,
      Math.floor(this.fgWavePhase * 20),
    ].join('|');
    if (!force && sig === this.lastFgScreenSig) return;
    this.lastFgScreenSig = sig;
    this.fgScreenMat.emissiveIntensity = fg.power ? 1.05 : 0.14;
    renderFuncGenScreen(this.fgCtx, this.fgCanvas.width, this.fgCanvas.height, fg, this.fgWavePhase);
    this.fgTex.needsUpdate = true;
    this.screenUpdatedFlag = true;
  }

  syncSpectrumHardware(
    sa: SpectrumAnalyzerState,
    tel: SpectrumAnalyzerTelemetry | undefined,
    force = false
  ): void {
    const sig = [
      sa.power ? 1 : 0,
      sa.centerFreqHz,
      sa.spanHz,
      sa.zeroSpan ? 1 : 0,
      sa.refLevelDbm,
      sa.scaleDbPerDiv ?? 10,
      sa.rbwHz,
      sa.preampEnabled ? 1 : 0,
      sa.attenDb ?? 10,
      sa.traceMode ?? 'clear-write',
      sa.deltaMarkerEnabled ? 1 : 0,
      sa.peakRankIndex ?? 0,
      sa.airSenseEnabled ? 1 : 0,
      sa.waterfallEnabled ? 1 : 0,
      sa.tgEnabled ? 1 : 0,
      sa.tgLevelDbm,
      tel?.markerFreqHz ?? 0,
      tel?.markerDbm ?? -94,
      tel?.deltaFreqHz ?? 'n',
      tel?.topPeaks?.length ?? 0,
      tel?.sourceMode ?? 'idle',
    ].join('|');
    if (!force && sig === this.lastSaScreenSig) return;
    this.lastSaScreenSig = sig;
    this.saScreenMat.emissiveIntensity = sa.power ? 1.08 : 0.14;
    renderSpectrumScreen(
      this.saCtx,
      this.saCanvas.width,
      this.saCanvas.height,
      sa,
      tel,
      this.saWaterfallCanvas,
      this.saWaterfallCtx
    );
    this.saTex.needsUpdate = true;
    this.screenUpdatedFlag = true;
  }

  syncRfFieldMeterHardware(
    rfm: RfFieldMeterState,
    tel: RfFieldMeterTelemetry | undefined,
    force = false
  ): void {
    const sig = [
      rfm.power ? 1 : 0,
      rfm.mode,
      rfm.axisMode ?? 'xyz',
      rfm.bandFilter ?? 'wideband',
      rfm.detectorMode ?? 'rms',
      rfm.peakHold ? 1 : 0,
      rfm.frozen ? 1 : 0,
      rfm.alarmEnabled ? 1 : 0,
      rfm.alarmThresholdPct ?? 50,
      rfm.unitPreset,
      rfm.peakEVPerM.toFixed(2),
      tel?.eFieldVPerM.toFixed(2) ?? 0,
      tel?.exVPerM.toFixed(2) ?? 0,
      tel?.eyVPerM.toFixed(2) ?? 0,
      tel?.ezVPerM.toFixed(2) ?? 0,
      tel?.hFieldMaPerM.toFixed(2) ?? 0,
      tel?.poyntingMwPerM2.toFixed(2) ?? 0,
      tel?.icnirpPercent.toFixed(1) ?? 0,
      tel?.alarmTriggered ? 1 : 0,
      tel?.dominantFreqHz ?? 0,
      tel?.peakFrequencies?.length ?? 0,
      tel?.signalLocked ? 1 : 0,
    ].join('|');
    if (!force && sig === this.lastRfmScreenSig) return;
    this.lastRfmScreenSig = sig;
    this.rfmScreenMat.emissiveIntensity = rfm.power ? 1.05 : 0.14;
    renderRfFieldMeterScreen(this.rfmCtx, this.rfmCanvas.width, this.rfmCanvas.height, rfm, tel);
    this.rfmTex.needsUpdate = true;
    this.screenUpdatedFlag = true;

    // Update Signal-Lock (green) & ICNIRP Alarm (red) hardware LED emissive glow
    for (const entry of this.managed.values()) {
      if (entry.catalogId !== 'inst-rf-field-meter') continue;
      const lockLed = entry.leds['LED_Signal_Lock'];
      if (lockLed) {
        const lit = Boolean(rfm.power && tel?.signalLocked);
        lockLed.color.setHex(lit ? 0x22c55e : 0x1e293b);
        lockLed.emissive.setHex(lit ? 0x22c55e : 0x000000);
        lockLed.emissiveIntensity = lit ? 2.4 : 0.0;
      }
      const alarmLed = entry.leds['LED_Alarm'];
      if (alarmLed) {
        const litAlarm = Boolean(rfm.power && tel?.alarmTriggered);
        alarmLed.color.setHex(litAlarm ? 0xef4444 : 0x3f1d1d);
        alarmLed.emissive.setHex(litAlarm ? 0xef4444 : 0x000000);
        alarmLed.emissiveIntensity = litAlarm ? 2.8 : 0.0;
      }
    }
  }

  /** Consume visual dirty flag for Smart CAD Render-On-Demand */
  consumeVisualDirty(): boolean {
    const dirty = this.screenUpdatedFlag;
    this.screenUpdatedFlag = false;
    return dirty;
  }

  // ==================== 60FPS ANIMATION & ADAPTIVE REFRESH ====================

  update(dt: number, focusedInstrumentId: string | null, isOrbitDragging = false): boolean {
    if (this.managed.size === 0) return false;

    this.blinkClock += dt;
    let chassisMoved = false;

    for (const entry of this.managed.values()) {
      const seatY = getInstrumentSupportSurfaceY(entry.root.position.x, entry.root.position.z);
      // Smooth drop-settle entrance onto either central ESD mat (Y=0) or outer lab desk (Y=-BENCH_MAT_THICKNESS)
      if (entry.dropTime < 0.3) {
        entry.dropTime = Math.min(0.3, entry.dropTime + dt);
        const u = entry.dropTime / 0.3;
        entry.root.position.y = seatY + 0.02 * Math.pow(1 - u, 2.6);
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

      // Button press spring
      for (const b of Object.values(entry.buttons)) {
        if (b.pressAnim > 0) {
          b.pressAnim = Math.max(0, b.pressAnim - dt * 5.6);
          b.pivot.position.z = b.baseZ - 0.0022 * Math.sin(b.pressAnim * Math.PI);
          this.screenUpdatedFlag = true;
        } else {
          b.pivot.position.z = b.baseZ;
        }
      }

      // Knob & DMM rotary dial interpolation (shortest-arc wrap on 360° DMM Dial_Selector!)
      for (const k of Object.values(entry.knobs)) {
        let diff = k.targetAngle - k.curAngle;
        if (k.id === 'Dial_Selector') {
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
        }
        if (Math.abs(diff) > 0.0008) {
          k.curAngle += diff * Math.min(1, dt * 16);
          k.pivot.rotation.z = k.curAngle;
          this.screenUpdatedFlag = true;
        } else if (k.curAngle !== k.targetAngle) {
          k.curAngle = k.targetAngle;
          k.pivot.rotation.z = k.targetAngle;
          this.screenUpdatedFlag = true;
        }
        if (k.pressAnim > 0) {
          k.pressAnim = Math.max(0, k.pressAnim - dt * 5.8);
          k.pivot.position.z = k.baseZ - 0.002 * Math.sin(k.pressAnim * Math.PI);
          this.screenUpdatedFlag = true;
        } else {
          k.pivot.position.z = k.baseZ;
        }
      }
    }

    const st = useStudioStore.getState();

    // Refresh flashing PSU short alarm badge / LEDs when short is active (paused while orbiting unless PSU focused!)
    const psuFocused =
      focusedInstrumentId !== null &&
      this.managed.get(focusedInstrumentId)?.catalogId === 'inst-matrix-psu';
    if (st.psu.shortActive && (!isOrbitDragging || psuFocused)) {
      this.syncPsuHardware(st.psu);
    }

    // Adaptive AC Source live dual-trace wave scroll (paused while orbiting unless AC Source is focused!)
    const hasAc = Array.from(this.managed.values()).some((e) => e.catalogId === 'inst-aps-500x');
    if (hasAc && st.acSource.power && (st.acSource.outputEnabled || st.acSource.ocpShort)) {
      this.acWavePhase = (this.acWavePhase + dt * 0.9) % 10;
      const acFocused =
        focusedInstrumentId !== null &&
        this.managed.get(focusedInstrumentId)?.catalogId === 'inst-aps-500x';
      if (!isOrbitDragging || acFocused) {
        const targetInterval = acFocused ? 1 / 12 : 1 / 3;
        this.acScreenAccum += dt;
        if (this.acScreenAccum >= targetInterval) {
          this.acScreenAccum = 0;
          this.syncAcHardware(st.acSource);
        }
      }
    }

    // Phase 55: Smooth DG1022Z waveform scroll & DSA815 live Waterfall sweep (paused while orbiting unless focused!)
    const hasFg = Array.from(this.managed.values()).some((e) => e.catalogId === 'inst-rigol-dg1022z');
    if (hasFg && st.funcGen.power && (st.funcGen.ch1.enabled || st.funcGen.ch2.enabled)) {
      this.fgWavePhase = (this.fgWavePhase + dt * 0.85) % 10;
      const fgFocused =
        focusedInstrumentId !== null &&
        this.managed.get(focusedInstrumentId)?.catalogId === 'inst-rigol-dg1022z';
      if (!isOrbitDragging || fgFocused) {
        const targetInterval = fgFocused ? 1 / 12 : 1 / 4;
        this.fgScreenAccum += dt;
        if (this.fgScreenAccum >= targetInterval) {
          this.fgScreenAccum = 0;
          this.syncFuncGenHardware(st.funcGen, true);
        }
      }
    }

    const hasSa = Array.from(this.managed.values()).some((e) => e.catalogId === 'inst-rigol-dsa815');
    if (hasSa && st.spectrumAnalyzer.power) {
      const saFocused =
        focusedInstrumentId !== null &&
        this.managed.get(focusedInstrumentId)?.catalogId === 'inst-rigol-dsa815';
      if (!isOrbitDragging || saFocused) {
        const targetInterval = saFocused ? 1 / 10 : 1 / 3;
        this.saScreenAccum += dt;
        if (this.saScreenAccum >= targetInterval) {
          this.saScreenAccum = 0;
          this.syncSpectrumHardware(st.spectrumAnalyzer, st.simResult.spectrumTelemetry, true);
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
    this.psuTex.dispose();
    this.psuScreenMat.dispose();
    this.acTex.dispose();
    this.acScreenMat.dispose();
    this.dmmTex.dispose();
    this.dmmScreenMat.dispose();
    this.fgTex.dispose();
    this.fgScreenMat.dispose();
    this.saTex.dispose();
    this.saScreenMat.dispose();
    this.rfmTex.dispose();
    this.rfmScreenMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
