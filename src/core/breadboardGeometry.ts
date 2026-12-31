/**
 * CircuitLoft — SI-Meter Breadboard Geometry, Hole Picking & Dovetail Snapping
 *
 * Units: 1 Three.js unit = 1 SI meter (Y-Up).
 * Standard 0.1" breadboard pitch = 0.00254 m (2.54 mm).
 * Default dimensions match blender-art/electronics_kit.py (165 x 55 x 9.5 mm)
 * and automatically sync with public/models/asset-manifest.json at runtime.
 */

import type { AssetManifest, BreadboardGridManifest, PortSpec } from './contracts';
import type { BenchModule, BenchModuleKind, PinConnection, PlacedComponent, SnapEdge, WireEndpoint } from './types';

export const PITCH = 0.00254; // 2.54 mm exact standard DIP pitch

export type MainRowLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J';
export type RailRowKey = 'T+' | 'T-' | 'B+' | 'B-' | 'P+' | 'P-';

export interface BreadboardHole {
  /** Local hole ID within the board: 'A1'..'J63', 'T+1'..'T+50', 'T-1'..'B-50', 'P+1'..'P-50' */
  holeId: string;
  section: 'main-ae' | 'main-fj' | 'rail-top' | 'rail-bottom' | 'rail-strip';
  /** Electrical strip key local to this module */
  stripId: string;
  rowLabel: string;
  /** 1-based index: 1..63 for main columns, 1..50 for rail sockets */
  colIndex: number;
  /** Local X in meters (board centered at X=0) */
  localX: number;
  /** Local Y in meters (top surface of breadboard plastic) */
  localY: number;
  /** Local Z in meters (Y-up glTF coordinate: -Z is back/top, +Z is front/bottom) */
  localZ: number;
  polarity?: '+' | '-';
}

export interface BreadboardGeometryConfig {
  pitchM: number;
  topSurfaceY: number;
  socketDepthM: number;
  pinPlungeY: number;
  widthM: number;
  bb830DepthM: number;
  core630DepthM: number;
  powerRailDepthM: number;
  heightM: number;
  colCount: number;
  /** Main rows local Z in meters (glTF Y-Up: J is -Z back, A is +Z front) */
  mainRowZ: Record<MainRowLetter, number>;
  /** Full MB-102 830 rail local Z positions */
  bb830RailRowZ: Record<'T+' | 'T-' | 'B+' | 'B-', number>;
  /** Standalone power rail strip local Z positions (centered around local Z = 0) */
  standaloneRailRowZ: Record<'P+' | 'P-', number>;
  /** Column integer offsets (-29..+29) for the 50 rail holes (10 groups of 5) */
  railColOffsets: number[];
  /** Whether MB-102 power rails are electrically split at the center (after hole 25) */
  railSplitMid: boolean;
  /** Center-to-center snap distance in X for side-by-side dovetail interlocking */
  dovetailOffsetX: number;
  /** Center-to-center snap distance in Z between Core 630 and Power Rail strip */
  coreToRailOffsetZ: number;
  /** Center-to-center snap distance in Z between two full 830 breadboards */
  bb830To830OffsetZ: number;
}

function buildDefaultRailColOffsets(): number[] {
  const slots: number[] = [];
  for (let grp = 0; grp < 10; grp++) {
    for (let k = 0; k < 5; k++) {
      slots.push(grp * 6 + k - 29);
    }
  }
  return slots;
}

/** Exact measured constants synced with public/models/asset-manifest.json */
export const DEFAULT_BREADBOARD_CONFIG: BreadboardGeometryConfig = {
  pitchM: PITCH,
  topSurfaceY: 0.0095,
  socketDepthM: 0.0034,
  pinPlungeY: 0.0061,
  widthM: 0.165,
  bb830DepthM: 0.055,
  core630DepthM: 0.0338,
  powerRailDepthM: 0.0106,
  heightM: 0.0095,
  colCount: 63,
  // glTF Y-up coordinates matching asset-manifest.json breadboardGrid.rowZ
  mainRowZ: {
    J: -0.01397,
    I: -0.01143,
    H: -0.00889,
    G: -0.00635,
    F: -0.00381,
    E: 0.00381,
    D: 0.00635,
    C: 0.00889,
    B: 0.01143,
    A: 0.01397,
  },
  // Matches asset-manifest.json breadboardGrid.powerRails.inBreadboard830
  bb830RailRowZ: {
    'T+': -0.02347,
    'T-': -0.02093,
    'B+': 0.02093,
    'B-': 0.02347,
  },
  // Matches asset-manifest.json breadboardGrid.powerRails.inStandaloneRail
  standaloneRailRowZ: {
    'P+': -0.00127,
    'P-': 0.00127,
  },
  railColOffsets: buildDefaultRailColOffsets(),
  railSplitMid: false,
  dovetailOffsetX: 0.165,
  // Exact 0.0338/2 + 0.0106/2 = 0.0222 m (aligns standalone rail rows with breadboard_830 to 0.000000 m!)
  coreToRailOffsetZ: 0.0222,
  bb830To830OffsetZ: 0.055,
};

let activeConfig: BreadboardGeometryConfig = { ...DEFAULT_BREADBOARD_CONFIG };

// Cache per module kind for fast sub-millimeter lookup without allocations
const holeListCache = new Map<BenchModuleKind, BreadboardHole[]>();
const holeMapCache = new Map<BenchModuleKind, Map<string, BreadboardHole>>();

export function getBreadboardConfig(): BreadboardGeometryConfig {
  return activeConfig;
}

export function resetBreadboardConfig(): void {
  activeConfig = {
    ...DEFAULT_BREADBOARD_CONFIG,
    mainRowZ: { ...DEFAULT_BREADBOARD_CONFIG.mainRowZ },
    bb830RailRowZ: { ...DEFAULT_BREADBOARD_CONFIG.bb830RailRowZ },
    standaloneRailRowZ: { ...DEFAULT_BREADBOARD_CONFIG.standaloneRailRowZ },
    railColOffsets: [...DEFAULT_BREADBOARD_CONFIG.railColOffsets],
  };
  holeListCache.clear();
  holeMapCache.clear();
}

/**
 * Sync breadboard exact constants from public/models/asset-manifest.json once loaded.
 */
