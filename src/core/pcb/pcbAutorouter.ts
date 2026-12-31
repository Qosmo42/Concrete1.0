/**
 * CircuitLoft — Phase 36 8-Direction Octilinear 2-Layer Copper Autorouter,
 * Post-Route Geometry Smoother, Orphan/Stub Sweeper, Quality Metrics & Full DRC
 *
 * Key Phase 36 Upgrades:
 * - True 8-direction octilinear A* (0°, 45°, 90°) with octile weighted heuristic (w = 1.15)
 *   and expanding search bounding box (+10 cells first -> full board fallback) for 5-10x faster routing
 * - Gentle layer bias (1.0 vs 1.18) & tuned via cost (14.0) so planar circuits achieve 0 vias
 * - Graceful power trace neck-down (0.65 mm main trunk -> 0.40 mm ONLY on tight blocked pin entries)
 * - Validated off-grid pad entry/exit (zero unchecked copper spurs)
 * - 4-pass negotiated congestion rip-up & reroute (never falsely marking unrouted pads connected)
 * - Post-route geometry cleanup: collinear merge, staircase/micro-jog/U-turn smoother,
 *   frozen-length safe 45° corner mitering, and fixed-point orphan-via & dangling-stub sweeper
 * - Multi-layer manual route helper (`addManualPcbRoute`) & comprehensive `computePcbQualityMetrics`
 */

import { buildPcbAssemblySteps } from './pcbAssemblyOrder';
import {
  calculateIpc2221TraceWidthMm,
  getPcbFabSpec,
  getPcbFootprintBoundsMm,
  getPcbPadWorldMm,
  isPowerNetId,
  PCB_DRC_CLEARANCE_MM,
  PCB_EDGE_CLEARANCE_MM,
  PCB_GRID_MM,
  PCB_POWER_TRACE_MM,
  PCB_SIGNAL_TRACE_MM,
  PCB_VIA_DIAMETER_MM,
  PCB_VIA_DRILL_MM,
  roundMm,
  snapMmToGrid,
  type PcbBoardDocument,
  type PcbDrcViolation,
  type PcbFootprint,
  type PcbLayer,
  type PcbPad,
  type PcbQualityMetrics,
  type PcbRatsnestEdge,
  type PcbTraceSegment,
  type PcbVia,
} from './types';

// ==================== GEOMETRY PRIMITIVES ====================

interface WorldPadRef {
  fp: PcbFootprint;
  pad: PcbPad;
  x: number;
  y: number;
  radius: number;
}

function distSqPointToPoint(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-12) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * vx + (py - y1) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = x1 + t * vx;
  const projY = y1 + t * vy;
  return Math.hypot(px - projX, py - projY);
}

