/**
 * CircuitLoft — Commercial Manual PCB Design & Editing Engine
 *
 * Powers both starting a blank commercial PCB from scratch and manually editing
 * an auto-generated PCB:
 * - Real catalog part placement (authentic commercial footprints, drills, courtyards, GLBs)
 * - Auto-net assignment while routing pads on blank boards (N$1, N$2, ... / VCC / GND)
 * - Clean rip-up of connected copper on part move / rotate / delete (zero stale shorts)
 * - Standalone via placement, trace/via deletion, per-net trace width & IPC-2221 current rules
 * - Live courtyard / edge / M3 mounting-hole collision check during 2D drag & ghost placement
 * - Board resize and commercial fab stackup updates (material, copper oz, finish, silkscreen)
 */

import { getAllCatalogDevices, getCatalogDevice } from '../catalog';
import type { PlacedComponent } from '../types';
import type { ConductorMaterialId } from '../wirePhysics';
import {
  createPcbFootprintFromComponent,
  createPowerHeaderFootprint,
  isPcbEligibleComponent,
} from './footprints';
import { finalizePcbDocument } from './pcbAutorouter';
import {
  DEFAULT_MEANDER_SPEC,
  generateMeanderPolyline,
  solveMeanderForTargetLength,
} from './traceShapes';
import {
  DEFAULT_PCB_FAB_SPEC,
  getPcbCornerRadiusMm,
  getPcbFabSpec,
  getPcbFootprintBoundsMm,
  getPcbPadWorldMm,
  isPowerNetId,
  makeDefaultMountingHoles,
  PCB_BOARD_THICKNESS_MM,
  PCB_DEFAULT_CORNER_RADIUS_MM,
  PCB_FAB_PRESETS,
  PCB_GRID_MM,
  PCB_MIN_HEIGHT_MM,
  PCB_MIN_WIDTH_MM,
  PCB_POWER_TRACE_MM,
  PCB_SIGNAL_TRACE_MM,
  PCB_VIA_DIAMETER_MM,
  PCB_VIA_DRILL_MM,
  roundMm,
  snapMmToGrid,
  type PcbBoardDocument,
  type PcbFabSpec,
  type PcbFootprint,
  type PcbLayer,
  type PcbMeanderSpec,
  type PcbSoldermaskColor,
  type PcbTraceSegment,
  type PcbTraceShapeMode,
  type PcbVia,
} from './types';

export const PCB_SPECIAL_PWR_HEADER_ID = 'pcb-header-pwr-2pin';
export const PCB_SPECIAL_AC_HEADER_ID = 'pcb-header-ac-2pin';

export type PcbLibraryCategoryId =
  | 'connectors'
  | 'resistors'
  | 'capacitors'
  | 'inductors'
  | 'diodes'
  | 'transistors'
  | 'ics'
  | 'displays'
  | 'switches';

export interface PcbLibraryPartEntry {
  catalogId: string;
  partNumber: string;
  nameFa: string;
  nameEn: string;
  category: PcbLibraryCategoryId;
  packageName: string;
  widthMm: number;
  heightMm: number;
  pinCount: number;
  defaultValue: string;
  /** Phase 55: Real Blender GLB path for 3D library preview (including KF301 PCB terminals!) */
  glbPath: string;
}

let _cachedLibraryParts: PcbLibraryPartEntry[] | null = null;

function mapCatalogToPcbCategory(catalogId: string, rawCategory: string): PcbLibraryCategoryId {
  const id = catalogId.toLowerCase();
  if (id === PCB_SPECIAL_PWR_HEADER_ID || id === PCB_SPECIAL_AC_HEADER_ID || id.startsWith('battery-')) {
    return 'connectors';
  }
  if (id.startsWith('display-') || id.startsWith('lcd-') || id.startsWith('oled-')) {
    return 'displays';
  }
  if (id.startsWith('sw-') || id.startsWith('pot-')) {
    return 'switches';
  }
  if (rawCategory === 'resistors' || id.startsWith('res-')) return 'resistors';
  if (rawCategory === 'capacitors' || id.startsWith('cap-')) return 'capacitors';
  if (rawCategory === 'inductors' || rawCategory === 'transformers' || id.startsWith('ind-') || id.startsWith('xfmr-')) {
    return 'inductors';
  }
  if (rawCategory === 'diodes' || rawCategory === 'leds' || id.startsWith('diode-') || id.startsWith('led-')) {
    return 'diodes';
  }
  if (rawCategory === 'transistors' || id.startsWith('bjt-') || id.startsWith('mosfet-')) {
    return 'transistors';
  }
  return 'ics';
}

/**
 * List all real commercial PCB-eligible footprints available for manual PCB design
 * (uses real footprints.ts geometry + commercial KF301-2P power screw terminals).
 */
export function listPcbLibraryParts(): readonly PcbLibraryPartEntry[] {
  if (_cachedLibraryParts) return _cachedLibraryParts;

  const entries: PcbLibraryPartEntry[] = [
    {
      catalogId: PCB_SPECIAL_PWR_HEADER_ID,
      partNumber: 'KF301-2P',
      nameFa: 'ترمینال پیچ تغذیه DC دوپین (+V / GND)',
      nameEn: 'KF301-2P DC Power Screw Terminal (+V / GND)',
      category: 'connectors',
      packageName: 'KF301-2P-5.08mm',
      widthMm: 10.2,
      heightMm: 7.6,
      pinCount: 2,
      defaultValue: '+5V DC',
      glbPath: '/models/pcb_kf301_2p.glb',
    },
    {
      catalogId: PCB_SPECIAL_AC_HEADER_ID,
      partNumber: 'KF301-2P-AC',
      nameFa: 'ترمینال پیچ ورودی AC دوپین (L / N)',
      nameEn: 'KF301-2P AC Mains Screw Terminal (L / N)',
      category: 'connectors',
      packageName: 'KF301-2P-5.08mm',
      widthMm: 10.2,
      heightMm: 7.6,
      pinCount: 2,
      defaultValue: '12V AC',
      glbPath: '/models/pcb_kf301_2p.glb',
    },
  ];

  const seen = new Set<string>(entries.map((e) => e.catalogId));
  const emptyMap = new Map<string, string | null>();

  for (const dev of getAllCatalogDevices()) {
    if (seen.has(dev.id)) continue;
    if (dev.libraryVisible === false) continue;
    if (dev.category === 'structure' || dev.category === 'scene-objects') continue;
    if (!isPcbEligibleComponent(dev.id)) continue;

    const fakeComp: PlacedComponent = {
      id: `preview_${dev.id}`,
      catalogId: dev.id,
      designator: 'U1',
      value: dev.defaultValue,
      rotationDeg: 0,
      pins: [],
    };
    const fp = createPcbFootprintFromComponent(fakeComp, emptyMap);
    if (!fp) continue;

    seen.add(dev.id);
    entries.push({
      catalogId: dev.id,
      partNumber: fp.partNumber || dev.partNumber,
      nameFa: dev.nameFa,
      nameEn: dev.nameEn,
      category: mapCatalogToPcbCategory(dev.id, dev.category),
      packageName: fp.packageName,
      widthMm: fp.widthMm,
      heightMm: fp.heightMm,
      pinCount: fp.pads.length,
      defaultValue: fp.value || dev.defaultValue,
      glbPath: fp.glbPath || dev.glbPath || '',
    });
  }

  _cachedLibraryParts = entries;
  return _cachedLibraryParts;
}

