/**
 * CircuitLoft — Phase 36 4-Stage Multi-Objective Optimal PCB Auto-Placer & Multi-Candidate Optimizer
 *
 * Replaces naive 1-row ribbon placement with a real EDA placement pipeline:
 *  - Stage A: Compact aspect-balanced 2D multi-row topological + cluster seed (~1.3:1 to 1.65:1)
 *  - Stage B: Pin-level force-directed relaxation (3.5× short 2-pin signal spring, 0.45× global power/GND)
 *             with smooth courtyard + routing alley repulsion and legal 1.27 mm grid snap
 *  - Stage C: Deterministic seeded Simulated Annealing + exhaustive 4-way rotation (0°/90°/180°/270°)
 *             + pair-swap + inward compaction minimizing pin MST length + 28× ratsnest crossings + area/aspect
 *  - Stage D: Tight 5 mm fab board outline shrink-wrap with corner-only M3 mounting hole clearance
 *  - Multi-Candidate Selector (`optimizePcbLayout`): evaluates up to 3 placement candidates + autorouting
 *    and picks the strictly optimal PCB (100% routed -> 0 DRC errors/warnings -> fewest vias -> shortest copper -> smallest area).
 */

import { autoRoutePcb, computePcbQualityMetrics, finalizePcbDocument } from './pcbAutorouter';
import {
  getPcbFootprintBoundsMm,
  getPcbPadWorldMm,
  makeDefaultMountingHoles,
  PCB_EDGE_CLEARANCE_MM,
  PCB_GRID_MM,
  PCB_MIN_HEIGHT_MM,
  PCB_MIN_WIDTH_MM,
  snapMmToGrid,
  type PcbBoardDocument,
  type PcbFootprint,
} from './types';

type RotDeg = 0 | 90 | 180 | 270;
const ALL_ROTS: readonly RotDeg[] = [0, 90, 180, 270];

interface NetGroup {
  netId: string;
  weight: number;
  isGlobal: boolean;
  /** References into footprint array + pad index */
  pins: Array<{ fpIdx: number; padIdx: number }>;
}

interface PlacedItem {
  fp: PcbFootprint;
  x: number;
  y: number;
  rot: RotDeg;
  allowedRots: readonly RotDeg[];
  role: 'power-in' | 'clock-input' | 'core' | 'passive' | 'output';
  isDip: boolean;
  pinCount: number;
  /** When true, item belongs to a structured functional macro (e.g. aligned multi-digit clock rows) */
  locked?: boolean;
  /** Optional repeated-part group key for soft alignment & pitch regularity */
  groupKey?: string;
}

/** Natural alphanumeric comparator (orders H10, H1, M10, M1, S10, S1 properly for clocks, and D1..D10 numerically) */
function rankClockOrNaturalDesignator(designator: string): number | null {
  const u = designator.toUpperCase();
  if (/(^|_)H10($|_)/.test(u)) return 0;
  if (/(^|_)H1($|_)/.test(u)) return 1;
  if (/(^|_)M10($|_)/.test(u)) return 2;
  if (/(^|_)M1($|_)/.test(u)) return 3;
  if (/(^|_)S10($|_)/.test(u)) return 4;
  if (/(^|_)S1($|_)/.test(u)) return 5;
  return null;
}

