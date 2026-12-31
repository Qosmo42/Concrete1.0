/**
 * CircuitLoft — Phase 58 Advanced PCB Trace Shapes & Interactive Meander / Serpentine Engine
 *
 * Pure millimeter-space geometry generator supporting 5 CAD routing modes:
 *  1. `miter45`   — Smart 2-segment 45° chamfered knee (Altium default, `Space` flips knee)
 *  2. `ortho90`   — Orthogonal 90° L-bend (`Space` flips knee)
 *  3. `curved`    — Smooth RF/High-Speed circular arc fillet discretized into clean mm polyline
 *  4. `meander`   — Interactive Serpentine / Length Tuning in 3 styles:
 *                   - `rounded`   (RF U-Bend / Trombone)
 *                   - `chamfered` (45° High-Speed Accordion)
 *                   - `square`    (90° Square Serpentine)
 *                   with automatic `minClearanceMm` pitch guard, target-length solver, and
 *                   microstrip propagation delay (`ps`) from substrate ε_r!
 *  5. `any-angle` — Direct free-angle segment
 */

import {
  PCB_DRC_CLEARANCE_MM,
  roundMm,
  type PcbMeanderSide,
  type PcbMeanderSpec,
  type PcbMeanderStyle,
  type PcbTraceShapeMode,
} from './types';

export interface MmPoint {
  x: number;
  y: number;
}

export const PCB_TRACE_SHAPE_ORDER: readonly PcbTraceShapeMode[] = [
  'miter45',
  'ortho90',
  'curved',
  'meander',
  'any-angle',
] as const;

export const PCB_MEANDER_STYLE_ORDER: readonly PcbMeanderStyle[] = [
  'rounded',
  'chamfered',
  'square',
] as const;

export const DEFAULT_MEANDER_SPEC: Readonly<PcbMeanderSpec> = Object.freeze({
  style: 'rounded',
  amplitudeMm: 2.2,
  pitchMm: 1.2,
  side: 'symmetric',
});

export function cyclePcbTraceShape(cur: PcbTraceShapeMode): PcbTraceShapeMode {
  const idx = PCB_TRACE_SHAPE_ORDER.indexOf(cur);
  return PCB_TRACE_SHAPE_ORDER[(idx + 1 + PCB_TRACE_SHAPE_ORDER.length) % PCB_TRACE_SHAPE_ORDER.length];
}

export function cyclePcbMeanderStyle(cur: PcbMeanderStyle): PcbMeanderStyle {
  const idx = PCB_MEANDER_STYLE_ORDER.indexOf(cur);
  return PCB_MEANDER_STYLE_ORDER[(idx + 1 + PCB_MEANDER_STYLE_ORDER.length) % PCB_MEANDER_STYLE_ORDER.length];
}

export function getPcbTraceShapeLabel(
  mode: PcbTraceShapeMode,
  lang: 'fa' | 'en'
): { short: string; full: string } {
  switch (mode) {
    case 'miter45':
      return { short: '45°', full: lang === 'fa' ? 'زانوی ۴۵° (Miter)' : '45° Miter' };
    case 'ortho90':
      return { short: '90°', full: lang === 'fa' ? 'قائمه ۹۰° (Ortho)' : '90° Orthogonal' };
    case 'curved':
      return { short: 'Arc', full: lang === 'fa' ? 'منحنی نرم (Curved RF)' : 'Curved Arc (RF)' };
    case 'meander':
      return { short: 'Meander', full: lang === 'fa' ? 'سیم مارپیچ (Meander)' : 'Meander / Serpentine' };
    case 'any-angle':
      return { short: 'Free', full: lang === 'fa' ? 'زاویه آزاد (Any-Angle)' : 'Any-Angle' };
  }
}

/** Deduplicate near-identical consecutive polyline points (mm) */
function cleanPolyline(pts: MmPoint[]): MmPoint[] {
  const out: MmPoint[] = [];
  for (const pt of pts) {
    const p: MmPoint = { x: roundMm(pt.x), y: roundMm(pt.y) };
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 0.015) {
      out.push(p);
    }
  }
  return out;
}

/** Exact geometric length of a millimeter polyline */
export function computePolylineLengthMm(pts: readonly MmPoint[]): number {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return roundMm(total);
}

/**
 * Guarantee meander center-to-center leg pitch strictly satisfies `minClearanceMm`
 * so adjacent serpentine legs NEVER touch or trigger self-clearance DRC violations.
 */