export function syncBreadboardGeometryFromManifest(
  manifest: AssetManifest | BreadboardGridManifest
): BreadboardGeometryConfig {
  const grid: BreadboardGridManifest | undefined =
    'breadboardGrid' in manifest ? manifest.breadboardGrid : manifest;

  if (!grid) return activeConfig;

  const next: BreadboardGeometryConfig = {
    ...activeConfig,
    mainRowZ: { ...activeConfig.mainRowZ },
    bb830RailRowZ: { ...activeConfig.bb830RailRowZ },
    standaloneRailRowZ: { ...activeConfig.standaloneRailRowZ },
    railColOffsets: grid.powerRails?.railColOffsets
      ? [...grid.powerRails.railColOffsets]
      : [...activeConfig.railColOffsets],
  };

  if (typeof grid.pitch === 'number' && grid.pitch > 0) next.pitchM = grid.pitch;
  if (typeof grid.topSurfaceY === 'number') next.topSurfaceY = grid.topSurfaceY;
  if (typeof grid.socketDepth === 'number') next.socketDepthM = grid.socketDepth;
  if (typeof grid.pinPlungeY === 'number') next.pinPlungeY = grid.pinPlungeY;
  if (typeof grid.colCount === 'number' && grid.colCount > 0) next.colCount = grid.colCount;

  if (grid.moduleDimensions) {
    const bb = grid.moduleDimensions.breadboard_830;
    const core = grid.moduleDimensions.breadboard_core_630;
    const rail = grid.moduleDimensions.breadboard_power_rail;
    if (bb) {
      next.widthM = bb.widthX;
      next.bb830DepthM = bb.depthZ;
      next.heightM = bb.heightY;
    }
    if (core) next.core630DepthM = core.depthZ;
    if (rail) next.powerRailDepthM = rail.depthZ;
  }

  if (grid.dovetailSnapOffsets) {
    const dt = grid.dovetailSnapOffsets;
    if (typeof dt.board830SideBySideX === 'number') next.dovetailOffsetX = dt.board830SideBySideX;
    if (typeof dt.board830StackZ === 'number') next.bb830To830OffsetZ = dt.board830StackZ;
    if (Array.isArray(dt.coreToBottomRail) && typeof dt.coreToBottomRail[2] === 'number') {
      next.coreToRailOffsetZ = Math.abs(dt.coreToBottomRail[2]);
    }
  }

  if (grid.rowZ) {
    for (const [k, v] of Object.entries(grid.rowZ)) {
      const upper = k.toUpperCase() as MainRowLetter;
      if (upper in next.mainRowZ && typeof v === 'number') {
        next.mainRowZ[upper] = v;
      }
    }
  }

  if (grid.powerRails?.inBreadboard830) {
    const r830 = grid.powerRails.inBreadboard830;
    next.bb830RailRowZ['T+'] = r830.topPosZ;
    next.bb830RailRowZ['T-'] = r830.topNegZ;
    next.bb830RailRowZ['B+'] = r830.botPosZ;
    next.bb830RailRowZ['B-'] = r830.botNegZ;
  }

  if (grid.powerRails?.inStandaloneRail) {
    const rs = grid.powerRails.inStandaloneRail;
    next.standaloneRailRowZ['P+'] = rs.posZ;
    next.standaloneRailRowZ['P-'] = rs.negZ;
  }

  if (grid.powerRails?.railSplitStructure) {
    next.railSplitMid = !grid.powerRails.railSplitStructure.continuousBus;
  }

  activeConfig = next;
  holeListCache.clear();
  holeMapCache.clear();
  return activeConfig;
}

export function getModuleDimensions(kind: BenchModuleKind): {
  widthM: number;
  depthM: number;
  heightM: number;
  topSurfaceY: number;
} {
  const cfg = activeConfig;
  if (kind === 'bb-830') {
    return {
      widthM: cfg.widthM,
      depthM: cfg.bb830DepthM,
      heightM: cfg.heightM,
      topSurfaceY: cfg.topSurfaceY,
    };
  }
  if (kind === 'bb-core-630') {
    return {
      widthM: cfg.widthM,
      depthM: cfg.core630DepthM,
      heightM: cfg.heightM,
      topSurfaceY: cfg.topSurfaceY,
    };
  }
  return {
    widthM: cfg.widthM,
    depthM: cfg.powerRailDepthM,
    heightM: cfg.heightM,
    topSurfaceY: cfg.topSurfaceY,
  };
}

/** Generate all holes for a given breadboard module type in exact local SI-meter coordinates */
export function getModuleHoles(kind: BenchModuleKind): BreadboardHole[] {
  const cached = holeListCache.get(kind);
  if (cached) return cached;

  const cfg = activeConfig;
  const holes: BreadboardHole[] = [];
  const halfCols = (cfg.colCount + 1) / 2; // 32 for 63 columns

  if (kind === 'bb-830' || kind === 'bb-core-630') {
    const aeRows: MainRowLetter[] = ['A', 'B', 'C', 'D', 'E'];
    const fjRows: MainRowLetter[] = ['F', 'G', 'H', 'I', 'J'];

    for (let col = 1; col <= cfg.colCount; col++) {
      const localX = (col - halfCols) * cfg.pitchM;
      for (const row of aeRows) {
        holes.push({
          holeId: `${row}${col}`,
          section: 'main-ae',
          stripId: `main-ae-${col}`,
          rowLabel: row,
          colIndex: col,
          localX,
          localY: cfg.topSurfaceY,
          localZ: cfg.mainRowZ[row],
        });
      }
      for (const row of fjRows) {
        holes.push({
          holeId: `${row}${col}`,
          section: 'main-fj',
          stripId: `main-fj-${col}`,
          rowLabel: row,
          colIndex: col,
          localX,
          localY: cfg.topSurfaceY,
          localZ: cfg.mainRowZ[row],
        });
      }
    }
  }

  if (kind === 'bb-830') {
    const railDefs: Array<{ key: 'T+' | 'T-' | 'B+' | 'B-'; section: 'rail-top' | 'rail-bottom'; polarity: '+' | '-' }> = [
      { key: 'T+', section: 'rail-top', polarity: '+' },
      { key: 'T-', section: 'rail-top', polarity: '-' },
      { key: 'B+', section: 'rail-bottom', polarity: '+' },
      { key: 'B-', section: 'rail-bottom', polarity: '-' },
    ];
    for (const rail of railDefs) {
      const localZ = cfg.bb830RailRowZ[rail.key];
      cfg.railColOffsets.forEach((colOff, idx) => {
        const num = idx + 1;
        const halfTag = cfg.railSplitMid ? (num <= 25 ? '-L' : '-R') : '';
        holes.push({
          holeId: `${rail.key}${num}`,
          section: rail.section,
          stripId: `rail-${rail.key}${halfTag}`,
          rowLabel: rail.key,
          colIndex: num,
          localX: colOff * cfg.pitchM,
          localY: cfg.topSurfaceY,
          localZ,
          polarity: rail.polarity,
        });
      });
    }
  }

  if (kind === 'bb-power-rail') {
    const railDefs: Array<{ key: 'P+' | 'P-'; polarity: '+' | '-' }> = [
      { key: 'P+', polarity: '+' },
      { key: 'P-', polarity: '-' },
    ];
    for (const rail of railDefs) {
      const localZ = cfg.standaloneRailRowZ[rail.key];
      cfg.railColOffsets.forEach((colOff, idx) => {
        const num = idx + 1;
        const halfTag = cfg.railSplitMid ? (num <= 25 ? '-L' : '-R') : '';
        holes.push({
          holeId: `${rail.key}${num}`,
          section: 'rail-strip',
          stripId: `rail-${rail.key}${halfTag}`,
          rowLabel: rail.key,
          colIndex: num,
          localX: colOff * cfg.pitchM,
          localY: cfg.topSurfaceY,
          localZ,
          polarity: rail.polarity,
        });
      });
    }
  }

  holeListCache.set(kind, holes);
  holeMapCache.set(kind, new Map(holes.map((h) => [h.holeId, h])));
  return holes;
}

export function getHoleById(kind: BenchModuleKind, holeId: string): BreadboardHole | undefined {
  if (!holeMapCache.has(kind)) {
    getModuleHoles(kind);
  }
  return holeMapCache.get(kind)?.get(holeId);
}

/** Return all holes sharing the same electrical metal clip strip on a module */
export function getStripHoles(kind: BenchModuleKind, holeId: string): BreadboardHole[] {
  const hole = getHoleById(kind, holeId);
  if (!hole) return [];
  return getModuleHoles(kind).filter((h) => h.stripId === hole.stripId);
}

/** Canonical globally unique hole key across multiple breadboards */
export function makeHoleKey(boardId: string, holeId: string): string {
  return `${boardId}:${holeId}`;
}

export function parseHoleKey(holeKey: string): WireEndpoint | null {
  const idx = holeKey.indexOf(':');
  if (idx <= 0 || idx === holeKey.length - 1) return null;
  return {
    boardId: holeKey.slice(0, idx),
    holeId: holeKey.slice(idx + 1),
  };
}