function compareNaturalDesignator(a: string, b: string): number {
  const ra = rankClockOrNaturalDesignator(a);
  const rb = rankClockOrNaturalDesignator(b);
  if (ra !== null && rb !== null && ra !== rb) return ra - rb;
  if (ra !== null && rb === null) return -1;
  if (ra === null && rb !== null) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

interface FunctionalMacroResult {
  hasMacro: boolean;
  macroBottomY: number;
  macroMinX: number;
  macroMaxX: number;
}

/**
 * Detect repeated multi-digit display chains (e.g., 6-digit HH:MM:SS digital clock:
 * 6× 5161AS displays -> 6× CD4511 decoders -> 6× 74HC90 counters + colon LEDs)
 * and lay them out in textbook aligned horizontal rows with uniform pitch:
 *   Row 0: Displays aligned left-to-right in reading order (H10 H1 : M10 M1 : S10 S1)
 *   Row 1: Paired decoder/driver ICs directly below each display
 *   Row 2: Paired counter/register ICs directly below each decoder
 */
function buildStructuredDisplayChainMacro(
  items: PlacedItem[],
  nets: readonly NetGroup[],
  fpToNets: readonly number[][],
  extraAlleyMm: number
): FunctionalMacroResult {
  const displayIndices: number[] = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].fp.catalogId.toLowerCase().startsWith('display-7seg')) {
      displayIndices.push(i);
    }
  }
  if (displayIndices.length < 2) {
    return { hasMacro: false, macroBottomY: 0, macroMinX: 0, macroMaxX: 0 };
  }

  // Sort displays in natural human reading order (H10, H1, M10, M1, S10, S1 or DISP1, DISP2...)
  displayIndices.sort((a, b) =>
    compareNaturalDesignator(items[a].fp.designator, items[b].fp.designator)
  );

  // Helper: count shared non-global signal nets between two footprints
  const sharedLocalNets = (aIdx: number, bIdx: number): number => {
    let count = 0;
    for (const ni of fpToNets[aIdx]) {
      const net = nets[ni];
      if (net.isGlobal) continue;
      if (net.pins.some((p) => p.fpIdx === bIdx)) count++;
    }
    return count;
  };

  const claimed = new Set<number>(displayIndices);
  interface StageChain {
    dispIdx: number;
    decIdx: number | null;
    cntIdx: number | null;
    passiveIndices: number[];
  }
  const stages: StageChain[] = [];

  for (const dispIdx of displayIndices) {
    // 1. Find paired decoder/driver IC (>= 8 pins sharing >= 3 signal nets with this display)
    let bestDec: number | null = null;
    let bestDecScore = 2;
    for (let i = 0; i < items.length; i++) {
      if (claimed.has(i) || items[i].pinCount < 8) continue;
      const sc = sharedLocalNets(dispIdx, i);
      if (sc > bestDecScore) {
        bestDecScore = sc;
        bestDec = i;
      }
    }
    if (bestDec !== null) claimed.add(bestDec);

    // 2. Find paired counter/register IC (>= 8 pins sharing >= 2 signal nets with decoder)
    let bestCnt: number | null = null;
    if (bestDec !== null) {
      let bestCntScore = 1;
      for (let i = 0; i < items.length; i++) {
        if (claimed.has(i) || items[i].pinCount < 8) continue;
        const sc = sharedLocalNets(bestDec, i);
        if (sc > bestCntScore) {
          bestCntScore = sc;
          bestCnt = i;
        }
      }
      if (bestCnt !== null) claimed.add(bestCnt);
    }

    // 3. Find dedicated 2-pin passives (e.g. common-cathode current-limiting resistors R_COM_*)
    const passiveIndices: number[] = [];
    for (let i = 0; i < items.length; i++) {
      if (claimed.has(i) || items[i].pinCount > 2) continue;
      if (sharedLocalNets(dispIdx, i) >= 1) {
        passiveIndices.push(i);
        claimed.add(i);
      }
    }

    stages.push({ dispIdx, decIdx: bestDec, cntIdx: bestCnt, passiveIndices });
  }

  // Detect colon LEDs (e.g. LED_COL1..4 on 6-digit HH:MM:SS clock) to tuck cleanly between HH:MM and MM:SS!
  const colonLedIndices: number[] = [];
  if (stages.length === 6) {
    for (let i = 0; i < items.length; i++) {
      if (claimed.has(i)) continue;
      const id = items[i].fp.catalogId.toLowerCase();
      const des = items[i].fp.designator.toUpperCase();
      if (id.startsWith('led-') && (des.includes('COL') || des.includes('COLON'))) {
        colonLedIndices.push(i);
      }
    }
    colonLedIndices.sort((a, b) =>
      compareNaturalDesignator(items[a].fp.designator, items[b].fp.designator)
    );
  }

  // Choose vertical (90°) orientation for stacked decoder/counter DIPs when there are >= 4 digits
  // so every stage stays narrower than a 7-segment display and keeps board aspect ~1.3:1!
  const useVerticalStackDip = stages.length >= 4;
  const decRot: RotDeg = useVerticalStackDip ? 90 : 0;
  const cntRot: RotDeg = useVerticalStackDip ? 90 : 0;

  let maxDispW = 0;
  let maxDispH = 0;
  let maxDecW = 0;
  let maxDecH = 0;
  let maxCntW = 0;
  let maxCntH = 0;
  let hasDecRow = false;
  let hasCntRow = false;

  for (const st of stages) {
    const dc = getHalfCourt(items[st.dispIdx].fp, 0);
    maxDispW = Math.max(maxDispW, dc.hw * 2);
    maxDispH = Math.max(maxDispH, dc.hh * 2);
    if (st.decIdx !== null) {
      hasDecRow = true;
      const r = items[st.decIdx].allowedRots.includes(decRot) ? decRot : 0;
      const c = getHalfCourt(items[st.decIdx].fp, r);
      maxDecW = Math.max(maxDecW, c.hw * 2);
      maxDecH = Math.max(maxDecH, c.hh * 2);
    }
    if (st.cntIdx !== null) {
      hasCntRow = true;
      const r = items[st.cntIdx].allowedRots.includes(cntRot) ? cntRot : 0;
      const c = getHalfCourt(items[st.cntIdx].fp, r);
      maxCntW = Math.max(maxCntW, c.hw * 2);
      maxCntH = Math.max(maxCntH, c.hh * 2);
    }
  }

  // Uniform column pitch wide enough for display, decoder, and counter courtyards + routing alley
  const horizAlley = 4.45 + extraAlleyMm;
  const rawPitch = Math.max(maxDispW, maxDecW, maxCntW) + horizAlley;
  const colPitch = Math.ceil(rawPitch / PCB_GRID_MM) * PCB_GRID_MM;

  // Extra separator gap between HH : MM and MM : SS when 6-digit clock has colon LEDs
  const hasColonGaps = stages.length === 6 && colonLedIndices.length >= 2;
  const colonExtraGap = hasColonGaps ? Math.ceil(8.89 / PCB_GRID_MM) * PCB_GRID_MM : 0;

  // Row Y centers (top -> down, ample 7.62 mm inter-tier routing bus alleys for clean zero-DRC autorouting)
  const tierBusAlley = Math.ceil((6.35 + extraAlleyMm) / PCB_GRID_MM) * PCB_GRID_MM;
  const yPassiveTop = 0;
  const hasTopPassives = stages.some((st) => st.passiveIndices.length > 0);
  const yDisp = hasTopPassives
    ? snapMmToGrid(yPassiveTop + 7.62 + maxDispH / 2, PCB_GRID_MM)
    : snapMmToGrid(maxDispH / 2, PCB_GRID_MM);
  const yDec = hasDecRow
    ? snapMmToGrid(yDisp + maxDispH / 2 + tierBusAlley + maxDecH / 2, PCB_GRID_MM)
    : yDisp;
  const yCnt = hasCntRow
    ? snapMmToGrid(yDec + maxDecH / 2 + tierBusAlley + maxCntH / 2, PCB_GRID_MM)
    : yDec;

  const stageXs: number[] = [];
  let cursorX = 0;
  for (let s = 0; s < stages.length; s++) {
    if (hasColonGaps && (s === 2 || s === 4)) {
      cursorX += colonExtraGap;
    }
    stageXs.push(snapMmToGrid(cursorX, PCB_GRID_MM));
    cursorX += colPitch;
  }

  for (let s = 0; s < stages.length; s++) {
    const st = stages[s];
    const sx = stageXs[s];

    // Display (locked upright in crisp horizontal row)
    items[st.dispIdx].x = sx;
    items[st.dispIdx].y = yDisp;
    items[st.dispIdx].rot = 0;
    items[st.dispIdx].locked = true;

    // Decoder IC directly aligned underneath its display
    if (st.decIdx !== null) {
      const r = items[st.decIdx].allowedRots.includes(decRot) ? decRot : 0;
      items[st.decIdx].x = sx;
      items[st.decIdx].y = yDec;
      items[st.decIdx].rot = r;
      items[st.decIdx].locked = true;
    }

    // Counter IC directly aligned underneath its decoder
    if (st.cntIdx !== null) {
      const r = items[st.cntIdx].allowedRots.includes(cntRot) ? cntRot : 0;
      items[st.cntIdx].x = sx;
      items[st.cntIdx].y = yCnt;
      items[st.cntIdx].rot = r;
      items[st.cntIdx].locked = true;
    }

    // Dedicated common-cathode resistor tucked right above its display
    for (let pi = 0; pi < st.passiveIndices.length; pi++) {
      const pIdx = st.passiveIndices[pi];
      items[pIdx].x = snapMmToGrid(sx + pi * 5.08, PCB_GRID_MM);
      items[pIdx].y = yPassiveTop;
      items[pIdx].rot = 0;
      items[pIdx].locked = true;
    }
  }

  // Place colon LEDs vertically paired inside the HH:MM and MM:SS gaps (authentic ':' spacing)
  if (hasColonGaps) {
    const gap1X = snapMmToGrid((stageXs[1] + stageXs[2]) / 2, PCB_GRID_MM);
    const gap2X = snapMmToGrid((stageXs[3] + stageXs[4]) / 2, PCB_GRID_MM);
    const colonSlots: Array<{ x: number; y: number }> = [
      { x: gap1X, y: snapMmToGrid(yDisp - 5.08, PCB_GRID_MM) },
      { x: gap1X, y: snapMmToGrid(yDisp + 5.08, PCB_GRID_MM) },
      { x: gap2X, y: snapMmToGrid(yDisp - 5.08, PCB_GRID_MM) },
      { x: gap2X, y: snapMmToGrid(yDisp + 5.08, PCB_GRID_MM) },
    ];
    for (let ci = 0; ci < Math.min(colonLedIndices.length, colonSlots.length); ci++) {
      const idx = colonLedIndices[ci];
      const slot = colonSlots[ci];
      items[idx].x = slot.x;
      items[idx].y = slot.y;
      items[idx].rot = 0;
      // Only lock if it doesn't conflict with any already-locked item
      let conflict = false;
      for (let j = 0; j < items.length; j++) {
        if (j === idx || !items[j].locked) continue;
        if (itemsConflict(items[idx], items[j], extraAlleyMm)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) {
        items[idx].locked = true;
      }
    }
  }

  const macroBottomY =
    (hasCntRow ? yCnt + maxCntH / 2 : hasDecRow ? yDec + maxDecH / 2 : yDisp + maxDispH / 2) +
    tierBusAlley;
  const macroMinX = stageXs[0] - Math.max(maxDispW, maxDecW, maxCntW) / 2;
  const macroMaxX = stageXs[stageXs.length - 1] + Math.max(maxDispW, maxDecW, maxCntW) / 2;

  return { hasMacro: true, macroBottomY, macroMinX, macroMaxX };
}

/** Deterministic Mulberry32 PRNG for 100% reproducible layouts */
function makePrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function classifyRole(fp: PcbFootprint): PlacedItem['role'] {
  const id = fp.catalogId.toLowerCase();
  if (
    id.startsWith('pcb-header-pwr') ||
    id.startsWith('pcb-header-ac') ||
    id.startsWith('battery-') ||
    id.startsWith('xfmr-') ||
    id.startsWith('reg-lm78') ||
    id.startsWith('reg-lm317') ||
    id.startsWith('fuse-')
  ) {
    return 'power-in';
  }
  if (
    id === 'ic-ne555' ||
    id.startsWith('sw-') ||
    id.startsWith('pot-') ||
    id.startsWith('sensor-')
  ) {
    return 'clock-input';
  }
  if (
    id.startsWith('display-7seg') ||
    id.startsWith('led-') ||
    id.startsWith('lcd-') ||
    id.startsWith('oled-') ||
    id.startsWith('motor-') ||
    id.startsWith('actuator-') ||
    id.startsWith('module-relay')
  ) {
    return 'output';
  }
  if (
    id.startsWith('ic-') ||
    id.startsWith('bbx-') ||
    id.startsWith('bjt-') ||
    id.startsWith('mosfet-') ||
    id.startsWith('arduino-') ||
    id.startsWith('esp32-') ||
    id.startsWith('rfid-')
  ) {
    return 'core';
  }
  return 'passive';
}