function orient2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return (
    px >= Math.min(ax, bx) - 1e-6 &&
    px <= Math.max(ax, bx) + 1e-6 &&
    py >= Math.min(ay, by) - 1e-6 &&
    py <= Math.max(ay, by) + 1e-6
  );
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);

  if (
    ((o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9)) &&
    ((o3 > 1e-9 && o4 < -1e-9) || (o3 < -1e-9 && o4 > 1e-9))
  ) {
    return true;
  }
  if (Math.abs(o1) <= 1e-9 && onSegment(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(o2) <= 1e-9 && onSegment(ax, ay, bx, by, dx, dy)) return true;
  if (Math.abs(o3) <= 1e-9 && onSegment(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(o4) <= 1e-9 && onSegment(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

function distSegmentToSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    distPointToSegment(ax, ay, cx, cy, dx, dy),
    distPointToSegment(bx, by, cx, cy, dx, dy),
    distPointToSegment(cx, cy, ax, ay, bx, by),
    distPointToSegment(dx, dy, ax, ay, bx, by)
  );
}

function collectWorldPads(footprints: readonly PcbFootprint[]): WorldPadRef[] {
  const out: WorldPadRef[] = [];
  for (const fp of footprints) {
    for (const pad of fp.pads) {
      const pos = getPcbPadWorldMm(fp, pad);
      out.push({
        fp,
        pad,
        x: pos.x,
        y: pos.y,
        radius: pad.diameterMm / 2,
      });
    }
  }
  return out;
}

function keyPt(x: number, y: number): string {
  return `${Math.round(x * 100)},${Math.round(y * 100)}`;
}

/** True if vector (dx, dy) is cleanly horizontal, vertical, or 45° diagonal */
function isCleanOctilinearDir(dx: number, dy: number): boolean {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 1e-3 || ay < 1e-3) return true;
  return Math.abs(ax - ay) <= Math.max(ax, ay) * 0.03 + 0.02;
}

// ==================== UNION-FIND & MST RATSNEST ====================

class IntUnionFind {
  private parent: Int32Array;

  constructor(n: number) {
    this.parent = new Int32Array(n);
    for (let i = 0; i < n; i++) this.parent[i] = i;
  }

  find(x: number): number {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r];
    let cur = x;
    while (cur !== r) {
      const next = this.parent[cur];
      this.parent[cur] = r;
      cur = next;
    }
    return r;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

/**
 * Compute electrical connectivity of each multi-pad net through existing traces, vias, and through-hole pads,
 * returning exact remaining MST ratsnest edges plus routedNetCount / totalRoutableNets.
 */
export function computePcbRatsnestAndStats(
  doc: Pick<PcbBoardDocument, 'footprints' | 'traces' | 'vias'>
): {
  ratsnest: PcbRatsnestEdge[];
  routedNetCount: number;
  totalRoutableNets: number;
} {
  const allPads = collectWorldPads(doc.footprints);
  const padsByNet = new Map<string, WorldPadRef[]>();
  for (const ref of allPads) {
    if (!ref.pad.netId) continue;
    let list = padsByNet.get(ref.pad.netId);
    if (!list) {
      list = [];
      padsByNet.set(ref.pad.netId, list);
    }
    list.push(ref);
  }

  const tracesByNet = new Map<string, PcbTraceSegment[]>();
  for (const tr of doc.traces) {
    let list = tracesByNet.get(tr.netId);
    if (!list) {
      list = [];
      tracesByNet.set(tr.netId, list);
    }
    list.push(tr);
  }

  const viasByNet = new Map<string, PcbVia[]>();
  for (const v of doc.vias) {
    let list = viasByNet.get(v.netId);
    if (!list) {
      list = [];
      viasByNet.set(v.netId, list);
    }
    list.push(v);
  }

  const ratsnest: PcbRatsnestEdge[] = [];
  let totalRoutableNets = 0;
  let routedNetCount = 0;

  for (const [netId, netPads] of padsByNet.entries()) {
    if (netPads.length < 2) continue;
    totalRoutableNets++;

    const netTraces = tracesByNet.get(netId) ?? [];
    const netVias = viasByNet.get(netId) ?? [];

    const P = netPads.length;
    const V = netVias.length;
    const T = netTraces.length;
    const uf = new IntUnionFind(P + V + T);

    for (let i = 0; i < P; i++) {
      for (let j = i + 1; j < P; j++) {
        const d = Math.hypot(netPads[i].x - netPads[j].x, netPads[i].y - netPads[j].y);
        if (d <= netPads[i].radius + netPads[j].radius + 0.05) {
          uf.union(i, j);
        }
      }
    }

    for (let t = 0; t < T; t++) {
      const seg = netTraces[t];
      const segNode = P + V + t;
      const halfW = seg.widthMm / 2;

      for (let p = 0; p < P; p++) {
        const pad = netPads[p];
        if (pad.pad.drillMm <= 0.01 && seg.layer !== 'F.Cu') continue;
        const d = distPointToSegment(pad.x, pad.y, seg.x1, seg.y1, seg.x2, seg.y2);
        if (d <= pad.radius + halfW + 0.08) {
          uf.union(p, segNode);
        }
      }

      for (let v = 0; v < V; v++) {
        const via = netVias[v];
        const d = distPointToSegment(via.xMm, via.yMm, seg.x1, seg.y1, seg.x2, seg.y2);
        if (d <= via.diameterMm / 2 + halfW + 0.08) {
          uf.union(P + v, segNode);
        }
      }

      for (let t2 = t + 1; t2 < T; t2++) {
        const seg2 = netTraces[t2];
        if (seg.layer !== seg2.layer) continue;
        const d = distSegmentToSegment(
          seg.x1,
          seg.y1,
          seg.x2,
          seg.y2,
          seg2.x1,
          seg2.y1,
          seg2.x2,
          seg2.y2
        );
        if (d <= halfW + seg2.widthMm / 2 + 0.05) {
          uf.union(segNode, P + V + t2);
        }
      }
    }

    const compMap = new Map<number, WorldPadRef[]>();
    for (let p = 0; p < P; p++) {
      const root = uf.find(p);
      let grp = compMap.get(root);
      if (!grp) {
        grp = [];
        compMap.set(root, grp);
      }
      grp.push(netPads[p]);
    }

    const components = Array.from(compMap.values());
    if (components.length <= 1) {
      routedNetCount++;
      continue;
    }

    const visited = new Uint8Array(components.length);
    visited[0] = 1;
    for (let step = 1; step < components.length; step++) {
      let bestDistSq = Infinity;
      let bestToIdx = -1;
      let bestFrom: WorldPadRef | null = null;
      let bestTo: WorldPadRef | null = null;

      for (let i = 0; i < components.length; i++) {
        if (!visited[i]) continue;
        for (let j = 0; j < components.length; j++) {
          if (visited[j]) continue;
          for (const pa of components[i]) {
            for (const pb of components[j]) {
              const dSq = distSqPointToPoint(pa.x, pa.y, pb.x, pb.y);
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestToIdx = j;
                bestFrom = pa;
                bestTo = pb;
              }
            }
          }
        }
      }

      if (bestToIdx >= 0 && bestFrom && bestTo) {
        visited[bestToIdx] = 1;
        ratsnest.push({
          netId,
          fromX: roundMm(bestFrom.x),
          fromY: roundMm(bestFrom.y),
          toX: roundMm(bestTo.x),
          toY: roundMm(bestTo.y),
        });
      }
    }
  }

  return { ratsnest, routedNetCount, totalRoutableNets };
}

// ==================== DESIGN RULE CHECK (DRC) ====================

export function runPcbDrc(doc: PcbBoardDocument): PcbDrcViolation[] {
  const violations: PcbDrcViolation[] = [];
  let seq = 1;

  const pushViolation = (
    severity: 'error' | 'warning',
    kind: PcbDrcViolation['kind'],
    messageFa: string,
    messageEn: string,
    xMm: number,
    yMm: number
  ) => {
    violations.push({
      id: `drc_${kind}_${seq++}`,
      severity,
      kind,
      messageFa,
      messageEn,
      xMm: roundMm(xMm),
      yMm: roundMm(yMm),
    });
  };

  // 1. Footprint courtyard overlap check
  const boundsList = doc.footprints.map((fp) => ({
    fp,
    body: getPcbFootprintBoundsMm(fp, false),
    court: getPcbFootprintBoundsMm(fp, true),
  }));

  for (let i = 0; i < boundsList.length; i++) {
    const a = boundsList[i];
    for (let j = i + 1; j < boundsList.length; j++) {
      const b = boundsList[j];
      const ox = Math.min(a.court.maxX, b.court.maxX) - Math.max(a.court.minX, b.court.minX);
      const oy = Math.min(a.court.maxY, b.court.maxY) - Math.max(a.court.minY, b.court.minY);
      if (ox > 0.05 && oy > 0.05) {
        const cx = (Math.max(a.court.minX, b.court.minX) + Math.min(a.court.maxX, b.court.maxX)) / 2;
        const cy = (Math.max(a.court.minY, b.court.minY) + Math.min(a.court.maxY, b.court.maxY)) / 2;
        pushViolation(
          'error',
          'overlap',
          `تداخل محدوده مکانیکی بین ${a.fp.designator} و ${b.fp.designator}`,
          `Courtyard overlap between ${a.fp.designator} and ${b.fp.designator}`,
          cx,
          cy
        );
      }
    }
  }

  // 2. Board edge clearance & mounting hole keepout check
  for (const item of boundsList) {
    const { fp, body } = item;
    if (
      body.minX < PCB_EDGE_CLEARANCE_MM - 0.02 ||
      body.minY < PCB_EDGE_CLEARANCE_MM - 0.02 ||
      body.maxX > doc.widthMm - PCB_EDGE_CLEARANCE_MM + 0.02 ||
      body.maxY > doc.heightMm - PCB_EDGE_CLEARANCE_MM + 0.02
    ) {
      pushViolation(
        'warning',
        'edge',
        `قطعه ${fp.designator} به لبه برد نزدیک‌تر از ${PCB_EDGE_CLEARANCE_MM} میلی‌متر است`,
        `Footprint ${fp.designator} violates ${PCB_EDGE_CLEARANCE_MM} mm board edge clearance`,
        fp.xMm,
        fp.yMm
      );
    }

    for (const hole of doc.mountingHolesMm) {
      const holeR = hole.drillMm / 2 + 0.8;
      const clampX = Math.max(body.minX, Math.min(hole.x, body.maxX));
      const clampY = Math.max(body.minY, Math.min(hole.y, body.maxY));
      const d = Math.hypot(hole.x - clampX, hole.y - clampY);
      if (d < holeR) {
        pushViolation(
          'error',
          'edge',
          `تداخل قطعه ${fp.designator} با سوراخ پیچ نصب M3`,
          `Footprint ${fp.designator} encroaches on M3 mounting hole keepout`,
          hole.x,
          hole.y
        );
      }
    }
  }

  // 3. Copper shorts & clearance checks
  const worldPads = collectWorldPads(doc.footprints);
  const clearance = PCB_DRC_CLEARANCE_MM;
  const shortEps = 0.01;

  for (let i = 0; i < worldPads.length; i++) {
    const pa = worldPads[i];
    for (let j = i + 1; j < worldPads.length; j++) {
      const pb = worldPads[j];
      if (pa.fp.id === pb.fp.id) continue;
      if (pa.pad.netId && pb.pad.netId && pa.pad.netId === pb.pad.netId) continue;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const gap = d - pa.radius - pb.radius;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه بین پد ${pa.fp.designator}.${pa.pad.pinName} و ${pb.fp.designator}.${pb.pad.pinName}`,
          `Short circuit between pads ${pa.fp.designator}.${pa.pad.pinName} and ${pb.fp.designator}.${pb.pad.pinName}`,
          (pa.x + pb.x) / 2,
          (pa.y + pb.y) / 2
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم (${gap.toFixed(2)}mm) بین پدهای ${pa.fp.designator} و ${pb.fp.designator}`,
          `Pad clearance violation (${gap.toFixed(2)} mm < ${clearance} mm) between ${pa.fp.designator} and ${pb.fp.designator}`,
          (pa.x + pb.x) / 2,
          (pa.y + pb.y) / 2
        );
      }
    }
  }

  const traces = doc.traces;
  for (let i = 0; i < traces.length; i++) {
    const ta = traces[i];
    const hwA = ta.widthMm / 2;
    const minXa = Math.min(ta.x1, ta.x2) - hwA - clearance;
    const maxXa = Math.max(ta.x1, ta.x2) + hwA + clearance;
    const minYa = Math.min(ta.y1, ta.y2) - hwA - clearance;
    const maxYa = Math.max(ta.y1, ta.y2) + hwA + clearance;

    for (let j = i + 1; j < traces.length; j++) {
      const tb = traces[j];
      if (ta.layer !== tb.layer || ta.netId === tb.netId) continue;
      const hwB = tb.widthMm / 2;
      if (
        Math.max(tb.x1, tb.x2) + hwB < minXa ||
        Math.min(tb.x1, tb.x2) - hwB > maxXa ||
        Math.max(tb.y1, tb.y2) + hwB < minYa ||
        Math.min(tb.y1, tb.y2) - hwB > maxYa
      ) {
        continue;
      }
      const d = distSegmentToSegment(ta.x1, ta.y1, ta.x2, ta.y2, tb.x1, tb.y1, tb.x2, tb.y2);
      const gap = d - hwA - hwB;
      const mx = (ta.x1 + ta.x2 + tb.x1 + tb.x2) / 4;
      const my = (ta.y1 + ta.y2 + tb.y1 + tb.y2) / 4;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه مسیرهای ${ta.netId} و ${tb.netId} در لایه ${ta.layer}`,
          `Trace short between ${ta.netId} and ${tb.netId} on ${ta.layer}`,
          mx,
          my
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم مسیرها (${gap.toFixed(2)}mm) در لایه ${ta.layer}`,
          `Trace clearance violation (${gap.toFixed(2)} mm < ${clearance} mm) on ${ta.layer}`,
          mx,
          my
        );
      }
    }

    for (const pRef of worldPads) {
      if (pRef.pad.netId === ta.netId) continue;
      if (pRef.pad.drillMm <= 0.01 && ta.layer === 'B.Cu') continue;
      if (
        pRef.x + pRef.radius < minXa ||
        pRef.x - pRef.radius > maxXa ||
        pRef.y + pRef.radius < minYa ||
        pRef.y - pRef.radius > maxYa
      ) {
        continue;
      }
      const d = distPointToSegment(pRef.x, pRef.y, ta.x1, ta.y1, ta.x2, ta.y2);
      const gap = d - hwA - pRef.radius;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه مسیر ${ta.netId} با پد ${pRef.fp.designator}.${pRef.pad.pinName}`,
          `Trace ${ta.netId} shorts against pad ${pRef.fp.designator}.${pRef.pad.pinName}`,
          pRef.x,
          pRef.y
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم مسیر ${ta.netId} تا پد ${pRef.fp.designator}.${pRef.pad.pinName}`,
          `Trace-to-pad clearance violation (${gap.toFixed(2)} mm) near ${pRef.fp.designator}.${pRef.pad.pinName}`,
          pRef.x,
          pRef.y
        );
      }
    }

    for (const via of doc.vias) {
      if (via.netId === ta.netId) continue;
      const viaR = via.diameterMm / 2;
      const d = distPointToSegment(via.xMm, via.yMm, ta.x1, ta.y1, ta.x2, ta.y2);
      const gap = d - hwA - viaR;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه مسیر ${ta.netId} با وایا ${via.netId}`,
          `Trace ${ta.netId} shorts against via on ${via.netId}`,
          via.xMm,
          via.yMm
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم مسیر ${ta.netId} تا وایا ${via.netId}`,
          `Trace-to-via clearance violation (${gap.toFixed(2)} mm)`,
          via.xMm,
          via.yMm
        );
      }
    }
  }

  for (let i = 0; i < doc.vias.length; i++) {
    const va = doc.vias[i];
    const rA = va.diameterMm / 2;
    for (let j = i + 1; j < doc.vias.length; j++) {
      const vb = doc.vias[j];
      if (va.netId === vb.netId) continue;
      const gap = Math.hypot(va.xMm - vb.xMm, va.yMm - vb.yMm) - rA - vb.diameterMm / 2;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه بین وایاهای ${va.netId} و ${vb.netId}`,
          `Via short between ${va.netId} and ${vb.netId}`,
          (va.xMm + vb.xMm) / 2,
          (va.yMm + vb.yMm) / 2
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم بین وایاهای ${va.netId} و ${vb.netId}`,
          `Via-to-via clearance violation (${gap.toFixed(2)} mm)`,
          (va.xMm + vb.xMm) / 2,
          (va.yMm + vb.yMm) / 2
        );
      }
    }

    for (const pRef of worldPads) {
      if (pRef.pad.netId === va.netId) continue;
      const gap = Math.hypot(va.xMm - pRef.x, va.yMm - pRef.y) - rA - pRef.radius;
      if (gap < -shortEps) {
        pushViolation(
          'error',
          'short',
          `اتصال کوتاه وایا ${va.netId} با پد ${pRef.fp.designator}.${pRef.pad.pinName}`,
          `Via on ${va.netId} shorts against pad ${pRef.fp.designator}.${pRef.pad.pinName}`,
          va.xMm,
          va.yMm
        );
      } else if (gap < clearance - 0.01) {
        pushViolation(
          'warning',
          'clearance',
          `فاصله کم وایا ${va.netId} تا پد ${pRef.fp.designator}.${pRef.pad.pinName}`,
          `Via-to-pad clearance violation (${gap.toFixed(2)} mm)`,
          va.xMm,
          va.yMm
        );
      }
    }
  }

  // 4. Unrouted ratsnest nets
  const { ratsnest } = computePcbRatsnestAndStats(doc);
  for (const edge of ratsnest) {
    pushViolation(
      'warning',
      'unrouted',
      `مسیر مسی نت ${edge.netId} هنوز تکمیل نشده است`,
      `Unrouted connection remaining on net ${edge.netId}`,
      (edge.fromX + edge.toX) / 2,
      (edge.fromY + edge.toY) / 2
    );
  }

  // 5. Optional IPC-2221 current-capacity check (fires ONLY when user specifies expected current on a net)
  if (doc.netCurrentAmps) {
    const fab = getPcbFabSpec(doc);
    const flaggedNets = new Set<string>();
    for (const tr of doc.traces) {
      if (flaggedNets.has(tr.netId)) continue;
      const reqAmps = doc.netCurrentAmps[tr.netId];
      if (!Number.isFinite(reqAmps) || reqAmps <= 0) continue;
      const minW = calculateIpc2221TraceWidthMm(reqAmps, fab.copperOz, 10, true);
      if (tr.widthMm + 0.015 < minW) {
        flaggedNets.add(tr.netId);
        pushViolation(
          'warning',
          'current',
          `پهنای مسیر نت ${tr.netId} (${tr.widthMm.toFixed(2)} mm) برای جریان ${reqAmps} A کمتر از حد IPC-2221 (${minW.toFixed(2)} mm در مس ${fab.copperOz}oz) است`,
          `Trace width on ${tr.netId} (${tr.widthMm.toFixed(2)} mm) is below IPC-2221 minimum (${minW.toFixed(2)} mm for ${reqAmps} A @ ${fab.copperOz} oz)`,
          (tr.x1 + tr.x2) / 2,
          (tr.y1 + tr.y2) / 2
        );
      }
    }
  }

  return violations;
}

// ==================== QUALITY METRICS INSPECTOR ====================

/**
 * Compute transparent EDA quality metrics for a PCB layout:
 * area, total copper length, MST lower bound, routing efficiency ratio,
 * vias, sharp 90° corners, dangling stubs, orphan vias, DRC counts, and 0..100 score.
 */
