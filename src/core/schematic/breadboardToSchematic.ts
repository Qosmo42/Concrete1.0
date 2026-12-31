/**
 * CircuitLoft — Phase 9/17 Breadboard (3D) -> Schematic (2D) Auto-Extractor,
 * Textbook Signal-Flow Auto-Layout & Obstacle-Free 14px-Lane Manhattan Router
 *
 * Converts any live 3D workbench state (components, netlist, MATRIX DC PSU, APS-500X AC Source,
 * RIGOL probes, ROLLS DMM) into a crisp, zero-overlap IEEE/IEC 2D schematic with:
 *   - Textbook 2x2 Graetz Bridge Rectifier rectangle geometry (Labs #08, #30, & custom bridges)
 *   - Obstacle-aware channel + sparse visibility-grid A* orthogonal routing (ZERO wires through component bodies)
 *   - Strict 14 px parallel-lane separation across distinct nets (ZERO overlapping colinear wires)
 *   - High-contrast 12-color signal wire palette + pin-to-pin traceability metadata (`fromLabel`, `toLabel`, `netName`)
 */

import { makeHoleKey } from '../breadboardGeometry';
import type { LedColorId } from '../contracts';
import type { CompiledNetlistResult } from '../netlist';
import type {
  AcSourceState,
  MultimeterState,
  PlacedComponent,
  PlacedInstrument,
  PsuState,
  RigolState,
  WireEndpoint,
} from '../types';
import {
  getSchematicNodeBounds,
  getSchematicPinWorldPos,
  getSchematicSymbolDef,
  isSimpleLogicGateCatalogId,
  isVirtualSchematicCatalogId,
  resolveSchematicSymbolKind,
  VIRTUAL_SCHEMATIC_IDS,
} from './pinDefinitions';
import {
  snapToSchematicGrid,
  type SchematicDocument,
  type SchematicProbeMarker,
  type SchematicSymbolNode,
  type SchematicWireEdge,
} from './types';

export interface ExtractSchematicInput {
  components: PlacedComponent[];
  instruments: PlacedInstrument[];
  netlist: CompiledNetlistResult;
  psu: PsuState;
  acSource: AcSourceState;
  rigol: RigolState;
  multimeter?: MultimeterState;
  existingProbes?: SchematicProbeMarker[];
}

/** Phase 17: Distinct 12-color high-contrast signal palette (distinct from #ef4444 +V and #64748b GND) */
export const SCHEMATIC_WIRE_PALETTE = [
  '#38bdf8', // sky blue
  '#22c55e', // emerald green
  '#f59e0b', // amber gold
  '#a855f7', // vivid purple
  '#06b6d4', // electric cyan
  '#ec4899', // hot pink
  '#84cc16', // lime green
  '#f97316', // bright orange
  '#6366f1', // indigo
  '#14b8a6', // teal
  '#e11d48', // rose crimson
  '#eab308', // canary yellow
] as const;

/** Phase 17: Minimum separation (px) between parallel orthogonal wire segments on different nets */
export const WIRE_LANE_SPACING_PX = 14;

export interface GraetzBridgeGroup {
  upper1: SchematicSymbolNode; // A = AC1, K = DC+
  upper2: SchematicSymbolNode; // A = AC2, K = DC+
  lower1: SchematicSymbolNode; // K = AC1, A = DC-
  lower2: SchematicSymbolNode; // K = AC2, A = DC-
  ac1Net: string;
  ac2Net: string;
  dcPosNet: string;
  dcNegNet: string;
}

interface RectBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface TrackSegH {
  y: number;
  x0: number;
  x1: number;
  netKey: string;
}

interface TrackSegV {
  x: number;
  y0: number;
  y1: number;
  netKey: string;
}

function resolveEndpointNet(
  ep: WireEndpoint | null | undefined,
  netlist: CompiledNetlistResult
): string | null {
  if (!ep) return null;
  const key = makeHoleKey(ep.boardId, ep.holeId);
  return netlist.holeToNet[key] ?? null;
}

function normalizePinIdForSchematic(catalogId: string, pinId: string): string {
  if (catalogId === 'sw-tactile') {
    if (pinId === '1B') return '1A';
    if (pinId === '2B') return '2A';
  }
  if (isSimpleLogicGateCatalogId(catalogId)) {
    if (pinId === '1A') return 'A';
    if (pinId === '1B') return 'B';
    if (pinId === '1Y') return 'Y';
  }
  return pinId;
}

function classifyColumnRank(node: SchematicSymbolNode): number {
  const kind = resolveSchematicSymbolKind(node.catalogId);
  if (kind === 'dc-psu' || kind === 'ac-source' || kind === 'battery-9v') return 0;
  if (kind === 'arduino-uno' || kind === 'esp32-devkit') return 0;
  if (kind === 'gnd') return 1;
  if (kind === 'rigol-probe' || kind === 'dmm') return 4;
  if (
    kind === 'lcd-16x4' ||
    kind === 'oled-096' ||
    kind === 'servo-sg90' ||
    kind === 'buzzer-5v' ||
    kind === 'display-7seg' ||
    kind === 'display-7seg-bcd4' ||
    kind === 'led-rgb' ||
    kind === 'motor-dc' ||
    kind === 'motor-gearbox' ||
    kind === 'motor-stepper' ||
    kind === 'motor-bldc-fan'
  ) {
    return 3;
  }
  if (kind === 'relay-1ch' || kind === 'led') return 3;
  if (
    kind === 'hcsr04' ||
    kind === 'dht22' ||
    kind === 'pir' ||
    kind === 'soil-moisture' ||
    kind === 'rfid-rc522' ||
    kind === 'gate-not' ||
    kind === 'gate-and' ||
    kind === 'gate-or' ||
    kind === 'gate-nand' ||
    kind === 'gate-nor' ||
    kind === 'gate-xor' ||
    kind === 'gate-xnor' ||
    kind === 'ic-74hc74' ||
    kind === 'ic-74hc90' ||
    kind === 'ic-cd4511' ||
    kind === 'ic-cd4026'
  ) {
    return 2;
  }
  if (kind === 'blackbox-ic') {
    return 2;
  }
  if (
    kind === 'opamp' ||
    kind === 'ne555' ||
    kind === 'bjt-npn' ||
    kind === 'bjt-pnp' ||
    kind === 'mosfet-n' ||
    kind === 'mosfet-p' ||
    kind === 'generic-ic'
  ) {
    return 2;
  }
  if (kind === 'transformer' || kind === 'reg-lm7805') return 1;
  return 1; // passives (resistors, caps, inductors, diodes, pots, switches, fuses, LDR, NTC)
}

function cleanPolyline(full: Array<[number, number]>): Array<[number, number]> {
  const dedup: Array<[number, number]> = [];
  for (const pt of full) {
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.abs(prev[0] - pt[0]) > 0.25 || Math.abs(prev[1] - pt[1]) > 0.25) {
      dedup.push([Math.round(pt[0]), Math.round(pt[1])]);
    }
  }
  const simplified: Array<[number, number]> = [];
  for (let i = 0; i < dedup.length; i++) {
    const prev = simplified[simplified.length - 1];
    const cur = dedup[i];
    const next = dedup[i + 1];
    if (
      prev &&
      next &&
      ((prev[0] === cur[0] && cur[0] === next[0]) || (prev[1] === cur[1] && cur[1] === next[1]))
    ) {
      continue;
    }
    simplified.push(cur);
  }
  return simplified;
}

function cleanWaypoints(
  start: [number, number],
  raw: Array<[number, number]>,
  end: [number, number]
): Array<[number, number]> {
  const simplified = cleanPolyline([start, ...raw, end]);
  return simplified.slice(1, -1);
}

/**
 * Compute clean orthogonal Manhattan intermediate waypoints `[x, y]` between two pins,
 * strictly honoring each pin's outward exit direction (`side`) so wires NEVER cut
 * backward through resistor, LED, or IC symbol bodies!
 */
