/**
 * CircuitLoft — Phase 15 / Phase 29 Ben Eater Orthogonal Flat 22 AWG Breadboard Wire Router
 *
 * Generates crisp, strictly orthogonal (Manhattan 90°), non-overlapping `WireWaypoint[]`
 * for flat solid-core hookup wires (`style: 'routed'`):
 * - ZERO diagonal slices anywhere on the boards (`countDiagonalRoutedSegments === 0`)
 * - ZERO wires crossing over ANY component body (ICs, 7-segment displays, electrolytic/ceramic/film
 *   capacitors, resistors, diodes, LEDs, regulators, switches, transistors, pots, modules) using
 *   exact `computeBoardComponentWorldBox` + >= 0.95 mm clearance margin
 * - Dedicated horizontal bus channels (incl. BB3 full-width bus highway) spaced at 1.20 mm pitch
 * - Automatic 2D Non-Uniform Visibility-Grid Orthogonal A* detour whenever any heuristic template
 *   would graze a real component obstacle
 * - Automatic +0.95 mm vertical layer stepping ONLY where perpendicular wires cross
 */

import { getHoleWorldPosition } from '../breadboardGeometry';
import { computeBoardComponentWorldBox } from '../workbenchCollision';
import type { BenchModule, JumperWire, PlacedComponent, WireWaypoint } from '../types';
import type { LabPresetWire } from './types';

const TRACK_PITCH_M = 0.0012; // 1.20 mm center-to-center spacing (> 1.08 mm 22 AWG OD)
const TRACK_CONFLICT_M = 0.00105; // minimum clearance between parallel wires
const LAYER_STEP_Y_M = 0.00095; // 0.95 mm crossing lift
const MAX_LAYER = 3;
const EPS = 0.00018;
const BOARD_HALF_W = 0.0818; // stay comfortably inside ±82.5 mm MB-102 white plastic
const OBS_CLEARANCE_M = 0.00095; // >= 0.90 mm clearance around every real component world box
const WIRE_RADIUS_MIN_PAD_M = 0.00058; // strict > 0.54 mm outer PVC wire radius floor

interface ObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  rawMinX: number;
  rawMaxX: number;
  rawMinZ: number;
  rawMaxZ: number;
  boardId: string;
  isDisplay: boolean;
}

interface HSeg {
  z: number;
  x1: number;
  x2: number;
  layer: number;
}

interface VSeg {
  x: number;
  z1: number;
  z2: number;
  layer: number;
}

interface Pt2D {
  x: number;
  z: number;
}

function getHoleXZ(mod: BenchModule, holeId: string): Pt2D | null {
  const wp = getHoleWorldPosition(mod, holeId);
  return wp ? { x: wp[0], z: wp[2] } : null;
}

/**
 * Phase 29: Build exact 2D XZ obstacle boxes for EVERY component on the workbench
 * using real `computeBoardComponentWorldBox` + >= 0.95 mm clearance margin.
 */
function buildComponentObstacles(
  modules: BenchModule[],
  components: PlacedComponent[]
): ObstacleBox[] {
  const boxes: ObstacleBox[] = [];

  for (const comp of components) {
    if (comp.pins.length === 0) continue;
    const worldBox = computeBoardComponentWorldBox(
      comp.catalogId,
      comp.pins,
      modules,
      comp.rotationDeg
    );
    if (!worldBox) continue;

    const boardId = comp.pins[0]?.boardId ?? '';
    const isDisplay = comp.catalogId.startsWith('display-7seg-');

    boxes.push({
      minX: worldBox.minX - OBS_CLEARANCE_M,
      maxX: worldBox.maxX + OBS_CLEARANCE_M,
      minZ: worldBox.minZ - OBS_CLEARANCE_M,
      maxZ: worldBox.maxZ + OBS_CLEARANCE_M,
      rawMinX: worldBox.minX,
      rawMaxX: worldBox.maxX,
      rawMinZ: worldBox.minZ,
      rawMaxZ: worldBox.maxZ,
      boardId,
      isDisplay,
    });
  }

  return boxes;
}

function pointInsideBox(pt: Pt2D, o: ObstacleBox): boolean {
  return pt.x > o.minX && pt.x < o.maxX && pt.z > o.minZ && pt.z < o.maxZ;
}

/**
 * If a legal wire endpoint happens to sit within the 0.95 mm safety margin of a neighboring
 * component (while still strictly outside its physical body + 0.54 mm wire radius), trim ONLY
 * that face's safety margin down toward `WIRE_RADIUS_MIN_PAD_M` so the wire can exit legally
 * without ever crossing into any component body.
 */