/** Transform a module-local point (x, y, z) into world space (meters) */
export function localToWorld(
  mod: Pick<BenchModule, 'x' | 'y' | 'z' | 'rotationY'>,
  localX: number,
  localY: number,
  localZ: number
): [number, number, number] {
  const cos = Math.cos(mod.rotationY);
  const sin = Math.sin(mod.rotationY);
  // Standard Three.js Y-axis rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
  const wx = mod.x + localX * cos + localZ * sin;
  const wy = mod.y + localY;
  const wz = mod.z - localX * sin + localZ * cos;
  return [wx, wy, wz];
}

/** Transform a world point (x, z) into module-local (localX, localZ) */
export function worldToLocalXZ(
  mod: Pick<BenchModule, 'x' | 'z' | 'rotationY'>,
  worldX: number,
  worldZ: number
): [number, number] {
  const dx = worldX - mod.x;
  const dz = worldZ - mod.z;
  const cos = Math.cos(mod.rotationY);
  const sin = Math.sin(mod.rotationY);
  // Inverse Y-axis rotation: lx = dx*cos - dz*sin, lz = dx*sin + dz*cos
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return [localX, localZ];
}

/** Get the exact 3D world position (meters) of a hole on a placed BenchModule */
export function getHoleWorldPosition(
  mod: BenchModule,
  holeId: string
): [number, number, number] | null {
  const hole = getHoleById(mod.kind, holeId);
  if (!hole) return null;
  return localToWorld(mod, hole.localX, hole.localY, hole.localZ);
}

/**
 * Fast mathematical hole picking in local coordinates (zero raycast mesh bloat).
 * Returns the nearest hole within maxDistanceM (default 0.0022 m ≈ 0.87 pitch).
 */
export function findNearestHoleLocal(
  kind: BenchModuleKind,
  localX: number,
  localZ: number,
  maxDistanceM = 0.0022
): { hole: BreadboardHole; distanceM: number } | null {
  const dims = getModuleDimensions(kind);
  // Quick bounding-box reject with tolerance
  if (
    Math.abs(localX) > dims.widthM / 2 + maxDistanceM ||
    Math.abs(localZ) > dims.depthM / 2 + maxDistanceM
  ) {
    return null;
  }

  const holes = getModuleHoles(kind);
  let bestHole: BreadboardHole | null = null;
  let bestDistSq = maxDistanceM * maxDistanceM;

  for (let i = 0; i < holes.length; i++) {
    const h = holes[i];
    const dx = localX - h.localX;
    const dz = localZ - h.localZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      bestHole = h;
    }
  }

  if (!bestHole) return null;
  return { hole: bestHole, distanceM: Math.sqrt(bestDistSq) };
}

/** Pick nearest hole across ALL placed bench breadboard modules from a world XZ coordinate */
export function findNearestHoleWorld(
  modules: BenchModule[],
  worldX: number,
  worldZ: number,
  maxDistanceM = 0.0022
): {
  module: BenchModule;
  hole: BreadboardHole;
  worldPos: [number, number, number];
  distanceM: number;
} | null {
  let best: {
    module: BenchModule;
    hole: BreadboardHole;
    worldPos: [number, number, number];
    distanceM: number;
  } | null = null;

  for (const mod of modules) {
    const [lx, lz] = worldToLocalXZ(mod, worldX, worldZ);
    const hit = findNearestHoleLocal(mod.kind, lx, lz, best ? best.distanceM : maxDistanceM);
    if (hit) {
      best = {
        module: mod,
        hole: hit.hole,
        worldPos: localToWorld(mod, hit.hole.localX, hit.hole.localY, hit.hole.localZ),
        distanceM: hit.distanceM,
      };
    }
  }
  return best;
}

/** Compute distance between two holes on the same module in breadboard pitch multiples */
export function computeHoleSpanPitches(
  kind: BenchModuleKind,
  hole1Id: string,
  hole2Id: string
): number | null {
  const h1 = getHoleById(kind, hole1Id);
  const h2 = getHoleById(kind, hole2Id);
  if (!h1 || !h2) return null;
  const dx = h2.localX - h1.localX;
  const dz = h2.localZ - h1.localZ;
  return Math.hypot(dx, dz) / activeConfig.pitchM;
}

export interface TwoPinSpanValidation {
  valid: boolean;
  sameStripShort: boolean;
  spanPitches: number | null;
  reason: 'ok' | 'same-hole' | 'too-short' | 'too-long' | 'different-board' | 'same-strip';
}

/**
 * Canonical physical minimum pin-to-pin span (in 2.54 mm breadboard pitches) for 2-pin stretched
 * components so axial component leads NEVER bend back into or clip their own physical 3D body.
 * Calibrated directly against the measured GLB body lengths in `public/models/*.glb`.
 */
export function getPhysicalMinPinSpanCols(catalogId: string): number {
  if (catalogId === 'res-family-cement-5w') return 9; // 19.9 mm ceramic brick -> 22.86 mm min span
  if (catalogId === 'res-family-oxide-2w') return 5; // 11.0 mm MOX 2W -> 12.70 mm min span
  if (catalogId === 'res-family-fusible-1w') return 5; // 11.2 mm fusible 1W -> 12.70 mm min span
  if (catalogId === 'res-custom-blank') return 4; // 8.6 mm box -> 10.16 mm min span
  if (catalogId === 'sw-reed-glass') return 5; // 14 mm glass magnetic reed capsule -> 12.70 mm min span
  if (catalogId.startsWith('fuse-') && catalogId !== 'fuse-ptc-rxef050') return 5; // 10.0 mm glass fuse -> 12.70 mm min span
  if (catalogId === 'ind-family-aircore-rf') return 5; // 9.6 mm air-core coil -> 12.70 mm min span
  if (catalogId === 'ind-family-ferrite-bead') return 4; // 7.4 mm axial bead -> 10.16 mm min span
  if (
    catalogId === 'ind-axial-100u' ||
    catalogId === 'ind-100u-ideal' ||
    catalogId === 'ind-family-axial-rf'
  ) {
    return 4; // 9.1 mm axial RF inductor -> 10.16 mm min span
  }
  if (catalogId === 'diode-custom-blank') return 4; // 7.8 mm box -> 10.16 mm min span
  if (catalogId === 'diode-tvs-smbj') return 4; // 6.8 mm DO-15 TVS -> 10.16 mm min span
  if (
    catalogId.startsWith('res-') &&
    catalogId !== 'res-family-shunt-kelvin' &&
    catalogId !== 'res-family-smd-thinfilm' &&
    catalogId !== 'res-rf-50ohm-term' &&
    catalogId !== 'res-array-sip8-10k'
  ) {
    return 3; // 7.0 mm 1/4W axial resistor -> 7.62 mm min span (strictly outside body)
  }
  if (
    catalogId.startsWith('diode-') &&
    catalogId !== 'diode-bridge-db107' &&
    catalogId !== 'diode-tl431'
  ) {
    return 3; // 4.8–5.2 mm DO-41 / DO-35 / SOD axial diode -> 7.62 mm min span
  }
  // Radial 2-pin components (bottom-exit vertical leads): require 2 pitches on wide packages
  if (
    catalogId.startsWith('cap-film-') ||
    catalogId.startsWith('cap-family-film') ||
    catalogId === 'cap-100u-ideal' ||
    catalogId === 'cap-family-supercap-5v5' ||
    catalogId === 'cap-family-low-esr-smps' ||
    catalogId === 'cap-custom-blank' ||
    catalogId.startsWith('ind-toroid') ||
    catalogId.startsWith('ind-family-toroid') ||
    catalogId === 'ind-family-shielded-power' ||
    catalogId === 'ind-custom-blank'
  ) {
    return 2;
  }
  return 1;
}

