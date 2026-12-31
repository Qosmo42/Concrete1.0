/**
 * CircuitLoft — Phase 12 True Free-Form Geometric 2D Schematic Wire Graph & T-Junction Compiler
 *
 * Implements authentic EDA schematic connectivity (Proteus ISIS / OrCAD PSpice / KiCad semantics):
 *  - Wires may start/end anywhere: on a component lead tip, mid-segment on any existing wire
 *    (automatic T-junction!), or on any empty 20px grid point (free bus rail / stub).
 *  - Orthogonal wires that merely cross in the middle without an endpoint touching do NOT short!
 *  - Computes `junctionPoints` STRICTLY where >= 3 wire/pin branches meet (ZERO dots on normal leads!).
 *  - Computes `floatingPinKeys` & `wireEndpoints` for exact Kirchhoff Current Law (KCL) open-circuit detection.
 */

import { getSchematicPinWorldPos, getSchematicSymbolDef } from './pinDefinitions';
import {
  computeRoundWireMetrics,
  computeSchematicWireAutoLengthMm,
  isResistiveConductorWire,
  type CompiledResistiveWire,
} from '../wirePhysics';
import {
  makeSchematicPinKey,
  type SchematicDocument,
  type SchematicJunctionPoint,
  type SchematicPinSide,
  type SchematicSymbolNode,
  type SchematicVisualMode,
  type SchematicWireEdge,
} from './types';

export const WIRE_SNAP_TOL_PX = 6;

class DisjointSet {
  private parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x);
    if (!p) {
      this.parent.set(x, x);
      return x;
    }
    while (p !== this.parent.get(p)) {
      p = this.parent.get(p)!;
    }
    let cur = x;
    while (cur !== p) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, p);
      cur = next;
    }
    return p;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

export interface PointSegmentProjection {
  dist: number;
  projX: number;
  projY: number;
  t: number;
}

export function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): PointSegmentProjection {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) {
    return { dist: Math.hypot(px - x1, py - y1), projX: x1, projY: y1, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return { dist: Math.hypot(px - projX, py - projY), projX, projY, t };
}

export interface PolylineHitResult {
  hit: boolean;
  dist: number;
  isEndpoint: boolean;
  segIdx: number;
  projX: number;
  projY: number;
}

export function pointOnPolyline(
  px: number,
  py: number,
  pts: Array<[number, number]>,
  tol = WIRE_SNAP_TOL_PX
): PolylineHitResult {
  if (pts.length < 2) {
    return { hit: false, dist: Infinity, isEndpoint: false, segIdx: -1, projX: px, projY: py };
  }
  let bestDist = Infinity;
  let bestSeg = -1;
  let bestX = px;
  let bestY = py;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pointToSegmentDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (p.dist < bestDist) {
      bestDist = p.dist;
      bestSeg = i;
      bestX = p.projX;
      bestY = p.projY;
    }
  }
  const startDist = Math.hypot(px - pts[0][0], py - pts[0][1]);
  const endDist = Math.hypot(px - pts[pts.length - 1][0], py - pts[pts.length - 1][1]);
  return {
    hit: bestDist <= tol,
    dist: bestDist,
    isEndpoint: startDist <= tol || endDist <= tol,
    segIdx: bestSeg,
    projX: bestX,
    projY: bestY,
  };
}

function sideOutwardOffset(side: SchematicPinSide, dist = 20): [number, number] {
  switch (side) {
    case 'bottom':
      return [0, dist];
    case 'top':
      return [0, -dist];
    case 'left':
      return [-dist, 0];
    case 'right':
    default:
      return [dist, 0];
  }
}

