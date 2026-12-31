/**
 * CircuitLoft — Phase 34 PCB Studio Core Type Contracts & Geometry Helpers
 *
 * Coordinate convention:
 * - Board origin (0, 0) is top-left in millimeters (mm)
 * - +X runs left -> right (0 .. widthMm)
 * - +Y runs top -> bottom (0 .. heightMm)
 * - All auto-placed footprint centers and pad coordinates align cleanly to the 1.27 mm half-pitch grid.
 */

import type { CompiledNetlistResult } from '../netlist';
import type { ConductorMaterialId } from '../wirePhysics';

/** Re-export alias matching the shared Phase 34 contract */
export type NetlistResult = CompiledNetlistResult;

export type PcbLayer = 'F.Cu' | 'B.Cu';

/** 2D PCB visual presentation mode: Classic Altium CAD layers vs Live Realistic ENIG Digital Lab Board */
export type PcbVisualMode = 'cad' | 'lab-board';

export type PcbTraceShapeMode = 'miter45' | 'ortho90' | 'curved' | 'meander' | 'any-angle';
export type PcbMeanderStyle = 'rounded' | 'chamfered' | 'square';
export type PcbMeanderSide = 'symmetric' | 'left' | 'right';

export interface PcbMeanderSpec {
  style: PcbMeanderStyle;
  amplitudeMm: number;
  pitchMm: number;
  side: PcbMeanderSide;
  targetLengthMm?: number;
}

export type PcbSoldermaskColor = 'green' | 'teal' | 'blue' | 'black' | 'red' | 'purple';

export type PcbMaterialId =
  | 'fr4-tg135'
  | 'fr4-tg170'
  | 'aluminum-mcpcb'
  | 'rogers-ro4350b'
  | 'cem1';

export type PcbCopperWeightOz = 0.5 | 1 | 2;

export type PcbSurfaceFinish =
  | 'enig'
  | 'hasl-leadfree'
  | 'hasl'
  | 'osp'
  | 'immersion-silver';

export type PcbSilkscreenColor = 'white' | 'black' | 'yellow';

export type PcbFabPresetId = 'standard-jlcpcb' | 'precision-4mil' | 'heavy-copper';

export interface PcbFabSpec {
  material: PcbMaterialId;
  copperOz: PcbCopperWeightOz;
  surfaceFinish: PcbSurfaceFinish;
  silkscreenColor: PcbSilkscreenColor;
  layerCount: 2;
  fabPreset: PcbFabPresetId;
  minTraceWidthMm: number;
  minClearanceMm: number;
  minDrillMm: number;
  edgeClearanceMm: number;
}

export interface PcbMaterialMeta {
  id: PcbMaterialId;
  labelFa: string;
  labelEn: string;
  shortLabel: string;
  er: number;
  tgC: number;
  thermalWmK: number;
  substrateHex: string;
  edgeHex: string;
  noteFa: string;
  noteEn: string;
}

export interface PcbFinishMeta {
  id: PcbSurfaceFinish;
  labelFa: string;
  labelEn: string;
  shortLabel: string;
  padHex: string;
  padRingHex: string;
  metalness: number;
  roughness: number;
  noteFa: string;
  noteEn: string;
}

export interface PcbFabPresetMeta {
  id: PcbFabPresetId;
  labelFa: string;
  labelEn: string;
  minTraceWidthMm: number;
  minClearanceMm: number;
  minDrillMm: number;
  edgeClearanceMm: number;
}

export type PcbSampleId = 'led-driver' | 'zener-regulator' | 'ne555-blinker';

export type PcbConnectorKind = 'screw-tb' | 'jst-xh' | 'female-header' | 'male-servo';

export interface PcbPad {
  id: string;
  pinId: string;
  pinName: string;
  localXMm: number;
  localYMm: number;
  drillMm: number;
  diameterMm: number;
  shape: 'circle' | 'rect' | 'oval';
  netId: string | null;
}