function resolveObstaclesForEndpoints(
  p1: Pt2D,
  p2: Pt2D,
  obstacles: ObstacleBox[]
): ObstacleBox[] {
  let needsClone = false;
  for (const o of obstacles) {
    if (pointInsideBox(p1, o) || pointInsideBox(p2, o)) {
      needsClone = true;
      break;
    }
  }
  if (!needsClone) return obstacles;

  return obstacles.map((o) => {
    const in1 = pointInsideBox(p1, o);
    const in2 = pointInsideBox(p2, o);
    if (!in1 && !in2) return o;
    let { minX, maxX, minZ, maxZ } = o;
    for (const pt of in1 && in2 ? [p1, p2] : in1 ? [p1] : [p2]) {
      const dLeft = o.rawMinX - pt.x;
      const dRight = pt.x - o.rawMaxX;
      const dTop = o.rawMinZ - pt.z;
      const dBot = pt.z - o.rawMaxZ;
      if (dLeft > 0) minX = Math.max(minX, pt.x + 0.00008, o.rawMinX - Math.max(WIRE_RADIUS_MIN_PAD_M, dLeft - 0.00008));
      if (dRight > 0) maxX = Math.min(maxX, pt.x - 0.00008, o.rawMaxX + Math.max(WIRE_RADIUS_MIN_PAD_M, dRight - 0.00008));
      if (dTop > 0) minZ = Math.max(minZ, pt.z + 0.00008, o.rawMinZ - Math.max(WIRE_RADIUS_MIN_PAD_M, dTop - 0.00008));
      if (dBot > 0) maxZ = Math.min(maxZ, pt.z - 0.00008, o.rawMaxZ + Math.max(WIRE_RADIUS_MIN_PAD_M, dBot - 0.00008));
    }
    return { ...o, minX, maxX, minZ, maxZ };
  });
}

function horizHitsObstacle(z: number, xA: number, xB: number, obstacles: ObstacleBox[]): boolean {
  const x1 = Math.min(xA, xB);
  const x2 = Math.max(xA, xB);
  if (x2 - x1 < 1e-6) return false;
  for (const o of obstacles) {
    if (z > o.minZ && z < o.maxZ && x2 > o.minX && x1 < o.maxX) {
      return true;
    }
  }
  return false;
}

function vertHitsObstacle(x: number, zA: number, zB: number, obstacles: ObstacleBox[]): ObstacleBox | null {
  const z1 = Math.min(zA, zB);
  const z2 = Math.max(zA, zB);
  if (z2 - z1 < 1e-6) return null;
  for (const o of obstacles) {
    if (x > o.minX && x < o.maxX && z2 > o.minZ && z1 < o.maxZ) {
      return o;
    }
  }
  return null;
}

function segIntersectsBoxXZ(a: Pt2D, b: Pt2D, o: ObstacleBox): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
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
    clip(-dx, a.x - o.minX) &&
    clip(dx, o.maxX - a.x) &&
    clip(-dz, a.z - o.minZ) &&
    clip(dz, o.maxZ - a.z) &&
    t0 < t1 - 1e-9
  );
}

function pathHitsAnyObstacle(pts: Pt2D[], obstacles: ObstacleBox[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = Math.abs(b.x - a.x);
    const dz = Math.abs(b.z - a.z);
    if (dx < 1e-6 && dz < 1e-6) continue;
    if (dz <= EPS) {
      if (horizHitsObstacle(0.5 * (a.z + b.z), a.x, b.x, obstacles)) return true;
    } else if (dx <= EPS) {
      if (vertHitsObstacle(0.5 * (a.x + b.x), a.z, b.z, obstacles)) return true;
    } else {
      for (const o of obstacles) {
        if (segIntersectsBoxXZ(a, b, o)) return true;
      }
    }
  }
  return false;
}

function hasHorizConflict(z: number, xA: number, xB: number, hSegs: HSeg[]): boolean {
  const x1 = Math.min(xA, xB) - 0.0005;
  const x2 = Math.max(xA, xB) + 0.0005;
  for (const s of hSegs) {
    if (Math.abs(s.z - z) < TRACK_CONFLICT_M && x2 > s.x1 && x1 < s.x2) {
      return true;
    }
  }
  return false;
}

function hasVertConflict(x: number, zA: number, zB: number, vSegs: VSeg[]): boolean {
  const z1 = Math.min(zA, zB) - 0.0005;
  const z2 = Math.max(zA, zB) + 0.0005;
  for (const s of vSegs) {
    if (Math.abs(s.x - x) < TRACK_CONFLICT_M && z2 > s.z1 && z1 < s.z2) {
      return true;
    }
  }
  return false;
}

function countHorizCrossings(z: number, xA: number, xB: number, vSegs: VSeg[]): number {
  const x1 = Math.min(xA, xB);
  const x2 = Math.max(xA, xB);
  let c = 0;
  for (const vs of vSegs) {
    if (vs.x > x1 + 0.0002 && vs.x < x2 - 0.0002 && z > vs.z1 + 0.0002 && z < vs.z2 - 0.0002) {
      c++;
    }
  }
  return c;
}

function countVertCrossings(x: number, zA: number, zB: number, hSegs: HSeg[]): number {
  const z1 = Math.min(zA, zB);
  const z2 = Math.max(zA, zB);
  let c = 0;
  for (const hs of hSegs) {
    if (x > hs.x1 + 0.0002 && x < hs.x2 - 0.0002 && hs.z > z1 + 0.0002 && hs.z < z2 - 0.0002) {
      c++;
    }
  }
  return c;
}