function getAllowedRotations(fp: PcbFootprint): readonly RotDeg[] {
  const id = fp.catalogId.toLowerCase();
  // Keep 7-segment displays & transformers upright (0°); board connectors (J_LCD, J_OLED, JST-XH, etc.) rotate freely!
  if (id.startsWith('display-7seg') || id.startsWith('xfmr-')) {
    return [0];
  }
  return ALL_ROTS;
}

function isDipLike(fp: PcbFootprint): boolean {
  const pkg = fp.packageName.toUpperCase();
  return pkg.startsWith('DIP') || fp.pads.length >= 8;
}

/** Half-size of courtyard (body/2 + courtyardPadMm) under given rotation */
function getHalfCourt(fp: PcbFootprint, rot: RotDeg): { hw: number; hh: number } {
  const rotated = rot === 90 || rot === 270;
  const w = (rotated ? fp.heightMm : fp.widthMm) / 2 + fp.courtyardPadMm;
  const h = (rotated ? fp.widthMm : fp.heightMm) / 2 + fp.courtyardPadMm;
  return { hw: w, hh: h };
}

/** World coordinates of a pad for an item at (x, y, rot) */
function itemPadWorld(item: PlacedItem, padIdx: number): { x: number; y: number } {
  const pad = item.fp.pads[padIdx];
  const lx = pad.localXMm;
  const ly = pad.localYMm;
  switch (item.rot) {
    case 90:
      return { x: item.x - ly, y: item.y + lx };
    case 180:
      return { x: item.x - lx, y: item.y - ly };
    case 270:
      return { x: item.x + ly, y: item.y - lx };
    default:
      return { x: item.x + lx, y: item.y + ly };
  }
}

/** Required extra routing alley beyond courtyards between two footprints */
function requiredAlleyMm(a: PlacedItem, b: PlacedItem, extraAlleyMm: number): number {
  const aBig = a.pinCount >= 8;
  const bBig = b.pinCount >= 8;
  if (aBig && bBig) return 3.81 + extraAlleyMm;
  if (aBig || bBig) return 2.54 + extraAlleyMm;
  return 1.27 + extraAlleyMm * 0.5;
}

function itemsConflict(
  a: PlacedItem,
  b: PlacedItem,
  extraAlleyMm: number
): boolean {
  const ca = getHalfCourt(a.fp, a.rot);
  const cb = getHalfCourt(b.fp, b.rot);
  const alley = requiredAlleyMm(a, b, extraAlleyMm);
  const reqX = ca.hw + cb.hw + alley - 0.05;
  const reqY = ca.hh + cb.hh + alley - 0.05;
  return Math.abs(a.x - b.x) < reqX && Math.abs(a.y - b.y) < reqY;
}

function buildNetGroups(items: readonly PlacedItem[], gndNetId: string | null): NetGroup[] {
  const map = new Map<string, Array<{ fpIdx: number; padIdx: number }>>();
  for (let i = 0; i < items.length; i++) {
    const pads = items[i].fp.pads;
    for (let p = 0; p < pads.length; p++) {
      const nid = pads[p].netId;
      if (!nid) continue;
      let arr = map.get(nid);
      if (!arr) {
        arr = [];
        map.set(nid, arr);
      }
      arr.push({ fpIdx: i, padIdx: p });
    }
  }

  const out: NetGroup[] = [];
  for (const [netId, pins] of map.entries()) {
    // Skip nets touching only 1 footprint
    const distinctFps = new Set(pins.map((x) => x.fpIdx));
    if (distinctFps.size < 2) continue;

    const isGndOrHuge = netId === gndNetId || pins.length >= 6;
    const weight =
      pins.length === 2
        ? 3.5
        : pins.length <= 4 && !isGndOrHuge
          ? 2.2
          : isGndOrHuge
            ? 0.48
            : 1.3;
    out.push({ netId, weight, isGlobal: isGndOrHuge, pins });
  }
  return out;
}

/** Proper 2D segment-segment intersection test (ignoring shared endpoints) */
function properIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  // Fast bbox reject
  if (
    Math.max(ax, bx) <= Math.min(cx, dx) + 1e-4 ||
    Math.max(cx, dx) <= Math.min(ax, bx) + 1e-4 ||
    Math.max(ay, by) <= Math.min(cy, dy) + 1e-4 ||
    Math.max(cy, dy) <= Math.min(ay, by) + 1e-4
  ) {
    return false;
  }
  const o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if ((o1 >= -1e-5 && o2 >= -1e-5) || (o1 <= 1e-5 && o2 <= 1e-5)) return false;
  const o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return (o3 > 1e-5 && o4 < -1e-5) || (o3 < -1e-5 && o4 > 1e-5);
}

/**
 * Multi-objective cost function J(placement):
 * - Pin-level weighted Prim's MST wirelength
 * - Ratsnest edge crossing penalty (28× per crossing — directly drives planar 0-via layouts!)
 * - Bounding-box area & aspect-ratio balance penalty
 * - Left-to-right ergonomic signal-flow & DIP orientation discipline
 */
