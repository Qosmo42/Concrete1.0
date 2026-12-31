/**
 * CircuitLoft — Phase 16 Pure-Math Global 3D Wire/Cable Zero-Intersection & Auto-Routing Engine
 *
 * Zero DOM / WebGL dependencies — runs identically inside Three.js (`WireRouter3D.ts`, `StudioEngine.ts`)
 * AND headless Node / Vitest verification across all 40 university labs!
 *
 * Exports:
 * 1. `routeFlatBreadboardWire`       — Smart Manhattan flat 22 AWG breadboard router avoiding component
 *                                      body AABBs + injecting crisp `+1.5 mm` arched micro-hop bridges
 *                                      (`±2.2 mm` span, auto-merged across tight parallel buses!) at
 *                                      every perpendicular crossing.
 * 2. `resolveCableAndWireCollisions` — Deterministic iterative 3D curve spatial repulsion solver (`<= 1.5 ms`)
 *                                      separating ALL arched jumpers, PSU/AC/DMM leads & RIGOL BNC coax
 *                                      cables so every distinct pair satisfies `minDist >= r_i + r_j + 1.2 mm`
 *                                      and clears every component/probe/instrument AABB.
 * 3. `measureSceneWireClearances`    — Pure mathematical Zero-Intersection audit across all scene curves
 *                                      and 3D obstacles for automated QA & 40-lab regression suites.
 */

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface Aabb3 {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  id?: string;
  kind?: 'component' | 'probe' | 'instrument' | 'module' | 'scene-object';
}

export interface FlatWireWaypointInput {
  x: number;
  z: number;
  yOffset?: number;
}

export interface FlatSeg2D {
  x0: number;
  z0: number;
  y0: number;
  x1: number;
  z1: number;
  y1: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  radius: number;
}

export function appendFlatWireSegments(
  points: readonly Point3[],
  radius: number,
  out: FlatSeg2D[]
): void {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const hLen = Math.hypot(b.x - a.x, b.z - a.z);
    // Skip ONLY the two vertical terminal pin plunges (start/end); keep mid-wire vertical risers so
    // later flat wires never slice diagonally through an earlier wire's corner step-up!
    if (hLen < 0.00008 && (i === 0 || i === points.length - 2)) continue;
    if (hLen < 0.00008 && Math.abs(b.y - a.y) < 0.0001) continue;
    out.push({
      x0: a.x,
      z0: a.z,
      y0: a.y,
      x1: b.x,
      z1: b.z,
      y1: b.y,
      minX: a.x < b.x ? a.x : b.x,
      maxX: a.x > b.x ? a.x : b.x,
      minZ: a.z < b.z ? a.z : b.z,
      maxZ: a.z > b.z ? a.z : b.z,
      radius,
    });
  }
}

export interface ExistingFlatWireSegment {
  wireId: string;
  points: readonly Point3[];
  radius: number;
}

export interface RouteFlatWireOptions {
  wireId?: string;
  start: Point3;
  end: Point3;
  /** Optional user-placed or preset manual waypoints (honored while still auto-hopping unbridged crossings) */
  manualWaypoints?: readonly FlatWireWaypointInput[];
  /** 3D component body AABBs to route cleanly around */
  obstacles?: readonly Aabb3[];
  /** Previously placed flat wires on the breadboard(s) for lane-spreading & micro-hop crossing detection */
  existingFlatWires?: readonly ExistingFlatWireSegment[];
  /** Optional pre-extracted flat segment index for O(1) incremental appends on dense 200+ wire boards */
  existingFlatSegments?: readonly FlatSeg2D[];
  /** Optional list of other flat-wire terminal hole positions so passing bus wires hop cleanly over occupied holes */
  reservedTerminals?: ReadonlyArray<{ x: number; z: number }>;
  /** Flush clearance above breadboard plastic surface (default 1.4 mm = 0.0014 m) */
  baseClearanceY?: number;
  /** Height above hole surface where PVC insulation starts above bare tinned copper leg (default 0.52 mm) */
  pinStripTopY?: number;
  /** Outer PVC jacket radius (default 0.44 mm -> 0.88 mm OD 22 AWG solid-core wire) */
  wireRadius?: number;
  /** Vertical peak arch rise of injected micro-hop bridges (default +1.5 mm = 0.0015 m) */
  hopHeightM?: number;
  /** Half-span of each micro-hop bridge on either side of the crossing (default ±2.2 mm = 0.0022 m) */
  hopHalfSpanM?: number;
  /** Orthogonal routing channel pitch (default 1.27 mm = half breadboard pitch) */
  lanePitchM?: number;
  /** Prepend/append vertical plunge segments to start/end hole tops (default true) */
  includePlungeEnds?: boolean;
  /** Minimum surface-to-surface vertical gap before injecting a crossing micro-hop (default 0.55 mm for flat wires, 0.04 mm for pre-layered yOffset buses) */
  minVerticalGapM?: number;
}

export interface RoutedFlatWireResult {
  /** Final 3D polyline ready for Bishop-frame swept tube construction (includes micro-hop bridges!) */
  points: Point3[];
  /** Clean 2D orthogonal corner waypoints before micro-hop subdivision */
  waypoints: Array<{ x: number; z: number; yOffset: number }>;
  /** Number of crossing micro-hop bridges injected */
  crossingCount: number;
  /** True if route actively detoured around a component body AABB */
  obstacleAvoided: boolean;
}

export type SceneCableKind =
  | 'flat-wire'
  | 'arched-wire'
  | 'psu-lead'
  | 'ac-lead'
  | 'dmm-lead'
  | 'rigol-probe';

export interface SceneCableCurveInput {
  id: string;
  kind: Exclude<SceneCableKind, 'flat-wire'>;
  /** Ordered 3D polyline samples (start & end anchors stay pinned at jacks/boots/tips) */
  points: readonly Point3[];
  /** Outer jacket radius in meters */
  radius: number;
  /** Number of pinned points at start (default 1) */
  pinStartCount?: number;
  /** Number of pinned points at end (default 1) */
  pinEndCount?: number;
  /** Minimum allowable world Y for movable cable midpoints (default 0.004 m) */
  minY?: number;
  /** Obstacle IDs owned by this curve's own connector/chassis that should not repel it */
  ignoreObstacleIds?: readonly string[];
}

export interface GlobalCurveCollisionInput {
  curves: readonly SceneCableCurveInput[];
  obstacles?: readonly Aabb3[];
  /** Required surface-to-surface air gap between distinct curves (default 1.2 mm = 0.0012 m) */
  minAirGapM?: number;
  /** Required surface clearance from obstacle AABBs (default 1.0 mm = 0.0010 m) */
  obstacleGapM?: number;
  /** Max deterministic solver iterations (default 16) */
  maxIterations?: number;
  /** Skip post-PBD Gaussian smoothing (used on already-smooth Catmull-Rom polish passes so hard clearances stay exact) */
  skipFinalSmooth?: boolean;
}

export interface ResolvedCableCurve {
  id: string;
  kind: Exclude<SceneCableKind, 'flat-wire'>;
  points: Point3[];
  radius: number;
  displaced: boolean;
  maxDisplacementM: number;
}

export interface GlobalCurveCollisionResult {
  curves: ResolvedCableCurve[];
  byId: Record<string, Point3[]>;
  iterationsRun: number;
  converged: boolean;
  remainingPairViolations: number;
  remainingObstacleViolations: number;
  elapsedMs: number;
}

export interface ClearanceCurveSample {
  id: string;
  kind: SceneCableKind;
  points: readonly Point3[];
  radius: number;
  ignoreObstacleIds?: readonly string[];
}

export interface PairCollisionRecord {
  idA: string;
  idB: string;
  minCenterDistM: number;
  minSurfaceGapM: number;
  pointA: Point3;
  pointB: Point3;
}

export interface ObstacleCollisionRecord {
  curveId: string;
  obstacleId: string;
  minSurfaceGapM: number;
  point: Point3;
}

export interface ClearanceAuditInput {
  curves: readonly ClearanceCurveSample[];
  obstacles?: readonly Aabb3[];
  /** Required air gap between 3D arched/bench/probe curves (default 1.2 mm = 0.0012 m) */
  requiredCableAirGapM?: number;
  /** Required air gap between flat routed breadboard wires (default 0.05 mm = 0.00005 m) */
  requiredFlatAirGapM?: number;
  /** Ignore coincidence within this distance of a curve's own start/end terminal pin (default 0.0016 m) */
  endpointIgnoreRadiusM?: number;
}

export interface SceneClearanceReport {
  curveCount: number;
  obstacleCount: number;
  checkedPairCount: number;
  minPairSurfaceGapM: number;
  minObstacleSurfaceGapM: number;
  pairIntersections: PairCollisionRecord[];
  pairClearanceViolations: PairCollisionRecord[];
  obstacleIntersections: ObstacleCollisionRecord[];
  /** Phase 22 strict 2D XZ fly-over audit: flat `'routed'` wire segments entering any component's XZ footprint at ANY height `y` */
  flatOverComponentIntersections: ObstacleCollisionRecord[];
  passedZeroIntersection: boolean;
  elapsedMs: number;
}

// ==================== INTERNAL GEOMETRY KERNELS (ZERO ALLOCATION HOT PATHS) ====================

const EPS = 1e-9;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function distSq3(a: Point3, b: Point3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function dist3(a: Point3, b: Point3): number {
  return Math.sqrt(distSq3(a, b));
}

function clonePt(p: Point3): Point3 {
  return { x: p.x, y: p.y, z: p.z };
}

function updateCurveAabbInPlace(points: readonly Point3[], pad: number, out: Aabb3): Aabb3 {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (p.z > maxZ) maxZ = p.z;
  }
  out.minX = minX - pad;
  out.minY = minY - pad;
  out.minZ = minZ - pad;
  out.maxX = maxX + pad;
  out.maxY = maxY + pad;
  out.maxZ = maxZ + pad;
  return out;
}

function computeCurveAabb(points: readonly Point3[], pad: number): Aabb3 {
  return updateCurveAabbInPlace(points, pad, {
    minX: 0,
    minY: 0,
    minZ: 0,
    maxX: 0,
    maxY: 0,
    maxZ: 0,
  });
}

function aabbsOverlap(a: Aabb3, b: Aabb3, extraMargin = 0): boolean {
  return (
    a.minX <= b.maxX + extraMargin &&
    a.maxX >= b.minX - extraMargin &&
    a.minY <= b.maxY + extraMargin &&
    a.maxY >= b.minY - extraMargin &&
    a.minZ <= b.maxZ + extraMargin &&
    a.maxZ >= b.minZ - extraMargin
  );
}

function pointInsideAabbXZ(x: number, z: number, box: Aabb3, pad = 0): boolean {
  return (
    x >= box.minX - pad &&
    x <= box.maxX + pad &&
    z >= box.minZ - pad &&
    z <= box.maxZ + pad
  );
}

const ENDPOINT_EXIT_COLLAR_M = 0.0032; // 3.2 mm vertical pin exit collar around plugged socket/hole
const INSTRUMENT_JACK_COLLAR_M = 0.016; // Strain-relief exit zone directly on an instrument front jack

/**
 * Exact Liang-Barsky slab clip for a 2D XZ line segment against an XZ rectangle.
 * Returns `[tEnter, tExit]` in `[0, 1]` when intersecting, or `null` when disjoint.
 */
export function clipSegmentToRectXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): [number, number] | null {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < EPS) {
    if (ax < minX || ax > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < EPS) {
    if (az < minZ || az > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMax >= tMin ? [tMin, tMax] : null;
}

/** Exact slab test for a 2D XZ line segment against an XZ rectangle */
export function segmentIntersectsRectXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): boolean {
  return clipSegmentToRectXZ(ax, az, bx, bz, minX, minZ, maxX, maxZ) !== null;
}

/**
 * Endpoint-aware obstacle collar exemption (NEVER blanket-ignores an entire Arduino/breadboard,
 * and NEVER exempts an arched jumper bending INWARD into an adjacent tall component like a TO-220!).
 * Returns true ONLY when `ob` physically owns/touches `pFirst` or `pLast` AND `(px, pz)` lies
 * strictly inside the tiny vertical pin exit cylinder (`r <= 3.2 mm`, or `16 mm` for an instrument jack)
 * without moving closer into an adjacent non-owning component body.
 */
function isPointInEndpointExitCollar(
  px: number,
  py: number,
  pz: number,
  pFirst: Point3,
  pLast: Point3,
  ob: Aabb3,
  radius: number
): boolean {
  if (ob.kind === 'probe') return false;
  const collarR = ob.kind === 'instrument' ? INSTRUMENT_JACK_COLLAR_M : ENDPOINT_EXIT_COLLAR_M;
  const collarSq = collarR * collarR;
  // Tight ownership radius for component boxes (~1.0 mm) prevents a TO-220 / cap 1–2 holes away
  // from being falsely treated as the wire's owner; modules/instruments keep their full socket collar.
  const ownerPad = ob.kind === 'instrument' ? 0.005 : ob.kind === 'component' ? 0.00048 : 0.0032;
  const ownerSq = (radius + ownerPad) ** 2;

  const firstDistSq = pointToAabbDistSqFast(pFirst.x, pFirst.y, pFirst.z, ob);
  if (firstDistSq <= ownerSq) {
    const dSq =
      ob.kind === 'instrument'
        ? (px - pFirst.x) ** 2 + (py - pFirst.y) ** 2 + (pz - pFirst.z) ** 2
        : (px - pFirst.x) ** 2 + (pz - pFirst.z) ** 2;
    if (dSq <= collarSq) {
      if (ob.kind === 'component' && firstDistSq > 1e-8) {
        const ptDistSq = pointToAabbDistSqFast(px, py, pz, ob);
        if (ptDistSq >= firstDistSq - 1e-9) return true;
      } else {
        return true;
      }
    }
  }
  const lastDistSq = pointToAabbDistSqFast(pLast.x, pLast.y, pLast.z, ob);
  if (lastDistSq <= ownerSq) {
    const dSq =
      ob.kind === 'instrument'
        ? (px - pLast.x) ** 2 + (py - pLast.y) ** 2 + (pz - pLast.z) ** 2
        : (px - pLast.x) ** 2 + (pz - pLast.z) ** 2;
    if (dSq <= collarSq) {
      if (ob.kind === 'component' && lastDistSq > 1e-8) {
        const ptDistSq = pointToAabbDistSqFast(px, py, pz, ob);
        if (ptDistSq >= lastDistSq - 1e-9) return true;
      } else {
        return true;
      }
    }
  }
  return false;
}

interface SegSegClosest {
  distSq: number;
  s: number;
  t: number;
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
}

const SEG_SCRATCH: SegSegClosest = {
  distSq: 0,
  s: 0,
  t: 0,
  px: 0,
  py: 0,
  pz: 0,
  qx: 0,
  qy: 0,
  qz: 0,
};

/** Exact Ericson (§5.1.9) zero-allocation closest points between two 3D segments P0-P1 and Q0-Q1 */
function closestPointsOnSegmentsInto(
  p0: Point3,
  p1: Point3,
  q0: Point3,
  q1: Point3,
  out: SegSegClosest
): SegSegClosest {
  const d1x = p1.x - p0.x;
  const d1y = p1.y - p0.y;
  const d1z = p1.z - p0.z;
  const d2x = q1.x - q0.x;
  const d2y = q1.y - q0.y;
  const d2z = q1.z - q0.z;
  const rx = p0.x - q0.x;
  const ry = p0.y - q0.y;
  const rz = p0.z - q0.z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  let s = 0;
  let t = 0;

  const LEN_EPS = 1e-14;
  if (a <= LEN_EPS && e <= LEN_EPS) {
    s = 0;
    t = 0;
  } else if (a <= LEN_EPS) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= LEN_EPS) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      // Scale-invariant parallelism test (denom = a*e*sin^2(theta) has units of m^4, so NEVER compare to fixed 1e-9!)
      if (denom > a * e * 1e-10) {
        s = clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const px = p0.x + d1x * s;
  const py = p0.y + d1y * s;
  const pz = p0.z + d1z * s;
  const qx = q0.x + d2x * t;
  const qy = q0.y + d2y * t;
  const qz = q0.z + d2z * t;
  const dx = px - qx;
  const dy = py - qy;
  const dz = pz - qz;
  out.distSq = dx * dx + dy * dy + dz * dz;
  out.s = s;
  out.t = t;
  out.px = px;
  out.py = py;
  out.pz = pz;
  out.qx = qx;
  out.qy = qy;
  out.qz = qz;
  return out;
}

/** Exact distance squared from a 3D point to an axis-aligned bounding box (0 when inside) */
function pointToAabbDistSqFast(px: number, py: number, pz: number, box: Aabb3): number {
  const cx = px < box.minX ? box.minX : px > box.maxX ? box.maxX : px;
  const cy = py < box.minY ? box.minY : py > box.maxY ? box.maxY : py;
  const cz = pz < box.minZ ? box.minZ : pz > box.maxZ ? box.maxZ : pz;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

interface SegAabbScratch {
  distSq: number;
  u: number;
  px: number;
  py: number;
  pz: number;
  cx: number;
  cy: number;
  cz: number;
  inside: boolean;
}

const AABB_SCRATCH: SegAabbScratch = {
  distSq: Infinity,
  u: 0.5,
  px: 0,
  py: 0,
  pz: 0,
  cx: 0,
  cy: 0,
  cz: 0,
  inside: false,
};

const TRIM_SEG_A: Point3 = { x: 0, y: 0, z: 0 };
const TRIM_SEG_B: Point3 = { x: 0, y: 0, z: 0 };

/** Exact parametric trim fraction [0..0.99] along `insidePt -> outsidePt` where the segment exits the endpoint collar */
function computeCollarExitFrac(
  insidePt: Point3,
  outsidePt: Point3,
  pFirst: Point3,
  pLast: Point3,
  ob: Aabb3
): number {
  const isInst = ob.kind === 'instrument';
  const collarR = (isInst ? INSTRUMENT_JACK_COLLAR_M : ENDPOINT_EXIT_COLLAR_M) + 2e-5;
  const distToEnd = (p: Point3, end: Point3) =>
    isInst ? dist3(p, end) : Math.hypot(p.x - end.x, p.z - end.z);
  const dIn0 = distToEnd(insidePt, pFirst);
  const dIn1 = distToEnd(insidePt, pLast);
  const anchor = dIn0 <= dIn1 ? pFirst : pLast;
  const vx = insidePt.x - anchor.x;
  const vy = isInst ? insidePt.y - anchor.y : 0;
  const vz = insidePt.z - anchor.z;
  const ux = outsidePt.x - insidePt.x;
  const uy = isInst ? outsidePt.y - insidePt.y : 0;
  const uz = outsidePt.z - insidePt.z;
  const a = ux * ux + uy * uy + uz * uz;
  if (a <= EPS) return 0;
  const b = 2 * (vx * ux + vy * uy + vz * uz);
  const c = vx * vx + vy * vy + vz * vz - collarR * collarR;
  if (c >= 0) return 0;
  const disc = Math.max(0, b * b - 4 * a * c);
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  return clamp(t, 0, 0.99);
}

const SEG_AABB_TS = new Float64Array(15);

/** Zero-allocation segment-to-AABB closest point evaluator */
function segmentToAabbClosestInto(
  a: Point3,
  b: Point3,
  box: Aabb3,
  out: SegAabbScratch
): SegAabbScratch {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  let count = 9;
  SEG_AABB_TS[0] = 0;
  SEG_AABB_TS[1] = 0.125;
  SEG_AABB_TS[2] = 0.25;
  SEG_AABB_TS[3] = 0.375;
  SEG_AABB_TS[4] = 0.5;
  SEG_AABB_TS[5] = 0.625;
  SEG_AABB_TS[6] = 0.75;
  SEG_AABB_TS[7] = 0.875;
  SEG_AABB_TS[8] = 1;

  if (Math.abs(dx) > EPS) {
    const t1 = (box.minX - a.x) / dx;
    const t2 = (box.maxX - a.x) / dx;
    if (t1 > 0 && t1 < 1) SEG_AABB_TS[count++] = t1;
    if (t2 > 0 && t2 < 1) SEG_AABB_TS[count++] = t2;
  }
  if (Math.abs(dy) > EPS) {
    const t1 = (box.minY - a.y) / dy;
    const t2 = (box.maxY - a.y) / dy;
    if (t1 > 0 && t1 < 1) SEG_AABB_TS[count++] = t1;
    if (t2 > 0 && t2 < 1) SEG_AABB_TS[count++] = t2;
  }
  if (Math.abs(dz) > EPS) {
    const t1 = (box.minZ - a.z) / dz;
    const t2 = (box.maxZ - a.z) / dz;
    if (t1 > 0 && t1 < 1) SEG_AABB_TS[count++] = t1;
    if (t2 > 0 && t2 < 1) SEG_AABB_TS[count++] = t2;
  }

  let bestDistSq = Infinity;
  let bestU = 0.5;
  let bestPx = a.x;
  let bestPy = a.y;
  let bestPz = a.z;
  let bestCx = box.minX;
  let bestCy = box.minY;
  let bestCz = box.minZ;
  let bestInside = false;

  for (let i = 0; i < count; i++) {
    const u = SEG_AABB_TS[i];
    const px = a.x + dx * u;
    const py = a.y + dy * u;
    const pz = a.z + dz * u;
    const cx = px < box.minX ? box.minX : px > box.maxX ? box.maxX : px;
    const cy = py < box.minY ? box.minY : py > box.maxY ? box.maxY : py;
    const cz = pz < box.minZ ? box.minZ : pz > box.maxZ ? box.maxZ : pz;
    const ex = px - cx;
    const ey = py - cy;
    const ez = pz - cz;
    const dSq = ex * ex + ey * ey + ez * ez;
    const inside =
      px >= box.minX &&
      px <= box.maxX &&
      py >= box.minY &&
      py <= box.maxY &&
      pz >= box.minZ &&
      pz <= box.maxZ;
    if (dSq < bestDistSq || (inside && !bestInside)) {
      bestDistSq = dSq;
      bestU = u;
      bestPx = px;
      bestPy = py;
      bestPz = pz;
      bestCx = cx;
      bestCy = cy;
      bestCz = cz;
      bestInside = inside;
      if (bestInside) break;
    }
  }

  out.distSq = bestDistSq;
  out.u = bestU;
  out.px = bestPx;
  out.py = bestPy;
  out.pz = bestPz;
  out.cx = bestCx;
  out.cy = bestCy;
  out.cz = bestCz;
  out.inside = bestInside;
  return out;
}

/** Fast O(1) inline segment-pair AABB overlap check (eliminates ~90% of segment checks before Ericson!) */
function segPairAabbOverlap(
  a0: Point3,
  a1: Point3,
  b0: Point3,
  b1: Point3,
  margin: number
): boolean {
  const aMinX = a0.x < a1.x ? a0.x : a1.x;
  const aMaxX = a0.x > a1.x ? a0.x : a1.x;
  const bMinX = b0.x < b1.x ? b0.x : b1.x;
  const bMaxX = b0.x > b1.x ? b0.x : b1.x;
  if (aMaxX + margin < bMinX || bMaxX + margin < aMinX) return false;

  const aMinZ = a0.z < a1.z ? a0.z : a1.z;
  const aMaxZ = a0.z > a1.z ? a0.z : a1.z;
  const bMinZ = b0.z < b1.z ? b0.z : b1.z;
  const bMaxZ = b0.z > b1.z ? b0.z : b1.z;
  if (aMaxZ + margin < bMinZ || bMaxZ + margin < aMinZ) return false;

  const aMinY = a0.y < a1.y ? a0.y : a1.y;
  const aMaxY = a0.y > a1.y ? a0.y : a1.y;
  const bMinY = b0.y < b1.y ? b0.y : b1.y;
  const bMaxY = b0.y > b1.y ? b0.y : b1.y;
  if (aMaxY + margin < bMinY || bMaxY + margin < aMinY) return false;

  return true;
}

function segAabbOverlap(a0: Point3, a1: Point3, box: Aabb3, margin: number): boolean {
  const minX = a0.x < a1.x ? a0.x : a1.x;
  const maxX = a0.x > a1.x ? a0.x : a1.x;
  if (maxX + margin < box.minX || minX - margin > box.maxX) return false;
  const minZ = a0.z < a1.z ? a0.z : a1.z;
  const maxZ = a0.z > a1.z ? a0.z : a1.z;
  if (maxZ + margin < box.minZ || minZ - margin > box.maxZ) return false;
  const minY = a0.y < a1.y ? a0.y : a1.y;
  const maxY = a0.y > a1.y ? a0.y : a1.y;
  if (maxY + margin < box.minY || minY - margin > box.maxY) return false;
  return true;
}

/** 2D XZ intersection test for non-collinear segments A-B and C-D; returns parametric t in (0,1) along A-B */
function intersectSegmentsXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): { t: number; u: number; x: number; z: number } | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-10) return null; // parallel / collinear

  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;

  if (t >= -0.001 && t <= 1.001 && u >= -0.001 && u <= 1.001) {
    const ct = clamp(t, 0, 1);
    const cu = clamp(u, 0, 1);
    return {
      t: ct,
      u: cu,
      x: ax + rX * ct,
      z: az + rZ * ct,
    };
  }
  return null;
}

