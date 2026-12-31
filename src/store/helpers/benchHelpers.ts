/**
 * CircuitLoft — Store Snapshot, Netlist, Designator & Safe Storage Helpers
 */

import type { RigolChannelId } from '../../core/contracts';
import { compileNetlist, type CompiledNetlistResult } from '../../core/netlist';
import { getSafeStorage, structuredCloneSafe } from '../../core/projectFile';
import type {
  BenchModule,
  JumperWire,
  PlacedComponent,
  PlacedInstrument,
  RigolState,
  StudioBenchSnapshot,
} from '../../core/types';
import {
  COMPLETED_LABS_STORAGE_KEY,
  LAB_PROGRESS_STORAGE_KEY,
  MAX_UNDO_HISTORY,
  type LabSavedProgress,
  type StudioStoreState,
} from './storeTypes';

let idCounter = 1;

export function nextUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

export function nextDesignator(
  prefix: string,
  existing: Array<{ designator?: string; label?: string }>
): string {
  const used = new Set(existing.map((e) => (e.designator ?? e.label ?? '').toUpperCase()));
  let idx = 1;
  while (used.has(`${prefix.toUpperCase()}${idx}`)) {
    idx++;
  }
  return `${prefix}${idx}`;
}

export function computeCalLugActive(rigol: RigolState): boolean {
  return ([1, 2, 3, 4] as RigolChannelId[]).some(
    (ch) => rigol.channels[ch].probeTarget?.kind === 'cal-lug'
  );
}

export function takeSnapshot(state: StudioBenchSnapshot): StudioBenchSnapshot {
  return structuredCloneSafe({
    modules: state.modules,
    instruments: state.instruments,
    components: state.components,
    wires: state.wires,
    sceneObjects: state.sceneObjects ?? [],
    rigol: state.rigol,
    psu: state.psu,
    acSource: state.acSource,
    multimeter: state.multimeter,
    globalFidelity: state.globalFidelity,
    pickedDeviceIds: state.pickedDeviceIds,
  });
}

export function pushHistory(state: StudioStoreState): {
  historyPast: StudioBenchSnapshot[];
  historyFuture: StudioBenchSnapshot[];
  canUndo: boolean;
  canRedo: boolean;
  schematicDirtyFrom3D: boolean;
} {
  const snap = takeSnapshot(state);
  const past = [...state.historyPast, snap];
  if (past.length > MAX_UNDO_HISTORY) {
    past.splice(0, past.length - MAX_UNDO_HISTORY);
  }
  return {
    historyPast: past,
    historyFuture: [],
    canUndo: past.length > 0,
    canRedo: false,
    schematicDirtyFrom3D: false,
  };
}

export function getElectricallyConnectedComponents(
  components: PlacedComponent[],
  movingComponentId?: string | null
): PlacedComponent[] {
  if (!movingComponentId) return components;
  return components.filter((c) => c.id !== movingComponentId);
}

export function recomputeNetlist(state: {
  modules: BenchModule[];
  components: PlacedComponent[];
  wires: JumperWire[];
  instruments: PlacedInstrument[];
  rigol: RigolState;
  movingComponentId?: string | null;
}): CompiledNetlistResult {
  return compileNetlist({
    modules: state.modules,
    components: getElectricallyConnectedComponents(state.components, state.movingComponentId),
    wires: state.wires,
    instruments: state.instruments,
    rigol: state.rigol,
  });
}

/**
 * Synchronously re-solves live MNA physics (and live active-lab criteria when evaluated)
 * immediately after any circuit topology, lift/move, delete, or parameter mutation so
 * LEDs, displays, RIGOL, PSU, DMM, and Lab checks reflect changes on the exact same frame.
 */
export function syncCircuitAfterMutation(get: () => StudioStoreState): void {
  const cur = get();
  if (cur.activeLabId !== null && cur.lastLabEval !== null) {
    cur.evaluateActiveLab();
  } else {
    cur.stepSimulation(0.016);
  }
}

export interface BenchPoseXZ {
  x: number;
  z: number;
  rotationY: number;
}