export function computePcbQualityMetrics(doc: PcbBoardDocument): PcbQualityMetrics {
  const boardAreaMm2 = roundMm(doc.widthMm * doc.heightMm);
  const boardAreaCm2 = roundMm(boardAreaMm2 / 100);

  let totalTraceLengthMm = 0;
  for (const tr of doc.traces) {
    totalTraceLengthMm += Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1);
  }
  totalTraceLengthMm = roundMm(totalTraceLengthMm);

  // Theoretical straight-line Prim's MST lower bound across all multi-pad nets
  const worldPads = collectWorldPads(doc.footprints);
  const padsByNet = new Map<string, WorldPadRef[]>();
  for (const p of worldPads) {
    if (!p.pad.netId) continue;
    let arr = padsByNet.get(p.pad.netId);
    if (!arr) {
      arr = [];
      padsByNet.set(p.pad.netId, arr);
    }
    arr.push(p);
  }

  let mstIdealLengthMm = 0;
  for (const pads of padsByNet.values()) {
    if (pads.length < 2) continue;
    const inTree = new Uint8Array(pads.length);
    inTree[0] = 1;
    for (let step = 1; step < pads.length; step++) {
      let bestD = Infinity;
      let bestJ = -1;
      for (let i = 0; i < pads.length; i++) {
        if (!inTree[i]) continue;
        for (let j = 0; j < pads.length; j++) {
          if (inTree[j]) continue;
          const d = Math.hypot(pads[i].x - pads[j].x, pads[i].y - pads[j].y);
          if (d < bestD) {
            bestD = d;
            bestJ = j;
          }
        }
      }
      if (bestJ >= 0) {
        inTree[bestJ] = 1;
        mstIdealLengthMm += bestD;
      }
    }
  }
  mstIdealLengthMm = roundMm(mstIdealLengthMm);

  const routingRatio =
    mstIdealLengthMm > 0.1 ? roundMm(totalTraceLengthMm / mstIdealLengthMm) : 1.0;

  // Analyze sharp 90° corners, dangling stubs, and orphan vias per net
  let sharp90Count = 0;
  let danglingCount = 0;
  let orphanViaCount = 0;

  const tracesByNet = new Map<string, PcbTraceSegment[]>();
  for (const tr of doc.traces) {
    let arr = tracesByNet.get(tr.netId);
    if (!arr) {
      arr = [];
      tracesByNet.set(tr.netId, arr);
    }
    arr.push(tr);
  }

  const viasByNet = new Map<string, PcbVia[]>();
  for (const v of doc.vias) {
    let arr = viasByNet.get(v.netId);
    if (!arr) {
      arr = [];
      viasByNet.set(v.netId, arr);
    }
    arr.push(v);
  }

  const allNetIds = new Set<string>([
    ...padsByNet.keys(),
    ...tracesByNet.keys(),
    ...viasByNet.keys(),
  ]);

  for (const netId of allNetIds) {
    const netPads = padsByNet.get(netId) ?? [];
    const netTraces = tracesByNet.get(netId) ?? [];
    const netVias = viasByNet.get(netId) ?? [];

    // Check orphan vias (must connect BOTH F.Cu and B.Cu traces of this net)
    for (const v of netVias) {
      let hasF = false;
      let hasB = false;
      for (const t of netTraces) {
        const d = distPointToSegment(v.xMm, v.yMm, t.x1, t.y1, t.x2, t.y2);
        if (d <= v.diameterMm / 2 + t.widthMm / 2 + 0.12) {
          if (t.layer === 'F.Cu') hasF = true;
          else hasB = true;
        }
      }
      if (!hasF || !hasB) orphanViaCount++;
    }

    // Per-layer endpoint topology for sharp90 & dangling stub detection
    for (const layer of ['F.Cu', 'B.Cu'] as PcbLayer[]) {
      const layerSegs = netTraces.filter((t) => t.layer === layer);
      if (layerSegs.length === 0) continue;

      const adj = new Map<string, Array<{ seg: PcbTraceSegment; x: number; y: number; ox: number; oy: number }>>();
      for (const s of layerSegs) {
        const ka = keyPt(s.x1, s.y1);
        const kb = keyPt(s.x2, s.y2);
        let la = adj.get(ka);
        if (!la) {
          la = [];
          adj.set(ka, la);
        }
        la.push({ seg: s, x: s.x1, y: s.y1, ox: s.x2, oy: s.y2 });

        let lb = adj.get(kb);
        if (!lb) {
          lb = [];
          adj.set(kb, lb);
        }
        lb.push({ seg: s, x: s.x2, y: s.y2, ox: s.x1, oy: s.y1 });
      }

      for (const [, list] of adj.entries()) {
        const vx = list[0].x;
        const vy = list[0].y;

        const onPad = netPads.some(
          (p) => Math.hypot(vx - p.x, vy - p.y) <= p.radius + list[0].seg.widthMm / 2 + 0.12
        );
        const onVia = netVias.some(
          (v) => Math.hypot(vx - v.xMm, vy - v.yMm) <= v.diameterMm / 2 + list[0].seg.widthMm / 2 + 0.12
        );
        const onTJoint =
          list.length === 1 &&
          layerSegs.some(
            (other) =>
              other !== list[0].seg &&
              distPointToSegment(vx, vy, other.x1, other.y1, other.x2, other.y2) <=
                (list[0].seg.widthMm + other.widthMm) / 2 + 0.08
          );

        if (list.length === 1 && !onPad && !onVia && !onTJoint) {
          danglingCount++;
        } else if (list.length === 2 && !onPad && !onVia) {
          const v0x = list[0].ox - vx;
          const v0y = list[0].oy - vy;
          const v1x = list[1].ox - vx;
          const v1y = list[1].oy - vy;
          const l0 = Math.hypot(v0x, v0y);
          const l1 = Math.hypot(v1x, v1y);
          if (l0 > 1e-3 && l1 > 1e-3) {
            const cosA = (v0x * v1x + v0y * v1y) / (l0 * l1);
            // Angle near 90° (~80°..100° => |cosA| < 0.174)
            if (Math.abs(cosA) < 0.175) {
              sharp90Count++;
            }
          }
        }
      }
    }
  }

  const drcErrorCount = doc.drcViolations.filter((v) => v.severity === 'error').length;
  const drcWarningCount = doc.drcViolations.filter((v) => v.severity === 'warning').length;
  const routedPct =
    doc.totalRoutableNets > 0
      ? Math.round((doc.routedNetCount / doc.totalRoutableNets) * 1000) / 10
      : 100;

  // Composite 0..100 efficiency score
  let score = 100;
  score -= (100 - routedPct) * 0.8;
  score -= drcErrorCount * 25;
  score -= drcWarningCount * 5;
  score -= danglingCount * 6;
  score -= orphanViaCount * 6;
  score -= Math.max(0, routingRatio - 1.15) * 14;
  score -= (doc.vias.length / Math.max(1, doc.totalRoutableNets)) * 5;
  score -= Math.min(12, sharp90Count * 0.8);
  const aspect = Math.max(doc.widthMm / Math.max(1, doc.heightMm), doc.heightMm / Math.max(1, doc.widthMm));
  if (aspect > 2.0) score -= (aspect - 2.0) * 6;
  const efficiencyScore = Math.max(0, Math.min(100, Math.round(score)));

  return {
    boardAreaMm2,
    boardAreaCm2,
    totalTraceLengthMm,
    mstIdealLengthMm,
    routingRatio,
    viaCount: doc.vias.length,
    sharp90Count,
    danglingCount,
    orphanViaCount,
    routedPct,
    drcErrorCount,
    drcWarningCount,
    efficiencyScore,
  };
}

// ==================== 8-DIRECTION OCTILINEAR 2-LAYER A* AUTOROUTER ====================

const ROUTER_CLEARANCE_MM = 0.2;
const VIA_RADIUS_MM = PCB_VIA_DIAMETER_MM / 2;
const BUCKET_MM = 5.0;
const NECK_DOWN_POWER_MM = 0.4;
const SQRT2 = Math.SQRT2;
const WEIGHTED_ASTAR_W = 1.15;

interface CommittedSegment {
  netId: string;
  layerIdx: 0 | 1;
  widthMm: number;
  halfW: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface CommittedVia {
  netId: string;
  x: number;
  y: number;
  radius: number;
}

class SpatialCopperIndex {
  private padBuckets = new Map<number, WorldPadRef[]>();
  private segBuckets: [Map<number, CommittedSegment[]>, Map<number, CommittedSegment[]>] = [
    new Map(),
    new Map(),
  ];
  private viaBuckets = new Map<number, CommittedVia[]>();

  private key(bx: number, by: number): number {
    return ((bx + 512) << 12) | (by + 512);
  }

  private bucketCoord(v: number): number {
    return Math.floor(v / BUCKET_MM);
  }

  addPad(pad: WorldPadRef): void {
    const r = pad.radius + 1.5;
    const x0 = this.bucketCoord(pad.x - r);
    const x1 = this.bucketCoord(pad.x + r);
    const y0 = this.bucketCoord(pad.y - r);
    const y1 = this.bucketCoord(pad.y + r);
    for (let bx = x0; bx <= x1; bx++) {
      for (let by = y0; by <= y1; by++) {
        const k = this.key(bx, by);
        let arr = this.padBuckets.get(k);
        if (!arr) {
          arr = [];
          this.padBuckets.set(k, arr);
        }
        arr.push(pad);
      }
    }
  }

  addSegment(seg: CommittedSegment): void {
    const r = seg.halfW + 1.5;
    const x0 = this.bucketCoord(Math.min(seg.x1, seg.x2) - r);
    const x1 = this.bucketCoord(Math.max(seg.x1, seg.x2) + r);
    const y0 = this.bucketCoord(Math.min(seg.y1, seg.y2) - r);
    const y1 = this.bucketCoord(Math.max(seg.y1, seg.y2) + r);
    const map = this.segBuckets[seg.layerIdx];
    for (let bx = x0; bx <= x1; bx++) {
      for (let by = y0; by <= y1; by++) {
        const k = this.key(bx, by);
        let arr = map.get(k);
        if (!arr) {
          arr = [];
          map.set(k, arr);
        }
        arr.push(seg);
      }
    }
  }

  addVia(via: CommittedVia): void {
    const r = via.radius + 1.5;
    const x0 = this.bucketCoord(via.x - r);
    const x1 = this.bucketCoord(via.x + r);
    const y0 = this.bucketCoord(via.y - r);
    const y1 = this.bucketCoord(via.y + r);
    for (let bx = x0; bx <= x1; bx++) {
      for (let by = y0; by <= y1; by++) {
        const k = this.key(bx, by);
        let arr = this.viaBuckets.get(k);
        if (!arr) {
          arr = [];
          this.viaBuckets.set(k, arr);
        }
        arr.push(via);
      }
    }
  }