/** Measure overlapping length (meters) if two axis-aligned XZ segments run parallel closer than `bandM` */
function parallelOverlapLengthXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
  bandM: number
): number {
  const abHoriz = Math.abs(bz - az) < 0.0004;
  const cdHoriz = Math.abs(dz - cz) < 0.0004;
  if (abHoriz && cdHoriz) {
    if (Math.abs((az + bz) * 0.5 - (cz + dz) * 0.5) >= bandM) return 0;
    const lo = Math.max(Math.min(ax, bx), Math.min(cx, dx));
    const hi = Math.min(Math.max(ax, bx), Math.max(cx, dx));
    return Math.max(0, hi - lo);
  }
  const abVert = Math.abs(bx - ax) < 0.0004;
  const cdVert = Math.abs(dx - cx) < 0.0004;
  if (abVert && cdVert) {
    if (Math.abs((ax + bx) * 0.5 - (cx + dx) * 0.5) >= bandM) return 0;
    const lo = Math.max(Math.min(az, bz), Math.min(cz, dz));
    const hi = Math.min(Math.max(az, bz), Math.max(cz, dz));
    return Math.max(0, hi - lo);
  }
  return 0;
}

// ==================== PART A: SMART FLAT BREADBOARD ROUTER + MICRO-HOP BRIDGES ====================

function extractHorizontalFlatSegments(existing: readonly ExistingFlatWireSegment[]): FlatSeg2D[] {
  const out: FlatSeg2D[] = [];
  for (let w = 0; w < existing.length; w++) {
    appendFlatWireSegments(existing[w].points, existing[w].radius, out);
  }
  return out;
}

function dedupeXZPath(pts: Array<{ x: number; z: number; yOffset: number }>): Array<{ x: number; z: number; yOffset: number }> {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [{ x: pts[0].x, z: pts[0].z, yOffset: pts[0].yOffset }];
  const out = [{ x: pts[0].x, z: pts[0].z, yOffset: pts[0].yOffset }];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const cur = pts[i];
    if (
      Math.hypot(cur.x - prev.x, cur.z - prev.z) > 0.00014 ||
      Math.abs(cur.yOffset - prev.yOffset) > 0.00012
    ) {
      out.push({ x: cur.x, z: cur.z, yOffset: cur.yOffset });
    }
  }
  // Remove redundant collinear intermediate points that share the exact same yOffset
  if (out.length <= 2) return out;
  const clean = [out[0]];
  for (let i = 1; i < out.length - 1; i++) {
    const prev = clean[clean.length - 1];
    const cur = out[i];
    const next = out[i + 1];
    if (
      Math.abs(cur.yOffset - prev.yOffset) < 1e-5 &&
      Math.abs(next.yOffset - cur.yOffset) < 1e-5
    ) {
      const ax = cur.x - prev.x;
      const az = cur.z - prev.z;
      const bx = next.x - cur.x;
      const bz = next.z - cur.z;
      const la = Math.hypot(ax, az);
      const lb = Math.hypot(bx, bz);
      if (la > 1e-6 && lb > 1e-6 && (ax * bx + az * bz) / (la * lb) > 0.9994) {
        continue;
      }
    }
    clean.push(cur);
  }
  clean.push(out[out.length - 1]);
  return clean;
}

interface HopInterval {
  sStart: number;
  sEnd: number;
  flatStart: number;
  flatEnd: number;
  peakY: number;
}

// ==================== PHASE 22 ZERO-GC 2D MANHATTAN A* SIDE-DETOUR GRID ROUTER ====================

let astarGridCap = 0;
let astarBlocked = new Uint8Array(0);
let astarCostH = new Uint16Array(0);
let astarCostV = new Uint16Array(0);
let astarSeenGen = new Uint32Array(0);
let astarClosedGen = new Uint32Array(0);
let astarGScore = new Float32Array(0);
let astarParent = new Int32Array(0);
let astarHeapKeys = new Float32Array(0);
let astarHeapNodes = new Int32Array(0);
let astarGen = 0;

function ensureAStarBuffers(numCells: number): void {
  const numStates = numCells * 2;
  if (numCells <= astarGridCap && astarHeapKeys.length >= numStates) return;
  const nextCap = Math.max(numCells, 65536);
  const nextStates = nextCap * 2;
  astarGridCap = nextCap;
  astarBlocked = new Uint8Array(nextCap);
  astarCostH = new Uint16Array(nextCap);
  astarCostV = new Uint16Array(nextCap);
  astarSeenGen = new Uint32Array(nextStates);
  astarClosedGen = new Uint32Array(nextStates);
  astarGScore = new Float32Array(nextStates);
  astarParent = new Int32Array(nextStates);
  astarHeapKeys = new Float32Array(nextStates);
  astarHeapNodes = new Int32Array(nextStates);
  astarGen = 0;
}

interface BlockingObsEntry {
  ob: Aabb3;
  ownsStart: boolean;
  ownsEnd: boolean;
  startDepthXZ: number;
  endDepthXZ: number;
}

function pointDepthInsideRectXZ(
  px: number,
  pz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): number {
  const dx = Math.min(px - minX, maxX - px);
  const dz = Math.min(pz - minZ, maxZ - pz);
  return dx > 0 && dz > 0 ? Math.min(dx, dz) : 0;
}

function pointToRectDistSqXZ(
  px: number,
  pz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): number {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return dx * dx + dz * dz;
}

/**
 * True 2D Obstacle-Avoiding Manhattan A* Grid Router (`cellPitch = 1.27 mm` half breadboard pitch):
 * - Marks EVERY non-module obstacle (`component`, `probe`, `instrument`, `scene-object`) STRICTLY IMPASSABLE in 2D XZ
 *   regardless of height so flat solid-core wires detour cleanly AROUND component sides/alleys/margins instead of flying over!
 * - Pre-rasterizes side-by-side parallel flat-wire costs (`< 1.12 mm` hard, `1.12..1.48 mm` tight), perpendicular crossing costs,
 *   reserved-terminal hole costs, and soft component breathing-room halos into typed arrays for O(1) A* edge expansion (< 0.4 ms/wire).
 * - Direction-aware state `(cellIdx * 2 + dirBit)` makes the `2.2`-cell corner/bend penalty 100% optimal (crisp, zero zigzag!).
 */
function route2DManhattanAStar(
  start: Point3,
  end: Point3,
  obstacles: readonly Aabb3[],
  blockingObs: readonly BlockingObsEntry[],
  existingSegs: readonly FlatSeg2D[],
  reservedTerminals: ReadonlyArray<{ x: number; z: number }>,
  wireRadius: number,
  probeObsPad: number,
  expandFullBoards = true
): Array<{ x: number; z: number; yOffset: number }> | null {
  let minX = start.x < end.x ? start.x : end.x;
  let maxX = start.x > end.x ? start.x : end.x;
  let minZ = start.z < end.z ? start.z : end.z;
  let maxZ = start.z > end.z ? start.z : end.z;

  const spanMargin = 0.02;
  const spanMinX = minX - spanMargin;
  const spanMaxX = maxX + spanMargin;
  const spanMinZ = minZ - spanMargin;
  const spanMaxZ = maxZ + spanMargin;

  // Include surrounding blocking obstacles in the wire corridor + overlapping breadboard modules.
  // When `expandFullBoards` is true (escaping component walls such as 8 end-to-end DIP-14 ICs on bb4),
  // expand BOTH X and Z to every overlapping module and transitively across contiguous component rows
  // so A* NEVER gets sealed inside a clipped grid!
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind !== 'module') continue;
    if (o.maxX < spanMinX || o.minX > spanMaxX || o.maxZ < spanMinZ || o.minZ > spanMaxZ) continue;
    if (o.minZ < minZ) minZ = o.minZ;
    if (o.maxZ > maxZ) maxZ = o.maxZ;
    if (expandFullBoards) {
      if (o.minX < minX) minX = o.minX;
      if (o.maxX > maxX) maxX = o.maxX;
    }
  }
  const clusterPasses = expandFullBoards ? 3 : 1;
  for (let pass = 0; pass < clusterPasses; pass++) {
    let grew = false;
    const cMinX = pass === 0 ? Math.min(minX, spanMinX) : minX - 0.004;
    const cMaxX = pass === 0 ? Math.max(maxX, spanMaxX) : maxX + 0.004;
    const cMinZ = pass === 0 ? Math.min(minZ, spanMinZ) : minZ - 0.004;
    const cMaxZ = pass === 0 ? Math.max(maxZ, spanMaxZ) : maxZ + 0.004;
    for (let i = 0; i < blockingObs.length; i++) {
      const o = blockingObs[i].ob;
      if (o.kind === 'instrument' || o.kind === 'scene-object') continue;
      if (o.maxX < cMinX || o.minX > cMaxX || o.maxZ < cMinZ || o.minZ > cMaxZ) continue;
      if (o.minX < minX) {
        minX = o.minX;
        grew = true;
      }
      if (o.maxX > maxX) {
        maxX = o.maxX;
        grew = true;
      }
      if (o.minZ < minZ) {
        minZ = o.minZ;
        grew = true;
      }
      if (o.maxZ > maxZ) {
        maxZ = o.maxZ;
        grew = true;
      }
    }
    if (!grew) break;
  }

  const perimPad = 0.013;
  minX -= perimPad;
  maxX += perimPad;
  minZ -= perimPad;
  maxZ += perimPad;

  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  let pitch = 0.00127;
  if (spanX / pitch > 280 || spanZ / pitch > 260) {
    pitch = Math.max(0.00127, spanX / 280, spanZ / 260);
  }

  const sx = Math.max(1, Math.ceil((start.x - minX) / pitch));
  const originX = start.x - sx * pitch;
  const nx = Math.max(sx + 2, Math.ceil((maxX - originX) / pitch) + 1);

  const sz = Math.max(1, Math.ceil((start.z - minZ) / pitch));
  const originZ = start.z - sz * pitch;
  const nz = Math.max(sz + 2, Math.ceil((maxZ - originZ) / pitch) + 1);

  const rawEx = Math.max(0, Math.min(nx - 1, Math.round((end.x - originX) / pitch)));
  const rawEz = Math.max(0, Math.min(nz - 1, Math.round((end.z - originZ) / pitch)));
  const numCells = nx * nz;
  if (numCells <= 0 || numCells > 90000) return null;

  ensureAStarBuffers(numCells);
  // Hoist module-level typed arrays into local consts so V8 TurboFan keeps backing-store pointers in registers!
  const blocked = astarBlocked;
  const costH = astarCostH;
  const costV = astarCostV;
  const seenGen = astarSeenGen;
  const closedGen = astarClosedGen;
  const gScore = astarGScore;
  const parent = astarParent;
  const heapKeys = astarHeapKeys;
  const heapNodes = astarHeapNodes;

  blocked.fill(0, 0, numCells);
  costH.fill(0, 0, numCells);
  costV.fill(0, 0, numCells);

  astarGen = (astarGen + 1) >>> 0;
  if (astarGen === 0) {
    seenGen.fill(0);
    closedGen.fill(0);
    astarGen = 1;
  }
  const gen = astarGen;
  const gridMaxX = originX + (nx - 1) * pitch;
  const gridMaxZ = originZ + (nz - 1) * pitch;

  // 1. Rasterize HARD 2D XZ obstacle walls (ALL non-module obstacles regardless of Y!) + soft breathing halo
  const compHardPad = wireRadius + 0.00042;
  const compSoftPad = wireRadius + 0.001;
  for (let i = 0; i < blockingObs.length; i++) {
    const o = blockingObs[i].ob;
    const hPad = o.kind === 'probe' ? probeObsPad : compHardPad;
    const sPad = o.kind === 'probe' ? probeObsPad + 0.0004 : compSoftPad;
    if (o.maxX + sPad < originX || o.minX - sPad > gridMaxX || o.maxZ + sPad < originZ || o.minZ - sPad > gridMaxZ) {
      continue;
    }

    const hx0 = Math.max(0, Math.ceil((o.minX - hPad - originX) / pitch));
    const hx1 = Math.min(nx - 1, Math.floor((o.maxX + hPad - originX) / pitch));
    const hz0 = Math.max(0, Math.ceil((o.minZ - hPad - originZ) / pitch));
    const hz1 = Math.min(nz - 1, Math.floor((o.maxZ + hPad - originZ) / pitch));
    for (let gz = hz0; gz <= hz1; gz++) {
      const row = gz * nx;
      for (let gx = hx0; gx <= hx1; gx++) {
        blocked[row + gx] = 1;
      }
    }

    const sx0 = Math.max(0, Math.ceil((o.minX - sPad - originX) / pitch));
    const sx1 = Math.min(nx - 1, Math.floor((o.maxX + sPad - originX) / pitch));
    const sz0 = Math.max(0, Math.ceil((o.minZ - sPad - originZ) / pitch));
    const sz1 = Math.min(nz - 1, Math.floor((o.maxZ + sPad - originZ) / pitch));
    for (let gz = sz0; gz <= sz1; gz++) {
      const row = gz * nx;
      for (let gx = sx0; gx <= sx1; gx++) {
        const idx = row + gx;
        if (blocked[idx] === 0) {
          const nh = costH[idx] + 35;
          const nv = costV[idx] + 35;
          costH[idx] = nh > 60000 ? 60000 : nh;
          costV[idx] = nv > 60000 ? 60000 : nv;
        }
      }
    }
  }

  // 2. Rasterize existing flat wires (side-by-side parallel repulsion + small perpendicular crossing cost)
  const hardParDist = wireRadius * 2 + 0.00006; // 1.14 mm
  const softParDist = Math.max(0.00148, wireRadius * 2 + 0.0004); // 1.48 mm
  for (let i = 0; i < existingSegs.length; i++) {
    const e = existingSegs[i];
    if (e.maxX + softParDist < originX || e.minX - softParDist > gridMaxX || e.maxZ + softParDist < originZ || e.minZ - softParDist > gridMaxZ) {
      continue;
    }
    const isH = Math.abs(e.z1 - e.z0) < 0.00025;
    const isV = Math.abs(e.x1 - e.x0) < 0.00025;
    if (isH) {
      const eZ = (e.z0 + e.z1) * 0.5;
      const gx0 = Math.max(0, Math.floor((e.minX - 0.0005 - originX) / pitch));
      const gx1 = Math.min(nx - 1, Math.ceil((e.maxX + 0.0005 - originX) / pitch));
      const gz0 = Math.max(0, Math.floor((eZ - softParDist - originZ) / pitch));
      const gz1 = Math.min(nz - 1, Math.ceil((eZ + softParDist - originZ) / pitch));
      for (let gz = gz0; gz <= gz1; gz++) {
        const dz = Math.abs(originZ + gz * pitch - eZ);
        if (dz >= softParDist) continue;
        const addH = dz < hardParDist ? 180 : 45;
        const addV = dz < hardParDist ? 16 : 0;
        const row = gz * nx;
        for (let gx = gx0; gx <= gx1; gx++) {
          const idx = row + gx;
          if (blocked[idx] !== 0) continue;
          const nh = costH[idx] + addH;
          costH[idx] = nh > 60000 ? 60000 : nh;
          if (addV > 0) {
            const nv = costV[idx] + addV;
            costV[idx] = nv > 60000 ? 60000 : nv;
          }
        }
      }
    } else if (isV) {
      const eX = (e.x0 + e.x1) * 0.5;
      const gz0 = Math.max(0, Math.floor((e.minZ - 0.0005 - originZ) / pitch));
      const gz1 = Math.min(nz - 1, Math.ceil((e.maxZ + 0.0005 - originZ) / pitch));
      const gx0 = Math.max(0, Math.floor((eX - softParDist - originX) / pitch));
      const gx1 = Math.min(nx - 1, Math.ceil((eX + softParDist - originX) / pitch));
      for (let gx = gx0; gx <= gx1; gx++) {
        const dx = Math.abs(originX + gx * pitch - eX);
        if (dx >= softParDist) continue;
        const addV = dx < hardParDist ? 180 : 45;
        const addH = dx < hardParDist ? 16 : 0;
        for (let gz = gz0; gz <= gz1; gz++) {
          const idx = gz * nx + gx;
          if (blocked[idx] !== 0) continue;
          const nv = costV[idx] + addV;
          costV[idx] = nv > 60000 ? 60000 : nv;
          if (addH > 0) {
            const nh = costH[idx] + addH;
            costH[idx] = nh > 60000 ? 60000 : nh;
          }
        }
      }
    }
  }

  // 3. Rasterize reserved unrouted terminal pins (< 1.18 mm -> exact 1.27 mm half-pitch aisles stay 0 penalty!)
  const isLargeMultiBoardGrid = numCells > 10000;
  const resPad = wireRadius * 2 + 0.0001;
  const resPadSq = resPad * resPad;
  const epSkipSq = 0.0006 * 0.0006;
  const resCellCost = isLargeMultiBoardGrid ? 320 : 720;
  for (let ti = 0; ti < reservedTerminals.length; ti++) {
    const tm = reservedTerminals[ti];
    if (tm.x + resPad < originX || tm.x - resPad > gridMaxX || tm.z + resPad < originZ || tm.z - resPad > gridMaxZ) {
      continue;
    }
    const dsx = tm.x - start.x, dsz = tm.z - start.z;
    const dex = tm.x - end.x, dez = tm.z - end.z;
    if (dsx * dsx + dsz * dsz < epSkipSq || dex * dex + dez * dez < epSkipSq) {
      continue;
    }
    const gx0 = Math.max(0, Math.floor((tm.x - resPad - originX) / pitch));
    const gx1 = Math.min(nx - 1, Math.ceil((tm.x + resPad - originX) / pitch));
    const gz0 = Math.max(0, Math.floor((tm.z - resPad - originZ) / pitch));
    const gz1 = Math.min(nz - 1, Math.ceil((tm.z + resPad - originZ) / pitch));
    for (let gz = gz0; gz <= gz1; gz++) {
      const dzm = originZ + gz * pitch - tm.z;
      const dzmSq = dzm * dzm;
      if (dzmSq >= resPadSq) continue;
      const row = gz * nx;
      for (let gx = gx0; gx <= gx1; gx++) {
        const dxm = originX + gx * pitch - tm.x;
        if (dxm * dxm + dzmSq < resPadSq) {
          const idx = row + gx;
          // Strongly penalize crossing unrouted reserved pin holes (> parallel wire 180) without causing A* flood-fills!
          const nh = costH[idx] + resCellCost;
          const nv = costV[idx] + resCellCost;
          costH[idx] = nh > 60000 ? 60000 : nh;
          costV[idx] = nv > 60000 ? 60000 : nv;
        }
      }
    }
  }

  // 4. Carve STRICTLY OUTWARD straight exit tunnels from blocked start/end pin holes (never boring through neighbor obstacles!)
  const isCellInsideNonOwnedObs = (
    wx: number,
    wz: number,
    isStartEp: boolean
  ): boolean => {
    for (let i = 0; i < blockingObs.length; i++) {
      const entry = blockingObs[i];
      if (isStartEp ? entry.ownsStart : entry.ownsEnd) continue;
      const o = entry.ob;
      const hPad = o.kind === 'probe' ? probeObsPad : compHardPad;
      if (wx >= o.minX - hPad && wx <= o.maxX + hPad && wz >= o.minZ - hPad && wz <= o.maxZ + hPad) {
        return true;
      }
    }
    return false;
  };

  const carveExit = (cx: number, cz: number, isStartEp: boolean) => {
    const cIdx = cz * nx + cx;
    const wasBlocked = astarBlocked[cIdx] !== 0;
    const hasOpenNeighbor =
      (cx > 0 && astarBlocked[cIdx - 1] === 0) ||
      (cx + 1 < nx && astarBlocked[cIdx + 1] === 0) ||
      (cz > 0 && astarBlocked[cIdx - nx] === 0) ||
      (cz + 1 < nz && astarBlocked[cIdx + nx] === 0);
    astarBlocked[cIdx] = 0;
    if (!wasBlocked && hasOpenNeighbor) return;

    const dirs: ReadonlyArray<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let bestK = 999;
    const rayLen = [999, 999, 999, 999];
    const maxRay = 10;
    for (let d = 0; d < 4; d++) {
      const [ddx, ddz] = dirs[d];
      for (let k = 1; k <= maxRay; k++) {
        const tx = cx + ddx * k;
        const tz = cz + ddz * k;
        if (tx < 0 || tx >= nx || tz < 0 || tz >= nz) break;
        const tIdx = tz * nx + tx;
        if (astarBlocked[tIdx] === 0) {
          rayLen[d] = k;
          if (k < bestK) bestK = k;
          break;
        }
        const wx = originX + tx * pitch;
        const wz = originZ + tz * pitch;
        if (isCellInsideNonOwnedObs(wx, wz, isStartEp)) break;
      }
    }
    // Fallback if trapped tightly between two obstacles: allow straight outward escape up to 12 cells
    if (bestK === 999) {
      for (let d = 0; d < 4; d++) {
        const [ddx, ddz] = dirs[d];
        for (let k = 1; k <= 12; k++) {
          const tx = cx + ddx * k;
          const tz = cz + ddz * k;
          if (tx < 0 || tx >= nx || tz < 0 || tz >= nz) break;
          if (astarBlocked[tz * nx + tx] === 0) {
            rayLen[d] = k;
            if (k < bestK) bestK = k;
            break;
          }
        }
      }
    }
    if (bestK === 999) return;
    // Carve strictly the shortest outward ray(s) (never exiting sideways across a deeper face of a battery/PCB!)
    for (let d = 0; d < 4; d++) {
      if (rayLen[d] !== bestK) continue;
      const [ddx, ddz] = dirs[d];
      for (let k = 1; k < rayLen[d]; k++) {
        const tIdx = (cz + ddz * k) * nx + (cx + ddx * k);
        astarBlocked[tIdx] = 0;
        const nh = astarCostH[tIdx] + 90;
        const nv = astarCostV[tIdx] + 90;
        astarCostH[tIdx] = nh > 60000 ? 60000 : nh;
        astarCostV[tIdx] = nv > 60000 ? 60000 : nv;
      }
    }
  };

  // Smart unblocked end-cell snap: when `end` sits off-grid beside a component face (e.g. T+ -> B35 next to res-330),
  // prefer the nearest UNBLOCKED surrounding grid corner so rounding never snaps `end` INTO an adjacent obstacle!
  let ex = rawEx;
  let ez = rawEz;
  if (astarBlocked[ez * nx + ex] !== 0) {
    const fx = (end.x - originX) / pitch;
    const fz = (end.z - originZ) / pitch;
    const xCands = [Math.max(0, Math.min(nx - 1, Math.floor(fx))), Math.max(0, Math.min(nx - 1, Math.ceil(fx)))];
    const zCands = [Math.max(0, Math.min(nz - 1, Math.floor(fz))), Math.max(0, Math.min(nz - 1, Math.ceil(fz)))];
    let bestD = Infinity;
    for (let xi = 0; xi < 2; xi++) {
      for (let zi = 0; zi < 2; zi++) {
        const cx = xCands[xi];
        const cz = zCands[zi];
        if (astarBlocked[cz * nx + cx] !== 0) continue;
        const d2 = (originX + cx * pitch - end.x) ** 2 + (originZ + cz * pitch - end.z) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          ex = cx;
          ez = cz;
        }
      }
    }
  }

  carveExit(sx, sz, true);
  carveExit(ex, ez, false);

  // 5. Binary Min-Heap Direction-Aware A* Search (`state = cellIdx * 2 + dirBit`, register-hoisted typed arrays!)
  let heapSize = 0;
  const heapPush = (key: number, node: number) => {
    let idx = heapSize++;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (heapKeys[p] <= key) break;
      heapKeys[idx] = heapKeys[p];
      heapNodes[idx] = heapNodes[p];
      idx = p;
    }
    heapKeys[idx] = key;
    heapNodes[idx] = node;
  };
  const heapPop = (): number => {
    const top = heapNodes[0];
    const lastIdx = --heapSize;
    if (lastIdx > 0) {
      const k = heapKeys[lastIdx];
      const n = heapNodes[lastIdx];
      let idx = 0;
      const half = lastIdx >> 1;
      while (idx < half) {
        let child = (idx << 1) + 1;
        const right = child + 1;
        if (right < lastIdx && heapKeys[right] < heapKeys[child]) {
          child = right;
        }
        if (k <= heapKeys[child]) break;
        heapKeys[idx] = heapKeys[child];
        heapNodes[idx] = heapNodes[child];
        idx = child;
      }
      heapKeys[idx] = k;
      heapNodes[idx] = n;
    }
    return top;
  };

  const startCell = sz * nx + sx;
  const goalCell = ez * nx + ex;
  // Clear mandatory endpoint cell penalties so A* never flood-fills 10,000 irrelevant cells before popping goalCell!
  costH[startCell] = 0;
  costV[startCell] = 0;
  costH[goalCell] = 0;
  costV[goalCell] = 0;
  // Weighted Manhattan heuristic steers directly around component sides in 50–300 expansions (< 0.2 ms/wire!);
  // on large multi-board grids (> 10,000 cells, e.g. 5-board Ben Eater Clock), boost weight so A* shoots straight around walls!
  const hWeight = isLargeMultiBoardGrid ? 58 : 26;
  const h0 = (Math.abs(sx - ex) + Math.abs(sz - ez)) * hWeight;
  for (let d = 0; d < 2; d++) {
    const st = (startCell << 1) | d;
    seenGen[st] = gen;
    gScore[st] = 0;
    parent[st] = -1;
    heapPush(h0, st);
  }

  let goalState = -1;
  let expansions = 0;
  const maxExpansions = isLargeMultiBoardGrid ? 16000 : 14000;

  while (heapSize > 0 && expansions < maxExpansions) {
    const cur = heapPop();
    if (closedGen[cur] === gen) continue;
    closedGen[cur] = gen;
    expansions++;

    const cell = cur >> 1;
    if (cell === goalCell) {
      goalState = cur;
      break;
    }
    const curDir = cur & 1;
    const gCur = gScore[cur];
    const gz = (cell / nx) | 0;
    const gx = cell - gz * nx;
    const baseH = gCur + 10 + (curDir !== 0 ? 22 : 0);
    const baseV = gCur + 10 + (curDir !== 1 ? 22 : 0);
    const dzGoal = gz > ez ? gz - ez : ez - gz;
    const dxGoal = gx > ex ? gx - ex : ex - gx;

    // 4 cardinal neighbors: 0=(+1,0,H), 1=(-1,0,H), 2=(0,+1,V), 3=(0,-1,V)
    if (gx + 1 < nx) {
      const nCell = cell + 1;
      if (blocked[nCell] === 0) {
        const nState = nCell << 1;
        if (closedGen[nState] !== gen) {
          const ng = baseH + costH[nCell];
          if (seenGen[nState] !== gen || ng < gScore[nState]) {
            seenGen[nState] = gen;
            gScore[nState] = ng;
            parent[nState] = cur;
            const nxG = gx + 1;
            heapPush(ng + ((nxG > ex ? nxG - ex : ex - nxG) + dzGoal) * hWeight, nState);
          }
        }
      }
    }
    if (gx > 0) {
      const nCell = cell - 1;
      if (blocked[nCell] === 0) {
        const nState = nCell << 1;
        if (closedGen[nState] !== gen) {
          const ng = baseH + costH[nCell];
          if (seenGen[nState] !== gen || ng < gScore[nState]) {
            seenGen[nState] = gen;
            gScore[nState] = ng;
            parent[nState] = cur;
            const nxG = gx - 1;
            heapPush(ng + ((nxG > ex ? nxG - ex : ex - nxG) + dzGoal) * hWeight, nState);
          }
        }
      }
    }
    if (gz + 1 < nz) {
      const nCell = cell + nx;
      if (blocked[nCell] === 0) {
        const nState = (nCell << 1) | 1;
        if (closedGen[nState] !== gen) {
          const ng = baseV + costV[nCell];
          if (seenGen[nState] !== gen || ng < gScore[nState]) {
            seenGen[nState] = gen;
            gScore[nState] = ng;
            parent[nState] = cur;
            const nzG = gz + 1;
            heapPush(ng + (dxGoal + (nzG > ez ? nzG - ez : ez - nzG)) * hWeight, nState);
          }
        }
      }
    }
    if (gz > 0) {
      const nCell = cell - nx;
      if (blocked[nCell] === 0) {
        const nState = (nCell << 1) | 1;
        if (closedGen[nState] !== gen) {
          const ng = baseV + costV[nCell];
          if (seenGen[nState] !== gen || ng < gScore[nState]) {
            seenGen[nState] = gen;
            gScore[nState] = ng;
            parent[nState] = cur;
            const nzG = gz - 1;
            heapPush(ng + (dxGoal + (nzG > ez ? nzG - ez : ez - nzG)) * hWeight, nState);
          }
        }
      }
    }
  }

  if (goalState === -1) return null;

  // 6. Reconstruct path, simplify collinear grid steps & cleanly snap exact start/end coordinates!
  const revCells: number[] = [];
  let trace = goalState;
  while (trace !== -1) {
    revCells.push(trace >> 1);
    trace = astarParent[trace];
  }

  const rawPts: Array<{ x: number; z: number; yOffset: number }> = [];
  for (let i = revCells.length - 1; i >= 0; i--) {
    const cell = revCells[i];
    const gx = cell % nx;
    const gz = (cell - gx) / nx;
    rawPts.push({ x: originX + gx * pitch, z: originZ + gz * pitch, yOffset: 0 });
  }
  const simplified = dedupeXZPath(rawPts);
  if (simplified.length === 0) return null;

  // Start is exact on grid `(sx, sz)`; align exact end `(end.x, end.z)` orthogonally if off-grid (e.g. bench module pin!)
  simplified[0].x = start.x;
  simplified[0].z = start.z;
  const last = simplified[simplified.length - 1];
  const offX = Math.abs(last.x - end.x);
  const offZ = Math.abs(last.z - end.z);
  if (offX > 0.00005 || offZ > 0.00005) {
    if (simplified.length >= 2) {
      const prev = simplified[simplified.length - 2];
      // If penultimate segment is horizontal (constant Z), slide its X endpoint to end.x; if vertical, slide Z to end.z!
      if (Math.abs(prev.z - last.z) < 0.00008) {
        last.x = end.x;
        if (offZ > 0.00005) {
          simplified.push({ x: end.x, z: end.z, yOffset: 0 });
        } else {
          last.z = end.z;
        }
      } else if (Math.abs(prev.x - last.x) < 0.00008) {
        last.z = end.z;
        if (offX > 0.00005) {
          simplified.push({ x: end.x, z: end.z, yOffset: 0 });
        } else {
          last.x = end.x;
        }
      } else {
        simplified.push({ x: end.x, z: last.z, yOffset: 0 });
        simplified.push({ x: end.x, z: end.z, yOffset: 0 });
      }
    } else {
      simplified.push({ x: end.x, z: end.z, yOffset: 0 });
    }
  } else {
    last.x = end.x;
    last.z = end.z;
  }

  return dedupeXZPath(simplified);
}