function evaluatePlacementCost(
  items: readonly PlacedItem[],
  nets: readonly NetGroup[],
  targetAspect: number,
  checkCrossings: boolean,
  hasStructuredMacro = false
): number {
  let wireCost = 0;

  interface MstEdge {
    netIdx: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }
  const edges: MstEdge[] = [];

  for (let ni = 0; ni < nets.length; ni++) {
    const net = nets[ni];
    const k = net.pins.length;
    if (k === 2) {
      const p0 = itemPadWorld(items[net.pins[0].fpIdx], net.pins[0].padIdx);
      const p1 = itemPadWorld(items[net.pins[1].fpIdx], net.pins[1].padIdx);
      const d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      wireCost += d * net.weight;
      if (checkCrossings) {
        edges.push({ netIdx: ni, x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y });
      }
      continue;
    }

    // Industry-standard O(k) Half-Perimeter Wirelength (HPWL) for huge global rails (>10 pins, e.g. 55-pin GND/VCC)
    if (k > 10) {
      let nMinX = Infinity;
      let nMaxX = -Infinity;
      let nMinY = Infinity;
      let nMaxY = -Infinity;
      for (let i = 0; i < k; i++) {
        const ref = net.pins[i];
        const pt = itemPadWorld(items[ref.fpIdx], ref.padIdx);
        if (pt.x < nMinX) nMinX = pt.x;
        if (pt.x > nMaxX) nMaxX = pt.x;
        if (pt.y < nMinY) nMinY = pt.y;
        if (pt.y > nMaxY) nMaxY = pt.y;
      }
      wireCost += (nMaxX - nMinX + (nMaxY - nMinY)) * net.weight * 1.35;
      continue;
    }

    // Exact Prim's MST for all signal & medium nets (k <= 10)
    const pts = net.pins.map((ref) => itemPadWorld(items[ref.fpIdx], ref.padIdx));
    const inTree = new Uint8Array(k);
    inTree[0] = 1;
    for (let step = 1; step < k; step++) {
      let bestD = Infinity;
      let bestI = 0;
      let bestJ = -1;
      for (let i = 0; i < k; i++) {
        if (!inTree[i]) continue;
        for (let j = 0; j < k; j++) {
          if (inTree[j]) continue;
          const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
          if (d < bestD) {
            bestD = d;
            bestI = i;
            bestJ = j;
          }
        }
      }
      if (bestJ >= 0) {
        inTree[bestJ] = 1;
        wireCost += bestD * net.weight;
        if (checkCrossings && (!net.isGlobal || k <= 6)) {
          edges.push({
            netIdx: ni,
            x1: pts[bestI].x,
            y1: pts[bestI].y,
            x2: pts[bestJ].x,
            y2: pts[bestJ].y,
          });
        }
      }
    }
  }

  // Exact ratsnest crossing count across distinct nets
  let crossings = 0;
  if (checkCrossings && edges.length <= 160) {
    for (let i = 0; i < edges.length; i++) {
      const a = edges[i];
      for (let j = i + 1; j < edges.length; j++) {
        const b = edges[j];
        if (a.netIdx === b.netIdx) continue;
        if (properIntersect(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2)) {
          crossings++;
        }
      }
    }
  }

  // Bounding box area & aspect ratio balance
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let flowPenalty = 0;
  let orientPenalty = 0;

  let clockMaxX = -Infinity;
  let dispMinX = Infinity;

  for (const it of items) {
    const hc = getHalfCourt(it.fp, it.rot);
    if (it.x - hc.hw < minX) minX = it.x - hc.hw;
    if (it.x + hc.hw > maxX) maxX = it.x + hc.hw;
    if (it.y - hc.hh < minY) minY = it.y - hc.hh;
    if (it.y + hc.hh > maxY) maxY = it.y + hc.hh;

    if (!it.locked && it.isDip && it.rot !== 0) {
      orientPenalty += 1.2;
    }
    if (it.fp.catalogId === 'ic-ne555' && it.x > clockMaxX) clockMaxX = it.x;
    if (it.fp.catalogId.startsWith('display-7seg') && it.x < dispMinX) dispMinX = it.x;
  }

  const bboxW = Math.max(10, maxX - minX);
  const bboxH = Math.max(10, maxY - minY);
  const areaCost = bboxW * bboxH * 0.012;
  const aspect = Math.max(bboxW / bboxH, bboxH / bboxW);
  const aspectDev = Math.abs(bboxW / bboxH - targetAspect);
  const portraitPenalty = bboxH > bboxW ? (bboxH - bboxW) * 3.2 : 0;
  const aspectCost = aspectDev * 16 + portraitPenalty + (aspect > 1.85 ? (aspect - 1.85) * 65 : 0);

  // Soft signal-flow ergonomics: power headers toward left, outputs toward right
  const midX = (minX + maxX) / 2;
  for (const it of items) {
    if (it.locked) continue;
    if (it.role === 'power-in' && it.x > midX) {
      flowPenalty += (it.x - midX) * 0.65;
    } else if (!hasStructuredMacro && it.role === 'output' && it.x < midX) {
      flowPenalty += (midX - it.x) * 0.45;
    }
  }
  if (!hasStructuredMacro && clockMaxX > -Infinity && dispMinX < Infinity && clockMaxX >= dispMinX - 5) {
    flowPenalty += 120 + (clockMaxX - dispMinX + 5) * 3;
  }

  // Soft repeated-part alignment discipline (keeps arrays of identical LEDs or DIP ICs neatly aligned)
  let groupPenalty = 0;
  const groupMap = new Map<string, PlacedItem[]>();
  for (const it of items) {
    if (it.locked || !it.groupKey) continue;
    let arr = groupMap.get(it.groupKey);
    if (!arr) {
      arr = [];
      groupMap.set(it.groupKey, arr);
    }
    arr.push(it);
  }
  for (const grp of groupMap.values()) {
    if (grp.length < 2) continue;
    let avgX = 0;
    let avgY = 0;
    for (const g of grp) {
      avgX += g.x;
      avgY += g.y;
    }
    avgX /= grp.length;
    avgY /= grp.length;
    let devX = 0;
    let devY = 0;
    for (const g of grp) {
      devX += Math.abs(g.x - avgX);
      devY += Math.abs(g.y - avgY);
    }
    // Reward either clean horizontal row alignment (devY -> 0) or clean vertical column alignment (devX -> 0)
    groupPenalty += Math.min(devX, devY) * 0.85;
  }

  return wireCost + crossings * 28.0 + areaCost + aspectCost + flowPenalty + orientPenalty + groupPenalty;
}

/** Check if item `idx` at candidate (x, y, rot) conflicts with any other item */
function conflictsAny(
  items: readonly PlacedItem[],
  idx: number,
  candX: number,
  candY: number,
  candRot: RotDeg,
  extraAlleyMm: number
): boolean {
  const prevX = items[idx].x;
  const prevY = items[idx].y;
  const prevRot = items[idx].rot;
  items[idx].x = candX;
  items[idx].y = candY;
  items[idx].rot = candRot;

  let hit = false;
  for (let j = 0; j < items.length; j++) {
    if (j === idx) continue;
    if (itemsConflict(items[idx], items[j], extraAlleyMm)) {
      hit = true;
      break;
    }
  }

  items[idx].x = prevX;
  items[idx].y = prevY;
  items[idx].rot = prevRot;
  return hit;
}

/** Find nearest legal 1.27 mm grid placement for item `idx` against `placed` subset */
function legalizeSingleItem(
  item: PlacedItem,
  placed: readonly PlacedItem[],
  extraAlleyMm: number
): { x: number; y: number } {
  const sx = snapMmToGrid(item.x, PCB_GRID_MM);
  const sy = snapMmToGrid(item.y, PCB_GRID_MM);

  const test = (cx: number, cy: number): boolean => {
    item.x = cx;
    item.y = cy;
    for (let j = 0; j < placed.length; j++) {
      if (itemsConflict(item, placed[j], extraAlleyMm)) return false;
    }
    return true;
  };

  if (test(sx, sy)) return { x: sx, y: sy };

  for (let r = 1; r <= 80; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const dy1 = r;
      const dy2 = -r;
      if (test(snapMmToGrid(sx + dx * PCB_GRID_MM), snapMmToGrid(sy + dy1 * PCB_GRID_MM))) {
        return { x: item.x, y: item.y };
      }
      if (test(snapMmToGrid(sx + dx * PCB_GRID_MM), snapMmToGrid(sy + dy2 * PCB_GRID_MM))) {
        return { x: item.x, y: item.y };
      }
    }
    for (let dy = -r + 1; dy <= r - 1; dy++) {
      if (test(snapMmToGrid(sx + r * PCB_GRID_MM), snapMmToGrid(sy + dy * PCB_GRID_MM))) {
        return { x: item.x, y: item.y };
      }
      if (test(snapMmToGrid(sx - r * PCB_GRID_MM), snapMmToGrid(sy + dy * PCB_GRID_MM))) {
        return { x: item.x, y: item.y };
      }
    }
  }
  return { x: sx, y: sy };
}

/**
 * Run all 4 stages (Seed -> Pin-Level Force Relaxation -> Simulated Annealing + 4-Way Rotation -> Tight Shrink-Wrap)
 * for one target aspect ratio & seed configuration.
 */