export function computeSafeMeanderPitchMm(
  requestedPitchMm: number,
  traceWidthMm: number,
  minClearanceMm = PCB_DRC_CLEARANCE_MM
): number {
  const safeW = Math.max(0.12, Number.isFinite(traceWidthMm) ? traceWidthMm : 0.32);
  const safeClr = Math.max(0.15, Number.isFinite(minClearanceMm) ? minClearanceMm : PCB_DRC_CLEARANCE_MM);
  const minPitch = safeW + safeClr + 0.1;
  const req = Number.isFinite(requestedPitchMm) ? requestedPitchMm : minPitch;
  return roundMm(Math.max(minPitch, Math.min(12.0, req)));
}

/**
 * Microstrip effective permittivity & signal propagation delay (`ps`) via Hammerstad-Jensen
 * approximation (`c = 0.299792458 mm/ps`).
 */
export function computeMicrostripPropagationDelayPs(
  lengthMm: number,
  er = 4.4,
  traceWidthMm = 0.32,
  substrateThicknessMm = 1.6
): { delayPs: number; epsEff: number; velocityMmPerNs: number } {
  const safeL = Math.max(0, Number.isFinite(lengthMm) ? lengthMm : 0);
  const safeEr = Math.max(1.0, Number.isFinite(er) ? er : 4.4);
  const safeW = Math.max(0.05, Number.isFinite(traceWidthMm) ? traceWidthMm : 0.32);
  const safeH = Math.max(0.1, Number.isFinite(substrateThicknessMm) ? substrateThicknessMm : 1.6);
  const epsEff = (safeEr + 1) * 0.5 + ((safeEr - 1) * 0.5) / Math.sqrt(1 + (12 * safeH) / safeW);
  const cMmPerPs = 0.299792458;
  const delayPs = (safeL * Math.sqrt(epsEff)) / cMmPerPs;
  const velocityMmPerNs = (cMmPerPs * 1000) / Math.sqrt(epsEff);
  return {
    delayPs: Math.round(delayPs * 10) / 10,
    epsEff: Math.round(epsEff * 100) / 100,
    velocityMmPerNs: Math.round(velocityMmPerNs * 10) / 10,
  };
}

/** Build a smart 2-segment 45° elbow path; `flipKnee` toggles straight-then-45° vs 45°-then-straight */
export function buildMiter45Points(a: MmPoint, b: MmPoint, flipKnee = false): MmPoint[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (adx < 0.05 || ady < 0.05 || Math.abs(adx - ady) < 0.05) {
    return [a, b];
  }
  const diag = Math.min(adx, ady);
  let mid: MmPoint;
  if (!flipKnee) {
    mid =
      adx > ady
        ? { x: a.x + Math.sign(dx) * (adx - diag), y: a.y }
        : { x: a.x, y: a.y + Math.sign(dy) * (ady - diag) };
  } else {
    mid =
      adx > ady
        ? { x: a.x + Math.sign(dx) * diag, y: b.y }
        : { x: b.x, y: a.y + Math.sign(dy) * diag };
  }
  return cleanPolyline([a, mid, b]);
}

/** Build an orthogonal 90° L-bend; `flipKnee` toggles H-then-V vs V-then-H */
export function buildOrtho90Points(a: MmPoint, b: MmPoint, flipKnee = false): MmPoint[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 0.05 || Math.abs(dy) < 0.05) {
    return [a, b];
  }
  const mid: MmPoint = flipKnee ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
  return cleanPolyline([a, mid, b]);
}