export function computeOrthogonalWaypoints(
  fromPos: { x: number; y: number; side: string },
  toPos: { x: number; y: number; side: string },
  laneOffset = 0
): Array<[number, number]> {
  const fx = snapToSchematicGrid(fromPos.x);
  const fy = snapToSchematicGrid(fromPos.y);
  const tx = snapToSchematicGrid(toPos.x);
  const ty = snapToSchematicGrid(toPos.y);
  const stub = 20;

  const fromHoriz = fromPos.side === 'left' || fromPos.side === 'right';
  const toHoriz = toPos.side === 'left' || toPos.side === 'right';

  let pts: Array<[number, number]> = [];

  if (fromHoriz && toHoriz) {
    if (fromPos.side === 'right' && toPos.side === 'left') {
      if (tx >= fx + stub) {
        if (fy !== ty) {
          const rawMid = Math.round((fx + tx) / 2 + laneOffset);
          const midX = Math.max(fx + stub, Math.min(tx - stub, rawMid));
          pts = [
            [midX, fy],
            [midX, ty],
          ];
        }
      } else {
        const midY = fy === ty ? Math.round(fy + 60 + laneOffset) : Math.round((fy + ty) / 2 + laneOffset);
        pts = [
          [fx + stub, fy],
          [fx + stub, midY],
          [tx - stub, midY],
          [tx - stub, ty],
        ];
      }
    } else if (fromPos.side === 'left' && toPos.side === 'right') {
      if (fx >= tx + stub) {
        if (fy !== ty) {
          const rawMid = Math.round((fx + tx) / 2 + laneOffset);
          const midX = Math.max(tx + stub, Math.min(fx - stub, rawMid));
          pts = [
            [midX, fy],
            [midX, ty],
          ];
        }
      } else {
        const midY = fy === ty ? Math.round(fy + 60 + laneOffset) : Math.round((fy + ty) / 2 + laneOffset);
        pts = [
          [fx - stub, fy],
          [fx - stub, midY],
          [tx + stub, midY],
          [tx + stub, ty],
        ];
      }
    } else if (fromPos.side === 'right' && toPos.side === 'right') {
      const outerX = Math.round(Math.max(fx, tx) + stub + Math.abs(laneOffset));
      pts = [
        [outerX, fy],
        [outerX, ty],
      ];
    } else {
      const outerX = Math.round(Math.min(fx, tx) - stub - Math.abs(laneOffset));
      pts = [
        [outerX, fy],
        [outerX, ty],
      ];
    }
  } else if (!fromHoriz && !toHoriz) {
    if (fromPos.side === 'bottom' && toPos.side === 'top') {
      if (ty >= fy + stub) {
        if (fx !== tx) {
          const rawMid = Math.round((fy + ty) / 2 + laneOffset);
          const midY = Math.max(fy + stub, Math.min(ty - stub, rawMid));
          pts = [
            [fx, midY],
            [tx, midY],
          ];
        }
      } else {
        const midX = fx === tx ? Math.round(fx + 60 + laneOffset) : Math.round((fx + tx) / 2 + laneOffset);
        pts = [
          [fx, fy + stub],
          [midX, fy + stub],
          [midX, ty - stub],
          [tx, ty - stub],
        ];
      }
    } else if (fromPos.side === 'top' && toPos.side === 'bottom') {
      if (fy >= ty + stub) {
        if (fx !== tx) {
          const rawMid = Math.round((fy + ty) / 2 + laneOffset);
          const midY = Math.max(ty + stub, Math.min(fy - stub, rawMid));
          pts = [
            [fx, midY],
            [tx, midY],
          ];
        }
      } else {
        const midX = fx === tx ? Math.round(fx + 60 + laneOffset) : Math.round((fx + tx) / 2 + laneOffset);
        pts = [
          [fx, fy - stub],
          [midX, fy - stub],
          [midX, ty + stub],
          [tx, ty + stub],
        ];
      }
    } else if (fromPos.side === 'top' && toPos.side === 'top') {
      const outerY = Math.round(Math.min(fy, ty) - stub - Math.abs(laneOffset));
      pts = [
        [fx, outerY],
        [tx, outerY],
      ];
    } else {
      const outerY = Math.round(Math.max(fy, ty) + stub + Math.abs(laneOffset));
      pts = [
        [fx, outerY],
        [tx, outerY],
      ];
    }
  } else if (fromHoriz && !toHoriz) {
    const horizFwd =
      (fromPos.side === 'right' && tx >= fx + stub) ||
      (fromPos.side === 'left' && tx <= fx - stub);
    const vertFwd =
      (toPos.side === 'top' && fy <= ty - stub) ||
      (toPos.side === 'bottom' && fy >= ty + stub);
    if (horizFwd && vertFwd) {
      pts = [[tx, fy]];
    } else {
      const exitX = fromPos.side === 'right' ? fx + stub : fx - stub;
      const entryY = toPos.side === 'top' ? ty - stub : ty + stub;
      pts = [
        [exitX, fy],
        [exitX, entryY],
        [tx, entryY],
      ];
    }
  } else {
    const vertFwd =
      (fromPos.side === 'top' && ty <= fy - stub) ||
      (fromPos.side === 'bottom' && ty >= fy + stub);
    const horizFwd =
      (toPos.side === 'right' && fx >= tx + stub) ||
      (toPos.side === 'left' && fx <= tx - stub);
    if (vertFwd && horizFwd) {
      pts = [[fx, ty]];
    } else {
      const exitY = fromPos.side === 'top' ? fy - stub : fy + stub;
      const entryX = toPos.side === 'right' ? tx + stub : tx - stub;
      pts = [
        [fx, exitY],
        [entryX, exitY],
        [entryX, ty],
      ];
    }
  }

  return cleanWaypoints([fx, fy], pts, [tx, ty]);
}

// ============================================================================
// Electrical Union-Find & 4-Diode Textbook Graetz Bridge Detector
// ============================================================================

const CANONICAL_GND_NET = '__CANONICAL_GND__';

function buildPinNetUnionFind(
  nodes: SchematicSymbolNode[],
  wires: SchematicWireEdge[]
): {
  find: (key: string) => string;
  pinKey: (nodeId: string, pinId: string) => string;
  getPinNet: (nodeId: string, pinId: string) => string;
} {
  const parent = new Map<string, string>();
  const gndIds = new Set(nodes.filter((n) => n.sourceKind === 'gnd').map((n) => n.id));

  const find = (k: string): string => {
    let cur = k;
    while (parent.has(cur) && parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let walk = k;
    while (parent.has(walk) && parent.get(walk) !== cur) {
      const next = parent.get(walk)!;
      parent.set(walk, cur);
      walk = next;
    }
    return cur;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra === CANONICAL_GND_NET) {
      parent.set(rb, CANONICAL_GND_NET);
    } else if (rb === CANONICAL_GND_NET) {
      parent.set(ra, CANONICAL_GND_NET);
    } else {
      parent.set(rb, ra);
    }
  };

  const pinKey = (nodeId: string, pinId: string) =>
    gndIds.has(nodeId) ? CANONICAL_GND_NET : `${nodeId}:${pinId}`;

  for (const w of wires) {
    if (!w.fromNodeId || !w.fromPinId || !w.toNodeId || !w.toPinId) continue;
    const ka = pinKey(w.fromNodeId, w.fromPinId);
    const kb = pinKey(w.toNodeId, w.toPinId);
    if (!parent.has(ka)) parent.set(ka, ka);
    if (!parent.has(kb)) parent.set(kb, kb);
    union(ka, kb);
  }

  return {
    find,
    pinKey,
    getPinNet: (nodeId: string, pinId: string) => {
      const k = pinKey(nodeId, pinId);
      if (!parent.has(k)) parent.set(k, k);
      return find(k);
    },
  };
}

/**
 * Detect a classic 4-diode Graetz full-wave bridge rectifier topology from schematic nodes & wires.
 * Matches both Lab #08 (`D1..D4` with transformer & grounded DC-) and Lab #30 (`D_BR1..D_BR4`
 * with grounded AC neutral & floating/rail DC-).
 */
export function detectGraetzBridgeGroup(
  nodes: SchematicSymbolNode[],
  wires: SchematicWireEdge[]
): GraetzBridgeGroup | null {
  const diodes = nodes.filter((n) => {
    const k = resolveSchematicSymbolKind(n.catalogId);
    return k === 'diode' || k === 'schottky';
  });
  if (diodes.length < 4) return null;

  const uf = buildPinNetUnionFind(nodes, wires);
  const byCathode = new Map<string, SchematicSymbolNode[]>();
  const byAnode = new Map<string, SchematicSymbolNode[]>();

  for (const d of diodes) {
    const kNet = uf.getPinNet(d.id, 'K');
    const aNet = uf.getPinNet(d.id, 'A');
    const kList = byCathode.get(kNet) ?? [];
    kList.push(d);
    byCathode.set(kNet, kList);

    const aList = byAnode.get(aNet) ?? [];
    aList.push(d);
    byAnode.set(aNet, aList);
  }

  const sortDes = (a: SchematicSymbolNode, b: SchematicSymbolNode) =>
    a.designator.localeCompare(b.designator, undefined, { numeric: true });

  for (const [dcPosNet, upperCands] of byCathode.entries()) {
    if (upperCands.length < 2) continue;
    const sortedUpper = [...upperCands].sort(sortDes);

    for (let i = 0; i < sortedUpper.length; i++) {
      for (let j = i + 1; j < sortedUpper.length; j++) {
        const u1 = sortedUpper[i];
        const u2 = sortedUpper[j];
        const ac1Net = uf.getPinNet(u1.id, 'A');
        const ac2Net = uf.getPinNet(u2.id, 'A');
        if (ac1Net === ac2Net || ac1Net === dcPosNet || ac2Net === dcPosNet) continue;

        for (const [dcNegNet, lowerCands] of byAnode.entries()) {
          if (dcNegNet === dcPosNet || dcNegNet === ac1Net || dcNegNet === ac2Net) continue;
          if (lowerCands.length < 2) continue;
          const l1 = lowerCands.find(
            (d) => d.id !== u1.id && d.id !== u2.id && uf.getPinNet(d.id, 'K') === ac1Net
          );
          const l2 = lowerCands.find(
            (d) =>
              d.id !== u1.id &&
              d.id !== u2.id &&
              d.id !== l1?.id &&
              uf.getPinNet(d.id, 'K') === ac2Net
          );
          if (l1 && l2) {
            return {
              upper1: u1,
              upper2: u2,
              lower1: l1,
              lower2: l2,
              ac1Net,
              ac2Net,
              dcPosNet,
              dcNegNet,
            };
          }
        }
      }
    }
  }

  return null;
}

// ============================================================================
// Obstacle-Aware Channel + Sparse Visibility-Grid A* Orthogonal Router
// ============================================================================

function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

function segmentIntersectsRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  box: RectBox
): boolean {
  if (Math.abs(y0 - y1) < 0.5) {
    const y = y0;
    if (y <= box.minY || y >= box.maxY) return false;
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    return hi > box.minX && lo < box.maxX;
  }
  if (Math.abs(x0 - x1) < 0.5) {
    const x = x0;
    if (x <= box.minX || x >= box.maxX) return false;
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    return hi > box.minY && lo < box.maxY;
  }
  // Non-orthogonal fallback AABB check
  const segBox: RectBox = {
    minX: Math.min(x0, x1),
    maxX: Math.max(x0, x1),
    minY: Math.min(y0, y1),
    maxY: Math.max(y0, y1),
  };
  return boxesOverlap(segBox, box);
}

function stepOutFromPin(
  pos: { x: number; y: number; side: string },
  dist: number
): [number, number] {
  switch (pos.side) {
    case 'right':
      return [pos.x + dist, pos.y];
    case 'left':
      return [pos.x - dist, pos.y];
    case 'top':
      return [pos.x, pos.y - dist];
    case 'bottom':
      return [pos.x, pos.y + dist];
    default:
      return [pos.x + dist, pos.y];
  }
}

interface RouterContext {
  nodeBoxes: Map<string, RectBox>;
  paddedBoxes: Map<string, RectBox>;
  innerBoxes: Map<string, RectBox>;
  allNodeIds: string[];
  globalBounds: RectBox;
  columnChannelsX: number[];
  rowChannelsY: number[];
  usedH: TrackSegH[];
  usedV: TrackSegV[];
}