  /** Check whether segment (x1,y1)->(x2,y2) on layerIdx clears all foreign pads, traces (incl. 45° crossings), vias & M3 holes */
  segmentClear(
    netId: string,
    layerIdx: 0 | 1,
    halfW: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    mountingHoles: readonly { x: number; y: number; drillMm: number }[],
    clearanceMm = ROUTER_CLEARANCE_MM
  ): boolean {
    for (const h of mountingHoles) {
      const minD = h.drillMm / 2 + 1.05 + halfW;
      if (distPointToSegment(h.x, h.y, x1, y1, x2, y2) < minD) return false;
    }

    const r = halfW + 1.4;
    const bx0 = this.bucketCoord(Math.min(x1, x2) - r);
    const bx1 = this.bucketCoord(Math.max(x1, x2) + r);
    const by0 = this.bucketCoord(Math.min(y1, y2) - r);
    const by1 = this.bucketCoord(Math.max(y1, y2) + r);

    const segMap = this.segBuckets[layerIdx];
    for (let bx = bx0; bx <= bx1; bx++) {
      for (let by = by0; by <= by1; by++) {
        const k = this.key(bx, by);

        const pads = this.padBuckets.get(k);
        if (pads) {
          for (let i = 0; i < pads.length; i++) {
            const p = pads[i];
            if (p.pad.netId === netId) continue;
            if (p.pad.drillMm <= 0.01 && layerIdx === 1) continue;
            const req = p.radius + halfW + clearanceMm;
            if (distPointToSegment(p.x, p.y, x1, y1, x2, y2) < req) return false;
          }
        }

        const vias = this.viaBuckets.get(k);
        if (vias) {
          for (let i = 0; i < vias.length; i++) {
            const v = vias[i];
            if (v.netId === netId) continue;
            const req = v.radius + halfW + clearanceMm;
            if (distPointToSegment(v.x, v.y, x1, y1, x2, y2) < req) return false;
          }
        }

        const segs = segMap.get(k);
        if (segs) {
          for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            if (s.netId === netId) continue;
            const req = s.halfW + halfW + clearanceMm;
            if (distSegmentToSegment(x1, y1, x2, y2, s.x1, s.y1, s.x2, s.y2) < req) {
              return false;
            }
          }
        }
      }
    }
    return true;
  }

  /** Check whether placing a plated via at (x, y) clears all foreign pads, vias, AND traces on BOTH layers */
  viaClear(
    netId: string,
    x: number,
    y: number,
    mountingHoles: readonly { x: number; y: number; drillMm: number }[],
    clearanceMm = ROUTER_CLEARANCE_MM
  ): boolean {
    for (const h of mountingHoles) {
      if (Math.hypot(x - h.x, y - h.y) < h.drillMm / 2 + 1.05 + VIA_RADIUS_MM) return false;
    }

    const r = VIA_RADIUS_MM + 1.4;
    const bx0 = this.bucketCoord(x - r);
    const bx1 = this.bucketCoord(x + r);
    const by0 = this.bucketCoord(y - r);
    const by1 = this.bucketCoord(y + r);

    for (let bx = bx0; bx <= bx1; bx++) {
      for (let by = by0; by <= by1; by++) {
        const k = this.key(bx, by);

        const pads = this.padBuckets.get(k);
        if (pads) {
          for (let i = 0; i < pads.length; i++) {
            const p = pads[i];
            if (p.pad.netId === netId) {
              if (Math.hypot(x - p.x, y - p.y) < p.radius + 0.1) return false;
              continue;
            }
            if (Math.hypot(x - p.x, y - p.y) < p.radius + VIA_RADIUS_MM + clearanceMm) return false;
          }
        }

        const vias = this.viaBuckets.get(k);
        if (vias) {
          for (let i = 0; i < vias.length; i++) {
            const v = vias[i];
            if (v.netId === netId) continue;
            if (Math.hypot(x - v.x, y - v.y) < v.radius + VIA_RADIUS_MM + clearanceMm) return false;
          }
        }

        for (let l = 0; l < 2; l++) {
          const segs = this.segBuckets[l].get(k);
          if (!segs) continue;
          for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            if (s.netId === netId) continue;
            if (distPointToSegment(x, y, s.x1, s.y1, s.x2, s.y2) < s.halfW + VIA_RADIUS_MM + clearanceMm) {
              return false;
            }
          }
        }
      }
    }
    return true;
  }
}

class BinaryMinHeap {
  private ids: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, score: number): void {
    const ids = this.ids;
    const scores = this.scores;
    let i = ids.length;
    ids.push(id);
    scores.push(score);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (scores[p] <= score) break;
      ids[i] = ids[p];
      scores[i] = scores[p];
      i = p;
    }
    ids[i] = id;
    scores[i] = score;
  }

  pop(): number {
    const ids = this.ids;
    const scores = this.scores;
    const top = ids[0];
    const lastId = ids.pop()!;
    const lastScore = scores.pop()!;
    const n = ids.length;
    if (n > 0) {
      let i = 0;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && scores[l] < lastScore) smallest = l;
        if (r < n && scores[r] < (smallest === i ? lastScore : scores[smallest])) smallest = r;
        if (smallest === i) break;
        ids[i] = ids[smallest];
        scores[i] = scores[smallest];
        i = smallest;
      }
      ids[i] = lastId;
      scores[i] = lastScore;
    }
    return top;
  }
}

interface RawEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm: number;
}

interface NetRouteJob {
  netId: string;
  pads: WorldPadRef[];
  isPower: boolean;
  widthMm: number;
  priorityScore: number;
  bboxMinX: number;
  bboxMaxX: number;
  bboxMinY: number;
  bboxMaxY: number;
}

interface RouteAttemptResult {
  traces: PcbTraceSegment[];
  vias: PcbVia[];
  routedNets: number;
  failedNetIds: string[];
  totalLengthMm: number;
}

// ==================== POST-ROUTE GEOMETRY CLEANUP ====================

function mergeCollinearSegments(segs: RawEdge[], pinnedKeys: ReadonlySet<string>): RawEdge[] {
  const out = segs.map((s) => ({ ...s }));
  let mergedAny = true;

  while (mergedAny) {
    mergedAny = false;
    const adj = new Map<string, number[]>();
    for (let i = 0; i < out.length; i++) {
      const s = out[i];
      const ka = keyPt(s.x1, s.y1);
      const kb = keyPt(s.x2, s.y2);
      let la = adj.get(ka);
      if (!la) {
        la = [];
        adj.set(ka, la);
      }
      la.push(i);
      let lb = adj.get(kb);
      if (!lb) {
        lb = [];
        adj.set(kb, lb);
      }
      lb.push(i);
    }

    for (const [vk, idxs] of adj.entries()) {
      if (idxs.length !== 2 || pinnedKeys.has(vk)) continue;
      const [i0, i1] = idxs;
      const s0 = out[i0];
      const s1 = out[i1];
      if (Math.abs(s0.widthMm - s1.widthMm) > 0.01) continue;

      const s0StartIsV = keyPt(s0.x1, s0.y1) === vk;
      const s1StartIsV = keyPt(s1.x1, s1.y1) === vk;
      const vx = s0StartIsV ? s0.x1 : s0.x2;
      const vy = s0StartIsV ? s0.y1 : s0.y2;
      const e0x = s0StartIsV ? s0.x2 : s0.x1;
      const e0y = s0StartIsV ? s0.y2 : s0.y1;
      const e1x = s1StartIsV ? s1.x2 : s1.x1;
      const e1y = s1StartIsV ? s1.y2 : s1.y1;

      const dx0 = vx - e0x;
      const dy0 = vy - e0y;
      const dx1 = e1x - vx;
      const dy1 = e1y - vy;
      const l0 = Math.hypot(dx0, dy0);
      const l1 = Math.hypot(dx1, dy1);
      if (l0 < 1e-4 || l1 < 1e-4) continue;
      const sinA = Math.abs(dx0 * dy1 - dy0 * dx1) / (l0 * l1);
      const dot = dx0 * dx1 + dy0 * dy1;
      if (sinA < 1e-3 && dot > 0) {
        out[i0] = { x1: e0x, y1: e0y, x2: e1x, y2: e1y, widthMm: s0.widthMm };
        out.splice(i1, 1);
        mergedAny = true;
        break;
      }
    }
  }
  return out;
}

/**
 * Clean a single layer of a single net:
 * 1. Deduplicate undirected edges
 * 2. Merge collinear segments
 * 3. Smooth staircases, micro-jogs (< 1.4 mm), and U-turns into shorter 0°/45°/90° segments
 * 4. Apply safe FROZEN-LENGTH 45° corner mitering (guaranteed non-inverting!)
 */