function getDesignatorPrefix(catalogId: string): string {
  const id = catalogId.toLowerCase();
  if (id === PCB_SPECIAL_PWR_HEADER_ID) return 'J_PWR';
  if (id === PCB_SPECIAL_AC_HEADER_ID) return 'J_AC';
  if (id.startsWith('res-')) return 'R';
  if (id.startsWith('pot-')) return 'RV';
  if (id.startsWith('cap-')) return 'C';
  if (id.startsWith('ind-')) return 'L';
  if (id.startsWith('xfmr-')) return 'T';
  if (id.startsWith('diode-bridge')) return 'BR';
  if (id.startsWith('diode-') || id.startsWith('led-')) return 'D';
  if (id.startsWith('bjt-')) return 'Q';
  if (id.startsWith('mosfet-')) return 'M';
  if (id.startsWith('display-7seg')) return 'DISP';
  if (id.startsWith('sw-')) return 'SW';
  if (id.startsWith('fuse-')) return 'F';
  if (id.startsWith('reg-')) return 'VR';
  if (id.startsWith('battery-')) return 'BT';
  if (id.startsWith('motor-') || id.startsWith('actuator-') || id.startsWith('sensor-')) return 'J';
  return 'U';
}

function allocateNextDesignator(existing: readonly PcbFootprint[], catalogId: string): string {
  const prefix = getDesignatorPrefix(catalogId);
  const used = new Set(existing.map((f) => f.designator.toUpperCase()));
  if ((prefix === 'J_PWR' || prefix === 'J_AC') && !used.has(prefix)) {
    return prefix;
  }
  const base = prefix === 'J_PWR' || prefix === 'J_AC' ? 'J' : prefix;
  let num = 1;
  while (used.has(`${base}${num}`)) {
    num++;
  }
  return `${base}${num}`;
}

function allocateNextAutoNetName(doc: PcbBoardDocument): string {
  const used = new Set<string>();
  for (const fp of doc.footprints) {
    for (const p of fp.pads) {
      if (p.netId) used.add(p.netId);
    }
  }
  for (const tr of doc.traces) used.add(tr.netId);
  for (const v of doc.vias) used.add(v.netId);
  let idx = 1;
  while (used.has(`N$${idx}`)) idx++;
  return `N$${idx}`;
}

/** Create an empty commercial PCB document ready for manual parts placement & routing */
export function createBlankPcbBoard(options?: {
  widthMm?: number;
  heightMm?: number;
  thicknessMm?: number;
  soldermask?: PcbSoldermaskColor;
  fabSpec?: Partial<PcbFabSpec>;
  boardName?: string;
}): PcbBoardDocument {
  const widthMm = roundMm(Math.max(PCB_MIN_WIDTH_MM, Math.min(260, options?.widthMm ?? 80)));
  const heightMm = roundMm(Math.max(PCB_MIN_HEIGHT_MM, Math.min(200, options?.heightMm ?? 60)));
  const thicknessMm = options?.thicknessMm ?? PCB_BOARD_THICKNESS_MM;
  const soldermask: PcbSoldermaskColor = options?.soldermask ?? 'green';
  const fabSpec: PcbFabSpec = {
    ...DEFAULT_PCB_FAB_SPEC,
    ...(options?.fabSpec ?? {}),
    layerCount: 2,
  };

  return finalizePcbDocument({
    widthMm,
    heightMm,
    thicknessMm,
    soldermask,
    showGndPour: true,
    gndNetId: 'GND',
    mountingHolesMm: makeDefaultMountingHoles(widthMm, heightMm),
    footprints: [],
    traces: [],
    vias: [],
    ratsnest: [],
    drcViolations: [],
    routedNetCount: 0,
    totalRoutableNets: 0,
    assemblySteps: [],
    boardName: options?.boardName ?? 'Custom PCB',
    editorMode: 'manual',
    fabSpec,
    netWidthOverridesMm: {},
    netCurrentAmps: {},
    cornerRadiusMm: PCB_DEFAULT_CORNER_RADIUS_MM,
    mountingHolesEnabled: true,
  });
}

/** Build a preview/template footprint from catalogId (without mutating any document) */
export function buildPreviewFootprintFromCatalog(
  catalogId: string,
  designator = 'U1',
  valueOverride?: string
): PcbFootprint | null {
  if (catalogId === PCB_SPECIAL_PWR_HEADER_ID) {
    return createPowerHeaderFootprint({
      id: `fp_preview_pwr`,
      designator,
      value: valueOverride ?? '+5V DC',
      partNumber: 'KF301-2P',
      posPinName: '+V',
      negPinName: 'GND',
      posNetId: 'VCC',
      negNetId: 'GND',
      isAc: false,
    });
  }
  if (catalogId === PCB_SPECIAL_AC_HEADER_ID) {
    return createPowerHeaderFootprint({
      id: `fp_preview_ac`,
      designator,
      value: valueOverride ?? '12V AC',
      partNumber: 'KF301-2P',
      posPinName: 'AC_L',
      negPinName: 'AC_N',
      posNetId: 'AC_L',
      negNetId: 'AC_N',
      isAc: true,
    });
  }

  const dev = getCatalogDevice(catalogId);
  if (!dev || !isPcbEligibleComponent(catalogId)) return null;

  const fakeComp: PlacedComponent = {
    id: `preview_${catalogId}`,
    catalogId,
    designator,
    value: valueOverride ?? dev.defaultValue,
    rotationDeg: 0,
    pins: [],
  };
  return createPcbFootprintFromComponent(fakeComp, new Map());
}