function allocHorizontalZ(
  x1: number,
  x2: number,
  zMin: number,
  zMax: number,
  zPref: number,
  obstacles: ObstacleBox[],
  hSegs: HSeg[]
): number {
  const lo = Math.min(zMin, zMax);
  const hi = Math.max(zMin, zMax);
  const center = Math.max(lo, Math.min(hi, zPref));

  const maxSteps = Math.max(1, Math.ceil((hi - lo) / TRACK_PITCH_M) + 2);
  // First pass: strictly conflict-free & obstacle-free
  for (let step = 0; step <= maxSteps; step++) {
    const offsets = step === 0 ? [0] : [step * TRACK_PITCH_M, -step * TRACK_PITCH_M];
    for (const off of offsets) {
      const z = center + off;
      if (z < lo - 1e-5 || z > hi + 1e-5) continue;
      if (horizHitsObstacle(z, x1, x2, obstacles)) continue;
      if (!hasHorizConflict(z, x1, x2, hSegs)) {
        return Number(z.toFixed(5));
      }
    }
  }
  // Second pass: relax spacing slightly (0.72 mm) if corridor is very dense, still obstacle-free
  for (let step = 0; step <= maxSteps * 2; step++) {
    const off = (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 0.00072;
    const z = center + off;
    if (z < lo || z > hi) continue;
    if (!horizHitsObstacle(z, x1, x2, obstacles)) {
      return Number(z.toFixed(5));
    }
  }
  return Number(center.toFixed(5));
}

function allocVerticalX(
  z1: number,
  z2: number,
  xPref: number,
  obstacles: ObstacleBox[],
  vSegs: VSeg[],
  preferSide: -1 | 0 | 1 = 0
): number {
  const hit0 = vertHitsObstacle(xPref, z1, z2, obstacles);
  if (!hit0 && !hasVertConflict(xPref, z1, z2, vSegs)) {
    return Number(xPref.toFixed(5));
  }

  const candidates: number[] = [];
  if (hit0) {
    const leftEdge = hit0.minX - 0.00035;
    const rightEdge = hit0.maxX + 0.00035;
    if (preferSide < 0) {
      candidates.push(leftEdge, leftEdge - TRACK_PITCH_M, rightEdge, rightEdge + TRACK_PITCH_M);
    } else if (preferSide > 0) {
      candidates.push(rightEdge, rightEdge + TRACK_PITCH_M, leftEdge, leftEdge - TRACK_PITCH_M);
    } else if (Math.abs(xPref - leftEdge) <= Math.abs(xPref - rightEdge)) {
      candidates.push(leftEdge, leftEdge - TRACK_PITCH_M, rightEdge, rightEdge + TRACK_PITCH_M);
    } else {
      candidates.push(rightEdge, rightEdge + TRACK_PITCH_M, leftEdge, leftEdge - TRACK_PITCH_M);
    }
  }
  for (let k = 1; k <= 32; k++) {
    const d = k * TRACK_PITCH_M;
    if (preferSide <= 0) candidates.push(xPref - d, xPref + d);
    else candidates.push(xPref + d, xPref - d);
  }
  candidates.push(-0.0804, 0.0804);

  for (const cx of candidates) {
    if (cx < -BOARD_HALF_W || cx > BOARD_HALF_W) continue;
    if (vertHitsObstacle(cx, z1, z2, obstacles)) continue;
    if (!hasVertConflict(cx, z1, z2, vSegs)) {
      return Number(cx.toFixed(5));
    }
  }
  for (const cx of candidates) {
    if (cx < -BOARD_HALF_W || cx > BOARD_HALF_W) continue;
    if (!vertHitsObstacle(cx, z1, z2, obstacles)) {
      return Number(cx.toFixed(5));
    }
  }
  return Number(xPref.toFixed(5));
}

function dedupeSortedCoords(raw: number[], pinned: number[], minGap: number): number[] {
  const sorted = [...raw].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    const isPinned = pinned.some((p) => Math.abs(p - v) < 1e-6);
    if (out.length === 0) {
      out.push(v);
      continue;
    }
    const prev = out[out.length - 1];
    if (v - prev < minGap) {
      if (isPinned && !pinned.some((p) => Math.abs(p - prev) < 1e-6)) {
        out[out.length - 1] = v;
      }
      continue;
    }
    out.push(v);
  }
  for (const p of pinned) {
    if (!out.some((v) => Math.abs(v - p) < 1e-6)) {
      out.push(p);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * Phase 29: Fast 2D Non-Uniform Visibility-Grid Orthogonal A* Router.
 * Finds a provably obstacle-free, strictly 90° Manhattan route around EVERY real component box
 * while naturally spreading parallel bus wires into adjacent open lanes.
 */
function routeOrthogonalAStar(
  p1: Pt2D,
  p2: Pt2D,
  modules: BenchModule[],
  obstacles: ObstacleBox[],
  hSegs: HSeg[],
  vSegs: VSeg[]
): Pt2D[] | null {
  const xLo = Math.max(-BOARD_HALF_W, Math.min(p1.x, p2.x) - 0.036);
  const xHi = Math.min(BOARD_HALF_W, Math.max(p1.x, p2.x) + 0.036);
  const minModZ = modules.reduce((acc, m) => Math.min(acc, m.z - 0.026), Infinity);
  const maxModZ = modules.reduce((acc, m) => Math.max(acc, m.z + 0.026), -Infinity);
  const zLo = Math.max(minModZ, Math.min(p1.z, p2.z) - 0.03);
  const zHi = Math.min(maxModZ, Math.max(p1.z, p2.z) + 0.03);

  const rawX: number[] = [p1.x, p2.x, -BOARD_HALF_W + 0.0003, BOARD_HALF_W - 0.0003];
  const rawZ: number[] = [p1.z, p2.z];

  // Add open board horizontal corridors (rail margins, between-row alleys, inter-board channels)
  for (const m of modules) {
    for (const dz of [-0.0245, -0.017, -0.0125, -0.0085, 0.0085, 0.0125, 0.017, 0.0245]) {
      const z = m.z + dz;
      if (z >= zLo && z <= zHi) rawZ.push(z);
    }
  }

  const localObs: ObstacleBox[] = [];
  for (const o of obstacles) {
    if (o.maxX < xLo - 0.006 || o.minX > xHi + 0.006 || o.maxZ < zLo - 0.006 || o.minZ > zHi + 0.006) {
      continue;
    }
    localObs.push(o);
    const lx = o.minX - 0.00022;
    const rx = o.maxX + 0.00022;
    const tz = o.minZ - 0.00022;
    const bz = o.maxZ + 0.00022;
    if (lx >= -BOARD_HALF_W && lx <= BOARD_HALF_W) {
      rawX.push(lx);
      if (lx - TRACK_PITCH_M >= -BOARD_HALF_W) rawX.push(lx - TRACK_PITCH_M);
    }
    if (rx >= -BOARD_HALF_W && rx <= BOARD_HALF_W) {
      rawX.push(rx);
      if (rx + TRACK_PITCH_M <= BOARD_HALF_W) rawX.push(rx + TRACK_PITCH_M);
    }
    if (tz >= minModZ && tz <= maxModZ) {
      rawZ.push(tz);
      if (tz - TRACK_PITCH_M >= minModZ) rawZ.push(tz - TRACK_PITCH_M);
    }
    if (bz >= minModZ && bz <= maxModZ) {
      rawZ.push(bz);
      if (bz + TRACK_PITCH_M <= maxModZ) rawZ.push(bz + TRACK_PITCH_M);
    }
  }

  // Add exact midpoints of open alleys between adjacent obstacles in X so wires center cleanly in 2-col IC gaps!
  const sortedObsX = [...localObs].sort((a, b) => a.minX - b.minX);
  for (let i = 0; i < sortedObsX.length - 1; i++) {
    const a = sortedObsX[i];
    const b = sortedObsX[i + 1];
    if (b.minX > a.maxX + 0.0002) {
      const mid = 0.5 * (a.maxX + b.minX);
      if (mid >= -BOARD_HALF_W && mid <= BOARD_HALF_W) {
        rawX.push(mid);
      }
    }
  }

  const xs = dedupeSortedCoords(rawX, [p1.x, p2.x], 0.00045);
  const zs = dedupeSortedCoords(rawZ, [p1.z, p2.z], 0.00045);
  const nx = xs.length;
  const nz = zs.length;
  const ix1 = xs.findIndex((v) => Math.abs(v - p1.x) < 1e-6);
  const iz1 = zs.findIndex((v) => Math.abs(v - p1.z) < 1e-6);
  const ix2 = xs.findIndex((v) => Math.abs(v - p2.x) < 1e-6);
  const iz2 = zs.findIndex((v) => Math.abs(v - p2.z) < 1e-6);
  if (ix1 < 0 || iz1 < 0 || ix2 < 0 || iz2 < 0) return null;

  // State index: (ix * nz + iz) * 2 + dir (0 = arrived horizontally, 1 = arrived vertically)
  const totalStates = nx * nz * 2;
  const gScore = new Float64Array(totalStates);
  gScore.fill(Infinity);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);
  const closed = new Uint8Array(totalStates);

  // Compact binary min-heap on fScore
  const heapState: number[] = [];
  const heapF: number[] = [];
  const pushHeap = (st: number, f: number) => {
    let i = heapState.length;
    heapState.push(st);
    heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapState[i] = heapState[p];
      heapF[i] = heapF[p];
      i = p;
    }
    heapState[i] = st;
    heapF[i] = f;
  };
  const popHeap = (): number => {
    const top = heapState[0];
    const lastS = heapState.pop()!;
    const lastF = heapF.pop()!;
    const n = heapState.length;
    if (n > 0) {
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let sm = i;
        if (l < n && heapF[l] < (sm === i ? lastF : heapF[sm])) sm = l;
        if (r < n && heapF[r] < (sm === i ? lastF : heapF[sm])) sm = r;
        if (sm === i) break;
        heapState[i] = heapState[sm];
        heapF[i] = heapF[sm];
        i = sm;
      }
      heapState[i] = lastS;
      heapF[i] = lastF;
    }
    return top;
  };

  const h0 = Math.abs(p2.x - p1.x) + Math.abs(p2.z - p1.z);
  const st0H = (ix1 * nz + iz1) * 2;
  const st0V = st0H + 1;
  gScore[st0H] = 0;
  gScore[st0V] = 0;
  pushHeap(st0H, h0);
  pushHeap(st0V, h0);

  let goalState = -1;
  let expansions = 0;
  const MAX_EXPANSIONS = 35_000;

  while (heapState.length > 0 && expansions < MAX_EXPANSIONS) {
    const cur = popHeap();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expansions++;

    const dir = cur & 1;
    const cell = cur >> 1;
    const ix = Math.floor(cell / nz);
    const iz = cell - ix * nz;

    if (ix === ix2 && iz === iz2) {
      goalState = cur;
      break;
    }

    const curG = gScore[cur];
    const cx = xs[ix];
    const cz = zs[iz];

    // 4-neighbor orthogonal steps (left, right, north, south)
    // Horizontal moves (nDir = 0)
    for (const dIx of [-1, 1]) {
      const nix = ix + dIx;
      if (nix < 0 || nix >= nx) continue;
      const nState = (nix * nz + iz) * 2;
      if (closed[nState]) continue;
      const nxCoord = xs[nix];
      if (horizHitsObstacle(cz, cx, nxCoord, obstacles)) continue;

      let stepCost = Math.abs(nxCoord - cx);
      if (dir !== 0) stepCost += 0.0018; // crisp bend penalty
      if (hasHorizConflict(cz, cx, nxCoord, hSegs)) stepCost += 0.0045;
      stepCost += countHorizCrossings(cz, cx, nxCoord, vSegs) * 0.0009;

      const candG = curG + stepCost;
      if (candG < gScore[nState]) {
        gScore[nState] = candG;
        parent[nState] = cur;
        pushHeap(nState, candG + Math.abs(p2.x - nxCoord) + Math.abs(p2.z - cz));
      }
    }

    // Vertical moves (nDir = 1)
    for (const dIz of [-1, 1]) {
      const niz = iz + dIz;
      if (niz < 0 || niz >= nz) continue;
      const nState = (ix * nz + niz) * 2 + 1;
      if (closed[nState]) continue;
      const nzCoord = zs[niz];
      if (vertHitsObstacle(cx, cz, nzCoord, obstacles)) continue;

      let stepCost = Math.abs(nzCoord - cz);
      if (dir !== 1) stepCost += 0.0018;
      if (hasVertConflict(cx, cz, nzCoord, vSegs)) stepCost += 0.0045;
      stepCost += countVertCrossings(cx, cz, nzCoord, hSegs) * 0.0009;

      const candG = curG + stepCost;
      if (candG < gScore[nState]) {
        gScore[nState] = candG;
        parent[nState] = cur;
        pushHeap(nState, candG + Math.abs(p2.x - cx) + Math.abs(p2.z - nzCoord));
      }
    }
  }

  if (goalState < 0) return null;

  const rev: Pt2D[] = [];
  let cur = goalState;
  while (cur >= 0) {
    const cell = cur >> 1;
    const ix = Math.floor(cell / nz);
    const iz = cell - ix * nz;
    rev.push({ x: xs[ix], z: zs[iz] });
    cur = parent[cur];
  }
  rev.reverse();
  return rev;
}