function dedupOrthogonal(pts: Array<[number, number]>): Array<[number, number]> {
  const dedup: Array<[number, number]> = [];
  for (const pt of pts) {
    const prev = dedup[dedup.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
      dedup.push([pt[0], pt[1]]);
    }
  }
  if (dedup.length <= 2) return dedup;
  const out: Array<[number, number]> = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const sameX = a[0] === b[0] && b[0] === c[0];
    const sameY = a[1] === b[1] && b[1] === c[1];
    if (!sameX && !sameY) out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

function polylineHitsObstaclePin(
  pts: Array<[number, number]>,
  obstaclePins: ReadonlyArray<[number, number]>
): boolean {
  if (obstaclePins.length === 0 || pts.length < 2) return false;
  const tol = WIRE_SNAP_TOL_PX + 2;
  for (const [ox, oy] of obstaclePins) {
    if (pointOnPolyline(ox, oy, pts, tol).hit) return true;
  }
  return false;
}

/** Route a crisp 90-degree Manhattan polyline honoring each pin's physical outward side while avoiding all unrelated pins. */
function routeOrthogonalPinToPin(
  fp: { x: number; y: number; side: SchematicPinSide },
  tp: { x: number; y: number; side: SchematicPinSide },
  obstaclePins: ReadonlyArray<[number, number]> = []
): Array<[number, number]> {
  const [fdx, fdy] = sideOutwardOffset(fp.side, 20);
  const [tdx, tdy] = sideOutwardOffset(tp.side, 20);
  const s1: [number, number] = [fp.x + fdx, fp.y + fdy];
  const s2: [number, number] = [tp.x + tdx, tp.y + tdy];

  const buildCandidate = (offset: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [[fp.x, fp.y], s1];
    if (fp.side === 'bottom' || fp.side === 'top') {
      const baseY =
        fp.side === 'bottom' && tp.side === 'bottom'
          ? Math.max(s1[1], s2[1])
          : fp.side === 'top' && tp.side === 'top'
            ? Math.min(s1[1], s2[1])
            : s1[1];
      const routeY = baseY + offset;
      pts.push([s1[0], routeY], [s2[0], routeY]);
    } else {
      const baseX = Math.round((s1[0] + s2[0]) / 40) * 20;
      const midX = baseX + offset;
      pts.push([midX, s1[1]], [midX, s2[1]]);
    }
    pts.push(s2, [tp.x, tp.y]);
    return dedupOrthogonal(pts);
  };

  if (s1[0] === s2[0] && s1[1] === s2[1]) {
    return dedupOrthogonal([[fp.x, fp.y], s1, [tp.x, tp.y]]);
  }

  const offsets =
    fp.side === 'top'
      ? [0, -20, -40, -60, 20, 40, -80, 60]
      : [0, 20, 40, 60, -20, -40, 80, -60];

  let fallback: Array<[number, number]> | null = null;
  for (const off of offsets) {
    const cand = buildCandidate(off);
    if (!fallback) fallback = cand;
    if (!polylineHitsObstaclePin(cand, obstaclePins)) {
      return cand;
    }
  }
  return fallback ?? buildCandidate(0);
}

/** Collect all world-space pin coordinates in `nodeById` other than the wire's own start & end pins. */
function collectUnrelatedPinCoords(
  nodeById: Map<string, SchematicSymbolNode>,
  visualMode: SchematicVisualMode,
  fp: { x: number; y: number },
  tp: { x: number; y: number }
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const n of nodeById.values()) {
    const def = getSchematicSymbolDef(n.catalogId, visualMode);
    for (const spec of def.pins) {
      const wp = getSchematicPinWorldPos(n, spec.pinId, visualMode);
      if (!wp) continue;
      if ((wp.x === fp.x && wp.y === fp.y) || (wp.x === tp.x && wp.y === tp.y)) continue;
      out.push([wp.x, wp.y]);
    }
  }
  return out;
}