/**
 * Canonical maximum pin-to-pin span (in 2.54 mm breadboard pitches) so wide power bodies
 * (e.g. 5W cement 19.9 mm resistor) have generous placement room above their physical minimum span.
 */
export function getPhysicalMaxPinSpanCols(catalogId: string, declaredMax?: number): number {
  const minSpan = getPhysicalMinPinSpanCols(catalogId);
  let target = declaredMax ?? 12;
  if (catalogId === 'res-family-cement-5w') target = Math.max(target, 16);
  else if (
    catalogId === 'res-family-oxide-2w' ||
    catalogId === 'res-family-fusible-1w' ||
    catalogId.startsWith('fuse-') ||
    catalogId === 'ind-family-aircore-rf'
  ) {
    target = Math.max(target, 14);
  }
  return Math.max(target, minSpan + 6);
}

/** Validate 2-click pin-to-pin span and detect same-strip shorting */
export function validateTwoPinSpan(
  modules: BenchModule[],
  pin1: WireEndpoint,
  pin2: WireEndpoint,
  minSpanPitches = 1,
  maxSpanPitches = 12
): TwoPinSpanValidation {
  if (pin1.boardId === pin2.boardId && pin1.holeId === pin2.holeId) {
    return { valid: false, sameStripShort: false, spanPitches: 0, reason: 'same-hole' };
  }

  const m1 = modules.find((m) => m.id === pin1.boardId);
  const m2 = modules.find((m) => m.id === pin2.boardId);
  if (!m1 || !m2) {
    return { valid: false, sameStripShort: false, spanPitches: null, reason: 'different-board' };
  }

  const p1 = getHoleWorldPosition(m1, pin1.holeId);
  const p2 = getHoleWorldPosition(m2, pin2.holeId);
  if (!p1 || !p2) {
    return { valid: false, sameStripShort: false, spanPitches: null, reason: 'different-board' };
  }

  const spanPitches = Math.hypot(p2[0] - p1[0], p2[2] - p1[2]) / activeConfig.pitchM;
  if (!Number.isFinite(spanPitches)) {
    return { valid: false, sameStripShort: false, spanPitches: null, reason: 'different-board' };
  }
  if (spanPitches < minSpanPitches - 0.15) {
    return { valid: false, sameStripShort: false, spanPitches, reason: 'too-short' };
  }
  if (spanPitches > maxSpanPitches + 0.15) {
    return { valid: false, sameStripShort: false, spanPitches, reason: 'too-long' };
  }

  // Detect same-strip short when both holes sit on the same board strip
  let sameStripShort = false;
  if (pin1.boardId === pin2.boardId) {
    const h1 = getHoleById(m1.kind, pin1.holeId);
    const h2 = getHoleById(m2.kind, pin2.holeId);
    if (h1 && h2 && h1.stripId === h2.stripId) {
      sameStripShort = true;
    }
  }

  return {
    // Allow placement even if same-strip (so user can see live short-circuit detection!), while flagging sameStripShort
    valid: true,
    sameStripShort,
    spanPitches,
    reason: sameStripShort ? 'same-strip' : 'ok',
  };
}

/**
 * Compute exact breadboard holes for a rigid multi-pin component (e.g. TO-92 E-B-C,
 * TO-220 G-D-S, DIP-8 IC, 5-pin E-I Transformer, 4-pin Tactile Switch, 3-pin Pot)
 * centered at anchorHoleId with rotationDeg (0 | 90 | 180 | 270).
 *
 * For trench-straddling components (pins spanning -3 rows across E<->F),
 * automatically snaps row F anchor clicks cleanly to the matching E column so
 * hovering either side of the center trench seats effortlessly.
 */
export function resolveRigidPinHoles(
  mod: BenchModule,
  anchorHoleId: string,
  pins: PortSpec[],
  rotationDeg: 0 | 90 | 180 | 270
): {
  valid: boolean;
  sameStripShort: boolean;
  mappedPins: Array<{ pinId: string; boardId: string; holeId: string; hole: BreadboardHole }>;
} {
  let anchor = getHoleById(mod.kind, anchorHoleId);
  if (!anchor) return { valid: false, sameStripShort: false, mappedPins: [] };

  const maxRowJump = pins.reduce((acc, p) => Math.max(acc, Math.abs(p.pinOffsetRows ?? 0)), 0);
  const maxColSpan = pins.reduce((acc, p) => Math.max(acc, Math.abs(p.pinOffsetCols ?? 0)), 0);

  // Multi-pin single-row/matrix rigid modules (e.g. HC-SR04 4-pin, OLED 4-pin, PIR 3-pin, TO-220, SIP arrays):
  // hovering a power-rail edge (which has 5-hole gaps and shorts all inline pins!) snaps cleanly to the
  // adjacent main matrix row (`A` or `J`) instead of silently failing placement!
  if (
    pins.length >= 3 &&
    (anchor.section === 'rail-top' || anchor.section === 'rail-bottom') &&
    mod.kind !== 'bb-power-rail'
  ) {
    // glTF Y-up layout: rail-top (`T+`/`T-`, Z < 0) is adjacent to row `J`; rail-bottom (`B+`/`B-`, Z > 0) is adjacent to row `A`
    const fallbackRow = anchor.section === 'rail-top' ? 'J' : 'A';
    const physicalCol = Math.max(1, Math.min(63, Math.round(32 + anchor.localX / activeConfig.pitchM)));
    const snapped = getHoleById(mod.kind, `${fallbackRow}${physicalCol}`);
    if (snapped) anchor = snapped;
  }

  if (maxRowJump >= 8 && (rotationDeg === 0 || rotationDeg === 180)) {
    // Wide 0.9" breadboard DIP modules (e.g. ESP32 DevKit V1 spanning 9 pitches = 22.86mm)
    // land dead-center on rows B & I, leaving rows A & J open for jumper wires!
    if (anchor.section === 'main-ae' || anchor.section === 'main-fj') {
      const targetRow = rotationDeg === 0 ? 'B' : 'I';
      const snapped = getHoleById(mod.kind, `${targetRow}${anchor.colIndex}`);
      if (snapped) anchor = snapped;
    }
  } else if (maxRowJump >= 3 && (rotationDeg === 0 || rotationDeg === 180)) {
    // Standard 0.3" trench-straddling components (DIP-8, Transformer, Tactile Switch):
    // snap cleanly onto the center trench boundary (row E for rot=0, row F for rot=180)
    if (anchor.section === 'main-ae' || anchor.section === 'main-fj') {
      const targetRow = rotationDeg === 0 ? 'E' : 'F';
      const snapped = getHoleById(mod.kind, `${targetRow}${anchor.colIndex}`);
      if (snapped) anchor = snapped;
    }
  }

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const pitch = activeConfig.pitchM;

  // Auto-clamp anchor inside main breadboard bounds (cols 1..63 and 5-row bank A..E / F..J for rotated inline modules)
  // so clicking edge columns (1, 62, 63) or rotated edge rows (A/B/E/F/I/J) with HC-SR04 / 4-pin headers never silently fails!
  if ((anchor.section === 'main-ae' || anchor.section === 'main-fj') && pins.length >= 2) {
    let minRdc = 0;
    let maxRdc = 0;
    let minRdr = 0;
    let maxRdr = 0;
    for (const pin of pins) {
      const dc = pin.pinOffsetCols ?? 0;
      const dr = pin.pinOffsetRows ?? 0;
      const rdc = dc * cos + dr * sin;
      const rdr = -dc * sin + dr * cos;
      if (rdc < minRdc) minRdc = rdc;
      if (rdc > maxRdc) maxRdc = rdc;
      if (rdr < minRdr) minRdr = rdr;
      if (rdr > maxRdr) maxRdr = rdr;
    }

    let nextCol = anchor.colIndex;
    const minValidCol = 1 - minRdc;
    const maxValidCol = 63 - maxRdc;
    if (minValidCol <= maxValidCol) {
      nextCol = Math.max(minValidCol, Math.min(maxValidCol, nextCol));
    }

    let nextRowLabel = anchor.rowLabel;
    // For single-row inline parts (maxRowJump === 0, e.g. HC-SR04) rotated 90°/270°, clamp row within the 5-row bank!
    if (maxRowJump === 0 && maxColSpan > 0 && maxRdr - minRdr <= 4) {
      const bankRows: readonly string[] =
        anchor.section === 'main-ae'
          ? ['A', 'B', 'C', 'D', 'E']
          : ['F', 'G', 'H', 'I', 'J'];
      const curIdx = bankRows.indexOf(anchor.rowLabel);
      if (curIdx >= 0) {
        const minRowIdx = -minRdr;
        const maxRowIdx = 4 - maxRdr;
        if (minRowIdx <= maxRowIdx) {
          const clampedIdx = Math.max(minRowIdx, Math.min(maxRowIdx, curIdx));
          nextRowLabel = bankRows[clampedIdx];
        }
      }
    }

    if (nextCol !== anchor.colIndex || nextRowLabel !== anchor.rowLabel) {
      const clampedHole = getHoleById(mod.kind, `${nextRowLabel}${nextCol}`);
      if (clampedHole) anchor = clampedHole;
    }
  }

  const mappedPins: Array<{ pinId: string; boardId: string; holeId: string; hole: BreadboardHole }> = [];
  const usedHoles = new Set<string>();
  const stripCounts = new Map<string, number>();

  for (const pin of pins) {
    const dc = pin.pinOffsetCols ?? 0;
    const dr = pin.pinOffsetRows ?? 0;

    // Rotate offset grid vector
    const rdc = dc * cos + dr * sin;
    const rdr = -dc * sin + dr * cos;

    const targetX = anchor.localX + rdc * pitch;
    const targetZ = anchor.localZ + rdr * pitch;
    const hit = findNearestHoleLocal(mod.kind, targetX, targetZ, pitch * 0.45);
    if (!hit || usedHoles.has(hit.hole.holeId)) {
      return { valid: false, sameStripShort: false, mappedPins: [] };
    }
    usedHoles.add(hit.hole.holeId);
    stripCounts.set(hit.hole.stripId, (stripCounts.get(hit.hole.stripId) ?? 0) + 1);
    mappedPins.push({
      pinId: pin.id,
      boardId: mod.id,
      holeId: hit.hole.holeId,
      hole: hit.hole,
    });
  }

  let sameStripShort = false;
  for (const count of stripCounts.values()) {
    if (count > 1) {
      sameStripShort = true;
      break;
    }
  }

  return { valid: true, sameStripShort, mappedPins };
}