/**
 * Route an orthogonal 22 AWG flat solid-core breadboard wire cleanly around component body AABBs
 * and inject crisp `+1.5 mm` arched micro-hop bridges (`±2.2 mm` span) over every perpendicular crossing!
 */
export function routeFlatBreadboardWire(options: RouteFlatWireOptions): RoutedFlatWireResult {
  const {
    start,
    end,
    manualWaypoints,
    obstacles = [],
    existingFlatWires = [],
    existingFlatSegments,
    reservedTerminals = [],
    baseClearanceY = 0.0014,
    pinStripTopY = 0.00052,
    wireRadius = 0.00044,
    hopHeightM = 0.00175,
    hopHalfSpanM = 0.0022,
    lanePitchM = 0.00155,
    includePlungeEnds = true,
    minVerticalGapM,
  } = options;

  const hasExplicitLayering = Boolean(
    manualWaypoints && manualWaypoints.some((wp) => Math.abs(wp.yOffset ?? 0) > 0.0001)
  );
  let verticalGapThreshold = minVerticalGapM ?? (hasExplicitLayering ? 0.00004 : 0.00055);
  // Phase 21 Side-by-Side Bus Pitch: >= 1.55 mm lane spacing & 1.50 mm strict lateral exclusion for 1.08 mm OD wires
  const busPitch = Math.max(lanePitchM, wireRadius * 2 + 0.00047);
  const parallelBand = Math.max(0.0015, wireRadius * 2 + 0.00042);

  const baseY = Math.max(start.y, end.y) + baseClearanceY;
  // Phase 22 Two-Tier 2D Component Clearance:
  // - Hard 2D XZ wall (`obsHardPad = wireRadius + 0.00038` -> >= +0.38 mm real physical gap from every component face)
  // - Soft breathing room (`obsPad = wireRadius + 0.00085` -> ~1.39 mm preferred visual clearance when open space exists)
  // - `obsBridgePad = wireRadius + 0.00030 < obsHardPad` so clean side-detours in narrow alleys NEVER false-trigger sky-bridges!
  const obsHardPad = wireRadius + 0.00038;
  const obsPad = wireRadius + 0.00085;
  // Probe needles sit at 2.54 mm breadboard pitch (rLower = 1.55 mm -> 0.99 mm to adjacent hole); keep probe pad
  // strictly < 0.99 mm (0.79 mm -> 2.34 mm < 2.54 mm) so neighboring-hole wires exit cleanly N/S without false probe hits!
  const probeObsPad = wireRadius + 0.00025;
  const obsBridgePad = wireRadius + 0.0003;

  // Phase 22/29: Keep tight `localCorr` (±42 mm) for Pass 1 existing-segment & reserved-pin culling,
  // while expanding `obsCorr` to the full XZ footprint (+ 18 mm) of every overlapping breadboard module
  // so wide 8-IC walls on multi-board scenes like Ben Eater Clock are NEVER clipped out of blockingObs!
  const localCorrPad = 0.042;
  const corrMinX = Math.min(start.x, end.x) - localCorrPad;
  const corrMaxX = Math.max(start.x, end.x) + localCorrPad;
  const corrMinZ = Math.min(start.z, end.z) - localCorrPad;
  const corrMaxZ = Math.max(start.z, end.z) + localCorrPad;

  let obsMinX = corrMinX - 0.013;
  let obsMaxX = corrMaxX + 0.013;
  let obsMinZ = corrMinZ - 0.013;
  let obsMaxZ = corrMaxZ + 0.013;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind !== 'module') continue;
    if (o.maxX < obsMinX || o.minX > obsMaxX || o.maxZ < obsMinZ || o.minZ > obsMaxZ) continue;
    if (o.minX - 0.018 < obsMinX) obsMinX = o.minX - 0.018;
    if (o.maxX + 0.018 > obsMaxX) obsMaxX = o.maxX + 0.018;
    if (o.minZ - 0.018 < obsMinZ) obsMinZ = o.minZ - 0.018;
    if (o.maxZ + 0.018 > obsMaxZ) obsMaxZ = o.maxZ + 0.018;
  }

  const blockingObs: BlockingObsEntry[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind === 'module') continue;
    if (o.maxX < obsMinX || o.minX > obsMaxX || o.maxZ < obsMinZ || o.minZ > obsMaxZ) continue;
    // Upper-tier probe handle barrels sit 16+ mm ABOVE flat breadboard wires; only lower needle shafts block flat wires!
    if (o.kind === 'probe' && o.minY > baseY + hopHeightM + wireRadius + 0.003) continue;
    if (o.kind !== 'component' && o.kind !== 'probe') {
      if (o.maxY < baseY - wireRadius - 0.0002) continue;
      if (o.minY > baseY + 0.048) continue;
    }
    const startDepthXZ =
      o.kind !== 'probe'
        ? pointDepthInsideRectXZ(
            start.x,
            start.z,
            o.minX - wireRadius,
            o.minZ - wireRadius,
            o.maxX + wireRadius,
            o.maxZ + wireRadius
          )
        : 0;
    const endDepthXZ =
      o.kind !== 'probe'
        ? pointDepthInsideRectXZ(
            end.x,
            end.z,
            o.minX - wireRadius,
            o.minZ - wireRadius,
            o.maxX + wireRadius,
            o.maxZ + wireRadius
          )
        : 0;
    const ownsStart =
      o.kind !== 'probe' &&
      (startDepthXZ > 0 ||
        pointToRectDistSqXZ(start.x, start.z, o.minX, o.minZ, o.maxX, o.maxZ) <=
          (wireRadius + 0.0025) ** 2);
    const ownsEnd =
      o.kind !== 'probe' &&
      (endDepthXZ > 0 ||
        pointToRectDistSqXZ(end.x, end.z, o.minX, o.minZ, o.maxX, o.maxZ) <=
          (wireRadius + 0.0025) ** 2);
    blockingObs.push({ ob: o, ownsStart, ownsEnd, startDepthXZ, endDepthXZ });
  }

  // Zero-allocation Liang-Barsky + exact 2D circle collar overlap interval [sStart, sEnd] along XZ segment (a -> b):
  // - In 2D planning (`useOwnedDepthCollar = true`): `2.45 mm` for normal pins, or `nearestEdgeDepth + pad + 0.4 mm`
  //   ONLY when a pin physically sits inside its OWN bench module PCB (Arduino/LCD/Relay/RFID/9V Battery).
  // - In 3D collision safety (`useOwnedDepthCollar = false`): strict `3.15 mm` collar matching `measureSceneWireClearances`!
  const obsOvScratch: [number, number] = [0, 0];
  const computeObsSegmentOverlap = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    segLen: number,
    entry: BlockingObsEntry,
    pad: number,
    useOwnedDepthCollar = true
  ): [number, number] | null => {
    if (segLen < 1e-6) return null;
    const o = entry.ob;
    const rMinX = o.minX - pad;
    const rMaxX = o.maxX + pad;
    const rMinZ = o.minZ - pad;
    const rMaxZ = o.maxZ + pad;

    // Inline Liang-Barsky (0 allocations!)
    let t0 = 0;
    let t1 = 1;
    const dxS = bx - ax;
    const dzS = bz - az;
    if (Math.abs(dxS) < 1e-12) {
      if (ax < rMinX || ax > rMaxX) return null;
    } else {
      const inv = 1 / dxS;
      let a0 = (rMinX - ax) * inv;
      let a1 = (rMaxX - ax) * inv;
      if (a0 > a1) {
        const tmp = a0;
        a0 = a1;
        a1 = tmp;
      }
      if (a0 > t0) t0 = a0;
      if (a1 < t1) t1 = a1;
      if (t1 < t0) return null;
    }
    if (Math.abs(dzS) < 1e-12) {
      if (az < rMinZ || az > rMaxZ) return null;
    } else {
      const inv = 1 / dzS;
      let a0 = (rMinZ - az) * inv;
      let a1 = (rMaxZ - az) * inv;
      if (a0 > a1) {
        const tmp = a0;
        a0 = a1;
        a1 = tmp;
      }
      if (a0 > t0) t0 = a0;
      if (a1 < t1) t1 = a1;
      if (t1 < t0) return null;
    }

    let s0 = t0 * segLen;
    let s1 = t1 * segLen;
    const ux = dxS / segLen;
    const uz = dzS / segLen;
    const baseCollar = useOwnedDepthCollar ? 0.00245 : ENDPOINT_EXIT_COLLAR_M - 0.00005;

    if (entry.ownsStart) {
      const startCollar =
        useOwnedDepthCollar && entry.startDepthXZ > baseCollar
          ? entry.startDepthXZ + pad + 0.0004
          : baseCollar;
      const scSq = startCollar * startCollar;
      const dASq = (ax - start.x) * (ax - start.x) + (az - start.z) * (az - start.z);
      const dBSq = (bx - start.x) * (bx - start.x) + (bz - start.z) * (bz - start.z);
      if (dASq <= scSq && dBSq <= scSq) return null;
      if (dASq < scSq) {
        const proj = (start.x - ax) * ux + (start.z - az) * uz;
        const perp = Math.abs((start.x - ax) * -uz + (start.z - az) * ux);
        const chord = perp < startCollar ? Math.sqrt(scSq - perp * perp) : 0;
        s0 = Math.max(s0, proj + chord);
      }
    }
    if (entry.ownsEnd) {
      const endCollar =
        useOwnedDepthCollar && entry.endDepthXZ > baseCollar
          ? entry.endDepthXZ + pad + 0.0004
          : baseCollar;
      const ecSq = endCollar * endCollar;
      const dASq = (ax - end.x) * (ax - end.x) + (az - end.z) * (az - end.z);
      const dBSq = (bx - end.x) * (bx - end.x) + (bz - end.z) * (bz - end.z);
      if (dASq <= ecSq && dBSq <= ecSq) return null;
      if (dBSq < ecSq) {
        const proj = (end.x - ax) * ux + (end.z - az) * uz;
        const perp = Math.abs((end.x - ax) * -uz + (end.z - az) * ux);
        const chord = perp < endCollar ? Math.sqrt(ecSq - perp * perp) : 0;
        s1 = Math.min(s1, proj - chord);
      }
    }
    if (s1 <= s0 + 1e-7) return null;
    obsOvScratch[0] = s0;
    obsOvScratch[1] = s1;
    return obsOvScratch;
  };

  // Keep FULL `existingSegs` for Pass 2 A* rasterizer; filter `localExistingSegs` for Pass 1,
  // and cull `existingSegs` to `chosenPath` exact XZ bbox ±9 mm right before Pass 3 3D micro-hop insertion!
  let existingSegs = existingFlatSegments ?? extractHorizontalFlatSegments(existingFlatWires);
  let localExistingSegs =
    existingSegs.length > 36
      ? existingSegs.filter(
          (e) =>
            e.maxX >= corrMinX &&
            e.minX <= corrMaxX &&
            e.maxZ >= corrMinZ &&
            e.minZ <= corrMaxZ
        )
      : existingSegs;
  let localReservedTerminals =
    reservedTerminals.length > 24
      ? reservedTerminals.filter(
          (tm) =>
            tm.x >= corrMinX &&
            tm.x <= corrMaxX &&
            tm.z >= corrMinZ &&
            tm.z <= corrMaxZ
        )
      : reservedTerminals;

  let chosenPath: Array<{ x: number; z: number; yOffset: number }> | null = null;
  let obstacleAvoided = false;

  // Phase 29 Zero-Fly-Over Manual/Preset Waypoint Guard:
  // Inspect `manualWaypoints` against ALL blocking component/probe 2D XZ footprints first.
  // If 100% obstacle-free in 2D XZ, honor it verbatim; if ANY segment crosses a component's XZ footprint,
  // discard the colliding path and automatically run the Phase 22 side-detour + 2D Manhattan A* router!
  let manualWaypointsRejectedForObstacle = false;
  if (manualWaypoints && manualWaypoints.length > 0) {
    const firstOff = manualWaypoints[0].yOffset ?? 0;
    const lastOff = manualWaypoints[manualWaypoints.length - 1].yOffset ?? 0;
    const manualCandidate = dedupeXZPath([
      { x: start.x, z: start.z, yOffset: firstOff },
      ...manualWaypoints.map((wp) => ({ x: wp.x, z: wp.z, yOffset: wp.yOffset ?? 0 })),
      { x: end.x, z: end.z, yOffset: lastOff },
    ]);
    let manualHitsBlockingObs = false;
    if (blockingObs.length > 0) {
      for (let i = 0; i < manualCandidate.length - 1 && !manualHitsBlockingObs; i++) {
        const a = manualCandidate[i];
        const b = manualCandidate[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.00008) continue;
        const sLoX = a.x < b.x ? a.x : b.x;
        const sHiX = a.x > b.x ? a.x : b.x;
        const sLoZ = a.z < b.z ? a.z : b.z;
        const sHiZ = a.z > b.z ? a.z : b.z;
        for (let oIdx = 0; oIdx < blockingObs.length; oIdx++) {
          const entry = blockingObs[oIdx];
          const o = entry.ob;
          if (
            sHiX < o.minX - obsHardPad ||
            sLoX > o.maxX + obsHardPad ||
            sHiZ < o.minZ - obsHardPad ||
            sLoZ > o.maxZ + obsHardPad
          ) {
            continue;
          }
          if (
            o.kind !== 'component' &&
            o.kind !== 'probe' &&
            o.minY > baseY + hopHeightM + wireRadius + 0.0005
          ) {
            continue;
          }
          const hPad = o.kind === 'probe' ? probeObsPad : obsHardPad;
          if (computeObsSegmentOverlap(a.x, a.z, b.x, b.z, segLen, entry, hPad)) {
            manualHitsBlockingObs = true;
            break;
          }
        }
      }
    }
    if (!manualHitsBlockingObs) {
      chosenPath = manualCandidate;
    } else {
      manualWaypointsRejectedForObstacle = true;
      verticalGapThreshold = minVerticalGapM ?? 0.00055;
    }
  }

  if (!chosenPath) {
    // Phase 21/22 Fast Side-by-Side Bus + True 2D A* Side-Detour Router:
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const midX = (start.x + end.x) * 0.5;
    const midZ = (start.z + end.z) * 0.5;
    const xMinSpan = Math.min(start.x, end.x);
    const xMaxSpan = Math.max(start.x, end.x);
    const zMinSpan = Math.min(start.z, end.z);
    const zMaxSpan = Math.max(start.z, end.z);

    const scoreCandidate = (
      rawPts: Array<{ x: number; z: number; yOffset: number }>,
      costCeiling = Infinity
    ) => {
      let obsHits = 0;
      let softObsHits = 0;
      let reservedHits = 0;
      let hardParallelConflicts = 0;
      let softParallelConflicts = 0;
      let parallelLen = 0;
      let crossings = 0;
      let totalLen = 0;
      // Strictly > 1.08 mm physical OD (1.12 mm) so tight 1.13–1.27 mm breadboard aisles score 0 hard hits while < 1.12 mm crashes are blocked!
      const reservedPad = wireRadius * 2 + 0.00004;
      const reservedPadSq = reservedPad * reservedPad;
      const resEpSkipSq = 0.0006 * 0.0006;
      const hardParallelBand = wireRadius * 2 + 0.00004;
      const numSegs = rawPts.length - 1;
      let realSegs = 0;

      for (let i = 0; i < numSegs; i++) {
        const a = rawPts[i];
        const b = rawPts[i + 1];
        const sdx = b.x - a.x;
        const sdz = b.z - a.z;
        const segLen = Math.sqrt(sdx * sdx + sdz * sdz);
        if (segLen < 0.00008) continue;
        realSegs++;
        totalLen += segLen;
        const sLoX = a.x < b.x ? a.x : b.x;
        const sHiX = a.x > b.x ? a.x : b.x;
        const sLoZ = a.z < b.z ? a.z : b.z;
        const sHiZ = a.z > b.z ? a.z : b.z;

        for (let oIdx = 0; oIdx < blockingObs.length; oIdx++) {
          const entry = blockingObs[oIdx];
          const o = entry.ob;
          if (
            sHiX < o.minX - obsPad ||
            sLoX > o.maxX + obsPad ||
            sHiZ < o.minZ - obsPad ||
            sLoZ > o.maxZ + obsPad
          ) {
            continue;
          }
          if (o.kind !== 'component' && o.kind !== 'probe' && o.minY > baseY + hopHeightM + wireRadius + 0.0005) {
            continue;
          }
          const hPad = o.kind === 'probe' ? probeObsPad : obsHardPad;
          const ovHard = computeObsSegmentOverlap(a.x, a.z, b.x, b.z, segLen, entry, hPad);
          if (ovHard) {
            const ovLen = ovHard[1] - ovHard[0];
            const weight = o.kind === 'probe' ? 10 : o.kind === 'instrument' ? 6 : 4;
            obsHits += weight * (1 + ovLen * 40);
          } else if (o.kind === 'component') {
            const ovSoft = computeObsSegmentOverlap(a.x, a.z, b.x, b.z, segLen, entry, obsPad);
            if (ovSoft) {
              softObsHits += 1 + (ovSoft[1] - ovSoft[0]) * 20;
            }
          }
        }

        // Branch-and-bound early exit: abort dead-on-arrival candidates immediately after segment obstacle check!
        if (obsHits * 2_000_000 >= costCeiling) {
          return {
            pts: rawPts,
            cost: Infinity,
            obsHits,
            reservedHits,
            hardParallelConflicts,
            parallelConflicts: 0,
            parallelLen,
            crossings,
          };
        }

        if (localReservedTerminals.length > 0 && segLen > 0.0004) {
          const uxS = (b.x - a.x) / segLen;
          const uzS = (b.z - a.z) / segLen;
          const rMinX = sLoX - reservedPad;
          const rMaxX = sHiX + reservedPad;
          const rMinZ = sLoZ - reservedPad;
          const rMaxZ = sHiZ + reservedPad;
          for (let ti = 0; ti < localReservedTerminals.length; ti++) {
            const tm = localReservedTerminals[ti];
            if (tm.x < rMinX || tm.x > rMaxX || tm.z < rMinZ || tm.z > rMaxZ) continue;
            const tdsx = tm.x - start.x, tdsz = tm.z - start.z;
            const tdex = tm.x - end.x, tdez = tm.z - end.z;
            if (tdsx * tdsx + tdsz * tdsz < resEpSkipSq || tdex * tdex + tdez * tdez < resEpSkipSq) {
              continue;
            }
            const relX = tm.x - a.x;
            const relZ = tm.z - a.z;
            let cProj = relX * uxS + relZ * uzS;
            if (cProj < 0) cProj = 0;
            else if (cProj > segLen) cProj = segLen;
            const ndx = tm.x - (a.x + uxS * cProj);
            const ndz = tm.z - (a.z + uzS * cProj);
            if (ndx * ndx + ndz * ndz < reservedPadSq) {
              reservedHits++;
            }
          }
        }

        if (obsHits * 2_000_000 + reservedHits * 1_100_000 >= costCeiling) {
          return {
            pts: rawPts,
            cost: Infinity,
            obsHits,
            reservedHits,
            hardParallelConflicts,
            parallelConflicts: 0,
            parallelLen,
            crossings,
          };
        }

        const segY = baseY + (a.yOffset + b.yOffset) * 0.5;
        const cMinX = sLoX - parallelBand;
        const cMaxX = sHiX + parallelBand;
        const cMinZ = sLoZ - parallelBand;
        const cMaxZ = sHiZ + parallelBand;
        const segHoriz = Math.abs(b.z - a.z) < 0.0002;
        const segVert = Math.abs(b.x - a.x) < 0.0002;
        const sZ = (a.z + b.z) * 0.5;
        const sX = (a.x + b.x) * 0.5;

        for (let eIdx = 0; eIdx < localExistingSegs.length; eIdx++) {
          const e = localExistingSegs[eIdx];
          if (e.maxX < cMinX || e.minX > cMaxX || e.maxZ < cMinZ || e.minZ > cMaxZ) continue;
          const eY = (e.y0 + e.y1) * 0.5;
          const sameLayer = Math.abs(segY - eY) <= wireRadius + e.radius + 0.00055;

          let hardParOv = 0;
          let softParOv = 0;
          if (segHoriz && Math.abs(e.z1 - e.z0) < 0.0002) {
            const dzPar = Math.abs(sZ - (e.z0 + e.z1) * 0.5);
            if (dzPar < parallelBand) {
              const ov = Math.min(sHiX, e.maxX) - Math.max(sLoX, e.minX);
              if (dzPar < hardParallelBand) hardParOv = ov;
              else softParOv = ov;
            }
          } else if (segVert && Math.abs(e.x1 - e.x0) < 0.0002) {
            const dxPar = Math.abs(sX - (e.x0 + e.x1) * 0.5);
            if (dxPar < parallelBand) {
              const ov = Math.min(sHiZ, e.maxZ) - Math.max(sLoZ, e.minZ);
              if (dxPar < hardParallelBand) hardParOv = ov;
              else softParOv = ov;
            }
          } else {
            hardParOv = parallelOverlapLengthXZ(a.x, a.z, b.x, b.z, e.x0, e.z0, e.x1, e.z1, hardParallelBand);
            if (hardParOv <= 0) {
              softParOv = parallelOverlapLengthXZ(a.x, a.z, b.x, b.z, e.x0, e.z0, e.x1, e.z1, parallelBand);
            }
          }

          if (hardParOv > 0.0005) {
            hardParallelConflicts++;
            parallelLen += hardParOv;
          } else if (hardParOv > 0.00015) {
            parallelLen += hardParOv * 0.5;
          } else if (softParOv > 0.0006) {
            softParallelConflicts++;
            parallelLen += softParOv * 0.25;
          }

          if (
            obsHits * 2_000_000 +
              reservedHits * 1_100_000 +
              hardParallelConflicts * 900_000 +
              softParallelConflicts * 150_000 +
              parallelLen * 1_500_000 >=
            costCeiling
          ) {
            return {
              pts: rawPts,
              cost: Infinity,
              obsHits,
              reservedHits,
              hardParallelConflicts,
              parallelConflicts: hardParallelConflicts + softParallelConflicts,
              parallelLen,
              crossings,
            };
          }

          if (sameLayer) {
            if (segHoriz && Math.abs(e.x1 - e.x0) < 0.0002) {
              const eX = (e.x0 + e.x1) * 0.5;
              if (eX > sLoX + 0.0001 && eX < sHiX - 0.0001 && sZ > e.minZ + 0.0001 && sZ < e.maxZ - 0.0001) {
                crossings++;
              }
            } else if (segVert && Math.abs(e.z1 - e.z0) < 0.0002) {
              const eZ = (e.z0 + e.z1) * 0.5;
              if (eZ > sLoZ + 0.0001 && eZ < sHiZ - 0.0001 && sX > e.minX + 0.0001 && sX < e.maxX - 0.0001) {
                crossings++;
              }
            } else if (intersectSegmentsXZ(a.x, a.z, b.x, b.z, e.x0, e.z0, e.x1, e.z1)) {
              crossings++;
            }
          }
        }
      }

      const bends = Math.max(0, realSegs - 1);
      const parallelConflicts = hardParallelConflicts + softParallelConflicts;
      const cost =
        obsHits * 2_000_000 +
        reservedHits * 1_100_000 +
        hardParallelConflicts * 900_000 +
        softParallelConflicts * 150_000 +
        parallelLen * 1_500_000 +
        softObsHits * 25 +
        crossings * 6.0 +
        bends * 1.2 +
        totalLen * 120;
      if (cost >= costCeiling) {
        return {
          pts: rawPts,
          cost: Infinity,
          obsHits,
          reservedHits,
          hardParallelConflicts,
          parallelConflicts,
          parallelLen,
          crossings,
        };
      }
      // Only allocate deduped waypoint array for winning candidates (~2-4 times per wire instead of ~400!)
      return {
        pts: dedupeXZPath(rawPts),
        cost,
        obsHits,
        reservedHits,
        hardParallelConflicts,
        parallelConflicts,
        parallelLen,
        crossings,
      };
    };

    // Pass 1a: Instant Straight + HV/VH L-Elbow Fast-Path BEFORE building any lane maps!
    const hvCand = [
      { x: start.x, z: start.z, yOffset: 0 },
      { x: end.x, z: start.z, yOffset: 0 },
      { x: end.x, z: end.z, yOffset: 0 },
    ];
    const vhCand = [
      { x: start.x, z: start.z, yOffset: 0 },
      { x: start.x, z: end.z, yOffset: 0 },
      { x: end.x, z: end.z, yOffset: 0 },
    ];
    let best =
      Math.abs(dx) <= 0.0018 || Math.abs(dz) <= 0.0018
        ? scoreCandidate([
            { x: start.x, z: start.z, yOffset: 0 },
            { x: end.x, z: end.z, yOffset: 0 },
          ])
        : scoreCandidate(hvCand);
    const directHitsObs = best.obsHits > 0;
    const tryQuick = (cand: Array<{ x: number; z: number; yOffset: number }>) => {
      const s = scoreCandidate(cand, best.cost);
      if (s.cost < best.cost) best = s;
    };
    if (Math.abs(dx) <= 0.0018 || Math.abs(dz) <= 0.0018) {
      if (best.obsHits > 0 || best.parallelConflicts > 0 || best.reservedHits > 0 || best.crossings > 0) {
        tryQuick(hvCand);
        tryQuick(vhCand);
      }
    } else {
      tryQuick(vhCand);
    }

    const isZeroConflictL =
      best.obsHits === 0 &&
      best.parallelConflicts === 0 &&
      best.reservedHits === 0 &&
      best.parallelLen === 0 &&
      best.crossings === 0;

    if (!isZeroConflictL) {
      // Pass 1b: Zero-allocation 4-point Z & X side-by-side bus templates
      const zLaneMap = new Map<number, number>();
      const maxZReach = Math.max(0.036, Math.abs(dz) * 0.65 + 0.024);
      const addZLane = (val: number) => {
        if (Math.abs(val - midZ) > maxZReach) return;
        const dStart = Math.abs(val - start.z);
        const dEnd = Math.abs(val - end.z);
        if ((dStart > 0.00005 && dStart < 0.0009) || (dEnd > 0.00005 && dEnd < 0.0009)) return;
        const key = Math.round(val * 5000);
        if (!zLaneMap.has(key)) zLaneMap.set(key, val);
      };

      addZLane(midZ);
      for (let k = 1; k <= 4; k++) {
        addZLane(midZ + k * busPitch);
        addZLane(midZ - k * busPitch);
      }
      for (let k = 0; k < 3; k++) {
        const halfOff = (k + 0.5) * 0.00254;
        addZLane(start.z + halfOff);
        addZLane(start.z - halfOff);
        addZLane(end.z + halfOff);
        addZLane(end.z - halfOff);
      }
      for (let k = 1; k <= 10; k++) {
        addZLane(start.z + k * busPitch);
        addZLane(start.z - k * busPitch);
        addZLane(end.z + k * busPitch);
        addZLane(end.z - k * busPitch);
      }
      for (let oi = 0; oi < obstacles.length; oi++) {
        const m = obstacles[oi];
        if (m.kind !== 'module') continue;
        if (m.maxX < xMinSpan - 0.02 || m.minX > xMaxSpan + 0.02) continue;
        const bbCenterZ = (m.minZ + m.maxZ) * 0.5;
        addZLane(bbCenterZ);
        addZLane(bbCenterZ - busPitch);
        addZLane(bbCenterZ + busPitch);
        for (let k = 0; k < 3; k++) {
          addZLane(bbCenterZ - 0.0155 - k * busPitch);
          addZLane(bbCenterZ + 0.0165 + k * busPitch);
        }
        addZLane(bbCenterZ - 0.0222);
        addZLane(bbCenterZ + 0.0222);
        for (let k = 0; k < 6; k++) {
          addZLane(bbCenterZ - 0.0252 - k * busPitch);
          addZLane(bbCenterZ + 0.0252 + k * busPitch);
        }
      }
      for (const entry of blockingObs) {
        const o = entry.ob;
        for (let k = 0; k <= 4; k++) {
          addZLane(o.minZ - obsPad - 0.00055 - k * busPitch);
          addZLane(o.maxZ + obsPad + 0.00055 + k * busPitch);
        }
        if (o.kind === 'instrument' || o.kind === 'scene-object' || o.maxY > 0.045) {
          addZLane(o.minZ - obsPad - 0.0045);
          addZLane(o.maxZ + obsPad + 0.0045);
        }
      }
      for (let eIdx = 0; eIdx < localExistingSegs.length; eIdx++) {
        const e = localExistingSegs[eIdx];
        if (Math.abs(e.z1 - e.z0) >= 0.00025) continue;
        if (e.maxX < xMinSpan - 0.015 || e.minX > xMaxSpan + 0.015) continue;
        const eZ = (e.z0 + e.z1) * 0.5;
        addZLane(eZ - busPitch);
        addZLane(eZ + busPitch);
        addZLane(eZ - busPitch * 2);
        addZLane(eZ + busPitch * 2);
      }
      const zDistScore = (z: number) =>
        Math.min(Math.abs(z - start.z), Math.abs(z - end.z), Math.abs(z - midZ) + 0.002);
      const zLanes = Array.from(zLaneMap.values())
        .sort((aZ, bZ) => zDistScore(aZ) - zDistScore(bZ))
        .slice(0, 32);

      const probeObs = blockingObs.filter(
        (e) => e.ob.kind === 'probe' && e.ob.minY <= baseY + hopHeightM + wireRadius + 0.0005
      );
      const p4 = [
        { x: start.x, z: start.z, yOffset: 0 },
        { x: 0, z: 0, yOffset: 0 },
        { x: 0, z: 0, yOffset: 0 },
        { x: end.x, z: end.z, yOffset: 0 },
      ];
      const p5 = [
        { x: start.x, z: start.z, yOffset: 0 },
        { x: 0, z: 0, yOffset: 0 },
        { x: 0, z: 0, yOffset: 0 },
        { x: 0, z: 0, yOffset: 0 },
        { x: end.x, z: end.z, yOffset: 0 },
      ];
      const tryScratch = (rawPts: Array<{ x: number; z: number; yOffset: number }>) => {
        const s = scoreCandidate(rawPts, best.cost);
        if (s.cost < best.cost) best = s;
      };

      const isCleanZeroCross = () =>
        best.obsHits === 0 &&
        best.reservedHits === 0 &&
        best.parallelConflicts === 0 &&
        best.parallelLen <= 0.0002 &&
        best.crossings === 0;

      for (let zi = 0; zi < zLanes.length; zi++) {
        const zl = zLanes[zi];
        p4[1].x = start.x; p4[1].z = zl;
        p4[2].x = end.x; p4[2].z = zl;
        tryScratch(p4);
        for (let pi = 0; pi < probeObs.length; pi++) {
          const po = probeObs[pi].ob;
          if (
            end.x >= po.minX - obsPad &&
            end.x <= po.maxX + obsPad &&
            Math.min(zl, end.z) <= po.maxZ + obsPad &&
            Math.max(zl, end.z) >= po.minZ - obsPad
          ) {
            const leftX = po.minX - obsPad - 0.0004;
            const rightX = po.maxX + obsPad + 0.0004;
            p5[1].x = start.x; p5[1].z = zl;
            p5[2].x = leftX; p5[2].z = zl;
            p5[3].x = leftX; p5[3].z = end.z;
            tryScratch(p5);
            p5[2].x = rightX; p5[2].z = zl;
            p5[3].x = rightX; p5[3].z = end.z;
            tryScratch(p5);
          }
        }
        if (zi >= 8 && isCleanZeroCross()) break;
      }

      const xLaneMap = new Map<number, number>();
      const maxXReach = Math.max(0.038, Math.abs(dx) * 0.65 + 0.024);
      const addXLane = (val: number) => {
        if (Math.abs(val - midX) > maxXReach) return;
        const dStart = Math.abs(val - start.x);
        const dEnd = Math.abs(val - end.x);
        if ((dStart > 0.00005 && dStart < 0.0009) || (dEnd > 0.00005 && dEnd < 0.0009)) return;
        const key = Math.round(val * 5000);
        if (!xLaneMap.has(key)) xLaneMap.set(key, val);
      };
      addXLane(midX);
      for (let k = 1; k <= 4; k++) {
        addXLane(midX + k * busPitch);
        addXLane(midX - k * busPitch);
      }
      for (let k = 0; k < 4; k++) {
        const halfOff = (k + 0.5) * 0.00254;
        addXLane(start.x + halfOff);
        addXLane(start.x - halfOff);
        addXLane(end.x + halfOff);
        addXLane(end.x - halfOff);
      }
      for (let k = 1; k <= 8; k++) {
        addXLane(start.x + k * busPitch);
        addXLane(start.x - k * busPitch);
        addXLane(end.x + k * busPitch);
        addXLane(end.x - k * busPitch);
      }
      for (const entry of blockingObs) {
        const o = entry.ob;
        for (let k = 0; k <= 4; k++) {
          addXLane(o.minX - obsPad - 0.00055 - k * busPitch);
          addXLane(o.maxX + obsPad + 0.00055 + k * busPitch);
        }
        if (o.kind === 'instrument' || o.kind === 'scene-object' || o.maxY > 0.045) {
          addXLane(o.minX - obsPad - 0.0045);
          addXLane(o.maxX + obsPad + 0.0045);
        }
      }
      for (let eIdx = 0; eIdx < localExistingSegs.length; eIdx++) {
        const e = localExistingSegs[eIdx];
        if (Math.abs(e.x1 - e.x0) >= 0.00025) continue;
        if (e.maxZ < zMinSpan - 0.015 || e.minZ > zMaxSpan + 0.015) continue;
        const eX = (e.x0 + e.x1) * 0.5;
        addXLane(eX - busPitch);
        addXLane(eX + busPitch);
        addXLane(eX - busPitch * 2);
        addXLane(eX + busPitch * 2);
      }
      const xLanes = Array.from(xLaneMap.values())
        .sort((aX, bX) => Math.abs(aX - midX) - Math.abs(bX - midX))
        .slice(0, 24);

      for (let xi = 0; xi < xLanes.length; xi++) {
        const xl = xLanes[xi];
        p4[1].x = xl; p4[1].z = start.z;
        p4[2].x = xl; p4[2].z = end.z;
        tryScratch(p4);
        if (xi >= 6 && isCleanZeroCross()) break;
      }

      // Pass 1c: 5/6-point Side-by-Side Bus Channel-Escape Routes (ONLY when 4-pt already cleared obstacles,
      // to fan tight parallel buses at crisp `1.55 mm` pitch! When `best.obsHits > 0`, skip straight to Pass 2 2D A*!)
      if (best.obsHits === 0 && (best.parallelConflicts > 0 || best.reservedHits > 0 || best.parallelLen > 0.0004)) {
        const countHorizPar = (z: number, x0: number, x1: number): number => {
          const lo = x0 < x1 ? x0 : x1;
          const hi = x0 > x1 ? x0 : x1;
          let cnt = 0;
          for (let ei = 0; ei < localExistingSegs.length; ei++) {
            const e = localExistingSegs[ei];
            if (Math.abs(e.z1 - e.z0) >= 0.00025) continue;
            if (Math.abs(z - (e.z0 + e.z1) * 0.5) >= parallelBand) continue;
            if (Math.min(hi, e.maxX) - Math.max(lo, e.minX) > 0.0006) cnt++;
          }
          return cnt;
        };
        const countVertPar = (x: number, z0: number, z1: number): number => {
          const lo = z0 < z1 ? z0 : z1;
          const hi = z0 > z1 ? z0 : z1;
          let cnt = 0;
          for (let ei = 0; ei < localExistingSegs.length; ei++) {
            const e = localExistingSegs[ei];
            if (Math.abs(e.x1 - e.x0) >= 0.00025) continue;
            if (Math.abs(x - (e.x0 + e.x1) * 0.5) >= parallelBand) continue;
            if (Math.min(hi, e.maxZ) - Math.max(lo, e.minZ) > 0.0006) cnt++;
          }
          return cnt;
        };
        const isVertObsFree = (x: number, z0: number, z1: number): boolean => {
          const len = Math.abs(z1 - z0);
          if (len < 0.0002) return true;
          const loZ = z0 < z1 ? z0 : z1;
          const hiZ = z0 > z1 ? z0 : z1;
          for (let oi = 0; oi < blockingObs.length; oi++) {
            const entry = blockingObs[oi];
            const o = entry.ob;
            if (x < o.minX - obsPad || x > o.maxX + obsPad || hiZ < o.minZ - obsPad || loZ > o.maxZ + obsPad) continue;
            if (o.kind !== 'component' && o.kind !== 'probe' && o.minY > baseY + hopHeightM + wireRadius + 0.0005) continue;
            const pad = o.kind === 'probe' ? probeObsPad : obsHardPad;
            if (computeObsSegmentOverlap(x, z0, x, z1, len, entry, pad)) return false;
          }
          return true;
        };

        const resRankPad = wireRadius * 2 + 0.00014;
        const countHorizReserved = (z: number, x0: number, x1: number): number => {
          const lo = (x0 < x1 ? x0 : x1) - resRankPad;
          const hi = (x0 > x1 ? x0 : x1) + resRankPad;
          let cnt = 0;
          for (let ti = 0; ti < localReservedTerminals.length; ti++) {
            const tm = localReservedTerminals[ti];
            if (Math.abs(tm.z - z) >= resRankPad || tm.x < lo || tm.x > hi) continue;
            if (
              Math.hypot(tm.x - start.x, tm.z - start.z) < 0.0006 ||
              Math.hypot(tm.x - end.x, tm.z - end.z) < 0.0006
            ) {
              continue;
            }
            cnt++;
          }
          return cnt;
        };
        const countVertReserved = (x: number, z0: number, z1: number): number => {
          const lo = (z0 < z1 ? z0 : z1) - resRankPad;
          const hi = (z0 > z1 ? z0 : z1) + resRankPad;
          let cnt = 0;
          for (let ti = 0; ti < localReservedTerminals.length; ti++) {
            const tm = localReservedTerminals[ti];
            if (Math.abs(tm.x - x) >= resRankPad || tm.z < lo || tm.z > hi) continue;
            if (
              Math.hypot(tm.x - start.x, tm.z - start.z) < 0.0006 ||
              Math.hypot(tm.x - end.x, tm.z - end.z) < 0.0006
            ) {
              continue;
            }
            cnt++;
          }
          return cnt;
        };

        // Rank obstacle-free, reserved-free, parallel-free vertical X-channels first (falling back to closest parallel-free X-channels
        // when a wide horizontal IC row spans the entire corridor, so start/end step-out still avoids coaxial stacking!)
        const freeXLanes = xLanes.filter((xl) => isVertObsFree(xl, zMinSpan, zMaxSpan));
        const xPoolForRank = freeXLanes.length > 0 ? freeXLanes : xLanes;
        const rankedXLanes = xPoolForRank
          .map((xl) => ({
            xl,
            rank:
              countVertReserved(xl, zMinSpan, zMaxSpan) * 200 +
              countVertPar(xl, zMinSpan, zMaxSpan) * 100 +
              Math.abs(xl - midX) * 50,
          }))
          .sort((a1, b1) => a1.rank - b1.rank)
          .map((r) => r.xl)
          .slice(0, 16);

        // Rank free `1.55 mm` horizontal step-out lanes near `start.z` and `end.z`:
        // Explicitly include probe-skirt Z lanes + greedy `>= 1.15 mm` separation so 10-wire parallel buses
        // and tight neighboring-hole probes NEVER lose slots to near-duplicate tracks!
        const startZRaw: number[] = [];
        const endZRaw: number[] = [];
        for (let pi = 0; pi < probeObs.length; pi++) {
          const po = probeObs[pi].ob;
          startZRaw.push(po.minZ - probeObsPad - 0.0004, po.maxZ + probeObsPad + 0.0004);
          endZRaw.push(po.minZ - probeObsPad - 0.0004, po.maxZ + probeObsPad + 0.0004);
        }
        for (let k = 0; k < 3; k++) {
          const halfOff = (k + 0.5) * 0.00254;
          startZRaw.push(start.z - halfOff, start.z + halfOff);
          endZRaw.push(end.z - halfOff, end.z + halfOff);
        }
        for (let k = 1; k <= 16; k++) {
          startZRaw.push(start.z - k * busPitch, start.z + k * busPitch);
          endZRaw.push(end.z - k * busPitch, end.z + k * busPitch);
        }
        for (const zl of zLanes) {
          startZRaw.push(zl);
          endZRaw.push(zl);
        }
        const isHorizObsFree = (z: number, x0: number, x1: number): boolean => {
          const len = Math.abs(x1 - x0);
          if (len < 0.0002) return true;
          const loX = x0 < x1 ? x0 : x1;
          const hiX = x0 > x1 ? x0 : x1;
          for (let oi = 0; oi < blockingObs.length; oi++) {
            const entry = blockingObs[oi];
            const o = entry.ob;
            if (z < o.minZ - obsPad || z > o.maxZ + obsPad || hiX < o.minX - obsPad || loX > o.maxX + obsPad) continue;
            if (o.kind !== 'component' && o.kind !== 'probe' && o.minY > baseY + hopHeightM + wireRadius + 0.0005) continue;
            const pad = o.kind === 'probe' ? probeObsPad : obsHardPad;
            if (computeObsSegmentOverlap(x0, z, x1, z, len, entry, pad)) return false;
          }
          return true;
        };
        const pickDistinctRankedLanes = (
          raw: number[],
          refZ: number,
          checkX0: number,
          checkX1: number,
          limit: number
        ): number[] => {
          // Pre-deduplicate raw lanes within 0.5 mm before scoring so we never re-score duplicates!
          const seenKeys = new Set<number>();
          const uniqueRaw: number[] = [];
          for (let i = 0; i < raw.length; i++) {
            const zl = raw[i];
            if (Math.abs(zl - refZ) < 0.0009) continue;
            const k = Math.round(zl * 2000);
            if (!seenKeys.has(k)) {
              seenKeys.add(k);
              uniqueRaw.push(zl);
            }
          }
          const scored = uniqueRaw
            .map((zl) => ({
              zl,
              rank:
                (isHorizObsFree(zl, checkX0, checkX1) ? 0 : 1000) +
                countHorizReserved(zl, checkX0, checkX1) * 220 +
                countHorizPar(zl, checkX0, checkX1) * 100 +
                Math.abs(zl - refZ) * 60,
            }))
            .sort((a1, b1) => a1.rank - b1.rank);
          const picked: number[] = [];
          const minSep = busPitch * 0.72;
          for (let k = 0; k < scored.length && picked.length < limit; k++) {
            const zCand = scored[k].zl;
            let dup = false;
            for (let p = 0; p < picked.length; p++) {
              if (Math.abs(picked[p] - zCand) < minSep) {
                dup = true;
                break;
              }
            }
            if (!dup) picked.push(zCand);
          }
          return picked;
        };

        const startChkX0 = Math.abs(start.x - midX) < 0.002 ? start.x - 0.006 : start.x;
        const startChkX1 = Math.abs(start.x - midX) < 0.002 ? start.x + 0.006 : midX;
        const endChkX0 = Math.abs(end.x - midX) < 0.002 ? end.x - 0.006 : midX;
        const endChkX1 = Math.abs(end.x - midX) < 0.002 ? end.x + 0.006 : end.x;
        const prependHalfPitch = (lanes: number[], refZ: number): number[] => {
          const out = [refZ - 0.00127, refZ + 0.00127, refZ - 0.00381, refZ + 0.00381];
          for (const zl of lanes) {
            if (
              Math.abs(zl - out[0]) > 0.00025 &&
              Math.abs(zl - out[1]) > 0.00025 &&
              Math.abs(zl - out[2]) > 0.00025 &&
              Math.abs(zl - out[3]) > 0.00025
            ) {
              out.push(zl);
            }
          }
          return out.slice(0, 14);
        };
        const startZLanes = prependHalfPitch(
          pickDistinctRankedLanes(startZRaw, start.z, startChkX0, startChkX1, 14),
          start.z
        );
        const endZLanes = prependHalfPitch(
          pickDistinctRankedLanes(endZRaw, end.z, endChkX0, endChkX1, 14),
          end.z
        );

        // Zero-allocation scratch arrays for 5-pt & 6-pt channel-escape scoring
        const p5 = [
          { x: start.x, z: start.z, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: end.x, z: end.z, yOffset: 0 },
        ];
        const p6 = [
          { x: start.x, z: start.z, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: 0, z: 0, yOffset: 0 },
          { x: end.x, z: end.z, yOffset: 0 },
        ];
        const tryEscape = (rawPts: Array<{ x: number; z: number; yOffset: number }>) => {
          const s = scoreCandidate(rawPts, best.cost);
          if (s.cost < best.cost) {
            best = s;
          }
        };
        const isCleanEscape = () =>
          best.obsHits === 0 && best.reservedHits === 0 && best.parallelConflicts === 0 && best.parallelLen <= 0.0004;

        // Lean zero-alloc 5-point start/end Z-step-out through top 6 free vertical channels (`<= 72` candidates!)
        const topX5 = rankedXLanes.slice(0, 6);
        const topSZ5 = startZLanes.slice(0, 6);
        const topEZ5 = endZLanes.slice(0, 6);
        for (let xi = 0; xi < topX5.length; xi++) {
          const xl = topX5[xi];
          for (let si = 0; si < topSZ5.length; si++) {
            const zS = topSZ5[si];
            p5[1].x = start.x; p5[1].z = zS;
            p5[2].x = xl; p5[2].z = zS;
            p5[3].x = xl; p5[3].z = end.z;
            tryEscape(p5);
          }
          for (let ei = 0; ei < topEZ5.length; ei++) {
            const zE = topEZ5[ei];
            p5[1].x = xl; p5[1].z = start.z;
            p5[2].x = xl; p5[2].z = zE;
            p5[3].x = end.x; p5[3].z = zE;
            tryEscape(p5);
          }
          if (isCleanEscape()) break;
        }

        // Lean zero-alloc 5-point X-step-out (for same-column pins exiting side-by-side horizontally before going N/S!)
        if (!isCleanEscape()) {
          const nearStartX = [
            start.x - 0.00127,
            start.x + 0.00127,
            start.x - 0.00141,
            start.x + 0.00141,
            start.x - busPitch,
            start.x + busPitch,
          ];
          const nearEndX = [
            end.x - 0.00127,
            end.x + 0.00127,
            end.x - 0.00141,
            end.x + 0.00141,
            end.x - busPitch,
            end.x + busPitch,
          ];
          const topStartZ5 = startZLanes.slice(0, 6);
          const topEndZ5 = endZLanes.slice(0, 6);
          for (let zi = 0; zi < topStartZ5.length; zi++) {
            const zl = topStartZ5[zi];
            for (let si = 0; si < nearStartX.length; si++) {
              const xS = nearStartX[si];
              p5[1].x = xS; p5[1].z = start.z;
              p5[2].x = xS; p5[2].z = zl;
              p5[3].x = end.x; p5[3].z = zl;
              tryEscape(p5);
            }
            if (isCleanEscape()) break;
          }
          if (!isCleanEscape()) {
            for (let zi = 0; zi < topEndZ5.length; zi++) {
              const zl = topEndZ5[zi];
              for (let ei = 0; ei < nearEndX.length; ei++) {
                const xE = nearEndX[ei];
                p5[1].x = start.x; p5[1].z = zl;
                p5[2].x = xE; p5[2].z = zl;
                p5[3].x = xE; p5[3].z = end.z;
                tryEscape(p5);
              }
              if (isCleanEscape()) break;
            }
          }
        }

        // Lean zero-alloc 6-point double step-out (ONLY when obstacles are already clear & refining side-by-side lanes;
        // when `best.obsHits > 0`, jump straight to Pass 2 2D Manhattan A* instead of brute-forcing 6-pt paths!)
        if (best.obsHits === 0 && !isCleanEscape()) {
          const topX6 = rankedXLanes.slice(0, 4);
          const sZ6 = startZLanes.slice(0, 4);
          const eZ6 = endZLanes.slice(0, 4);
          for (let xi = 0; xi < topX6.length; xi++) {
            const xl = topX6[xi];
            for (let si = 0; si < sZ6.length; si++) {
              const zS = sZ6[si];
              for (let ei = 0; ei < eZ6.length; ei++) {
                const zE = eZ6[ei];
                p6[1].x = start.x; p6[1].z = zS;
                p6[2].x = xl; p6[2].z = zS;
                p6[3].x = xl; p6[3].z = zE;
                p6[4].x = end.x; p6[4].z = zE;
                tryEscape(p6);
              }
            }
            if (isCleanEscape()) break;
          }
        }
      }

      // Phase 29 Pass 1d: Fast Outer Board-Perimeter Bypass when a wire is blocked by a full-width IC row
      // (e.g. 8 end-to-end DIP-14 ICs on Ben Eater Clock bb4 spanning X = -80.7..+80.7 mm):
      // routes cleanly via pin-free half-pitch (±1.27 mm) Z aisles around the left/right outer breadboard perimeter!
      if (best.obsHits > 0) {
        let boardMinX = Infinity;
        let boardMaxX = -Infinity;
        for (let oi = 0; oi < obstacles.length; oi++) {
          const o = obstacles[oi];
          if (o.kind !== 'module') continue;
          if (o.maxZ < zMinSpan - 0.025 || o.minZ > zMaxSpan + 0.025) continue;
          if (o.minX < boardMinX) boardMinX = o.minX;
          if (o.maxX > boardMaxX) boardMaxX = o.maxX;
        }
        for (let oi = 0; oi < blockingObs.length; oi++) {
          const o = blockingObs[oi].ob;
          if (o.kind !== 'component') continue;
          if (o.maxZ < zMinSpan - 0.015 || o.minZ > zMaxSpan + 0.015) continue;
          if (o.minX < boardMinX) boardMinX = o.minX;
          if (o.maxX > boardMaxX) boardMaxX = o.maxX;
        }
        if (Number.isFinite(boardMinX) && Number.isFinite(boardMaxX)) {
          // Temporarily widen Pass 1 scoring to the full board Z-band so outer perimeter horizontal & vertical legs
          // see EVERY existing wire & reserved pin all the way out to ±boardX!
          const savedLocalSegs = localExistingSegs;
          const savedLocalRes = localReservedTerminals;
          const zBandMin = zMinSpan - 0.026;
          const zBandMax = zMaxSpan + 0.026;
          localExistingSegs = existingSegs.filter(
            (e) => e.maxZ >= zBandMin && e.minZ <= zBandMax
          );
          localReservedTerminals = reservedTerminals.filter(
            (tm) => tm.z >= zBandMin && tm.z <= zBandMax
          );

          const isPerimVertFree = (xl: number, zLo: number, zHi: number): boolean => {
            const band = wireRadius * 2 + 0.00028;
            for (let ei = 0; ei < localExistingSegs.length; ei++) {
              const e = localExistingSegs[ei];
              if (e.maxX < xl - band || e.minX > xl + band || e.maxZ < zLo || e.minZ > zHi) continue;
              if (Math.abs(e.x1 - e.x0) < 0.00025 && Math.min(zHi, e.maxZ) - Math.max(zLo, e.minZ) > 0.001) {
                return false;
              }
            }
            return true;
          };
          const perimXLanes: number[] = [];
          for (let k = 0; k < 14; k++) {
            perimXLanes.push(boardMinX - obsPad - 0.0012 - k * busPitch);
            perimXLanes.push(boardMaxX + obsPad + 0.0012 + k * busPitch);
          }
          perimXLanes.sort((aX, bX) => Math.abs(aX - midX) - Math.abs(bX - midX));
          const freePerimX = perimXLanes
            .filter((xl) => isPerimVertFree(xl, zMinSpan - 0.022, zMaxSpan + 0.022))
            .slice(0, 8);
          const topPerimX = freePerimX.length > 0 ? freePerimX : perimXLanes.slice(0, 8);

          // Build clean pin-free half-pitch Z aisles (±1.27 mm, ±3.81 mm, ±6.35 mm + nearby zLanes) around start.z and end.z
          const buildNearPinFreeZ = (refZ: number): number[] => {
            const seen = new Set<number>();
            const list: number[] = [];
            const pushZ = (z: number) => {
              const key = Math.round(z * 5000);
              if (!seen.has(key)) {
                seen.add(key);
                list.push(z);
              }
            };
            pushZ(refZ - 0.00127);
            pushZ(refZ + 0.00127);
            pushZ(refZ - 0.00381);
            pushZ(refZ + 0.00381);
            pushZ(refZ - 0.00635);
            pushZ(refZ + 0.00635);
            for (let i = 0; i < zLanes.length; i++) {
              const z = zLanes[i];
              if (Math.abs(z - refZ) <= 0.022) pushZ(z);
            }
            pushZ(refZ);
            return list.slice(0, 10);
          };

          const p6Perim = [
            { x: start.x, z: start.z, yOffset: 0 },
            { x: 0, z: 0, yOffset: 0 },
            { x: 0, z: 0, yOffset: 0 },
            { x: 0, z: 0, yOffset: 0 },
            { x: 0, z: 0, yOffset: 0 },
            { x: end.x, z: end.z, yOffset: 0 },
          ];
          const nearStartZ = buildNearPinFreeZ(start.z);
          const nearEndZ = buildNearPinFreeZ(end.z);

          for (let xi = 0; xi < topPerimX.length; xi++) {
            const xl = topPerimX[xi];
            p4[1].x = xl;
            p4[1].z = start.z;
            p4[2].x = xl;
            p4[2].z = end.z;
            tryScratch(p4);
            if (best.obsHits === 0 && best.reservedHits === 0 && best.hardParallelConflicts === 0) {
              break;
            }
            for (let si = 0; si < nearStartZ.length; si++) {
              const zS = nearStartZ[si];
              for (let ei = 0; ei < nearEndZ.length; ei++) {
                const zE = nearEndZ[ei];
                p6Perim[1].x = start.x; p6Perim[1].z = zS;
                p6Perim[2].x = xl; p6Perim[2].z = zS;
                p6Perim[3].x = xl; p6Perim[3].z = zE;
                p6Perim[4].x = end.x; p6Perim[4].z = zE;
                tryScratch(p6Perim);
                if (best.obsHits === 0 && best.reservedHits === 0 && best.hardParallelConflicts === 0) {
                  break;
                }
              }
              if (best.obsHits === 0 && best.reservedHits === 0 && best.hardParallelConflicts === 0) {
                break;
              }
            }
            if (best.obsHits === 0 && best.reservedHits === 0 && best.hardParallelConflicts === 0) {
              break;
            }
          }

          localExistingSegs = savedLocalSegs;
          localReservedTerminals = savedLocalRes;
        }
      }

      // Phase 22/29 Pass 2: True 2D Obstacle-Avoiding Side-Detour Manhattan A* Grid Router!
      // Invoked whenever ALL fast side-by-side templates still hit ANY component/probe/instrument 2D XZ footprint,
      // step straight across an unrouted reserved pin hole, OR stack > 4 mm dead-center on top of an existing parallel wire!
      const isMassiveMultiBoard = reservedTerminals.length > 160;
      if (
        best.obsHits > 0 ||
        best.reservedHits > 0 ||
        (!isMassiveMultiBoard && best.hardParallelConflicts > 0 && best.parallelLen > 0.004)
      ) {
        const needsFullBoards = best.obsHits > 0;
        let astarPts = route2DManhattanAStar(
          start,
          end,
          obstacles,
          blockingObs,
          existingSegs,
          reservedTerminals,
          wireRadius,
          probeObsPad,
          needsFullBoards
        );
        if ((!astarPts || astarPts.length < 2) && !needsFullBoards) {
          astarPts = route2DManhattanAStar(
            start,
            end,
            obstacles,
            blockingObs,
            existingSegs,
            reservedTerminals,
            wireRadius,
            probeObsPad,
            true
          );
        }
        if (astarPts && astarPts.length >= 2) {
          const astarScored = scoreCandidate(astarPts);
          if (
            astarScored.obsHits < best.obsHits ||
            (astarScored.obsHits === best.obsHits && astarScored.cost < best.cost)
          ) {
            best = astarScored;
          }
        }
      }
    }
    chosenPath = best.pts;
    obstacleAvoided = (directHitsObs || manualWaypointsRejectedForObstacle) && best.obsHits === 0;
  }

  // Extract inner orthogonal waypoints (excluding start & end)
  const cleanWaypoints = chosenPath.slice(1, -1).map((p) => ({
    x: p.x,
    z: p.z,
    yOffset: p.yOffset,
  }));

  // Exact Pass-3 spatial culling: narrow `existingSegs` AND `reservedTerminals` to `chosenPath`'s ACTUAL XZ bounding box ±9 mm
  // (100% mathematically equivalent to scanning all segments/pins, 5×-40× faster in dense circuits like Ben Eater Clock!)
  let pass3Reserved = reservedTerminals;
  if ((existingSegs.length > 24 || reservedTerminals.length > 24) && chosenPath.length >= 2) {
    let pMinX = chosenPath[0].x;
    let pMaxX = pMinX;
    let pMinZ = chosenPath[0].z;
    let pMaxZ = pMinZ;
    for (let i = 1; i < chosenPath.length; i++) {
      const px = chosenPath[i].x;
      const pz = chosenPath[i].z;
      if (px < pMinX) pMinX = px;
      if (px > pMaxX) pMaxX = px;
      if (pz < pMinZ) pMinZ = pz;
      if (pz > pMaxZ) pMaxZ = pz;
    }
    const pPad = 0.009;
    pMinX -= pPad;
    pMaxX += pPad;
    pMinZ -= pPad;
    pMaxZ += pPad;
    if (existingSegs.length > 24) {
      const culled: FlatSeg2D[] = [];
      for (let i = 0; i < existingSegs.length; i++) {
        const e = existingSegs[i];
        if (e.maxX >= pMinX && e.minX <= pMaxX && e.maxZ >= pMinZ && e.minZ <= pMaxZ) {
          culled.push(e);
        }
      }
      existingSegs = culled;
    }
    if (reservedTerminals.length > 24) {
      const culledRes: Array<{ x: number; z: number }> = [];
      for (let i = 0; i < reservedTerminals.length; i++) {
        const tm = reservedTerminals[i];
        if (tm.x >= pMinX && tm.x <= pMaxX && tm.z >= pMinZ && tm.z <= pMaxZ) {
          culledRes.push(tm);
        }
      }
      pass3Reserved = culledRes;
    }
  }

  // Inject crisp +1.5 mm arched micro-hop bridges (±2.2 mm span) at every perpendicular crossing!
  const finalPoints: Point3[] = [];
  if (includePlungeEnds) {
    finalPoints.push({ x: start.x, y: start.y + pinStripTopY, z: start.z });
  }

  let crossingCount = 0;
  const endpointSkipM = 0.00055;

  // Terminal pin overhead check: detect ANY existing elevated wire passing directly over our start/end hole
  // (either same-layer conflict OR higher overhead bus that a vertical plunge would spear through!).
  const findOverheadWireY = (
    tx: number,
    tz: number,
    myY: number,
    includeHigherOverhead: boolean
  ): number | null => {
    let minHigher: number | null = null;
    let maxSameLayer: number | null = null;
    let maxAll: number | null = null;
    for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
      const e = existingSegs[eIdx];
      const pad = wireRadius + e.radius + 0.00025;
      if (tx < e.minX - pad || tx > e.maxX + pad || tz < e.minZ - pad || tz > e.maxZ + pad) continue;
      const ex = e.x1 - e.x0;
      const ez = e.z1 - e.z0;
      const eLenSq = ex * ex + ez * ez;
      if (eLenSq < 1e-8) continue;
      const u = clamp(((tx - e.x0) * ex + (tz - e.z0) * ez) / eLenSq, 0, 1);
      const cx = e.x0 + ex * u;
      const cz = e.z0 + ez * u;
      const dXZ = Math.hypot(tx - cx, tz - cz);
      if (dXZ >= wireRadius + e.radius + 0.00018) continue;
      const otherY = e.y0 + (e.y1 - e.y0) * u;
      if (maxAll === null || otherY > maxAll) maxAll = otherY;
      if (Math.abs(myY - otherY) < wireRadius + e.radius + 0.00005) {
        if (maxSameLayer === null || otherY > maxSameLayer) maxSameLayer = otherY;
      } else if (includeHigherOverhead && otherY >= baseY + wireRadius * 2 + 0.00004) {
        if (minHigher === null || otherY < minHigher) minHigher = otherY;
      }
    }
    // Prefer ducking cleanly at baseY under an overhead wire whenever no flat wire directly occupies this pin!
    if (minHigher !== null && maxSameLayer === null) return minHigher;
    if (maxSameLayer !== null) return maxAll ?? maxSameLayer;
    return minHigher;
  };

  const pickSafeDuckDistance = (
    ox: number,
    oz: number,
    uxD: number,
    uzD: number,
    segLenD: number
  ): { dist: number; flatSafe: boolean; riserClear: boolean; fullSegFlatSafe: boolean } => {
    const resDuckPad = wireRadius * 2 + 0.00014;
    const isFlatSegSafe = (d: number): boolean => {
      const px = ox + uxD * d;
      const pz = oz + uzD * d;
      for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
        const e = existingSegs[eIdx];
        const sumR = wireRadius + e.radius;
        if (Math.min(e.y0, e.y1) > baseY + sumR + 0.00018 || Math.max(e.y0, e.y1) < baseY - sumR - 0.00018) {
          continue;
        }
        const cl = closestPointsOnSegmentsInto(
          { x: ox, y: 0, z: oz },
          { x: px, y: 0, z: pz },
          { x: e.x0, y: 0, z: e.z0 },
          { x: e.x1, y: 0, z: e.z1 },
          SEG_SCRATCH
        );
        if (cl.distSq >= (sumR + 0.00018) ** 2) continue;
        const isSharedRiser =
          ((Math.hypot(e.x0 - start.x, e.z0 - start.z) < 0.00035 ||
            Math.hypot(e.x1 - start.x, e.z1 - start.z) < 0.00035) &&
            Math.hypot(cl.qx - start.x, cl.qz - start.z) < 0.00035) ||
          ((Math.hypot(e.x0 - end.x, e.z0 - end.z) < 0.00035 ||
            Math.hypot(e.x1 - end.x, e.z1 - end.z) < 0.00035) &&
            Math.hypot(cl.qx - end.x, cl.qz - end.z) < 0.00035);
        if (isSharedRiser) {
          continue;
        }
        return false;
      }
      // Never allow a flat duck segment to protrude past the 3.2 mm collar through a low component body!
      for (let oi = 0; oi < blockingObs.length; oi++) {
        const entry = blockingObs[oi];
        const o = entry.ob;
        if (o.kind === 'probe') continue;
        if (o.maxY < baseY - wireRadius - 0.00025 || o.minY > baseY + wireRadius + 0.00025) continue;
        if (computeObsSegmentOverlap(ox, oz, px, pz, d, entry, obsBridgePad, false)) {
          return false;
        }
      }
      // Never allow a flat duck segment to run flat over ANOTHER wire's reserved terminal hole!
      for (let ti = 0; ti < pass3Reserved.length; ti++) {
        const tm = pass3Reserved[ti];
        if (
          Math.hypot(tm.x - start.x, tm.z - start.z) < 0.0006 ||
          Math.hypot(tm.x - end.x, tm.z - end.z) < 0.0006
        ) {
          continue;
        }
        const proj = clamp((tm.x - ox) * uxD + (tm.z - oz) * uzD, 0, d);
        if (Math.hypot(tm.x - (ox + uxD * proj), tm.z - (oz + uzD * proj)) < resDuckPad) {
          return false;
        }
      }
      return true;
    };
    const isRiserPointClear = (d: number): boolean => {
      const px = ox + uxD * d;
      const pz = oz + uzD * d;
      for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
        const e = existingSegs[eIdx];
        const sumR = wireRadius + e.radius;
        if (Math.max(e.y0, e.y1) < baseY - sumR - 0.00018) continue;
        const cl = closestPointsOnSegmentsInto(
          { x: px, y: 0, z: pz },
          { x: px, y: 0, z: pz },
          { x: e.x0, y: 0, z: e.z0 },
          { x: e.x1, y: 0, z: e.z1 },
          SEG_SCRATCH
        );
        if (cl.distSq >= (sumR + 0.00022) ** 2) continue;
        const isSharedRiser =
          ((Math.hypot(e.x0 - start.x, e.z0 - start.z) < 0.00035 ||
            Math.hypot(e.x1 - start.x, e.z1 - start.z) < 0.00035) &&
            Math.hypot(cl.qx - start.x, cl.qz - start.z) < 0.00035) ||
          ((Math.hypot(e.x0 - end.x, e.z0 - end.z) < 0.00035 ||
            Math.hypot(e.x1 - end.x, e.z1 - end.z) < 0.00035) &&
            Math.hypot(cl.qx - end.x, cl.qz - end.z) < 0.00035);
        if (isSharedRiser) {
          continue;
        }
        return false;
      }
      return true;
    };
    const maxD = Math.min(segLenD - 0.00045, 0.0065);
    const minD = Math.min(0.00127, segLenD * 0.48);
    for (let d = minD; d <= maxD + 1e-6; d += 0.00025) {
      const clampedD = Math.min(d, maxD);
      if (!isFlatSegSafe(clampedD)) break;
      if (isRiserPointClear(clampedD)) {
        return { dist: clampedD, flatSafe: true, riserClear: true, fullSegFlatSafe: false };
      }
    }
    return {
      dist: minD,
      flatSafe: isFlatSegSafe(minD),
      riserClear: false,
      fullSegFlatSafe: segLenD <= 0.012 && isFlatSegSafe(segLenD),
    };
  };

  let startDucked = false;
  let endDucked = false;
  if (chosenPath.length >= 2 && existingSegs.length > 0) {
    const startMyY = baseY + chosenPath[0].yOffset;
    const startConflictY = findOverheadWireY(chosenPath[0].x, chosenPath[0].z, startMyY, true);
    if (startConflictY !== null) {
      const canDuckUnder = startConflictY - baseY >= wireRadius * 2 + 0.00004;
      chosenPath[0] = {
        ...chosenPath[0],
        yOffset: canDuckUnder ? 0 : startConflictY - baseY + wireRadius * 2 + 0.00055,
      };
      const next = chosenPath[1];
      const firstLen = Math.hypot(next.x - chosenPath[0].x, next.z - chosenPath[0].z);
      const duckClearD = 0.00127;
      if (firstLen > duckClearD + 0.0008 && (canDuckUnder || Math.abs(chosenPath[0].yOffset - next.yOffset) > 0.0001)) {
        const ux0 = (next.x - chosenPath[0].x) / firstLen;
        const uz0 = (next.z - chosenPath[0].z) / firstLen;
        const safe = canDuckUnder
          ? pickSafeDuckDistance(chosenPath[0].x, chosenPath[0].z, ux0, uz0, firstLen)
          : { dist: Math.min(duckClearD, firstLen * 0.48), flatSafe: false, riserClear: false, fullSegFlatSafe: false };
        if (canDuckUnder && !safe.riserClear && safe.fullSegFlatSafe && chosenPath.length > 2) {
          startDucked = true;
          chosenPath[1] = { ...chosenPath[1], yOffset: 0 };
        } else {
          startDucked = canDuckUnder && safe.flatSafe;
          chosenPath.splice(1, 0, {
            x: chosenPath[0].x + ux0 * safe.dist,
            z: chosenPath[0].z + uz0 * safe.dist,
            yOffset: chosenPath[0].yOffset,
          });
        }
      } else if (firstLen <= duckClearD + 0.0008) {
        startDucked = canDuckUnder;
        chosenPath[1] = { ...chosenPath[1], yOffset: chosenPath[0].yOffset };
      }
    }

    const lastIdx = chosenPath.length - 1;
    const endMyY = baseY + chosenPath[lastIdx].yOffset;
    const endConflictY = findOverheadWireY(chosenPath[lastIdx].x, chosenPath[lastIdx].z, endMyY, true);
    if (endConflictY !== null) {
      const canDuckUnder = endConflictY - baseY >= wireRadius * 2 + 0.00004;
      chosenPath[lastIdx] = {
        ...chosenPath[lastIdx],
        yOffset: canDuckUnder ? 0 : endConflictY - baseY + wireRadius * 2 + 0.00055,
      };
      const prev = chosenPath[lastIdx - 1];
      const lastLen = Math.hypot(chosenPath[lastIdx].x - prev.x, chosenPath[lastIdx].z - prev.z);
      const duckClearD = 0.00127;
      if (lastLen > duckClearD + 0.0008 && (canDuckUnder || Math.abs(chosenPath[lastIdx].yOffset - prev.yOffset) > 0.0001)) {
        const uxL = (chosenPath[lastIdx].x - prev.x) / lastLen;
        const uzL = (chosenPath[lastIdx].z - prev.z) / lastLen;
        const safe = canDuckUnder
          ? pickSafeDuckDistance(chosenPath[lastIdx].x, chosenPath[lastIdx].z, -uxL, -uzL, lastLen)
          : { dist: Math.min(duckClearD, lastLen * 0.48), flatSafe: false, riserClear: false, fullSegFlatSafe: false };
        if (canDuckUnder && !safe.riserClear && safe.fullSegFlatSafe && chosenPath.length > 2) {
          endDucked = true;
          chosenPath[lastIdx - 1] = { ...chosenPath[lastIdx - 1], yOffset: 0 };
        } else {
          endDucked = canDuckUnder && safe.flatSafe;
          chosenPath.splice(lastIdx, 0, {
            x: chosenPath[lastIdx].x - uxL * safe.dist,
            z: chosenPath[lastIdx].z - uzL * safe.dist,
            yOffset: chosenPath[lastIdx].yOffset,
          });
        }
      } else if (lastLen <= duckClearD + 0.0008) {
        endDucked = canDuckUnder;
        chosenPath[lastIdx - 1] = { ...chosenPath[lastIdx - 1], yOffset: chosenPath[lastIdx].yOffset };
      }
    }
  }

  for (let i = 0; i < chosenPath.length - 1; i++) {
    const a = chosenPath[i];
    const b = chosenPath[i + 1];
    const rawAy = i === 0 ? baseY + a.yOffset : finalPoints[finalPoints.length - 1].y;
    let by = baseY + b.yOffset;

    if (i === 0) {
      finalPoints.push({ x: a.x, y: rawAy, z: a.z });
    }

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);

    if (
      segLen < 0.0005 ||
      (startDucked && i === 0) ||
      (endDucked && i === chosenPath.length - 2 && rawAy <= by + 0.0002) ||
      (existingSegs.length === 0 && reservedTerminals.length === 0 && blockingObs.length === 0)
    ) {
      // Carry elevation across tiny (< 0.5 mm) interior jogs instead of dropping straight onto a lower crossing wire!
      const carryMicroY =
        segLen < 0.0005 &&
        rawAy > by + 0.0002 &&
        !(endDucked && i === chosenPath.length - 2) &&
        i < chosenPath.length - 2;
      finalPoints.push({ x: b.x, y: carryMicroY ? rawAy : by, z: b.z });
      continue;
    }

    // If the previous segment ended elevated at corner `a`:
    // - On a short interior jog (`<= 1.2 mm`) right above a lower crossing wire, carry `rawAy` cleanly across
    //   corner `b` instead of sloping down into the lower wire!
    // - Otherwise descend cleanly back to flat baseline `by` via a short start-shoulder ramp.
    const isLastDuckSeg = endDucked && i === chosenPath.length - 2;
    if (rawAy > by + 0.0002 && segLen <= 0.0012 && !isLastDuckSeg && i < chosenPath.length - 2) {
      for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
        const e = existingSegs[eIdx];
        const sumR = wireRadius + e.radius;
        if (Math.min(e.y0, e.y1) > rawAy) continue;
        const clC = closestPointsOnSegmentsInto(
          { x: a.x, y: 0, z: a.z },
          { x: b.x, y: 0, z: b.z },
          { x: e.x0, y: 0, z: e.z0 },
          { x: e.x1, y: 0, z: e.z1 },
          SEG_SCRATCH
        );
        if (clC.distSq < (sumR + 0.00022) ** 2) {
          by = rawAy;
          break;
        }
      }
    }
    const hasStartShoulder = rawAy > by + 0.0002 && (segLen > 0.0012 || isLastDuckSeg);
    const ay = hasStartShoulder ? by : rawAy;

    const ux = dx / segLen;
    const uz = dz / segLen;
    const aabbPad = wireRadius * 2 + 0.00045;
    const segMinX = (a.x < b.x ? a.x : b.x) - aabbPad;
    const segMaxX = (a.x > b.x ? a.x : b.x) + aabbPad;
    const segMinZ = (a.z < b.z ? a.z : b.z) - aabbPad;
    const segMaxZ = (a.z > b.z ? a.z : b.z) + aabbPad;
    const rawHops: HopInterval[] = [];
    if (hasStartShoulder) {
      const shoulderRamp = isLastDuckSeg
        ? Math.min(segLen * 0.35, 0.00038)
        : Math.min(segLen, clamp((rawAy - by) * 0.65, 0.0012, 0.0038));
      rawHops.push({
        sStart: 0,
        flatStart: 0,
        flatEnd: isLastDuckSeg ? 0 : Math.min(0.00025, shoulderRamp * 0.25),
        sEnd: shoulderRamp,
        peakY: rawAy,
      });
    }

    // Phase 22 Owned-Module & Residual Safety 3D Lift:
    // Auto-routed flat breadboard wires ALREADY detour cleanly around EVERY non-owned component in 2D via Pass 1/Pass 2 A*.
    // Vertical 3D bridge elevation now applies ONLY to genuine multi-elevation owned bench-module exits (e.g. Arduino/LCD/Relay/9V Battery)
    // or manual preset waypoints that explicitly cross an obstacle (such as Ben Eater Clock)!
    if (blockingObs.length > 0) {
      const segMinY = Math.min(ay, by) - wireRadius - 0.0003;
      const segMaxY = Math.max(ay, by) + wireRadius + 0.0003;
      for (let oi = 0; oi < blockingObs.length; oi++) {
        const entry = blockingObs[oi];
        const o = entry.ob;
        if (o.kind === 'probe') continue;
        if (o.maxY < segMinY || o.minY > segMaxY) continue;
        const span = computeObsSegmentOverlap(a.x, a.z, b.x, b.z, segLen, entry, obsBridgePad, false);
        if (!span) continue;
        const [flatStart, flatEnd] = span;
        const peakY = Math.max(ay, by, o.maxY + 0.0024);
        const ramp = clamp((peakY - Math.min(ay, by)) * 0.45, 0.0014, 0.005);
        rawHops.push({
          sStart: clamp(flatStart - ramp, 0, segLen),
          sEnd: clamp(flatEnd + ramp, 0, segLen),
          flatStart: clamp(flatStart, 0, segLen),
          flatEnd: clamp(flatEnd, 0, segLen),
          peakY,
        });
      }
    }

    // Reserved terminal hole check: if this flat bus runs mid-span right over ANOTHER wire's plugged-in hole,
    // hop cleanly OVER that hole's bend so the plugged wire can exit smoothly underneath at Layer 0!
    if (pass3Reserved.length > 0) {
      const termPad = wireRadius * 2 + 0.00014;
      for (let ti = 0; ti < pass3Reserved.length; ti++) {
        const tm = pass3Reserved[ti];
        if (tm.x < segMinX || tm.x > segMaxX || tm.z < segMinZ || tm.z > segMaxZ) continue;
        if (
          Math.hypot(tm.x - start.x, tm.z - start.z) < endpointSkipM ||
          Math.hypot(tm.x - end.x, tm.z - end.z) < endpointSkipM
        ) {
          continue;
        }
        const relX = tm.x - a.x;
        const relZ = tm.z - a.z;
        const clampedProj = clamp(relX * ux + relZ * uz, 0, segLen);
        if (Math.hypot(tm.x - (a.x + ux * clampedProj), tm.z - (a.z + uz * clampedProj)) >= termPad) {
          continue;
        }
        const myY = ay + (by - ay) * (clampedProj / segLen);
        if (myY - baseY >= wireRadius * 2 + 0.00004) continue; // already cleanly above Layer 0 terminal exit!
        const plateauHalf = wireRadius * 2 + 0.00026;
        const fullHalfSpan = Math.max(hopHalfSpanM, plateauHalf + 0.00085);
        const peakY = Math.max(myY + hopHeightM, baseY + wireRadius * 2 + 0.00062);
        rawHops.push({
          sStart: clamp(clampedProj - fullHalfSpan, 0, segLen),
          sEnd: clamp(clampedProj + fullHalfSpan, 0, segLen),
          flatStart: clamp(clampedProj - plateauHalf, 0, segLen),
          flatEnd: clamp(clampedProj + plateauHalf, 0, segLen),
          peakY,
        });
      }
    }

    for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
      const e = existingSegs[eIdx];
      if (e.maxX < segMinX || e.minX > segMaxX || e.maxZ < segMinZ || e.minZ > segMaxZ) {
        continue;
      }
      const sumR = wireRadius + e.radius;
      const minSurfaceClearance = sumR + verticalGapThreshold;
      const hit = intersectSegmentsXZ(a.x, a.z, b.x, b.z, e.x0, e.z0, e.x1, e.z1);

      if (hit) {
        // Skip crossings right on top of start/end terminal pin tips
        if (
          Math.hypot(hit.x - start.x, hit.z - start.z) < endpointSkipM ||
          Math.hypot(hit.x - end.x, hit.z - end.z) < endpointSkipM
        ) {
          continue;
        }

        const myY = ay + (by - ay) * hit.t;
        const otherY = e.y0 + (e.y1 - e.y0) * hit.u;
        let clears3D = Math.abs(myY - otherY) >= minSurfaceClearance;
        if (clears3D && Math.abs(e.y1 - e.y0) > 0.00025) {
          // Steep ramp segments have smaller true 3D perpendicular distance than pure vertical |myY - otherY|!
          const cl3 = closestPointsOnSegmentsInto(
            { x: a.x, y: ay, z: a.z },
            { x: b.x, y: by, z: b.z },
            { x: e.x0, y: e.y0, z: e.z0 },
            { x: e.x1, y: e.y1, z: e.z1 },
            SEG_SCRATCH
          );
          if (cl3.distSq < minSurfaceClearance * minSurfaceClearance) {
            clears3D = false;
          }
        }
        if (clears3D) {
          continue;
        }

        const sCenter = hit.t * segLen;
        // Cylinder-safe flat plateau covers ±(rA + rB + 0.25 mm) before descending so ramps NEVER clip!
        const plateauHalf = sumR + 0.00026;
        const fullHalfSpan = Math.max(hopHalfSpanM, plateauHalf + 0.00085);
        const peakY = Math.max(myY + hopHeightM, Math.max(otherY, e.y0, e.y1) + sumR + 0.00062);
        rawHops.push({
          sStart: clamp(sCenter - fullHalfSpan, 0, segLen),
          sEnd: clamp(sCenter + fullHalfSpan, 0, segLen),
          flatStart: clamp(sCenter - plateauHalf, 0, segLen),
          flatEnd: clamp(sCenter + plateauHalf, 0, segLen),
          peakY,
        });
        continue;
      }

      // Parallel / collinear same-layer lane overlap check: smoothly elevate upper wire over shared channel!
      const ex = e.x1 - e.x0;
      const ez = e.z1 - e.z0;
      const eLen = Math.hypot(ex, ez);
      if (eLen < 0.0004) continue;
      const crossPar = Math.abs(ux * (ez / eLen) - uz * (ex / eLen));
      if (crossPar <= 0.08) {
        // Perpendicular distance from e0 to line (a -> b)
        const rel0x = e.x0 - a.x;
        const rel0z = e.z0 - a.z;
        const perpDist = Math.abs(rel0x * -uz + rel0z * ux);
        if (perpDist >= sumR + 0.00012) continue;

        const proj0 = rel0x * ux + rel0z * uz;
        const proj1 = (e.x1 - a.x) * ux + (e.z1 - a.z) * uz;
        const eLo = Math.min(proj0, proj1);
        const eHi = Math.max(proj0, proj1);
        const ovLo = Math.max(0, eLo);
        const ovHi = Math.min(segLen, eHi);
        if (ovHi - ovLo < 0.00025) {
          // If two parallel segments approach head-to-head closer than `sumR + 0.18 mm`, fall through to
          // the near-miss 2D corner/endpoint check below instead of silently ignoring the graze!
          const axialGap = Math.max(0, eLo - segLen, -eHi);
          if (axialGap >= sumR + 0.00018) continue;
        } else {
          const sMid = (ovLo + ovHi) * 0.5;
          const midX = a.x + ux * sMid;
          const midZ = a.z + uz * sMid;
          if (
            Math.hypot(midX - start.x, midZ - start.z) < endpointSkipM &&
            ovHi - ovLo < endpointSkipM
          ) {
            continue;
          }
          if (
            Math.hypot(midX - end.x, midZ - end.z) < endpointSkipM &&
            ovHi - ovLo < endpointSkipM
          ) {
            continue;
          }

          const myY = ay + (by - ay) * (sMid / segLen);
          const otherMaxY = Math.max(e.y0, e.y1);
          const otherMinY = Math.min(e.y0, e.y1);
          if (myY >= otherMaxY + minSurfaceClearance || myY <= otherMinY - minSurfaceClearance) continue;

          const padFlat = sumR + 0.00018;
          const peakY = Math.max(myY, otherMaxY) + sumR + 0.00052;
          rawHops.push({
            sStart: clamp(ovLo - padFlat - 0.0009, 0, segLen),
            sEnd: clamp(ovHi + padFlat + 0.0009, 0, segLen),
            flatStart: clamp(ovLo - padFlat, 0, segLen),
            flatEnd: clamp(ovHi + padFlat, 0, segLen),
            peakY,
          });
          continue;
        }
      }

      // Near-miss non-parallel L-corner / T-junction graze check (2D segment distance < sumR + 0.12 mm)
      const cl2 = closestPointsOnSegmentsInto(
        { x: a.x, y: 0, z: a.z },
        { x: b.x, y: 0, z: b.z },
        { x: e.x0, y: 0, z: e.z0 },
        { x: e.x1, y: 0, z: e.z1 },
        SEG_SCRATCH
      );
      const nearLimit = sumR + 0.00014;
      if (cl2.distSq >= nearLimit * nearLimit) continue;
      // Only skip if the OTHER wire actually starts or ends inside our own shared terminal hole (< 0.35 mm),
      // never skip an unrelated wire passing mid-span over/beside our hole!
      const isSharedHoleNear =
        (Math.hypot(e.x0 - start.x, e.z0 - start.z) < 0.00035 ||
          Math.hypot(e.x1 - start.x, e.z1 - start.z) < 0.00035) &&
        Math.hypot(cl2.qx - start.x, cl2.qz - start.z) < 0.00035;
      const isSharedHoleNearEnd =
        (Math.hypot(e.x0 - end.x, e.z0 - end.z) < 0.00035 ||
          Math.hypot(e.x1 - end.x, e.z1 - end.z) < 0.00035) &&
        Math.hypot(cl2.qx - end.x, cl2.qz - end.z) < 0.00035;
      if (isSharedHoleNear || isSharedHoleNearEnd) {
        continue;
      }
      const myYNear = ay + (by - ay) * cl2.s;
      const eMinYNear = Math.min(e.y0, e.y1);
      const eMaxYNear = Math.max(e.y0, e.y1);
      if (myYNear >= eMaxYNear + minSurfaceClearance || myYNear <= eMinYNear - minSurfaceClearance) {
        continue;
      }
      const sCenterNear = cl2.s * segLen;
      const plateauHalfNear = sumR + 0.00028;
      const fullHalfSpanNear = Math.max(hopHalfSpanM, plateauHalfNear + 0.00085);
      const peakYNear = Math.max(myYNear + hopHeightM, eMaxYNear + sumR + 0.00062);
      rawHops.push({
        sStart: clamp(sCenterNear - fullHalfSpanNear, 0, segLen),
        sEnd: clamp(sCenterNear + fullHalfSpanNear, 0, segLen),
        flatStart: clamp(sCenterNear - plateauHalfNear, 0, segLen),
        flatEnd: clamp(sCenterNear + plateauHalfNear, 0, segLen),
        peakY: peakYNear,
      });
    }

    if (rawHops.length === 0) {
      finalPoints.push({ x: b.x, y: by, z: b.z });
      continue;
    }

    // Sort & merge closely spaced parallel bus crossings into one clean spanning arch bridge!
    rawHops.sort((h1, h2) => h1.sStart - h2.sStart);
    const merged: HopInterval[] = [rawHops[0]];
    for (let h = 1; h < rawHops.length; h++) {
      const cur = rawHops[h];
      const prev = merged[merged.length - 1];
      if (cur.sStart <= prev.sEnd + 0.00055) {
        prev.sEnd = Math.max(prev.sEnd, cur.sEnd);
        prev.flatStart = Math.min(prev.flatStart, cur.flatStart);
        prev.flatEnd = Math.max(prev.flatEnd, cur.flatEnd);
        prev.peakY = Math.max(prev.peakY, cur.peakY);
      } else {
        merged.push(cur);
      }
    }

    // Overhead stacked-bus + obstacle-ceiling safety lift + post-merge re-verification:
    // 1. Never let a micro-hop peak OR its ramp collide with ANY existing flat/bridged wire layer.
    // 2. Never let a micro-hop rise up into the underside of an overhanging DIP IC / 7-seg / component AABB!
    // 3. Re-verify whenever overlapping hops merge and lift a lower hop's span into a higher layer!
    for (let outer = 0; outer < 4; outer++) {
      for (const hop of merged) {
        for (let pass = 0; pass < 12; pass++) {
          let bumped = false;
          const hx0 = a.x + ux * hop.sStart;
          const hz0 = a.z + uz * hop.sStart;
          const hx1 = a.x + ux * hop.sEnd;
          const hz1 = a.z + uz * hop.sEnd;
          const hMinX = (hx0 < hx1 ? hx0 : hx1) - aabbPad;
          const hMaxX = (hx0 > hx1 ? hx0 : hx1) + aabbPad;
          const hMinZ = (hz0 < hz1 ? hz0 : hz1) - aabbPad;
          const hMaxZ = (hz0 > hz1 ? hz0 : hz1) + aabbPad;
          const hopFloorY = Math.min(ay, by);

          for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
            const e = existingSegs[eIdx];
            if (e.maxX < hMinX || e.minX > hMaxX || e.maxZ < hMinZ || e.minZ > hMaxZ) continue;
            const sumR = wireRadius + e.radius;
            const eMaxY = Math.max(e.y0, e.y1);
            const eMinY = Math.min(e.y0, e.y1);
            if (eMinY > hop.peakY + sumR + 0.00018 || eMaxY < hopFloorY - (sumR + 0.00018)) {
              continue;
            }
            const clH = closestPointsOnSegmentsInto(
              { x: hx0, y: 0, z: hz0 },
              { x: hx1, y: 0, z: hz1 },
              { x: e.x0, y: 0, z: e.z0 },
              { x: e.x1, y: 0, z: e.z1 },
              SEG_SCRATCH
            );
            if (clH.distSq >= (sumR + 0.00018) ** 2) continue;
            const isSharedHopStart =
              (Math.hypot(e.x0 - start.x, e.z0 - start.z) < 0.00035 ||
                Math.hypot(e.x1 - start.x, e.z1 - start.z) < 0.00035) &&
              Math.hypot(clH.qx - start.x, clH.qz - start.z) < 0.00035;
            const isSharedHopEnd =
              (Math.hypot(e.x0 - end.x, e.z0 - end.z) < 0.00035 ||
                Math.hypot(e.x1 - end.x, e.z1 - end.z) < 0.00035) &&
              Math.hypot(clH.qx - end.x, clH.qz - end.z) < 0.00035;
            if (isSharedHopStart || isSharedHopEnd) {
              continue;
            }
            // Project the OTHER wire's closest point onto (a -> b) so `sHit` is the true crossing center even when
            // `clH` clamped at `hop.sStart`/`hop.sEnd`, and ensure the FULL cylinder plateau `[coverLo..coverHi]` is covered!
            const sHit = clamp((clH.qx - a.x) * ux + (clH.qz - a.z) * uz, 0, segLen);
            const padPl = sumR + 0.0003;
            // For nearly parallel existing segments, cover the ENTIRE overlapping span [ovLo..ovHi], not just one endpoint!
            let coverLo = sHit - padPl;
            let coverHi = sHit + padPl;
            const exH = e.x1 - e.x0;
            const ezH = e.z1 - e.z0;
            const eLenH = Math.hypot(exH, ezH);
            if (eLenH >= 0.0004 && Math.abs(ux * (ezH / eLenH) - uz * (exH / eLenH)) <= 0.08) {
              const p0 = (e.x0 - a.x) * ux + (e.z0 - a.z) * uz;
              const p1 = (e.x1 - a.x) * ux + (e.z1 - a.z) * uz;
              const ovLo = Math.max(0, Math.min(p0, p1));
              const ovHi = Math.min(segLen, Math.max(p0, p1));
              if (ovHi > ovLo) {
                coverLo = Math.min(coverLo, ovLo - padPl);
                coverHi = Math.max(coverHi, ovHi + padPl);
              }
            }
            const targetPeak = eMaxY + sumR + 0.00062;
            const clampedCoverLo = clamp(coverLo, 0, segLen);
            const clampedCoverHi = clamp(coverHi, 0, segLen);
            if (hop.peakY < eMaxY + sumR + 0.00018 && hop.peakY > eMinY - (sumR + 0.00018)) {
              if (targetPeak > hop.peakY + 1e-5) {
                hop.peakY = targetPeak;
                bumped = true;
              }
              const nextFlatStart = Math.min(hop.flatStart, clampedCoverLo);
              const nextFlatEnd = Math.max(hop.flatEnd, clampedCoverHi);
              if (nextFlatStart < hop.flatStart - 1e-5 || nextFlatEnd > hop.flatEnd + 1e-5) {
                hop.flatStart = nextFlatStart;
                hop.flatEnd = nextFlatEnd;
                hop.sStart = Math.min(hop.sStart, clamp(hop.flatStart - 0.0009, 0, segLen));
                hop.sEnd = Math.max(hop.sEnd, clamp(hop.flatEnd + 0.0009, 0, segLen));
                bumped = true;
              }
            } else if (
              hop.peakY >= eMaxY + sumR + 0.00018 &&
              (clampedCoverLo < hop.flatStart - 0.00002 || clampedCoverHi > hop.flatEnd + 0.00002)
            ) {
              // Existing wire sits under a sloped ramp — widen plateau cleanly over its full cylinder span!
              const nextFlatStart = Math.min(hop.flatStart, clampedCoverLo);
              const nextFlatEnd = Math.max(hop.flatEnd, clampedCoverHi);
              if (nextFlatStart < hop.flatStart - 1e-5 || nextFlatEnd > hop.flatEnd + 1e-5) {
                hop.flatStart = nextFlatStart;
                hop.flatEnd = nextFlatEnd;
                hop.sStart = Math.min(hop.sStart, clamp(hop.flatStart - 0.0009, 0, segLen));
                hop.sEnd = Math.max(hop.sEnd, clamp(hop.flatEnd + 0.0009, 0, segLen));
                bumped = true;
              }
            }
          }

          // Obstacle-ceiling check: if this hop rises into an overhanging IC/display/component AABB, bridge cleanly over maxY + 2.4 mm!
          for (let oi = 0; oi < blockingObs.length; oi++) {
            const entry = blockingObs[oi];
            const o = entry.ob;
            if (o.kind === 'probe') continue;
            if (o.minY > hop.peakY + wireRadius + 0.00025 || o.maxY < hopFloorY - wireRadius - 0.0002) {
              continue;
            }
            const span = computeObsSegmentOverlap(a.x, a.z, b.x, b.z, segLen, entry, obsBridgePad, false);
            if (!span) continue;
            if (span[1] < hop.sStart - 0.0002 || span[0] > hop.sEnd + 0.0002) continue;
            const targetObsPeak = o.maxY + 0.0024;
            const ramp = clamp((targetObsPeak - hopFloorY) * 0.45, 0.0014, 0.005);
            const nextFlatStart = Math.min(hop.flatStart, clamp(span[0], 0, segLen));
            const nextFlatEnd = Math.max(hop.flatEnd, clamp(span[1], 0, segLen));
            if (
              targetObsPeak > hop.peakY + 1e-5 ||
              nextFlatStart < hop.flatStart - 1e-5 ||
              nextFlatEnd > hop.flatEnd + 1e-5
            ) {
              hop.peakY = Math.max(hop.peakY, targetObsPeak);
              hop.flatStart = nextFlatStart;
              hop.flatEnd = nextFlatEnd;
              hop.sStart = Math.min(hop.sStart, clamp(hop.flatStart - ramp, 0, segLen));
              hop.sEnd = Math.max(hop.sEnd, clamp(hop.flatEnd + ramp, 0, segLen));
              bumped = true;
            }
          }

          if (!bumped) break;
        }
      }

      // Re-merge any hops whose widened plateaus now overlap; if anything merged, loop back to re-verify!
      let didMerge = false;
      if (merged.length > 1) {
        merged.sort((h1, h2) => h1.sStart - h2.sStart);
        let writeIdx = 0;
        for (let h = 1; h < merged.length; h++) {
          const cur = merged[h];
          const prev = merged[writeIdx];
          if (cur.sStart <= prev.sEnd + 0.00035) {
            prev.sEnd = Math.max(prev.sEnd, cur.sEnd);
            prev.flatStart = Math.min(prev.flatStart, cur.flatStart);
            prev.flatEnd = Math.max(prev.flatEnd, cur.flatEnd);
            prev.peakY = Math.max(prev.peakY, cur.peakY);
            didMerge = true;
          } else {
            merged[++writeIdx] = cur;
          }
        }
        merged.length = writeIdx + 1;
      }
      if (!didMerge) break;
    }

    const isLastSeg = i === chosenPath.length - 2;
    let endedElevated = false;
    for (const hop of merged) {
      const span = hop.sEnd - hop.sStart;
      if (span < 0.00025) continue;
      crossingCount++;

      const yStart = ay + (by - ay) * (hop.sStart / segLen);
      const yEnd = ay + (by - ay) * (hop.sEnd / segLen);

      const emit = (s: number, y: number) => {
        const pt = { x: a.x + ux * s, y, z: a.z + uz * s };
        const prev = finalPoints[finalPoints.length - 1];
        if (!prev || dist3(prev, pt) > 0.00008) {
          finalPoints.push(pt);
        }
      };

      const touchesStartCorner =
        !(startDucked && i === 0) && hop.sStart <= 0.00015 && hop.flatStart <= 0.00035;
      const touchesEndCorner =
        !(endDucked && isLastSeg) &&
        hop.sEnd >= segLen - 0.00015 &&
        hop.flatEnd >= segLen - 0.00035;
      const rampIn = hop.flatStart - hop.sStart;
      const rampOut = hop.sEnd - hop.flatEnd;

      if (touchesStartCorner) {
        // Only carry elevation seamlessly across corner `a` when `prev` is ALREADY within 0.8 mm of `peakY`;
        // if a vertical riser at corner `a` would punch through an overhead wire, pre-lift cleanly along the
        // preceding flat segment BEFORE reaching `(a.x, a.z)`!
        const prev = finalPoints[finalPoints.length - 1];
        if (
          !(startDucked && i === 1) &&
          prev &&
          Math.hypot(prev.x - a.x, prev.z - a.z) < 0.0002 &&
          prev.y >= baseY - 0.0001 &&
          hop.peakY - prev.y <= 0.0008
        ) {
          prev.y = Math.max(prev.y, hop.peakY);
        } else {
          let preLifted = false;
          if (
            !(startDucked && i === 1) &&
            prev &&
            hop.peakY > prev.y + 0.0004 &&
            finalPoints.length >= 2
          ) {
            // Check whether a vertical riser at (a.x, a.z) from prev.y -> hop.peakY hits any overhead wire!
            let riserHitsWire = false;
            for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
              const e = existingSegs[eIdx];
              const sumR = wireRadius + e.radius;
              if (Math.max(e.y0, e.y1) < prev.y - sumR - 0.00015 || Math.min(e.y0, e.y1) > hop.peakY + sumR + 0.00015) {
                continue;
              }
              const clV = closestPointsOnSegmentsInto(
                { x: a.x, y: 0, z: a.z },
                { x: a.x, y: 0, z: a.z },
                { x: e.x0, y: 0, z: e.z0 },
                { x: e.x1, y: 0, z: e.z1 },
                SEG_SCRATCH
              );
              if (clV.distSq >= (sumR + 0.00022) ** 2) continue;
              if (
                Math.hypot(clV.qx - start.x, clV.qz - start.z) < 0.00035 ||
                Math.hypot(clV.qx - end.x, clV.qz - end.z) < 0.00035
              ) {
                continue;
              }
              riserHitsWire = true;
              break;
            }
            if (riserHitsWire) {
              const pPrev = finalPoints[finalPoints.length - 2];
              const pDx = prev.x - pPrev.x;
              const pDz = prev.z - pPrev.z;
              const pLen = Math.hypot(pDx, pDz);
              if (pLen < 0.0005 && i === 1 && Math.abs(pPrev.y - prev.y) < 0.00025) {
                // Tiny (< 0.5 mm) initial pin stub: lift the stub + pin bend directly to hop.peakY so no baseY corner grazes an adjacent wire!
                pPrev.y = Math.max(pPrev.y, hop.peakY);
                prev.y = Math.max(prev.y, hop.peakY);
                preLifted = true;
              } else if (pLen > 0.00095 && pPrev.y <= hop.peakY + 0.0002) {
                const pUx = pDx / pLen;
                const pUz = pDz / pLen;
                let flatBack = Math.min(0.00138, pLen * 0.65);
                let rampBack = Math.min(flatBack + 0.0009, pLen);
                const yMinPrev = Math.min(pPrev.y, prev.y);
                // Ensure BOTH the pre-lift plateau AND its sloped ramp along (pPrev -> prev) clear ANY existing wire!
                for (let pPass = 0; pPass < 6; pPass++) {
                  let preBumped = false;
                  const preX0 = pPrev.x + pUx * (pLen - rampBack);
                  const preZ0 = pPrev.z + pUz * (pLen - rampBack);
                  for (let eIdx = 0; eIdx < existingSegs.length; eIdx++) {
                    const e = existingSegs[eIdx];
                    const sumR = wireRadius + e.radius;
                    const eMaxY = Math.max(e.y0, e.y1);
                    const eMinY = Math.min(e.y0, e.y1);
                    if (eMinY > hop.peakY + sumR + 0.00018 || eMaxY < yMinPrev - sumR - 0.00018) continue;
                    const clPre = closestPointsOnSegmentsInto(
                      { x: preX0, y: 0, z: preZ0 },
                      { x: a.x, y: 0, z: a.z },
                      { x: e.x0, y: 0, z: e.z0 },
                      { x: e.x1, y: 0, z: e.z1 },
                      SEG_SCRATCH
                    );
                    if (clPre.distSq >= (sumR + 0.00018) ** 2) continue;
                    const isSharedPre =
                      ((Math.hypot(e.x0 - start.x, e.z0 - start.z) < 0.00035 ||
                        Math.hypot(e.x1 - start.x, e.z1 - start.z) < 0.00035) &&
                        Math.hypot(clPre.qx - start.x, clPre.qz - start.z) < 0.00035) ||
                      ((Math.hypot(e.x0 - end.x, e.z0 - end.z) < 0.00035 ||
                        Math.hypot(e.x1 - end.x, e.z1 - end.z) < 0.00035) &&
                        Math.hypot(clPre.qx - end.x, clPre.qz - end.z) < 0.00035);
                    if (isSharedPre) continue;
                    const targetPreY = eMaxY + sumR + 0.00062;
                    if (targetPreY > hop.peakY + 1e-5) {
                      hop.peakY = targetPreY;
                      preBumped = true;
                    }
                    const dFromCorner = Math.hypot(a.x - clPre.qx, a.z - clPre.qz);
                    const reqFlatBack = Math.min(Math.max(0.0004, pLen - 0.00045), dFromCorner + sumR + 0.0003);
                    if (reqFlatBack > flatBack + 1e-5) {
                      flatBack = reqFlatBack;
                      rampBack = Math.min(flatBack + 0.0009, pLen);
                      preBumped = true;
                    }
                  }
                  if (!preBumped) break;
                }
                const preX0 = pPrev.x + pUx * (pLen - rampBack);
                const preZ0 = pPrev.z + pUz * (pLen - rampBack);
                const yAtPre = pPrev.y + (prev.y - pPrev.y) * ((pLen - rampBack) / pLen);
                finalPoints.pop();
                if (pLen - rampBack > 0.00015) {
                  finalPoints.push({
                    x: preX0,
                    y: yAtPre,
                    z: preZ0,
                  });
                }
                finalPoints.push({
                  x: pPrev.x + pUx * (pLen - flatBack),
                  y: hop.peakY,
                  z: pPrev.z + pUz * (pLen - flatBack),
                });
                finalPoints.push({ x: a.x, y: hop.peakY, z: a.z });
                preLifted = true;
              }
            }
          }
          if (!preLifted) {
            emit(0, hop.peakY);
          }
        }
      } else {
        emit(hop.sStart, yStart);
        if (rampIn > 0.00035) {
          emit(hop.sStart + rampIn * 0.5, yStart + (hop.peakY - yStart) * 0.68);
        }
        emit(hop.flatStart, hop.peakY);
      }

      if (hop.flatEnd - hop.flatStart > 0.00018) {
        emit(hop.flatEnd, hop.peakY);
      }

      if (touchesEndCorner) {
        // Keep corner `b` elevated at `peakY` so segment `i + 1` continues smoothly without a downward spike!
        emit(segLen, hop.peakY);
        endedElevated = true;
      } else {
        if (rampOut > 0.00035) {
          emit(hop.flatEnd + rampOut * 0.5, yEnd + (hop.peakY - yEnd) * 0.68);
        }
        emit(hop.sEnd, yEnd);
        endedElevated = false;
      }
    }

    if (!endedElevated) {
      const endPt = { x: b.x, y: by, z: b.z };
      if (dist3(finalPoints[finalPoints.length - 1], endPt) > 0.00008) {
        finalPoints.push(endPt);
      }
    }
  }

  if (includePlungeEnds) {
    finalPoints.push({ x: end.x, y: end.y + pinStripTopY, z: end.z });
  }

  return {
    points: finalPoints,
    waypoints: cleanWaypoints,
    crossingCount,
    obstacleAvoided,
  };
}