/** Build a smooth RF circular-arc corner between `a` and `b` (discretized into mm polyline) */
export function buildCurvedArcPoints(
  a: MmPoint,
  b: MmPoint,
  flipKnee = false,
  arcSegments = 10
): MmPoint[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (adx < 0.1 || ady < 0.1) {
    return [a, b];
  }
  const corner: MmPoint = flipKnee ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
  const r = Math.min(adx, ady) * 0.72;
  if (r < 0.25) return [a, corner, b];

  // Unit vectors along incoming (corner -> a) and outgoing (corner -> b) legs
  const inLen = Math.hypot(a.x - corner.x, a.y - corner.y);
  const outLen = Math.hypot(b.x - corner.x, b.y - corner.y);
  const ux1 = (a.x - corner.x) / inLen;
  const uy1 = (a.y - corner.y) / inLen;
  const ux2 = (b.x - corner.x) / outLen;
  const uy2 = (b.y - corner.y) / outLen;

  const t1: MmPoint = { x: corner.x + ux1 * r, y: corner.y + uy1 * r };
  const t2: MmPoint = { x: corner.x + ux2 * r, y: corner.y + uy2 * r };
  // For a 90° corner, circle center is simply corner + (ux1 + ux2) * r
  const cx = corner.x + (ux1 + ux2) * r;
  const cy = corner.y + (uy1 + uy2) * r;

  const ang1 = Math.atan2(t1.y - cy, t1.x - cx);
  let ang2 = Math.atan2(t2.y - cy, t2.x - cx);
  let delta = ang2 - ang1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  ang2 = ang1 + delta;

  const pts: MmPoint[] = [a, t1];
  const steps = Math.max(4, Math.min(18, arcSegments));
  for (let i = 1; i < steps; i++) {
    const theta = ang1 + (delta * i) / steps;
    pts.push({ x: cx + Math.cos(theta) * r, y: cy + Math.sin(theta) * r });
  }
  pts.push(t2, b);
  return cleanPolyline(pts);
}

/**
 * Generate a DRC-safe Serpentine / Meander polyline between `start` and `end` in local `(s, t)` space,
 * supporting all 3 styles (`rounded`, `chamfered`, `square`) and 3 sides (`symmetric`, `left`, `right`).
 */
