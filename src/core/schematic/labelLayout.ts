/**
 * CircuitLoft — Pin-Aware & Wire-Aware Smart Label Placement Engine for 2D Schematics
 *
 * Pure geometric algorithm that evaluates 6 candidate placements around any schematic symbol
 * (`top`, `right`, `left`, `bottom`, plus `top-right` and `bottom-right` corners for 4-sided ICs)
 * and selects the conflict-free upright horizontal position that:
 *  1. Strongly avoids every side that carries component pins (respecting `rotationDeg` & `mirrored`).
 *  2. Avoids intersecting or crowding any real schematic wire segment (`wires`) via exact AABB-vs-segment checks.
 *  3. Avoids overlapping neighboring component bodies (`otherNodes`).
 *  4. Always stays horizontal and readable at all 4 rotations (`0° / 90° / 180° / 270°`).
 */

import { getSchematicNodeBounds, getSchematicPinWorldPos } from './pinDefinitions';
import { getWirePolyline, pointToSegmentDist } from './wireGraph';
import type {
  SchematicPinSide,
  SchematicSymbolDefinition,
  SchematicSymbolNode,
  SchematicVisualMode,
  SchematicWireEdge,
} from './types';

export type SmartLabelPlacementSide =
  | 'top'
  | 'right'
  | 'left'
  | 'bottom'
  | 'top-right'
  | 'bottom-right';

export interface LabelBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SmartLabelPlacement {
  /** Local X offset relative to `(node.x, node.y)` in SVG px */
  x: number;
  /** Local Y offset relative to `(node.x, node.y)` in SVG px */
  y: number;
  textAnchor: 'start' | 'middle' | 'end';
  side: SmartLabelPlacementSide;
  /** Estimated world-space bounding box of the rendered horizontal text */
  box: LabelBox2D;
  /** Total geometric conflict penalty (lower is better; < 100 means zero pin/wire/body overlap) */
  penalty: number;
}

/** Exact Liang-Barsky segment vs axis-aligned bounding box intersection test */
export function segmentIntersectsBox(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  box: LabelBox2D,
  pad = 0
): boolean {
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minY = box.minY - pad;
  const maxY = box.maxY + pad;

  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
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
    clip(-dy, ay - minY) &&
    clip(dy, maxY - ay)
  );
}

/** Distance from segment `(ax, ay)-(bx, by)` to axis-aligned box (0 when intersecting) */
function segmentToBoxDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  box: LabelBox2D
): number {
  if (segmentIntersectsBox(ax, ay, bx, by, box, 0)) return 0;
  const corners: Array<[number, number]> = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.maxX, box.maxY],
    [box.minX, box.maxY],
  ];
  let best = Infinity;
  // Check distances from box corners to segment
  for (const [cx, cy] of corners) {
    const d = pointToSegmentDist(cx, cy, ax, ay, bx, by).dist;
    if (d < best) best = d;
  }
  // Check distances from segment endpoints to box edges
  for (const [px, py] of [
    [ax, ay],
    [bx, by],
  ] as const) {
    const clampedX = Math.max(box.minX, Math.min(box.maxX, px));
    const clampedY = Math.max(box.minY, Math.min(box.maxY, py));
    const d = Math.hypot(px - clampedX, py - clampedY);
    if (d < best) best = d;
  }
  return best;
}

function boxesOverlap(a: LabelBox2D, b: LabelBox2D, pad = 0): boolean {
  return (
    a.minX - pad < b.maxX &&
    a.maxX + pad > b.minX &&
    a.minY - pad < b.maxY &&
    a.maxY + pad > b.minY
  );
}

function estimateLabelBoxWorld(
  nodeX: number,
  nodeY: number,
  localX: number,
  localY: number,
  anchor: 'start' | 'middle' | 'end',
  widthPx: number,
  heightPx: number
): LabelBox2D {
  const wx = nodeX + localX;
  const wy = nodeY + localY;
  let minX: number;
  let maxX: number;
  if (anchor === 'start') {
    minX = wx;
    maxX = wx + widthPx;
  } else if (anchor === 'end') {
    minX = wx - widthPx;
    maxX = wx;
  } else {
    minX = wx - widthPx * 0.5;
    maxX = wx + widthPx * 0.5;
  }
  // SVG text y is baseline -> most glyphs sit above baseline (-8.5..+2.5)
  const minY = wy - heightPx * 0.82;
  const maxY = wy + heightPx * 0.22;
  return { minX, minY, maxX, maxY };
}

/**
 * Compute optimal Pin-Aware & Wire-Aware upright horizontal label position around `node`.
 */