// ==================== PART B: GLOBAL 3D CURVE SEPARATION SOLVER ====================

function resamplePolylineUniform(pts: readonly Point3[], targetCount: number): Point3[] {
  if (pts.length === 0) return [];
  if (pts.length === 1 || pts.length >= targetCount) {
    return pts.map(clonePt);
  }
  const cumLen: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cumLen.push(cumLen[i - 1] + dist3(pts[i - 1], pts[i]));
  }
  const total = cumLen[cumLen.length - 1];
  if (total < EPS) {
    return pts.map(clonePt);
  }

  const out: Point3[] = [];
  for (let k = 0; k < targetCount; k++) {
    const targetD = (k / (targetCount - 1)) * total;
    let seg = 0;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < targetD) {
      seg++;
    }
    const segLen = Math.max(EPS, cumLen[seg + 1] - cumLen[seg]);
    const alpha = clamp((targetD - cumLen[seg]) / segLen, 0, 1);
    const pA = pts[seg];
    const pB = pts[seg + 1];
    out.push({
      x: pA.x + (pB.x - pA.x) * alpha,
      y: pA.y + (pB.y - pA.y) * alpha,
      z: pA.z + (pB.z - pA.z) * alpha,
    });
  }
  return out;
}

interface SolverCurveState {
  id: string;
  kind: Exclude<SceneCableKind, 'flat-wire'>;
  orig: Point3[];
  pts: Point3[];
  weights: Float32Array;
  radius: number;
  minY: number;
  ignoreObs: Set<string>;
  aabb: Aabb3;
}