export function generateMeanderPolyline(
  start: MmPoint,
  end: MmPoint,
  rawSpec: Partial<PcbMeanderSpec>,
  traceWidthMm = 0.32,
  minClearanceMm = PCB_DRC_CLEARANCE_MM
): {
  points: MmPoint[];
  spec: PcbMeanderSpec;
  straightLengthMm: number;
  totalLengthMm: number;
  addedLengthMm: number;
  lobeCount: number;
} {
  const style: PcbMeanderStyle = rawSpec.style ?? DEFAULT_MEANDER_SPEC.style;
  const side: PcbMeanderSide = rawSpec.side ?? DEFAULT_MEANDER_SPEC.side;
  const safePitch = computeSafeMeanderPitchMm(
    rawSpec.pitchMm ?? DEFAULT_MEANDER_SPEC.pitchMm,
    traceWidthMm,
    minClearanceMm
  );
  const amp = roundMm(Math.max(0.3, Math.min(24.0, rawSpec.amplitudeMm ?? DEFAULT_MEANDER_SPEC.amplitudeMm)));
  const resolvedSpec: PcbMeanderSpec = {
    style,
    amplitudeMm: amp,
    pitchMm: safePitch,
    side,
    ...(rawSpec.targetLengthMm !== undefined ? { targetLengthMm: rawSpec.targetLengthMm } : {}),
  };

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const straightLen = Math.hypot(dx, dy);
  if (straightLen < 0.05) {
    return {
      points: [start, end],
      spec: resolvedSpec,
      straightLengthMm: 0,
      totalLengthMm: 0,
      addedLengthMm: 0,
      lobeCount: 0,
    };
  }

  const ux = dx / straightLen;
  const uy = dy / straightLen;
  // Unit normal pointing "left" of travel direction (start -> end)
  const nx = -uy;
  const ny = ux;
  const toWorld = (s: number, t: number): MmPoint => ({
    x: start.x + ux * s + nx * t,
    y: start.y + uy * s + ny * t,
  });

  // Clean entry/exit lead-in stubs so serpentine clears start/end pads cleanly
  const stub = Math.min(straightLen * 0.2, Math.max(0.45, safePitch * 0.6));
  const activeLen = straightLen - stub * 2;
  const minActive = side === 'symmetric' ? safePitch * 2.0 : safePitch * 2.0;

  if (activeLen < minActive || amp < 0.25) {
    const pts = cleanPolyline([start, end]);
    const total = computePolylineLengthMm(pts);
    return {
      points: pts,
      spec: resolvedSpec,
      straightLengthMm: roundMm(straightLen),
      totalLengthMm: total,
      addedLengthMm: roundMm(Math.max(0, total - straightLen)),
      lobeCount: 0,
    };
  }

  // Helper to push a circular arc in local (s, t) coordinates
  const pushLocalArc = (
    localPts: Array<[number, number]>,
    cs: number,
    ct: number,
    r: number,
    aStart: number,
    aEnd: number,
    steps: number
  ) => {
    for (let i = 0; i <= steps; i++) {
      const a = aStart + ((aEnd - aStart) * i) / steps;
      localPts.push([cs + Math.cos(a) * r, ct + Math.sin(a) * r]);
    }
  };

  const localPts: Array<[number, number]> = [[0, 0]];
  let lobeCount = 0;

  if (side === 'symmetric') {
    // Alternating +A / -A serpentine: adjacent vertical legs separated by EXACTLY `p >= safePitch`!
    const N = Math.max(2, Math.floor(activeLen / safePitch));
    const p = activeLen / N;
    lobeCount = N;

    if (style === 'square') {
      localPts.push([stub, 0]);
      for (let k = 0; k < N; k++) {
        const s0 = stub + k * p;
        const s1 = s0 + p;
        const dir = k % 2 === 0 ? 1 : -1;
        localPts.push([s0, dir * amp], [s1, dir * amp]);
      }
      localPts.push([stub + activeLen, 0], [straightLen, 0]);
    } else if (style === 'chamfered') {
      const c = Math.min(p * 0.34, amp * 0.38);
      const entryC = Math.min(c, stub * 0.55);
      localPts.push([stub - entryC, 0], [stub, entryC]);
      for (let k = 0; k < N; k++) {
        const s0 = stub + k * p;
        const s1 = s0 + p;
        const dir = k % 2 === 0 ? 1 : -1;
        localPts.push(
          [s0, dir * (amp - c)],
          [s0 + c, dir * amp],
          [s1 - c, dir * amp],
          [s1, dir * (amp - c)]
        );
      }
      const lastDir = (N - 1) % 2 === 0 ? 1 : -1;
      localPts.push(
        [stub + activeLen, lastDir * entryC],
        [stub + activeLen + entryC, 0],
        [straightLen, 0]
      );
    } else {
      // `rounded`: textbook RF trombone / U-bend serpentine with semicircular crests & troughs!
      const rBend = Math.min(p * 0.495, amp * 0.48);
      const rEdge = Math.min(rBend, stub * 0.65);

      // Smooth 90° entry fillet into first upward leg at s = stub
      localPts.push([stub - rEdge, 0]);
      pushLocalArc(localPts, stub - rEdge, rEdge, rEdge, -Math.PI / 2, 0, 4);

      for (let k = 0; k < N; k++) {
        const s0 = stub + k * p;
        const s1 = s0 + p;
        const dir = k % 2 === 0 ? 1 : -1;
        const capY = dir * (amp - rBend);
        if (dir > 0) {
          // Rising up at s0 -> top U-bend over [s0, s1] -> descending at s1
          if (Math.abs(p - rBend * 2) < 0.03) {
            pushLocalArc(localPts, s0 + rBend, capY, rBend, Math.PI, 0, 8);
          } else {
            pushLocalArc(localPts, s0 + rBend, capY, rBend, Math.PI, Math.PI / 2, 4);
            pushLocalArc(localPts, s1 - rBend, capY, rBend, Math.PI / 2, 0, 4);
          }
        } else {
          // Descending at s0 -> bottom U-bend over [s0, s1] -> rising at s1
          if (Math.abs(p - rBend * 2) < 0.03) {
            pushLocalArc(localPts, s0 + rBend, capY, rBend, Math.PI, Math.PI * 2, 8);
          } else {
            pushLocalArc(localPts, s0 + rBend, capY, rBend, Math.PI, (3 * Math.PI) / 2, 4);
            pushLocalArc(localPts, s1 - rBend, capY, rBend, (3 * Math.PI) / 2, Math.PI * 2, 4);
          }
        }
      }

      // Smooth 90° exit fillet back onto baseline
      const sEnd = stub + activeLen;
      const lastDir = (N - 1) % 2 === 0 ? 1 : -1;
      if (lastDir > 0) {
        pushLocalArc(localPts, sEnd + rEdge, rEdge, rEdge, Math.PI, Math.PI / 2 + Math.PI, 4);
      } else {
        pushLocalArc(localPts, sEnd + rEdge, -rEdge, rEdge, Math.PI, Math.PI / 2, 4);
      }
      localPts.push([straightLen, 0]);
    }
  } else {
    // One-sided meander (`left` = +1, `right` = -1):
    // Each tooth spans `2*p` along s: up at s0, crest [s0, s0+p], down at s0+p, baseline [s0+p, s0+2p]
    // -> EVERY parallel vertical leg is separated by >= p >= safePitch!
    const sign = side === 'left' ? 1 : -1;
    const teeth = Math.max(1, Math.floor((activeLen + safePitch) / (safePitch * 2)));
    const p = activeLen / (teeth * 2 - 1);
    lobeCount = teeth;

    if (style === 'square') {
      for (let k = 0; k < teeth; k++) {
        const s0 = stub + k * 2 * p;
        const s1 = s0 + p;
        localPts.push([s0, 0], [s0, sign * amp], [s1, sign * amp], [s1, 0]);
      }
      localPts.push([straightLen, 0]);
    } else if (style === 'chamfered') {
      const c = Math.min(p * 0.34, amp * 0.36);
      const baseC = Math.min(c, stub * 0.55);
      for (let k = 0; k < teeth; k++) {
        const s0 = stub + k * 2 * p;
        const s1 = s0 + p;
        localPts.push(
          [s0 - baseC, 0],
          [s0, sign * baseC],
          [s0, sign * (amp - c)],
          [s0 + c, sign * amp],
          [s1 - c, sign * amp],
          [s1, sign * (amp - c)],
          [s1, sign * baseC],
          [s1 + baseC, 0]
        );
      }
      localPts.push([straightLen, 0]);
    } else {
      const rBend = Math.min(p * 0.48, amp * 0.42);
      const rBase = Math.min(rBend, stub * 0.55);
      for (let k = 0; k < teeth; k++) {
        const s0 = stub + k * 2 * p;
        const s1 = s0 + p;
        if (sign > 0) {
          localPts.push([s0 - rBase, 0]);
          pushLocalArc(localPts, s0 - rBase, rBase, rBase, -Math.PI / 2, 0, 4);
          if (Math.abs(p - rBend * 2) < 0.03) {
            pushLocalArc(localPts, s0 + rBend, amp - rBend, rBend, Math.PI, 0, 8);
          } else {
            pushLocalArc(localPts, s0 + rBend, amp - rBend, rBend, Math.PI, Math.PI / 2, 4);
            pushLocalArc(localPts, s1 - rBend, amp - rBend, rBend, Math.PI / 2, 0, 4);
          }
          pushLocalArc(localPts, s1 + rBase, rBase, rBase, Math.PI, (3 * Math.PI) / 2, 4);
        } else {
          localPts.push([s0 - rBase, 0]);
          pushLocalArc(localPts, s0 - rBase, -rBase, rBase, Math.PI / 2, 0, 4);
          if (Math.abs(p - rBend * 2) < 0.03) {
            pushLocalArc(localPts, s0 + rBend, -(amp - rBend), rBend, Math.PI, Math.PI * 2, 8);
          } else {
            pushLocalArc(localPts, s0 + rBend, -(amp - rBend), rBend, Math.PI, (3 * Math.PI) / 2, 4);
            pushLocalArc(localPts, s1 - rBend, -(amp - rBend), rBend, (3 * Math.PI) / 2, Math.PI * 2, 4);
          }
          pushLocalArc(localPts, s1 + rBase, -rBase, rBase, Math.PI, Math.PI / 2, 4);
        }
      }
      localPts.push([straightLen, 0]);
    }
  }

  const worldPts = cleanPolyline(localPts.map(([s, t]) => toWorld(s, t)));
  const totalLen = computePolylineLengthMm(worldPts);
  return {
    points: worldPts,
    spec: resolvedSpec,
    straightLengthMm: roundMm(straightLen),
    totalLengthMm: totalLen,
    addedLengthMm: roundMm(Math.max(0, totalLen - straightLen)),
    lobeCount,
  };
}