function runFourStagePlacement(
  doc: PcbBoardDocument,
  options: { targetAspect: number; seed: number; extraAlleyMm: number; mode: 'flow' | 'cluster' }
): PcbBoardDocument {
  const { targetAspect, seed, extraAlleyMm, mode } = options;
  const n = doc.footprints.length;
  if (n === 0) {
    const w = Math.max(PCB_MIN_WIDTH_MM, doc.widthMm || PCB_MIN_WIDTH_MM);
    const h = Math.max(PCB_MIN_HEIGHT_MM, doc.heightMm || PCB_MIN_HEIGHT_MM);
    return finalizePcbDocument({
      ...doc,
      widthMm: w,
      heightMm: h,
      mountingHolesMm: makeDefaultMountingHoles(w, h),
    });
  }

  const rng = makePrng(seed);

  const items: PlacedItem[] = doc.footprints.map((fp) => ({
    fp: { ...fp, rotationDeg: 0 },
    x: 0,
    y: 0,
    rot: 0,
    allowedRots: getAllowedRotations(fp),
    role: classifyRole(fp),
    isDip: isDipLike(fp),
    pinCount: fp.pads.length,
  }));

  const nets = buildNetGroups(items, doc.gndNetId);

  // Build quick footprint->net lookup
  const fpToNets: number[][] = Array.from({ length: n }, () => []);
  nets.forEach((net, ni) => {
    const seen = new Set<number>();
    for (const p of net.pins) {
      if (!seen.has(p.fpIdx)) {
        seen.add(p.fpIdx);
        fpToNets[p.fpIdx].push(ni);
      }
    }
  });

  // Tag repeated identical parts for soft alignment (e.g. >=3 LEDs or >=2 identical multi-pin ICs)
  const catalogCounts = new Map<string, number>();
  for (const it of items) {
    const k = it.fp.catalogId.startsWith('led-') ? 'led-array' : it.fp.catalogId;
    catalogCounts.set(k, (catalogCounts.get(k) ?? 0) + 1);
  }
  for (const it of items) {
    const isLed = it.fp.catalogId.startsWith('led-');
    const k = isLed ? 'led-array' : it.fp.catalogId;
    const cnt = catalogCounts.get(k) ?? 0;
    if ((isLed && cnt >= 3) || (!isLed && it.pinCount >= 8 && cnt >= 2)) {
      it.groupKey = k;
    }
  }

  // ========== STAGE 0: Structured Functional-Chain Macro Placement (Multi-Digit Displays / Clocks) ==========
  const macro = buildStructuredDisplayChainMacro(items, nets, fpToNets, extraAlleyMm);
  const hasMacro = macro.hasMacro;

  // ========== STAGE A: Compact Aspect-Balanced 2D Multi-Row Seed ==========
  let sumArea = 0;
  for (const it of items) {
    const hc = getHalfCourt(it.fp, it.rot);
    const padA = it.pinCount >= 8 ? 3.2 : 1.8;
    sumArea += (hc.hw * 2 + padA) * (hc.hh * 2 + padA);
  }
  const densityMult = n <= 6 ? 1.35 : n <= 14 ? 1.65 : 1.95;
  const targetArea = Math.max(PCB_MIN_WIDTH_MM * PCB_MIN_HEIGHT_MM * 0.55, sumArea * densityMult);
  const seedW = hasMacro
    ? Math.max(macro.macroMaxX - macro.macroMinX, Math.sqrt(targetArea * targetAspect))
    : Math.sqrt(targetArea * targetAspect);
  const seedH = targetArea / seedW;

  // Compute topological flow rank X in [0..1] via harmonic relaxation
  const flowX = new Float64Array(n);
  const anchorX = new Float64Array(n);
  const anchorStrength = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (items[i].locked && hasMacro) {
      const spanX = Math.max(10, macro.macroMaxX - macro.macroMinX);
      anchorX[i] = Math.max(0.05, Math.min(0.95, (items[i].x - macro.macroMinX) / spanX));
      anchorStrength[i] = 10.0;
      flowX[i] = anchorX[i];
      continue;
    }
    const role = items[i].role;
    if (role === 'power-in') {
      anchorX[i] = 0.06;
      anchorStrength[i] = 0.55;
    } else if (role === 'clock-input') {
      anchorX[i] = 0.22;
      anchorStrength[i] = 0.4;
    } else if (role === 'output') {
      anchorX[i] = 0.92;
      anchorStrength[i] = 0.5;
    } else if (role === 'core') {
      anchorX[i] = 0.52;
      anchorStrength[i] = 0.1;
    } else {
      anchorX[i] = 0.5;
      anchorStrength[i] = 0.04;
    }
    flowX[i] = anchorX[i];
  }

  for (let iter = 0; iter < 24; iter++) {
    const nextX = new Float64Array(flowX);
    for (let i = 0; i < n; i++) {
      if (items[i].locked) continue;
      let wSum = anchorStrength[i];
      let xSum = anchorX[i] * anchorStrength[i];
      for (const ni of fpToNets[i]) {
        const net = nets[ni];
        if (net.isGlobal) continue;
        for (const p of net.pins) {
          if (p.fpIdx === i) continue;
          wSum += net.weight;
          xSum += flowX[p.fpIdx] * net.weight;
        }
      }
      nextX[i] = wSum > 0 ? xSum / wSum : flowX[i];
    }
    flowX.set(nextX);
  }

  // Spread Y coordinates cleanly across parallel functional chains using natural numeric designator order
  const flowY = new Float64Array(n);
  const majorIndices = items
    .map((it, idx) => ({ it, idx }))
    .filter((o) => !o.it.locked && (o.it.pinCount >= 6 || o.it.role === 'output' || o.it.role === 'power-in'))
    .sort((a, b) => compareNaturalDesignator(a.it.fp.designator, b.it.fp.designator));

  for (let i = 0; i < n; i++) {
    flowY[i] = 0.5 + (rng() - 0.5) * 0.2;
  }
  majorIndices.forEach((m, k) => {
    const frac = majorIndices.length > 1 ? k / (majorIndices.length - 1) : 0.5;
    flowY[m.idx] = mode === 'cluster' ? 0.12 + 0.76 * ((k * 0.6180339887) % 1) : 0.1 + 0.8 * frac;
  });

  // Relax Y along local signal nets so each IC's passives cluster right next to its own row!
  for (let iter = 0; iter < 24; iter++) {
    const nextY = new Float64Array(flowY);
    for (let i = 0; i < n; i++) {
      if (items[i].locked) continue;
      const isAnchor = items[i].role === 'output' || items[i].pinCount >= 10;
      let wSum = isAnchor ? 0.45 : 0.08;
      let ySum = flowY[i] * wSum;
      for (const ni of fpToNets[i]) {
        const net = nets[ni];
        if (net.isGlobal) continue;
        for (const p of net.pins) {
          if (p.fpIdx === i || items[p.fpIdx].locked) continue;
          wSum += net.weight;
          ySum += flowY[p.fpIdx] * net.weight;
        }
      }
      nextY[i] = wSum > 0 ? ySum / wSum : flowY[i];
    }
    flowY.set(nextY);
  }

  // Normalize flowX/flowY for unlocked items
  if (hasMacro) {
    // Seed unlocked glue logic / clock / power cleanly in the lower band beneath the structured macro!
    const bandWidth = Math.max(40, macro.macroMaxX - macro.macroMinX);
    let uMinX = Infinity;
    let uMaxX = -Infinity;
    for (let i = 0; i < n; i++) {
      if (items[i].locked) continue;
      if (flowX[i] < uMinX) uMinX = flowX[i];
      if (flowX[i] > uMaxX) uMaxX = flowX[i];
    }
    const uSpan = Math.max(0.05, uMaxX - uMinX);
    for (let i = 0; i < n; i++) {
      if (items[i].locked) continue;
      const nx01 = (flowX[i] - uMinX) / uSpan;
      items[i].x = macro.macroMinX + (0.04 + 0.92 * nx01) * bandWidth;
      items[i].y = macro.macroBottomY + 8 + flowY[i] * 22;
    }
  } else {
    let fxMin = Infinity;
    let fxMax = -Infinity;
    let fyMin = Infinity;
    let fyMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (flowX[i] < fxMin) fxMin = flowX[i];
      if (flowX[i] > fxMax) fxMax = flowX[i];
      if (flowY[i] < fyMin) fyMin = flowY[i];
      if (flowY[i] > fyMax) fyMax = flowY[i];
    }
    const fxSpan = Math.max(0.05, fxMax - fxMin);
    const fySpan = Math.max(0.05, fyMax - fyMin);

    for (let i = 0; i < n; i++) {
      const nx01 = (flowX[i] - fxMin) / fxSpan;
      const ny01 = (flowY[i] - fyMin) / fySpan;
      items[i].x = (0.1 + 0.8 * nx01) * seedW;
      items[i].y = (0.1 + 0.8 * ny01) * seedH;
    }
  }

  // ========== STAGE B: Pin-Level Force-Directed Relaxation ==========
  const forceIters = n <= 20 ? 80 : 60;
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);

  for (let iter = 0; iter < forceIters; iter++) {
    fx.fill(0);
    fy.fill(0);
    const cool = 1 - iter / (forceIters + 12);

    // 1. Pin-level spring attraction toward exact connected net centroids
    for (const net of nets) {
      const k = net.pins.length;
      let cx = 0;
      let cy = 0;
      const pts = net.pins.map((ref) => itemPadWorld(items[ref.fpIdx], ref.padIdx));
      for (const p of pts) {
        cx += p.x;
        cy += p.y;
      }
      cx /= k;
      cy /= k;
      const kSpring = 0.055 * net.weight / Math.sqrt(k);
      for (let p = 0; p < k; p++) {
        const idx = net.pins[p].fpIdx;
        fx[idx] += (cx - pts[p].x) * kSpring;
        fy[idx] += (cy - pts[p].y) * kSpring;
      }
    }

    // 2. Soft aspect containment & left-to-right flow pull
    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (it.locked) continue;
      if (hasMacro) {
        // Keep unlocked glue/clock/power neatly in the lower band beneath the structured macro
        if (it.role === 'power-in') fx[i] += (macro.macroMinX + 12 - it.x) * 0.04;
        else if (it.role === 'clock-input') fx[i] += (macro.macroMinX + (macro.macroMaxX - macro.macroMinX) * 0.35 - it.x) * 0.025;
        if (it.y < macro.macroBottomY + 4) {
          fy[i] += (macro.macroBottomY + 8 - it.y) * 0.14;
        }
        fx[i] += ((macro.macroMinX + macro.macroMaxX) / 2 - it.x) * 0.008;
        fy[i] += (macro.macroBottomY + 14 - it.y) * 0.015;
      } else {
        if (it.role === 'power-in') fx[i] += (seedW * 0.12 - it.x) * 0.035;
        else if (it.role === 'clock-input') fx[i] += (seedW * 0.25 - it.x) * 0.02;
        else if (it.role === 'output') fx[i] += (seedW * 0.88 - it.x) * 0.035;
        // Mild centering keeps layout compact instead of drifting out
        fx[i] += (seedW * 0.5 - it.x) * 0.008;
        fy[i] += (seedH * 0.5 - it.y) * 0.012;
      }
    }

    // 3. Smooth courtyard + alley repulsion
    for (let i = 0; i < n; i++) {
      const a = items[i];
      const ca = getHalfCourt(a.fp, a.rot);
      for (let j = i + 1; j < n; j++) {
        const b = items[j];
        if (a.locked && b.locked) continue;
        const cb = getHalfCourt(b.fp, b.rot);
        const alley = requiredAlleyMm(a, b, extraAlleyMm);
        const reqX = ca.hw + cb.hw + alley;
        const reqY = ca.hh + cb.hh + alley;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = reqX - Math.abs(dx);
        const oy = reqY - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          const shareA = a.locked ? 0 : b.locked ? 1.0 : 0.5;
          const shareB = b.locked ? 0 : a.locked ? 1.0 : 0.5;
          if (ox < oy) {
            const dir = dx >= 0 ? 1 : -1;
            const push = ox * 0.84;
            fx[i] -= dir * push * shareA;
            fx[j] += dir * push * shareB;
          } else {
            const dir = dy >= 0 ? 1 : -1;
            const push = oy * 0.84;
            fy[i] -= dir * push * shareA;
            fy[j] += dir * push * shareB;
          }
        }
      }
    }

    const maxStep = 4.5 * cool + 0.6;
    for (let i = 0; i < n; i++) {
      if (items[i].locked) continue;
      const mag = Math.hypot(fx[i], fy[i]);
      if (mag > maxStep) {
        const sc = maxStep / mag;
        items[i].x += fx[i] * sc;
        items[i].y += fy[i] * sc;
      } else {
        items[i].x += fx[i];
        items[i].y += fy[i];
      }
    }

    // Periodically snap each unlocked component's rotation to face its connected pins directly!
    if (iter === 20 || iter === 45 || iter === forceIters - 1) {
      for (let i = 0; i < n; i++) {
        const it = items[i];
        if (it.locked || it.allowedRots.length <= 1) continue;
        let bestRot = it.rot;
        let bestScore = Infinity;
        for (const r of it.allowedRots) {
          it.rot = r;
          let score = it.isDip && r !== 0 ? 1.5 : 0;
          for (const ni of fpToNets[i]) {
            const net = nets[ni];
            for (const p of net.pins) {
              if (p.fpIdx !== i) continue;
              const myPos = itemPadWorld(it, p.padIdx);
              for (const other of net.pins) {
                if (other.fpIdx === i) continue;
                const op = itemPadWorld(items[other.fpIdx], other.padIdx);
                score += Math.hypot(myPos.x - op.x, myPos.y - op.y) * net.weight;
              }
            }
          }
          if (score < bestScore) {
            bestScore = score;
            bestRot = r;
          }
        }
        it.rot = bestRot;
      }
    }
  }

  // Legalize continuous positions onto strict non-overlapping 1.27 mm grid
  // Anchor structured macro items first (preserving exact aligned rows), then big parts, then small passives!
  const legalOrder = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const lockA = items[a].locked ? 1 : 0;
    const lockB = items[b].locked ? 1 : 0;
    if (lockA !== lockB) return lockB - lockA;
    const areaA = items[a].fp.widthMm * items[a].fp.heightMm + items[a].pinCount * 20;
    const areaB = items[b].fp.widthMm * items[b].fp.heightMm + items[b].pinCount * 20;
    return areaB - areaA;
  });

  const legalized: PlacedItem[] = [];
  for (const idx of legalOrder) {
    if (items[idx].locked) {
      items[idx].x = snapMmToGrid(items[idx].x, PCB_GRID_MM);
      items[idx].y = snapMmToGrid(items[idx].y, PCB_GRID_MM);
      // Verify no accidental overlap with already-locked items
      let conflict = false;
      for (const prev of legalized) {
        if (itemsConflict(items[idx], prev, extraAlleyMm)) {
          conflict = true;
          break;
        }
      }
      if (conflict) {
        const pos = legalizeSingleItem(items[idx], legalized, extraAlleyMm);
        items[idx].x = pos.x;
        items[idx].y = pos.y;
      }
      legalized.push(items[idx]);
      continue;
    }
    const pos = legalizeSingleItem(items[idx], legalized, extraAlleyMm);
    items[idx].x = pos.x;
    items[idx].y = pos.y;
    legalized.push(items[idx]);
  }

  // ========== STAGE C: Deterministic Seeded Simulated Annealing + 4-Way Rotation Polish ==========
  const checkCrossings = n <= 26;
  let curCost = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);

  const snapshotItems = () => items.map((it) => ({ x: it.x, y: it.y, rot: it.rot }));
  const restoreItems = (snap: Array<{ x: number; y: number; rot: RotDeg }>) => {
    for (let i = 0; i < n; i++) {
      items[i].x = snap[i].x;
      items[i].y = snap[i].y;
      items[i].rot = snap[i].rot;
    }
  };

  let bestSnap = snapshotItems();
  let bestCost = curCost;

  const movableIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!items[i].locked) movableIndices.push(i);
  }
  const mCount = movableIndices.length;

  const saIters = mCount === 0 ? 0 : n <= 12 ? 420 : n <= 24 ? 300 : 180;
  const tStart = 32.0;
  const tEnd = 0.35;

  for (let step = 0; step < saIters; step++) {
    const frac = step / Math.max(1, saIters - 1);
    const temp = tStart * Math.pow(tEnd / tStart, frac);
    const rMove = rng();
    const idx = movableIndices[Math.floor(rng() * mCount)];
    const it = items[idx];

    if (rMove < 0.35 && it.allowedRots.length > 1) {
      // Move 1: Rotation move (with tiny local shift if aspect change touches neighbor)
      const prevX = it.x;
      const prevY = it.y;
      const prevRot = it.rot;
      const candRot = it.allowedRots[Math.floor(rng() * it.allowedRots.length)];
      if (candRot === prevRot) continue;

      let placedOk = false;
      const shifts: Array<[number, number]> = [
        [0, 0],
        [PCB_GRID_MM, 0],
        [-PCB_GRID_MM, 0],
        [0, PCB_GRID_MM],
        [0, -PCB_GRID_MM],
        [PCB_GRID_MM * 2, 0],
        [-PCB_GRID_MM * 2, 0],
        [0, PCB_GRID_MM * 2],
        [0, -PCB_GRID_MM * 2],
      ];
      for (const [sx, sy] of shifts) {
        const cx = snapMmToGrid(prevX + sx, PCB_GRID_MM);
        const cy = snapMmToGrid(prevY + sy, PCB_GRID_MM);
        if (!conflictsAny(items, idx, cx, cy, candRot, extraAlleyMm)) {
          it.x = cx;
          it.y = cy;
          it.rot = candRot;
          placedOk = true;
          break;
        }
      }
      if (!placedOk) continue;

      const candCost = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);
      const delta = candCost - curCost;
      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        curCost = candCost;
        if (candCost < bestCost) {
          bestCost = candCost;
          bestSnap = snapshotItems();
        }
      } else {
        it.x = prevX;
        it.y = prevY;
        it.rot = prevRot;
      }
    } else if (rMove < 0.78) {
      // Move 2: Centroid-biased local grid nudge
      const prevX = it.x;
      const prevY = it.y;

      // Compute connected pin centroid
      let tx = prevX;
      let ty = prevY;
      let tw = 0;
      for (const ni of fpToNets[idx]) {
        const net = nets[ni];
        for (const p of net.pins) {
          if (p.fpIdx === idx) continue;
          const op = itemPadWorld(items[p.fpIdx], p.padIdx);
          tx += op.x * net.weight;
          ty += op.y * net.weight;
          tw += net.weight;
        }
      }
      const radius = Math.max(1, Math.round(6 * (1 - frac * 0.7)));
      let candX: number;
      let candY: number;
      if (tw > 0 && rng() < 0.55) {
        const cx = tx / (tw + 1);
        const cy = ty / (tw + 1);
        const pull = 0.25 + rng() * 0.55;
        candX = snapMmToGrid(prevX + (cx - prevX) * pull + (rng() - 0.5) * radius * PCB_GRID_MM, PCB_GRID_MM);
        candY = snapMmToGrid(prevY + (cy - prevY) * pull + (rng() - 0.5) * radius * PCB_GRID_MM, PCB_GRID_MM);
      } else {
        const dxG = Math.round((rng() * 2 - 1) * radius);
        const dyG = Math.round((rng() * 2 - 1) * radius);
        candX = snapMmToGrid(prevX + dxG * PCB_GRID_MM, PCB_GRID_MM);
        candY = snapMmToGrid(prevY + dyG * PCB_GRID_MM, PCB_GRID_MM);
      }

      if (candX === prevX && candY === prevY) continue;
      if (conflictsAny(items, idx, candX, candY, it.rot, extraAlleyMm)) continue;

      it.x = candX;
      it.y = candY;
      const candCost = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);
      const delta = candCost - curCost;
      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        curCost = candCost;
        if (candCost < bestCost) {
          bestCost = candCost;
          bestSnap = snapshotItems();
        }
      } else {
        it.x = prevX;
        it.y = prevY;
      }
    } else if (mCount >= 2) {
      // Move 3: Pair swap of two unlocked footprints
      const jdx = movableIndices[Math.floor(rng() * mCount)];
      if (jdx === idx) continue;
      const a = items[idx];
      const b = items[jdx];
      const ax = a.x;
      const ay = a.y;
      const bx = b.x;
      const by = b.y;
      a.x = bx;
      a.y = by;
      b.x = ax;
      b.y = ay;

      let swapOk = !itemsConflict(a, b, extraAlleyMm);
      if (swapOk) {
        for (let k = 0; k < n; k++) {
          if (k === idx || k === jdx) continue;
          if (itemsConflict(a, items[k], extraAlleyMm) || itemsConflict(b, items[k], extraAlleyMm)) {
            swapOk = false;
            break;
          }
        }
      }

      if (!swapOk) {
        a.x = ax;
        a.y = ay;
        b.x = bx;
        b.y = by;
        continue;
      }

      const candCost = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);
      const delta = candCost - curCost;
      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        curCost = candCost;
        if (candCost < bestCost) {
          bestCost = candCost;
          bestSnap = snapshotItems();
        }
      } else {
        a.x = ax;
        a.y = ay;
        b.x = bx;
        b.y = by;
      }
    }
  }

  // Restore best SA state and run deterministic greedy 4-way rotation + inward compaction polish!
  restoreItems(bestSnap);
  curCost = bestCost;

  // Greedy Pass 1: Exhaustive 4-way rotation polish (1 fast sweep on huge >24-part boards, 2 on standard boards)
  const polishPasses = n <= 24 ? 2 : 1;
  const maxSlides = n <= 24 ? 5 : 2;
  for (let pass = 0; pass < polishPasses; pass++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (it.locked || it.allowedRots.length <= 1) continue;
      let bestRot = it.rot;
      let bestX = it.x;
      let bestY = it.y;
      let bestLocal = curCost;
      const origX = it.x;
      const origY = it.y;
      const origRot = it.rot;

      for (const r of it.allowedRots) {
        if (r === origRot) continue;
        const shifts: Array<[number, number]> = [
          [0, 0],
          [PCB_GRID_MM, 0],
          [-PCB_GRID_MM, 0],
          [0, PCB_GRID_MM],
          [0, -PCB_GRID_MM],
        ];
        for (const [sx, sy] of shifts) {
          const cx = snapMmToGrid(origX + sx, PCB_GRID_MM);
          const cy = snapMmToGrid(origY + sy, PCB_GRID_MM);
          if (conflictsAny(items, i, cx, cy, r, extraAlleyMm)) continue;
          it.x = cx;
          it.y = cy;
          it.rot = r;
          const c = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);
          if (c < bestLocal - 0.05) {
            bestLocal = c;
            bestRot = r;
            bestX = cx;
            bestY = cy;
          }
          break;
        }
      }
      it.x = bestX;
      it.y = bestY;
      it.rot = bestRot;
      if (bestLocal < curCost - 0.05) {
        curCost = bestLocal;
        improved = true;
      }
    }

    // Greedy Pass 2: Local 1.27 mm compaction slide toward board center & pins
    let cxAll = 0;
    let cyAll = 0;
    for (const it of items) {
      cxAll += it.x;
      cyAll += it.y;
    }
    cxAll /= n;
    cyAll /= n;

    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (it.locked) continue;
      for (let slide = 0; slide < maxSlides; slide++) {
        const dirX = cxAll > it.x ? 1 : cxAll < it.x ? -1 : 0;
        const dirY = cyAll > it.y ? 1 : cyAll < it.y ? -1 : 0;
        const dirs: Array<[number, number]> = [
          [dirX, 0],
          [0, dirY],
          [dirX, dirY],
          [-dirX, 0],
          [0, -dirY],
        ];
        let moved = false;
        for (const [dx, dy] of dirs) {
          if (dx === 0 && dy === 0) continue;
          const nx = snapMmToGrid(it.x + dx * PCB_GRID_MM, PCB_GRID_MM);
          const ny = snapMmToGrid(it.y + dy * PCB_GRID_MM, PCB_GRID_MM);
          if (conflictsAny(items, i, nx, ny, it.rot, extraAlleyMm)) continue;
          const px = it.x;
          const py = it.y;
          it.x = nx;
          it.y = ny;
          const c = evaluatePlacementCost(items, nets, targetAspect, checkCrossings, hasMacro);
          if (c < curCost - 0.05) {
            curCost = c;
            moved = true;
            improved = true;
            break;
          }
          it.x = px;
          it.y = py;
        }
        if (!moved) break;
      }
    }

    if (!improved) break;
  }

  // ========== STAGE D: Tight Board Outline Shrink-Wrap (5 mm fab step, corner M3 clear!) ==========
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    const hc = getHalfCourt(it.fp, it.rot);
    if (it.x - hc.hw < minX) minX = it.x - hc.hw;
    if (it.x + hc.hw > maxX) maxX = it.x + hc.hw;
    if (it.y - hc.hh < minY) minY = it.y - hc.hh;
    if (it.y + hc.hh > maxY) maxY = it.y + hc.hh;
  }

  const perimMargin = n <= 5 ? 3.2 : n <= 14 ? 4.2 : 5.0;
  let widthMm = Math.max(PCB_MIN_WIDTH_MM, Math.ceil((maxX - minX + perimMargin * 2) / 5) * 5);
  let heightMm = Math.max(PCB_MIN_HEIGHT_MM, Math.ceil((maxY - minY + perimMargin * 2) / 5) * 5);

  const buildShiftedFootprints = (w: number, h: number): PcbFootprint[] => {
    const contentCx = (minX + maxX) / 2;
    const contentCy = (minY + maxY) / 2;
    const shiftX = snapMmToGrid(w / 2 - contentCx, PCB_GRID_MM);
    const shiftY = snapMmToGrid(h / 2 - contentCy, PCB_GRID_MM);
    return items.map((it) => ({
      ...it.fp,
      xMm: snapMmToGrid(it.x + shiftX, PCB_GRID_MM),
      yMm: snapMmToGrid(it.y + shiftY, PCB_GRID_MM),
      rotationDeg: it.rot,
    }));
  };

  const hasBoardEdgeOrM3Issue = (
    fps: readonly PcbFootprint[],
    w: number,
    h: number,
    holes: readonly { x: number; y: number; drillMm: number }[]
  ): boolean => {
    for (const fp of fps) {
      const body = getPcbFootprintBoundsMm(fp, false);
      if (
        body.minX < PCB_EDGE_CLEARANCE_MM + 0.1 ||
        body.minY < PCB_EDGE_CLEARANCE_MM + 0.1 ||
        body.maxX > w - PCB_EDGE_CLEARANCE_MM - 0.1 ||
        body.maxY > h - PCB_EDGE_CLEARANCE_MM - 0.1
      ) {
        return true;
      }
      for (const hole of holes) {
        const keepout = hole.drillMm / 2 + 1.05;
        const cx = Math.max(body.minX, Math.min(hole.x, body.maxX));
        const cy = Math.max(body.minY, Math.min(hole.y, body.maxY));
        if (Math.hypot(hole.x - cx, hole.y - cy) < keepout) {
          return true;
        }
        // Also ensure no pad gets too close to a corner M3 hole
        for (const pad of fp.pads) {
          const pw = getPcbPadWorldMm(fp, pad);
          if (Math.hypot(hole.x - pw.x, hole.y - pw.y) < keepout + pad.diameterMm / 2 + 0.2) {
            return true;
          }
        }
      }
    }
    return false;
  };

  let mountingHoles = makeDefaultMountingHoles(widthMm, heightMm);
  let placedFootprints = buildShiftedFootprints(widthMm, heightMm);

  // If any corner footprint clips a corner M3 hole or edge margin, expand cleanly in 5 mm increments
  for (let grow = 0; grow < 10 && hasBoardEdgeOrM3Issue(placedFootprints, widthMm, heightMm, mountingHoles); grow++) {
    if (widthMm > heightMm * Math.max(1.2, targetAspect)) {
      heightMm += 5;
    } else {
      widthMm += 5;
    }
    mountingHoles = makeDefaultMountingHoles(widthMm, heightMm);
    placedFootprints = buildShiftedFootprints(widthMm, heightMm);
  }

  return finalizePcbDocument({
    ...doc,
    widthMm,
    heightMm,
    mountingHolesMm: mountingHoles,
    footprints: placedFootprints,
    traces: [],
    vias: [],
  });
}