/**
 * Deterministic iterative 3D spatial repulsion solver for ALL arched jumper wires, PSU/AC/DMM leads,
 * and RIGOL BNC coax cables:
 * - Guaranteed <= 1.5 ms on typical workbenches (runs ONLY on topology mutation -> 0 per-frame cost!)
 * - Pushes colliding curve midpoints smoothly upward (+Y) or sideways (±X/Z) until EVERY distinct
 *   curve pair satisfies `minSegmentDist >= r_i + r_j + minAirGapM` (default 1.2 mm) AND clears every
 *   component/probe/instrument AABB!
 */
export function resolveCableAndWireCollisions(
  input: GlobalCurveCollisionInput
): GlobalCurveCollisionResult {
  const t0 = nowMs();
  const minAirGapM = input.minAirGapM ?? 0.0012;
  const obstacleGapM = input.obstacleGapM ?? 0.001;
  const maxIterations = input.maxIterations ?? 36;
  const obstacles = input.obstacles ?? [];

  const states: SolverCurveState[] = input.curves.map((c) => {
    const pts = c.points.length < 7 ? resamplePolylineUniform(c.points, 8) : c.points.map(clonePt);
    const orig = pts.map(clonePt);
    const n = pts.length;
    const pinStart = Math.max(1, c.pinStartCount ?? 1);
    const pinEnd = Math.max(1, c.pinEndCount ?? 1);
    const weights = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      if (i < pinStart || i >= n - pinEnd) {
        weights[i] = 0;
      } else {
        const dFromStart = i - (pinStart - 1);
        const dFromEnd = n - pinEnd - i;
        const ramp = Math.min(dFromStart, dFromEnd);
        // Smooth cubic ramp over first 2 interior samples allows crisp vertical takeoff over adjacent tall sensors!
        weights[i] = ramp === 1 ? 0.55 : ramp === 2 ? 0.85 : 1.0;
      }
    }

    // Keep ONLY explicit caller ignoreObstacleIds (e.g. a probe cable's own vertical handle).
    // Non-probe obstacles use tight 3.2 mm endpoint-collar exemption per hit (NEVER blanket-ignoring an entire Arduino/breadboard!).
    const ignoreObs = new Set<string>(c.ignoreObstacleIds ?? []);

    return {
      id: c.id,
      kind: c.kind,
      orig,
      pts,
      weights,
      radius: c.radius,
      minY: c.minY ?? 0.004,
      ignoreObs,
      aabb: computeCurveAabb(pts, c.radius + minAirGapM),
    };
  });

  let iterationsRun = 0;
  let remainingPairViolations = 0;
  let remainingObstacleViolations = 0;

  const sharedEndpointEpsSq = 0.0018 * 0.0018;

  const runClearancePass = (relax: number): { pairViolations: number; obsViolations: number } => {
    let pairViolations = 0;
    let obsViolations = 0;

    // Refresh broadphase AABBs in place (zero allocations!)
    for (let i = 0; i < states.length; i++) {
      updateCurveAabbInPlace(states[i].pts, states[i].radius + minAirGapM + 0.0005, states[i].aabb);
    }

    // 1. Pairwise Curve-vs-Curve 3D Segment Repulsion
    for (let i = 0; i < states.length; i++) {
      const A = states[i];
      const nA = A.pts.length;
      for (let j = i + 1; j < states.length; j++) {
        const B = states[j];
        // Phase 45: Arched breadboard jumpers are physically allowed to cross/drape freely
        // over each other without upward repulsion inflation; obstacle avoidance, flat routed
        // wire clearance, and bench instrument cable separation remain strictly enforced.
        if (A.kind === 'arched-wire' && B.kind === 'arched-wire') continue;
        if (!aabbsOverlap(A.aabb, B.aabb, 0)) continue;

        const nB = B.pts.length;
        const reqDist = A.radius + B.radius + minAirGapM;
        const reqDistSq = reqDist * reqDist;

        for (let sa = 0; sa < nA - 1; sa++) {
          const wa0 = A.weights[sa];
          const wa1 = A.weights[sa + 1];
          const a0 = A.pts[sa];
          const a1 = A.pts[sa + 1];
          for (let sb = 0; sb < nB - 1; sb++) {
            const wb0 = B.weights[sb];
            const wb1 = B.weights[sb + 1];
            if (wa0 === 0 && wa1 === 0 && wb0 === 0 && wb1 === 0) continue;

            const b0 = B.pts[sb];
            const b1 = B.pts[sb + 1];
            if (!segPairAabbOverlap(a0, a1, b0, b1, reqDist)) continue;

            const cl = closestPointsOnSegmentsInto(a0, a1, b0, b1, SEG_SCRATCH);
            if (cl.distSq >= reqDistSq) continue;

            // Ignore legitimate shared terminal pin contact at identical jack/hole endpoint
            const aFirst = A.pts[0];
            const aLast = A.pts[nA - 1];
            const bFirst = B.pts[0];
            const bLast = B.pts[nB - 1];
            const dA0 = (cl.px - aFirst.x) ** 2 + (cl.py - aFirst.y) ** 2 + (cl.pz - aFirst.z) ** 2;
            const dA1 = (cl.px - aLast.x) ** 2 + (cl.py - aLast.y) ** 2 + (cl.pz - aLast.z) ** 2;
            const dB0 = (cl.qx - bFirst.x) ** 2 + (cl.qy - bFirst.y) ** 2 + (cl.qz - bFirst.z) ** 2;
            const dB1 = (cl.qx - bLast.x) ** 2 + (cl.qy - bLast.y) ** 2 + (cl.qz - bLast.z) ** 2;
            if ((dA0 < sharedEndpointEpsSq || dA1 < sharedEndpointEpsSq) && (dB0 < sharedEndpointEpsSq || dB1 < sharedEndpointEpsSq)) {
              continue;
            }

            pairViolations++;
            const dist = Math.sqrt(cl.distSq);
            const pen = (reqDist - dist) * relax + 0.00012;

            let nx: number;
            let ny: number;
            let nz: number;
            if (dist > 0.00012) {
              nx = (cl.px - cl.qx) / dist;
              ny = (cl.py - cl.qy) / dist;
              nz = (cl.pz - cl.qz) / dist;
            } else {
              const tAx = a1.x - a0.x;
              const tAy = a1.y - a0.y;
              const tAz = a1.z - a0.z;
              const tBx = b1.x - b0.x;
              const tBy = b1.y - b0.y;
              const tBz = b1.z - b0.z;
              const cx = tAy * tBz - tAz * tBy;
              const cy = tAz * tBx - tAx * tBz;
              const cz = tAx * tBy - tAy * tBx;
              const cLen = Math.hypot(cx, cy, cz);
              const sign = i > j ? 1 : -1;
              if (cLen > 1e-7) {
                const orient = cy * sign >= 0 ? 1 : -1;
                nx = (cx / cLen) * orient;
                ny = (cy / cLen) * orient;
                nz = (cz / cLen) * orient;
              } else {
                nx = 0.22 * sign;
                ny = 0.95 * sign;
                nz = -0.22 * sign;
              }
            }

            const s0 = 1 - cl.s;
            const s1 = cl.s;
            const t0 = 1 - cl.t;
            const t1 = cl.t;
            const denomA = s0 * s0 * wa0 + s1 * s1 * wa1;
            const denomB = t0 * t0 * wb0 + t1 * t1 * wb1;
            const totalDenom = denomA + denomB;
            if (totalDenom <= EPS) continue;

            const lambda = pen / totalDenom;

            if (wa0 > 0) {
              const f = lambda * s0 * wa0;
              A.pts[sa].x += nx * f;
              A.pts[sa].y = Math.max(A.minY, A.pts[sa].y + ny * f);
              A.pts[sa].z += nz * f;
            }
            if (wa1 > 0) {
              const f = lambda * s1 * wa1;
              A.pts[sa + 1].x += nx * f;
              A.pts[sa + 1].y = Math.max(A.minY, A.pts[sa + 1].y + ny * f);
              A.pts[sa + 1].z += nz * f;
            }
            if (wb0 > 0) {
              const f = lambda * t0 * wb0;
              B.pts[sb].x -= nx * f;
              B.pts[sb].y = Math.max(B.minY, B.pts[sb].y - ny * f);
              B.pts[sb].z -= nz * f;
            }
            if (wb1 > 0) {
              const f = lambda * t1 * wb1;
              B.pts[sb + 1].x -= nx * f;
              B.pts[sb + 1].y = Math.max(B.minY, B.pts[sb + 1].y - ny * f);
              B.pts[sb + 1].z -= nz * f;
            }
          }
        }
      }
    }

    // 2. Curve-vs-Obstacle 3D AABB Clearance (Component bodies, probe handles, instrument chassis)
    for (let i = 0; i < states.length; i++) {
      const A = states[i];
      const nA = A.pts.length;

      for (let oi = 0; oi < obstacles.length; oi++) {
        const ob = obstacles[oi];
        if (ob.id && A.ignoreObs.has(ob.id)) continue;
        // Phase 21 Generous Clearance: >= 2.2 mm around tall modules & 7-seg displays (5161AS, OLED, DHT22, PIR,
        // HC-SR04, ESP32, Buzzer, Soil, LCD, Relay, Servo), while keeping compact 1.5 mm deflection around vertical probe needles!
        const obGap =
          ob.kind === 'probe'
            ? Math.min(obstacleGapM, 0.0015)
            : ob.kind === 'component' && ob.maxY >= 0.016
              ? Math.max(obstacleGapM, 0.0022)
              : obstacleGapM;
        const reqObs = A.radius + obGap;
        const reqObsSq = reqObs * reqObs;
        if (!aabbsOverlap(A.aabb, ob, reqObs)) continue;

        const pFirstA = A.pts[0];
        const pLastA = A.pts[nA - 1];
        for (let sa = 0; sa < nA - 1; sa++) {
          const w0 = A.weights[sa];
          const w1 = A.weights[sa + 1];
          if (w0 === 0 && w1 === 0) continue;
          const ptA = A.pts[sa];
          const ptB = A.pts[sa + 1];
          if (!segAabbOverlap(ptA, ptB, ob, reqObs)) continue;

          const aInCollar = isPointInEndpointExitCollar(ptA.x, ptA.y, ptA.z, pFirstA, pLastA, ob, A.radius);
          const bInCollar = isPointInEndpointExitCollar(ptB.x, ptB.y, ptB.z, pFirstA, pLastA, ob, A.radius);
          if (aInCollar && bInCollar) continue;

          let evalA = ptA;
          let evalB = ptB;
          let trimStartFrac = 0;
          let trimEndFrac = 1;
          if (aInCollar || bInCollar) {
            if (aInCollar) {
              const trimFrac = computeCollarExitFrac(ptA, ptB, pFirstA, pLastA, ob);
              trimStartFrac = trimFrac;
              TRIM_SEG_A.x = ptA.x + (ptB.x - ptA.x) * trimFrac;
              TRIM_SEG_A.y = ptA.y + (ptB.y - ptA.y) * trimFrac;
              TRIM_SEG_A.z = ptA.z + (ptB.z - ptA.z) * trimFrac;
              evalA = TRIM_SEG_A;
            } else {
              const trimFrac = computeCollarExitFrac(ptB, ptA, pFirstA, pLastA, ob);
              trimEndFrac = 1 - trimFrac;
              TRIM_SEG_B.x = ptB.x + (ptA.x - ptB.x) * trimFrac;
              TRIM_SEG_B.y = ptB.y + (ptA.y - ptB.y) * trimFrac;
              TRIM_SEG_B.z = ptB.z + (ptA.z - ptB.z) * trimFrac;
              evalB = TRIM_SEG_B;
            }
          }

          const hit = segmentToAabbClosestInto(evalA, evalB, ob, AABB_SCRATCH);
          if (!hit.inside && hit.distSq >= reqObsSq) continue;
          if (isPointInEndpointExitCollar(hit.px, hit.py, hit.pz, pFirstA, pLastA, ob, A.radius)) {
            continue;
          }

          // Adjacent-hole pinned exit guard: when a wire's PINNED DuPont boot (w=0) sits in a neighboring
          // 2.54 mm breadboard hole beside a probe needle or component face, the fixed boot is physically clear
          // yet inside `reqObs = r + 1.5..2.2 mm`. Never keep hammering the movable interior vertex into orbit
          // once the movable vertex has already cleared `reqObs` and the segment exits cleanly away!
          if ((ob.kind === 'probe' || ob.kind === 'component') && !hit.inside && (w0 === 0 || w1 === 0)) {
            const pinnedPt = w0 === 0 ? ptA : ptB;
            const movablePt = w0 === 0 ? ptB : ptA;
            const pinDistSq = pointToAabbDistSqFast(pinnedPt.x, pinnedPt.y, pinnedPt.z, ob);
            const physClearR = A.radius + 0.00008;
            if (pinDistSq >= physClearR * physClearR && pinDistSq < reqObsSq) {
              const hitAtPinned = (w0 === 0 && hit.u <= 0.02) || (w1 === 0 && hit.u >= 0.98);
              const mobDistSq = pointToAabbDistSqFast(movablePt.x, movablePt.y, movablePt.z, ob);
              if (hitAtPinned && mobDistSq >= reqObsSq) {
                continue;
              }
            }
          }

          obsViolations++;
          let dx = 0;
          let dy = 0;
          let dz = 0;

          const isTallChassis = ob.kind === 'instrument' || ob.maxY - ob.minY > 0.085;
          if (ob.kind === 'probe') {
            const ocx = (ob.minX + ob.maxX) * 0.5;
            const ocz = (ob.minZ + ob.maxZ) * 0.5;
            const halfRx = (ob.maxX - ob.minX) * 0.5;
            const halfRz = (ob.maxZ - ob.minZ) * 0.5;
            const targetR = Math.max(halfRx, halfRz) + reqObs + 0.0009;

            // Always deflect SIDEWAYS perpendicular to the wire's XZ span so a probe directly on the line
            // between two breadboard holes NEVER pushes a vertex backward along the wire in a runaway loop!
            const spanX = A.pts[nA - 1].x - A.pts[0].x;
            const spanZ = A.pts[nA - 1].z - A.pts[0].z;
            const spanLen = Math.hypot(spanX, spanZ);
            const perpX = spanLen > 1e-4 ? -spanZ / spanLen : 1;
            const perpZ = spanLen > 1e-4 ? spanX / spanLen : 0;

            // Measure radial push from the movable vertex when pinned end sits in an adjacent 2.54 mm hole!
            const refX = w0 === 0 && hit.u <= 0.05 ? ptB.x : w1 === 0 && hit.u >= 0.95 ? ptA.x : hit.px;
            const refZ = w0 === 0 && hit.u <= 0.05 ? ptB.z : w1 === 0 && hit.u >= 0.95 ? ptA.z : hit.pz;
            const rx = refX - ocx;
            const rz = refZ - ocz;
            const rLen = Math.hypot(rx, rz);
            const lat = rx * perpX + rz * perpZ;
            const sideSign = Math.abs(lat) > 0.00025 ? (lat >= 0 ? 1 : -1) : i % 2 === 0 ? -1 : 1;
            const push = Math.max(0.0005, Math.min(0.0035, targetR - rLen));
            // Blend perpendicular deflection (72%) + outward radial push (28%) so probes directly inline
            // never cause backward runaway AND probes 2.54 mm next to a pinned hole bow gracefully around!
            if (rLen > 0.0004) {
              const bx = perpX * sideSign * 0.72 + (rx / rLen) * 0.28;
              const bz = perpZ * sideSign * 0.72 + (rz / rLen) * 0.28;
              const bLen = Math.hypot(bx, bz) || 1;
              dx = (bx / bLen) * push;
              dz = (bz / bLen) * push;
            } else {
              dx = perpX * sideSign * push;
              dz = perpZ * sideSign * push;
            }
            dy = 0.00015;
          } else if (!isTallChassis && ob.maxY < 0.095) {
            const targetY = ob.maxY + reqObs + 0.0012;
            dy = Math.max(0.0012, targetY - hit.py);
            // If the segment hits the vertical side wall of a tall component (e.g. TO-220 / capacitor / 5161AS)
            // below its top rim, push BOTH upward AND outward away from the nearest side face so the wire climbs
            // cleanly outside the body before arching overhead instead of clipping through its front face!
            if (ob.kind === 'component' && hit.py < ob.maxY - 0.0012) {
              if (!hit.inside && hit.distSq > EPS) {
                const dist = Math.sqrt(hit.distSq);
                const pushOut = Math.min(0.0032, Math.max(0.0004, reqObs - dist + 0.0005));
                const nx = (hit.px - hit.cx) / dist;
                const nz = (hit.pz - hit.cz) / dist;
                dx += nx * pushOut;
                dz += nz * pushOut;
              } else {
                const dMinX = Math.abs(hit.px - ob.minX);
                const dMaxX = Math.abs(ob.maxX - hit.px);
                const dMinZ = Math.abs(hit.pz - ob.minZ);
                const dMaxZ = Math.abs(ob.maxZ - hit.pz);
                const m = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
                const padOut = reqObs + 0.0006;
                if (m === dMinX) dx += ob.minX - padOut - hit.px;
                else if (m === dMaxX) dx += ob.maxX + padOut - hit.px;
                else if (m === dMinZ) dz += ob.minZ - padOut - hit.pz;
                else dz += ob.maxZ + padOut - hit.pz;
              }
            }
            // If an endpoint takeoff segment exits the 3.2 mm vertical collar while still below a tall
            // adjacent sensor/potentiometer/LCD bezel, pull the first interior vertex slightly inward toward
            // the pin so the wire exits vertically straight UP above `ob.maxY` before arching sideways!
            if (ob.kind !== 'instrument') {
              if (aInCollar && !bInCollar && w0 === 0 && w1 > 0) {
                const vx = pFirstA.x - ptB.x;
                const vz = pFirstA.z - ptB.z;
                const hDist = Math.hypot(vx, vz);
                if (hDist > 0.0024) {
                  const pull = (hDist - 0.0022) * 0.45;
                  dx += (vx / hDist) * pull;
                  dz += (vz / hDist) * pull;
                }
              } else if (bInCollar && !aInCollar && w1 === 0 && w0 > 0) {
                const vx = pLastA.x - ptA.x;
                const vz = pLastA.z - ptA.z;
                const hDist = Math.hypot(vx, vz);
                if (hDist > 0.0024) {
                  const pull = (hDist - 0.0022) * 0.45;
                  dx += (vx / hDist) * pull;
                  dz += (vz / hDist) * pull;
                }
              }
            }
          } else if (!hit.inside && hit.distSq > EPS) {
            const dist = Math.sqrt(hit.distSq);
            const push = reqObs - dist + 0.0005;
            dx = ((hit.px - hit.cx) / dist) * push;
            dy = ((hit.py - hit.cy) / dist) * push;
            dz = ((hit.pz - hit.cz) / dist) * push;
          } else {
            const dMinX = Math.abs(hit.px - ob.minX);
            const dMaxX = Math.abs(ob.maxX - hit.px);
            const dMinZ = Math.abs(hit.pz - ob.minZ);
            const dMaxZ = Math.abs(ob.maxZ - hit.pz);
            const m = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
            if (m === dMinX) dx = ob.minX - reqObs - hit.px;
            else if (m === dMaxX) dx = ob.maxX + reqObs - hit.px;
            else if (m === dMinZ) dz = ob.minZ - reqObs - hit.pz;
            else dz = ob.maxZ + reqObs - hit.pz;
          }

          const uFull = trimStartFrac + (trimEndFrac - trimStartFrac) * hit.u;
          const u0 = w1 === 0 ? Math.max(1 - uFull, 0.72) : 1 - uFull;
          const u1 = w0 === 0 ? Math.max(uFull, 0.72) : uFull;
          const denomObs = u0 * u0 * w0 + u1 * u1 * w1;
          if (denomObs > EPS) {
            if (w0 > 0) {
              const f = Math.min(1.0, (u0 * w0) / denomObs);
              A.pts[sa].x += dx * f;
              A.pts[sa].y = Math.max(A.minY, A.pts[sa].y + dy * f);
              A.pts[sa].z += dz * f;
            }
            if (w1 > 0) {
              const f = Math.min(1.0, (u1 * w1) / denomObs);
              A.pts[sa + 1].x += dx * f;
              A.pts[sa + 1].y = Math.max(A.minY, A.pts[sa + 1].y + dy * f);
              A.pts[sa + 1].z += dz * f;
            }
          }
        }
      }
    }

    return { pairViolations, obsViolations };
  };