interface FootprintXZ {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Exact physical XZ chassis footprints (meters, local to instrument origin) matching BenchInstrumentsController.ts */
const INSTRUMENT_FOOTPRINTS_XZ: Record<string, FootprintXZ> = {
  'inst-rigol-ds1054z': { minX: -0.157, maxX: 0.157, minZ: -0.122, maxZ: 0.018 },
  'inst-matrix-psu': { minX: -0.13, maxX: 0.13, minZ: -0.255, maxZ: 0.017 },
  'inst-aps-500x': { minX: -0.12, maxX: 0.12, minZ: -0.232, maxZ: 0.017 },
  'inst-rolls-mu118': { minX: -0.031, maxX: 0.031, minZ: -0.031, maxZ: 0.009 },
  'inst-rigol-dg1022z': { minX: -0.132, maxX: 0.132, minZ: -0.168, maxZ: 0.016 },
  'inst-rigol-dsa815': { minX: -0.156, maxX: 0.156, minZ: -0.135, maxZ: 0.018 },
  'inst-rf-field-meter': { minX: -0.04, maxX: 0.04, minZ: -0.034, maxZ: 0.004 },
};

const DEFAULT_INSTRUMENT_FOOTPRINT_XZ: FootprintXZ = {
  minX: -0.11,
  maxX: 0.11,
  minZ: -0.12,
  maxZ: 0.02,
};

const MODULE_FOOTPRINTS_XZ: Record<string, FootprintXZ> = {
  'bb-830': { minX: -0.086, maxX: 0.086, minZ: -0.032, maxZ: 0.032 },
  'bb-core-630': { minX: -0.086, maxX: 0.086, minZ: -0.022, maxZ: 0.022 },
  'bb-power-rail': { minX: -0.086, maxX: 0.086, minZ: -0.009, maxZ: 0.009 },
};

const BENCH_COMPONENT_FOOTPRINT_XZ: FootprintXZ = {
  minX: -0.042,
  maxX: 0.042,
  minZ: -0.032,
  maxZ: 0.032,
};

/** Dedicated primary + fallback bench bays per instrument (zero chassis overlap!) */
const INSTRUMENT_DEDICATED_BAYS: Record<string, readonly BenchPoseXZ[]> = {
  'inst-rigol-ds1054z': [
    { x: 0, z: -0.2, rotationY: 0 },
    { x: 0.35, z: -0.2, rotationY: -0.08 },
    { x: -0.36, z: -0.2, rotationY: 0.08 },
    { x: 0, z: -0.36, rotationY: 0 },
  ],
  'inst-matrix-psu': [
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: -0.36, z: 0.12, rotationY: 0.15 },
    { x: 0.35, z: -0.19, rotationY: -0.1 },
  ],
  'inst-aps-500x': [
    { x: 0.35, z: -0.19, rotationY: -0.1 },
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: 0.35, z: 0.14, rotationY: -0.15 },
  ],
  'inst-rolls-mu118': [
    { x: 0.36, z: 0.14, rotationY: -0.22 },
    { x: -0.36, z: 0.14, rotationY: 0.22 },
    { x: 0.28, z: 0.04, rotationY: -0.2 },
  ],
  'inst-rigol-dg1022z': [
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: 0.36, z: -0.19, rotationY: -0.1 },
    { x: -0.37, z: 0.08, rotationY: 0.16 },
  ],
  'inst-rigol-dsa815': [
    { x: 0.36, z: -0.19, rotationY: -0.1 },
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: 0, z: -0.2, rotationY: 0 },
  ],
  'inst-rf-field-meter': [
    { x: 0.26, z: 0.11, rotationY: -0.24 },
    { x: -0.26, z: 0.11, rotationY: 0.24 },
    { x: 0.36, z: 0.15, rotationY: -0.22 },
  ],
};

function worldAabbXZ(fp: FootprintXZ, x: number, z: number, rotationY: number, pad = 0): FootprintXZ {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  const corners: Array<[number, number]> = [
    [fp.minX, fp.minZ],
    [fp.maxX, fp.minZ],
    [fp.maxX, fp.maxZ],
    [fp.minX, fp.maxZ],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
  };
}

function aabbOverlapXZ(a: FootprintXZ, b: FootprintXZ): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

/**
 * Dedicated collision-free XZ bench bay allocator for 3D instruments.
 * Always places an instrument in its dedicated primary bay when clear, and seamlessly
 * falls back to the next collision-free bay when occupied by another instrument, breadboard,
 * or bench-mounted module (Arduino/LCD/Relay).
 */
