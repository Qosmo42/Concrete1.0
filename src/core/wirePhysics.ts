/**
 * CircuitLoft — Unified Wire & PCB Copper Trace Physics + Right-Click Policy
 *
 * Implements:
 *  - Authentic conductor material resistivity table (Copper, Aluminum, Silver-Plated, Tinned Copper)
 *  - Standard AWG wire diameter presets (30..18 AWG) & PCB trace width presets (0.20..1.0 mm)
 *  - Exact physical resistance R = rho * L / A for round wires (3D/2D) and rectangular PCB traces
 *  - IPC-2221 external-layer current capacity (PCB) & wire ampacity ratings
 *  - Auto geometric length calculation across 3D Breadboard, 2D Schematic, and PCB Studio
 *  - Unified Altium / KiCad / OrCAD right-click state machine (`resolveUnifiedRightClickAction`)
 */

import { getHoleWorldPosition } from './breadboardGeometry';
import type { BenchModule, JumperWire, PlacedComponent, WireEndpoint } from './types';
import { parseComponentPinEndpoint } from './types';

export type ConductorMaterialId =
  | 'copper'
  | 'aluminum'
  | 'silver-plated'
  | 'tinned-copper';

export interface ConductorMaterialSpec {
  id: ConductorMaterialId;
  nameFa: string;
  nameEn: string;
  shortFa: string;
  shortEn: string;
  /** Electrical resistivity rho in Ohm·m at 20°C */
  resistivityOhmM: number;
  /** Temperature coefficient alpha in 1/°C */
  tempCoeffPerC: number;
  /** Display accent hex */
  swatchHex: string;
}

export const CONDUCTOR_MATERIALS: Record<ConductorMaterialId, ConductorMaterialSpec> = {
  copper: {
    id: 'copper',
    nameFa: 'مس خالص (Copper)',
    nameEn: 'Pure Copper (Cu)',
    shortFa: 'مس خالص',
    shortEn: 'Copper',
    resistivityOhmM: 1.68e-8,
    tempCoeffPerC: 0.00393,
    swatchHex: '#d97706',
  },
  aluminum: {
    id: 'aluminum',
    nameFa: 'آلومینیوم (Aluminum)',
    nameEn: 'Aluminum (Al)',
    shortFa: 'آلومینیوم',
    shortEn: 'Aluminum',
    resistivityOhmM: 2.82e-8,
    tempCoeffPerC: 0.00429,
    swatchHex: '#94a3b8',
  },
  'silver-plated': {
    id: 'silver-plated',
    nameFa: 'مس نقره‌اندود (Silver-Plated)',
    nameEn: 'Silver-Plated Copper',
    shortFa: 'نقره‌اندود',
    shortEn: 'Silver-Plated',
    resistivityOhmM: 1.59e-8,
    tempCoeffPerC: 0.0038,
    swatchHex: '#e2e8f0',
  },
  'tinned-copper': {
    id: 'tinned-copper',
    nameFa: 'مس قلع‌اندود (Tinned Copper)',
    nameEn: 'Tinned Copper',
    shortFa: 'قلع‌اندود',
    shortEn: 'Tinned Cu',
    resistivityOhmM: 1.80e-8,
    tempCoeffPerC: 0.0039,
    swatchHex: '#cbd5e1',
  },
};

export const CONDUCTOR_MATERIAL_LIST: readonly ConductorMaterialSpec[] = [
  CONDUCTOR_MATERIALS.copper,
  CONDUCTOR_MATERIALS.aluminum,
  CONDUCTOR_MATERIALS['silver-plated'],
  CONDUCTOR_MATERIALS['tinned-copper'],
];

export interface AwgPresetSpec {
  awg: number;
  diameterMm: number;
  areaMm2: number;
}

export const AWG_PRESETS: readonly AwgPresetSpec[] = [
  { awg: 30, diameterMm: 0.255, areaMm2: Math.PI * (0.255 / 2) ** 2 },
  { awg: 26, diameterMm: 0.405, areaMm2: Math.PI * (0.405 / 2) ** 2 },
  { awg: 24, diameterMm: 0.511, areaMm2: Math.PI * (0.511 / 2) ** 2 },
  { awg: 22, diameterMm: 0.644, areaMm2: Math.PI * (0.644 / 2) ** 2 },
  { awg: 20, diameterMm: 0.812, areaMm2: Math.PI * (0.812 / 2) ** 2 },
  { awg: 18, diameterMm: 1.024, areaMm2: Math.PI * (1.024 / 2) ** 2 },
];