/**
 * Automatically arrange all footprints using the 4-stage multi-objective optimal PCB placer
 * (compact aspect ratio, 4-way optimal rotations, 0 courtyard overlaps, 0 M3 collisions).
 */
export function autoPlacePcbFootprints(doc: PcbBoardDocument): PcbBoardDocument {
  return runFourStagePlacement(doc, {
    targetAspect: 1.45,
    seed: 0x56433336,
    extraAlleyMm: 0,
    mode: 'flow',
  });
}

/**
 * Full Phase 36 multi-candidate PCB layout optimizer:
 * - For circuits <= 18 parts: evaluates up to 3 distinct optimal placement seeds + 2-layer autorouting
 *   and selects the strictly best overall PCB (100% routed -> 0 DRC errors/warnings -> fewest vias ->
 *   shortest copper -> compact area).
 * - For large circuits (> 18 parts, e.g., 53-part Lab #30): runs 1 fast aspect-balanced 4-stage
 *   placement + bounded octilinear autorouting, automatically trying a relaxed-alley fallback ONLY if
 *   any net remained unrouted.
 */
export function optimizePcbLayout(doc: PcbBoardDocument): PcbBoardDocument {
  if (doc.footprints.length === 0) {
    return autoPlacePcbFootprints(doc);
  }

  const n = doc.footprints.length;
  const candidateConfigs: Array<{
    targetAspect: number;
    seed: number;
    extraAlleyMm: number;
    mode: 'flow' | 'cluster';
  }> =
    n <= 18
      ? [
          { targetAspect: 1.45, seed: 0x56433336, extraAlleyMm: 0, mode: 'flow' },
          { targetAspect: 1.65, seed: 0x71a29b4d, extraAlleyMm: 0, mode: 'cluster' },
          { targetAspect: 1.25, seed: 0x3b8e1105, extraAlleyMm: 0.635, mode: 'flow' },
        ]
      : [{ targetAspect: 1.48, seed: 0x56433336, extraAlleyMm: 0.635, mode: 'flow' }];

  const rankCandidate = (d: PcbBoardDocument) => {
    const m = computePcbQualityMetrics(d);
    const allRouted = d.routedNetCount === d.totalRoutableNets ? 1 : 0;
    return { doc: d, m, allRouted };
  };

  const isStrictlyBetter = (
    a: ReturnType<typeof rankCandidate>,
    b: ReturnType<typeof rankCandidate>
  ): boolean => {
    if (a.allRouted !== b.allRouted) return a.allRouted > b.allRouted;
    if (a.doc.routedNetCount !== b.doc.routedNetCount) {
      return a.doc.routedNetCount > b.doc.routedNetCount;
    }
    if (a.m.drcErrorCount !== b.m.drcErrorCount) return a.m.drcErrorCount < b.m.drcErrorCount;
    if (a.m.drcWarningCount !== b.m.drcWarningCount) {
      return a.m.drcWarningCount < b.m.drcWarningCount;
    }
    if (a.m.danglingCount + a.m.orphanViaCount !== b.m.danglingCount + b.m.orphanViaCount) {
      return a.m.danglingCount + a.m.orphanViaCount < b.m.danglingCount + b.m.orphanViaCount;
    }
    if (a.m.viaCount !== b.m.viaCount) return a.m.viaCount < b.m.viaCount;
    const scoreA = a.m.totalTraceLengthMm + a.m.boardAreaMm2 * 0.012 + a.m.sharp90Count * 1.5;
    const scoreB = b.m.totalTraceLengthMm + b.m.boardAreaMm2 * 0.012 + b.m.sharp90Count * 1.5;
    return scoreA < scoreB;
  };

  let best: ReturnType<typeof rankCandidate> | null = null;

  for (const cfg of candidateConfigs) {
    const placed = runFourStagePlacement(doc, cfg);
    const routed = autoRoutePcb(placed);
    const cand = rankCandidate(routed);
    if (!best || isStrictlyBetter(cand, best)) {
      best = cand;
    }
    // Fast exit if tiny circuit already achieved a textbook 100%-routed 0-via 0-DRC planar board with tiny footprint
    if (
      n <= 5 &&
      cand.allRouted === 1 &&
      cand.m.drcErrorCount === 0 &&
      cand.m.drcWarningCount === 0 &&
      cand.m.viaCount === 0 &&
      cand.m.sharp90Count === 0 &&
      cand.m.routingRatio <= 1.25
    ) {
      break;
    }
  }

  // Fallback with slightly more generous routing alleys if any net remained unrouted or warned
  if (
    best &&
    (best.allRouted === 0 || best.m.drcErrorCount > 0 || best.m.drcWarningCount > 0)
  ) {
    const fallbackAlleys = [1.27, 2.54];
    for (const extraAlley of fallbackAlleys) {
      const placed = runFourStagePlacement(doc, {
        targetAspect: 1.5,
        seed: 0x99d1c307 + Math.round(extraAlley * 100),
        extraAlleyMm: extraAlley,
        mode: 'flow',
      });
      const routed = autoRoutePcb(placed);
      const cand = rankCandidate(routed);
      if (isStrictlyBetter(cand, best)) {
        best = cand;
      }
      if (best.allRouted === 1 && best.m.drcErrorCount === 0 && best.m.drcWarningCount === 0) {
        break;
      }
    }
  }

  return best!.doc;
}