/** Collapse duplicate & collinear points while strictly preserving orthogonality */
function simplifyOrthogonal(pts: Pt2D[]): Pt2D[] {
  const dedup: Pt2D[] = [];
  for (const p of pts) {
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.00005) {
      dedup.push({ x: Number(p.x.toFixed(5)), z: Number(p.z.toFixed(5)) });
    }
  }
  if (dedup.length <= 2) return dedup;

  const clean: Pt2D[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = clean[clean.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const sameX = Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS;
    const sameZ = Math.abs(a.z - b.z) < EPS && Math.abs(b.z - c.z) < EPS;
    if (!sameX && !sameZ) {
      clean.push(b);
    }
  }
  clean.push(dedup[dedup.length - 1]);

  // Safety guarantee: repair any residual non-orthogonal leg by inserting a clean 90° elbow
  const ortho: Pt2D[] = [clean[0]];
  for (let i = 1; i < clean.length; i++) {
    const prev = ortho[ortho.length - 1];
    const cur = clean[i];
    if (Math.abs(cur.x - prev.x) > EPS && Math.abs(cur.z - prev.z) > EPS) {
      ortho.push({ x: cur.x, z: prev.z });
    }
    ortho.push(cur);
  }
  return ortho;
}

function computeCrossingLayer(pts: Pt2D[], hSegs: HSeg[], vSegs: VSeg[]): number {
  let maxCrossed = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const isH = Math.abs(a.z - b.z) <= EPS;
    if (isH) {
      const z = 0.5 * (a.z + b.z);
      const x1 = Math.min(a.x, b.x);
      const x2 = Math.max(a.x, b.x);
      if (x2 - x1 < EPS) continue;
      for (const vs of vSegs) {
        if (vs.x > x1 + 0.0002 && vs.x < x2 - 0.0002 && z > vs.z1 + 0.0002 && z < vs.z2 - 0.0002) {
          if (vs.layer > maxCrossed) maxCrossed = vs.layer;
        }
      }
      for (const hs of hSegs) {
        if (Math.abs(hs.z - z) < 0.0007 && x2 > hs.x1 + 0.0003 && x1 < hs.x2 - 0.0003) {
          if (hs.layer > maxCrossed) maxCrossed = hs.layer;
        }
      }
    } else {
      const x = 0.5 * (a.x + b.x);
      const z1 = Math.min(a.z, b.z);
      const z2 = Math.max(a.z, b.z);
      if (z2 - z1 < EPS) continue;
      for (const hs of hSegs) {
        if (x > hs.x1 + 0.0002 && x < hs.x2 - 0.0002 && hs.z > z1 + 0.0002 && hs.z < z2 - 0.0002) {
          if (hs.layer > maxCrossed) maxCrossed = hs.layer;
        }
      }
      for (const vs of vSegs) {
        if (Math.abs(vs.x - x) < 0.0007 && z2 > vs.z1 + 0.0003 && z1 < vs.z2 - 0.0003) {
          if (vs.layer > maxCrossed) maxCrossed = vs.layer;
        }
      }
    }
  }
  return maxCrossed < 0 ? 0 : Math.min(MAX_LAYER, maxCrossed + 1);
}