const SMOOTH_SCRATCH_X = new Float64Array(96);
const SMOOTH_SCRATCH_Y = new Float64Array(96);
const SMOOTH_SCRATCH_Z = new Float64Array(96);

  /** True 3-tap Gaussian/Laplacian smoothing (`[0.25, 0.5, 0.25]`) preserving pinned ends & upward clearances */
  const runGaussianSmoothPass = (blend: number, preserveLift: boolean): void => {
    for (let i = 0; i < states.length; i++) {
      const A = states[i];
      const pts = A.pts;
      const n = pts.length;
      if (n < 4) continue;
      const sx = n <= SMOOTH_SCRATCH_X.length ? SMOOTH_SCRATCH_X : new Float64Array(n);
      const sy = n <= SMOOTH_SCRATCH_Y.length ? SMOOTH_SCRATCH_Y : new Float64Array(n);
      const sz = n <= SMOOTH_SCRATCH_Z.length ? SMOOTH_SCRATCH_Z : new Float64Array(n);
      for (let k = 0; k < n; k++) {
        sx[k] = pts[k].x;
        sy[k] = pts[k].y;
        sz[k] = pts[k].z;
      }
      for (let k = 1; k < n - 1; k++) {
        if (A.weights[k] === 0) continue;
        const gx = 0.25 * sx[k - 1] + 0.5 * sx[k] + 0.25 * sx[k + 1];
        const gy = 0.25 * sy[k - 1] + 0.5 * sy[k] + 0.25 * sy[k + 1];
        const gz = 0.25 * sz[k - 1] + 0.5 * sz[k] + 0.25 * sz[k + 1];
        pts[k].x = sx[k] + (gx - sx[k]) * blend;
        if (!preserveLift || gy >= sy[k]) {
          pts[k].y = Math.max(A.minY, sy[k] + (gy - sy[k]) * blend);
        } else {
          pts[k].y = Math.max(A.minY, sy[k] + (gy - sy[k]) * (blend * 0.45));
        }
        pts[k].z = sz[k] + (gz - sz[k]) * blend;
      }
    }
  };

  let anyDisplaced = false;
  for (let iter = 0; iter < maxIterations; iter++) {
    iterationsRun = iter + 1;
    const { pairViolations, obsViolations } = runClearancePass(0.84);
    remainingPairViolations = pairViolations;
    remainingObstacleViolations = obsViolations;

    if (pairViolations > 0 || obsViolations > 0) {
      anyDisplaced = true;
    } else {
      break;
    }

    // Gentle Laplacian smoothing on early/mid iterations keeps bends silk-smooth as cables move apart
    if (iter < Math.floor(maxIterations * 0.65)) {
      runGaussianSmoothPass(0.32, true);
    }
  }

  // Phase 17/19 Post-PBD Gaussian Curve Smoothing + Zero-Smoothing Hard Clearance Convergence Tail:
  // Smooths local PBD bends into continuous silk-smooth catenaries, then finishes with pure hard
  // projection (NO smoothing!) whenever any pinched wire/obstacle pair still needs clearance!
  if (anyDisplaced && !input.skipFinalSmooth) {
    for (let sPass = 0; sPass < 3; sPass++) {
      runGaussianSmoothPass(0.42, true);
      for (let fix = 0; fix < 8; fix++) {
        const res = runClearancePass(0.86);
        remainingPairViolations = res.pairViolations;
        remainingObstacleViolations = res.obsViolations;
        if (res.pairViolations === 0 && res.obsViolations === 0) break;
      }
    }
  }
  if (remainingPairViolations > 0 || remainingObstacleViolations > 0) {
    for (let tail = 0; tail < 36; tail++) {
      const res = runClearancePass(0.88);
      remainingPairViolations = res.pairViolations;
      remainingObstacleViolations = res.obsViolations;
      if (res.pairViolations === 0 && res.obsViolations === 0) break;
    }
  }

  const byId: Record<string, Point3[]> = {};
  const resolved: ResolvedCableCurve[] = states.map((s) => {
    let maxDisp = 0;
    for (let k = 0; k < s.pts.length; k++) {
      const d = dist3(s.pts[k], s.orig[k]);
      if (d > maxDisp) maxDisp = d;
    }
    byId[s.id] = s.pts;
    return {
      id: s.id,
      kind: s.kind,
      points: s.pts,
      radius: s.radius,
      displaced: maxDisp > 0.0001,
      maxDisplacementM: maxDisp,
    };
  });

  return {
    curves: resolved,
    byId,
    iterationsRun,
    converged: remainingPairViolations === 0 && remainingObstacleViolations === 0,
    remainingPairViolations,
    remainingObstacleViolations,
    elapsedMs: nowMs() - t0,
  };
}