export interface DovetailSnapResult {
  snapped: boolean;
  x: number;
  z: number;
  rotationY: number;
  snappedToModuleId?: string;
  snapEdge?: SnapEdge;
  snapDistanceM: number;
}

function getEdgePairOffsetZ(a: BenchModuleKind, b: BenchModuleKind): number {
  const cfg = activeConfig;
  if (a === 'bb-830' && b === 'bb-830') return cfg.bb830To830OffsetZ;
  if (
    (a === 'bb-core-630' && b === 'bb-power-rail') ||
    (a === 'bb-power-rail' && b === 'bb-core-630')
  ) {
    return cfg.coreToRailOffsetZ;
  }
  const da = getModuleDimensions(a).depthM;
  const db = getModuleDimensions(b).depthM;
  return (da + db) / 2;
}

function normalizeAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

/**
 * Compute magnetic dovetail snap position for placing a Breadboard 830, Core 630,
 * or Power Rail strip near existing bench modules.
 */
export function computeDovetailSnap(
  candidateKind: BenchModuleKind,
  candidateX: number,
  candidateZ: number,
  candidateRotY: number,
  existingModules: BenchModule[],
  snapRadiusM = 0.024
): DovetailSnapResult {
  const cfg = activeConfig;
  let best: DovetailSnapResult = {
    snapped: false,
    x: candidateX,
    z: candidateZ,
    rotationY: candidateRotY,
    snapDistanceM: Infinity,
  };

  const candDims = getModuleDimensions(candidateKind);

  for (const existing of existingModules) {
    const zOffset = getEdgePairOffsetZ(existing.kind, candidateKind);
    const xOffset = cfg.dovetailOffsetX;

    // Candidate local positions relative to existing module (aligning rotationY!)
    const edges: Array<{ edge: SnapEdge; lx: number; lz: number }> = [
      { edge: 'north', lx: 0, lz: -zOffset },
      { edge: 'south', lx: 0, lz: zOffset },
      { edge: 'east', lx: xOffset, lz: 0 },
      { edge: 'west', lx: -xOffset, lz: 0 },
    ];

    for (const item of edges) {
      // Side-by-side east/west dovetail only makes sense between modules of the same depth (830+830, core+core, rail+rail)
      if ((item.edge === 'east' || item.edge === 'west') && existing.kind !== candidateKind) {
        continue;
      }

      const [wx, , wz] = localToWorld(existing, item.lx, 0, item.lz);
      const dist = Math.hypot(wx - candidateX, wz - candidateZ);
      if (dist > snapRadiusM || dist >= best.snapDistanceM) continue;

      // Ensure candidate doesn't overlap another existing module
      const overlaps = existingModules.some((other) => {
        if (other.id === existing.id) return false;
        const otherDims = getModuleDimensions(other.kind);
        const [olx, olz] = worldToLocalXZ(other, wx, wz);
        const minX = (otherDims.widthM + candDims.widthM) / 2 - 0.004;
        const minZ = (otherDims.depthM + candDims.depthM) / 2 - 0.004;
        return Math.abs(olx) < minX && Math.abs(olz) < minZ;
      });
      if (overlaps) continue;

      best = {
        snapped: true,
        x: wx,
        z: wz,
        rotationY: normalizeAngle(existing.rotationY),
        snappedToModuleId: existing.id,
        snapEdge: item.edge,
        snapDistanceM: dist,
      };
    }
  }

  return best;
}

/**
 * Helper for Inspector "Add Power Rail": finds the first free north/south edge on a breadboard
 * to snap a detachable MB-102 power rail strip.
 */
export function computeAttachPowerRailPlacement(
  targetModule: BenchModule,
  existingModules: BenchModule[],
  preferredSide: 'north' | 'south' = 'north'
): { x: number; z: number; rotationY: number; edge: 'north' | 'south' } | null {
  const zOffset = getEdgePairOffsetZ(targetModule.kind, 'bb-power-rail');
  const sides: Array<'north' | 'south'> =
    preferredSide === 'north' ? ['north', 'south'] : ['south', 'north'];

  const railDims = getModuleDimensions('bb-power-rail');

  for (const edge of sides) {
    const lz = edge === 'north' ? -zOffset : zOffset;
    const [wx, , wz] = localToWorld(targetModule, 0, 0, lz);
    const occupied = existingModules.some((other) => {
      if (other.id === targetModule.id) return false;
      const otherDims = getModuleDimensions(other.kind);
      const [olx, olz] = worldToLocalXZ(other, wx, wz);
      return (
        Math.abs(olx) < (otherDims.widthM + railDims.widthM) / 2 - 0.004 &&
        Math.abs(olz) < (otherDims.depthM + railDims.depthM) / 2 - 0.004
      );
    });
    if (!occupied) {
      return { x: wx, z: wz, rotationY: targetModule.rotationY, edge };
    }
  }
  return null;
}