export interface PcbFootprint {
  id: string;
  sourceComponentId: string;
  catalogId: string;
  designator: string;
  value: string;
  partNumber: string;
  glbPath: string;
  /** Phase 37: Procedural 3D connector geometry when glbPath === '' (off-board sensors/displays/power headers) */
  pcbConnectorKind?: PcbConnectorKind;
  packageName: string;
  xMm: number;
  yMm: number;
  rotationDeg: 0 | 90 | 180 | 270;
  widthMm: number;
  heightMm: number;
  courtyardPadMm: number;
  heightTier: 1 | 2 | 3 | 4 | 5;
  isPolarized: boolean;
  isTwoPinAxial: boolean;
  pads: PcbPad[];
  polarityNoteFa: string;
  polarityNoteEn: string;
  /** Optional user-dragged silkscreen label offset (mm) relative to auto placement */
  labelOffsetMm?: { dx: number; dy: number };
  /** True when user deleted/hid this component's silkscreen designator+value text */
  labelHidden?: boolean;
}

export interface PcbTraceSegment {
  id: string;
  netId: string;
  layer: PcbLayer;
  widthMm: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isPowerNet: boolean;
  /** Optional conductor material override (default pure copper) */
  conductorMaterial?: ConductorMaterialId;
  /** Optional per-segment/net copper weight override (falls back to board fabSpec.copperOz) */
  copperOzOverride?: PcbCopperWeightOz;
  /** Optional manual length override (mm) for resistance calculation */
  customLengthMm?: number | null;
  /** Trace routing geometry mode (`miter45`, `ortho90`, `curved`, `meander`, `any-angle`) */
  shapeMode?: PcbTraceShapeMode;
  /** Serpentine / length-tuning parameters when `shapeMode === 'meander'` */
  meanderSpec?: PcbMeanderSpec;
  /** Shared logical group ID linking polyline sub-segments of one meander or curved trace */
  shapeGroupId?: string;
  /** Original straight start/end endpoints (mm) preserved for non-destructive live meander re-tuning */
  baseEndpoints?: [[number, number], [number, number]];
}

export interface PcbVia {
  id: string;
  netId: string;
  xMm: number;
  yMm: number;
  diameterMm: number;
  drillMm: number;
}