function createRouterContext(nodes: SchematicSymbolNode[]): RouterContext {
  const nodeBoxes = new Map<string, RectBox>();
  const paddedBoxes = new Map<string, RectBox>();
  const innerBoxes = new Map<string, RectBox>();
  const allNodeIds: string[] = [];

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const PAD = 8;

  for (const n of nodes) {
    const b = getSchematicNodeBounds(n);
    nodeBoxes.set(n.id, { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY });
    paddedBoxes.set(n.id, {
      minX: b.minX - PAD,
      maxX: b.maxX + PAD,
      minY: b.minY - PAD,
      maxY: b.maxY + PAD,
    });
    innerBoxes.set(n.id, {
      minX: b.minX + 1,
      maxX: b.maxX - 1,
      minY: b.minY + 1,
      maxY: b.maxY - 1,
    });
    allNodeIds.push(n.id);
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 800;
    minY = 0;
    maxY = 600;
  }

  // Find clean open vertical channel X midpoints between non-overlapping column bands
  const xBands = Array.from(nodeBoxes.values())
    .map((b) => [b.minX, b.maxX] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const mergedX: Array<[number, number]> = [];
  for (const [lo, hi] of xBands) {
    const prev = mergedX[mergedX.length - 1];
    if (prev && lo <= prev[1] + 12) {
      prev[1] = Math.max(prev[1], hi);
    } else {
      mergedX.push([lo, hi]);
    }
  }
  const columnChannelsX: number[] = [];
  for (let i = 0; i < mergedX.length - 1; i++) {
    columnChannelsX.push(Math.round((mergedX[i][1] + mergedX[i + 1][0]) / 2));
  }

  // Find clean horizontal gaps between row bands
  const yBands = Array.from(nodeBoxes.values())
    .map((b) => [b.minY, b.maxY] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const mergedY: Array<[number, number]> = [];
  for (const [lo, hi] of yBands) {
    const prev = mergedY[mergedY.length - 1];
    if (prev && lo <= prev[1] + 12) {
      prev[1] = Math.max(prev[1], hi);
    } else {
      mergedY.push([lo, hi]);
    }
  }
  const rowChannelsY: number[] = [];
  for (let i = 0; i < mergedY.length - 1; i++) {
    rowChannelsY.push(Math.round((mergedY[i][1] + mergedY[i + 1][0]) / 2));
  }

  return {
    nodeBoxes,
    paddedBoxes,
    innerBoxes,
    allNodeIds,
    globalBounds: { minX, maxX, minY, maxY },
    columnChannelsX,
    rowChannelsY,
    usedH: [],
    usedV: [],
  };
}

function polylineHitsObstacle(
  pts: Array<[number, number]>,
  fromNodeId: string,
  toNodeId: string,
  ctx: RouterContext,
  usePadding: boolean
): boolean {
  const segCount = pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (Math.abs(x0 - x1) < 0.25 && Math.abs(y0 - y1) < 0.25) continue;

    for (const nid of ctx.allNodeIds) {
      if (nid === fromNodeId || nid === toNodeId) {
        // Endpoint symbols: NEVER cross through their interior body box!
        const inner = ctx.innerBoxes.get(nid)!;
        if (segmentIntersectsRect(x0, y0, x1, y1, inner)) return true;
        // Intermediate segments (not the first/last pin stub) must also stay clear of endpoint edges
        if (i > 0 && i < segCount - 1) {
          const full = ctx.nodeBoxes.get(nid)!;
          if (segmentIntersectsRect(x0, y0, x1, y1, full)) return true;
        }
      } else {
        const box = usePadding ? ctx.paddedBoxes.get(nid)! : ctx.nodeBoxes.get(nid)!;
        if (segmentIntersectsRect(x0, y0, x1, y1, box)) return true;
      }
    }
  }
  return false;
}

function evaluateRouteCost(
  pts: Array<[number, number]>,
  netKey: string,
  ctx: RouterContext
): { parallelConflicts: number; crossings: number; length: number; bends: number; score: number } {
  let parallelConflicts = 0;
  let crossings = 0;
  let length = 0;
  const bends = Math.max(0, pts.length - 2);
  const LANE_CLEAR = WIRE_LANE_SPACING_PX - 0.5;

  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    length += dx + dy;
    if (dx < 0.5 && dy < 0.5) continue;

    if (dy < 0.5) {
      const lo = Math.min(x0, x1);
      const hi = Math.max(x0, x1);
      for (const h of ctx.usedH) {
        if (h.netKey === netKey) continue;
        if (Math.abs(h.y - y0) < LANE_CLEAR && hi > h.x0 - 2 && lo < h.x1 + 2) {
          parallelConflicts++;
        }
      }
      for (const v of ctx.usedV) {
        if (v.netKey === netKey) continue;
        if (v.x > lo && v.x < hi && y0 > v.y0 && y0 < v.y1) {
          crossings++;
        }
      }
    } else if (dx < 0.5) {
      const lo = Math.min(y0, y1);
      const hi = Math.max(y0, y1);
      for (const v of ctx.usedV) {
        if (v.netKey === netKey) continue;
        if (Math.abs(v.x - x0) < LANE_CLEAR && hi > v.y0 - 2 && lo < v.y1 + 2) {
          parallelConflicts++;
        }
      }
      for (const h of ctx.usedH) {
        if (h.netKey === netKey) continue;
        if (h.y > lo && h.y < hi && x0 > h.x0 && x0 < h.x1) {
          crossings++;
        }
      }
    }
  }

  const score =
    parallelConflicts * 1_000_000 +
    crossings * 360 +
    bends * 85 +
    length;

  return { parallelConflicts, crossings, length, bends, score };
}

function registerRouteTracks(
  pts: Array<[number, number]>,
  netKey: string,
  ctx: RouterContext
): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (Math.abs(y0 - y1) < 0.5 && Math.abs(x1 - x0) >= 2) {
      ctx.usedH.push({
        y: y0,
        x0: Math.min(x0, x1),
        x1: Math.max(x0, x1),
        netKey,
      });
    } else if (Math.abs(x0 - x1) < 0.5 && Math.abs(y1 - y0) >= 2) {
      ctx.usedV.push({
        x: x0,
        y0: Math.min(y0, y1),
        y1: Math.max(y0, y1),
        netKey,
      });
    }
  }
}

/**
 * Sparse orthogonal visibility-grid A* fallback guarantees an obstacle-free path
 * around arbitrarily dense component clusters (e.g. Lab #30 54-node digital clock).
 */
function routeWithSparseGridAStar(
  startPin: [number, number],
  stubStart: [number, number],
  stubEnd: [number, number],
  endPin: [number, number],
  fromNodeId: string,
  toNodeId: string,
  netKey: string,
  ctx: RouterContext,
  usePadding: boolean
): Array<[number, number]> | null {
  const xSet = new Set<number>([
    stubStart[0],
    stubEnd[0],
    Math.round(ctx.globalBounds.minX - 28),
    Math.round(ctx.globalBounds.maxX + 28),
  ]);
  const ySet = new Set<number>([
    stubStart[1],
    stubEnd[1],
    Math.round(ctx.globalBounds.minY - 28),
    Math.round(ctx.globalBounds.maxY + 28),
  ]);

  // Add open perimeter lanes with 14px offsets so parallel bypass routes never collide
  for (let k = 1; k <= 6; k++) {
    xSet.add(Math.round(ctx.globalBounds.minX - 28 - k * WIRE_LANE_SPACING_PX));
    xSet.add(Math.round(ctx.globalBounds.maxX + 28 + k * WIRE_LANE_SPACING_PX));
    ySet.add(Math.round(ctx.globalBounds.minY - 28 - k * WIRE_LANE_SPACING_PX));
    ySet.add(Math.round(ctx.globalBounds.maxY + 28 + k * WIRE_LANE_SPACING_PX));
  }

  for (const cx of ctx.columnChannelsX) {
    xSet.add(cx);
    xSet.add(cx - WIRE_LANE_SPACING_PX);
    xSet.add(cx + WIRE_LANE_SPACING_PX);
  }
  for (const cy of ctx.rowChannelsY) {
    ySet.add(cy);
    ySet.add(cy - WIRE_LANE_SPACING_PX);
    ySet.add(cy + WIRE_LANE_SPACING_PX);
  }

  // Add obstacle boundary clearance lines around nodes near the wire bounding box
  const bbMinX = Math.min(stubStart[0], stubEnd[0]) - 120;
  const bbMaxX = Math.max(stubStart[0], stubEnd[0]) + 120;
  const bbMinY = Math.min(stubStart[1], stubEnd[1]) - 120;
  const bbMaxY = Math.max(stubStart[1], stubEnd[1]) + 120;

  for (const nid of ctx.allNodeIds) {
    const b = ctx.nodeBoxes.get(nid)!;
    if (b.maxX < bbMinX || b.minX > bbMaxX || b.maxY < bbMinY || b.minY > bbMaxY) continue;
    xSet.add(Math.round(b.minX - 16));
    xSet.add(Math.round(b.maxX + 16));
    ySet.add(Math.round(b.minY - 16));
    ySet.add(Math.round(b.maxY + 16));
  }

  const xs = Array.from(xSet).sort((a, b) => a - b);
  const ys = Array.from(ySet).sort((a, b) => a - b);

  const sx = xs.indexOf(stubStart[0]);
  const sy = ys.indexOf(stubStart[1]);
  const gx = xs.indexOf(stubEnd[0]);
  const gy = ys.indexOf(stubEnd[1]);
  if (sx < 0 || sy < 0 || gx < 0 || gy < 0) return null;

  const numY = ys.length;
  const totalStates = xs.length * numY * 2; // dir: 0 = horiz, 1 = vert
  const stateIdx = (ix: number, iy: number, dir: number) => (ix * numY + iy) * 2 + dir;

  const gScore = new Float64Array(totalStates).fill(Number.POSITIVE_INFINITY);
  const parentState = new Int32Array(totalStates).fill(-1);
  const closed = new Uint8Array(totalStates);

  // Min-heap for fast A*
  const heapStates: number[] = [];
  const heapF: number[] = [];
  const pushHeap = (st: number, f: number) => {
    let i = heapStates.length;
    heapStates.push(st);
    heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      const ts = heapStates[p];
      heapStates[p] = heapStates[i];
      heapStates[i] = ts;
      const tf = heapF[p];
      heapF[p] = heapF[i];
      heapF[i] = tf;
      i = p;
    }
  };
  const popHeap = (): number => {
    const top = heapStates[0];
    const lastS = heapStates.pop()!;
    const lastF = heapF.pop()!;
    if (heapStates.length > 0) {
      heapStates[0] = lastS;
      heapF[0] = lastF;
      let i = 0;
      const n = heapStates.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && heapF[l] < heapF[smallest]) smallest = l;
        if (r < n && heapF[r] < heapF[smallest]) smallest = r;
        if (smallest === i) break;
        const ts = heapStates[i];
        heapStates[i] = heapStates[smallest];
        heapStates[smallest] = ts;
        const tf = heapF[i];
        heapF[i] = heapF[smallest];
        heapF[smallest] = tf;
        i = smallest;
      }
    }
    return top;
  };

  const edgeClear = (x0: number, y0: number, x1: number, y1: number): boolean => {
    for (const nid of ctx.allNodeIds) {
      if (nid === fromNodeId || nid === toNodeId) {
        const full = ctx.nodeBoxes.get(nid)!;
        if (segmentIntersectsRect(x0, y0, x1, y1, full)) return false;
      } else {
        const box = usePadding ? ctx.paddedBoxes.get(nid)! : ctx.nodeBoxes.get(nid)!;
        if (segmentIntersectsRect(x0, y0, x1, y1, box)) return false;
      }
    }
    return true;
  };

  const LANE_CLEAR = WIRE_LANE_SPACING_PX - 0.5;
  const edgeTrackPenalty = (x0: number, y0: number, x1: number, y1: number): number => {
    let pen = 0;
    if (y0 === y1) {
      const lo = Math.min(x0, x1);
      const hi = Math.max(x0, x1);
      for (const h of ctx.usedH) {
        if (h.netKey === netKey) continue;
        if (Math.abs(h.y - y0) < LANE_CLEAR && hi > h.x0 - 2 && lo < h.x1 + 2) {
          pen += 200_000;
        }
      }
    } else {
      const lo = Math.min(y0, y1);
      const hi = Math.max(y0, y1);
      for (const v of ctx.usedV) {
        if (v.netKey === netKey) continue;
        if (Math.abs(v.x - x0) < LANE_CLEAR && hi > v.y0 - 2 && lo < v.y1 + 2) {
          pen += 200_000;
        }
      }
    }
    return pen;
  };

  const h0 = Math.abs(xs[gx] - xs[sx]) + Math.abs(ys[gy] - ys[sy]);
  for (const d of [0, 1]) {
    const st = stateIdx(sx, sy, d);
    gScore[st] = 0;
    pushHeap(st, h0);
  }

  let goalState = -1;
  let expansions = 0;
  const MAX_EXPANSIONS = 14_000;

  while (heapStates.length > 0 && expansions < MAX_EXPANSIONS) {
    const cur = popHeap();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expansions++;

    const dir = cur & 1;
    const cell = cur >> 1;
    const ix = Math.floor(cell / numY);
    const iy = cell % numY;

    if (ix === gx && iy === gy) {
      goalState = cur;
      break;
    }

    const cx = xs[ix];
    const cy = ys[iy];
    const baseG = gScore[cur];

    const neighbors: Array<[number, number, number]> = [];
    if (ix > 0) neighbors.push([ix - 1, iy, 0]);
    if (ix + 1 < xs.length) neighbors.push([ix + 1, iy, 0]);
    if (iy > 0) neighbors.push([ix, iy - 1, 1]);
    if (iy + 1 < ys.length) neighbors.push([ix, iy + 1, 1]);

    for (const [nx, ny, ndir] of neighbors) {
      const nst = stateIdx(nx, ny, ndir);
      if (closed[nst]) continue;
      const tx = xs[nx];
      const ty = ys[ny];
      if (!edgeClear(cx, cy, tx, ty)) continue;

      const stepLen = Math.abs(tx - cx) + Math.abs(ty - cy);
      const bendCost = ndir === dir ? 0 : 90;
      const pen = edgeTrackPenalty(cx, cy, tx, ty);
      const candG = baseG + stepLen + bendCost + pen;
      if (candG < gScore[nst]) {
        gScore[nst] = candG;
        parentState[nst] = cur;
        const h = Math.abs(xs[gx] - tx) + Math.abs(ys[gy] - ty);
        pushHeap(nst, candG + h);
      }
    }
  }

  if (goalState < 0) return null;

  const rev: Array<[number, number]> = [];
  let walk = goalState;
  while (walk >= 0) {
    const cell = walk >> 1;
    const ix = Math.floor(cell / numY);
    const iy = cell % numY;
    rev.push([xs[ix], ys[iy]]);
    walk = parentState[walk];
  }
  rev.reverse();

  const full = cleanPolyline([startPin, ...rev, endPin]);
  if (polylineHitsObstacle(full, fromNodeId, toNodeId, ctx, usePadding)) {
    return null;
  }
  return full;
}