// ==================== PHASE 16: GLOBAL 3D PHYSICAL COMPONENT OVERLAP GUARD ====================

export interface ComponentFootprintBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  boardIds: string[];
}

export interface FootprintOverlapResult {
  overlaps: boolean;
  reason: 'none' | 'pin-collision' | 'body-overlap' | 'lead-overlap';
  conflictingComponentId?: string;
  conflictingDesignator?: string;
  conflictingCatalogId?: string;
  overlapXM?: number;
  overlapZM?: number;
}

/**
 * Physical local-frame [minX, maxX, minZ, maxZ] body footprint (meters) matching `asset-manifest.json`
 * centered on the component's breadboard pin midpoint (or pin-row origin for edge-mounted modules).
 */
function getPhysicalLocalFootprintM(
  catalogId: string,
  pinSpanXM: number,
  pinSpanZM: number
): [number, number, number, number] {
  if (catalogId === 'display-7seg-5161as') return [-0.0063, 0.0063, -0.0095, 0.00953];
  if (catalogId === 'display-7seg-bcd4') return [-0.0063, 0.0063, -0.0148, 0.0022];
  if (catalogId === 'esp32-devkit-v1') return [-0.0268, 0.0253, -0.0128, 0.0128];
  if (catalogId === 'sensor-hcsr04') return [-0.0225, 0.0225, -0.00244, 0.01262];
  if (catalogId === 'oled-096-i2c') return [-0.01365, 0.01365, -0.0022, 0.0256];
  if (catalogId === 'sensor-dht22') return [-0.0080, 0.0080, -0.0072, 0.0048];
  if (catalogId === 'sensor-pir-hcsr501') return [-0.0160, 0.0160, -0.0185, 0.0055];
  if (catalogId === 'actuator-buzzer-5v') return [-0.00925, 0.00925, -0.0131, 0.0019];
  if (catalogId === 'sensor-soil-moisture') return [-0.0100, 0.0100, -0.0028, 0.0492];
  if (catalogId.startsWith('bbx-')) {
    const halfLenX = pinSpanXM * 0.5 + 0.00195;
    return [-halfLenX, halfLenX, -0.0034, 0.0034];
  }
  if (catalogId === 'ic-74hc244') return [-0.0132, 0.0132, -0.0034, 0.0034];
  if (
    catalogId === 'ic-cd4511' ||
    catalogId === 'ic-cd4026' ||
    catalogId === 'ic-l293d' ||
    catalogId === 'ic-74hc595' ||
    catalogId === 'ic-74hc151'
  ) {
    return [-0.01085, 0.01085, -0.0034, 0.0034];
  }
  if (catalogId.startsWith('ic-74hc') || catalogId === 'ic-lm324') return [-0.0096, 0.0096, -0.0034, 0.0034];
  if (catalogId.startsWith('ic-') || catalogId === 'opamp-ideal') {
    return [-0.0048, 0.0048, -0.0034, 0.0034];
  }
  if (catalogId === 'res-array-sip8-10k') return [-0.0114, 0.0114, -0.0014, 0.0014];
  if (catalogId === 'xtal-16mhz') return [-0.0055, 0.0055, -0.0023, 0.0023];
  if (catalogId === 'sw-dip-4') return [-0.0059, 0.0059, -0.0049, 0.0049];
  if (catalogId === 'sw-tactile') return [-0.00308, 0.00308, -0.0031, 0.0031];
  if (catalogId === 'sw-slide-spdt') return [-0.00445, 0.00445, -0.00238, 0.00238];
  if (
    catalogId === 'bjt-bd139' ||
    catalogId === 'bjt-bd140'
  ) {
    return [-0.00375, 0.00375, -0.00145, 0.00145];
  }
  if (catalogId === 'bjt-custom-blank' || catalogId === 'mosfet-custom-blank') {
    return [-0.0036, 0.0036, -0.0019, 0.0019];
  }
  if (catalogId === 'mosfet-ao3400') {
    return [-0.0039, 0.0039, -0.0013, 0.0013];
  }
  if (
    catalogId.startsWith('reg-') ||
    catalogId === 'scr-bt151' ||
    catalogId === 'triac-bta16' ||
    catalogId === 'igbt-irg4bc20u' ||
    catalogId === 'bjt-tip31c' ||
    catalogId === 'bjt-tip120' ||
    (catalogId.startsWith('mosfet-') &&
      catalogId !== 'mosfet-bs170' &&
      catalogId !== 'mosfet-2n7000' &&
      catalogId !== 'mosfet-bs250')
  ) {
    return [-0.0051, 0.0051, -0.0024, 0.00235];
  }
  if (
    catalogId.startsWith('bjt-') ||
    catalogId === 'mosfet-bs170' ||
    catalogId === 'mosfet-2n7000' ||
    catalogId === 'mosfet-bs250' ||
    catalogId === 'diode-tl431'
  ) {
    return [-0.00278, 0.00278, -0.00265, 0.00155];
  }
  if (catalogId === 'pot-trimpot-3296') return [-0.00475, 0.00475, -0.00235, 0.00235];
  if (catalogId.startsWith('pot-')) return [-0.00475, 0.00475, -0.00475, 0.00475];
  if (catalogId === 'ant-dipole-mini') return [-0.0266, 0.0266, -0.0027, 0.0027];
  if (catalogId === 'ant-ferrite-loopstick') return [-0.0161, 0.0161, -0.0039, 0.0039];
  if (catalogId === 'ant-patch-24g') return [-0.0096, 0.0096, -0.0096, 0.0096];
  if (catalogId === 'ant-rubber-duck-sma') return [-0.0040, 0.0040, -0.0045, 0.0045];
  if (catalogId === 'ant-whip-telescopic') return [-0.0033, 0.0033, -0.0032, 0.0032];
  if (catalogId === 'ant-helical-433') return [-0.0033, 0.0033, -0.0029, 0.0029];
  if (catalogId === 'xfmr-smps-flyback') return [-0.0065, 0.0065, -0.0049, 0.0049];
  if (catalogId === 'xfmr-current-sense') return [-0.00555, 0.00555, -0.0046, 0.0046];
  if (catalogId === 'xfmr-audio-10k') return [-0.0052, 0.0052, -0.0046, 0.0046];
  if (
    catalogId === 'xfmr-pulse-gate' ||
    catalogId === 'xfmr-rf-balun' ||
    catalogId === 'xfmr-custom-blank'
  ) {
    return [-0.0049, 0.0049, -0.0046, 0.0046];
  }
  if (catalogId.startsWith('xfmr-')) return [-0.00705, 0.00705, -0.0053, 0.0053];
  if (catalogId === 'led-rgb-5mm') return [-0.00404, 0.00404, -0.00288, 0.00288];
  if (catalogId.startsWith('led-')) return [-0.00285, 0.00285, -0.00285, 0.00285];
  if (catalogId === 'sensor-ldr-gl5528') return [-0.00255, 0.00255, -0.00255, 0.00255];
  if (catalogId === 'sensor-ntc-mf52') return [-0.00196, 0.00196, -0.00159, 0.00159];
  if (catalogId === 'cap-family-low-esr-smps') return [-0.00455, 0.00455, -0.0045, 0.0045];
  if (catalogId === 'cap-family-supercap-5v5') return [-0.00615, 0.00615, -0.00255, 0.00255];
  if (catalogId === 'cap-trimmer-rf') return [-0.0032, 0.0032, -0.0030, 0.0030];
  if (catalogId === 'cap-custom-blank') return [-0.0042, 0.0042, -0.0021, 0.0021];
  if (catalogId === 'cap-family-tantalum-16v') return [-0.00255, 0.00255, -0.00185, 0.00185];
  if (catalogId === 'cap-family-c0g-precision') return [-0.0023, 0.0023, -0.0013, 0.0013];
  if (catalogId.startsWith('cap-elec-') || catalogId.startsWith('cap-family-electrolytic')) {
    return [-0.0050, 0.0050, -0.0050, 0.0050];
  }
  if (
    catalogId.startsWith('cap-film-') ||
    catalogId.startsWith('cap-family-film') ||
    catalogId === 'cap-100u-ideal'
  ) {
    return [-0.0065, 0.0065, -0.0027, 0.0027];
  }
  if (catalogId.startsWith('cap-')) return [-0.0044, 0.0044, -0.00176, 0.00176];
  if (catalogId === 'ind-family-common-mode') return [-0.0053, 0.0053, -0.0047, 0.0047];
  if (catalogId === 'ind-family-shielded-power') return [-0.0044, 0.0044, -0.0044, 0.0044];
  if (catalogId === 'ind-family-aircore-rf') return [-0.0048, 0.0048, -0.0022, 0.0022];
  if (catalogId === 'ind-family-ferrite-bead') return [-0.0037, 0.0037, -0.00175, 0.00175];
  if (catalogId === 'ind-custom-blank') return [-0.0042, 0.0042, -0.0021, 0.0021];
  if (catalogId === 'ind-toroid' || catalogId.includes('toroid')) return [-0.00814, 0.00814, -0.00354, 0.00354];
  if (catalogId.includes('drum')) return [-0.0045, 0.0045, -0.0045, 0.0045];
  if (catalogId.startsWith('ind-')) return [-0.00455, 0.00455, -0.00182, 0.00182];
  if (catalogId.startsWith('fuse-')) return [-0.0050, 0.0050, -0.00185, 0.00185];
  if (catalogId === 'diode-bridge-db107') return [-0.0041, 0.0041, -0.0034, 0.0034];
  if (catalogId === 'diode-custom-blank') return [-0.0039, 0.0039, -0.0019, 0.0019];
  if (catalogId === 'diode-tvs-smbj') return [-0.0034, 0.0034, -0.00185, 0.00185];
  if (catalogId === 'diode-varactor-bb139') return [-0.0024, 0.0024, -0.0012, 0.0012];
  if (catalogId.startsWith('diode-')) return [-0.0026, 0.0026, -0.00135, 0.00135];
  if (catalogId === 'res-family-cement-5w') return [-0.00995, 0.00995, -0.0041, 0.0041];
  if (catalogId === 'res-family-oxide-2w') return [-0.0055, 0.0055, -0.0021, 0.0021];
  if (catalogId === 'res-family-fusible-1w') return [-0.0056, 0.0056, -0.00165, 0.00165];
  if (catalogId === 'res-custom-blank') return [-0.0043, 0.0043, -0.0020, 0.0020];
  if (catalogId === 'res-family-shunt-kelvin') return [-0.0052, 0.0052, -0.0014, 0.0014];
  if (catalogId === 'res-family-smd-thinfilm') return [-0.0028, 0.0028, -0.0011, 0.0011];
  if (catalogId === 'res-rf-50ohm-term') return [-0.0028, 0.0028, -0.0016, 0.0016];
  if (catalogId.startsWith('res-')) return [-0.0035, 0.0035, -0.0013, 0.0013];
  return [
    -Math.max(0.0015, pinSpanXM * 0.5),
    Math.max(0.0015, pinSpanXM * 0.5),
    -Math.max(0.0015, pinSpanZM * 0.5),
    Math.max(0.0015, pinSpanZM * 0.5),
  ];
}