/**
 * Solve required meander `amplitudeMm` to hit a target physical trace length (`targetLengthMm`),
 * returning the updated `PcbMeanderSpec` and generated polyline.
 */
export function solveMeanderForTargetLength(
  start: MmPoint,
  end: MmPoint,
  baseSpec: Partial<PcbMeanderSpec>,
  targetLengthMm: number,
  traceWidthMm = 0.32,
  minClearanceMm = PCB_DRC_CLEARANCE_MM
): ReturnType<typeof generateMeanderPolyline> {
  const straightLen = Math.hypot(end.x - start.x, end.y - start.y);
  if (!Number.isFinite(targetLengthMm) || targetLengthMm <= straightLen + 0.2) {
    return generateMeanderPolyline(
      start,
      end,
      { ...baseSpec, amplitudeMm: 0.35, targetLengthMm: roundMm(Math.max(straightLen, targetLengthMm || straightLen)) },
      traceWidthMm,
      minClearanceMm
    );
  }

  let lo = 0.35;
  let hi = 24.0;
  let best = generateMeanderPolyline(
    start,
    end,
    { ...baseSpec, amplitudeMm: lo, targetLengthMm: roundMm(targetLengthMm) },
    traceWidthMm,
    minClearanceMm
  );

  for (let iter = 0; iter < 18; iter++) {
    const mid = (lo + hi) * 0.5;
    const cand = generateMeanderPolyline(
      start,
      end,
      { ...baseSpec, amplitudeMm: mid, targetLengthMm: roundMm(targetLengthMm) },
      traceWidthMm,
      minClearanceMm
    );
    best = cand;
    if (Math.abs(cand.totalLengthMm - targetLengthMm) < 0.04) break;
    if (cand.totalLengthMm < targetLengthMm) lo = mid;
    else hi = mid;
  }

  return best;
}