function buildCleanLayerSegmentsForNet(
  unitEdges: ReadonlyArray<RawEdge>,
  pinnedKeys: ReadonlySet<string>,
  netId: string,
  layerIdx: 0 | 1,
  index: SpatialCopperIndex,
  mountingHoles: readonly { x: number; y: number; drillMm: number }[]
): RawEdge[] {
  if (unitEdges.length === 0) return [];

  // 1. Deduplicate undirected edges (keeping widest width if duplicate)
  const edgeMap = new Map<string, RawEdge>();
  for (const e of unitEdges) {
    if (Math.hypot(e.x2 - e.x1, e.y2 - e.y1) < 1e-4) continue;
    const ka = keyPt(e.x1, e.y1);
    const kb = keyPt(e.x2, e.y2);
    const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    const existing = edgeMap.get(ek);
    if (!existing || e.widthMm > existing.widthMm) {
      edgeMap.set(ek, { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, widthMm: e.widthMm });
    }
  }

  let segs = mergeCollinearSegments(Array.from(edgeMap.values()), pinnedKeys);

  // 2. Iterative staircase / micro-jog / U-turn smoother (up to 6 sweeps)
  for (let sweep = 0; sweep < 6; sweep++) {
    let improved = false;
    const adj = new Map<string, number[]>();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const ka = keyPt(s.x1, s.y1);
      const kb = keyPt(s.x2, s.y2);
      let la = adj.get(ka);
      if (!la) {
        la = [];
        adj.set(ka, la);
      }
      la.push(i);
      let lb = adj.get(kb);
      if (!lb) {
        lb = [];
        adj.set(kb, lb);
      }
      lb.push(i);
    }

    for (const [vk, idxs] of adj.entries()) {
      if (idxs.length !== 2 || pinnedKeys.has(vk)) continue;
      const [i0, i1] = idxs;
      const s0 = segs[i0];
      const s1 = segs[i1];
      if (Math.abs(s0.widthMm - s1.widthMm) > 0.01) continue;

      const s0StartIsV = keyPt(s0.x1, s0.y1) === vk;
      const s1StartIsV = keyPt(s1.x1, s1.y1) === vk;
      const vx = s0StartIsV ? s0.x1 : s0.x2;
      const vy = s0StartIsV ? s0.y1 : s0.y2;
      const ax = s0StartIsV ? s0.x2 : s0.x1;
      const ay = s0StartIsV ? s0.y2 : s0.y1;
      const cx = s1StartIsV ? s1.x2 : s1.x1;
      const cy = s1StartIsV ? s1.y2 : s1.y1;

      const len0 = Math.hypot(vx - ax, vy - ay);
      const len1 = Math.hypot(cx - vx, cy - vy);
      const directLen = Math.hypot(cx - ax, cy - ay);
      const halfW = s0.widthMm / 2;

      // Case A: Direct shortcut A -> C when A->C is clean 0°/45°/90° and strictly shorter
      if (
        directLen > 1e-3 &&
        directLen < len0 + len1 - 0.04 &&
        isCleanOctilinearDir(cx - ax, cy - ay) &&
        index.segmentClear(netId, layerIdx, halfW, ax, ay, cx, cy, mountingHoles)
      ) {
        segs[i0] = { x1: ax, y1: ay, x2: cx, y2: cy, widthMm: s0.widthMm };
        segs.splice(i1, 1);
        segs = mergeCollinearSegments(segs, pinnedKeys);
        improved = true;
        break;
      }

      // Case B: Tiny micro-jog (one leg <= 1.35 mm, other leg > 1.35 mm) forming a 90° bend -> pull 45° diagonal cleanly
      const minLeg = Math.min(len0, len1);
      const maxLeg = Math.max(len0, len1);
      const isOrtho = Math.abs((ax - vx) * (cx - vx) + (ay - vy) * (cy - vy)) < 1e-2;
      if (isOrtho && minLeg <= PCB_GRID_MM * 1.1 && maxLeg >= minLeg + 0.1) {
        // Replace corner with a crisp 45° diagonal of leg = minLeg
        const shortIs0 = len0 <= len1;
        const longOtherX = shortIs0 ? cx : ax;
        const longOtherY = shortIs0 ? cy : ay;
        const shortOtherX = shortIs0 ? ax : cx;
        const shortOtherY = shortIs0 ? ay : cy;
        const ldx = (longOtherX - vx) / maxLeg;
        const ldy = (longOtherY - vy) / maxLeg;
        const mx = roundMm(vx + ldx * minLeg);
        const my = roundMm(vy + ldy * minLeg);

        if (
          Math.hypot(mx - longOtherX, my - longOtherY) > 0.02 &&
          index.segmentClear(netId, layerIdx, halfW, shortOtherX, shortOtherY, mx, my, mountingHoles)
        ) {
          segs[i0] = { x1: shortOtherX, y1: shortOtherY, x2: mx, y2: my, widthMm: s0.widthMm };
          segs[i1] = { x1: mx, y1: my, x2: longOtherX, y2: longOtherY, widthMm: s0.widthMm };
          segs = mergeCollinearSegments(segs, pinnedKeys);
          improved = true;
          break;
        }
      }
    }

    if (!improved) break;
  }

  // 3. Frozen-Length Safe 45° Corner Mitering (ZERO inversion on consecutive corners!)
  const origLens = segs.map((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1));
  const adjFinal = new Map<string, number[]>();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ka = keyPt(s.x1, s.y1);
    const kb = keyPt(s.x2, s.y2);
    let la = adjFinal.get(ka);
    if (!la) {
      la = [];
      adjFinal.set(ka, la);
    }
    la.push(i);
    let lb = adjFinal.get(kb);
    if (!lb) {
      lb = [];
      adjFinal.set(kb, lb);
    }
    lb.push(i);
  }

  const miterSegs: RawEdge[] = [];
  for (const [vk, idxs] of adjFinal.entries()) {
    if (idxs.length !== 2 || pinnedKeys.has(vk)) continue;
    const [i0, i1] = idxs;
    const s0 = segs[i0];
    const s1 = segs[i1];
    if (Math.abs(s0.widthMm - s1.widthMm) > 0.01) continue;

    const s0StartIsV = keyPt(s0.x1, s0.y1) === vk;
    const s1StartIsV = keyPt(s1.x1, s1.y1) === vk;
    const vx = s0StartIsV ? s0.x1 : s0.x2;
    const vy = s0StartIsV ? s0.y1 : s0.y2;
    const o0x = s0StartIsV ? s0.x2 : s0.x1;
    const o0y = s0StartIsV ? s0.y2 : s0.y1;
    const o1x = s1StartIsV ? s1.x2 : s1.x1;
    const o1y = s1StartIsV ? s1.y2 : s1.y1;

    const dx0 = o0x - vx;
    const dy0 = o0y - vy;
    const dx1 = o1x - vx;
    const dy1 = o1y - vy;
    const curLen0 = Math.hypot(dx0, dy0);
    const curLen1 = Math.hypot(dx1, dy1);
    if (curLen0 < 0.6 || curLen1 < 0.6) continue;

    const cosA = (dx0 * dx1 + dy0 * dy1) / (curLen0 * curLen1);
    if (Math.abs(cosA) > 0.12) continue; // Only miter ~90° bends

    // Frozen-length cap guarantees both ends of a segment can be mitered without ever inverting!
    const miter = Math.min(PCB_GRID_MM * 0.72, origLens[i0] * 0.4, origLens[i1] * 0.4);
    if (miter < 0.35) continue;

    const m0x = roundMm(vx + (dx0 / curLen0) * miter);
    const m0y = roundMm(vy + (dy0 / curLen0) * miter);
    const m1x = roundMm(vx + (dx1 / curLen1) * miter);
    const m1y = roundMm(vy + (dy1 / curLen1) * miter);
    const halfW = s0.widthMm / 2;

    if (index.segmentClear(netId, layerIdx, halfW, m0x, m0y, m1x, m1y, mountingHoles)) {
      if (s0StartIsV) {
        s0.x1 = m0x;
        s0.y1 = m0y;
      } else {
        s0.x2 = m0x;
        s0.y2 = m0y;
      }
      if (s1StartIsV) {
        s1.x1 = m1x;
        s1.y1 = m1y;
      } else {
        s1.x2 = m1x;
        s1.y2 = m1y;
      }
      miterSegs.push({ x1: m0x, y1: m0y, x2: m1x, y2: m1y, widthMm: s0.widthMm });
    }
  }

  return [...segs, ...miterSegs].filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 0.02);
}

/**
 * Fixed-point sweeper: strips any orphan vias (not bridging BOTH F.Cu & B.Cu traces)
 * and any degree-1 dangling stubs (not terminating on a pad, active via, or same-layer T-joint).
 */
function sweepOrphansAndStubsForNet(
  netPads: readonly WorldPadRef[],
  layerSegs: [RawEdge[], RawEdge[]],
  netVias: PcbVia[]
): { layerSegs: [RawEdge[], RawEdge[]]; netVias: PcbVia[] } {
  let segsF = [...layerSegs[0]];
  let segsB = [...layerSegs[1]];
  let vias = [...netVias];

  for (let iter = 0; iter < 12; iter++) {
    let changed = false;

    // 1. Remove any orphan via that doesn't touch BOTH an F.Cu segment and a B.Cu segment
    const nextVias: PcbVia[] = [];
    for (const v of vias) {
      const rV = v.diameterMm / 2;
      const touchesF = segsF.some(
        (s) => distPointToSegment(v.xMm, v.yMm, s.x1, s.y1, s.x2, s.y2) <= rV + s.widthMm / 2 + 0.1
      );
      const touchesB = segsB.some(
        (s) => distPointToSegment(v.xMm, v.yMm, s.x1, s.y1, s.x2, s.y2) <= rV + s.widthMm / 2 + 0.1
      );
      if (touchesF && touchesB) {
        nextVias.push(v);
      } else {
        changed = true;
      }
    }
    vias = nextVias;

    // 2. Strip any degree-1 dangling segment on F.Cu or B.Cu not anchored to a pad, via, or T-joint
    const pruneLayer = (arr: RawEdge[]): RawEdge[] => {
      if (arr.length === 0) return arr;
      const deg = new Map<string, number>();
      for (const s of arr) {
        const ka = keyPt(s.x1, s.y1);
        const kb = keyPt(s.x2, s.y2);
        deg.set(ka, (deg.get(ka) ?? 0) + 1);
        deg.set(kb, (deg.get(kb) ?? 0) + 1);
      }

      const isAnchored = (x: number, y: number, s: RawEdge): boolean => {
        const hw = s.widthMm / 2;
        if ((deg.get(keyPt(x, y)) ?? 0) >= 2) return true;
        for (const p of netPads) {
          if (Math.hypot(x - p.x, y - p.y) <= p.radius + hw + 0.1) return true;
        }
        for (const v of vias) {
          if (Math.hypot(x - v.xMm, y - v.yMm) <= v.diameterMm / 2 + hw + 0.1) return true;
        }
        for (const other of arr) {
          if (other === s) continue;
          if (distPointToSegment(x, y, other.x1, other.y1, other.x2, other.y2) <= hw + other.widthMm / 2 + 0.06) {
            return true;
          }
        }
        return false;
      };

      const kept: RawEdge[] = [];
      for (const s of arr) {
        if (isAnchored(s.x1, s.y1, s) && isAnchored(s.x2, s.y2, s)) {
          kept.push(s);
        } else {
          changed = true;
        }
      }
      return kept;
    };

    segsF = pruneLayer(segsF);
    segsB = pruneLayer(segsB);
    if (!changed) break;
  }

  return { layerSegs: [segsF, segsB], netVias: vias };
}

// ==================== BOUNDED 8-DIR OCTILINEAR A* PASS ====================

// 8 octilinear steps: [dx, dy, dirCode, isDiag]
// dirCode: 0=E, 1=W, 2=S, 3=N, 4=SE, 5=SW, 6=NE, 7=NW
const OCTA_DIRS: ReadonlyArray<[number, number, number, boolean]> = [
  [1, 0, 0, false],
  [-1, 0, 1, false],
  [0, 1, 2, false],
  [0, -1, 3, false],
  [1, 1, 4, true],
  [-1, 1, 5, true],
  [1, -1, 6, true],
  [-1, -1, 7, true],
];

function octileH(gx: number, gy: number, tGx: number, tGy: number): number {
  const dx = Math.abs(gx - tGx);
  const dy = Math.abs(gy - tGy);
  const mn = dx < dy ? dx : dy;
  const mx = dx > dy ? dx : dy;
  return mx + (SQRT2 - 1) * mn;
}