function clampFootprintCenterToBoard(
  fp: PcbFootprint,
  xMm: number,
  yMm: number,
  rotationDeg: 0 | 90 | 180 | 270,
  boardW: number,
  boardH: number,
  edgeClearanceMm: number
): { xMm: number; yMm: number } {
  const rotated = rotationDeg === 90 || rotationDeg === 270;
  const halfW = (rotated ? fp.heightMm : fp.widthMm) / 2 + edgeClearanceMm;
  const halfH = (rotated ? fp.widthMm : fp.heightMm) / 2 + edgeClearanceMm;
  const clampedX = Math.max(halfW, Math.min(boardW - halfW, snapMmToGrid(xMm, PCB_GRID_MM)));
  const clampedY = Math.max(halfH, Math.min(boardH - halfH, snapMmToGrid(yMm, PCB_GRID_MM)));
  return {
    xMm: roundMm(clampedX),
    yMm: roundMm(clampedY),
  };
}

/** Add a real commercial footprint from catalogId onto the PCB at (xMm, yMm, rot) */
export function addFootprintFromCatalog(
  doc: PcbBoardDocument,
  catalogId: string,
  xMm: number,
  yMm: number,
  rotationDeg: 0 | 90 | 180 | 270 = 0,
  options?: { designator?: string; value?: string }
): { doc: PcbBoardDocument; addedId: string | null } {
  const designator = options?.designator ?? allocateNextDesignator(doc.footprints, catalogId);
  const uid = `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const fab = getPcbFabSpec(doc);

  let fp: PcbFootprint | null = null;
  if (catalogId === PCB_SPECIAL_PWR_HEADER_ID) {
    fp = createPowerHeaderFootprint({
      id: `fp_${uid}`,
      designator,
      value: options?.value ?? '+5V DC',
      partNumber: 'KF301-2P',
      posPinName: '+V',
      negPinName: 'GND',
      posNetId: 'VCC',
      negNetId: doc.gndNetId ?? 'GND',
      isAc: false,
    });
  } else if (catalogId === PCB_SPECIAL_AC_HEADER_ID) {
    fp = createPowerHeaderFootprint({
      id: `fp_${uid}`,
      designator,
      value: options?.value ?? '12V AC',
      partNumber: 'KF301-2P',
      posPinName: 'AC_L',
      negPinName: 'AC_N',
      posNetId: 'AC_L',
      negNetId: 'AC_N',
      isAc: true,
    });
  } else {
    const dev = getCatalogDevice(catalogId);
    if (!dev || !isPcbEligibleComponent(catalogId)) {
      return { doc, addedId: null };
    }
    const fakeComp: PlacedComponent = {
      id: uid,
      catalogId,
      designator,
      value: options?.value ?? dev.defaultValue,
      rotationDeg,
      pins: [],
    };
    fp = createPcbFootprintFromComponent(fakeComp, new Map());
  }

  if (!fp) return { doc, addedId: null };

  const clamped = clampFootprintCenterToBoard(
    fp,
    xMm,
    yMm,
    rotationDeg,
    doc.widthMm,
    doc.heightMm,
    fab.edgeClearanceMm
  );

  const placedFp: PcbFootprint = {
    ...fp,
    xMm: clamped.xMm,
    yMm: clamped.yMm,
    rotationDeg,
  };

  const nextDoc = finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: [...doc.footprints, placedFp],
  });

  return { doc: nextDoc, addedId: placedFp.id };
}

/** Remove trace segments directly terminating on a footprint's pads & prune orphaned vias */
function ripUpCopperAttachedToFootprint(
  traces: readonly PcbTraceSegment[],
  vias: readonly PcbVia[],
  fp: PcbFootprint
): { traces: PcbTraceSegment[]; vias: PcbVia[] } {
  const padCoords = fp.pads.map((p) => ({
    netId: p.netId,
    pos: getPcbPadWorldMm(fp, p),
  }));

  const touchesPad = (x: number, y: number, netId: string): boolean => {
    for (const pc of padCoords) {
      if (pc.netId && pc.netId !== netId) continue;
      if (Math.hypot(x - pc.pos.x, y - pc.pos.y) <= 0.45) return true;
    }
    return false;
  };

  const keptTraces = traces.filter(
    (tr) => !touchesPad(tr.x1, tr.y1, tr.netId) && !touchesPad(tr.x2, tr.y2, tr.netId)
  );

  // Prune any vias that no longer connect both F.Cu and B.Cu traces
  const keptVias = pruneOrphanVias(keptTraces, vias);
  return { traces: keptTraces, vias: keptVias };
}

function pruneOrphanVias(
  traces: readonly PcbTraceSegment[],
  vias: readonly PcbVia[]
): PcbVia[] {
  return vias.filter((via) => {
    let hasTop = false;
    let hasBot = false;
    for (const tr of traces) {
      if (tr.netId !== via.netId) continue;
      const d1 = Math.hypot(tr.x1 - via.xMm, tr.y1 - via.yMm);
      const d2 = Math.hypot(tr.x2 - via.xMm, tr.y2 - via.yMm);
      if (d1 <= 0.35 || d2 <= 0.35) {
        if (tr.layer === 'F.Cu') hasTop = true;
        else hasBot = true;
      }
      if (hasTop && hasBot) return true;
    }
    return false;
  });
}

/** Move a footprint with body-safe clamping and automatic rip-up of stale copper attached to its old pads */
export function movePcbFootprintWithRipup(
  doc: PcbBoardDocument,
  footprintId: string,
  newXMm: number,
  newYMm: number,
  ripupConnected = true
): PcbBoardDocument {
  const target = doc.footprints.find((f) => f.id === footprintId);
  if (!target) return doc;

  const fab = getPcbFabSpec(doc);
  const clamped = clampFootprintCenterToBoard(
    target,
    newXMm,
    newYMm,
    target.rotationDeg,
    doc.widthMm,
    doc.heightMm,
    fab.edgeClearanceMm
  );
  if (Math.abs(clamped.xMm - target.xMm) < 1e-4 && Math.abs(clamped.yMm - target.yMm) < 1e-4) {
    return doc;
  }

  const copper = ripupConnected
    ? ripUpCopperAttachedToFootprint(doc.traces, doc.vias, target)
    : { traces: doc.traces, vias: doc.vias };

  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: doc.footprints.map((f) =>
      f.id === footprintId ? { ...f, xMm: clamped.xMm, yMm: clamped.yMm } : f
    ),
    traces: copper.traces,
    vias: copper.vias,
  });
}

/** Rotate a footprint 90° CW or CCW with automatic rip-up of stale copper */
export function rotatePcbFootprintDir(
  doc: PcbBoardDocument,
  footprintId: string,
  dir: 'cw' | 'ccw' = 'cw',
  ripupConnected = true
): PcbBoardDocument {
  const target = doc.footprints.find((f) => f.id === footprintId);
  if (!target) return doc;

  const delta = dir === 'cw' ? 90 : 270;
  const nextRot = (((target.rotationDeg + delta) % 360) as 0 | 90 | 180 | 270);
  const fab = getPcbFabSpec(doc);
  const clamped = clampFootprintCenterToBoard(
    target,
    target.xMm,
    target.yMm,
    nextRot,
    doc.widthMm,
    doc.heightMm,
    fab.edgeClearanceMm
  );

  const copper = ripupConnected
    ? ripUpCopperAttachedToFootprint(doc.traces, doc.vias, target)
    : { traces: doc.traces, vias: doc.vias };

  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: doc.footprints.map((f) =>
      f.id === footprintId
        ? { ...f, rotationDeg: nextRot, xMm: clamped.xMm, yMm: clamped.yMm }
        : f
    ),
    traces: copper.traces,
    vias: copper.vias,
  });
}

/** Delete a footprint and rip up copper segments attached to its pads */
export function deletePcbFootprint(doc: PcbBoardDocument, footprintId: string): PcbBoardDocument {
  const target = doc.footprints.find((f) => f.id === footprintId);
  if (!target) return doc;
  const copper = ripUpCopperAttachedToFootprint(doc.traces, doc.vias, target);
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: doc.footprints.filter((f) => f.id !== footprintId),
    traces: copper.traces,
    vias: copper.vias,
  });
}

/** Delete a single copper trace segment (or entire logical meander/curved shape group) and prune orphaned vias */
export function deletePcbTrace(doc: PcbBoardDocument, traceId: string): PcbBoardDocument {
  const target = doc.traces.find((t) => t.id === traceId);
  if (!target) return doc;
  const grp = target.shapeGroupId;
  const nextTraces = grp
    ? doc.traces.filter((t) => t.shapeGroupId !== grp)
    : doc.traces.filter((t) => t.id !== traceId);
  if (nextTraces.length === doc.traces.length) return doc;
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    traces: nextTraces,
    vias: pruneOrphanVias(nextTraces, doc.vias),
  });
}

/** Delete all copper traces & vias belonging to a given net */
export function deletePcbNetTraces(doc: PcbBoardDocument, netId: string): PcbBoardDocument {
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    traces: doc.traces.filter((t) => t.netId !== netId),
    vias: doc.vias.filter((v) => v.netId !== netId),
  });
}

/** Delete a single via */
export function deletePcbVia(doc: PcbBoardDocument, viaId: string): PcbBoardDocument {
  const nextVias = doc.vias.filter((v) => v.id !== viaId);
  if (nextVias.length === doc.vias.length) return doc;
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    vias: nextVias,
  });
}

/** Place a standalone plated through-hole via snapped to 1.27 mm grid */
export function addStandalonePcbVia(
  doc: PcbBoardDocument,
  xMm: number,
  yMm: number,
  netId?: string | null,
  diameterMm = PCB_VIA_DIAMETER_MM,
  drillMm = PCB_VIA_DRILL_MM
): PcbBoardDocument {
  const fab = getPcbFabSpec(doc);
  const sx = roundMm(
    Math.max(fab.edgeClearanceMm, Math.min(doc.widthMm - fab.edgeClearanceMm, snapMmToGrid(xMm, PCB_GRID_MM)))
  );
  const sy = roundMm(
    Math.max(fab.edgeClearanceMm, Math.min(doc.heightMm - fab.edgeClearanceMm, snapMmToGrid(yMm, PCB_GRID_MM)))
  );

  // If netId wasn't explicitly specified, infer from any trace passing near (sx, sy)
  let resolvedNet = netId?.trim() || '';
  if (!resolvedNet) {
    for (const tr of doc.traces) {
      if (
        Math.hypot(tr.x1 - sx, tr.y1 - sy) <= 0.8 ||
        Math.hypot(tr.x2 - sx, tr.y2 - sy) <= 0.8
      ) {
        resolvedNet = tr.netId;
        break;
      }
    }
  }
  if (!resolvedNet) {
    resolvedNet = doc.gndNetId ?? 'GND';
  }

  const via: PcbVia = {
    id: `via_man_${Date.now().toString(36)}_${doc.vias.length + 1}`,
    netId: resolvedNet,
    xMm: sx,
    yMm: sy,
    diameterMm: roundMm(Math.max(0.6, diameterMm)),
    drillMm: roundMm(Math.max(fab.minDrillMm, drillMm)),
  };

  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    vias: [...doc.vias, via],
  });
}

/** Update trace width of a single trace segment (or its logical shape group / whole net) */
export function updatePcbTraceWidth(
  doc: PcbBoardDocument,
  traceId: string,
  widthMm: number,
  applyToWholeNet = false
): PcbBoardDocument {
  const target = doc.traces.find((t) => t.id === traceId);
  if (!target) return doc;
  const fab = getPcbFabSpec(doc);
  const clampedW = roundMm(Math.max(fab.minTraceWidthMm, Math.min(4.0, widthMm)));
  const grp = target.shapeGroupId;
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    traces: doc.traces.map((t) => {
      const match = applyToWholeNet
        ? t.netId === target.netId
        : grp
          ? t.shapeGroupId === grp
          : t.id === traceId;
      return match ? { ...t, widthMm: clampedW } : t;
    }),
    netWidthOverridesMm: applyToWholeNet
      ? { ...(doc.netWidthOverridesMm ?? {}), [target.netId]: clampedW }
      : doc.netWidthOverridesMm,
  });
}

/** Set a per-net copper trace width override (mm) and update existing traces on that net */
export function setPcbNetWidthOverride(
  doc: PcbBoardDocument,
  netId: string,
  widthMm: number
): PcbBoardDocument {
  const fab = getPcbFabSpec(doc);
  const clampedW = roundMm(Math.max(fab.minTraceWidthMm, Math.min(4.0, widthMm)));
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    netWidthOverridesMm: { ...(doc.netWidthOverridesMm ?? {}), [netId]: clampedW },
    traces: doc.traces.map((t) => (t.netId === netId ? { ...t, widthMm: clampedW } : t)),
  });
}

/** Set expected current (A) on a net for IPC-2221 live DRC checking */
export function setPcbNetCurrentAmps(
  doc: PcbBoardDocument,
  netId: string,
  currentAmps: number
): PcbBoardDocument {
  const nextMap = { ...(doc.netCurrentAmps ?? {}) };
  if (!Number.isFinite(currentAmps) || currentAmps <= 0) {
    delete nextMap[netId];
  } else {
    nextMap[netId] = Math.round(currentAmps * 1000) / 1000;
  }
  return finalizePcbDocument({
    ...doc,
    netCurrentAmps: nextMap,
  });
}

/** Assign or clear a pad's net directly */
export function assignPcbPadNet(
  doc: PcbBoardDocument,
  footprintId: string,
  padId: string,
  netId: string | null
): PcbBoardDocument {
  const cleaned = netId && netId.trim().length > 0 ? netId.trim() : null;
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: doc.footprints.map((fp) =>
      fp.id === footprintId
        ? {
            ...fp,
            pads: fp.pads.map((p) => (p.id === padId ? { ...p, netId: cleaned } : p)),
          }
        : fp
    ),
  });
}

/** Rename a net across all footprints, traces, vias, and net rule maps */
export function renamePcbNet(
  doc: PcbBoardDocument,
  oldNetId: string,
  newNetId: string
): PcbBoardDocument {
  const cleanNew = newNetId.trim();
  if (!cleanNew || cleanNew === oldNetId) return doc;
  const nextWidths = { ...(doc.netWidthOverridesMm ?? {}) };
  if (oldNetId in nextWidths) {
    nextWidths[cleanNew] = nextWidths[oldNetId];
    delete nextWidths[oldNetId];
  }
  const nextCurrents = { ...(doc.netCurrentAmps ?? {}) };
  if (oldNetId in nextCurrents) {
    nextCurrents[cleanNew] = nextCurrents[oldNetId];
    delete nextCurrents[oldNetId];
  }
  const nextGnd = doc.gndNetId === oldNetId ? cleanNew : doc.gndNetId;
  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    gndNetId: nextGnd,
    footprints: doc.footprints.map((fp) => ({
      ...fp,
      pads: fp.pads.map((p) => (p.netId === oldNetId ? { ...p, netId: cleanNew } : p)),
    })),
    traces: doc.traces.map((t) =>
      t.netId === oldNetId
        ? { ...t, netId: cleanNew, isPowerNet: isPowerNetId(cleanNew, nextGnd) }
        : t
    ),
    vias: doc.vias.map((v) => (v.netId === oldNetId ? { ...v, netId: cleanNew } : v)),
    netWidthOverridesMm: nextWidths,
    netCurrentAmps: nextCurrents,
  });
}

/**
 * Commit a manually drawn route (potentially multi-layer with vias) between pads.
 * On blank/manual boards where pads start with `netId === null`, automatically creates or
 * propagates the net name (`N$1`, `N$2`, ...) so users can design circuits directly on a blank PCB!
 */
export function commitManualPcbRouteWithNetAutoAssign(
  doc: PcbBoardDocument,
  options: {
    startPad?: { footprintId: string; padId: string } | null;
    endPad?: { footprintId: string; padId: string } | null;
    explicitNetId?: string | null;
    segments: Array<{
      layer: PcbLayer;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      shapeMode?: PcbTraceShapeMode;
      meanderSpec?: PcbMeanderSpec;
      shapeGroupId?: string;
      baseEndpoints?: [[number, number], [number, number]];
    }>;
    vias?: Array<{ xMm: number; yMm: number }>;
    widthMm?: number;
    shapeMode?: PcbTraceShapeMode;
    meanderSpec?: PcbMeanderSpec;
  }
): {
  doc: PcbBoardDocument;
  assignedNetId: string | null;
  blockedReasonFa?: string;
  blockedReasonEn?: string;
} {
  if (options.segments.length === 0) {
    return { doc, assignedNetId: null };
  }

  const findPad = (ref?: { footprintId: string; padId: string } | null) => {
    if (!ref) return null;
    const fp = doc.footprints.find((f) => f.id === ref.footprintId);
    if (!fp) return null;
    const pad = fp.pads.find((p) => p.id === ref.padId);
    return pad ? { fp, pad } : null;
  };

  const sHit = findPad(options.startPad);
  const eHit = findPad(options.endPad);
  const sNet = sHit?.pad.netId ?? null;
  const eNet = eHit?.pad.netId ?? null;

  if (sNet && eNet && sNet !== eNet) {
    return {
      doc,
      assignedNetId: null,
      blockedReasonFa: `خطای اتصال کوتاه: پد مبدأ (${sNet}) و پد مقصد (${eNet}) به دو نت متفاوت تعلق دارند.`,
      blockedReasonEn: `Short-circuit blocked: start pad (${sNet}) and end pad (${eNet}) belong to different nets.`,
    };
  }

  const resolvedNet =
    sNet ?? eNet ?? (options.explicitNetId?.trim() || null) ?? allocateNextAutoNetName(doc);

  let nextFootprints = doc.footprints;
  if ((sHit && !sNet) || (eHit && !eNet)) {
    nextFootprints = doc.footprints.map((fp) => {
      const needS = sHit && !sNet && fp.id === sHit.fp.id;
      const needE = eHit && !eNet && fp.id === eHit.fp.id;
      if (!needS && !needE) return fp;
      return {
        ...fp,
        pads: fp.pads.map((p) => {
          if (needS && p.id === sHit.pad.id) return { ...p, netId: resolvedNet };
          if (needE && p.id === eHit.pad.id) return { ...p, netId: resolvedNet };
          return p;
        }),
      };
    });
  }

  const isPower = isPowerNetId(resolvedNet, doc.gndNetId);
  const fab = getPcbFabSpec(doc);
  const fallbackWidth =
    doc.netWidthOverridesMm?.[resolvedNet] ??
    (isPower ? PCB_POWER_TRACE_MM : PCB_SIGNAL_TRACE_MM);
  const resolvedWidth = roundMm(
    Math.max(fab.minTraceWidthMm, Math.min(4.0, options.widthMm ?? fallbackWidth))
  );

  const stamp = Date.now().toString(36);
  const defaultShapeGroupId =
    options.shapeMode === 'meander' || options.shapeMode === 'curved'
      ? `grp_${stamp}_${doc.traces.length}`
      : undefined;
  const filteredSegs = options.segments.filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 0.03);
  const fallbackBaseEndpoints: [[number, number], [number, number]] | undefined =
    defaultShapeGroupId && filteredSegs.length > 0
      ? [
          [roundMm(filteredSegs[0].x1), roundMm(filteredSegs[0].y1)],
          [
            roundMm(filteredSegs[filteredSegs.length - 1].x2),
            roundMm(filteredSegs[filteredSegs.length - 1].y2),
          ],
        ]
      : undefined;

  const newTraces: PcbTraceSegment[] = filteredSegs.map((s, idx) => ({
    id: `tr_man_${stamp}_${idx}_${doc.traces.length + idx}`,
    netId: resolvedNet,
    layer: s.layer,
    widthMm: resolvedWidth,
    x1: roundMm(s.x1),
    y1: roundMm(s.y1),
    x2: roundMm(s.x2),
    y2: roundMm(s.y2),
    isPowerNet: isPower,
    ...(s.shapeMode ?? options.shapeMode ? { shapeMode: s.shapeMode ?? options.shapeMode } : {}),
    ...(s.meanderSpec ?? options.meanderSpec
      ? { meanderSpec: s.meanderSpec ?? options.meanderSpec }
      : {}),
    ...(s.shapeGroupId ?? defaultShapeGroupId
      ? { shapeGroupId: s.shapeGroupId ?? defaultShapeGroupId }
      : {}),
    ...(s.baseEndpoints ?? fallbackBaseEndpoints
      ? { baseEndpoints: s.baseEndpoints ?? fallbackBaseEndpoints }
      : {}),
  }));

  const newVias: PcbVia[] = (options.vias ?? []).map((v, idx) => ({
    id: `via_man_${stamp}_${idx}_${doc.vias.length + idx}`,
    netId: resolvedNet,
    xMm: roundMm(v.xMm),
    yMm: roundMm(v.yMm),
    diameterMm: PCB_VIA_DIAMETER_MM,
    drillMm: Math.max(fab.minDrillMm, PCB_VIA_DRILL_MM),
  }));

  const nextDoc = finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    footprints: nextFootprints,
    traces: [...doc.traces, ...newTraces],
    vias: [...doc.vias, ...newVias],
  });

  return { doc: nextDoc, assignedNetId: resolvedNet };
}

/** Resize the PCB outline (mm), updating corner M3 mounting holes & keeping footprints safely inside */
export function resizePcbBoard(
  doc: PcbBoardDocument,
  widthMm: number,
  heightMm: number
): PcbBoardDocument {
  const fab = getPcbFabSpec(doc);
  const w = roundMm(Math.max(PCB_MIN_WIDTH_MM, Math.min(260, widthMm)));
  const h = roundMm(Math.max(PCB_MIN_HEIGHT_MM, Math.min(200, heightMm)));

  const footprints = doc.footprints.map((fp) => {
    const clamped = clampFootprintCenterToBoard(
      fp,
      fp.xMm,
      fp.yMm,
      fp.rotationDeg,
      w,
      h,
      fab.edgeClearanceMm
    );
    return { ...fp, xMm: clamped.xMm, yMm: clamped.yMm };
  });

  return finalizePcbDocument({
    ...doc,
    widthMm: w,
    heightMm: h,
    mountingHolesMm:
      doc.mountingHolesEnabled === false ? [] : makeDefaultMountingHoles(w, h),
    footprints,
  });
}

/** Update commercial manufacturing spec, board thickness, soldermask, GND pour, corner radius, or mounting holes */
export function updatePcbFabSpec(
  doc: PcbBoardDocument,
  patch: {
    fabSpec?: Partial<PcbFabSpec>;
    thicknessMm?: number;
    soldermask?: PcbSoldermaskColor;
    showGndPour?: boolean;
    boardName?: string;
    cornerRadiusMm?: number;
    mountingHolesEnabled?: boolean;
  }
): PcbBoardDocument {
  const curFab = getPcbFabSpec(doc);
  let nextFab: PcbFabSpec = {
    ...curFab,
    ...(patch.fabSpec ?? {}),
    layerCount: 2,
  };

  // When fabPreset changes without explicit rule overrides, populate its factory rule defaults
  if (patch.fabSpec?.fabPreset && patch.fabSpec.fabPreset !== curFab.fabPreset) {
    const preset = PCB_FAB_PRESETS[patch.fabSpec.fabPreset];
    nextFab = {
      ...nextFab,
      minTraceWidthMm: patch.fabSpec.minTraceWidthMm ?? preset.minTraceWidthMm,
      minClearanceMm: patch.fabSpec.minClearanceMm ?? preset.minClearanceMm,
      minDrillMm: patch.fabSpec.minDrillMm ?? preset.minDrillMm,
      edgeClearanceMm: patch.fabSpec.edgeClearanceMm ?? preset.edgeClearanceMm,
    };
  }

  const nextMountingEnabled =
    patch.mountingHolesEnabled !== undefined
      ? patch.mountingHolesEnabled
      : doc.mountingHolesEnabled ?? doc.mountingHolesMm.length > 0;
  const nextMountingHoles = nextMountingEnabled
    ? doc.mountingHolesMm.length > 0
      ? doc.mountingHolesMm
      : makeDefaultMountingHoles(doc.widthMm, doc.heightMm)
    : [];
  const nextCornerRadius =
    patch.cornerRadiusMm !== undefined
      ? getPcbCornerRadiusMm({
          widthMm: doc.widthMm,
          heightMm: doc.heightMm,
          cornerRadiusMm: patch.cornerRadiusMm,
        })
      : doc.cornerRadiusMm;

  return finalizePcbDocument({
    ...doc,
    fabSpec: nextFab,
    thicknessMm: patch.thicknessMm ?? doc.thicknessMm,
    soldermask: patch.soldermask ?? doc.soldermask,
    showGndPour: patch.showGndPour ?? doc.showGndPour,
    boardName: patch.boardName ?? doc.boardName,
    cornerRadiusMm: nextCornerRadius,
    mountingHolesEnabled: nextMountingEnabled,
    mountingHolesMm: nextMountingHoles,
  });
}

/** Flip a copper trace segment (or its entire logical meander/curved group) between Top (F.Cu) and Bottom (B.Cu) */
export function flipPcbTraceLayer(doc: PcbBoardDocument, traceId: string): PcbBoardDocument {
  const target = doc.traces.find((tr) => tr.id === traceId);
  if (!target) return doc;
  const nextLayer: PcbLayer = target.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu';
  const grp = target.shapeGroupId;
  return finalizePcbDocument({
    ...doc,
    traces: doc.traces.map((tr) => {
      const match = grp ? tr.shapeGroupId === grp : tr.id === traceId;
      return match ? { ...tr, layer: nextLayer } : tr;
    }),
  });
}

/**
 * Convert an existing copper trace segment (or re-tune an existing meander group in place)
 * into a DRC-safe Serpentine / Meander polyline with live length matching!
 */
export function convertPcbTraceToMeander(
  doc: PcbBoardDocument,
  traceId: string,
  specPatch: Partial<PcbMeanderSpec>,
  targetLengthMm?: number
): {
  doc: PcbBoardDocument;
  traceId: string;
  groupId: string;
  totalLengthMm: number;
  addedLengthMm: number;
  spec: PcbMeanderSpec;
} {
  const target = doc.traces.find((tr) => tr.id === traceId);
  if (!target) {
    return {
      doc,
      traceId,
      groupId: '',
      totalLengthMm: 0,
      addedLengthMm: 0,
      spec: { ...DEFAULT_MEANDER_SPEC, ...specPatch },
    };
  }

  const fab = getPcbFabSpec(doc);
  const existingGroupId = target.shapeGroupId;
  const groupSegs = existingGroupId
    ? doc.traces.filter((t) => t.shapeGroupId === existingGroupId)
    : [target];

  const baseEndpoints: [[number, number], [number, number]] = target.baseEndpoints ?? [
    [groupSegs[0].x1, groupSegs[0].y1],
    [groupSegs[groupSegs.length - 1].x2, groupSegs[groupSegs.length - 1].y2],
  ];
  const start = { x: baseEndpoints[0][0], y: baseEndpoints[0][1] };
  const end = { x: baseEndpoints[1][0], y: baseEndpoints[1][1] };
  const mergedSpec: Partial<PcbMeanderSpec> = {
    ...(target.meanderSpec ?? DEFAULT_MEANDER_SPEC),
    ...specPatch,
  };

  const generated =
    targetLengthMm !== undefined && Number.isFinite(targetLengthMm) && targetLengthMm > 0
      ? solveMeanderForTargetLength(
          start,
          end,
          mergedSpec,
          targetLengthMm,
          target.widthMm,
          fab.minClearanceMm
        )
      : generateMeanderPolyline(start, end, mergedSpec, target.widthMm, fab.minClearanceMm);

  const stamp = Date.now().toString(36);
  const groupId = existingGroupId ?? `mnd_${stamp}_${doc.traces.length}`;
  const replacementSegs: PcbTraceSegment[] = [];
  for (let i = 0; i < generated.points.length - 1; i++) {
    const a = generated.points[i];
    const b = generated.points[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.015) continue;
    replacementSegs.push({
      id: `tr_mnd_${stamp}_${i}_${doc.traces.length + i}`,
      netId: target.netId,
      layer: target.layer,
      widthMm: target.widthMm,
      x1: roundMm(a.x),
      y1: roundMm(a.y),
      x2: roundMm(b.x),
      y2: roundMm(b.y),
      isPowerNet: target.isPowerNet,
      ...(target.conductorMaterial ? { conductorMaterial: target.conductorMaterial } : {}),
      ...(target.copperOzOverride ? { copperOzOverride: target.copperOzOverride } : {}),
      shapeMode: 'meander',
      meanderSpec: generated.spec,
      shapeGroupId: groupId,
      baseEndpoints,
    });
  }

  if (replacementSegs.length === 0) {
    return {
      doc,
      traceId,
      groupId,
      totalLengthMm: generated.totalLengthMm,
      addedLengthMm: generated.addedLengthMm,
      spec: generated.spec,
    };
  }

  const removeSet = new Set(groupSegs.map((s) => s.id));
  const insertAt = doc.traces.findIndex((t) => removeSet.has(t.id));
  const kept = doc.traces.filter((t) => !removeSet.has(t.id));
  const nextTraces = [
    ...kept.slice(0, Math.max(0, insertAt)),
    ...replacementSegs,
    ...kept.slice(Math.max(0, insertAt)),
  ];

  const nextDoc = finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    traces: nextTraces,
  });

  return {
    doc: nextDoc,
    traceId: replacementSegs[0].id,
    groupId,
    totalLengthMm: generated.totalLengthMm,
    addedLengthMm: generated.addedLengthMm,
    spec: generated.spec,
  };
}

/** Revert a meander/curved trace group back to a single clean straight copper segment */
export function straightenPcbTraceGroup(
  doc: PcbBoardDocument,
  traceId: string
): { doc: PcbBoardDocument; traceId: string } {
  const target = doc.traces.find((tr) => tr.id === traceId);
  if (!target) return { doc, traceId };
  const grp = target.shapeGroupId;
  const groupSegs = grp ? doc.traces.filter((t) => t.shapeGroupId === grp) : [target];
  const baseEndpoints: [[number, number], [number, number]] = target.baseEndpoints ?? [
    [groupSegs[0].x1, groupSegs[0].y1],
    [groupSegs[groupSegs.length - 1].x2, groupSegs[groupSegs.length - 1].y2],
  ];

  const straightSeg: PcbTraceSegment = {
    id: `tr_str_${Date.now().toString(36)}_${doc.traces.length}`,
    netId: target.netId,
    layer: target.layer,
    widthMm: target.widthMm,
    x1: roundMm(baseEndpoints[0][0]),
    y1: roundMm(baseEndpoints[0][1]),
    x2: roundMm(baseEndpoints[1][0]),
    y2: roundMm(baseEndpoints[1][1]),
    isPowerNet: target.isPowerNet,
    ...(target.conductorMaterial ? { conductorMaterial: target.conductorMaterial } : {}),
    ...(target.copperOzOverride ? { copperOzOverride: target.copperOzOverride } : {}),
    shapeMode: 'miter45',
  };

  const removeSet = new Set(groupSegs.map((s) => s.id));
  const insertAt = doc.traces.findIndex((t) => removeSet.has(t.id));
  const kept = doc.traces.filter((t) => !removeSet.has(t.id));
  const nextTraces = [
    ...kept.slice(0, Math.max(0, insertAt)),
    straightSeg,
    ...kept.slice(Math.max(0, insertAt)),
  ];

  return {
    doc: finalizePcbDocument({
      ...doc,
      editorMode: 'manual',
      traces: nextTraces,
    }),
    traceId: straightSeg.id,
  };
}

/**
 * Fast synchronous live collision check during 2D footprint drag or ghost part placement.
 * Detects courtyard overlaps, board edge violations, and corner M3 mounting-hole collisions.
 */
export function checkFootprintLiveDragCollision(
  doc: PcbBoardDocument,
  candidateFp: PcbFootprint,
  candXMm: number,
  candYMm: number,
  candRot: 0 | 90 | 180 | 270,
  excludeFootprintId?: string | null
): { hasConflict: boolean; reasonFa?: string; reasonEn?: string } {
  const fab = getPcbFabSpec(doc);
  const probe: PcbFootprint = {
    ...candidateFp,
    xMm: candXMm,
    yMm: candYMm,
    rotationDeg: candRot,
  };
  const body = getPcbFootprintBoundsMm(probe, false);
  const court = getPcbFootprintBoundsMm(probe, true);

  if (
    body.minX < fab.edgeClearanceMm - 0.05 ||
    body.minY < fab.edgeClearanceMm - 0.05 ||
    body.maxX > doc.widthMm - fab.edgeClearanceMm + 0.05 ||
    body.maxY > doc.heightMm - fab.edgeClearanceMm + 0.05
  ) {
    return {
      hasConflict: true,
      reasonFa: `حاشیه لبه برد (< ${fab.edgeClearanceMm} mm)`,
      reasonEn: `Board edge clearance (< ${fab.edgeClearanceMm} mm)`,
    };
  }

  for (const hole of doc.mountingHolesMm) {
    const keepout = hole.drillMm / 2 + 1.0;
    const cx = Math.max(body.minX, Math.min(hole.x, body.maxX));
    const cy = Math.max(body.minY, Math.min(hole.y, body.maxY));
    if (Math.hypot(hole.x - cx, hole.y - cy) < keepout) {
      return {
        hasConflict: true,
        reasonFa: 'برخورد با سوراخ پیچ M3 گوشه برد',
        reasonEn: 'Collision with corner M3 mounting hole',
      };
    }
  }

  for (const other of doc.footprints) {
    if (excludeFootprintId && other.id === excludeFootprintId) continue;
    const oc = getPcbFootprintBoundsMm(other, true);
    if (
      court.minX < oc.maxX - 0.12 &&
      court.maxX > oc.minX + 0.12 &&
      court.minY < oc.maxY - 0.12 &&
      court.maxY > oc.minY + 0.12
    ) {
      return {
        hasConflict: true,
        reasonFa: `تداخل حریم فیزیکی با ${other.designator}`,
        reasonEn: `Courtyard overlap with ${other.designator}`,
      };
    }
  }

  return { hasConflict: false };
}

export interface PcbTraceDatasheetPatch {
  conductorMaterial?: ConductorMaterialId;
  copperOzOverride?: 0.5 | 1 | 2;
  layer?: PcbLayer;
  widthMm?: number;
  customLengthMm?: number | null;
}

/**
 * Update physical trace datasheet parameters (material, copper oz, layer, width, custom length)
 * on either a single PCB trace segment (`scope: 'segment'`) or every trace in that net (`scope: 'net'`).
 */
export function updatePcbTraceDatasheet(
  doc: PcbBoardDocument,
  traceId: string,
  patch: PcbTraceDatasheetPatch,
  scope: 'segment' | 'net' = 'segment'
): PcbBoardDocument {
  const target = doc.traces.find((t) => t.id === traceId);
  if (!target) return doc;
  const fab = getPcbFabSpec(doc);
  const clampedWidth =
    patch.widthMm !== undefined && Number.isFinite(patch.widthMm)
      ? roundMm(Math.max(0.1, Math.min(10.0, patch.widthMm)))
      : undefined;

  const grp = target.shapeGroupId;
  const nextTraces: PcbTraceSegment[] = doc.traces.map((t) => {
    const match =
      scope === 'net'
        ? t.netId === target.netId
        : grp
          ? t.shapeGroupId === grp
          : t.id === traceId;
    if (!match) return t;
    const next: PcbTraceSegment = {
      ...t,
      ...(patch.conductorMaterial !== undefined ? { conductorMaterial: patch.conductorMaterial } : {}),
      ...(patch.copperOzOverride !== undefined ? { copperOzOverride: patch.copperOzOverride } : {}),
      ...(patch.layer !== undefined ? { layer: patch.layer } : {}),
      ...(clampedWidth !== undefined ? { widthMm: clampedWidth } : {}),
      ...(patch.customLengthMm !== undefined
        ? {
            customLengthMm:
              patch.customLengthMm === null || !Number.isFinite(patch.customLengthMm) || patch.customLengthMm <= 0
                ? null
                : roundMm(patch.customLengthMm),
          }
        : {}),
    };
    return next;
  });

  const nextOverrides = { ...(doc.netWidthOverridesMm ?? {}) };
  if (scope === 'net' && clampedWidth !== undefined) {
    nextOverrides[target.netId] = Math.max(fab.minTraceWidthMm, clampedWidth);
  }

  return finalizePcbDocument({
    ...doc,
    editorMode: 'manual',
    traces: nextTraces,
    netWidthOverridesMm: nextOverrides,
  });
}