/** Determine whether a pin-to-pin wire needs physical-mode auto-rerouting because its pins moved from IEEE coordinates. */
function isWirePhysicalAutoRerouted(
  wire: SchematicWireEdge,
  nodeById: Map<string, SchematicSymbolNode>,
  visualMode: SchematicVisualMode
): boolean {
  if (visualMode !== 'physical') return false;
  if (!wire.fromNodeId || !wire.fromPinId || !wire.toNodeId || !wire.toPinId) return false;
  const fn = nodeById.get(wire.fromNodeId);
  const tn = nodeById.get(wire.toNodeId);
  if (!fn || !tn) return false;
  const fp = getSchematicPinWorldPos(fn, wire.fromPinId, 'physical');
  const tp = getSchematicPinWorldPos(tn, wire.toPinId, 'physical');
  if (!fp || !tp) return false;
  const fpIeee = getSchematicPinWorldPos(fn, wire.fromPinId, 'ieee');
  const tpIeee = getSchematicPinWorldPos(tn, wire.toPinId, 'ieee');
  const endpointMoved =
    (fpIeee && (fpIeee.x !== fp.x || fpIeee.y !== fp.y)) ||
    (tpIeee && (tpIeee.x !== tp.x || tpIeee.y !== tp.y));
  if (!endpointMoved) return false;
  return (
    !wire.points ||
    wire.points.length < 2 ||
    wire.points[0][0] !== fp.x ||
    wire.points[0][1] !== fp.y ||
    wire.points[wire.points.length - 1][0] !== tp.x ||
    wire.points[wire.points.length - 1][1] !== tp.y
  );
}

/** Connect a moved physical pin cleanly to an existing point using a 90-degree exit stub along `pin.side`. */
function bridgePinToPoint(
  pin: { x: number; y: number; side: SchematicPinSide },
  target: [number, number]
): Array<[number, number]> {
  if (pin.x === target[0] && pin.y === target[1]) return [target];
  const [dx, dy] = sideOutwardOffset(pin.side, 20);
  const stub: [number, number] = [pin.x + dx, pin.y + dy];
  const corner: [number, number] =
    pin.side === 'bottom' || pin.side === 'top'
      ? [target[0], stub[1]]
      : [stub[0], target[1]];
  return dedupOrthogonal([[pin.x, pin.y], stub, corner, target]);
}

/**
 * Resolve the complete ordered geometric polyline `[(x0,y0), ..., (xN,yN)]` of any wire,
 * supporting both free-form `wire.points` and pin-referenced `fromNodeId/toNodeId + waypoints`,
 * in both IEEE Schematic and Physical-2D pinout modes.
 */
export function getWirePolyline(
  wire: SchematicWireEdge,
  nodeById: Map<string, SchematicSymbolNode>,
  visualMode: SchematicVisualMode = 'ieee'
): Array<[number, number]> {
  const fn = wire.fromNodeId ? nodeById.get(wire.fromNodeId) : undefined;
  const tn = wire.toNodeId ? nodeById.get(wire.toNodeId) : undefined;
  const fp = fn && wire.fromPinId ? getSchematicPinWorldPos(fn, wire.fromPinId, visualMode) : null;
  const tp = tn && wire.toPinId ? getSchematicPinWorldPos(tn, wire.toPinId, visualMode) : null;

  if (visualMode === 'physical' && fp && tp && isWirePhysicalAutoRerouted(wire, nodeById, 'physical')) {
    const obstacles = collectUnrelatedPinCoords(nodeById, 'physical', fp, tp);
    return routeOrthogonalPinToPin(fp, tp, obstacles);
  }

  if (wire.points && wire.points.length >= 2) {
    if (visualMode === 'ieee') return wire.points;
    let out: Array<[number, number]> = wire.points;
    if (fp && (out[0][0] !== fp.x || out[0][1] !== fp.y)) {
      const prefix = bridgePinToPoint(fp, out[0]);
      out = [...prefix.slice(0, -1), ...out];
    }
    if (tp && (out[out.length - 1][0] !== tp.x || out[out.length - 1][1] !== tp.y)) {
      const suffix = bridgePinToPoint(tp, out[out.length - 1]).reverse();
      out = [...out, ...suffix.slice(1)];
    }
    return dedupOrthogonal(out);
  }

  const pts: Array<[number, number]> = [];
  if (fp) pts.push([fp.x, fp.y]);
  if (wire.waypoints && wire.waypoints.length > 0) {
    for (const wp of wire.waypoints) pts.push([wp[0], wp[1]]);
  }
  if (tp) pts.push([tp.x, tp.y]);
  return pts;
}