export function allocateBenchInstrumentPose(
  catalogId: string,
  existingInstruments: PlacedInstrument[],
  existingModules: BenchModule[] = [],
  existingComponents: PlacedComponent[] = []
): BenchPoseXZ {
  const obstacles: FootprintXZ[] = [];
  const CLEARANCE_M = 0.012;

  for (const inst of existingInstruments) {
    const fp = INSTRUMENT_FOOTPRINTS_XZ[inst.catalogId] ?? DEFAULT_INSTRUMENT_FOOTPRINT_XZ;
    obstacles.push(worldAabbXZ(fp, inst.x, inst.z, inst.rotationY, CLEARANCE_M));
  }
  for (const mod of existingModules) {
    const fp = MODULE_FOOTPRINTS_XZ[mod.kind] ?? MODULE_FOOTPRINTS_XZ['bb-830'];
    obstacles.push(worldAabbXZ(fp, mod.x, mod.z, mod.rotationY, CLEARANCE_M));
  }
  for (const comp of existingComponents) {
    if (!comp.benchPos) continue;
    const rotRad = ((comp.rotationDeg ?? 0) * Math.PI) / 180;
    obstacles.push(
      worldAabbXZ(BENCH_COMPONENT_FOOTPRINT_XZ, comp.benchPos[0], comp.benchPos[1], rotRad, CLEARANCE_M)
    );
  }

  const targetFp = INSTRUMENT_FOOTPRINTS_XZ[catalogId] ?? DEFAULT_INSTRUMENT_FOOTPRINT_XZ;
  const primaryBays = INSTRUMENT_DEDICATED_BAYS[catalogId] ?? [];
  const backupBays: BenchPoseXZ[] = [
    ...primaryBays,
    { x: 0.78, z: -0.19, rotationY: -0.18 },
    { x: -0.78, z: -0.19, rotationY: 0.18 },
    { x: 0.78, z: 0.12, rotationY: -0.22 },
    { x: -0.78, z: 0.12, rotationY: 0.22 },
    { x: 0.36, z: 0.16, rotationY: -0.18 },
    { x: -0.36, z: 0.16, rotationY: 0.18 },
    { x: 0.58, z: -0.18, rotationY: -0.2 },
    { x: -0.58, z: -0.18, rotationY: 0.2 },
    { x: 0, z: -0.44, rotationY: 0 },
    { x: 0.38, z: -0.44, rotationY: -0.08 },
    { x: -0.38, z: -0.44, rotationY: 0.08 },
    { x: 0.58, z: 0.14, rotationY: -0.22 },
    { x: -0.58, z: 0.14, rotationY: 0.22 },
  ];

  for (const candidate of backupBays) {
    const candBox = worldAabbXZ(targetFp, candidate.x, candidate.z, candidate.rotationY, 0);
    if (!obstacles.some((ob) => aabbOverlapXZ(candBox, ob))) {
      return { ...candidate };
    }
  }

  // Last-resort clean back-row expansion if bench is packed with many duplicate instruments
  const idx = existingInstruments.length;
  return { x: (idx - 1) * 0.34, z: -0.55, rotationY: 0 };
}

export function defaultInstrumentBenchPose(
  catalogId: string,
  existingInstruments: PlacedInstrument[],
  existingModules: BenchModule[] = [],
  existingComponents: PlacedComponent[] = []
): BenchPoseXZ {
  return allocateBenchInstrumentPose(
    catalogId,
    existingInstruments,
    existingModules,
    existingComponents
  );
}

export function loadCompletedLabIds(): string[] {
  try {
    const storage = getSafeStorage();
    if (!storage) return [];
    const raw = storage.getItem(COMPLETED_LABS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    return [];
  }
}

export function saveCompletedLabIds(ids: string[]): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    storage.setItem(COMPLETED_LABS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export function loadLabProgressMap(): Record<string, LabSavedProgress> {
  try {
    const storage = getSafeStorage();
    if (!storage) return {};
    const raw = storage.getItem(LAB_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, LabSavedProgress> = {};
    for (const [k, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      if (typeof rec.labId !== 'string' || typeof rec.percent !== 'number') continue;
      out[k] = {
        labId: rec.labId,
        percent: Math.max(0, Math.min(100, Math.round(rec.percent))),
        passedCount: typeof rec.passedCount === 'number' ? Math.max(0, Math.round(rec.passedCount)) : 0,
        totalCount: typeof rec.totalCount === 'number' ? Math.max(0, Math.round(rec.totalCount)) : 0,
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date(0).toISOString(),
        snapshot:
          rec.snapshot && typeof rec.snapshot === 'object'
            ? (rec.snapshot as StudioBenchSnapshot)
            : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLabProgressMap(map: Record<string, LabSavedProgress>): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    storage.setItem(LAB_PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Quota fallback: retain progress percentages while pruning older bulky snapshots
    try {
      const storage = getSafeStorage();
      if (!storage) return;
      const entries = Object.values(map).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      const compact: Record<string, LabSavedProgress> = {};
      entries.forEach((entry, idx) => {
        compact[entry.labId] = idx < 4 ? entry : { ...entry, snapshot: undefined };
      });
      storage.setItem(LAB_PROGRESS_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota or SSR errors
    }
  }
}