function runAutoroutePass(
  doc: PcbBoardDocument,
  worldPads: readonly WorldPadRef[],
  jobs: readonly NetRouteJob[],
  congestionPenalty: Float32Array,
  gridDims: { minGx: number; maxGx: number; minGy: number; maxGy: number; nx: number; ny: number }
): RouteAttemptResult {
  const { minGx, maxGx, minGy, maxGy, nx, ny } = gridDims;
  const planeSize = nx * ny;
  const totalStates = planeSize * 2;

  const index = new SpatialCopperIndex();
  for (const pad of worldPads) index.addPad(pad);

  const gScore = new Float32Array(totalStates);
  const parentState = new Int32Array(totalStates);
  const parentDir = new Int8Array(totalStates);
  const visitedStamp = new Int32Array(totalStates);
  // Tracks cells occupied by the CURRENT net on each layer (prevents duplicate F.Cu/B.Cu twin runs)
  const netLayerStamp = new Int32Array(totalStates);
  let stamp = 0;
  let curNetStamp = 0;

  const traces: PcbTraceSegment[] = [];
  const vias: PcbVia[] = [];
  const failedNetIds: string[] = [];
  let routedNets = 0;
  let traceSeq = 1;
  let viaSeq = 1;

  const stateId = (gx: number, gy: number, layerIdx: number): number =>
    layerIdx * planeSize + gy * nx + gx;

  const toGrid = (mm: number, minG: number, maxG: number): number =>
    Math.max(minG, Math.min(maxG, Math.round(mm / PCB_GRID_MM)));

  /**
   * Run multi-source 8-dir 2-layer weighted A* within search window [wMinGx..wMaxGx] × [wMinGy..wMaxGy].
   */
  const runAStarWindow = (
    netId: string,
    halfW: number,
    treeStates: ReadonlySet<number>,
    ownPadGridSet: ReadonlySet<number>,
    tGx: number,
    tGy: number,
    targetIsSmd: boolean,
    wMinGx: number,
    wMaxGx: number,
    wMinGy: number,
    wMaxGy: number,
    maxExpansions: number
  ): number => {
    const targetState0 = stateId(tGx, tGy, 0);
    const targetState1 = targetIsSmd ? -1 : stateId(tGx, tGy, 1);

    stamp++;
    const heap = new BinaryMinHeap();
    for (const sId of treeStates) {
      const layerIdx = sId >= planeSize ? 1 : 0;
      const rem = sId - layerIdx * planeSize;
      const sy = Math.floor(rem / nx);
      const sx = rem - sy * nx;
      if (sx < wMinGx || sx > wMaxGx || sy < wMinGy || sy > wMaxGy) continue;
      visitedStamp[sId] = stamp;
      gScore[sId] = 0;
      parentState[sId] = -1;
      parentDir[sId] = -1;
      heap.push(sId, WEIGHTED_ASTAR_W * octileH(sx, sy, tGx, tGy));
    }

    let expansions = 0;
    while (heap.size > 0 && expansions < maxExpansions) {
      const cur = heap.pop();
      if (cur === targetState0 || (targetState1 >= 0 && cur === targetState1)) {
        return cur;
      }
      expansions++;

      const curG = gScore[cur];
      const curLayer = (cur >= planeSize ? 1 : 0) as 0 | 1;
      const rem = cur - curLayer * planeSize;
      const cy = Math.floor(rem / nx);
      const cx = rem - cy * nx;
      const curX = cx * PCB_GRID_MM;
      const curY = cy * PCB_GRID_MM;
      const prevD = parentDir[cur];

      // 1. 8-direction octilinear moves on current layer
      for (let d = 0; d < 8; d++) {
        const [ddx, ddy, dirCode, isDiag] = OCTA_DIRS[d];
        const nGx = cx + ddx;
        const nGy = cy + ddy;
        if (nGx < wMinGx || nGx > wMaxGx || nGy < wMinGy || nGy > wMaxGy) continue;

        const nextState = stateId(nGx, nGy, curLayer);
        let stepCost: number;
        if (isDiag) {
          stepCost = 1.42;
        } else {
          // Gentle layer preference: F.Cu favors H (dirCode 0/1), B.Cu favors V (dirCode 2/3)
          const isHoriz = dirCode <= 1;
          const preferred = (curLayer === 0 && isHoriz) || (curLayer === 1 && !isHoriz);
          stepCost = preferred ? 1.0 : 1.18;
        }

        if (prevD >= 0 && prevD < 8 && prevD !== dirCode) {
          stepCost += 0.22;
        }

        // Discourage twin parallel same-net traces directly stacked on the opposite layer
        const otherLayerState = stateId(nGx, nGy, curLayer === 0 ? 1 : 0);
        if (
          netLayerStamp[otherLayerState] === curNetStamp &&
          !ownPadGridSet.has(nGy * nx + nGx)
        ) {
          stepCost += 2.5;
        }

        // Add negotiated congestion history cost from prior failed passes
        stepCost += congestionPenalty[nGy * nx + nGx];

        const candG = curG + stepCost;
        if (visitedStamp[nextState] === stamp && candG >= gScore[nextState] - 1e-4) {
          continue;
        }

        const nX = nGx * PCB_GRID_MM;
        const nY = nGy * PCB_GRID_MM;
        if (!index.segmentClear(netId, curLayer, halfW, curX, curY, nX, nY, doc.mountingHolesMm)) {
          continue;
        }

        visitedStamp[nextState] = stamp;
        gScore[nextState] = candG;
        parentState[nextState] = cur;
        parentDir[nextState] = dirCode;
        heap.push(nextState, candG + WEIGHTED_ASTAR_W * octileH(nGx, nGy, tGx, tGy));
      }

      // 2. Layer switch (plated via or free through-hole pad transition)
      const otherLayer = (curLayer === 0 ? 1 : 0) as 0 | 1;
      const viaState = stateId(cx, cy, otherLayer);
      const onOwnPad = ownPadGridSet.has(cy * nx + cx);
      const viaCost = onOwnPad ? 0.08 : 14.0;
      const candViaG = curG + viaCost;

      if (visitedStamp[viaState] !== stamp || candViaG < gScore[viaState] - 1e-4) {
        if (onOwnPad || index.viaClear(netId, curX, curY, doc.mountingHolesMm)) {
          visitedStamp[viaState] = stamp;
          gScore[viaState] = candViaG;
          parentState[viaState] = cur;
          parentDir[viaState] = 8;
          heap.push(viaState, candViaG + WEIGHTED_ASTAR_W * octileH(cx, cy, tGx, tGy));
        }
      }
    }

    return -1;
  };

  const canSafePadEntry = (
    netId: string,
    layerIdx: 0 | 1,
    hw: number,
    gxMm: number,
    gyMm: number,
    padX: number,
    padY: number
  ): boolean => {
    if (Math.hypot(gxMm - padX, gyMm - padY) <= 0.02) return true;
    if (index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, padX, padY, doc.mountingHolesMm)) {
      return true;
    }
    if (
      index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, padX, gyMm, doc.mountingHolesMm) &&
      index.segmentClear(netId, layerIdx, hw, padX, gyMm, padX, padY, doc.mountingHolesMm)
    ) {
      return true;
    }
    if (
      index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, gxMm, padY, doc.mountingHolesMm) &&
      index.segmentClear(netId, layerIdx, hw, gxMm, padY, padX, padY, doc.mountingHolesMm)
    ) {
      return true;
    }
    return false;
  };

  /** Validate safe connection from grid point to an off-grid pad center (Bug #1 fix: zero unchecked spurs!) */
  const appendSafePadEntry = (
    edges: RawEdge[],
    netId: string,
    layerIdx: 0 | 1,
    widthMm: number,
    gxMm: number,
    gyMm: number,
    padX: number,
    padY: number
  ): void => {
    if (Math.hypot(gxMm - padX, gyMm - padY) <= 0.02) return;
    const widthsToTry =
      widthMm > NECK_DOWN_POWER_MM + 0.01 ? [widthMm, NECK_DOWN_POWER_MM] : [widthMm];
    for (const w of widthsToTry) {
      const hw = w / 2;
      if (index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, padX, padY, doc.mountingHolesMm)) {
        edges.push({ x1: gxMm, y1: gyMm, x2: padX, y2: padY, widthMm: w });
        return;
      }
      // Try 2-segment L-doglegs if direct diagonal is pinched (e.g. 1.27 mm-pitch off-grid castellated SMD pads!)
      if (
        index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, padX, gyMm, doc.mountingHolesMm) &&
        index.segmentClear(netId, layerIdx, hw, padX, gyMm, padX, padY, doc.mountingHolesMm)
      ) {
        edges.push(
          { x1: gxMm, y1: gyMm, x2: padX, y2: gyMm, widthMm: w },
          { x1: padX, y1: gyMm, x2: padX, y2: padY, widthMm: w }
        );
        return;
      }
      if (
        index.segmentClear(netId, layerIdx, hw, gxMm, gyMm, gxMm, padY, doc.mountingHolesMm) &&
        index.segmentClear(netId, layerIdx, hw, gxMm, padY, padX, padY, doc.mountingHolesMm)
      ) {
        edges.push(
          { x1: gxMm, y1: gyMm, x2: gxMm, y2: padY, widthMm: w },
          { x1: gxMm, y1: padY, x2: padX, y2: padY, widthMm: w }
        );
        return;
      }
    }
  };

  for (const job of jobs) {
    const { netId, pads, isPower, widthMm } = job;
    curNetStamp++;

    const entryHalfW = (isPower ? NECK_DOWN_POWER_MM : widthMm) / 2;
    const ownPadGridSet = new Set<number>();
    const padCoords = pads.map((p) => {
      const isSmd = p.pad.drillMm <= 0.01;
      let gx = toGrid(p.x, minGx, maxGx);
      let gy = toGrid(p.y, minGy, maxGy);
      let usedEscapeAnchor = false;
      const offGrid = Math.hypot(gx * PCB_GRID_MM - p.x, gy * PCB_GRID_MM - p.y) > 0.05;
      if (offGrid) {
        const curGxMm = roundMm(gx * PCB_GRID_MM);
        const curGyMm = roundMm(gy * PCB_GRID_MM);
        if (!canSafePadEntry(netId, 0, entryHalfW, curGxMm, curGyMm, p.x, p.y)) {
          // Find nearest outward clear escape grid cell (handles 0.635 mm off-grid SMD castellated pins cleanly!)
          const outDx = p.x - p.fp.xMm;
          const outDy = p.y - p.fp.yMm;
          const cands: Array<{ ex: number; ey: number; score: number }> = [];
          for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
              const ex = gx + dx;
              const ey = gy + dy;
              if (ex < minGx || ex > maxGx || ey < minGy || ey > maxGy) continue;
              const exMm = roundMm(ex * PCB_GRID_MM);
              const eyMm = roundMm(ey * PCB_GRID_MM);
              const d = Math.hypot(exMm - p.x, eyMm - p.y);
              const dotOut = (exMm - p.x) * outDx + (eyMm - p.y) * outDy;
              cands.push({ ex, ey, score: d + (dotOut < 0 ? 3.0 : 0) });
            }
          }
          cands.sort((a, b) => a.score - b.score);
          for (const c of cands) {
            if (canSafePadEntry(netId, 0, entryHalfW, roundMm(c.ex * PCB_GRID_MM), roundMm(c.ey * PCB_GRID_MM), p.x, p.y)) {
              gx = c.ex;
              gy = c.ey;
              usedEscapeAnchor = true;
              break;
            }
          }
        }
      }
      if (!isSmd && !usedEscapeAnchor) {
        ownPadGridSet.add(gy * nx + gx);
      }
      return { pad: p, gx, gy, isSmd };
    });

    const connectedPadIndices = new Set<number>([0]);
    const attemptedUnroutable = new Set<number>();
    const treeStates = new Set<number>([stateId(padCoords[0].gx, padCoords[0].gy, 0)]);
    netLayerStamp[stateId(padCoords[0].gx, padCoords[0].gy, 0)] = curNetStamp;
    if (!padCoords[0].isSmd) {
      treeStates.add(stateId(padCoords[0].gx, padCoords[0].gy, 1));
      netLayerStamp[stateId(padCoords[0].gx, padCoords[0].gy, 1)] = curNetStamp;
    }

    const treePoints: Array<{ x: number; y: number; gx: number; gy: number }> = [
      { x: padCoords[0].pad.x, y: padCoords[0].pad.y, gx: padCoords[0].gx, gy: padCoords[0].gy },
    ];
    let treeMinGx = padCoords[0].gx;
    let treeMaxGx = padCoords[0].gx;
    let treeMinGy = padCoords[0].gy;
    let treeMaxGy = padCoords[0].gy;

    const netUnitEdges: [RawEdge[], RawEdge[]] = [[], []];
    const netVias: PcbVia[] = [];
    const viaKeySet = new Set<string>();
    const pinnedKeys = new Set<string>();
    for (const pc of padCoords) {
      pinnedKeys.add(keyPt(roundMm(pc.gx * PCB_GRID_MM), roundMm(pc.gy * PCB_GRID_MM)));
      pinnedKeys.add(keyPt(pc.pad.x, pc.pad.y));
    }

    let netAllConnected = true;

    while (connectedPadIndices.size + attemptedUnroutable.size < padCoords.length) {
      // Pick closest unconnected & unattempted pad to current routed tree
      let bestTargetIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < padCoords.length; i++) {
        if (connectedPadIndices.has(i) || attemptedUnroutable.has(i)) continue;
        const tp = padCoords[i].pad;
        for (const sp of treePoints) {
          const d = Math.hypot(tp.x - sp.x, tp.y - sp.y);
          if (d < bestDist) {
            bestDist = d;
            bestTargetIdx = i;
          }
        }
      }

      if (bestTargetIdx < 0) break;
      const target = padCoords[bestTargetIdx];
      const tGx = target.gx;
      const tGy = target.gy;
      const targetState0 = stateId(tGx, tGy, 0);
      const targetState1 = stateId(tGx, tGy, 1);

      const targetAlreadyInTree = target.isSmd
        ? treeStates.has(targetState0)
        : treeStates.has(targetState0) || treeStates.has(targetState1);
      if (targetAlreadyInTree) {
        const entryLayer: 0 | 1 = treeStates.has(targetState0) ? 0 : 1;
        appendSafePadEntry(
          netUnitEdges[entryLayer],
          netId,
          entryLayer,
          widthMm,
          roundMm(tGx * PCB_GRID_MM),
          roundMm(tGy * PCB_GRID_MM),
          target.pad.x,
          target.pad.y
        );
        connectedPadIndices.add(bestTargetIdx);
        treePoints.push({ x: target.pad.x, y: target.pad.y, gx: tGx, gy: tGy });
        continue;
      }

      // Bounded expanding search window (+10 cells first -> full board fallback!)
      const padBox = 10;
      const bMinGx = Math.max(minGx, Math.min(treeMinGx, tGx) - padBox);
      const bMaxGx = Math.min(maxGx, Math.max(treeMaxGx, tGx) + padBox);
      const bMinGy = Math.max(minGy, Math.min(treeMinGy, tGy) - padBox);
      const bMaxGy = Math.min(maxGy, Math.max(treeMaxGy, tGy) + padBox);
      const boxCap = (bMaxGx - bMinGx + 1) * (bMaxGy - bMinGy + 1) * 2;
      const fullCap = Math.min(totalStates * 2, 160_000);

      let activeWidthMm = widthMm;
      let foundGoal = runAStarWindow(
        netId,
        activeWidthMm / 2,
        treeStates,
        ownPadGridSet,
        tGx,
        tGy,
        target.isSmd,
        bMinGx,
        bMaxGx,
        bMinGy,
        bMaxGy,
        boxCap
      );

      // Expand to full board if local window blocked
      if (
        foundGoal < 0 &&
        (bMinGx > minGx || bMaxGx < maxGx || bMinGy > minGy || bMaxGy < maxGy)
      ) {
        foundGoal = runAStarWindow(
          netId,
          activeWidthMm / 2,
          treeStates,
          ownPadGridSet,
          tGx,
          tGy,
          target.isSmd,
          minGx,
          maxGx,
          minGy,
          maxGy,
          fullCap
        );
      }

      // Bug #3 Fix: Graceful power trace neck-down (0.65 -> 0.40 mm) ONLY if blocked at tight pin entries
      if (foundGoal < 0 && isPower && activeWidthMm > NECK_DOWN_POWER_MM + 0.01) {
        activeWidthMm = NECK_DOWN_POWER_MM;
        foundGoal = runAStarWindow(
          netId,
          activeWidthMm / 2,
          treeStates,
          ownPadGridSet,
          tGx,
          tGy,
          target.isSmd,
          bMinGx,
          bMaxGx,
          bMinGy,
          bMaxGy,
          boxCap
        );
        if (foundGoal < 0) {
          foundGoal = runAStarWindow(
            netId,
            activeWidthMm / 2,
            treeStates,
            ownPadGridSet,
            tGx,
            tGy,
            target.isSmd,
            minGx,
            maxGx,
            minGy,
            maxGy,
            fullCap
          );
        }
      }

      // Bug #4 Fix: NEVER falsely mark an unrouted pad as connected!
      if (foundGoal < 0) {
        netAllConnected = false;
        attemptedUnroutable.add(bestTargetIdx);
        continue;
      }

      // Reconstruct path from foundGoal back to tree source
      const rawStates: number[] = [];
      let cursor = foundGoal;
      while (cursor >= 0) {
        rawStates.push(cursor);
        cursor = parentState[cursor];
      }
      rawStates.reverse();

      interface LayerRun {
        layerIdx: 0 | 1;
        pts: Array<{ x: number; y: number }>;
      }
      const runs: LayerRun[] = [];

      for (let k = 0; k < rawStates.length; k++) {
        const s = rawStates[k];
        const lIdx = (s >= planeSize ? 1 : 0) as 0 | 1;
        const r = s - lIdx * planeSize;
        const gy = Math.floor(r / nx);
        const gx = r - gy * nx;
        const wx = roundMm(gx * PCB_GRID_MM);
        const wy = roundMm(gy * PCB_GRID_MM);

        treeStates.add(s);
        netLayerStamp[s] = curNetStamp;
        treePoints.push({ x: wx, y: wy, gx, gy });
        if (gx < treeMinGx) treeMinGx = gx;
        if (gx > treeMaxGx) treeMaxGx = gx;
        if (gy < treeMinGy) treeMinGy = gy;
        if (gy > treeMaxGy) treeMaxGy = gy;

        if (k === 0) {
          runs.push({ layerIdx: lIdx, pts: [{ x: wx, y: wy }] });
        } else {
          const prevRun = runs[runs.length - 1];
          if (prevRun.layerIdx === lIdx) {
            prevRun.pts.push({ x: wx, y: wy });
          } else {
            pinnedKeys.add(keyPt(wx, wy));
            if (!ownPadGridSet.has(gy * nx + gx)) {
              const vKey = `${netId}:${gx}:${gy}`;
              if (!viaKeySet.has(vKey)) {
                viaKeySet.add(vKey);
                netVias.push({
                  id: `via_${viaSeq++}`,
                  netId,
                  xMm: wx,
                  yMm: wy,
                  diameterMm: PCB_VIA_DIAMETER_MM,
                  drillMm: PCB_VIA_DRILL_MM,
                });
              }
            }
            runs.push({ layerIdx: lIdx, pts: [{ x: wx, y: wy }] });
          }
        }
      }

      // Record edges cleanly + validated off-grid pad entries (Bug #1 fix)
      for (const run of runs) {
        for (let i = 0; i < run.pts.length - 1; i++) {
          const a = run.pts[i];
          const b = run.pts[i + 1];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
          netUnitEdges[run.layerIdx].push({
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            widthMm: activeWidthMm,
          });
        }
      }

      if (runs.length > 0) {
        const lastRun = runs[runs.length - 1];
        const lastPt = lastRun.pts[lastRun.pts.length - 1];
        appendSafePadEntry(
          netUnitEdges[lastRun.layerIdx],
          netId,
          lastRun.layerIdx,
          activeWidthMm,
          lastPt.x,
          lastPt.y,
          target.pad.x,
          target.pad.y
        );
        const firstRun = runs[0];
        const firstPt = firstRun.pts[0];
        const firstPtKey = keyPt(firstPt.x, firstPt.y);
        for (const idx of connectedPadIndices) {
          const pc = padCoords[idx];
          const sp = pc.pad;
          if (
            Math.hypot(firstPt.x - sp.x, firstPt.y - sp.y) > 0.02 &&
            firstPtKey === keyPt(roundMm(pc.gx * PCB_GRID_MM), roundMm(pc.gy * PCB_GRID_MM))
          ) {
            appendSafePadEntry(
              netUnitEdges[firstRun.layerIdx],
              netId,
              firstRun.layerIdx,
              activeWidthMm,
              firstPt.x,
              firstPt.y,
              sp.x,
              sp.y
            );
            break;
          }
        }
      }

      connectedPadIndices.add(bestTargetIdx);
      treeStates.add(targetState0);
      netLayerStamp[targetState0] = curNetStamp;
      if (!target.isSmd) {
        treeStates.add(targetState1);
        netLayerStamp[targetState1] = curNetStamp;
      }
      treePoints.push({ x: target.pad.x, y: target.pad.y, gx: tGx, gy: tGy });
    }

    // Post-route cleanup: merge collinear -> smooth staircases/micro-jogs -> frozen-length 45° miter -> sweep orphans/stubs
    const cleanedF = buildCleanLayerSegmentsForNet(
      netUnitEdges[0],
      pinnedKeys,
      netId,
      0,
      index,
      doc.mountingHolesMm
    );
    const cleanedB = buildCleanLayerSegmentsForNet(
      netUnitEdges[1],
      pinnedKeys,
      netId,
      1,
      index,
      doc.mountingHolesMm
    );
    const swept = sweepOrphansAndStubsForNet(pads, [cleanedF, cleanedB], netVias);

    for (const v of swept.netVias) {
      vias.push(v);
      index.addVia({ netId, x: v.xMm, y: v.yMm, radius: VIA_RADIUS_MM });
    }

    for (let layerIdx = 0 as 0 | 1; layerIdx < 2; layerIdx = (layerIdx + 1) as 0 | 1) {
      const layerName: PcbLayer = layerIdx === 0 ? 'F.Cu' : 'B.Cu';
      for (const s of swept.layerSegs[layerIdx]) {
        traces.push({
          id: `tr_${traceSeq++}`,
          netId,
          layer: layerName,
          widthMm: s.widthMm,
          x1: roundMm(s.x1),
          y1: roundMm(s.y1),
          x2: roundMm(s.x2),
          y2: roundMm(s.y2),
          isPowerNet: isPower,
        });
        index.addSegment({
          netId,
          layerIdx,
          widthMm: s.widthMm,
          halfW: s.widthMm / 2,
          x1: s.x1,
          y1: s.y1,
          x2: s.x2,
          y2: s.y2,
        });
      }
    }

    if (netAllConnected) {
      routedNets++;
    } else {
      failedNetIds.push(netId);
    }
  }

  let totalLengthMm = 0;
  for (const t of traces) totalLengthMm += Math.hypot(t.x2 - t.x1, t.y2 - t.y1);

  return { traces, vias, routedNets, failedNetIds, totalLengthMm };
}