export const DEFAULT_WIRE_MATERIAL: ConductorMaterialId = 'copper';
export const DEFAULT_WIRE_AWG = 22;
export const DEFAULT_WIRE_DIAMETER_MM = 0.644;

export const PCB_TRACE_WIDTH_PRESETS_MM: readonly number[] = [0.2, 0.25, 0.32, 0.65, 1.0];

/** Copper foil thickness in meters per oz/ft² (1 oz = 35 µm) */
export const PCB_COPPER_OZ_THICKNESS_M: Record<0.5 | 1 | 2, number> = {
  0.5: 17.5e-6,
  1: 35e-6,
  2: 70e-6,
};

/** Optional physical conductor datasheet attached to a 3D JumperWire or 2D SchematicWireEdge */
export interface WireConductorSpec {
  material?: ConductorMaterialId;
  awg?: number;
  /** Conductor diameter in mm (default 0.644 mm = 22 AWG) */
  diameterMm?: number;
  /** Manual length override in mm (`null`/`undefined` => auto geometric length) */
  customLengthMm?: number | null;
}

export interface CompiledResistiveWire {
  wireId: string;
  startNetId: string;
  endNetId: string;
  resistanceOhms: number;
  lengthMm: number;
  diameterMm: number;
  material: ConductorMaterialId;
  maxCurrentA: number;
}

export interface WirePhysicsMetrics {
  material: ConductorMaterialId;
  resistivityOhmM: number;
  lengthMm: number;
  areaMm2: number;
  resistanceOhms: number;
  maxCurrentA: number;
}

/** Find the closest standard AWG preset to a given wire diameter in mm */
export function findNearestAwg(diameterMm: number): number | null {
  let best: AwgPresetSpec | null = null;
  let bestDiff = Infinity;
  for (const p of AWG_PRESETS) {
    const diff = Math.abs(p.diameterMm - diameterMm);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = p;
    }
  }
  return best && bestDiff <= 0.025 ? best.awg : null;
}

/**
 * True when a wire has an explicit physical conductor datasheet configured by the user.
 * Default wires (conductor === undefined) keep zero-overhead Union-Find merging in netlist
 * compilation, while configured wires stamp their exact R = rho * L / A into MNA!
 */
export function isResistiveConductorWire(conductor?: WireConductorSpec | null): boolean {
  if (!conductor) return false;
  return (
    conductor.material !== undefined ||
    conductor.diameterMm !== undefined ||
    conductor.awg !== undefined ||
    (conductor.customLengthMm !== undefined && conductor.customLengthMm !== null)
  );
}

/**
 * Compute exact physical resistance R = rho * L / A and safe continuous ampacity
 * for a cylindrical wire (3D breadboard jumper or 2D schematic wire).
 */
export function computeRoundWireMetrics(params: {
  material?: ConductorMaterialId;
  diameterMm?: number;
  lengthMm: number;
}): WirePhysicsMetrics {
  const matId: ConductorMaterialId =
    params.material && CONDUCTOR_MATERIALS[params.material]
      ? params.material
      : DEFAULT_WIRE_MATERIAL;
  const mat = CONDUCTOR_MATERIALS[matId];
  const dMm = Math.max(0.02, Math.min(25, Number.isFinite(params.diameterMm) ? params.diameterMm! : DEFAULT_WIRE_DIAMETER_MM));
  const lenMm = Math.max(0.1, Number.isFinite(params.lengthMm) ? params.lengthMm : 25.4);

  const radiusM = (dMm * 1e-3) * 0.5;
  const areaM2 = Math.PI * radiusM * radiusM;
  const areaMm2 = areaM2 * 1e6;
  const lengthM = lenMm * 1e-3;

  const resistanceOhms = (mat.resistivityOhmM * lengthM) / areaM2;

  // Continuous free-air/breadboard wire ampacity calibrated to standard AWG tables (22 AWG Cu ≈ 3.2 A, 18 AWG ≈ 7.2 A, 30 AWG ≈ 0.85 A)
  // scaled by sqrt(rho_Cu / rho_mat) for equal I^2*R thermal dissipation
  const cuFactor = Math.sqrt(CONDUCTOR_MATERIALS.copper.resistivityOhmM / mat.resistivityOhmM);
  const maxCurrentA = Number((7.25 * Math.pow(areaMm2, 0.725) * cuFactor).toFixed(2));

  return {
    material: matId,
    resistivityOhmM: mat.resistivityOhmM,
    lengthMm: lenMm,
    areaMm2,
    resistanceOhms,
    maxCurrentA: Math.max(0.05, maxCurrentA),
  };
}