/**
 * Compute a breadboard-mounted component's world-space XZ physical body bounding box (meters).
 * Returns `null` for off-board free-standing bench components (whose pins use `__comp__`).
 */
export function getComponentFootprintBox(
  pins: ReadonlyArray<Pick<PinConnection, 'boardId' | 'holeId'>>,
  catalogId: string,
  modules: ReadonlyArray<BenchModule>,
  rotationDeg: 0 | 90 | 180 | 270 = 0
): ComponentFootprintBox | null {
  const modMap = new Map<string, BenchModule>(modules.map((m) => [m.id, m]));
  const worldPts: Array<[number, number]> = [];
  const boardIdSet = new Set<string>();
  let primaryMod: BenchModule | null = null;

  for (const p of pins) {
    if (p.boardId === '__comp__') continue;
    const mod = modMap.get(p.boardId);
    if (!mod) continue;
    const pos = getHoleWorldPosition(mod, p.holeId);
    if (!pos) continue;
    worldPts.push([pos[0], pos[2]]);
    boardIdSet.add(p.boardId);
    if (!primaryMod) primaryMod = mod;
  }

  if (worldPts.length === 0 || !primaryMod) return null;

  let pinMinX = Infinity;
  let pinMaxX = -Infinity;
  let pinMinZ = Infinity;
  let pinMaxZ = -Infinity;
  for (const [wx, wz] of worldPts) {
    if (wx < pinMinX) pinMinX = wx;
    if (wx > pinMaxX) pinMaxX = wx;
    if (wz < pinMinZ) pinMinZ = wz;
    if (wz > pinMaxZ) pinMaxZ = wz;
  }
  const cx = (pinMinX + pinMaxX) * 0.5;
  const cz = (pinMinZ + pinMaxZ) * 0.5;
  const dx = pinMaxX - pinMinX;
  const dz = pinMaxZ - pinMinZ;

  // For 2-pin stretched parts, orient body along the actual pin-to-pin axis!
  const isTwoPinAxial =
    pins.length === 2 &&
    (catalogId.startsWith('res-') ||
      catalogId.startsWith('diode-') ||
      catalogId.startsWith('fuse-') ||
      catalogId.startsWith('ind-') ||
      catalogId.startsWith('cap-') ||
      catalogId.startsWith('led-') ||
      catalogId.startsWith('sensor-ldr') ||
      catalogId.startsWith('sensor-ntc'));

  const spanLen = Math.hypot(dx, dz);
  const [lx0, lx1, lz0, lz1] = getPhysicalLocalFootprintM(
    catalogId,
    isTwoPinAxial ? spanLen : dx,
    isTwoPinAxial ? 0.0024 : dz
  );

  // Determine body orientation angle in world XZ
  let angle = primaryMod.rotationY + (rotationDeg * Math.PI) / 180;
  if (isTwoPinAxial && spanLen > 1e-5) {
    // 2-pin stretch axis aligns directly with pin1 -> pin2
    angle = -Math.atan2(worldPts[1][1] - worldPts[0][1], worldPts[1][0] - worldPts[0][0]);
  }

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners: Array<[number, number]> = [
    [lx0, lz0],
    [lx1, lz0],
    [lx1, lz1],
    [lx0, lz1],
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    const wx = cx + lx * cos + lz * sin;
    const wz = cz - lx * sin + lz * cos;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    boardIds: Array.from(boardIdSet),
  };
}

/** Minimum XZ center-to-center air clearance between two 2-pin component bare metal leads (1.15 mm) */
export const MIN_COMPONENT_LEAD_CLEARANCE_M = 0.00115;