export function computeSmartLabelPlacement(
  node: SchematicSymbolNode,
  def: SchematicSymbolDefinition,
  wires: readonly SchematicWireEdge[],
  otherNodes: readonly SchematicSymbolNode[],
  visualMode: SchematicVisualMode = 'ieee'
): SmartLabelPlacement {
  const swapped = node.rotationDeg === 90 || node.rotationDeg === 270;
  const visHalfW = swapped ? def.halfH : def.halfW;
  const visHalfH = swapped ? def.halfW : def.halfH;

  const isSource =
    def.symbolKind === 'dc-psu' ||
    def.symbolKind === 'ac-source' ||
    def.symbolKind === 'dmm' ||
    def.symbolKind === 'battery-9v';

  // Estimate horizontal text width from `designator = value` at 9.5px JetBrains Mono
  const fullText = node.value ? `${node.designator} = ${node.value}` : node.designator;
  const estWidthPx = Math.max(24, Math.min(180, fullText.length * 5.85 + 4));
  const estHeightPx = 11.5;

  // 1. Inspect which world-space sides actually carry pins after rotation & mirroring!
  const pinCountBySide: Record<SchematicPinSide, number> = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };
  const pinStubRays: Array<{ ax: number; ay: number; bx: number; by: number }> = [];

  for (const pin of def.pins) {
    const wp = getSchematicPinWorldPos(node, pin.pinId, visualMode);
    if (!wp) continue;
    pinCountBySide[wp.side] += 1;
    // Outward 24px keepout ray along the pin's natural wire-exit direction
    const outX = wp.side === 'right' ? 24 : wp.side === 'left' ? -24 : 0;
    const outY = wp.side === 'bottom' ? 24 : wp.side === 'top' ? -24 : 0;
    pinStubRays.push({
      ax: wp.x,
      ay: wp.y,
      bx: wp.x + outX,
      by: wp.y + outY,
    });
  }

  // 2. Build resolved wire polylines (supports both free-form `points` & pin-to-pin wires)
  const nodeById = new Map<string, SchematicSymbolNode>();
  nodeById.set(node.id, node);
  for (const other of otherNodes) {
    nodeById.set(other.id, other);
  }
  const wireSegments: Array<[number, number, number, number]> = [];
  for (const w of wires) {
    const pts = getWirePolyline(w, nodeById, visualMode);
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      if (p1[0] === p2[0] && p1[1] === p2[1]) continue;
      wireSegments.push([p1[0], p1[1], p2[0], p2[1]]);
    }
  }

  // 3. Collect bounding boxes of neighboring components
  const otherBoxes: LabelBox2D[] = [];
  for (const other of otherNodes) {
    if (other.id === node.id) continue;
    const b = getSchematicNodeBounds(other, visualMode);
    otherBoxes.push({ minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY });
  }

  // 4. Candidate positions (tight enough to feel visually attached, clear of body ink)
  const sideGapX = isSource ? Math.max(24, visHalfW - 4) : visHalfW + 5;
  const sideGapTop = visHalfH + 6;
  const sideGapBottom = visHalfH + 13;

  const candidates: Array<{
    side: SmartLabelPlacementSide;
    x: number;
    y: number;
    anchor: 'start' | 'middle' | 'end';
    baseBias: number;
  }> = [
    {
      side: 'top',
      x: 0,
      y: -sideGapTop,
      anchor: 'middle',
      baseBias: isSource ? 2.0 : 0.0,
    },
    {
      side: 'right',
      x: sideGapX,
      y: 3.2,
      anchor: 'start',
      baseBias: isSource ? 1.0 : 0.6,
    },
    {
      side: 'left',
      x: -sideGapX,
      y: 3.2,
      anchor: 'end',
      baseBias: isSource ? 0.0 : 1.1,
    },
    {
      side: 'bottom',
      x: 0,
      y: sideGapBottom,
      anchor: 'middle',
      baseBias: 2.4,
    },
    {
      side: 'top-right',
      x: visHalfW + 5,
      y: -(visHalfH + 4),
      anchor: 'start',
      baseBias: 18.0,
    },
    {
      side: 'bottom-right',
      x: visHalfW + 5,
      y: visHalfH + 12,
      anchor: 'start',
      baseBias: 19.0,
    },
  ];

  let best: SmartLabelPlacement | null = null;

  for (const cand of candidates) {
    const box = estimateLabelBoxWorld(
      node.x,
      node.y,
      cand.x,
      cand.y,
      cand.anchor,
      estWidthPx,
      estHeightPx
    );

    let penalty = cand.baseBias;

    // A. Heavy pin-side penalty on cardinal sides carrying component leads!
    if (
      cand.side === 'top' ||
      cand.side === 'right' ||
      cand.side === 'bottom' ||
      cand.side === 'left'
    ) {
      const pinsOnSide = pinCountBySide[cand.side];
      if (pinsOnSide > 0) {
        penalty += 1000 + pinsOnSide * 120;
      }
    }

    // B. Pin stub & terminal proximity penalty (protects corners & multi-pin leads too)
    for (const ray of pinStubRays) {
      if (segmentIntersectsBox(ray.ax, ray.ay, ray.bx, ray.by, box, 3)) {
        penalty += 750;
      } else {
        const dPin = pointToSegmentDist(
          ray.ax,
          ray.ay,
          box.minX,
          (box.minY + box.maxY) * 0.5,
          box.maxX,
          (box.minY + box.maxY) * 0.5
        ).dist;
        if (dPin < 9) {
          penalty += (9 - dPin) * 18;
        }
      }
    }

    // C. Real schematic wire collision & clearance penalty
    for (const [ax, ay, bx, by] of wireSegments) {
      const dist = segmentToBoxDist(ax, ay, bx, by, box);
      if (dist <= 3.0) {
        penalty += 520;
      } else if (dist < 8.0) {
        penalty += (8.0 - dist) * 22;
      }
    }

    // D. Neighboring component body overlap penalty
    for (const ob of otherBoxes) {
      if (boxesOverlap(box, ob, 4)) {
        penalty += 420;
      }
    }

    if (!best || penalty < best.penalty) {
      best = {
        x: cand.x,
        y: cand.y,
        textAnchor: cand.anchor,
        side: cand.side,
        box,
        penalty: Number(penalty.toFixed(2)),
      };
    }
  }

  return best!;
}