/**
 * Compute exact physical resistance R = rho * L / (w * t) and IPC-2221 external-layer
 * current capacity (ΔT = 10°C) for a rectangular PCB trace segment or net.
 */
export function computePcbTraceMetrics(params: {
  material?: ConductorMaterialId;
  widthMm: number;
  copperOz: 0.5 | 1 | 2;
  lengthMm: number;
  tempRiseC?: number;
}): WirePhysicsMetrics {
  const matId: ConductorMaterialId =
    params.material && CONDUCTOR_MATERIALS[params.material]
      ? params.material
      : DEFAULT_WIRE_MATERIAL;
  const mat = CONDUCTOR_MATERIALS[matId];
  const wMm = Math.max(0.05, Math.min(50, Number.isFinite(params.widthMm) ? params.widthMm : 0.32));
  const lenMm = Math.max(0.1, Number.isFinite(params.lengthMm) ? params.lengthMm : 10);
  const oz: 0.5 | 1 | 2 = params.copperOz === 0.5 || params.copperOz === 2 ? params.copperOz : 1;
  const thicknessM = PCB_COPPER_OZ_THICKNESS_M[oz];

  const areaM2 = (wMm * 1e-3) * thicknessM;
  const areaMm2 = areaM2 * 1e6;
  const lengthM = lenMm * 1e-3;
  const resistanceOhms = (mat.resistivityOhmM * lengthM) / areaM2;

  // IPC-2221 External Layer: I = 0.048 * (dT^0.44) * (A_mil^2)^0.725
  const dT = Math.max(5, params.tempRiseC ?? 10);
  const milM = 25.4e-6;
  const areaMil2 = areaM2 / (milM * milM);
  const cuFactor = Math.sqrt(CONDUCTOR_MATERIALS.copper.resistivityOhmM / mat.resistivityOhmM);
  const maxCurrentA = Number((0.048 * Math.pow(dT, 0.44) * Math.pow(areaMil2, 0.725) * cuFactor).toFixed(2));

  return {
    material: matId,
    resistivityOhmM: mat.resistivityOhmM,
    lengthMm: lenMm,
    areaMm2,
    resistanceOhms,
    maxCurrentA: Math.max(0.05, maxCurrentA),
  };
}

/** Resolve world XZ coordinates (in meters) for a 3D jumper wire endpoint */
function resolve3dEndpointXZ(
  ep: WireEndpoint,
  moduleById: Map<string, BenchModule>,
  compById: Map<string, PlacedComponent>
): [number, number] | null {
  const compRef = parseComponentPinEndpoint(ep);
  if (compRef) {
    const comp = compById.get(compRef.componentId);
    if (comp?.benchPos) return [comp.benchPos[0], comp.benchPos[1]];
    return null;
  }
  const mod = moduleById.get(ep.boardId);
  if (!mod) return null;
  const pos = getHoleWorldPosition(mod, ep.holeId);
  return pos ? [pos[0], pos[2]] : null;
}

/**
 * Compute automatic geometric conductor length (mm) for a 3D Breadboard JumperWire
 * using real SI world coordinates, waypoints, and jumper arch / stripped lead tails.
 */
export function computeJumperWireAutoLengthMm(
  wire: JumperWire,
  modules: ReadonlyArray<BenchModule>,
  components: ReadonlyArray<PlacedComponent> = []
): number {
  const modMap = new Map(modules.map((m) => [m.id, m]));
  const compMap = new Map(components.map((c) => [c.id, c]));
  const p0 = resolve3dEndpointXZ(wire.start, modMap, compMap);
  const p1 = resolve3dEndpointXZ(wire.end, modMap, compMap);
  if (!p0 || !p1) return 30.0;

  let pathM = 0;
  if (wire.waypoints && wire.waypoints.length > 0) {
    let cx = p0[0];
    let cz = p0[1];
    for (const wp of wire.waypoints) {
      pathM += Math.hypot(wp.x - cx, wp.z - cz);
      cx = wp.x;
      cz = wp.z;
    }
    pathM += Math.hypot(p1[0] - cx, p1[1] - cz);
    // Add 2 × 5 mm vertical plunge leads into breadboard spring clips
    pathM += 0.01;
  } else {
    const straightM = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (wire.style === 'arched') {
      const archH = wire.archHeightM ?? Math.min(0.032, Math.max(0.01, straightM * 0.28));
      // Parabolic arc approximation + 2 × 5 mm pin insertion tails
      pathM = Math.hypot(straightM, 2 * archH) + 0.01;
    } else {
      pathM = straightM + 0.01;
    }
  }

  return Number(Math.max(5.0, pathM * 1000).toFixed(1));
}