/**
 * Unified entry point for all 5 PCB trace shapes (`miter45`, `ortho90`, `curved`, `meander`, `any-angle`).
 */
export function buildRoutedTracePoints(
  start: MmPoint,
  end: MmPoint,
  shapeMode: PcbTraceShapeMode,
  options?: {
    flipKnee?: boolean;
    meanderSpec?: Partial<PcbMeanderSpec>;
    traceWidthMm?: number;
    minClearanceMm?: number;
  }
): MmPoint[] {
  const flip = Boolean(options?.flipKnee);
  switch (shapeMode) {
    case 'miter45':
      return buildMiter45Points(start, end, flip);
    case 'ortho90':
      return buildOrtho90Points(start, end, flip);
    case 'curved':
      return buildCurvedArcPoints(start, end, flip);
    case 'meander':
      return generateMeanderPolyline(
        start,
        end,
        options?.meanderSpec ?? DEFAULT_MEANDER_SPEC,
        options?.traceWidthMm ?? 0.32,
        options?.minClearanceMm ?? PCB_DRC_CLEARANCE_MM
      ).points;
    case 'any-angle':
    default:
      return cleanPolyline([start, end]);
  }
}

// ==================== SELF-CLEARANCE VERIFIER (FOR DRC & UNIT TESTS) ====================

function distPtToSegLocal(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const l2 = vx * vx + vy * vy;
  if (l2 < 1e-12) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / l2));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function orientLocal(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segDistLocal(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  const o1 = orientLocal(ax, ay, bx, by, cx, cy);
  const o2 = orientLocal(ax, ay, bx, by, dx, dy);
  const o3 = orientLocal(cx, cy, dx, dy, ax, ay);
  const o4 = orientLocal(cx, cy, dx, dy, bx, by);
  if (((o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9)) && ((o3 > 1e-9 && o4 < -1e-9) || (o3 < -1e-9 && o4 > 1e-9))) {
    return 0;
  }
  return Math.min(
    distPtToSegLocal(ax, ay, cx, cy, dx, dy),
    distPtToSegLocal(bx, by, cx, cy, dx, dy),
    distPtToSegLocal(cx, cy, ax, ay, bx, by),
    distPtToSegLocal(dx, dy, ax, ay, bx, by)
  );
}

/**
 * Compute minimum copper edge-to-edge gap (mm) between non-adjacent legs of a generated polyline
 * (skipping short contiguous arc sub-chords within `1.6 * widthMm` along the curve).
 */
export function checkPolylineSelfClearanceMm(pts: readonly MmPoint[], traceWidthMm: number): number {
  const nSeg = pts.length - 1;
  if (nSeg < 3) return Infinity;

  // Cumulative arc length along the polyline at each vertex
  const cumLen: number[] = [0];
  for (let i = 0; i < nSeg; i++) {
    cumLen.push(cumLen[i] + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));
  }

  let minGap = Infinity;
  const arcSkipMm = Math.max(traceWidthMm * 2.2, 0.9);
  for (let i = 0; i < nSeg; i++) {
    for (let j = i + 2; j < nSeg; j++) {
      // Skip segments that are just consecutive chords along the same smooth arc bend
      const alongCurveDist = cumLen[j] - cumLen[i + 1];
      if (alongCurveDist < arcSkipMm) continue;
      const d = segDistLocal(
        pts[i].x,
        pts[i].y,
        pts[i + 1].x,
        pts[i + 1].y,
        pts[j].x,
        pts[j].y,
        pts[j + 1].x,
        pts[j + 1].y
      );
      const gap = d - traceWidthMm;
      if (gap < minGap) minGap = gap;
    }
  }
  return minGap;
}