export interface PcbRatsnestEdge {
  netId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export interface PcbDrcViolation {
  id: string;
  severity: 'error' | 'warning';
  kind: 'short' | 'clearance' | 'unrouted' | 'overlap' | 'edge' | 'current';
  messageFa: string;
  messageEn: string;
  xMm: number;
  yMm: number;
}

export interface PcbAssemblyStep {
  stepNumber: number;
  totalSteps: number;
  footprintId: string | null;
  designator: string;
  value: string;
  partNumber: string;
  categoryLabelFa: string;
  categoryLabelEn: string;
  titleFa: string;
  titleEn: string;
  rationaleFa: string;
  rationaleEn: string;
  polarityNoteFa: string;
  polarityNoteEn: string;
  solderTipFa: string;
  solderTipEn: string;
  heightTier: 0 | 1 | 2 | 3 | 4 | 5;
  isPolarized: boolean;
}

export interface PcbBoardDocument {
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  soldermask: PcbSoldermaskColor;
  showGndPour: boolean;
  gndNetId: string | null;
  mountingHolesMm: Array<{ x: number; y: number; drillMm: number }>;
  footprints: PcbFootprint[];
  traces: PcbTraceSegment[];
  vias: PcbVia[];
  ratsnest: PcbRatsnestEdge[];
  drcViolations: PcbDrcViolation[];
  routedNetCount: number;
  totalRoutableNets: number;
  assemblySteps: PcbAssemblyStep[];
  /** Optional commercial PCB design metadata & manufacturing stackup */
  boardName?: string;
  editorMode?: 'auto' | 'manual';
  fabSpec?: PcbFabSpec;
  /** Optional user-defined per-net copper width overrides (mm) */
  netWidthOverridesMm?: Record<string, number>;
  /** Optional user-specified expected current per net (A) for IPC-2221 DRC validation */
  netCurrentAmps?: Record<string, number>;
  /** Rounded board outline corner radius in mm (default 3.0 mm) */
  cornerRadiusMm?: number;
  /** Whether the 4× corner M3 mounting holes are enabled (default true) */
  mountingHolesEnabled?: boolean;
}

export interface PcbQualityMetrics {
  boardAreaMm2: number;
  boardAreaCm2: number;
  totalTraceLengthMm: number;
  mstIdealLengthMm: number;
  routingRatio: number;
  viaCount: number;
  sharp90Count: number;
  danglingCount: number;
  orphanViaCount: number;
  routedPct: number;
  drcErrorCount: number;
  drcWarningCount: number;
  efficiencyScore: number;
}

// ==================== ENGINEERING CONSTANTS ====================

export const PCB_GRID_MM = 1.27;
export const PCB_BOARD_THICKNESS_MM = 1.6;
export const PCB_MIN_WIDTH_MM = 40;
export const PCB_MIN_HEIGHT_MM = 30;
export const PCB_MOUNTING_HOLE_INSET_MM = 3.5;
export const PCB_MOUNTING_HOLE_DRILL_MM = 3.2;
export const PCB_SIGNAL_TRACE_MM = 0.32;
export const PCB_POWER_TRACE_MM = 0.65;
export const PCB_VIA_DIAMETER_MM = 0.85;
export const PCB_VIA_DRILL_MM = 0.4;
export const PCB_DRC_CLEARANCE_MM = 0.18;
export const PCB_EDGE_CLEARANCE_MM = 1.5;
export const PCB_DEFAULT_CORNER_RADIUS_MM = 3.0;

/** Resolve clamped PCB rounded corner radius (mm) shared across 2D SVG, 3D ExtrudeGeometry & Copper Pour */
export function getPcbCornerRadiusMm(
  doc: Pick<PcbBoardDocument, 'widthMm' | 'heightMm' | 'cornerRadiusMm'>
): number {
  const raw =
    typeof doc.cornerRadiusMm === 'number' && Number.isFinite(doc.cornerRadiusMm)
      ? doc.cornerRadiusMm
      : PCB_DEFAULT_CORNER_RADIUS_MM;
  const maxSafe = Math.min(8.0, Math.max(0, Math.min(doc.widthMm, doc.heightMm) * 0.14));
  return roundMm(Math.max(0, Math.min(maxSafe, raw)));
}

export function roundMm(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function snapMmToGrid(v: number, stepMm = PCB_GRID_MM): number {
  return roundMm(Math.round(v / stepMm) * stepMm);
}

/** Transform a pad's footprint-local offset into board coordinates (mm) honoring 0/90/180/270° rotation */
export function getPcbPadWorldMm(fp: PcbFootprint, pad: PcbPad): { x: number; y: number } {
  const lx = pad.localXMm;
  const ly = pad.localYMm;
  let rx = lx;
  let ry = ly;
  switch (fp.rotationDeg) {
    case 90:
      rx = -ly;
      ry = lx;
      break;
    case 180:
      rx = -lx;
      ry = -ly;
      break;
    case 270:
      rx = ly;
      ry = -lx;
      break;
    default:
      break;
  }
  return {
    x: roundMm(fp.xMm + rx),
    y: roundMm(fp.yMm + ry),
  };
}

/** Axis-aligned bounding box of a footprint (body or full courtyard) in board coordinates (mm) */
export function getPcbFootprintBoundsMm(
  fp: PcbFootprint,
  includeCourtyard = false
): { minX: number; maxX: number; minY: number; maxY: number; w: number; h: number } {
  const rotated = fp.rotationDeg === 90 || fp.rotationDeg === 270;
  const bodyW = rotated ? fp.heightMm : fp.widthMm;
  const bodyH = rotated ? fp.widthMm : fp.heightMm;
  const pad = includeCourtyard ? fp.courtyardPadMm : 0;
  const halfW = bodyW / 2 + pad;
  const halfH = bodyH / 2 + pad;
  return {
    minX: roundMm(fp.xMm - halfW),
    maxX: roundMm(fp.xMm + halfW),
    minY: roundMm(fp.yMm - halfH),
    maxY: roundMm(fp.yMm + halfH),
    w: roundMm(bodyW + pad * 2),
    h: roundMm(bodyH + pad * 2),
  };
}

/** Generate standard 4× corner M3 mounting holes (inset 3.5 mm on compact boards, 4.0 mm on >= 55 mm boards) */
export function makeDefaultMountingHoles(
  widthMm: number,
  heightMm: number
): Array<{ x: number; y: number; drillMm: number }> {
  const inset = Math.min(widthMm, heightMm) >= 55 ? 4.0 : PCB_MOUNTING_HOLE_INSET_MM;
  const drillMm = PCB_MOUNTING_HOLE_DRILL_MM;
  return [
    { x: inset, y: inset, drillMm },
    { x: roundMm(widthMm - inset), y: inset, drillMm },
    { x: inset, y: roundMm(heightMm - inset), drillMm },
    { x: roundMm(widthMm - inset), y: roundMm(heightMm - inset), drillMm },
  ];
}

/** Identify whether a net carries supply/ground current (warrants wider 0.65 mm copper trace) */
export function isPowerNetId(
  netId: string | null,
  gndNetId: string | null,
  powerNets?: ReadonlySet<string>
): boolean {
  if (!netId) return false;
  if (gndNetId && netId === gndNetId) return true;
  if (powerNets && powerNets.has(netId)) return true;
  const upper = netId.toUpperCase();
  return (
    upper === 'GND' ||
    upper === '0' ||
    upper === 'VSS' ||
    upper === 'VCC' ||
    upper === 'VDD' ||
    upper.includes('GND') ||
    upper.includes('VCC') ||
    upper.includes('VDD') ||
    upper.includes('PWR') ||
    upper.includes('+5V') ||
    upper.includes('+12V') ||
    upper.includes('+9V') ||
    upper.includes('+3V3') ||
    upper.includes('3.3V') ||
    upper.includes('VIN') ||
    upper.includes('VBUS') ||
    upper.includes('AC_L') ||
    upper.includes('AC_N')
  );
}

// ==================== COMMERCIAL PCB MANUFACTURING & IPC-2221 SPECS ====================

export const PCB_THICKNESS_OPTIONS_MM: readonly number[] = [0.8, 1.0, 1.2, 1.6, 2.0];

export const PCB_COPPER_WEIGHT_OPTIONS_OZ: readonly PcbCopperWeightOz[] = [0.5, 1, 2];

export const PCB_MATERIAL_SPECS: Readonly<Record<PcbMaterialId, PcbMaterialMeta>> = {
  'fr4-tg135': {
    id: 'fr4-tg135',
    labelFa: 'FR-4 استاندارد (TG135)',
    labelEn: 'FR-4 Standard (TG135)',
    shortLabel: 'FR-4 TG135',
    er: 4.5,
    tgC: 135,
    thermalWmK: 0.3,
    substrateHex: '#b4a562',
    edgeHex: '#8f844d',
    noteFa: 'فایبرگلاس اپوکسی استاندارد برای مدارات عمومی، دیجیتال و آموزشی',
    noteEn: 'Standard woven fiberglass-epoxy laminate for general digital & analog PCBs',
  },
  'fr4-tg170': {
    id: 'fr4-tg170',
    labelFa: 'FR-4 حرارتی بالا (TG170)',
    labelEn: 'FR-4 High-Tg (TG170)',
    shortLabel: 'FR-4 TG170',
    er: 4.5,
    tgC: 170,
    thermalWmK: 0.35,
    substrateHex: '#a59a58',
    edgeHex: '#7d7440',
    noteFa: 'مناسب لحیم‌کاری بدون سرب و بردهای صنعتی با دمای کاری بالاتر',
    noteEn: 'High glass-transition laminate rated for lead-free reflow & industrial loads',
  },
  'aluminum-mcpcb': {
    id: 'aluminum-mcpcb',
    labelFa: 'آلومینیوم (MCPCB قدرت)',
    labelEn: 'Aluminum Core (MCPCB)',
    shortLabel: 'Al MCPCB',
    er: 4.2,
    tgC: 150,
    thermalWmK: 2.0,
    substrateHex: '#c6ced6',
    edgeHex: '#94a3b8',
    noteFa: 'هسته فلزی با دفع حرارت فوق‌العاده برای LED قدرت و رگولاتورها',
    noteEn: 'Metal-core substrate with 2.0 W/m·K thermal conductivity for power/LED boards',
  },
  'rogers-ro4350b': {
    id: 'rogers-ro4350b',
    labelFa: 'راجرز RF (RO4350B)',
    labelEn: 'Rogers RF (RO4350B)',
    shortLabel: 'RO4350B',
    er: 3.48,
    tgC: 280,
    thermalWmK: 0.69,
    substrateHex: '#d9d0b8',
    edgeHex: '#b5aa8c',
    noteFa: 'زیرلایه سرامیک-هیدروکربن کم‌تلفات برای مخابرات، RF و امپدانس کنترل‌شده',
    noteEn: 'Low-loss hydrocarbon-ceramic laminate (εr=3.48) for RF & high-speed circuits',
  },
  cem1: {
    id: 'cem1',
    labelFa: 'CEM-1 کامپوزیت اقتصادی',
    labelEn: 'CEM-1 Composite',
    shortLabel: 'CEM-1',
    er: 4.6,
    tgC: 115,
    thermalWmK: 0.25,
    substrateHex: '#dfd4b4',
    edgeHex: '#bfb189',
    noteFa: 'کامپوزیت اقتصادی مخصوص مدارات ساده و منابع تغذیه مصرفی',
    noteEn: 'Cost-effective composite laminate for consumer power & simple control PCBs',
  },
};

export const PCB_FINISH_SPECS: Readonly<Record<PcbSurfaceFinish, PcbFinishMeta>> = {
  enig: {
    id: 'enig',
    labelFa: 'طلای شیمیایی (ENIG)',
    labelEn: 'ENIG Immersion Gold',
    shortLabel: 'ENIG Gold',
    padHex: '#e6bb4f',
    padRingHex: '#cfa134',
    metalness: 0.9,
    roughness: 0.22,
    noteFa: 'سطح کاملاً تخت و ضد اکسیداسیون؛ ایده‌آل برای آی‌سی‌های ظریف و عمر طولانی',
    noteEn: 'Flat RoHS nickel-gold finish with superior oxidation resistance & solderability',
  },
  'hasl-leadfree': {
    id: 'hasl-leadfree',
    labelFa: 'قلع بدون سرب (LF-HASL)',
    labelEn: 'Lead-Free HASL',
    shortLabel: 'LF-HASL',
    padHex: '#d2dae2',
    padRingHex: '#aeb8c2',
    metalness: 0.86,
    roughness: 0.28,
    noteFa: 'استاندارد صنعتی RoHS اقتصادی با لحیم‌پذیری عالی برای قطعات پایه‌دار (THT)',
    noteEn: 'Economical RoHS tin-copper hot-air solder leveling ideal for THT assembly',
  },
  hasl: {
    id: 'hasl',
    labelFa: 'قلع-سرب (HASL)',
    labelEn: 'HASL (SnPb)',
    shortLabel: 'HASL',
    padHex: '#bcc7d2',
    padRingHex: '#96a3b0',
    metalness: 0.84,
    roughness: 0.3,
    noteFa: 'پوشش کلاسیک قلع-سرب با نقطه ذوب پایین و لحیم‌کاری دستی بسیار آسان',
    noteEn: 'Classic Sn63/Pb37 hot-air solder leveling with easy low-temp hand soldering',
  },
  osp: {
    id: 'osp',
    labelFa: 'مس خام محافظت‌شده (OSP)',
    labelEn: 'OSP Bare Copper',
    shortLabel: 'OSP',
    padHex: '#d98a5b',
    padRingHex: '#b86c41',
    metalness: 0.82,
    roughness: 0.26,
    noteFa: 'پوشش ارگانیک شفاف روی مس خالص؛ تخت و اقتصادی برای تولید انبوه',
    noteEn: 'Organic solderability preservative exposing flat pure copper pads',
  },
  'immersion-silver': {
    id: 'immersion-silver',
    labelFa: 'نقره شیمیایی (ImAg)',
    labelEn: 'Immersion Silver',
    shortLabel: 'ImAg',
    padHex: '#e5ebf1',
    padRingHex: '#c2ccd6',
    metalness: 0.92,
    roughness: 0.2,
    noteFa: 'رسانایی عالی فرکانس بالا برای خطوط RF بدون اثر پوستی لایه نیکل',
    noteEn: 'High-conductivity flat silver finish favored for RF & high-frequency traces',
  },
};

export const PCB_SILKSCREEN_HEX: Readonly<Record<PcbSilkscreenColor, string>> = {
  white: '#f8fafc',
  black: '#111827',
  yellow: '#fde047',
};

export const PCB_FAB_PRESETS: Readonly<Record<PcbFabPresetId, PcbFabPresetMeta>> = {
  'standard-jlcpcb': {
    id: 'standard-jlcpcb',
    labelFa: 'استاندارد کارخانه‌ای (5 mil)',
    labelEn: 'Standard Fab (5 mil / JLCPCB)',
    minTraceWidthMm: 0.127,
    minClearanceMm: 0.127,
    minDrillMm: 0.3,
    edgeClearanceMm: 1.5,
  },
  'precision-4mil': {
    id: 'precision-4mil',
    labelFa: 'دقیق فشرده (4 mil)',
    labelEn: 'Precision Fine-Pitch (4 mil)',
    minTraceWidthMm: 0.1,
    minClearanceMm: 0.1,
    minDrillMm: 0.2,
    edgeClearanceMm: 1.2,
  },
  'heavy-copper': {
    id: 'heavy-copper',
    labelFa: 'مس ضخیم قدرت (2 oz / 10 mil)',
    labelEn: 'Heavy Copper Power (2 oz / 10 mil)',
    minTraceWidthMm: 0.25,
    minClearanceMm: 0.25,
    minDrillMm: 0.4,
    edgeClearanceMm: 1.8,
  },
};

export const DEFAULT_PCB_FAB_SPEC: Readonly<PcbFabSpec> = {
  material: 'fr4-tg135',
  copperOz: 1,
  surfaceFinish: 'enig',
  silkscreenColor: 'white',
  layerCount: 2,
  fabPreset: 'standard-jlcpcb',
  minTraceWidthMm: 0.127,
  minClearanceMm: 0.127,
  minDrillMm: 0.3,
  edgeClearanceMm: PCB_EDGE_CLEARANCE_MM,
};

/** Resolve full commercial fab spec with backward-compatible defaults */
export function getPcbFabSpec(doc?: Partial<PcbBoardDocument> | null): PcbFabSpec {
  const s = doc?.fabSpec;
  if (!s) return { ...DEFAULT_PCB_FAB_SPEC };
  return {
    material: s.material in PCB_MATERIAL_SPECS ? s.material : DEFAULT_PCB_FAB_SPEC.material,
    copperOz: s.copperOz === 0.5 || s.copperOz === 1 || s.copperOz === 2 ? s.copperOz : 1,
    surfaceFinish: s.surfaceFinish in PCB_FINISH_SPECS ? s.surfaceFinish : DEFAULT_PCB_FAB_SPEC.surfaceFinish,
    silkscreenColor:
      s.silkscreenColor === 'white' || s.silkscreenColor === 'black' || s.silkscreenColor === 'yellow'
        ? s.silkscreenColor
        : 'white',
    layerCount: 2,
    fabPreset: s.fabPreset in PCB_FAB_PRESETS ? s.fabPreset : 'standard-jlcpcb',
    minTraceWidthMm: Number.isFinite(s.minTraceWidthMm) && s.minTraceWidthMm > 0 ? s.minTraceWidthMm : 0.127,
    minClearanceMm: Number.isFinite(s.minClearanceMm) && s.minClearanceMm > 0 ? s.minClearanceMm : 0.127,
    minDrillMm: Number.isFinite(s.minDrillMm) && s.minDrillMm > 0 ? s.minDrillMm : 0.3,
    edgeClearanceMm:
      Number.isFinite(s.edgeClearanceMm) && s.edgeClearanceMm > 0
        ? s.edgeClearanceMm
        : PCB_EDGE_CLEARANCE_MM,
  };
}

/**
 * IPC-2221 standard trace-width calculator (mm).
 * External layer: k = 0.048, b = 0.44, c = 0.725; Internal layer: k = 0.024.
 * Copper thickness: 1 oz = 35 µm = 1.378 mil.
 */
export function calculateIpc2221TraceWidthMm(
  currentAmps: number,
  copperOz: PcbCopperWeightOz = 1,
  tempRiseC = 10,
  isExternal = true
): number {
  const I = Math.max(0, Number.isFinite(currentAmps) ? currentAmps : 0);
  if (I <= 0) return 0;
  const dT = Math.max(1, Number.isFinite(tempRiseC) ? tempRiseC : 10);
  const k = isExternal ? 0.048 : 0.024;
  const areaMil2 = Math.pow(I / (k * Math.pow(dT, 0.44)), 1 / 0.725);
  const thicknessMil = 1.378 * copperOz;
  const widthMil = areaMil2 / thicknessMil;
  return roundMm(widthMil * 0.0254);
}

/** Inverse IPC-2221 calculator: maximum safe current (A) for a given trace width (mm) */
export function calculateIpc2221MaxCurrentA(
  widthMm: number,
  copperOz: PcbCopperWeightOz = 1,
  tempRiseC = 10,
  isExternal = true
): number {
  const w = Math.max(0, Number.isFinite(widthMm) ? widthMm : 0);
  if (w <= 0) return 0;
  const dT = Math.max(1, Number.isFinite(tempRiseC) ? tempRiseC : 10);
  const k = isExternal ? 0.048 : 0.024;
  const widthMil = w / 0.0254;
  const areaMil2 = widthMil * (1.378 * copperOz);
  const amps = k * Math.pow(dT, 0.44) * Math.pow(areaMil2, 0.725);
  return Math.round(amps * 1000) / 1000;
}