/** Exact minimum 2D Euclidean distance between segment (ax,az)-(bx,bz) and segment (cx,cz)-(dx,dz) */
export function segmentToSegmentDist2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): number {
  const rx = bx - ax;
  const rz = bz - az;
  const sx = dx - cx;
  const sz = dz - cz;
  const rxs = rx * sz - rz * sx;
  const qpx = cx - ax;
  const qpz = cz - az;
  if (Math.abs(rxs) > 1e-12) {
    const t = (qpx * sz - qpz * sx) / rxs;
    const u = (qpx * rz - qpz * rx) / rxs;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  const ptToSeg = (px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number => {
    const ex = x2 - x1;
    const ez = z2 - z1;
    const lenSq = ex * ex + ez * ez;
    if (lenSq < 1e-12) return Math.hypot(px - x1, pz - z1);
    const t = Math.max(0, Math.min(1, ((px - x1) * ex + (pz - z1) * ez) / lenSq));
    return Math.hypot(px - (x1 + t * ex), pz - (z1 + t * ez));
  };
  return Math.min(
    ptToSeg(ax, az, cx, cz, dx, dz),
    ptToSeg(bx, bz, cx, cz, dx, dz),
    ptToSeg(cx, cz, ax, az, bx, bz),
    ptToSeg(dx, dz, ax, az, bx, bz)
  );
}

/** Exact Liang-Barsky 2D segment vs XZ rectangle intersection test */
export function segmentIntersectsBox2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): boolean {
  if (maxX <= minX || maxZ <= minZ) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return (
    clip(-dx, ax - minX) &&
    clip(dx, maxX - ax) &&
    clip(-dz, az - minZ) &&
    clip(dz, maxZ - az) &&
    t1 >= t0
  );
}

/**
 * Return the world-space XZ metal lead corridor `[x1, z1, x2, z2]` for any breadboard-mounted
 * 2-pin component (resistors, LEDs, NTC/LDR sensors, capacitors, inductors, diodes, fuses).
 */
export function getTwoPinLeadSegmentXZ(
  pins: ReadonlyArray<Pick<PinConnection, 'boardId' | 'holeId'>>,
  modules: ReadonlyArray<BenchModule> | ReadonlyMap<string, BenchModule>
): [number, number, number, number] | null {
  if (pins.length !== 2) return null;
  if (pins[0].boardId === '__comp__' || pins[1].boardId === '__comp__') return null;
  const m1 = Array.isArray(modules)
    ? modules.find((m) => m.id === pins[0].boardId)
    : (modules as ReadonlyMap<string, BenchModule>).get(pins[0].boardId);
  const m2 = Array.isArray(modules)
    ? modules.find((m) => m.id === pins[1].boardId)
    : (modules as ReadonlyMap<string, BenchModule>).get(pins[1].boardId);
  if (!m1 || !m2) return null;
  const p1 = getHoleWorldPosition(m1, pins[0].holeId);
  const p2 = getHoleWorldPosition(m2, pins[1].holeId);
  if (!p1 || !p2) return null;
  return [p1[0], p1[2], p2[0], p2[2]];
}

/**
 * Global 3D Physical Component Overlap Guard:
 * Rejects direct breadboard pin-hole collisions, physical 3D body XZ intersections,
 * AND 2-pin bare metal lead-to-lead crossings / lead-through-body penetrations
 * against every other placed component on the workbench (excluding `excludeCompId` during moves).
 */
export function checkComponentFootprintOverlap(
  candidatePins: ReadonlyArray<Pick<PinConnection, 'boardId' | 'holeId'>>,
  candidateCatalogId: string,
  existingComponents: ReadonlyArray<PlacedComponent>,
  modules: ReadonlyArray<BenchModule>,
  excludeCompId?: string,
  candidateRotationDeg: 0 | 90 | 180 | 270 = 0
): FootprintOverlapResult {
  const candHoleKeys = new Set<string>();
  for (const p of candidatePins) {
    if (p.boardId === '__comp__') continue;
    candHoleKeys.add(makeHoleKey(p.boardId, p.holeId));
  }
  if (candHoleKeys.size === 0) {
    return { overlaps: false, reason: 'none' };
  }

  const modMap = new Map<string, BenchModule>(modules.map((m) => [m.id, m]));
  const candBox = getComponentFootprintBox(candidatePins, candidateCatalogId, modules, candidateRotationDeg);
  const candLeadSeg = getTwoPinLeadSegmentXZ(candidatePins, modMap);
  // Allow 0.55 mm surface-contact tolerance so tightly adjacent 2.54 mm breadboard parts never false-trigger
  const CONTACT_EPS_M = 0.00055;

  for (const other of existingComponents) {
    if (excludeCompId && other.id === excludeCompId) continue;

    // 1. Direct pin hole collision check
    for (const op of other.pins) {
      if (op.boardId === '__comp__') continue;
      if (candHoleKeys.has(makeHoleKey(op.boardId, op.holeId))) {
        return {
          overlaps: true,
          reason: 'pin-collision',
          conflictingComponentId: other.id,
          conflictingDesignator: other.designator,
          conflictingCatalogId: other.catalogId,
        };
      }
    }

    // 2. Physical 3D body XZ bounding-box intersection check
    const otherBox = getComponentFootprintBox(other.pins, other.catalogId, modules, other.rotationDeg);
    if (candBox && otherBox) {
      const overlapX = Math.min(candBox.maxX, otherBox.maxX) - Math.max(candBox.minX, otherBox.minX);
      const overlapZ = Math.min(candBox.maxZ, otherBox.maxZ) - Math.max(candBox.minZ, otherBox.minZ);
      if (overlapX > CONTACT_EPS_M && overlapZ > CONTACT_EPS_M) {
        return {
          overlaps: true,
          reason: 'body-overlap',
          conflictingComponentId: other.id,
          conflictingDesignator: other.designator,
          conflictingCatalogId: other.catalogId,
          overlapXM: Number(overlapX.toFixed(5)),
          overlapZM: Number(overlapZ.toFixed(5)),
        };
      }
    }

    // 3. 2-pin bare metal lead-to-lead crossing & lead-through-body penetration guard
    const otherLeadSeg = getTwoPinLeadSegmentXZ(other.pins, modMap);
    if (candLeadSeg && otherLeadSeg) {
      const leadDist = segmentToSegmentDist2D(
        candLeadSeg[0],
        candLeadSeg[1],
        candLeadSeg[2],
        candLeadSeg[3],
        otherLeadSeg[0],
        otherLeadSeg[1],
        otherLeadSeg[2],
        otherLeadSeg[3]
      );
      if (leadDist < MIN_COMPONENT_LEAD_CLEARANCE_M) {
        return {
          overlaps: true,
          reason: 'lead-overlap',
          conflictingComponentId: other.id,
          conflictingDesignator: other.designator,
          conflictingCatalogId: other.catalogId,
        };
      }
    }
    if (
      candLeadSeg &&
      otherBox &&
      segmentIntersectsBox2D(
        candLeadSeg[0],
        candLeadSeg[1],
        candLeadSeg[2],
        candLeadSeg[3],
        otherBox.minX + CONTACT_EPS_M,
        otherBox.minZ + CONTACT_EPS_M,
        otherBox.maxX - CONTACT_EPS_M,
        otherBox.maxZ - CONTACT_EPS_M
      )
    ) {
      return {
        overlaps: true,
        reason: 'lead-overlap',
        conflictingComponentId: other.id,
        conflictingDesignator: other.designator,
        conflictingCatalogId: other.catalogId,
      };
    }
    if (
      otherLeadSeg &&
      candBox &&
      segmentIntersectsBox2D(
        otherLeadSeg[0],
        otherLeadSeg[1],
        otherLeadSeg[2],
        otherLeadSeg[3],
        candBox.minX + CONTACT_EPS_M,
        candBox.minZ + CONTACT_EPS_M,
        candBox.maxX - CONTACT_EPS_M,
        candBox.maxZ - CONTACT_EPS_M
      )
    ) {
      return {
        overlaps: true,
        reason: 'lead-overlap',
        conflictingComponentId: other.id,
        conflictingDesignator: other.designator,
        conflictingCatalogId: other.catalogId,
      };
    }
  }

  return { overlaps: false, reason: 'none' };
}