function registerPathSegments(pts: Pt2D[], layer: number, hSegs: HSeg[], vSegs: VSeg[]): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (Math.abs(a.z - b.z) <= EPS) {
      const x1 = Math.min(a.x, b.x);
      const x2 = Math.max(a.x, b.x);
      if (x2 - x1 >= EPS) hSegs.push({ z: 0.5 * (a.z + b.z), x1, x2, layer });
    } else {
      const z1 = Math.min(a.z, b.z);
      const z2 = Math.max(a.z, b.z);
      if (z2 - z1 >= EPS) vSegs.push({ x: 0.5 * (a.x + b.x), z1, z2, layer });
    }
  }
}

/**
 * Route all `'routed'` breadboard wires cleanly using Ben Eater orthogonal flat-wire channels
 * backed by real 3D component world-box obstacles and a 2D orthogonal visibility-grid A* fallback.
 * Mutates `waypoints` on returned wire clones and preserves any wire that already has manual waypoints.
 */
export function routeBenEaterFlatWires(
  modules: BenchModule[],
  components: PlacedComponent[],
  wires: JumperWire[],
  presetWires?: LabPresetWire[]
): JumperWire[] {
  const modById = new Map(modules.map((m) => [m.id, m]));
  const baseObstacles = buildComponentObstacles(modules, components);

  const sortedByZ = [...modules].sort((a, b) => a.z - b.z);
  const bb3 = sortedByZ.length >= 5 ? sortedByZ[2] : null;
  const bb1 = sortedByZ[0] ?? null;

  const hSegs: HSeg[] = [];
  const vSegs: VSeg[] = [];

  const indexed = wires.map((w, idx) => {
    const m1 = modById.get(w.start.boardId);
    const m2 = modById.get(w.end.boardId);
    const p1 = m1 ? getHoleXZ(m1, w.start.holeId) : null;
    const p2 = m2 ? getHoleXZ(m2, w.end.holeId) : null;
    const dist = p1 && p2 ? Math.abs(p2.x - p1.x) + Math.abs(p2.z - p1.z) : 999;
    const hint = presetWires?.[idx]?.routeChannel ?? 'auto';
    const priority =
      hint === 'left-edge' || hint === 'right-edge'
        ? 0
        : w.color === 'red' || w.color === 'black'
          ? 1
          : dist < 0.025
            ? 2
            : w.color === 'green'
              ? 3
              : 4;
    return { w, idx, p1, p2, m1, m2, dist, hint, priority };
  });

  const order = [...indexed].sort((a, b) => a.priority - b.priority || a.dist - b.dist || a.idx - b.idx);
  const out = wires.map((w) => ({ ...w, waypoints: [...w.waypoints] }));

  for (const item of order) {
    const { w, idx, p1, p2, m1, m2, hint } = item;
    if (w.style !== 'routed' || w.waypoints.length > 0 || !p1 || !p2 || !m1 || !m2) continue;

    const obstacles = resolveObstaclesForEndpoints(p1, p2, baseObstacles);
    const dx = Math.abs(p2.x - p1.x);
    const dz = Math.abs(p2.z - p1.z);
    let rawPts: Pt2D[];

    // 1. Explicit edge rail bridges (intra-board T+ <-> B+ / T- <-> B- routed cleanly outside all components!)
    if (hint === 'left-edge' || hint === 'right-edge') {
      const baseX = hint === 'left-edge' ? -0.0794 : 0.0794;
      const stepDir = hint === 'left-edge' ? -1 : 1;
      const xEdgePref = w.color === 'black' ? baseX + stepDir * 0.0014 : baseX;
      const xEdge = !vertHitsObstacle(xEdgePref, p1.z, p2.z, obstacles)
        ? xEdgePref
        : allocVerticalX(p1.z, p2.z, xEdgePref, obstacles, vSegs, stepDir);
      rawPts = [
        { x: p1.x, z: p1.z },
        { x: xEdge, z: p1.z },
        { x: xEdge, z: p2.z },
        { x: p2.x, z: p2.z },
      ];
    }
    // 2. Clean straight vertical or horizontal wire with ZERO obstacle in between
    else if (dx < EPS && !vertHitsObstacle(p1.x, p1.z, p2.z, obstacles)) {
      rawPts = [
        { x: p1.x, z: p1.z },
        { x: p2.x, z: p2.z },
      ];
    } else if (dz < EPS && !horizHitsObstacle(p1.z, p1.x, p2.x, obstacles)) {
      rawPts = [
        { x: p1.x, z: p1.z },
        { x: p2.x, z: p2.z },
      ];
    }
    // 3. Top-of-BB1 display segment pins (a, b, f, g on F..J side of BB1 going down to BB2!)
    else if (
      bb1 &&
      m1.id === bb1.id &&
      p1.z < bb1.z - 0.002 &&
      p2.z > bb1.z + 0.015
    ) {
      const zTop = allocHorizontalZ(
        p1.x,
        p1.x + (p2.x >= p1.x ? 0.012 : -0.012),
        bb1.z - 0.0185,
        bb1.z - 0.0112,
        bb1.z - 0.015,
        obstacles,
        hSegs
      );
      const hitObs = vertHitsObstacle(p1.x, zTop, p2.z, obstacles);
      const preferSide: -1 | 0 | 1 =
        hitObs && p1.x < 0.5 * (hitObs.minX + hitObs.maxX) ? -1 : 1;
      const xAlley = allocVerticalX(zTop, bb1.z + 0.022, p1.x, obstacles, vSegs, preferSide);
      const zTopFinal = allocHorizontalZ(
        p1.x,
        xAlley,
        bb1.z - 0.0188,
        bb1.z - 0.0108,
        zTop,
        obstacles,
        hSegs
      );
      const zMid = allocHorizontalZ(
        xAlley,
        p2.x,
        bb1.z + 0.0115,
        m2.z - 0.0068,
        0.5 * (bb1.z + m2.z),
        obstacles,
        hSegs
      );
      rawPts = [
        { x: p1.x, z: p1.z },
        { x: p1.x, z: zTopFinal },
        { x: xAlley, z: zTopFinal },
        { x: xAlley, z: zMid },
        { x: p2.x, z: zMid },
        { x: p2.x, z: p2.z },
      ];
    }
    // 4. Cross-stack wires traversing BB3 (dedicated Ben Eater bus highway!)
    else if (
      bb3 &&
      (hint === 'bb3-bcd' ||
        hint === 'bb3-ctrl' ||
        (Math.min(p1.z, p2.z) < bb3.z - 0.012 && Math.max(p1.z, p2.z) > bb3.z + 0.012))
    ) {
      const zMin = hint === 'bb3-ctrl' ? bb3.z + 0.006 : bb3.z - 0.0185;
      const zMax = hint === 'bb3-bcd' ? bb3.z + 0.007 : bb3.z + 0.0185;
      const zPref = hint === 'bb3-ctrl' ? bb3.z + 0.012 : bb3.z - 0.004;

      const hit1 = vertHitsObstacle(p1.x, p1.z, bb3.z, obstacles);
      const hit2 = vertHitsObstacle(p2.x, bb3.z, p2.z, obstacles);

      const xExit = hit1 ? allocVerticalX(p1.z, bb3.z, p1.x, obstacles, vSegs) : p1.x;
      const xEnter = hit2 ? allocVerticalX(bb3.z, p2.z, p2.x, obstacles, vSegs) : p2.x;
      const zBus = allocHorizontalZ(xExit, xEnter, zMin, zMax, zPref, obstacles, hSegs);

      rawPts = [{ x: p1.x, z: p1.z }];
      if (Math.abs(xExit - p1.x) > EPS) {
        const zSide1 = p1.z < hit1!.minZ ? hit1!.minZ - 0.0012 : hit1!.maxZ + 0.0012;
        const zJog1 = allocHorizontalZ(p1.x, xExit, zSide1 - 0.0025, zSide1 + 0.0025, zSide1, obstacles, hSegs);
        rawPts.push({ x: p1.x, z: zJog1 }, { x: xExit, z: zJog1 });
      }
      rawPts.push({ x: xExit, z: zBus }, { x: xEnter, z: zBus });
      if (Math.abs(xEnter - p2.x) > EPS) {
        const zSide2 = p2.z < hit2!.minZ ? hit2!.minZ - 0.0012 : hit2!.maxZ + 0.0012;
        const zJog2 = allocHorizontalZ(xEnter, p2.x, zSide2 - 0.0025, zSide2 + 0.0025, zSide2, obstacles, hSegs);
        rawPts.push({ x: xEnter, z: zJog2 }, { x: p2.x, z: zJog2 });
      }
      rawPts.push({ x: p2.x, z: p2.z });
    }
    // 5. Same-board wire straddling an obstacle (e.g., 74HC90 QA -> CKB, NE555 THR -> TRG)
    else if (m1.id === m2.id && vertHitsObstacle(p1.x, p1.z, p2.z, obstacles)) {
      const obs = vertHitsObstacle(p1.x, p1.z, p2.z, obstacles)!;
      const xAlley = allocVerticalX(p1.z, p2.z, 0.5 * (p1.x + p2.x), obstacles, vSegs);
      const z1Band = p1.z < obs.minZ ? [m1.z - 0.0175, obs.minZ - 0.0005] : [obs.maxZ + 0.0005, m1.z + 0.0175];
      const z2Band = p2.z < obs.minZ ? [m1.z - 0.0175, obs.minZ - 0.0005] : [obs.maxZ + 0.0005, m1.z + 0.0175];
      const z1Track = allocHorizontalZ(p1.x, xAlley, z1Band[0], z1Band[1], p1.z, obstacles, hSegs);
      const z2Track = allocHorizontalZ(xAlley, p2.x, z2Band[0], z2Band[1], p2.z, obstacles, hSegs);
      rawPts = [
        { x: p1.x, z: p1.z },
        { x: p1.x, z: z1Track },
        { x: xAlley, z: z1Track },
        { x: xAlley, z: z2Track },
        { x: p2.x, z: z2Track },
        { x: p2.x, z: p2.z },
      ];
    }
    // 6. Standard orthogonal Z-route or L-route (adjacent boards or same-side same-board!)
    else {
      const zLo = Math.min(p1.z, p2.z);
      const zHi = Math.max(p1.z, p2.z);
      const zMidPref = 0.5 * (zLo + zHi);

      const l1Clear =
        !vertHitsObstacle(p1.x, p1.z, p2.z, obstacles) &&
        !horizHitsObstacle(p2.z, p1.x, p2.x, obstacles) &&
        !hasVertConflict(p1.x, p1.z, p2.z, vSegs) &&
        !hasHorizConflict(p2.z, p1.x, p2.x, hSegs);
      const l2Clear =
        !horizHitsObstacle(p1.z, p1.x, p2.x, obstacles) &&
        !vertHitsObstacle(p2.x, p1.z, p2.z, obstacles) &&
        !hasHorizConflict(p1.z, p1.x, p2.x, hSegs) &&
        !hasVertConflict(p2.x, p1.z, p2.z, vSegs);

      if (l1Clear && (w.color === 'red' || w.color === 'black' || dz < 0.014)) {
        rawPts = [
          { x: p1.x, z: p1.z },
          { x: p1.x, z: p2.z },
          { x: p2.x, z: p2.z },
        ];
      } else if (l2Clear && (w.color === 'red' || w.color === 'black' || dz < 0.014)) {
        rawPts = [
          { x: p1.x, z: p1.z },
          { x: p2.x, z: p1.z },
          { x: p2.x, z: p2.z },
        ];
      } else {
        const bandMin = dz > 0.006 ? zLo + 0.001 : m1.z + (p1.z >= m1.z ? 0.006 : -0.018);
        const bandMax = dz > 0.006 ? zHi - 0.001 : m1.z + (p1.z >= m1.z ? 0.018 : -0.006);
        const hit1 = vertHitsObstacle(p1.x, p1.z, zMidPref, obstacles);
        const hit2 = vertHitsObstacle(p2.x, zMidPref, p2.z, obstacles);
        const x1Route = hit1 ? allocVerticalX(p1.z, zMidPref, p1.x, obstacles, vSegs) : p1.x;
        const x2Route = hit2 ? allocVerticalX(zMidPref, p2.z, p2.x, obstacles, vSegs) : p2.x;
        const zTrack = allocHorizontalZ(x1Route, x2Route, bandMin, bandMax, zMidPref, obstacles, hSegs);

        rawPts = [{ x: p1.x, z: p1.z }];
        if (Math.abs(x1Route - p1.x) > EPS) {
          const zNear1 = p1.z < hit1!.minZ ? hit1!.minZ - 0.0012 : hit1!.maxZ + 0.0012;
          const zJ1 = allocHorizontalZ(p1.x, x1Route, zNear1 - 0.0025, zNear1 + 0.0025, zNear1, obstacles, hSegs);
          rawPts.push({ x: p1.x, z: zJ1 }, { x: x1Route, z: zJ1 });
        }
        rawPts.push({ x: x1Route, z: zTrack }, { x: x2Route, z: zTrack });
        if (Math.abs(x2Route - p2.x) > EPS) {
          const zNear2 = p2.z < hit2!.minZ ? hit2!.minZ - 0.0012 : hit2!.maxZ + 0.0012;
          const zJ2 = allocHorizontalZ(x2Route, p2.x, zNear2 - 0.0025, zNear2 + 0.0025, zNear2, obstacles, hSegs);
          rawPts.push({ x: x2Route, z: zJ2 }, { x: p2.x, z: zJ2 });
        }
        rawPts.push({ x: p2.x, z: p2.z });
      }
    }

    let pts = simplifyOrthogonal(rawPts);

    // Phase 29 Hard Gate: NEVER emit any waypoint segment entering ANY real component obstacle box!
    if (pathHitsAnyObstacle(pts, obstacles)) {
      const aStarPts = routeOrthogonalAStar(p1, p2, modules, obstacles, hSegs, vSegs);
      if (aStarPts && aStarPts.length >= 2) {
        const simplifiedAStar = simplifyOrthogonal(aStarPts);
        if (!pathHitsAnyObstacle(simplifiedAStar, obstacles)) {
          pts = simplifiedAStar;
        } else {
          pts = aStarPts;
        }
      } else {
        // Fallback: leave waypoints empty so the 3D collision solver runs its full A* router
        out[idx] = { ...w, waypoints: [] };
        continue;
      }
    }

    const layer = computeCrossingLayer(pts, hSegs, vSegs);
    const yOffset = Number((layer * LAYER_STEP_Y_M).toFixed(5));
    registerPathSegments(pts, layer, hSegs, vSegs);

    const interior = pts.slice(1, -1);
    const waypoints: WireWaypoint[] = interior.map((pt) => ({
      x: pt.x,
      z: pt.z,
      ...(yOffset > 0 ? { yOffset } : {}),
    }));

    // If a straight wire needs to hop over a perpendicular wire, insert one clean midpoint carrying yOffset
    if (waypoints.length === 0 && yOffset > 0 && pts.length === 2) {
      waypoints.push({
        x: Number((0.5 * (pts[0].x + pts[1].x)).toFixed(5)),
        z: Number((0.5 * (pts[0].z + pts[1].z)).toFixed(5)),
        yOffset,
      });
    }

    out[idx] = { ...w, waypoints };
  }

  return out;
}

/** Diagnostic helper verifying every routed wire polyline is strictly orthogonal (0 diagonal segments) */
export function countDiagonalRoutedSegments(
  modules: BenchModule[],
  wires: JumperWire[]
): number {
  const modById = new Map(modules.map((m) => [m.id, m]));
  let diagonals = 0;
  for (const w of wires) {
    if (w.style !== 'routed') continue;
    const m1 = modById.get(w.start.boardId);
    const m2 = modById.get(w.end.boardId);
    if (!m1 || !m2) continue;
    const p1 = getHoleXZ(m1, w.start.holeId);
    const p2 = getHoleXZ(m2, w.end.holeId);
    if (!p1 || !p2) continue;
    const pts: Pt2D[] = [
      { x: p1.x, z: p1.z },
      ...w.waypoints.map((wp) => ({ x: wp.x, z: wp.z })),
      { x: p2.x, z: p2.z },
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = Math.abs(pts[i + 1].x - pts[i].x);
      const dz = Math.abs(pts[i + 1].z - pts[i].z);
      if (dx > 0.0005 && dz > 0.0005) {
        diagonals++;
      }
    }
  }
  return diagonals;
}