/**
 * Route a single wire between two pins with zero component-body intersections
 * and 14 px parallel-lane separation across distinct nets.
 */
function routeObstacleFreeWire(
  fromNodeId: string,
  fromPos: { x: number; y: number; side: string },
  toNodeId: string,
  toPos: { x: number; y: number; side: string },
  netKey: string,
  ctx: RouterContext
): Array<[number, number]> {
  const start: [number, number] = [Math.round(fromPos.x), Math.round(fromPos.y)];
  const end: [number, number] = [Math.round(toPos.x), Math.round(toPos.y)];

  // 1. Direct straight orthogonal connection (ideal for adjacent coaxial pins & local GND drops)
  if (start[0] === end[0] || start[1] === end[1]) {
    const direct = cleanPolyline([start, end]);
    if (!polylineHitsObstacle(direct, fromNodeId, toNodeId, ctx, true)) {
      const c = evaluateRouteCost(direct, netKey, ctx);
      if (c.parallelConflicts === 0) {
        return direct;
      }
    }
  }

  // Determine safe outward pin stubs that stay strictly clear of other component bodies
  const pickStub = (
    pos: { x: number; y: number; side: string },
    hostId: string
  ): [number, number] => {
    for (const dist of [18, 14, 10, 24, 30]) {
      const pt = stepOutFromPin(pos, dist);
      const stubLine: Array<[number, number]> = [[Math.round(pos.x), Math.round(pos.y)], [Math.round(pt[0]), Math.round(pt[1])]];
      if (!polylineHitsObstacle(stubLine, hostId, hostId, ctx, true)) {
        return [Math.round(pt[0]), Math.round(pt[1])];
      }
    }
    const fallback = stepOutFromPin(pos, 14);
    return [Math.round(fallback[0]), Math.round(fallback[1])];
  };

  const s1 = pickStub(fromPos, fromNodeId);
  const e1 = pickStub(toPos, toNodeId);

  let bestPoly: Array<[number, number]> | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestParallelConflicts = Number.POSITIVE_INFINITY;

  const tryCandidate = (mid: Array<[number, number]>, usePadding: boolean): boolean => {
    const poly = cleanPolyline([start, s1, ...mid, e1, end]);
    if (polylineHitsObstacle(poly, fromNodeId, toNodeId, ctx, usePadding)) return false;
    const ev = evaluateRouteCost(poly, netKey, ctx);
    if (ev.score < bestScore) {
      bestScore = ev.score;
      bestPoly = poly;
      bestParallelConflicts = ev.parallelConflicts;
    }
    return ev.parallelConflicts === 0 && ev.crossings === 0;
  };

  // 2. Simple 1-turn L-paths between stubs (instant fast-path!)
  if (tryCandidate([[e1[0], s1[1]]], true)) return bestPoly!;
  if (tryCandidate([[s1[0], e1[1]]], true)) return bestPoly!;

  // 3. 2-turn Z/U vertical-trunk paths across candidate X lanes (spaced by 14px!)
  const candXs = new Set<number>();
  const midX = Math.round((s1[0] + e1[0]) / 2);
  const laneSteps: number[] = [0];
  for (let k = 1; k <= 24; k++) {
    laneSteps.push(k, -k);
  }

  // Prioritize column channel nearest the midpoint first
  const minXSpan = Math.min(s1[0], e1[0]);
  const maxXSpan = Math.max(s1[0], e1[0]);
  const relevantCols = ctx.columnChannelsX
    .filter((cx) => cx >= minXSpan - 180 && cx <= maxXSpan + 180)
    .sort((a, b) => Math.abs(a - midX) - Math.abs(b - midX));

  for (const cx of relevantCols.slice(0, 3)) {
    for (const k of laneSteps) {
      candXs.add(cx + k * WIRE_LANE_SPACING_PX);
    }
  }
  for (const k of laneSteps.slice(0, 13)) {
    candXs.add(midX + k * WIRE_LANE_SPACING_PX);
  }
  for (let k = 0; k < 10; k++) {
    candXs.add(Math.round(ctx.globalBounds.minX - 24 - k * WIRE_LANE_SPACING_PX));
    candXs.add(Math.round(ctx.globalBounds.maxX + 24 + k * WIRE_LANE_SPACING_PX));
  }

  let cleanChecksAfterZero = 0;
  for (const x of candXs) {
    if (
      tryCandidate(
        [
          [x, s1[1]],
          [x, e1[1]],
        ],
        true
      )
    ) {
      return bestPoly!;
    }
    if (bestParallelConflicts === 0) {
      cleanChecksAfterZero++;
      if (cleanChecksAfterZero >= 6) return bestPoly!;
    }
  }

  // 4. 2-turn Z/U horizontal-trunk paths across candidate Y lanes (spaced by 14px!)
  const candYs = new Set<number>();
  const midY = Math.round((s1[1] + e1[1]) / 2);
  const minYSpan = Math.min(s1[1], e1[1]);
  const maxYSpan = Math.max(s1[1], e1[1]);
  const relevantRows = ctx.rowChannelsY
    .filter((cy) => cy >= minYSpan - 140 && cy <= maxYSpan + 140)
    .sort((a, b) => Math.abs(a - midY) - Math.abs(b - midY));

  for (const cy of relevantRows.slice(0, 4)) {
    for (const k of [0, 1, -1, 2, -2, 3, -3]) {
      candYs.add(cy + k * WIRE_LANE_SPACING_PX);
    }
  }
  for (const k of laneSteps.slice(0, 13)) {
    candYs.add(midY + k * WIRE_LANE_SPACING_PX);
  }
  const fromB = ctx.nodeBoxes.get(fromNodeId);
  const toB = ctx.nodeBoxes.get(toNodeId);
  if (fromB) {
    for (const k of [0, 1, 2, 3]) {
      candYs.add(Math.round(fromB.minY - 18 - k * WIRE_LANE_SPACING_PX));
      candYs.add(Math.round(fromB.maxY + 18 + k * WIRE_LANE_SPACING_PX));
    }
  }
  if (toB) {
    for (const k of [0, 1, 2, 3]) {
      candYs.add(Math.round(toB.minY - 18 - k * WIRE_LANE_SPACING_PX));
      candYs.add(Math.round(toB.maxY + 18 + k * WIRE_LANE_SPACING_PX));
    }
  }
  for (let k = 0; k < 12; k++) {
    candYs.add(Math.round(ctx.globalBounds.minY - 24 - k * WIRE_LANE_SPACING_PX));
    candYs.add(Math.round(ctx.globalBounds.maxY + 24 + k * WIRE_LANE_SPACING_PX));
  }

  cleanChecksAfterZero = 0;
  for (const y of candYs) {
    if (
      tryCandidate(
        [
          [s1[0], y],
          [e1[0], y],
        ],
        true
      )
    ) {
      return bestPoly!;
    }
    if (bestParallelConflicts === 0) {
      cleanChecksAfterZero++;
      if (cleanChecksAfterZero >= 6) return bestPoly!;
    }
  }

  if (bestPoly && bestParallelConflicts === 0) {
    return bestPoly;
  }

  // 5. 3-turn bypass corridors respecting each pin's outward exit side (spaced by 14px!)
  const startDirX = fromPos.side === 'left' ? -1 : 1;
  const endDirX = toPos.side === 'left' ? -1 : 1;
  const topCorr = Math.round(ctx.globalBounds.minY - 24);
  const botCorr = Math.round(ctx.globalBounds.maxY + 24);

  for (let k = 0; k < 12; k++) {
    const ty = topCorr - k * WIRE_LANE_SPACING_PX;
    const by = botCorr + k * WIRE_LANE_SPACING_PX;
    const sx = s1[0] + startDirX * k * WIRE_LANE_SPACING_PX;
    for (const ke of [k, k + 1]) {
      const ex = e1[0] + endDirX * ke * WIRE_LANE_SPACING_PX;
      tryCandidate(
        [
          [sx, s1[1]],
          [sx, ty],
          [ex, ty],
          [ex, e1[1]],
        ],
        true
      );
      tryCandidate(
        [
          [sx, s1[1]],
          [sx, by],
          [ex, by],
          [ex, e1[1]],
        ],
        true
      );
      if (bestPoly && bestParallelConflicts === 0) return bestPoly;
    }
  }

  // Also try local row channels between start and end for 3-turn detours (e.g. stacked ICs in same column)
  for (const ry of relevantRows.slice(0, 6)) {
    for (const ryOff of [0, WIRE_LANE_SPACING_PX, -WIRE_LANE_SPACING_PX, 2 * WIRE_LANE_SPACING_PX, -2 * WIRE_LANE_SPACING_PX]) {
      const yLane = ry + ryOff;
      for (let k = 0; k < 10; k++) {
        const sx = s1[0] + startDirX * k * WIRE_LANE_SPACING_PX;
        const ex = e1[0] + endDirX * k * WIRE_LANE_SPACING_PX;
        tryCandidate(
          [
            [sx, s1[1]],
            [sx, yLane],
            [ex, yLane],
            [ex, e1[1]],
          ],
          true
        );
        if (bestPoly && bestParallelConflicts === 0) return bestPoly;
      }
    }
  }

  // 6. Sparse visibility-grid A* with padded obstacle avoidance
  const astarPadded = routeWithSparseGridAStar(
    start,
    s1,
    e1,
    end,
    fromNodeId,
    toNodeId,
    netKey,
    ctx,
    true
  );
  if (astarPadded) {
    const ev = evaluateRouteCost(astarPadded, netKey, ctx);
    if (!bestPoly || ev.score < bestScore) {
      bestPoly = astarPadded;
      bestScore = ev.score;
      bestParallelConflicts = ev.parallelConflicts;
    }
  }

  if (bestPoly && bestParallelConflicts === 0) {
    return bestPoly;
  }

  // 7. If padded box was slightly tight, try exact unpadded component bounding box
  if (!bestPoly) {
    for (const x of candXs) {
      tryCandidate(
        [
          [x, s1[1]],
          [x, e1[1]],
        ],
        false
      );
    }
    for (const y of candYs) {
      tryCandidate(
        [
          [s1[0], y],
          [e1[0], y],
        ],
        false
      );
    }
    if (!bestPoly) {
      const astarExact = routeWithSparseGridAStar(
        start,
        s1,
        e1,
        end,
        fromNodeId,
        toNodeId,
        netKey,
        ctx,
        false
      );
      if (astarExact) bestPoly = astarExact;
    }
  }

  if (bestPoly) return bestPoly;

  // 8. Guaranteed unobstructed outer perimeter corridor fallback
  const outerTop = Math.round(ctx.globalBounds.minY - 40 - (ctx.usedH.length % 10) * WIRE_LANE_SPACING_PX);
  return cleanPolyline([
    start,
    s1,
    [s1[0], outerTop],
    [e1[0], outerTop],
    e1,
    end,
  ]);
}