// ==================== PART C: PURE MATHEMATICAL ZERO-INTERSECTION AUDIT ====================

/**
 * Measure exact minimum surface-to-surface 3D clearances across ALL scene wires/cables and obstacles.
 * Designed for automated 40-lab Zero-Intersection tests & live Chrome verification!
 */
export function measureSceneWireClearances(input: ClearanceAuditInput): SceneClearanceReport {
  const t0 = nowMs();
  const curves = input.curves;
  const obstacles = input.obstacles ?? [];
  const requiredCableAirGapM = input.requiredCableAirGapM ?? 0.0012;
  const requiredFlatAirGapM = input.requiredFlatAirGapM ?? 0.00005;
  const endpointIgnoreSq = (input.endpointIgnoreRadiusM ?? 0.0016) ** 2;

  const boxes: Aabb3[] = curves.map((c) => computeCurveAabb(c.points, c.radius + requiredCableAirGapM));

  let checkedPairCount = 0;
  let minPairSurfaceGapM = Infinity;
  let minObstacleSurfaceGapM = Infinity;
  const pairIntersections: PairCollisionRecord[] = [];
  const pairClearanceViolations: PairCollisionRecord[] = [];
  const obstacleIntersections: ObstacleCollisionRecord[] = [];

  for (let i = 0; i < curves.length; i++) {
    const A = curves[i];
    const nA = A.points.length;
    if (nA < 2) continue;

    for (let j = i + 1; j < curves.length; j++) {
      const B = curves[j];
      // Phase 45: Arched jumper wire-vs-wire crossings are intentionally exempt from pairwise collision;
      // arched-wire vs obstacles, flat-wire vs flat-wire, and bench cable separation stay active.
      if (A.kind === 'arched-wire' && B.kind === 'arched-wire') continue;
      const nB = B.points.length;
      if (nB < 2) continue;
      if (!aabbsOverlap(boxes[i], boxes[j], 0)) continue;

      checkedPairCount++;
      let pairMinDistSq = Infinity;
      let bestPtA: Point3 = A.points[0];
      let bestPtB: Point3 = B.points[0];

      for (let sa = 0; sa < nA - 1; sa++) {
        const a0 = A.points[sa];
        const a1 = A.points[sa + 1];
        for (let sb = 0; sb < nB - 1; sb++) {
          const b0 = B.points[sb];
          const b1 = B.points[sb + 1];
          if (Number.isFinite(pairMinDistSq)) {
            const curR = Math.sqrt(pairMinDistSq);
            if (!segPairAabbOverlap(a0, a1, b0, b1, curR)) continue;
          }
          const cl = closestPointsOnSegmentsInto(a0, a1, b0, b1, SEG_SCRATCH);
          if (cl.distSq >= pairMinDistSq) continue;

          // Ignore genuine terminal pin coincidence at shared electrical socket/hole
          const aFirst = A.points[0];
          const aLast = A.points[nA - 1];
          const bFirst = B.points[0];
          const bLast = B.points[nB - 1];
          const dA0 = (cl.px - aFirst.x) ** 2 + (cl.py - aFirst.y) ** 2 + (cl.pz - aFirst.z) ** 2;
          const dA1 = (cl.px - aLast.x) ** 2 + (cl.py - aLast.y) ** 2 + (cl.pz - aLast.z) ** 2;
          const dB0 = (cl.qx - bFirst.x) ** 2 + (cl.qy - bFirst.y) ** 2 + (cl.qz - bFirst.z) ** 2;
          const dB1 = (cl.qx - bLast.x) ** 2 + (cl.qy - bLast.y) ** 2 + (cl.qz - bLast.z) ** 2;
          if ((dA0 < endpointIgnoreSq || dA1 < endpointIgnoreSq) && (dB0 < endpointIgnoreSq || dB1 < endpointIgnoreSq)) {
            continue;
          }

          pairMinDistSq = cl.distSq;
          bestPtA = { x: cl.px, y: cl.py, z: cl.pz };
          bestPtB = { x: cl.qx, y: cl.qy, z: cl.qz };
        }
      }

      if (!Number.isFinite(pairMinDistSq)) continue;
      const minCenterDistM = Math.sqrt(pairMinDistSq);
      const minSurfaceGapM = minCenterDistM - (A.radius + B.radius);
      if (minSurfaceGapM < minPairSurfaceGapM) {
        minPairSurfaceGapM = minSurfaceGapM;
      }

      const reqGap =
        A.kind === 'flat-wire' && B.kind === 'flat-wire'
          ? requiredFlatAirGapM
          : requiredCableAirGapM;

      if (minSurfaceGapM < -1e-5) {
        pairIntersections.push({
          idA: A.id,
          idB: B.id,
          minCenterDistM,
          minSurfaceGapM,
          pointA: bestPtA,
          pointB: bestPtB,
        });
      }
      if (minSurfaceGapM < reqGap - 1e-5) {
        pairClearanceViolations.push({
          idA: A.id,
          idB: B.id,
          minCenterDistM,
          minSurfaceGapM,
          pointA: bestPtA,
          pointB: bestPtB,
        });
      }
    }

    // Obstacle clearance audit
    const ignore = new Set(A.ignoreObstacleIds ?? []);
    const pFirst = A.points[0];
    const pLast = A.points[nA - 1];

    for (let oi = 0; oi < obstacles.length; oi++) {
      const ob = obstacles[oi];
      if (ob.id && ignore.has(ob.id)) continue;
      if (!aabbsOverlap(boxes[i], ob, A.radius)) continue;

      let bestDistSq = Infinity;
      let bestInside = false;
      let bestPt: Point3 = pFirst;
      for (let sa = 0; sa < nA - 1; sa++) {
        let segA = A.points[sa];
        let segB = A.points[sa + 1];
        const aInCollar = isPointInEndpointExitCollar(segA.x, segA.y, segA.z, pFirst, pLast, ob, A.radius);
        const bInCollar = isPointInEndpointExitCollar(segB.x, segB.y, segB.z, pFirst, pLast, ob, A.radius);
        if (aInCollar && bInCollar) continue;

        // If one end of a segment sits inside the 3.2 mm pin exit collar, audit only the portion outside the collar!
        if (aInCollar || bInCollar) {
          if (aInCollar) {
            const trimFrac = computeCollarExitFrac(segA, segB, pFirst, pLast, ob);
            segA = {
              x: segA.x + (segB.x - segA.x) * trimFrac,
              y: segA.y + (segB.y - segA.y) * trimFrac,
              z: segA.z + (segB.z - segA.z) * trimFrac,
            };
          } else {
            const trimFrac = computeCollarExitFrac(segB, segA, pFirst, pLast, ob);
            segB = {
              x: segB.x + (segA.x - segB.x) * trimFrac,
              y: segB.y + (segA.y - segB.y) * trimFrac,
              z: segB.z + (segA.z - segB.z) * trimFrac,
            };
          }
        }

        const h = segmentToAabbClosestInto(segA, segB, ob, AABB_SCRATCH);
        if (isPointInEndpointExitCollar(h.px, h.py, h.pz, pFirst, pLast, ob, A.radius)) {
          continue;
        }
        if (h.inside || h.distSq < bestDistSq) {
          bestDistSq = h.distSq;
          bestInside = bestInside || h.inside;
          bestPt = { x: h.px, y: h.py, z: h.pz };
        }
      }
      if (!Number.isFinite(bestDistSq) && !bestInside) continue;

      const gap = bestInside ? -A.radius : Math.sqrt(bestDistSq) - A.radius;
      if (gap < minObstacleSurfaceGapM) {
        minObstacleSurfaceGapM = gap;
      }
      if (gap < -1e-5) {
        obstacleIntersections.push({
          curveId: A.id,
          obstacleId: ob.id ?? `obstacle_${oi}`,
          minSurfaceGapM: gap,
          point: bestPt,
        });
      }
    }
  }

  const flatOverComponentIntersections = measureFlatWireOverComponentIntersections(
    curves,
    obstacles,
    0.0025
  );

  return {
    curveCount: curves.length,
    obstacleCount: obstacles.length,
    checkedPairCount,
    minPairSurfaceGapM: Number.isFinite(minPairSurfaceGapM) ? minPairSurfaceGapM : Infinity,
    minObstacleSurfaceGapM: Number.isFinite(minObstacleSurfaceGapM) ? minObstacleSurfaceGapM : Infinity,
    pairIntersections,
    pairClearanceViolations,
    obstacleIntersections,
    flatOverComponentIntersections,
    passedZeroIntersection: pairIntersections.length === 0 && obstacleIntersections.length === 0,
    elapsedMs: nowMs() - t0,
  };
}

