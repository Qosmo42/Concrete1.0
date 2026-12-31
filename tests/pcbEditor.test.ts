/**
 * CircuitLoft — Phase 50 Commercial PCB Auto-Placement Grouping,
 * Manual Blank-Board Editor, Real Fab Stackup & IPC-2221 Test Suite
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  addFootprintFromCatalog,
  addStandalonePcbVia,
  buildPcbFromWorkbench,
  calculateIpc2221MaxCurrentA,
  calculateIpc2221TraceWidthMm,
  checkFootprintLiveDragCollision,
  commitManualPcbRouteWithNetAutoAssign,
  compileNetlist,
  createBlankPcbBoard,
  deletePcbFootprint,
  deletePcbNetTraces,
  deletePcbTrace,
  deletePcbVia,
  getLabById,
  getPcbFabSpec,
  getPcbPadWorldMm,
  listPcbLibraryParts,
  materializeLabPreset,
  movePcbFootprintWithRipup,
  resizePcbBoard,
  rotatePcbFootprintDir,
  runPcbDrc,
  setPcbNetCurrentAmps,
  setPcbNetWidthOverride,
  updatePcbFabSpec,
  updatePcbTraceWidth,
  type PcbBoardDocument,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

function buildLabPcb(labId: string): PcbBoardDocument {
  const lab = getLabById(labId);
  expect(lab, `Lab ${labId} must exist`).toBeDefined();
  const snap = materializeLabPreset(lab!.id, lab!.buildPreset());
  const netlist = compileNetlist({
    modules: snap.modules,
    components: snap.components,
    wires: snap.wires,
    instruments: snap.instruments,
    rigol: snap.rigol,
  });
  return buildPcbFromWorkbench({
    components: snap.components,
    netlist,
    psu: snap.psu,
    acSource: snap.acSource,
  });
}

function countDrcBySeverity(doc: PcbBoardDocument, severity: 'error' | 'warning'): number {
  return doc.drcViolations.filter((v) => v.severity === severity).length;
}

describe('Phase 50 PCB Auto-Placement Functional Grouping (Clock & Multi-Digit Chains)', () => {
  it('groups Lab #30 6-Digit Clock into aligned H10..S1 display row, paired CD4511 decoder row & 74HC90 counter row with 0 DRC errors/warnings', () => {
    const doc = buildLabPcb('lab-30-digital-clock-hhmmss');

    const displays = doc.footprints.filter((fp) => fp.catalogId === 'display-7seg-5161as');
    expect(displays.length).toBe(6);

    // 1. All 6 displays lie on one crisp horizontal reading row
    const baseDispY = displays[0].yMm;
    for (const d of displays) {
      expect(Math.abs(d.yMm - baseDispY)).toBeLessThan(0.05);
    }

    // 2. Strict left-to-right HH:MM:SS reading order
    const byDes = new Map(doc.footprints.map((fp) => [fp.designator.toUpperCase(), fp]));
    const orderedDisplayDes = ['DISP_H10', 'DISP_H1', 'DISP_M10', 'DISP_M1', 'DISP_S10', 'DISP_S1'];
    const orderedDisplays = orderedDisplayDes.map((des) => byDes.get(des));
    if (orderedDisplays.every(Boolean)) {
      for (let i = 1; i < orderedDisplays.length; i++) {
        expect(orderedDisplays[i]!.xMm).toBeGreaterThan(orderedDisplays[i - 1]!.xMm);
      }
    } else {
      const sortedDisp = [...displays].sort((a, b) => a.xMm - b.xMm);
      for (let i = 1; i < sortedDisp.length; i++) {
        expect(sortedDisp[i].xMm - sortedDisp[i - 1].xMm).toBeGreaterThan(10);
      }
    }

    // 3. All 6 CD4511 decoders form a single aligned row directly beneath the 6 displays
    const decoders = doc.footprints.filter((fp) => fp.catalogId === 'ic-cd4511');
    expect(decoders.length).toBe(6);
    const baseDecY = decoders[0].yMm;
    expect(baseDecY).toBeGreaterThan(baseDispY + 10);
    for (const dec of decoders) {
      expect(Math.abs(dec.yMm - baseDecY)).toBeLessThan(0.05);
      const matchedDisp = displays.find((d) => Math.abs(d.xMm - dec.xMm) < 0.1);
      expect(matchedDisp, `Decoder ${dec.designator} must align under its display`).toBeDefined();
    }

    // 4. All 6 74HC90 counters form a single aligned row directly beneath the decoders
    const counters = doc.footprints.filter((fp) => fp.catalogId === 'ic-74hc90');
    expect(counters.length).toBe(6);
    const baseCntY = counters[0].yMm;
    expect(baseCntY).toBeGreaterThan(baseDecY + 10);
    for (const cnt of counters) {
      expect(Math.abs(cnt.yMm - baseCntY)).toBeLessThan(0.05);
      const matchedDec = decoders.find((d) => Math.abs(d.xMm - cnt.xMm) < 0.1);
      expect(matchedDec, `Counter ${cnt.designator} must align under its decoder`).toBeDefined();
    }

    // 5. All 4 colon LEDs sit cleanly inside the HH:MM and MM:SS digit pair gaps
    const leds = doc.footprints.filter((fp) => fp.catalogId.startsWith('led-'));
    const sortedDisp = [...displays].sort((a, b) => a.xMm - b.xMm);
    const gap1Min = sortedDisp[1].xMm;
    const gap1Max = sortedDisp[2].xMm;
    const gap2Min = sortedDisp[3].xMm;
    const gap2Max = sortedDisp[4].xMm;
    const colonInGaps = leds.filter(
      (l) =>
        (l.xMm > gap1Min && l.xMm < gap1Max) ||
        (l.xMm > gap2Min && l.xMm < gap2Max)
    );
    expect(colonInGaps.length).toBe(4);

    // 6. Zero DRC errors, zero DRC warnings, 100% routed nets
    expect(countDrcBySeverity(doc, 'error')).toBe(0);
    expect(countDrcBySeverity(doc, 'warning')).toBe(0);
    expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
  });

  it('groups Lab #29 2-Digit Mod-60 Stopwatch displays and CD4026 drivers cleanly with 0 DRC errors/warnings', () => {
    const doc = buildLabPcb('lab-29-mod60-stopwatch');
    const displays = doc.footprints.filter((fp) => fp.catalogId === 'display-7seg-5161as');
    expect(displays.length).toBe(2);
    expect(Math.abs(displays[0].yMm - displays[1].yMm)).toBeLessThan(0.05);

    const drivers = doc.footprints.filter((fp) => fp.catalogId === 'ic-cd4026');
    expect(drivers.length).toBe(2);
    expect(Math.abs(drivers[0].yMm - drivers[1].yMm)).toBeLessThan(0.05);
    expect(drivers[0].yMm).toBeGreaterThan(displays[0].yMm + 10);

    expect(countDrcBySeverity(doc, 'error')).toBe(0);
    expect(countDrcBySeverity(doc, 'warning')).toBe(0);
    expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
  });
});

describe('Phase 50 Commercial Blank PCB Editor, Real Parts & Manual Routing', () => {
  it('lists authentic commercial PCB parts including headers, passives, semiconductors, ICs & displays', () => {
    const parts = listPcbLibraryParts();
    expect(parts.length).toBeGreaterThanOrEqual(45);
    const ids = new Set(parts.map((p) => p.catalogId));
    expect(ids.has('pcb-header-pwr-2pin')).toBe(true);
    expect(ids.has('ic-ne555')).toBe(true);
    expect(ids.has('res-family-metal-025w')).toBe(true);
    expect(ids.has('cap-family-ceramic-50v')).toBe(true);
    expect(ids.has('led-green')).toBe(true);
    expect(ids.has('display-7seg-5161as')).toBe(true);
    for (const part of parts.slice(0, 15)) {
      expect(part.pinCount).toBeGreaterThanOrEqual(2);
      expect(part.widthMm).toBeGreaterThan(1);
      expect(part.heightMm).toBeGreaterThan(1);
    }
  });

  it('supports end-to-end blank board design: place real parts, live collision, auto-net route, via, rotate, move rip-up & delete', () => {
    let doc = createBlankPcbBoard({
      widthMm: 80,
      heightMm: 60,
      soldermask: 'blue',
      fabSpec: {
        material: 'aluminum-mcpcb',
        copperOz: 2,
        surfaceFinish: 'hasl-leadfree',
        silkscreenColor: 'white',
      },
    });
    expect(doc.editorMode).toBe('manual');
    expect(doc.footprints.length).toBe(0);
    expect(doc.mountingHolesMm.length).toBe(4);
    expect(countDrcBySeverity(doc, 'error')).toBe(0);
    expect(getPcbFabSpec(doc).material).toBe('aluminum-mcpcb');
    expect(getPcbFabSpec(doc).copperOz).toBe(2);

    // Place 3 authentic commercial parts
    const addJ1 = addFootprintFromCatalog(doc, 'pcb-header-pwr-2pin', 14, 24);
    expect(addJ1.addedId).toBeTruthy();
    doc = addJ1.doc;
    const j1Id = addJ1.addedId!;

    const addR1 = addFootprintFromCatalog(doc, 'res-family-metal-025w', 36, 24);
    expect(addR1.addedId).toBeTruthy();
    doc = addR1.doc;
    const r1Id = addR1.addedId!;

    const addD1 = addFootprintFromCatalog(doc, 'led-green', 56, 24);
    expect(addD1.addedId).toBeTruthy();
    doc = addD1.doc;
    const d1Id = addD1.addedId!;

    expect(doc.footprints.length).toBe(3);
    expect(countDrcBySeverity(doc, 'error')).toBe(0);

    const j1Fp = doc.footprints.find((f) => f.id === j1Id)!;
    const r1Fp = doc.footprints.find((f) => f.id === r1Id)!;
    const d1Fp = doc.footprints.find((f) => f.id === d1Id)!;

    // Live drag collision check: dragging R1 on top of J1 flags collision; open spot clears it
    expect(
      checkFootprintLiveDragCollision(doc, r1Fp, j1Fp.xMm, j1Fp.yMm, r1Fp.rotationDeg, r1Id)
        .hasConflict
    ).toBe(true);
    expect(
      checkFootprintLiveDragCollision(doc, r1Fp, 36, 42, r1Fp.rotationDeg, r1Id).hasConflict
    ).toBe(false);

    // Manual route on blank board between two unassigned pads -> automatically creates net N$1!
    const j1p1 = getPcbPadWorldMm(j1Fp, j1Fp.pads[0]);
    const r1p1 = getPcbPadWorldMm(r1Fp, r1Fp.pads[0]);
    const r1p2 = getPcbPadWorldMm(r1Fp, r1Fp.pads[1]);
    const d1p1 = getPcbPadWorldMm(d1Fp, d1Fp.pads[0]);

    const route1 = commitManualPcbRouteWithNetAutoAssign(doc, {
      startPad: { footprintId: j1Id, padId: j1Fp.pads[0].id },
      endPad: { footprintId: r1Id, padId: r1Fp.pads[0].id },
      segments: [
        { x1: j1p1.x, y1: j1p1.y, x2: r1p1.x, y2: j1p1.y, layer: 'F.Cu' },
        { x1: r1p1.x, y1: j1p1.y, x2: r1p1.x, y2: r1p1.y, layer: 'F.Cu' },
      ],
      widthMm: 0.5,
    });
    expect(route1.assignedNetId).toBeTruthy();
    expect(route1.blockedReasonEn).toBeUndefined();
    doc = route1.doc;
    expect(doc.traces.length).toBeGreaterThanOrEqual(1);
    expect(doc.traces.every((t) => t.netId === route1.assignedNetId)).toBe(true);

    // Route second independent net R1.p2 -> D1.p1 -> creates N$2
    const route2 = commitManualPcbRouteWithNetAutoAssign(doc, {
      startPad: { footprintId: r1Id, padId: r1Fp.pads[1].id },
      endPad: { footprintId: d1Id, padId: d1Fp.pads[0].id },
      segments: [
        { x1: r1p2.x, y1: r1p2.y, x2: d1p1.x, y2: r1p2.y, layer: 'B.Cu' },
        { x1: d1p1.x, y1: r1p2.y, x2: d1p1.x, y2: d1p1.y, layer: 'B.Cu' },
      ],
      widthMm: 0.4,
    });
    expect(route2.assignedNetId).toBeTruthy();
    expect(route2.assignedNetId).not.toBe(route1.assignedNetId);
    doc = route2.doc;

    // Attempting to short N$1 directly onto N$2 is blocked cleanly!
    const shortAttempt = commitManualPcbRouteWithNetAutoAssign(doc, {
      startPad: { footprintId: j1Id, padId: j1Fp.pads[0].id },
      endPad: { footprintId: d1Id, padId: d1Fp.pads[0].id },
      segments: [{ x1: j1p1.x, y1: j1p1.y, x2: d1p1.x, y2: d1p1.y, layer: 'F.Cu' }],
      widthMm: 0.35,
    });
    expect(shortAttempt.assignedNetId).toBeNull();
    expect(shortAttempt.blockedReasonEn).toMatch(/Short-circuit blocked/i);

    // Update trace width & standalone via add/delete
    const firstTraceId = doc.traces[0].id;
    doc = updatePcbTraceWidth(doc, firstTraceId, 0.85);
    expect(doc.traces.find((t) => t.id === firstTraceId)?.widthMm).toBeCloseTo(0.85, 2);

    const viaCountBefore = doc.vias.length;
    doc = addStandalonePcbVia(doc, 46, 44, route1.assignedNetId);
    expect(doc.vias.length).toBe(viaCountBefore + 1);
    const addedViaId = doc.vias[doc.vias.length - 1].id;
    doc = deletePcbVia(doc, addedViaId);
    expect(doc.vias.length).toBe(viaCountBefore);

    // Move footprint with rip-up cleans attached stale traces automatically
    const traceCountBeforeMove = doc.traces.length;
    doc = movePcbFootprintWithRipup(doc, r1Id, 36, 42);
    expect(doc.traces.length).toBeLessThan(traceCountBeforeMove);

    // CW & CCW rotation
    doc = rotatePcbFootprintDir(doc, r1Id, 'cw');
    expect(doc.footprints.find((f) => f.id === r1Id)?.rotationDeg).toBe(90);
    doc = rotatePcbFootprintDir(doc, r1Id, 'ccw');
    expect(doc.footprints.find((f) => f.id === r1Id)?.rotationDeg).toBe(0);

    // Delete single trace / net traces / footprint
    if (doc.traces.length > 0) {
      const tid = doc.traces[0].id;
      const before = doc.traces.length;
      doc = deletePcbTrace(doc, tid);
      expect(doc.traces.length).toBe(before - 1);
    }
    doc = deletePcbNetTraces(doc, route1.assignedNetId!);
    expect(doc.traces.filter((t) => t.netId === route1.assignedNetId).length).toBe(0);

    doc = deletePcbFootprint(doc, d1Id);
    expect(doc.footprints.length).toBe(2);
    expect(doc.footprints.some((f) => f.id === d1Id)).toBe(false);

    // Resize commercial board updates corner mounting holes cleanly
    doc = resizePcbBoard(doc, 100, 75);
    expect(doc.widthMm).toBe(100);
    expect(doc.heightMm).toBe(75);
    expect(doc.mountingHolesMm.some((h) => h.x > 90 && h.y > 65)).toBe(true);
  });
});

describe('Phase 50 IPC-2221 Trace Width Calculator & Commercial Fab DRC', () => {
  it('computes accurate IPC-2221 external trace widths and max currents for 0.5/1/2 oz copper', () => {
    const w1oz1A = calculateIpc2221TraceWidthMm(1.0, 1, 10, true);
    expect(w1oz1A).toBeGreaterThan(0.26);
    expect(w1oz1A).toBeLessThan(0.35);

    const w2oz1A = calculateIpc2221TraceWidthMm(1.0, 2, 10, true);
    expect(w2oz1A).toBeCloseTo(w1oz1A * 0.5, 2);

    const wHalfOz1A = calculateIpc2221TraceWidthMm(1.0, 0.5, 10, true);
    expect(wHalfOz1A).toBeCloseTo(w1oz1A * 2.0, 2);

    const maxI = calculateIpc2221MaxCurrentA(w1oz1A, 1, 10, true);
    expect(maxI).toBeCloseTo(1.0, 2);
  });

  it('triggers IPC-2221 current DRC warning when netCurrentAmps exceeds trace capacity and clears when widened', () => {
    let doc = createBlankPcbBoard({ widthMm: 70, heightMm: 50 });
    const a = addFootprintFromCatalog(doc, 'pcb-header-pwr-2pin', 16, 24);
    expect(a.addedId).toBeTruthy();
    doc = a.doc;
    const b = addFootprintFromCatalog(doc, 'res-family-oxide-2w', 44, 24);
    expect(b.addedId).toBeTruthy();
    doc = b.doc;

    const fpA = doc.footprints.find((f) => f.id === a.addedId)!;
    const fpB = doc.footprints.find((f) => f.id === b.addedId)!;
    const pa = getPcbPadWorldMm(fpA, fpA.pads[0]);
    const pb = getPcbPadWorldMm(fpB, fpB.pads[0]);
    const clearY = Math.min(pa.y, pb.y) - 8;

    const res = commitManualPcbRouteWithNetAutoAssign(doc, {
      startPad: { footprintId: fpA.id, padId: fpA.pads[0].id },
      endPad: { footprintId: fpB.id, padId: fpB.pads[0].id },
      segments: [
        { x1: pa.x, y1: pa.y, x2: pa.x, y2: clearY, layer: 'F.Cu' },
        { x1: pa.x, y1: clearY, x2: pb.x, y2: clearY, layer: 'F.Cu' },
        { x1: pb.x, y1: clearY, x2: pb.x, y2: pb.y, layer: 'F.Cu' },
      ],
      widthMm: 0.3,
    });
    expect(res.assignedNetId).toBeTruthy();
    doc = res.doc;
    const netId = res.assignedNetId!;

    // No explicit current specified -> 0 current warnings!
    expect(doc.drcViolations.filter((v) => v.kind === 'current').length).toBe(0);

    // Assign 3.5 A load current on a thin 0.30 mm 1 oz trace -> fires IPC-2221 warning
    doc = setPcbNetCurrentAmps(doc, netId, 3.5);
    const currentWarns = doc.drcViolations.filter((v) => v.kind === 'current');
    expect(currentWarns.length).toBeGreaterThanOrEqual(1);
    expect(countDrcBySeverity(doc, 'error')).toBe(0);

    // Upgrade to 2 oz copper + widen trace to 1.2 mm -> warning clears completely!
    doc = updatePcbFabSpec(doc, {
      fabSpec: { copperOz: 2, material: 'fr4-tg170', surfaceFinish: 'enig' },
    });
    doc = setPcbNetWidthOverride(doc, netId, 1.2);
    for (const seg of doc.traces.filter((t) => t.netId === netId)) {
      doc = updatePcbTraceWidth(doc, seg.id, 1.2);
    }
    const postDrc = runPcbDrc(doc);
    expect(postDrc.filter((v) => v.kind === 'current').length).toBe(0);
  });
});

describe('Phase 50 Zustand pcbSlice Persistence & 60-Step Undo/Redo', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    useStudioStore.getState().setActiveSubTrack('digital');
  });

  it('tracks undo/redo across blank board edits and isolates persistence per sub-track', () => {
    const store = useStudioStore.getState();
    store.newBlankPcb({ widthMm: 76, heightMm: 54, soldermask: 'black' });
    expect(useStudioStore.getState().pcbDoc?.widthMm).toBe(76);
    expect(useStudioStore.getState().pcbDoc?.editorMode).toBe('manual');

    const added1 = useStudioStore.getState().pcbAddPart('ic-ne555', 30, 26);
    expect(added1).toBeTruthy();
    expect(useStudioStore.getState().pcbDoc?.footprints.length).toBe(1);
    expect(useStudioStore.getState().pcbUndoStack.length).toBeGreaterThanOrEqual(1);

    const added2 = useStudioStore.getState().pcbAddPart('res-family-carbon-025w', 52, 26);
    expect(added2).toBeTruthy();
    expect(useStudioStore.getState().pcbDoc?.footprints.length).toBe(2);

    // Undo removes second part; redo restores it cleanly
    useStudioStore.getState().pcbUndo();
    expect(useStudioStore.getState().pcbDoc?.footprints.length).toBe(1);
    expect(useStudioStore.getState().pcbRedoStack.length).toBe(1);

    useStudioStore.getState().pcbRedo();
    expect(useStudioStore.getState().pcbDoc?.footprints.length).toBe(2);

    // Update fab spec persists to digital track localStorage
    useStudioStore.getState().pcbUpdateFabSpec({
      fabSpec: {
        material: 'rogers-ro4350b',
        surfaceFinish: 'immersion-silver',
        silkscreenColor: 'yellow',
      },
    });
    expect(getPcbFabSpec(useStudioStore.getState().pcbDoc!).material).toBe('rogers-ro4350b');

    // Switch sub-track to analog -> digital PCB is NOT leaked into analog!
    useStudioStore.getState().setActiveSubTrack('analog');
    expect(useStudioStore.getState().pcbDoc).toBeNull();

    // Switch back to digital & re-hydrate via initPcbForSession -> saved Rogers PCB returns intact!
    useStudioStore.getState().setActiveSubTrack('digital');
    useStudioStore.getState().initPcbForSession();
    const restored = useStudioStore.getState().pcbDoc;
    expect(restored).not.toBeNull();
    expect(restored!.footprints.length).toBe(2);
    expect(getPcbFabSpec(restored!).material).toBe('rogers-ro4350b');
    expect(getPcbFabSpec(restored!).silkscreenColor).toBe('yellow');
  });
});