/**
 * Recompute ratsnest, routed counts, DRC violations, and assembly steps on a document.
 */
export function finalizePcbDocument(doc: PcbBoardDocument): PcbBoardDocument {
  const { ratsnest, routedNetCount, totalRoutableNets } = computePcbRatsnestAndStats(doc);
  const nextDoc: PcbBoardDocument = {
    ...doc,
    ratsnest,
    routedNetCount,
    totalRoutableNets,
    drcViolations: [],
    assemblySteps: [],
  };
  nextDoc.drcViolations = runPcbDrc(nextDoc);
  nextDoc.assemblySteps = buildPcbAssemblySteps(nextDoc);
  return nextDoc;
}

/**
 * Run the Phase 36 8-direction 45° octilinear 2-layer A* autorouter across all multi-pad nets,
 * with up to 4 adaptive congestion-negotiated rip-up & reroute passes.
 */
export function autoRoutePcb(doc: PcbBoardDocument): PcbBoardDocument {
  const worldPads = collectWorldPads(doc.footprints);
  const padsByNet = new Map<string, WorldPadRef[]>();
  for (const ref of worldPads) {
    if (!ref.pad.netId) continue;
    let list = padsByNet.get(ref.pad.netId);
    if (!list) {
      list = [];
      padsByNet.set(ref.pad.netId, list);
    }
    list.push(ref);
  }

  const powerNetSet = new Set<string>();
  if (doc.gndNetId) powerNetSet.add(doc.gndNetId);
  for (const fp of doc.footprints) {
    const cid = fp.catalogId.toLowerCase();
    if (
      cid.startsWith('pcb-header-pwr') ||
      cid.startsWith('pcb-header-ac') ||
      cid.startsWith('battery-') ||
      cid.startsWith('reg-lm78') ||
      cid.startsWith('reg-lm317')
    ) {
      for (const p of fp.pads) {
        if (p.netId) powerNetSet.add(p.netId);
      }
    }
  }

  const jobs: NetRouteJob[] = [];
  for (const [netId, pads] of padsByNet.entries()) {
    if (pads.length < 2) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pads) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const isPower = isPowerNetId(netId, doc.gndNetId, powerNetSet);
    const span = maxX - minX + (maxY - minY);
    const overrideWidth = doc.netWidthOverridesMm?.[netId];
    const resolvedWidth =
      typeof overrideWidth === 'number' && Number.isFinite(overrideWidth) && overrideWidth >= 0.15
        ? roundMm(Math.min(3.0, overrideWidth))
        : isPower
          ? PCB_POWER_TRACE_MM
          : PCB_SIGNAL_TRACE_MM;
    jobs.push({
      netId,
      pads,
      isPower,
      widthMm: resolvedWidth,
      priorityScore: (isPower ? 1000 : 0) + pads.length * 14 + span,
      bboxMinX: minX,
      bboxMaxX: maxX,
      bboxMinY: minY,
      bboxMaxY: maxY,
    });
  }

  jobs.sort((a, b) => a.priorityScore - b.priorityScore);

  const minGx = Math.max(1, Math.ceil(PCB_EDGE_CLEARANCE_MM / PCB_GRID_MM));
  const maxGx = Math.floor((doc.widthMm - PCB_EDGE_CLEARANCE_MM) / PCB_GRID_MM);
  const minGy = Math.max(1, Math.ceil(PCB_EDGE_CLEARANCE_MM / PCB_GRID_MM));
  const maxGy = Math.floor((doc.heightMm - PCB_EDGE_CLEARANCE_MM) / PCB_GRID_MM);
  const nx = Math.max(2, maxGx + 2);
  const ny = Math.max(2, maxGy + 2);
  const gridDims = { minGx, maxGx, minGy, maxGy, nx, ny };
  const congestionPenalty = new Float32Array(nx * ny);

  const isBetterAttempt = (a: RouteAttemptResult, b: RouteAttemptResult): boolean => {
    if (a.routedNets !== b.routedNets) return a.routedNets > b.routedNets;
    if (a.vias.length !== b.vias.length) return a.vias.length < b.vias.length;
    return a.totalLengthMm < b.totalLengthMm - 0.1;
  };

  let curOrder = jobs;
  let best = runAutoroutePass(doc, worldPads, curOrder, congestionPenalty, gridDims);

  // Up to 3 additional negotiated congestion rip-up & reroute passes if any net failed
  const maxRetries = 3;
  for (let pass = 1; pass <= maxRetries && best.failedNetIds.length > 0; pass++) {
    const failedSet = new Set(best.failedNetIds);

    // Bump congestion history inside failed nets' bounding boxes along existing blocking traces
    for (const failedJob of jobs) {
      if (!failedSet.has(failedJob.netId)) continue;
      const fx0 = failedJob.bboxMinX - 2.54;
      const fx1 = failedJob.bboxMaxX + 2.54;
      const fy0 = failedJob.bboxMinY - 2.54;
      const fy1 = failedJob.bboxMaxY + 2.54;
      for (const tr of best.traces) {
        if (failedSet.has(tr.netId)) continue;
        if (
          Math.max(tr.x1, tr.x2) < fx0 ||
          Math.min(tr.x1, tr.x2) > fx1 ||
          Math.max(tr.y1, tr.y2) < fy0 ||
          Math.min(tr.y1, tr.y2) > fy1
        ) {
          continue;
        }
        const steps = Math.max(1, Math.ceil(Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1) / PCB_GRID_MM));
        for (let k = 0; k <= steps; k++) {
          const px = tr.x1 + ((tr.x2 - tr.x1) * k) / steps;
          const py = tr.y1 + ((tr.y2 - tr.y1) * k) / steps;
          const gx = Math.max(minGx, Math.min(maxGx, Math.round(px / PCB_GRID_MM)));
          const gy = Math.max(minGy, Math.min(maxGy, Math.round(py / PCB_GRID_MM)));
          congestionPenalty[gy * nx + gx] = Math.min(8.0, congestionPenalty[gy * nx + gx] + 1.25);
        }
      }
    }

    // Promote failed nets to the front (alternating power-first on pass 3 if still blocked)
    if (pass === 3) {
      curOrder = [
        ...jobs.filter((j) => failedSet.has(j.netId)),
        ...jobs.filter((j) => !failedSet.has(j.netId) && j.isPower),
        ...jobs.filter((j) => !failedSet.has(j.netId) && !j.isPower),
      ];
    } else {
      curOrder = [
        ...jobs.filter((j) => failedSet.has(j.netId)),
        ...jobs.filter((j) => !failedSet.has(j.netId)),
      ];
    }

    const attempt = runAutoroutePass(doc, worldPads, curOrder, congestionPenalty, gridDims);
    if (isBetterAttempt(attempt, best)) {
      best = attempt;
    }
  }

  return finalizePcbDocument({
    ...doc,
    traces: best.traces,
    vias: best.vias,
  });
}