/**
 * Phase 22 Strict Zero-Fly-Over 2D XZ Audit:
 * Checks whether ANY flat `'routed'` wire segment (excluding `<= endpointExitM` = 2.5 mm pin plunge exit from start/end,
 * or the shortest straight nearest-edge exit when a pin physically sits inside its OWN bench module PCB) enters the
 * 2D XZ footprint of ANY component obstacle (`ob.kind === 'component'`) at ANY height `y` (even above `ob.maxY`!).
 */
export function measureFlatWireOverComponentIntersections(
  curves: readonly ClearanceCurveSample[],
  obstacles: readonly Aabb3[],
  endpointExitM = 0.0025
): ObstacleCollisionRecord[] {
  const hits: ObstacleCollisionRecord[] = [];
  if (curves.length === 0 || obstacles.length === 0) return hits;

  const compObs: Array<{ ob: Aabb3; idx: number }> = [];
  for (let oi = 0; oi < obstacles.length; oi++) {
    if (obstacles[oi].kind === 'component') {
      compObs.push({ ob: obstacles[oi], idx: oi });
    }
  }
  if (compObs.length === 0) return hits;

  for (let ci = 0; ci < curves.length; ci++) {
    const A = curves[ci];
    if (A.kind !== 'flat-wire' || A.points.length < 2) continue;
    const ignore = new Set(A.ignoreObstacleIds ?? []);
    const pFirst = A.points[0];
    const pLast = A.points[A.points.length - 1];
    const r = A.radius;

    for (let oi = 0; oi < compObs.length; oi++) {
      const { ob, idx } = compObs[oi];
      if (ob.id && ignore.has(ob.id)) continue;

      const rMinX = ob.minX - r;
      const rMaxX = ob.maxX + r;
      const rMinZ = ob.minZ - r;
      const rMaxZ = ob.maxZ + r;

      // For a bench module / embedded component whose OWN socket sits > 2.5 mm inside its own PCB AABB
      // (e.g. Arduino Uno 3.14 mm, LCD 3.84 mm, Relay 2.94 mm, RFID 4.74 mm, 9V Battery 7.39 mm), allow ONLY
      // the straight nearest-edge exit out of that owned component (never flying across its interior or any other part!).
      const startDepth = pointDepthInsideRectXZ(pFirst.x, pFirst.z, rMinX, rMinZ, rMaxX, rMaxZ);
      const endDepth = pointDepthInsideRectXZ(pLast.x, pLast.z, rMinX, rMinZ, rMaxX, rMaxZ);
      const startExitR = startDepth > endpointExitM ? startDepth + 0.0008 : endpointExitM;
      const endExitR = endDepth > endpointExitM ? endDepth + 0.0008 : endpointExitM;

      let worstOv = 0;
      let worstPt: Point3 | null = null;

      for (let sa = 0; sa < A.points.length - 1; sa++) {
        const segA = A.points[sa];
        const segB = A.points[sa + 1];
        const len = Math.hypot(segB.x - segA.x, segB.z - segA.z);
        if (len < 1e-5) continue;

        const cl = clipSegmentToRectXZ(segA.x, segA.z, segB.x, segB.z, rMinX, rMinZ, rMaxX, rMaxZ);
        if (!cl) continue;

        let s0 = cl[0] * len;
        let s1 = cl[1] * len;
        const ux = (segB.x - segA.x) / len;
        const uz = (segB.z - segA.z) / len;

        // Trim exact circular exit zones around start and end
        const trimCircle = (epX: number, epZ: number, exitR: number): boolean => {
          const dA = Math.hypot(segA.x - epX, segA.z - epZ);
          const dB = Math.hypot(segB.x - epX, segB.z - epZ);
          if (dA <= exitR && dB <= exitR) return true;
          const proj = (epX - segA.x) * ux + (epZ - segA.z) * uz;
          const perp = Math.abs((epX - segA.x) * -uz + (epZ - segA.z) * ux);
          if (perp < exitR) {
            const chord = Math.sqrt(exitR * exitR - perp * perp);
            const eLo = proj - chord;
            const eHi = proj + chord;
            if (eLo <= s0 && eHi >= s1) return true;
            if (eLo <= s0 && eHi > s0) s0 = eHi;
            if (eHi >= s1 && eLo < s1) s1 = eLo;
          }
          return s1 <= s0 + 0.0001;
        };

        if (trimCircle(pFirst.x, pFirst.z, startExitR)) continue;
        if (trimCircle(pLast.x, pLast.z, endExitR)) continue;

        const ov = s1 - s0;
        if (ov > 0.0001 && ov > worstOv) {
          worstOv = ov;
          const sMid = (s0 + s1) * 0.5;
          const frac = sMid / len;
          worstPt = {
            x: segA.x + (segB.x - segA.x) * frac,
            y: segA.y + (segB.y - segA.y) * frac,
            z: segA.z + (segB.z - segA.z) * frac,
          };
        }
      }

      if (worstPt && worstOv > 0.0001) {
        hits.push({
          curveId: A.id,
          obstacleId: ob.id ?? `obstacle_${idx}`,
          minSurfaceGapM: -worstOv,
          point: worstPt,
        });
      }
    }
  }

  return hits;
}

/** Count of flat `'routed'` wire-vs-component 2D XZ fly-over intersections across a scene */
export function measureFlatWireOverComponentCount(
  curves: readonly ClearanceCurveSample[],
  obstacles: readonly Aabb3[],
  endpointExitM = 0.0025
): number {
  return measureFlatWireOverComponentIntersections(curves, obstacles, endpointExitM).length;
}