export interface WireEndpointTopology {
  startPins: string[];
  endPins: string[];
  startOtherWires: number;
  endOtherWires: number;
  startPt: [number, number] | null;
  endPt: [number, number] | null;
}

export interface CompiledSchematicTopology {
  pinToSchematicNet: Record<string, string>;
  wireToSchematicNet: Record<string, string>;
  junctionPoints: SchematicJunctionPoint[];
  floatingPinKeys: Record<string, boolean>;
  netPinCounts: Record<string, number>;
  pinDegreeByKey: Record<string, number>;
  wireEndpoints: Record<string, WireEndpointTopology>;
  resistiveWires?: CompiledResistiveWire[];
}

interface PinWorldEntry {
  pinKey: string;
  nodeId: string;
  pinId: string;
  x: number;
  y: number;
  node: SchematicSymbolNode;
}

export function compileSchematicTopology(doc: SchematicDocument): CompiledSchematicTopology {
  const uf = new DisjointSet();
  const mode: SchematicVisualMode = doc.visualMode ?? 'ieee';
  const nodeById = new Map<string, SchematicSymbolNode>(doc.nodes.map((n) => [n.id, n]));

  // 1. Collect all world-space symbol pins & unify all `sym-gnd` nodes into one GND root
  const pinEntries: PinWorldEntry[] = [];
  const pinByKey = new Map<string, PinWorldEntry>();
  const gndNodes = doc.nodes.filter((n) => n.sourceKind === 'gnd');
  const masterGndId = gndNodes.length > 0 ? `P:${makeSchematicPinKey(gndNodes[0].id, 'GND')}` : null;

  for (const node of doc.nodes) {
    const def = getSchematicSymbolDef(node.catalogId, mode);
    for (const spec of def.pins) {
      const wp = getSchematicPinWorldPos(node, spec.pinId, mode);
      if (!wp) continue;
      const pinKey = makeSchematicPinKey(node.id, spec.pinId);
      const entry: PinWorldEntry = {
        pinKey,
        nodeId: node.id,
        pinId: spec.pinId,
        x: wp.x,
        y: wp.y,
        node,
      };
      pinEntries.push(entry);
      pinByKey.set(pinKey, entry);
      const ufId = `P:${pinKey}`;
      uf.find(ufId);
      if (node.sourceKind === 'gnd' && masterGndId) {
        uf.union(masterGndId, ufId);
      }
    }
  }

  // 2. Collect all wire polylines (resistive wires keep distinct start/end nodes WS:/WE: so R = rho*L/A stamps cleanly!)
  const wirePolys: Array<{
    wire: SchematicWireEdge;
    pts: Array<[number, number]>;
    isResistive: boolean;
    physicalAutoRerouted: boolean;
  }> = [];
  for (const w of doc.wires) {
    const pts = getWirePolyline(w, nodeById, mode);
    const isResistive = isResistiveConductorWire(w.conductor);
    const physicalAutoRerouted = isWirePhysicalAutoRerouted(w, nodeById, mode);
    if (isResistive) {
      uf.find(`WS:${w.id}`);
      uf.find(`WE:${w.id}`);
    } else {
      uf.find(`W:${w.id}`);
    }
    wirePolys.push({ wire: w, pts, isResistive, physicalAutoRerouted });
  }

  // Track pin attachment degrees & wire endpoint connectivity for KCL & junction detection
  const pinAttachedWires = new Map<string, Set<string>>();
  const pinDirectTouchingPins = new Map<string, Set<string>>();
  const wireStartPins = new Map<string, Set<string>>();
  const wireEndPins = new Map<string, Set<string>>();
  const wireStartOtherWires = new Map<string, Set<string>>();
  const wireEndOtherWires = new Map<string, Set<string>>();

  const addPinWire = (pinKey: string, wireId: string) => {
    let set = pinAttachedWires.get(pinKey);
    if (!set) {
      set = new Set();
      pinAttachedWires.set(pinKey, set);
    }
    set.add(wireId);
  };

  for (const w of doc.wires) {
    wireStartPins.set(w.id, new Set());
    wireEndPins.set(w.id, new Set());
    wireStartOtherWires.set(w.id, new Set());
    wireEndOtherWires.set(w.id, new Set());
  }

  // 3. Direct pin-to-pin contact (when two leads touch tip-to-tip with zero wire between them)
  for (let i = 0; i < pinEntries.length; i++) {
    const a = pinEntries[i];
    for (let j = i + 1; j < pinEntries.length; j++) {
      const b = pinEntries[j];
      if (a.nodeId === b.nodeId) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) <= WIRE_SNAP_TOL_PX) {
        uf.union(`P:${a.pinKey}`, `P:${b.pinKey}`);
        let sa = pinDirectTouchingPins.get(a.pinKey);
        if (!sa) {
          sa = new Set();
          pinDirectTouchingPins.set(a.pinKey, sa);
        }
        sa.add(b.pinKey);
        let sb = pinDirectTouchingPins.get(b.pinKey);
        if (!sb) {
          sb = new Set();
          pinDirectTouchingPins.set(b.pinKey, sb);
        }
        sb.add(a.pinKey);
      }
    }
  }

  // 4. Wire-to-Pin electrical unions (explicit refs + geometric segment proximity <= 6px)
  for (const { wire, pts, isResistive, physicalAutoRerouted } of wirePolys) {
    const wStartUf = isResistive ? `WS:${wire.id}` : `W:${wire.id}`;
    const wEndUf = isResistive ? `WE:${wire.id}` : `W:${wire.id}`;
    if (wire.fromNodeId && wire.fromPinId) {
      const pk = makeSchematicPinKey(wire.fromNodeId, wire.fromPinId);
      if (pinByKey.has(pk)) {
        uf.union(wStartUf, `P:${pk}`);
        addPinWire(pk, wire.id);
        wireStartPins.get(wire.id)!.add(pk);
      }
    }
    if (wire.toNodeId && wire.toPinId) {
      const pk = makeSchematicPinKey(wire.toNodeId, wire.toPinId);
      if (pinByKey.has(pk)) {
        uf.union(wEndUf, `P:${pk}`);
        addPinWire(pk, wire.id);
        wireEndPins.get(wire.id)!.add(pk);
      }
    }

    // Never create phantom mid-segment shorts when visually auto-rerouting an explicit pin-to-pin wire in Physical-2D mode!
    if (pts.length >= 2 && !physicalAutoRerouted) {
      const startPt = pts[0];
      const endPt = pts[pts.length - 1];
      for (const pin of pinEntries) {
        const hit = pointOnPolyline(pin.x, pin.y, pts, WIRE_SNAP_TOL_PX);
        if (hit.hit) {
          const dStart = Math.hypot(pin.x - startPt[0], pin.y - startPt[1]);
          const dEnd = Math.hypot(pin.x - endPt[0], pin.y - endPt[1]);
          uf.union(dStart <= dEnd ? wStartUf : wEndUf, `P:${pin.pinKey}`);
          addPinWire(pin.pinKey, wire.id);
          if (dStart <= WIRE_SNAP_TOL_PX) {
            wireStartPins.get(wire.id)!.add(pin.pinKey);
          }
          if (dEnd <= WIRE_SNAP_TOL_PX) {
            wireEndPins.get(wire.id)!.add(pin.pinKey);
          }
        }
      }
    }
  }

  // 5. Wire-to-Wire electrical unions (endpoint of A touches ANY segment of B, or vice-versa; crossings ignored!)
  for (let i = 0; i < wirePolys.length; i++) {
    const a = wirePolys[i];
    if (a.pts.length < 2) continue;
    const aStart = a.pts[0];
    const aEnd = a.pts[a.pts.length - 1];
    const aStartUf = a.isResistive ? `WS:${a.wire.id}` : `W:${a.wire.id}`;
    const aEndUf = a.isResistive ? `WE:${a.wire.id}` : `W:${a.wire.id}`;

    for (let j = i + 1; j < wirePolys.length; j++) {
      const b = wirePolys[j];
      if (b.pts.length < 2) continue;
      const bStart = b.pts[0];
      const bEnd = b.pts[b.pts.length - 1];
      const bStartUf = b.isResistive ? `WS:${b.wire.id}` : `W:${b.wire.id}`;
      const bEndUf = b.isResistive ? `WE:${b.wire.id}` : `W:${b.wire.id}`;

      // Skip accidental mid-segment T-touch unions between visually auto-rerouted physical wires
      // (their explicit pin connections are already unified via Step 4!).
      if (a.physicalAutoRerouted && b.physicalAutoRerouted) continue;

      const aStartOnB = b.physicalAutoRerouted
        ? { hit: false }
        : pointOnPolyline(aStart[0], aStart[1], b.pts, WIRE_SNAP_TOL_PX);
      const aEndOnB = b.physicalAutoRerouted
        ? { hit: false }
        : pointOnPolyline(aEnd[0], aEnd[1], b.pts, WIRE_SNAP_TOL_PX);
      const bStartOnA = a.physicalAutoRerouted
        ? { hit: false }
        : pointOnPolyline(bStart[0], bStart[1], a.pts, WIRE_SNAP_TOL_PX);
      const bEndOnA = a.physicalAutoRerouted
        ? { hit: false }
        : pointOnPolyline(bEnd[0], bEnd[1], a.pts, WIRE_SNAP_TOL_PX);

      const pickBUf = (px: number, py: number) =>
        !b.isResistive
          ? bStartUf
          : Math.hypot(px - bStart[0], py - bStart[1]) <= Math.hypot(px - bEnd[0], py - bEnd[1])
            ? bStartUf
            : bEndUf;
      const pickAUf = (px: number, py: number) =>
        !a.isResistive
          ? aStartUf
          : Math.hypot(px - aStart[0], py - aStart[1]) <= Math.hypot(px - aEnd[0], py - aEnd[1])
            ? aStartUf
            : aEndUf;

      if (aStartOnB.hit) {
        uf.union(aStartUf, pickBUf(aStart[0], aStart[1]));
        wireStartOtherWires.get(a.wire.id)!.add(b.wire.id);
      }
      if (aEndOnB.hit) {
        uf.union(aEndUf, pickBUf(aEnd[0], aEnd[1]));
        wireEndOtherWires.get(a.wire.id)!.add(b.wire.id);
      }
      if (bStartOnA.hit) {
        uf.union(bStartUf, pickAUf(bStart[0], bStart[1]));
        wireStartOtherWires.get(b.wire.id)!.add(a.wire.id);
      }
      if (bEndOnA.hit) {
        uf.union(bEndUf, pickAUf(bEnd[0], bEnd[1]));
        wireEndOtherWires.get(b.wire.id)!.add(a.wire.id);
      }
    }
  }

  // 6. Assign canonical readable net names ('GND', '+V', 'N1', 'N2', ...)
  const rootToName = new Map<string, string>();
  const dcSources = doc.nodes.filter((n) => n.sourceKind === 'dc-psu');
  const acSources = doc.nodes.filter((n) => n.sourceKind === 'ac-source');

  let gndRoot: string | null = masterGndId ? uf.find(masterGndId) : null;
  if (!gndRoot && dcSources.length > 0) {
    gndRoot = uf.find(`P:${makeSchematicPinKey(dcSources[0].id, '-')}`);
  }
  if (!gndRoot && acSources.length > 0) {
    gndRoot = uf.find(`P:${makeSchematicPinKey(acSources[0].id, 'N')}`);
  }
  if (!gndRoot) {
    const firstMcu = doc.nodes.find(
      (n) => n.catalogId === 'arduino-uno-r3' || n.catalogId === 'esp32-devkit-v1'
    );
    if (firstMcu) {
      const gPin = firstMcu.catalogId === 'arduino-uno-r3' ? 'GND1' : 'GND_B';
      gndRoot = uf.find(`P:${makeSchematicPinKey(firstMcu.id, gPin)}`);
    }
  }
  if (gndRoot) rootToName.set(gndRoot, 'GND');

  if (dcSources.length > 0) {
    const posRoot = uf.find(`P:${makeSchematicPinKey(dcSources[0].id, '+')}`);
    if (posRoot !== gndRoot) {
      rootToName.set(posRoot, '+V');
    }
  }

  let netSeq = 1;
  const resolveNetName = (ufId: string): string => {
    const root = uf.find(ufId);
    let name = rootToName.get(root);
    if (!name) {
      name = `N${netSeq++}`;
      rootToName.set(root, name);
    }
    return name;
  };

  const pinToSchematicNet: Record<string, string> = {};
  const netPinCounts: Record<string, number> = {};
  for (const pin of pinEntries) {
    const netName = resolveNetName(`P:${pin.pinKey}`);
    pinToSchematicNet[pin.pinKey] = netName;
    netPinCounts[netName] = (netPinCounts[netName] ?? 0) + 1;
  }

  const wireToSchematicNet: Record<string, string> = {};
  const resistiveWires: CompiledResistiveWire[] = [];
  const resistiveBridgedNets = new Set<string>();
  for (const { wire, pts, isResistive } of wirePolys) {
    if (isResistive) {
      const startNetId = resolveNetName(`WS:${wire.id}`);
      const endNetId = resolveNetName(`WE:${wire.id}`);
      wireToSchematicNet[wire.id] = startNetId;
      if (startNetId !== endNetId) {
        const autoLenMm = computeSchematicWireAutoLengthMm(pts);
        const lengthMm =
          typeof wire.conductor?.customLengthMm === 'number' &&
          Number.isFinite(wire.conductor.customLengthMm) &&
          wire.conductor.customLengthMm > 0
            ? wire.conductor.customLengthMm
            : autoLenMm;
        const metrics = computeRoundWireMetrics({
          material: wire.conductor?.material,
          diameterMm: wire.conductor?.diameterMm,
          lengthMm,
        });
        resistiveWires.push({
          wireId: wire.id,
          startNetId,
          endNetId,
          resistanceOhms: metrics.resistanceOhms,
          lengthMm: metrics.lengthMm,
          diameterMm: wire.conductor?.diameterMm ?? 0.644,
          material: metrics.material,
          maxCurrentA: metrics.maxCurrentA,
        });
        resistiveBridgedNets.add(startNetId);
        resistiveBridgedNets.add(endNetId);
      }
    } else {
      wireToSchematicNet[wire.id] = resolveNetName(`W:${wire.id}`);
    }
  }

  // 7. Compute pin degrees & floatingPinKeys (unwired OR lone pin on an isolated net)
  const pinDegreeByKey: Record<string, number> = {};
  const floatingPinKeys: Record<string, boolean> = {};
  for (const pin of pinEntries) {
    const deg =
      (pinAttachedWires.get(pin.pinKey)?.size ?? 0) +
      (pinDirectTouchingPins.get(pin.pinKey)?.size ?? 0);
    pinDegreeByKey[pin.pinKey] = deg;

    if (pin.node.sourceKind === 'gnd') {
      floatingPinKeys[pin.pinKey] = false;
    } else if (pin.node.sourceKind === 'dc-psu' || pin.node.sourceKind === 'ac-source') {
      floatingPinKeys[pin.pinKey] = false;
    } else {
      const netName = pinToSchematicNet[pin.pinKey];
      const countOnNet = netPinCounts[netName] ?? 0;
      floatingPinKeys[pin.pinKey] = deg === 0 || (countOnNet <= 1 && !resistiveBridgedNets.has(netName));
    }
  }

  // 8. Compute EXACT T-junction dots ONLY where >= 3 wire/pin branches meet!
  const candidates: Array<{ x: number; y: number; netName: string }> = [];
  const addCandidate = (x: number, y: number, netName: string) => {
    for (const existing of candidates) {
      if (Math.hypot(existing.x - x, existing.y - y) <= WIRE_SNAP_TOL_PX) {
        return;
      }
    }
    candidates.push({ x: Math.round(x), y: Math.round(y), netName });
  };

  for (const pin of pinEntries) {
    addCandidate(pin.x, pin.y, pinToSchematicNet[pin.pinKey]);
  }
  for (const { wire, pts } of wirePolys) {
    if (pts.length < 2) continue;
    const netName = wireToSchematicNet[wire.id];
    addCandidate(pts[0][0], pts[0][1], netName);
    addCandidate(pts[pts.length - 1][0], pts[pts.length - 1][1], netName);
  }

  const junctionPoints: SchematicJunctionPoint[] = [];
  for (const cand of candidates) {
    let branches = 0;

    for (const pin of pinEntries) {
      if (Math.hypot(pin.x - cand.x, pin.y - cand.y) <= WIRE_SNAP_TOL_PX) {
        branches += 1;
      }
    }

    for (const { pts } of wirePolys) {
      if (pts.length < 2) continue;
      const hitStart = Math.hypot(pts[0][0] - cand.x, pts[0][1] - cand.y) <= WIRE_SNAP_TOL_PX;
      const hitEnd =
        Math.hypot(pts[pts.length - 1][0] - cand.x, pts[pts.length - 1][1] - cand.y) <=
        WIRE_SNAP_TOL_PX;
      if (hitStart) branches += 1;
      if (hitEnd) branches += 1;
      if (!hitStart && !hitEnd) {
        const hitMid = pointOnPolyline(cand.x, cand.y, pts, WIRE_SNAP_TOL_PX);
        if (hitMid.hit) {
          // Wire runs straight through cand -> 2 opposing branch directions!
          branches += 2;
        }
      }
    }

    if (branches >= 3) {
      junctionPoints.push({ x: cand.x, y: cand.y, netName: cand.netName });
    }
  }

  // 9. Export wire endpoint topology for exact KCL stub/open-end branch current analysis
  const wireEndpoints: Record<string, WireEndpointTopology> = {};
  for (const { wire, pts } of wirePolys) {
    wireEndpoints[wire.id] = {
      startPins: Array.from(wireStartPins.get(wire.id) ?? []),
      endPins: Array.from(wireEndPins.get(wire.id) ?? []),
      startOtherWires: wireStartOtherWires.get(wire.id)?.size ?? 0,
      endOtherWires: wireEndOtherWires.get(wire.id)?.size ?? 0,
      startPt: pts.length >= 2 ? pts[0] : null,
      endPt: pts.length >= 2 ? pts[pts.length - 1] : null,
    };
  }

  return {
    pinToSchematicNet,
    wireToSchematicNet,
    junctionPoints,
    floatingPinKeys,
    netPinCounts,
    pinDegreeByKey,
    wireEndpoints,
    ...(resistiveWires.length > 0 ? { resistiveWires } : {}),
  };
}