// ==================== INTERACTIVE PCB EDITING ACTIONS ====================

export function movePcbFootprint(
  doc: PcbBoardDocument,
  footprintId: string,
  xMm: number,
  yMm: number
): PcbBoardDocument {
  let changed = false;
  const footprints = doc.footprints.map((fp) => {
    if (fp.id !== footprintId) return fp;
    changed = true;
    const snappedX = snapMmToGrid(
      Math.max(PCB_EDGE_CLEARANCE_MM, Math.min(doc.widthMm - PCB_EDGE_CLEARANCE_MM, xMm)),
      PCB_GRID_MM
    );
    const snappedY = snapMmToGrid(
      Math.max(PCB_EDGE_CLEARANCE_MM, Math.min(doc.heightMm - PCB_EDGE_CLEARANCE_MM, yMm)),
      PCB_GRID_MM
    );
    return { ...fp, xMm: snappedX, yMm: snappedY };
  });

  if (!changed) return doc;
  return finalizePcbDocument({
    ...doc,
    footprints,
  });
}

export function rotatePcbFootprint(
  doc: PcbBoardDocument,
  footprintId: string
): PcbBoardDocument {
  let changed = false;
  const footprints = doc.footprints.map((fp) => {
    if (fp.id !== footprintId) return fp;
    changed = true;
    const nextRot = ((fp.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270;
    return { ...fp, rotationDeg: nextRot };
  });

  if (!changed) return doc;
  return finalizePcbDocument({
    ...doc,
    footprints,
  });
}

/**
 * Add a manual copper polyline trace on the chosen layer (plus optional plated vias)
 * and recompute connectivity & DRC.
 */
export function addManualPcbTrace(
  doc: PcbBoardDocument,
  netId: string,
  layer: PcbLayer,
  pointsMm: Array<{ x: number; y: number }>,
  widthMm?: number,
  viasMm?: Array<{ x: number; y: number }>
): PcbBoardDocument {
  if (!netId || (pointsMm.length < 2 && (!viasMm || viasMm.length === 0))) return doc;
  const isPower = isPowerNetId(netId, doc.gndNetId);
  const w = widthMm ?? (isPower ? PCB_POWER_TRACE_MM : PCB_SIGNAL_TRACE_MM);

  const addedTraces: PcbTraceSegment[] = [];
  const baseIdx = doc.traces.length + 1;
  for (let i = 0; i < pointsMm.length - 1; i++) {
    const a = pointsMm[i];
    const b = pointsMm[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) continue;
    addedTraces.push({
      id: `tr_man_${baseIdx + i}_${Date.now().toString(36)}`,
      netId,
      layer,
      widthMm: roundMm(w),
      x1: roundMm(a.x),
      y1: roundMm(a.y),
      x2: roundMm(b.x),
      y2: roundMm(b.y),
      isPowerNet: isPower,
    });
  }

  const addedVias: PcbVia[] = [];
  if (viasMm && viasMm.length > 0) {
    const baseViaIdx = doc.vias.length + 1;
    viasMm.forEach((v, idx) => {
      addedVias.push({
        id: `via_man_${baseViaIdx + idx}_${Date.now().toString(36)}`,
        netId,
        xMm: roundMm(v.x),
        yMm: roundMm(v.y),
        diameterMm: PCB_VIA_DIAMETER_MM,
        drillMm: PCB_VIA_DRILL_MM,
      });
    });
  }

  if (addedTraces.length === 0 && addedVias.length === 0) return doc;
  return finalizePcbDocument({
    ...doc,
    traces: [...doc.traces, ...addedTraces],
    vias: [...doc.vias, ...addedVias],
  });
}

/**
 * Add a multi-layer manual route (multiple layer polylines + plated vias from `L` layer-flip)
 * atomically in one document update.
 */
export function addManualPcbRoute(
  doc: PcbBoardDocument,
  netId: string,
  segments: Array<{
    layer: PcbLayer;
    pointsMm: Array<{ x: number; y: number }>;
    widthMm?: number;
  }>,
  viasMm?: Array<{ x: number; y: number }>
): PcbBoardDocument {
  if (!netId) return doc;
  const isPower = isPowerNetId(netId, doc.gndNetId);
  const stamp = Date.now().toString(36);

  const addedTraces: PcbTraceSegment[] = [];
  let segCounter = doc.traces.length + 1;
  for (const run of segments) {
    const w = run.widthMm ?? (isPower ? PCB_POWER_TRACE_MM : PCB_SIGNAL_TRACE_MM);
    for (let i = 0; i < run.pointsMm.length - 1; i++) {
      const a = run.pointsMm[i];
      const b = run.pointsMm[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) continue;
      addedTraces.push({
        id: `tr_man_${segCounter++}_${stamp}`,
        netId,
        layer: run.layer,
        widthMm: roundMm(w),
        x1: roundMm(a.x),
        y1: roundMm(a.y),
        x2: roundMm(b.x),
        y2: roundMm(b.y),
        isPowerNet: isPower,
      });
    }
  }

  const addedVias: PcbVia[] = [];
  if (viasMm && viasMm.length > 0) {
    let viaCounter = doc.vias.length + 1;
    for (const v of viasMm) {
      addedVias.push({
        id: `via_man_${viaCounter++}_${stamp}`,
        netId,
        xMm: roundMm(v.x),
        yMm: roundMm(v.y),
        diameterMm: PCB_VIA_DIAMETER_MM,
        drillMm: PCB_VIA_DRILL_MM,
      });
    }
  }

  if (addedTraces.length === 0 && addedVias.length === 0) return doc;
  return finalizePcbDocument({
    ...doc,
    traces: [...doc.traces, ...addedTraces],
    vias: [...doc.vias, ...addedVias],
  });
}

export function clearPcbTraces(doc: PcbBoardDocument): PcbBoardDocument {
  return finalizePcbDocument({
    ...doc,
    traces: [],
    vias: [],
  });
}