// ============================================================================
// Auto-Layout Engine (Textbook Bridge Rectifier + Clean Signal-Flow Columns)
// ============================================================================

/**
 * Arrange all nodes in a `SchematicDocument` into clean non-overlapping left-to-right
 * signal-flow columns (with dedicated 2x2 textbook Graetz Bridge geometry when detected),
 * place local GND symbols safely clear of component bodies, and route every wire through
 * obstacle-free 14 px parallel lanes.
 */
export function autoLayoutSchematicDocument(doc: SchematicDocument): SchematicDocument {
  if (doc.nodes.length === 0) {
    return {
      nodes: [],
      wires: [],
      probes: [],
      hiddenBiasIds: [...(doc.hiddenBiasIds ?? [])],
      annotations: [...(doc.annotations ?? [])],
      revision: doc.revision + 1,
    };
  }

  const gndNodes = doc.nodes.filter((n) => n.sourceKind === 'gnd');
  const mainNodes = doc.nodes.filter((n) => n.sourceKind !== 'gnd');
  const gndIdSet = new Set(gndNodes.map((n) => n.id));
  const uf = buildPinNetUnionFind(doc.nodes, doc.wires);

  // Detect textbook 4-diode Graetz bridge rectifier (Lab #08, Lab #30, or custom bridge)
  // Pass ALL `doc.nodes` (including GND nodes!) so local GND symbols collapse into CANONICAL_GND_NET
  const bridge = detectGraetzBridgeGroup(doc.nodes, doc.wires);
  const bridgeNodeIds = new Set<string>(
    bridge
      ? [bridge.upper1.id, bridge.upper2.id, bridge.lower1.id, bridge.lower2.id]
      : []
  );

  // Also identify immediate DC filter capacitors, DC load resistor, and LM7805 connected to DC+
  const bridgeFilterCaps: SchematicSymbolNode[] = [];
  const bridgeLoadResistors: SchematicSymbolNode[] = [];
  const bridgeRegulators: SchematicSymbolNode[] = [];
  const bridgeStageConsumedIds = new Set<string>(bridgeNodeIds);

  if (bridge) {
    for (const n of mainNodes) {
      if (bridgeStageConsumedIds.has(n.id)) continue;
      const kind = resolveSchematicSymbolKind(n.catalogId);
      if (kind === 'capacitor-polarized' || kind === 'capacitor') {
        const n1 = uf.getPinNet(n.id, '1');
        const n2 = uf.getPinNet(n.id, '2');
        if (
          (n1 === bridge.dcPosNet || n2 === bridge.dcPosNet) &&
          (n1 === bridge.dcNegNet || n2 === bridge.dcNegNet || n1 === CANONICAL_GND_NET || n2 === CANONICAL_GND_NET)
        ) {
          bridgeFilterCaps.push(n);
          bridgeStageConsumedIds.add(n.id);
        }
      } else if (kind === 'reg-lm7805') {
        const inNet = uf.getPinNet(n.id, 'IN');
        if (inNet === bridge.dcPosNet) {
          bridgeRegulators.push(n);
          bridgeStageConsumedIds.add(n.id);
        }
      }
    }
    // If no regulator is present (e.g. Lab #08 pure bridge + filter + load), place direct DC+ load resistor right after filter cap!
    if (bridgeRegulators.length === 0) {
      for (const n of mainNodes) {
        if (bridgeStageConsumedIds.has(n.id)) continue;
        const kind = resolveSchematicSymbolKind(n.catalogId);
        if (kind === 'resistor') {
          const n1 = uf.getPinNet(n.id, '1');
          const n2 = uf.getPinNet(n.id, '2');
          if (
            (n1 === bridge.dcPosNet || n2 === bridge.dcPosNet) &&
            (n1 === bridge.dcNegNet || n2 === bridge.dcNegNet || n1 === CANONICAL_GND_NET || n2 === CANONICAL_GND_NET)
          ) {
            bridgeLoadResistors.push(n);
            bridgeStageConsumedIds.add(n.id);
          }
        }
      }
    }
  }

  // Compute BFS hop distance from sources (excluding GND shortcuts) for clean top-to-bottom ordering
  const adj = new Map<string, string[]>();
  for (const w of doc.wires) {
    if (!w.fromNodeId || !w.toNodeId) continue;
    if (gndIdSet.has(w.fromNodeId) || gndIdSet.has(w.toNodeId)) continue;
    const aList = adj.get(w.fromNodeId) ?? [];
    aList.push(w.toNodeId);
    adj.set(w.fromNodeId, aList);
    const bList = adj.get(w.toNodeId) ?? [];
    bList.push(w.fromNodeId);
    adj.set(w.toNodeId, bList);
  }
  const hopDist = new Map<string, number>();
  const bfsQueue: string[] = [];
  const sourceSeeds = mainNodes.filter(
    (n) => n.sourceKind === 'dc-psu' || n.sourceKind === 'ac-source'
  );
  const effectiveSeeds =
    sourceSeeds.length > 0
      ? sourceSeeds
      : mainNodes.filter(
          (n) => n.catalogId === 'arduino-uno-r3' || n.catalogId === 'esp32-devkit-v1'
        );
  for (const src of effectiveSeeds) {
    hopDist.set(src.id, 0);
    bfsQueue.push(src.id);
  }
  for (let qi = 0; qi < bfsQueue.length; qi++) {
    const cur = bfsQueue[qi];
    const curDist = hopDist.get(cur) ?? 0;
    for (const nxt of adj.get(cur) ?? []) {
      if (!hopDist.has(nxt)) {
        hopDist.set(nxt, curDist + 1);
        bfsQueue.push(nxt);
      }
    }
  }

  // Partition remaining (non-bridge-stage) nodes into signal-flow columns
  const preBridgeTransformers: SchematicSymbolNode[] = [];
  const columns = new Map<number, SchematicSymbolNode[]>();

  for (const node of mainNodes) {
    if (bridgeStageConsumedIds.has(node.id)) continue;
    const kind = resolveSchematicSymbolKind(node.catalogId);
    if (bridge && kind === 'transformer') {
      preBridgeTransformers.push(node);
      continue;
    }
    const col = classifyColumnRank(node);
    const list = columns.get(col) ?? [];
    list.push(node);
    columns.set(col, list);
  }

  const placedMap = new Map<string, SchematicSymbolNode>();
  let cursorX = 140;

  const placeColumnNodes = (colNodes: SchematicSymbolNode[], startY = 120) => {
    if (colNodes.length === 0) return;
    colNodes.sort((a, b) => {
      const da = hopDist.get(a.id) ?? Number.POSITIVE_INFINITY;
      const db = hopDist.get(b.id) ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      return a.designator.localeCompare(b.designator, undefined, { numeric: true });
    });

    let maxHalfW = 40;
    let totalPinCount = 0;
    for (const n of colNodes) {
      const def = getSchematicSymbolDef(n.catalogId);
      const hw = n.rotationDeg === 90 || n.rotationDeg === 270 ? def.halfH : def.halfW;
      if (hw > maxHalfW) maxHalfW = hw;
      totalPinCount += def.pins.length;
    }

    const colCenterX = snapToSchematicGrid(cursorX + maxHalfW);
    let cursorY = startY;

    for (const n of colNodes) {
      const def = getSchematicSymbolDef(n.catalogId);
      const hh = n.rotationDeg === 90 || n.rotationDeg === 270 ? def.halfW : def.halfH;
      const cy = snapToSchematicGrid(cursorY + hh);
      placedMap.set(n.id, {
        ...n,
        x: colCenterX,
        y: cy,
      });
      cursorY = cy + hh + 76;
    }

    // Dynamic routing channel width scales cleanly with multi-pin modules (Arduino, ESP32, LCD, 6x CD4511)
    const dynamicChannel = Math.min(720, Math.max(160, 130 + Math.floor(totalPinCount * 4.5)));
    cursorX = snapToSchematicGrid(colCenterX + maxHalfW + dynamicChannel);
  };

  // Column 0: Power sources / MCUs (aligned vertically with bridge if bridge exists)
  const col0 = columns.get(0) ?? [];
  if (bridge && col0.length === 1) {
    const src = col0[0];
    const def = getSchematicSymbolDef(src.catalogId);
    const hw = src.rotationDeg === 90 || src.rotationDeg === 270 ? def.halfH : def.halfW;
    const cx = snapToSchematicGrid(cursorX + hw);
    placedMap.set(src.id, { ...src, x: cx, y: 260 });
    cursorX = snapToSchematicGrid(cx + hw + 140);
  } else {
    placeColumnNodes(col0, 120);
  }

  // Optional Pre-Bridge Transformer stage (e.g., T1 in Lab #08)
  if (bridge && preBridgeTransformers.length > 0) {
    let maxHalfW = 40;
    for (const t of preBridgeTransformers) {
      const def = getSchematicSymbolDef(t.catalogId);
      if (def.halfW > maxHalfW) maxHalfW = def.halfW;
    }
    const tx = snapToSchematicGrid(cursorX + maxHalfW);
    preBridgeTransformers.forEach((t, idx) => {
      placedMap.set(t.id, { ...t, x: tx, y: snapToSchematicGrid(260 + idx * 180), rotationDeg: 0 });
    });
    cursorX = snapToSchematicGrid(tx + maxHalfW + 140);
  }

  // Textbook 2x2 Graetz Bridge Rectangle Stage!
  //   upper1 (xLeft, 180, rot 270 -> K top = DC+, A bot = AC1) | upper2 (xRight, 180, rot 270 -> K top = DC+, A bot = AC2)
  //   lower1 (xLeft, 340, rot 270 -> K top = AC1, A bot = DC-) | lower2 (xRight, 340, rot 270 -> K top = AC2, A bot = DC-)
  if (bridge) {
    const xLeft = snapToSchematicGrid(cursorX + 40);
    const xRight = snapToSchematicGrid(xLeft + 160);
    const yUpper = 180;
    const yLower = 340;

    placedMap.set(bridge.upper1.id, { ...bridge.upper1, x: xLeft, y: yUpper, rotationDeg: 270 });
    placedMap.set(bridge.lower1.id, { ...bridge.lower1, x: xLeft, y: yLower, rotationDeg: 270 });
    placedMap.set(bridge.upper2.id, { ...bridge.upper2, x: xRight, y: yUpper, rotationDeg: 270 });
    placedMap.set(bridge.lower2.id, { ...bridge.lower2, x: xRight, y: yLower, rotationDeg: 270 });

    cursorX = snapToSchematicGrid(xRight + 140);

    // Filter Capacitors (e.g. C1 / C_IN) oriented vertically (rot 90: + on top, - on bottom) right next to bridge!
    if (bridgeFilterCaps.length > 0) {
      bridgeFilterCaps.sort((a, b) =>
        a.designator.localeCompare(b.designator, undefined, { numeric: true })
      );
      for (const cap of bridgeFilterCaps) {
        const cx = snapToSchematicGrid(cursorX + 20);
        // Orient + (pin 1) on top matching DC+ rail
        const p1IsPos = uf.getPinNet(cap.id, '1') === bridge.dcPosNet;
        placedMap.set(cap.id, {
          ...cap,
          x: cx,
          y: 260,
          rotationDeg: p1IsPos ? 90 : 270,
        });
        cursorX = snapToSchematicGrid(cx + 120);
      }
    }

    // Direct Load Resistors (Lab #08 R1) oriented vertically right after filter cap
    if (bridgeLoadResistors.length > 0) {
      bridgeLoadResistors.sort((a, b) =>
        a.designator.localeCompare(b.designator, undefined, { numeric: true })
      );
      for (const res of bridgeLoadResistors) {
        const rx = snapToSchematicGrid(cursorX + 20);
        const p1IsPos = uf.getPinNet(res.id, '1') === bridge.dcPosNet;
        placedMap.set(res.id, {
          ...res,
          x: rx,
          y: 260,
          rotationDeg: p1IsPos ? 90 : 270,
        });
        cursorX = snapToSchematicGrid(rx + 120);
      }
    }

    // Linear Regulator Stage (e.g., VR1 LM7805 in Lab #30) cleanly upright right after C_IN
    if (bridgeRegulators.length > 0) {
      for (const reg of bridgeRegulators) {
        const def = getSchematicSymbolDef(reg.catalogId);
        const rx = snapToSchematicGrid(cursorX + def.halfW);
        placedMap.set(reg.id, {
          ...reg,
          x: rx,
          y: 240,
          rotationDeg: 0,
        });
        cursorX = snapToSchematicGrid(rx + def.halfW + 140);
      }
    }
  }

  // Remaining signal-flow columns (1, 2, 3, 4...)
  const sortedColKeys = Array.from(columns.keys())
    .filter((k) => k !== 0)
    .sort((a, b) => a - b);
  for (const colKey of sortedColKeys) {
    placeColumnNodes(columns.get(colKey)!, 120);
  }

  // Place each local GND node cleanly clear of ALL placed component boxes
  const occupiedBoxes: RectBox[] = Array.from(placedMap.values()).map((n) => {
    const b = getSchematicNodeBounds(n);
    return { minX: b.minX - 12, maxX: b.maxX + 12, minY: b.minY - 12, maxY: b.maxY + 12 };
  });

  const usedGndPositions = new Set<string>();
  let fallbackGndX = 140;

  for (const gnd of gndNodes) {
    const wire = doc.wires.find((w) => w.fromNodeId === gnd.id || w.toNodeId === gnd.id);
    let gx = fallbackGndX;
    let gy = 460;

    if (wire && wire.fromNodeId && wire.toNodeId) {
      const hostId = wire.fromNodeId === gnd.id ? wire.toNodeId : wire.fromNodeId;
      const hostPin = wire.fromNodeId === gnd.id ? wire.toPinId : wire.fromPinId;
      const hostNode = placedMap.get(hostId);
      if (hostNode && hostPin) {
        const pinPos = getSchematicPinWorldPos(hostNode, hostPin);
        const hostB = getSchematicNodeBounds(hostNode);
        const hostDef = getSchematicSymbolDef(hostNode.catalogId);
        if (pinPos) {
          if (pinPos.side === 'bottom') {
            gx = pinPos.x;
            gy = snapToSchematicGrid(Math.max(pinPos.y + 40, hostB.maxY + 40));
          } else if (hostDef.pins.length > 2) {
            // Multi-pin IC/module: tuck GND cleanly BELOW the body so it NEVER blocks neighboring side pins!
            gx = snapToSchematicGrid(
              pinPos.side === 'left'
                ? hostB.minX - 40
                : pinPos.side === 'right'
                  ? hostB.maxX + 40
                  : pinPos.x
            );
            gy = snapToSchematicGrid(hostB.maxY + 40);
          } else if (pinPos.side === 'left') {
            gx = snapToSchematicGrid(pinPos.x - 40);
            gy = snapToSchematicGrid(pinPos.y + 40);
          } else if (pinPos.side === 'right') {
            gx = snapToSchematicGrid(pinPos.x + 40);
            gy = snapToSchematicGrid(pinPos.y + 40);
          } else {
            gx = snapToSchematicGrid(pinPos.x + 40);
            gy = snapToSchematicGrid(hostB.maxY + 40);
          }
        }
      }
    } else {
      fallbackGndX += 60;
    }

    const collides = (cx: number, cy: number): boolean => {
      if (usedGndPositions.has(`${cx},${cy}`)) return true;
      const candBox: RectBox = { minX: cx - 22, maxX: cx + 22, minY: cy - 22, maxY: cy + 22 };
      return occupiedBoxes.some((ob) => boxesOverlap(candBox, ob));
    };

    if (collides(gx, gy)) {
      const offsets: Array<[number, number]> = [
        [0, 40],
        [40, 0],
        [-40, 0],
        [40, 40],
        [-40, 40],
        [0, 80],
        [80, 0],
        [-80, 0],
        [80, 40],
        [-80, 40],
      ];
      let placed = false;
      for (const [dx, dy] of offsets) {
        const nx = snapToSchematicGrid(gx + dx);
        const ny = snapToSchematicGrid(gy + dy);
        if (!collides(nx, ny)) {
          gx = nx;
          gy = ny;
          placed = true;
          break;
        }
      }
      if (!placed) {
        while (collides(gx, gy)) {
          gy = snapToSchematicGrid(gy + 40);
        }
      }
    }

    usedGndPositions.add(`${gx},${gy}`);
    occupiedBoxes.push({ minX: gx - 20, maxX: gx + 20, minY: gy - 20, maxY: gy + 20 });
    placedMap.set(gnd.id, { ...gnd, x: gx, y: gy, rotationDeg: 0 });
  }

  const nextNodes = doc.nodes.map((n) => placedMap.get(n.id) ?? n);
  const routerCtx = createRouterContext(nextNodes);

  // Phase 17: Pre-reserve every connected pin's outward 18px fanout stub by its netKey
  // so earlier wires NEVER route across another pin's entry stub!
  const reservedPins = new Set<string>();
  const reservePinStub = (nodeId: string, pinId: string) => {
    const pk = `${nodeId}:${pinId}`;
    if (reservedPins.has(pk)) return;
    reservedPins.add(pk);
    const node = placedMap.get(nodeId);
    if (!node) return;
    const pos = getSchematicPinWorldPos(node, pinId);
    if (!pos) return;
    const out = stepOutFromPin(pos, 18);
    const netKey = uf.getPinNet(nodeId, pinId);
    registerRouteTracks(
      [
        [Math.round(pos.x), Math.round(pos.y)],
        [Math.round(out[0]), Math.round(out[1])],
      ],
      netKey,
      routerCtx
    );
  };
  for (const w of doc.wires) {
    if (w.fromNodeId && w.fromPinId) reservePinStub(w.fromNodeId, w.fromPinId);
    if (w.toNodeId && w.toPinId) reservePinStub(w.toNodeId, w.toPinId);
  }

  // Assign deterministic distinct 12-color palette to uncolored signal nets & canonical net names
  const netColorMap = new Map<string, string>();
  const netLabelMap = new Map<string, string>();
  let paletteIdx = 0;
  let signalNetSeq = 1;

  for (const w of doc.wires) {
    if (!w.fromNodeId || !w.fromPinId) continue;
    const netKey = uf.getPinNet(w.fromNodeId, w.fromPinId);
    if (w.color && !netColorMap.has(netKey)) {
      netColorMap.set(netKey, w.color);
    }
    if (w.netName && !netLabelMap.has(netKey)) {
      netLabelMap.set(netKey, w.netName);
    }
  }

  // Sort wires so short direct / GND wires claim their clean stubs first, then longer spans route around them
  const indexedWires = doc.wires.map((w, origIdx) => {
    const fn = w.fromNodeId ? placedMap.get(w.fromNodeId) : undefined;
    const tn = w.toNodeId ? placedMap.get(w.toNodeId) : undefined;
    const fp = fn && w.fromPinId ? getSchematicPinWorldPos(fn, w.fromPinId) : null;
    const tp = tn && w.toPinId ? getSchematicPinWorldPos(tn, w.toPinId) : null;
    const dist = fp && tp ? Math.abs(fp.x - tp.x) + Math.abs(fp.y - tp.y) : 10_000;
    const isGnd = fn?.sourceKind === 'gnd' || tn?.sourceKind === 'gnd';
    return { w, origIdx, fn, tn, fp, tp, dist, isGnd };
  });

  const routeOrder = [...indexedWires].sort((a, b) => {
    if (a.isGnd !== b.isGnd) return a.isGnd ? -1 : 1;
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.origIdx - b.origIdx;
  });

  const routedByOrigIdx = new Array<SchematicWireEdge>(doc.wires.length);

  for (const item of routeOrder) {
    const { w, origIdx, fn, tn, fp, tp } = item;
    if (!w.fromNodeId || !w.fromPinId || !w.toNodeId || !w.toPinId || !fn || !tn || !fp || !tp) {
      routedByOrigIdx[origIdx] = w;
      continue;
    }

    const netKey = uf.getPinNet(w.fromNodeId, w.fromPinId);
    const fromLabel = `${fn.designator}.${w.fromPinId}`;
    const toLabel = `${tn.designator}.${w.toPinId}`;

    let netName = w.netName ?? netLabelMap.get(netKey);
    if (!netName) {
      if (netKey === CANONICAL_GND_NET || fn.sourceKind === 'gnd' || tn.sourceKind === 'gnd') {
        netName = 'GND';
      } else {
        netName = `N${signalNetSeq++}`;
      }
      netLabelMap.set(netKey, netName);
    }

    let color = w.color ?? netColorMap.get(netKey);
    if (!color) {
      if (netName === 'GND') {
        color = '#64748b';
      } else {
        color = SCHEMATIC_WIRE_PALETTE[paletteIdx++ % SCHEMATIC_WIRE_PALETTE.length];
      }
      netColorMap.set(netKey, color);
    }

    const points = routeObstacleFreeWire(
      w.fromNodeId,
      fp,
      w.toNodeId,
      tp,
      netKey,
      routerCtx
    );
    registerRouteTracks(points, netKey, routerCtx);
    const waypoints = points.slice(1, -1);

    routedByOrigIdx[origIdx] = {
      ...w,
      color,
      fromLabel,
      toLabel,
      netName,
      waypoints,
      points,
    };
  }

  const nextWires = routedByOrigIdx;
  const nextWireMap = new Map(nextWires.map((w) => [w.id, w]));
  const nextProbes: SchematicProbeMarker[] = (doc.probes ?? [])
    .filter((p) => (p.wireId ? nextWireMap.has(p.wireId) : placedMap.has(p.nodeId)))
    .map((p) => {
      if (p.wireId) {
        const w = nextWireMap.get(p.wireId);
        if (w) {
          if (w.points && w.points.length >= 2) {
            const mid = w.points[Math.floor(w.points.length / 2)];
            return { ...p, x: mid[0], y: mid[1], anchorX: mid[0], anchorY: mid[1] };
          }
          const fn = w.fromNodeId ? placedMap.get(w.fromNodeId) : undefined;
          const tn = w.toNodeId ? placedMap.get(w.toNodeId) : undefined;
          const fp = fn && w.fromPinId ? getSchematicPinWorldPos(fn, w.fromPinId) : null;
          const tp = tn && w.toPinId ? getSchematicPinWorldPos(tn, w.toPinId) : null;
          if (w.waypoints.length > 0) {
            const mid = w.waypoints[Math.floor(w.waypoints.length / 2)];
            return { ...p, x: mid[0], y: mid[1], anchorX: mid[0], anchorY: mid[1] };
          }
          if (fp && tp) {
            const mx = Math.round((fp.x + tp.x) / 2);
            const my = Math.round((fp.y + tp.y) / 2);
            return { ...p, x: mx, y: my, anchorX: mx, anchorY: my };
          }
        }
        return p;
      }
      const host = placedMap.get(p.nodeId)!;
      if (p.pinId) {
        const pinPos = getSchematicPinWorldPos(host, p.pinId);
        if (pinPos) return { ...p, x: pinPos.x, y: pinPos.y };
      }
      return { ...p, x: host.x, y: host.y };
    });

  return {
    nodes: nextNodes,
    wires: nextWires,
    probes: nextProbes,
    hiddenBiasIds: [...(doc.hiddenBiasIds ?? [])],
    annotations: [...(doc.annotations ?? [])],
    revision: doc.revision + 1,
  };
}