/**
 * Compute automatic geometric conductor length (mm) for a 2D Schematic wire polyline
 * (maps 20 px schematic grid unit -> 5.08 mm physical bench equivalent).
 */
export function computeSchematicWireAutoLengthMm(points: ReadonlyArray<[number, number]>): number {
  if (!points || points.length < 2) return 25.4;
  let totalPx = 0;
  for (let i = 0; i < points.length - 1; i++) {
    totalPx += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  }
  const mm = (totalPx / 20) * 5.08;
  return Number(Math.max(5.0, mm).toFixed(1));
}

/** Compute exact geometric length (mm) of a single PCB trace segment */
export function computePcbTraceAutoLengthMm(trace: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}): number {
  return Number(Math.max(0.1, Math.hypot(trace.x2 - trace.x1, trace.y2 - trace.y1)).toFixed(2));
}

/** Compute total geometric length (mm) of all PCB trace segments belonging to a net */
export function computePcbNetAutoLengthMm(
  traces: ReadonlyArray<{ netId: string; x1: number; y1: number; x2: number; y2: number }>,
  netId: string
): number {
  let sum = 0;
  for (const tr of traces) {
    if (tr.netId === netId) {
      sum += Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1);
    }
  }
  return Number(Math.max(0.1, sum).toFixed(2));
}

/** Format conductor resistance cleanly in µΩ / mΩ / Ω / kΩ */
export function formatConductorResistance(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms < 0) return '0.00 mΩ';
  if (ohms < 1e-3) return `${(ohms * 1e6).toFixed(1)} µΩ`;
  if (ohms < 1) return `${(ohms * 1e3).toFixed(2)} mΩ`;
  if (ohms < 1000) return `${ohms.toFixed(3)} Ω`;
  return `${(ohms / 1000).toFixed(3)} kΩ`;
}

// =============================================================================
// UNIFIED ALTIUM / KICAD / ORCAD RIGHT-CLICK STATE MACHINE (3D / 2D / PCB)
// =============================================================================

export type UnifiedRightClickAction =
  | 'finish-or-cancel-draft'
  | 'exit-active-mode'
  | 'open-context-menu';

export interface UnifiedRightClickState {
  /** True while actively drawing a wire (`wireDraft` in 3D/2D) or PCB trace (`traceDraft` in PCB) */
  hasActiveDraft: boolean;
  /** True while placing a part/module/component (`placingCatalogId`, `placingItem`, `twoPinDraft`) */
  isPlacing: boolean;
  /** Current active tool id (`'select'` is the idle selection tool across all 3 studios) */
  activeTool: string;
  /** True while moving/dragging a component or footprint */
  isMovingOrDragging?: boolean;
  /** True while connecting an instrument probe/lead (`activeLeadConnect` in 3D) */
  hasActiveLeadConnect?: boolean;
  /** True while in a non-default navigation/view/interactive mode (Zoom, Pan, Focused Instrument, Cursor-Follow Flashlight, Meander Tune, Inline/Text Edit, Diff-Probe Anchor) */
  hasActiveViewOrSpecialMode?: boolean;
}

/**
 * Unified EDA right-click resolver shared across 3D Breadboard, 2D Schematic, and PCB Studio:
 *  1. Active wire/trace draft -> finish/cancel draft cleanly (NO context menu)
 *  2. Any active tool, placement, move, lead-connect, or view/nav mode (Zoom/Pan/Focus/Follow) -> exit immediately to idle Select/Orbit (NO context menu)
 *  3. Normal idle `'select'` + `'orbit'` mode -> open compact context menu
 */
export function resolveUnifiedRightClickAction(
  state: UnifiedRightClickState
): UnifiedRightClickAction {
  if (state.hasActiveDraft) {
    return 'finish-or-cancel-draft';
  }
  if (
    state.isPlacing ||
    state.activeTool !== 'select' ||
    Boolean(state.isMovingOrDragging) ||
    Boolean(state.hasActiveLeadConnect) ||
    Boolean(state.hasActiveViewOrSpecialMode)
  ) {
    return 'exit-active-mode';
  }
  return 'open-context-menu';
}