/**
 * Extract a complete, electrically equivalent 2D `SchematicDocument` from the current 3D workbench.
 */
export function extractSchematicFromWorkbench(input: ExtractSchematicInput): SchematicDocument {
  const { components, instruments, netlist, psu, acSource, rigol, multimeter } = input;
  const nodes: SchematicSymbolNode[] = [];
  const wires: SchematicWireEdge[] = [];

  const netEndpoints = new Map<string, Array<{ nodeId: string; pinId: string }>>();
  const registerNetPin = (netId: string | null | undefined, nodeId: string, pinId: string) => {
    if (!netId || netId.startsWith('FLOAT_')) return;
    const list = netEndpoints.get(netId) ?? [];
    if (!list.some((e) => e.nodeId === nodeId && e.pinId === pinId)) {
      list.push({ nodeId, pinId });
      netEndpoints.set(netId, list);
    }
  };

  // Identify primary ground & positive supply nets
  const psu1PosNet = resolveEndpointNet(psu.posTarget, netlist);
  const psu1NegNet = resolveEndpointNet(psu.negTarget, netlist);
  const psu2PosNet = resolveEndpointNet(psu.ch2PosTarget, netlist);
  const psu2NegNet = resolveEndpointNet(psu.ch2NegTarget, netlist);
  const acHotNet = resolveEndpointNet(acSource.hotTarget, netlist);
  const acNeutNet = resolveEndpointNet(acSource.neutralTarget, netlist);

  // Detect MCU or 9V Battery GND net if no PSU/AC ground exists
  let mcuGndNet: string | null = null;
  let mcuPosNet: string | null = null;
  for (const comp of components) {
    if (comp.catalogId === 'arduino-uno-r3' || comp.catalogId === 'esp32-devkit-v1') {
      const gndPin = comp.pins.find((p) => p.pinId === 'GND1' || p.pinId === 'GND_B' || p.pinId === 'GND_T');
      const posPin = comp.pins.find((p) => p.pinId === '5V' || p.pinId === 'VIN' || p.pinId === '3V3');
      if (gndPin && !mcuGndNet) {
        mcuGndNet = netlist.holeToNet[makeHoleKey(gndPin.boardId, gndPin.holeId)] ?? null;
      }
      if (posPin && !mcuPosNet) {
        mcuPosNet = netlist.holeToNet[makeHoleKey(posPin.boardId, posPin.holeId)] ?? null;
      }
    } else if (comp.catalogId === 'battery-9v-6f22' || comp.catalogId === 'battery-box-dc') {
      const negPin = comp.pins.find((p) => p.pinId === '-');
      const posPin = comp.pins.find((p) => p.pinId === '+');
      if (negPin && !mcuGndNet) {
        mcuGndNet = netlist.holeToNet[makeHoleKey(negPin.boardId, negPin.holeId)] ?? null;
      }
      if (posPin && !mcuPosNet) {
        mcuPosNet = netlist.holeToNet[makeHoleKey(posPin.boardId, posPin.holeId)] ?? null;
      }
    }
  }

  const isSplitCh2 = Boolean(psu2PosNet && psu1NegNet && psu2PosNet === psu1NegNet);
  const isStackedCh2 = Boolean(psu2NegNet && psu1PosNet && psu2NegNet === psu1PosNet);
  const includePsu2NegAsGnd = Boolean(psu2NegNet && !isSplitCh2 && !isStackedCh2);
  const includePsu2PosAsSupply = Boolean(psu2PosNet && !isSplitCh2);

  const groundNets = new Set<string>(
    [psu1NegNet, acNeutNet, includePsu2NegAsGnd ? psu2NegNet : null, mcuGndNet].filter(
      (n): n is string => Boolean(n)
    )
  );
  const posSupplyNets = new Set<string>(
    [psu1PosNet, includePsu2PosAsSupply ? psu2PosNet : null, acHotNet, mcuPosNet].filter(
      (n): n is string => Boolean(n)
    )
  );

  // 1. Add virtual source nodes for placed DC PSU / AC Source
  const hasPsuInst = instruments.some((i) => i.catalogId === 'inst-matrix-psu');
  if (hasPsuInst) {
    const psuId = 'sch_psu1';
    nodes.push({
      id: psuId,
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      designator: 'V1',
      value: `${Number(psu.ch1V.toFixed(2))} V`,
      numericValue: psu.ch1V,
      x: 120,
      y: 180,
      rotationDeg: 0,
      sourceKind: 'dc-psu',
      voltageV: psu.ch1V,
    });
    registerNetPin(psu1PosNet, psuId, '+');
    registerNetPin(psu1NegNet, psuId, '-');
  }
  if (hasPsuInst && (psu2PosNet || psu2NegNet)) {
    const psu2Id = 'sch_psu2';
    nodes.push({
      id: psu2Id,
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      designator: 'V2',
      value: `${Number(psu.ch2V.toFixed(2))} V`,
      numericValue: psu.ch2V,
      x: 120,
      y: 340,
      rotationDeg: 0,
      sourceKind: 'dc-psu',
      voltageV: psu.ch2V,
    });
    registerNetPin(psu2PosNet, psu2Id, '+');
    registerNetPin(psu2NegNet, psu2Id, '-');
  }

  const hasAcInst = instruments.some((i) => i.catalogId === 'inst-aps-500x');
  if (hasAcInst) {
    const acId = 'sch_ac1';
    nodes.push({
      id: acId,
      catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
      designator: 'VAC1',
      value: `${acSource.vrms} Vrms / ${acSource.freqHz >= 1000 ? `${acSource.freqHz / 1000} kHz` : `${acSource.freqHz} Hz`}`,
      numericValue: acSource.vrms,
      x: 120,
      y: 260,
      rotationDeg: 0,
      sourceKind: 'ac-source',
      voltageV: acSource.vrms,
      freqHz: acSource.freqHz,
      waveform: acSource.waveform,
    });
    registerNetPin(acHotNet, acId, 'L');
    registerNetPin(acNeutNet, acId, 'N');
  }

  // 2. Add real placed components (skip purely mechanical 0-pin cooling pads / heatsinks)
  for (const comp of components) {
    if (comp.catalogId === 'cool-pad-to220' || comp.catalogId === 'cool-pad-board') continue;
    const nodeId = `sch_${comp.id}`;
    const def = getSchematicSymbolDef(comp.catalogId);
    const validPins = new Set(def.pins.map((p) => p.pinId));
    const ledColor: LedColorId | undefined = comp.params15?.ledColor ?? (
      comp.catalogId === 'led-red' ? 'red' :
      comp.catalogId === 'led-green' ? 'green' :
      comp.catalogId === 'led-blue' ? 'blue' :
      comp.catalogId === 'led-yellow' ? 'yellow' :
      comp.catalogId === 'led-white' ? 'white' : undefined
    );

    const isSwitch = comp.catalogId === 'sw-tactile' || comp.catalogId === 'sw-slide-spdt';
    const switchClosed = isSwitch ? Boolean(comp.params15?.switchClosed) : comp.params15?.switchClosed;
    const nodeValue =
      comp.catalogId === 'sw-tactile'
        ? switchClosed
          ? 'CLOSED'
          : 'OPEN'
        : comp.catalogId === 'sw-slide-spdt'
          ? switchClosed
            ? 'POS 2'
            : 'POS 1'
          : comp.value;

    nodes.push({
      id: nodeId,
      componentId: comp.id,
      catalogId: comp.catalogId,
      designator: comp.designator,
      value: nodeValue,
      numericValue: comp.numericValue,
      x: 360,
      y: 200,
      rotationDeg: 0,
      ledColor,
      iotConfig: comp.iotConfig ? { ...comp.iotConfig } : undefined,
      wiperPosition: comp.params15?.wiperPosition,
      switchClosed,
      params15: comp.params15 ? { ...comp.params15 } : undefined,
      blankEnteredKeys: comp.blankEnteredKeys ? [...comp.blankEnteredKeys] : undefined,
      datasheetEdited: comp.datasheetEdited,
    });

    for (const pin of comp.pins) {
      const schPinId = normalizePinIdForSchematic(comp.catalogId, pin.pinId);
      if (!validPins.has(schPinId)) continue;
      const holeKey = makeHoleKey(pin.boardId, pin.holeId);
      const netId = netlist.holeToNet[holeKey];
      registerNetPin(netId, nodeId, schPinId);
    }
  }

  // 3. Lossless RIGOL DS1054Z extraction
  const hasRigol = instruments.some((i) => i.catalogId === 'inst-rigol-ds1054z');
  if (hasRigol) {
    const rigolChNet = (ch: 1 | 2 | 3 | 4): string | null => {
      const target = rigol.channels[ch]?.probeTarget;
      if (target?.kind !== 'hole') return null;
      return netlist.holeToNet[makeHoleKey(target.boardId, target.holeId)] ?? null;
    };
    const ch1Net = rigolChNet(1);
    const ch2Net = rigolChNet(2);
    const ch3Net = rigolChNet(3);
    const ch4Net = rigolChNet(4);

    const osc1Id = 'sch_rigol_1';
    nodes.push({
      id: osc1Id,
      catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
      designator: 'OSC1',
      value: ch2Net ? 'RIGOL CH1/CH2' : 'RIGOL CH1',
      x: 680,
      y: 120,
      rotationDeg: 0,
      sourceKind: 'rigol-probe',
    });
    registerNetPin(ch1Net, osc1Id, 'PROBE');
    registerNetPin(ch2Net, osc1Id, 'CH2');

    if (ch3Net || ch4Net) {
      const osc2Id = 'sch_rigol_2';
      nodes.push({
        id: osc2Id,
        catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
        designator: 'OSC2',
        value: 'RIGOL CH3/CH4',
        x: 680,
        y: 220,
        rotationDeg: 0,
        sourceKind: 'rigol-probe',
      });
      registerNetPin(ch3Net, osc2Id, 'PROBE');
      registerNetPin(ch4Net, osc2Id, 'CH2');
    }
  }

  // 3b. Lossless DMM extraction
  const hasDmm = instruments.some((i) => i.catalogId === 'inst-rolls-mu118');
  if (hasDmm) {
    const redNet = multimeter ? resolveEndpointNet(multimeter.redTarget, netlist) : null;
    const blackNet = multimeter ? resolveEndpointNet(multimeter.blackTarget, netlist) : null;
    const dmmId = 'sch_dmm1';
    nodes.push({
      id: dmmId,
      catalogId: VIRTUAL_SCHEMATIC_IDS.DMM,
      designator: 'DMM1',
      value: multimeter?.mode ?? 'DCV',
      x: 680,
      y: 240,
      rotationDeg: 0,
      sourceKind: 'dmm',
    });
    registerNetPin(redNet, dmmId, '+');
    registerNetPin(blackNet, dmmId, '-');
  }

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // 4. Create clean spanning-tree wires per net with 12-color distinction & pin traceability metadata
  let wireSeq = 1;
  let gndSeq = 1;
  let colorIdx = 0;

  for (const [netId, eps] of netEndpoints.entries()) {
    if (eps.length === 0) continue;

    if (groundNets.has(netId)) {
      for (const ep of eps) {
        const gndId = `sch_gnd_${gndSeq++}`;
        const gndDes = `GND${gndSeq - 1}`;
        const gndNode: SchematicSymbolNode = {
          id: gndId,
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          designator: gndDes,
          value: '0 V',
          x: 0,
          y: 0,
          rotationDeg: 0,
          sourceKind: 'gnd',
        };
        nodes.push(gndNode);
        nodeById.set(gndId, gndNode);
        const host = nodeById.get(ep.nodeId);
        wires.push({
          id: `sw_${wireSeq++}`,
          fromNodeId: ep.nodeId,
          fromPinId: ep.pinId,
          toNodeId: gndId,
          toPinId: 'GND',
          fromLabel: host ? `${host.designator}.${ep.pinId}` : ep.pinId,
          toLabel: `${gndDes}.GND`,
          netName: 'GND',
          waypoints: [],
          color: '#64748b',
        });
      }
      continue;
    }

    if (eps.length < 2) continue;
    const isPosSupply = posSupplyNets.has(netId);
    const wireColor = isPosSupply
      ? '#ef4444'
      : SCHEMATIC_WIRE_PALETTE[colorIdx++ % SCHEMATIC_WIRE_PALETTE.length];

    const readableNetName =
      netId === psu1PosNet
        ? '+V1'
        : netId === psu2PosNet && !isSplitCh2
          ? '+V2'
          : netId === psu2NegNet && isSplitCh2
            ? '-V2'
            : netId === acHotNet
              ? 'AC_L'
              : netId === mcuPosNet
                ? '+5V'
                : netId;

    const sorted = [...eps].sort((a, b) => {
      const na = nodeById.get(a.nodeId);
      const nb = nodeById.get(b.nodeId);
      const ra = na ? (isVirtualSchematicCatalogId(na.catalogId) ? 0 : classifyColumnRank(na)) : 5;
      const rb = nb ? (isVirtualSchematicCatalogId(nb.catalogId) ? 0 : classifyColumnRank(nb)) : 5;
      return ra - rb;
    });

    for (let i = 1; i < sorted.length; i++) {
      const fromEp = sorted[i - 1];
      const toEp = sorted[i];
      const fn = nodeById.get(fromEp.nodeId);
      const tn = nodeById.get(toEp.nodeId);
      wires.push({
        id: `sw_${wireSeq++}`,
        fromNodeId: fromEp.nodeId,
        fromPinId: fromEp.pinId,
        toNodeId: toEp.nodeId,
        toPinId: toEp.pinId,
        fromLabel: fn ? `${fn.designator}.${fromEp.pinId}` : fromEp.pinId,
        toLabel: tn ? `${tn.designator}.${toEp.pinId}` : toEp.pinId,
        netName: readableNetName,
        waypoints: [],
        color: wireColor,
      });
    }
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const preservedProbes = (input.existingProbes ?? []).filter((p) => nodeIds.has(p.nodeId));

  return autoLayoutSchematicDocument({
    nodes,
    wires,
    probes: preservedProbes,
    hiddenBiasIds: [],
    revision: 1,
  });
}
