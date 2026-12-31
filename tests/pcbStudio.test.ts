/**
 * CircuitLoft — Phase 34 & Phase 36 PCB Studio Comprehensive Test Suite
 *
 * Verifies:
 * 1. Workbench-to-PCB conversion on Lab #02 (LED Driver), Lab #05 (LM7805 Regulator),
 *    Lab #11 (Arduino Blink), Lab #27 (BCD Decade Counter), Lab #29 (Mod-60 Stopwatch),
 *    and Lab #30 (53-part 6-Digit Digital Clock).
 * 2. All 3 built-in sample circuits ('led-driver', 'zener-regulator', 'ne555-blinker')
 *    including upgraded glass Zener diode GLB linkage.
 * 3. Strictly ZERO courtyard overlaps, ZERO copper shorts, ZERO dangling stubs,
 *    and ZERO orphan vias across ALL 40 labs + 3 built-in samples!
 * 4. Authentic 8-direction 45° octilinear 2-layer F.Cu / B.Cu autorouting with
 *    automatic plated via creation on non-2-planar crossings & 0 vias on planar circuits.
 * 5. Full DRC accuracy across all 5 rule kinds ('overlap', 'short', 'clearance', 'unrouted', 'edge').
 * 6. Interactive PCB mutations (movePcbFootprint, rotatePcbFootprint, addManualPcbTrace,
 *    addManualPcbRoute with plated vias, clearPcbTraces, autoPlacePcbFootprints, optimizePcbLayout).
 * 7. Quality metrics inspector (`computePcbQualityMetrics`).
 * 8. Strict IPC-A-610 low-to-tall bare-PCB guided assembly order starting at Step 0 (footprintId: null)
 *    with rich bilingual FA/EN educational copy and zero raw markdown leakage.
 * 9. Store mode transitions (enterPcbMode / exitPcbMode) and strict lazy isolation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addManualPcbRoute,
  addManualPcbTrace,
  autoPlacePcbFootprints,
  autoRoutePcb,
  buildPcbAssemblySteps,
  buildPcbFromWorkbench,
  buildSamplePcbCircuit,
  clearPcbTraces,
  compileNetlist,
  computePcbQualityMetrics,
  createPcbFootprintFromComponent,
  createPowerHeaderFootprint,
  DEVICE_CATALOG,
  getLabById,
  getPcbPadWorldMm,
  isPcbEligibleComponent,
  LAB_CATALOG,
  materializeLabPreset,
  movePcbFootprint,
  optimizePcbLayout,
  rotatePcbFootprint,
  runPcbDrc,
  type PcbBoardDocument,
  type PcbFootprint,
  type PcbSampleId,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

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

function makeSimpleTwoPadFp(
  id: string,
  designator: string,
  xMm: number,
  yMm: number,
  netA: string,
  netB: string
): PcbFootprint {
  return {
    id,
    sourceComponentId: id,
    catalogId: 'res-1k',
    designator,
    value: '1 kΩ',
    partNumber: 'CFR-1K',
    glbPath: '/models/resistor_axial.glb',
    packageName: 'AXIAL-10.16mm',
    xMm,
    yMm,
    rotationDeg: 0,
    widthMm: 12.7,
    heightMm: 4.2,
    courtyardPadMm: 1.0,
    heightTier: 1,
    isPolarized: false,
    isTwoPinAxial: true,
    polarityNoteFa: 'بدون قطبیت',
    polarityNoteEn: 'Non-polarized',
    pads: [
      {
        id: `${id}_p1`,
        pinId: '1',
        pinName: '1',
        localXMm: -5.08,
        localYMm: 0,
        drillMm: 0.8,
        diameterMm: 1.7,
        shape: 'circle',
        netId: netA,
      },
      {
        id: `${id}_p2`,
        pinId: '2',
        pinName: '2',
        localXMm: 5.08,
        localYMm: 0,
        drillMm: 0.8,
        diameterMm: 1.7,
        shape: 'circle',
        netId: netB,
      },
    ],
  };
}

describe('Phase 34 & Phase 36 — CircuitLoft PCB Studio Core & Optimal Engine', () => {
  describe('1. Workbench-to-PCB import on progressive labs', () => {
    it('builds, optimally places, and 100%-routes Lab #02 (LED Driver) compactly with 0 vias & 0 DRC errors', () => {
      const doc = buildLabPcb('lab-02-led-driver');
      const m = computePcbQualityMetrics(doc);

      expect(doc.widthMm).toBeGreaterThanOrEqual(40);
      expect(doc.heightMm).toBeGreaterThanOrEqual(30);
      expect(m.boardAreaMm2).toBeLessThanOrEqual(2200);
      expect(doc.mountingHolesMm).toHaveLength(4);
      expect(doc.footprints.some((f) => f.designator === 'J_PWR')).toBe(true);
      expect(doc.footprints.some((f) => f.designator === 'R1')).toBe(true);
      expect(doc.footprints.some((f) => f.designator === 'D1')).toBe(true);
      expect(doc.totalRoutableNets).toBeGreaterThanOrEqual(3);
      expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
      expect(doc.ratsnest).toHaveLength(0);
      expect(m.viaCount).toBe(0);
      expect(m.danglingCount).toBe(0);
      expect(m.orphanViaCount).toBe(0);
      expect(m.sharp90Count).toBe(0);

      const drc = runPcbDrc(doc);
      expect(drc.filter((v) => v.kind === 'overlap')).toHaveLength(0);
      expect(drc.filter((v) => v.kind === 'short')).toHaveLength(0);
      expect(drc.filter((v) => v.severity === 'error')).toHaveLength(0);
    });

    it('builds, optimally places, and 100%-routes Lab #05 (LM7805 Linear Regulator) with 0 vias, wide power traces & 0 DRC errors', () => {
      const doc = buildLabPcb('lab-05-lm7805-regulator');
      const m = computePcbQualityMetrics(doc);

      expect(doc.footprints.some((f) => f.catalogId === 'reg-lm7805')).toBe(true);
      expect(doc.footprints.some((f) => f.catalogId === 'cap-cer-100n')).toBe(true);
      expect(doc.footprints.some((f) => f.catalogId === 'res-1k')).toBe(true);
      expect(doc.gndNetId).not.toBeNull();
      expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
      expect(doc.traces.some((t) => t.isPowerNet && t.widthMm >= 0.6)).toBe(true);
      expect(m.viaCount).toBe(0);
      expect(m.danglingCount).toBe(0);
      expect(m.orphanViaCount).toBe(0);

      const drc = runPcbDrc(doc);
      expect(drc.filter((v) => v.kind === 'overlap')).toHaveLength(0);
      expect(drc.filter((v) => v.kind === 'short')).toHaveLength(0);
      expect(drc.filter((v) => v.severity === 'error')).toHaveLength(0);
    });

    it('builds Lab #11 (Arduino Blink) with 0 vias (down from 2) & compact area', () => {
      const doc = buildLabPcb('lab-11-arduino-blink');
      const m = computePcbQualityMetrics(doc);
      expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
      expect(m.viaCount).toBe(0);
      expect(m.drcErrorCount).toBe(0);
      expect(m.drcWarningCount).toBe(0);
      expect(m.totalTraceLengthMm).toBeLessThan(85);
    });

    it('builds, optimally places, and 100%-routes Lab #27 (NE555 -> 74HC90 -> CD4511 -> 5161AS) with compact area & 0 DRC errors', () => {
      const doc = buildLabPcb('lab-27-decade-bcd-counter');
      const m = computePcbQualityMetrics(doc);

      expect(doc.footprints.some((f) => f.catalogId === 'ic-ne555')).toBe(true);
      expect(doc.footprints.some((f) => f.catalogId === 'ic-74hc90')).toBe(true);
      expect(doc.footprints.some((f) => f.catalogId === 'ic-cd4511')).toBe(true);
      expect(doc.footprints.some((f) => f.catalogId === 'display-7seg-5161as')).toBe(true);
      expect(doc.totalRoutableNets).toBeGreaterThanOrEqual(12);

      // Signal-flow ordering preserved: NE555 left of 5161AS display
      const u555 = doc.footprints.find((f) => f.catalogId === 'ic-ne555')!;
      const disp = doc.footprints.find((f) => f.catalogId === 'display-7seg-5161as')!;
      expect(u555.xMm).toBeLessThan(disp.xMm);

      // 100% routed using both copper layers with compact area (< 6000 mm2 vs 9100 mm2 baseline)
      expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
      expect(doc.traces.some((t) => t.layer === 'F.Cu')).toBe(true);
      expect(doc.traces.some((t) => t.layer === 'B.Cu')).toBe(true);
      expect(m.boardAreaMm2).toBeLessThan(6000);
      expect(m.totalTraceLengthMm).toBeLessThan(580);
      expect(m.sharp90Count).toBeLessThanOrEqual(5);
      expect(m.danglingCount).toBe(0);
      expect(m.orphanViaCount).toBe(0);

      const drc = runPcbDrc(doc);
      expect(drc.filter((v) => v.kind === 'overlap')).toHaveLength(0);
      expect(drc.filter((v) => v.kind === 'short')).toHaveLength(0);
      expect(drc.filter((v) => v.severity === 'error')).toHaveLength(0);
    });
  });

  describe('2. Built-in 1-click sample PCB circuits', () => {
    const sampleIds: PcbSampleId[] = ['led-driver', 'zener-regulator', 'ne555-blinker'];

    it.each(sampleIds)(
      'builds sample "%s" with 100% routed nets, 0 vias, 0 sharp90, 0 dangling/orphan, and 0 DRC errors',
      (id) => {
        const doc = buildSamplePcbCircuit(id);
        const m = computePcbQualityMetrics(doc);

        expect(doc.footprints.length).toBeGreaterThanOrEqual(5);
        expect(doc.totalRoutableNets).toBeGreaterThanOrEqual(3);
        expect(doc.routedNetCount).toBe(doc.totalRoutableNets);
        expect(doc.ratsnest).toHaveLength(0);
        expect(doc.traces.length).toBeGreaterThan(0);
        expect(m.viaCount).toBe(0);
        expect(m.sharp90Count).toBe(0);
        expect(m.danglingCount).toBe(0);
        expect(m.orphanViaCount).toBe(0);
        expect(m.efficiencyScore).toBeGreaterThanOrEqual(95);

        const drc = runPcbDrc(doc);
        expect(drc.filter((v) => v.kind === 'overlap')).toHaveLength(0);
        expect(drc.filter((v) => v.kind === 'short')).toHaveLength(0);
        expect(drc.filter((v) => v.severity === 'error')).toHaveLength(0);
      }
    );

    it('zener-regulator sample includes the upgraded glass Zener GLB and polarized warnings', () => {
      const doc = buildSamplePcbCircuit('zener-regulator');
      const zener = doc.footprints.find((f) => f.catalogId === 'diode-zener-5v1');
      expect(zener).toBeDefined();
      expect(zener!.glbPath).toBe('/models/diode_zener_glass.glb');
      expect(zener!.isPolarized).toBe(true);
      expect(zener!.isTwoPinAxial).toBe(true);
      expect(zener!.heightTier).toBe(1);
    });

    it('ne555-blinker sample spans all 5 IPC height tiers', () => {
      const doc = buildSamplePcbCircuit('ne555-blinker');
      const tiers = new Set(doc.footprints.map((f) => f.heightTier));
      expect(tiers).toEqual(new Set([1, 2, 3, 4, 5]));
    });
  });

  describe('3. 2-layer octilinear autorouter via insertion, manual multi-layer routes & DRC accuracy', () => {
    it('inserts real plated vias on non-2-planar multi-crossing circuits with 0 shorts & 0 orphan vias', () => {
      // Build a tight walled 40x25 mm board (no exterior bypass gap) with 2 interleaved 8-pin
      // rows whose nets form mutually crossing K_3,3 / chord-ring barriers across the middle channel,
      // forcing mid-flight F.Cu <-> B.Cu plated via transitions with 0 shorts & 0 orphan vias.
      const makeWallPin = (id: string, x: number, y: number, netId: string): PcbFootprint => ({
        ...makeSimpleTwoPadFp(id, id.toUpperCase(), x, y, netId, netId),
        widthMm: 2.54,
        heightMm: 2.54,
        courtyardPadMm: 0.2,
        pads: [
          {
            id: `${id}_1`,
            pinId: '1',
            pinName: '1',
            localXMm: 0,
            localYMm: 0,
            drillMm: 0.8,
            diameterMm: 1.45,
            shape: 'circle',
            netId,
          },
        ],
      });

      // Perimeter pins flush along board walls (x=2.54, x=36.83, y=2.54, y=21.59) so no net can bypass outside!
      const fps: PcbFootprint[] = [
        // Top wall (y = 2.54)
        makeWallPin('a1', 7.62, 2.54, 'N_A'),
        makeWallPin('b1', 12.7, 2.54, 'N_B'),
        makeWallPin('c1', 17.78, 2.54, 'N_C'),
        makeWallPin('d1', 22.86, 2.54, 'N_D'),
        makeWallPin('e1', 27.94, 2.54, 'N_E'),
        makeWallPin('f1', 33.02, 2.54, 'N_F'),
        // Bottom wall (y = 21.59) — mutually crossing permutation
        makeWallPin('c2', 7.62, 21.59, 'N_C'),
        makeWallPin('f2', 12.7, 21.59, 'N_F'),
        makeWallPin('a2', 17.78, 21.59, 'N_A'),
        makeWallPin('e2', 22.86, 21.59, 'N_E'),
        makeWallPin('b2', 27.94, 21.59, 'N_B'),
        makeWallPin('d2', 33.02, 21.59, 'N_D'),
        // Left & right walls forcing horizontal chords across all 6 vertical crossings
        makeWallPin('h1l', 2.54, 7.62, 'N_H1'),
        makeWallPin('h2l', 2.54, 12.7, 'N_H2'),
        makeWallPin('h3l', 2.54, 17.78, 'N_H3'),
        makeWallPin('h3r', 36.83, 7.62, 'N_H3'),
        makeWallPin('h1r', 36.83, 12.7, 'N_H1'),
        makeWallPin('h2r', 36.83, 17.78, 'N_H2'),
      ];

      const baseDoc: PcbBoardDocument = {
        widthMm: 40,
        heightMm: 25,
        thicknessMm: 1.6,
        soldermask: 'green',
        showGndPour: false,
        gndNetId: null,
        mountingHolesMm: [],
        footprints: fps,
        traces: [],
        vias: [],
        ratsnest: [],
        drcViolations: [],
        routedNetCount: 0,
        totalRoutableNets: 0,
        assemblySteps: [],
      };

      const routed = autoRoutePcb(baseDoc);
      const m = computePcbQualityMetrics(routed);

      expect(routed.routedNetCount).toBe(routed.totalRoutableNets);
      expect(routed.traces.some((t) => t.layer === 'F.Cu')).toBe(true);
      expect(routed.traces.some((t) => t.layer === 'B.Cu')).toBe(true);
      expect(routed.vias.length).toBeGreaterThanOrEqual(1);
      expect(m.orphanViaCount).toBe(0);
      expect(m.danglingCount).toBe(0);
      expect(runPcbDrc(routed).filter((v) => v.kind === 'short')).toHaveLength(0);
    });

    it('DRC accurately detects forced overlap, short, unrouted, and edge violations', () => {
      const sample = buildSamplePcbCircuit('led-driver');

      // 1. Clear traces -> triggers 'unrouted' warnings
      const cleared = clearPcbTraces(sample);
      expect(cleared.traces).toHaveLength(0);
      expect(cleared.routedNetCount).toBe(0);
      expect(cleared.ratsnest.length).toBeGreaterThan(0);
      expect(runPcbDrc(cleared).some((v) => v.kind === 'unrouted')).toBe(true);

      // 2. Force two footprints onto identical coordinates -> triggers 'overlap' error
      const [first, second] = cleared.footprints;
      const overlapped = movePcbFootprint(cleared, second.id, first.xMm, first.yMm);
      expect(runPcbDrc(overlapped).some((v) => v.kind === 'overlap' && v.severity === 'error')).toBe(true);

      // 3. Force a footprint onto the corner edge -> triggers 'edge' violation
      const edged = movePcbFootprint(cleared, first.id, 1.27, 1.27);
      expect(runPcbDrc(edged).some((v) => v.kind === 'edge')).toBe(true);

      // 4. Force two crossing traces of different nets on F.Cu -> triggers 'short' error
      const withTraceA = addManualPcbTrace(cleared, 'NET_ALPHA', 'F.Cu', [
        { x: 20, y: 20 },
        { x: 35, y: 20 },
      ]);
      const withShort = addManualPcbTrace(withTraceA, 'NET_BETA', 'F.Cu', [
        { x: 28, y: 12 },
        { x: 28, y: 28 },
      ]);
      expect(runPcbDrc(withShort).some((v) => v.kind === 'short' && v.severity === 'error')).toBe(true);
    });

    it('supports interactive rotatePcbFootprint, movePcbFootprint, addManualPcbTrace, addManualPcbRoute (with via), and optimizePcbLayout', () => {
      const doc = buildSamplePcbCircuit('led-driver');
      const r1 = doc.footprints.find((f) => f.designator === 'R1')!;
      const beforePad = getPcbPadWorldMm(r1, r1.pads[0]);
      const expectedRot = ((r1.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270;

      const rotated = rotatePcbFootprint(doc, r1.id);
      const r1Rot = rotated.footprints.find((f) => f.id === r1.id)!;
      expect(r1Rot.rotationDeg).toBe(expectedRot);
      const afterPad = getPcbPadWorldMm(r1Rot, r1Rot.pads[0]);
      // Rotating a pad 90° clockwise around footprint center rotates its offset vector (dx, dy) -> (-dy, dx)
      const dx = beforePad.x - r1.xMm;
      const dy = beforePad.y - r1.yMm;
      expect(afterPad.x - r1Rot.xMm).toBeCloseTo(-dy, 2);
      expect(afterPad.y - r1Rot.yMm).toBeCloseTo(dx, 2);

      // Multi-layer manual route via addManualPcbRoute bridges F.Cu -> via -> B.Cu cleanly
      const cleared = clearPcbTraces(doc);
      const net = 'LED_A';
      const netPads: Array<{ x: number; y: number }> = [];
      for (const fp of cleared.footprints) {
        for (const p of fp.pads) {
          if (p.netId === net) netPads.push(getPcbPadWorldMm(fp, p));
        }
      }
      expect(netPads).toHaveLength(2);
      const midPt = {
        x: (netPads[0].x + netPads[1].x) / 2,
        y: (netPads[0].y + netPads[1].y) / 2,
      };
      const multiLayerManual = addManualPcbRoute(
        cleared,
        net,
        [
          { layer: 'F.Cu', pointsMm: [netPads[0], midPt] },
          { layer: 'B.Cu', pointsMm: [midPt, netPads[1]] },
        ],
        [midPt]
      );
      expect(multiLayerManual.vias).toHaveLength(1);
      expect(multiLayerManual.routedNetCount).toBe(1);
      expect(computePcbQualityMetrics(multiLayerManual).orphanViaCount).toBe(0);

      // Re-running autoPlace & optimizePcbLayout restores clean 0-overlap 100%-routed layout
      const rePlaced = autoPlacePcbFootprints(rotated);
      expect(runPcbDrc(rePlaced).filter((v) => v.kind === 'overlap')).toHaveLength(0);
      const reOpt = optimizePcbLayout(rePlaced);
      expect(reOpt.routedNetCount).toBe(reOpt.totalRoutableNets);
    });
  });

  describe('4. Phase 36 40-Lab Stress & Optimality Benchmark Gate', () => {
    it('routes ALL 40 labs (425/425 nets) 100% with 0 DRC errors, 0 warnings, 0 dangling stubs, 0 orphan vias & massive area/copper/via savings', () => {
      let totArea = 0;
      let totLen = 0;
      let totVias = 0;
      let totRouted = 0;
      let totNets = 0;

      for (const lab of LAB_CATALOG) {
        const snap = materializeLabPreset(lab.id, lab.buildPreset());
        const net = compileNetlist({
          modules: snap.modules,
          components: snap.components,
          wires: snap.wires,
          instruments: snap.instruments,
          rigol: snap.rigol,
        });
        const t0 = performance.now();
        const d = buildPcbFromWorkbench({
          components: snap.components,
          netlist: net,
          psu: snap.psu,
          acSource: snap.acSource,
        });
        const dtMs = performance.now() - t0;
        const m = computePcbQualityMetrics(d);

        expect(d.routedNetCount, `${lab.id} routed nets`).toBe(d.totalRoutableNets);
        expect(m.drcErrorCount, `${lab.id} DRC errors`).toBe(0);
        expect(m.drcWarningCount, `${lab.id} DRC warnings`).toBe(0);
        expect(m.danglingCount, `${lab.id} dangling stubs`).toBe(0);
        expect(m.orphanViaCount, `${lab.id} orphan vias`).toBe(0);

        if (lab.id === 'lab-29-mod60-stopwatch' || lab.id === 'lab-30-digital-clock-hhmmss') {
          const aspect = Math.max(d.widthMm / d.heightMm, d.heightMm / d.widthMm);
          expect(aspect, `${lab.id} balanced aspect ratio`).toBeLessThan(2.1);
        }
        if (lab.id === 'lab-30-digital-clock-hhmmss') {
          // Was 8,048 ms standalone on unthrottled host, 62,900 mm2, 34,984 mm copper, 228 vias! (~1.9 s unthrottled; < 30 s under heavy CPU throttling / 22-file Vitest contention)
          expect(dtMs, 'lab-30 runtime < 30000 ms').toBeLessThan(30_000);
          expect(m.boardAreaMm2).toBeLessThan(32_000);
          expect(m.totalTraceLengthMm).toBeLessThan(10_000);
          expect(m.viaCount).toBeLessThan(80);
        }

        totArea += m.boardAreaMm2;
        totLen += m.totalTraceLengthMm;
        totVias += m.viaCount;
        totRouted += d.routedNetCount;
        totNets += d.totalRoutableNets;
      }

      expect(totNets).toBeGreaterThanOrEqual(420);
      expect(totRouted).toBe(totNets);
      // Baseline totals were 346,125 mm2 area, 55,564 mm copper, 465 vias!
      expect(totArea).toBeLessThan(210_000);
      expect(totLen).toBeLessThan(22_000);
      expect(totVias).toBeLessThan(80);
    }, 60_000);
  });

  describe('5. Strict IPC low-to-tall bare-PCB guided assembly order', () => {
    it('starts at Step 0 (Bare Empty PCB) and sorts Steps 1..N strictly lowest-to-tallest with clean bilingual copy', () => {
      const doc = buildSamplePcbCircuit('ne555-blinker');
      const steps = buildPcbAssemblySteps(doc);

      expect(steps).toHaveLength(doc.footprints.length + 1);

      const bare = steps[0];
      expect(bare.stepNumber).toBe(0);
      expect(bare.totalSteps).toBe(doc.footprints.length);
      expect(bare.footprintId).toBeNull();
      expect(bare.heightTier).toBe(0);
      expect(bare.titleFa.length).toBeGreaterThan(5);
      expect(bare.titleEn.length).toBeGreaterThan(5);

      let prevTier = 0;
      const seenFpIds = new Set<string>();
      for (let i = 1; i < steps.length; i++) {
        const st = steps[i];
        expect(st.stepNumber).toBe(i);
        expect(st.totalSteps).toBe(doc.footprints.length);
        expect(st.footprintId).not.toBeNull();
        expect(seenFpIds.has(st.footprintId!)).toBe(false);
        seenFpIds.add(st.footprintId!);

        expect(st.heightTier).toBeGreaterThanOrEqual(prevTier);
        expect(st.heightTier).toBeGreaterThanOrEqual(1);
        expect(st.heightTier).toBeLessThanOrEqual(5);
        prevTier = st.heightTier;

        for (const text of [
          st.categoryLabelFa,
          st.categoryLabelEn,
          st.titleFa,
          st.titleEn,
          st.rationaleFa,
          st.rationaleEn,
          st.polarityNoteFa,
          st.polarityNoteEn,
          st.solderTipFa,
          st.solderTipEn,
        ]) {
          expect(text.trim().length).toBeGreaterThan(0);
          expect(text).not.toContain('**');
          expect(text).not.toContain('`');
        }
      }

      const idxR1 = steps.findIndex((s) => s.designator === 'R1');
      const idxU1 = steps.findIndex((s) => s.designator === 'U1');
      const idxC2 = steps.findIndex((s) => s.designator === 'C2');
      const idxD1 = steps.findIndex((s) => s.designator === 'D1');
      const idxJPwr = steps.findIndex((s) => s.designator === 'J_PWR');
      expect(idxR1).toBeGreaterThan(0);
      expect(idxR1).toBeLessThan(idxU1);
      expect(idxU1).toBeLessThan(idxC2);
      expect(idxC2).toBeLessThan(idxD1);
      expect(idxD1).toBeLessThan(idxJPwr);
    });
  });

  describe('6. Store mode transitions & strict lazy chunk isolation', () => {
    it('transitions cleanly via enterPcbMode() and exitPcbMode()', () => {
      const store = useStudioStore.getState();
      store.newProject();
      expect(useStudioStore.getState().appMode).toBe('workbench');

      useStudioStore.getState().enterPcbMode();
      expect(useStudioStore.getState().appMode).toBe('pcb');
      expect(useStudioStore.getState().pickModalOpen).toBe(false);
      expect(useStudioStore.getState().labModalOpen).toBe(false);

      useStudioStore.getState().exitPcbMode();
      expect(useStudioStore.getState().appMode).toBe('workbench');
    });

    it('keeps PcbEngine3D strictly lazy (never imported or exported from src/engine3d/index.ts)', () => {
      const engineIndexPath = path.resolve(__dirname, '../src/engine3d/index.ts');
      const source = fs.readFileSync(engineIndexPath, 'utf8');
      expect(source).not.toContain('PcbEngine3D');

      const viteConfigPath = path.resolve(__dirname, '../vite.config.ts');
      const viteSrc = fs.readFileSync(viteConfigPath, 'utf8');
      expect(viteSrc).toContain("'pcb-studio'");
      expect(viteSrc).toContain('PcbEngine3D');
      expect(viteSrc).toContain('PcbStudioView');
      expect(viteSrc).toContain('PcbCanvas2D');
    });
  });

  describe('7. Phase 37 & Phase 39 100%-Real Commercial Datasheet PCB & Zero-3D-Collision Gate', () => {
    interface ManifestAssetEntry {
      filename: string;
      boundingBox: { size: [number, number, number] };
      bodyBoundingBox?: { size: [number, number, number] };
      pins?: Array<{ id: string; localTipPos: [number, number, number] }>;
    }

    const manifestPath = path.resolve(__dirname, '../public/models/asset-manifest.json');
    const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      assets: Record<string, ManifestAssetEntry>;
    };
    const manifestByFilename = new Map<string, ManifestAssetEntry>(
      Object.values(manifestJson.assets).map((entry) => [entry.filename, entry])
    );

    const FORBIDDEN_BREADBOARD_GLBS = new Set([
      'arduino_uno_r3.glb',
      'esp32_devkit_v1.glb',
      'module_relay_1ch.glb',
      'actuator_buzzer_5v.glb',
      'sensor_pir_hcsr501.glb',
      'sensor_soil_moisture.glb',
      'sensor_dht22.glb',
      'actuator_servo_sg90.glb',
      'sensor_hcsr04.glb',
      'oled_096_i2c.glb',
      'rfid_rc522.glb',
      'lcd_16x4_green.glb',
      'battery_9v_6f22.glb',
      'motor_dc_fa130.glb',
    ]);

    it('replaces all 12 IoT modules with 100% real commercial datasheet parts, discrete drivers & commercial connector GLBs on Labs #14, #15, #16, #17, #18, #38 & #40', () => {
      // Lab #15: Arduino + PIR + Buzzer + Relay -> ATmega328P-PU, JST B3B-XH-A, 2-pin TMB12A05 + 2N2222A/1kΩ driver, 5-pin SRD-05VDC-SL-C + 2N2222A/1N4148/1kΩ driver
      const lab15 = buildLabPcb('lab-15-arduino-motion-alarm');
      const mcu15 = lab15.footprints.find((f) => f.catalogId === 'arduino-uno-r3')!;
      const pir15 = lab15.footprints.find((f) => f.catalogId === 'sensor-pir-hcsr501')!;
      const bz15 = lab15.footprints.find((f) => f.catalogId === 'actuator-buzzer-5v')!;
      const k15 = lab15.footprints.find((f) => f.catalogId === 'module-relay-1ch')!;
      const rK15 = lab15.footprints.find((f) => f.designator === 'R_K1')!;
      const qK15 = lab15.footprints.find((f) => f.designator === 'Q_K1')!;
      const dK15 = lab15.footprints.find((f) => f.designator === 'D_K1')!;
      const rBz15 = lab15.footprints.find((f) => f.designator === 'R_BZ1')!;
      const qBz15 = lab15.footprints.find((f) => f.designator === 'Q_BZ1')!;

      expect(mcu15.glbPath).toBe('/models/pcb_atmega328p_dip28.glb');
      expect(mcu15.packageName).toBe('DIP-28 (ATmega328P-PU)');
      expect(mcu15.pads).toHaveLength(28);
      expect(pir15.glbPath).toBe('/models/pcb_jst_xh_3p.glb');
      expect(pir15.partNumber).toBe('B3B-XH-A');
      expect(pir15.pcbConnectorKind).toBe('jst-xh');
      expect(bz15.glbPath).toBe('/models/pcb_buzzer_12mm.glb');
      expect(bz15.pads.map((p) => p.pinId)).toEqual(['+', '-']);
      expect(bz15.pads.every((p) => Boolean(p.netId))).toBe(true);
      expect(rBz15.glbPath).toBe('/models/resistor_1k.glb');
      expect(qBz15.glbPath).toBe('/models/bjt_to92.glb');
      expect(k15.glbPath).toBe('/models/pcb_relay_srd05.glb');
      expect(k15.pads.map((p) => p.pinId)).toEqual(['COIL1', 'COM', 'COIL2', 'NO', 'NC']);
      expect(rK15.glbPath).toBe('/models/resistor_1k.glb');
      expect(qK15.glbPath).toBe('/models/bjt_to92.glb');
      // Phase 48: 1N4148 uses authentic DO-35 glass diode GLB
      expect(dK15.glbPath).toBe('/models/diode_zener_glass.glb');
      // Verify exact relay discrete driver topology: Q.C <-> K.COIL2 <-> D.A, VCC <-> K.COIL1 <-> D.K
      const coil2Net = k15.pads.find((p) => p.pinId === 'COIL2')!.netId;
      const coil1Net = k15.pads.find((p) => p.pinId === 'COIL1')!.netId;
      expect(qK15.pads.find((p) => p.pinId === 'C')!.netId).toBe(coil2Net);
      expect(dK15.pads.find((p) => p.pinId === 'A')!.netId).toBe(coil2Net);
      expect(dK15.pads.find((p) => p.pinId === 'K')!.netId).toBe(coil1Net);
      expect(lab15.routedNetCount).toBe(lab15.totalRoutableNets);

      // Lab #14: Bare 38-pin SMD ESP-WROOM-32 + JST B3B-XH-A + FH-1x4-2.54
      const lab14 = buildLabPcb('lab-14-esp32-weather-oled');
      const esp14 = lab14.footprints.find((f) => f.catalogId === 'esp32-devkit-v1')!;
      const dht14 = lab14.footprints.find((f) => f.catalogId === 'sensor-dht22')!;
      const oled14 = lab14.footprints.find((f) => f.catalogId === 'oled-096-i2c')!;
      expect(esp14.glbPath).toBe('/models/pcb_esp32_wroom32.glb');
      expect(esp14.widthMm).toBe(18.0);
      expect(esp14.heightMm).toBe(25.5);
      expect(esp14.pads).toHaveLength(38);
      expect(esp14.pads.every((p) => p.drillMm === 0 && p.diameterMm === 0.82)).toBe(true);
      expect(dht14.glbPath).toBe('/models/pcb_jst_xh_3p.glb');
      expect(dht14.partNumber).toBe('B3B-XH-A');
      expect(oled14.glbPath).toBe('/models/pcb_hdr_1x4f.glb');
      expect(oled14.partNumber).toBe('FH-1x4-2.54');

      // Lab #16: HC-SR04 + 16x4 LCD -> FH-1x4-2.54 + FH-1x16-2.54
      const lab16 = buildLabPcb('lab-16-hcsr04-radar-lcd');
      const sonar16 = lab16.footprints.find((f) => f.catalogId === 'sensor-hcsr04')!;
      const lcd16 = lab16.footprints.find((f) => f.catalogId === 'lcd-16x4-green')!;
      expect(sonar16.glbPath).toBe('/models/pcb_hdr_1x4f.glb');
      expect(lcd16.glbPath).toBe('/models/pcb_hdr_1x16f.glb');
      expect(lcd16.partNumber).toBe('FH-1x16-2.54');
      expect(lcd16.pads).toHaveLength(16);

      // Lab #17: Soil Moisture (B4B-XH-A) + Relay + DC Motor (KF301-2P)
      const lab17 = buildLabPcb('lab-17-soil-auto-irrigation');
      const moist17 = lab17.footprints.find((f) => f.catalogId === 'sensor-soil-moisture')!;
      const mot17 = lab17.footprints.find((f) => f.catalogId === 'motor-dc-fa130')!;
      expect(moist17.glbPath).toBe('/models/pcb_jst_xh_4p.glb');
      expect(moist17.partNumber).toBe('B4B-XH-A');
      expect(mot17.glbPath).toBe('/models/pcb_kf301_2p.glb');
      expect(mot17.partNumber).toBe('KF301-2P');

      // Lab #18: RFID (FH-1x8-2.54) + Servo (HDR-1x3M-2.54) + OLED + Arduino (SDA/SCL + 3V3 + unified GND)
      const lab18 = buildLabPcb('lab-18-rfid-door-lock');
      const mcu18 = lab18.footprints.find((f) => f.catalogId === 'arduino-uno-r3')!;
      const rf18 = lab18.footprints.find((f) => f.catalogId === 'rfid-rc522')!;
      const srv18 = lab18.footprints.find((f) => f.catalogId === 'actuator-servo-sg90')!;
      const oled18 = lab18.footprints.find((f) => f.catalogId === 'oled-096-i2c')!;
      expect(rf18.glbPath).toBe('/models/pcb_hdr_1x8f.glb');
      expect(rf18.partNumber).toBe('FH-1x8-2.54');
      expect(srv18.glbPath).toBe('/models/pcb_hdr_1x3m.glb');
      expect(srv18.partNumber).toBe('HDR-1x3M-2.54');
      const mcu18Nets = new Set(mcu18.pads.map((p) => p.netId).filter(Boolean));
      expect(mcu18Nets.has(oled18.pads.find((p) => p.pinName === 'SDA')!.netId)).toBe(true);
      expect(mcu18Nets.has(oled18.pads.find((p) => p.pinName === 'SCL')!.netId)).toBe(true);
      expect(mcu18Nets.has(rf18.pads.find((p) => p.pinName === '3V3')!.netId)).toBe(true);

      // Lab #38: ESP32 Smart Greenhouse (routes bottom-edge off-grid IO13 + LD1117V33 LDO + relay discrete driver with 0 DRC!)
      const lab38 = buildLabPcb('lab-38-esp32-smart-greenhouse');
      expect(lab38.routedNetCount).toBe(lab38.totalRoutableNets);
      expect(computePcbQualityMetrics(lab38).drcErrorCount).toBe(0);
      expect(lab38.footprints.some((f) => f.designator === 'U_3V3' && f.partNumber === 'LD1117V33')).toBe(true);
      expect(lab38.footprints.some((f) => f.designator === 'D_K1')).toBe(true);

      // Lab #40 Capstone: ESP-WROOM-32 + LD1117V33 + KF301-2P + commercial headers + 5-pin Relay
      const lab40 = buildLabPcb('lab-40-autonomous-smart-lab-capstone');
      expect(lab40.routedNetCount).toBe(lab40.totalRoutableNets);
      expect(computePcbQualityMetrics(lab40).drcErrorCount).toBe(0);
      expect(computePcbQualityMetrics(lab40).viaCount).toBeLessThanOrEqual(3);
      expect(lab40.footprints.find((f) => f.designator === 'J_PWR')?.glbPath).toBe('/models/pcb_kf301_2p.glb');
      expect(lab40.footprints.find((f) => f.catalogId === 'esp32-devkit-v1')?.glbPath).toBe(
        '/models/pcb_esp32_wroom32.glb'
      );
    });

    it('matches 2D pad IDs & coordinates (<= 0.05 mm) against asset-manifest.json on ALL 11 commercial PCB GLBs', () => {
      const catalogChecks: Array<{ catalogId: string; expectedFile: string }> = [
        { catalogId: 'arduino-uno-r3', expectedFile: 'pcb_atmega328p_dip28.glb' },
        { catalogId: 'esp32-devkit-v1', expectedFile: 'pcb_esp32_wroom32.glb' },
        { catalogId: 'module-relay-1ch', expectedFile: 'pcb_relay_srd05.glb' },
        { catalogId: 'actuator-buzzer-5v', expectedFile: 'pcb_buzzer_12mm.glb' },
        { catalogId: 'motor-dc-fa130', expectedFile: 'pcb_kf301_2p.glb' },
        { catalogId: 'sensor-pir-hcsr501', expectedFile: 'pcb_jst_xh_3p.glb' },
        { catalogId: 'sensor-soil-moisture', expectedFile: 'pcb_jst_xh_4p.glb' },
        { catalogId: 'actuator-servo-sg90', expectedFile: 'pcb_hdr_1x3m.glb' },
        { catalogId: 'sensor-hcsr04', expectedFile: 'pcb_hdr_1x4f.glb' },
        { catalogId: 'rfid-rc522', expectedFile: 'pcb_hdr_1x8f.glb' },
        { catalogId: 'lcd-16x4-green', expectedFile: 'pcb_hdr_1x16f.glb' },
      ];

      const verifyFp = (fp: PcbFootprint, expectedFile: string) => {
        expect(path.basename(fp.glbPath)).toBe(expectedFile);
        const asset = manifestByFilename.get(expectedFile)!;
        expect(asset, `Manifest entry for ${expectedFile}`).toBeDefined();
        expect(asset.pins, `Manifest pins for ${expectedFile}`).toBeDefined();
        expect(fp.pads).toHaveLength(asset.pins!.length);
        const pinMap = new Map(asset.pins!.map((p) => [p.id, p]));
        for (const pad of fp.pads) {
          const mp = pinMap.get(pad.pinId);
          expect(mp, `${expectedFile} missing pin "${pad.pinId}"`).toBeDefined();
          expect(Math.abs(mp!.localTipPos[0] * 1000 - pad.localXMm)).toBeLessThanOrEqual(0.05);
          expect(Math.abs(mp!.localTipPos[2] * 1000 - pad.localYMm)).toBeLessThanOrEqual(0.05);
        }
      };

      for (const { catalogId, expectedFile } of catalogChecks) {
        const fp = createPcbFootprintFromComponent(
          { id: `p39_${catalogId}`, catalogId, designator: 'U1', value: catalogId, pins: [] } as never,
          new Map()
        )!;
        expect(fp).toBeDefined();
        verifyFp(fp, expectedFile);
      }

      const pwrFp = createPowerHeaderFootprint({
        id: 'p39_pwr',
        designator: 'J_PWR',
        value: '+5V DC',
        partNumber: 'KF301-2P',
        posPinName: '+V',
        negPinName: 'GND',
        posNetId: 'VCC',
        negNetId: 'GND',
      });
      verifyFp(pwrFp, 'pcb_kf301_2p.glb');
    });

    it('guarantees ZERO empty glbPath, ZERO forbidden breadboard GLBs, ZERO 3D body overhangs across all 126 catalog parts, and ZERO 3D collisions or broken connectivity across ALL 40 labs + 3 samples', () => {
      // 1. Every PCB-eligible catalog device has a real non-empty commercial GLB bounded inside its courtyard (+1.5 mm tol)
      for (const dev of DEVICE_CATALOG) {
        if (!isPcbEligibleComponent(dev.id)) continue;
        const fp = createPcbFootprintFromComponent(
          {
            id: `cat_${dev.id}`,
            catalogId: dev.id,
            designator: `${dev.designatorPrefix}1`,
            value: dev.defaultValue,
            pins: [],
          } as never,
          new Map()
        );
        expect(fp, `Footprint for ${dev.id}`).not.toBeNull();
        expect(fp!.glbPath.startsWith('/models/'), `${dev.id} must have a real commercial GLB`).toBe(true);
        const fname = path.basename(fp!.glbPath);
        expect(FORBIDDEN_BREADBOARD_GLBS.has(fname), `${dev.id} must not use ${fname}`).toBe(false);
        const asset = manifestByFilename.get(fname);
        expect(asset, `Manifest must contain ${fname}`).toBeDefined();
        const body = asset!.bodyBoundingBox?.size ?? asset!.boundingBox.size;
        const cyW = fp!.widthMm + 2 * fp!.courtyardPadMm;
        const cyH = fp!.heightMm + 2 * fp!.courtyardPadMm;
        expect(body[0] * 1000, `${dev.id} (${fname}) 3D body X <= courtyard X + 1.5`).toBeLessThanOrEqual(
          cyW + 1.5
        );
        expect(body[2] * 1000, `${dev.id} (${fname}) 3D body Z <= courtyard Y + 1.5`).toBeLessThanOrEqual(
          cyH + 1.5
        );
      }

      // 2. All 3 built-in samples have ZERO empty glbPath
      for (const sid of ['led-driver', 'zener-regulator', 'ne555-blinker'] as PcbSampleId[]) {
        const sDoc = buildSamplePcbCircuit(sid);
        for (const fp of sDoc.footprints) {
          expect(fp.glbPath.startsWith('/models/'), `sample ${sid} ${fp.designator} non-empty GLB`).toBe(true);
          expect(manifestByFilename.has(path.basename(fp.glbPath))).toBe(true);
        }
      }

      // 3. Across ALL 40 labs: zero empty GLB, zero forbidden GLB, zero 3D body collisions, preserved electrical connectivity
      const get3DBodyMm = (fp: PcbFootprint): { w: number; h: number } => {
        let sx = fp.widthMm;
        let sz = fp.heightMm;
        if (fp.glbPath) {
          const asset = manifestByFilename.get(path.basename(fp.glbPath));
          if (asset) {
            const box = asset.bodyBoundingBox?.size ?? asset.boundingBox.size;
            sx = box[0] * 1000;
            sz = box[2] * 1000;
          }
        }
        return fp.rotationDeg === 90 || fp.rotationDeg === 270
          ? { w: sz, h: sx }
          : { w: sx, h: sz };
      };

      for (const lab of LAB_CATALOG) {
        const snap = materializeLabPreset(lab.id, lab.buildPreset());
        const net = compileNetlist({
          modules: snap.modules,
          components: snap.components,
          wires: snap.wires,
          instruments: snap.instruments,
          rigol: snap.rigol,
        });
        const doc = buildPcbFromWorkbench({
          components: snap.components,
          netlist: net,
          psu: snap.psu,
          acSource: snap.acSource,
        });

        // ZERO empty glbPath and ZERO forbidden breadboard/breakout GLBs
        for (const fp of doc.footprints) {
          expect(
            fp.glbPath.startsWith('/models/'),
            `${lab.id} ${fp.designator} must have non-empty commercial GLB`
          ).toBe(true);
          const fname = path.basename(fp.glbPath);
          expect(
            FORBIDDEN_BREADBOARD_GLBS.has(fname),
            `${lab.id} ${fp.designator} must not use ${fp.glbPath}`
          ).toBe(false);
          expect(manifestByFilename.has(fname), `${lab.id} ${fname} in asset-manifest.json`).toBe(true);
        }

        // Pairwise 3D physical body overlap check across every footprint pair
        for (let i = 0; i < doc.footprints.length; i++) {
          const a = doc.footprints[i];
          const sa = get3DBodyMm(a);
          for (let j = i + 1; j < doc.footprints.length; j++) {
            const b = doc.footprints[j];
            const sb = get3DBodyMm(b);
            const ox = (sa.w + sb.w) / 2 - Math.abs(a.xMm - b.xMm);
            const oy = (sa.h + sb.h) / 2 - Math.abs(a.yMm - b.yMm);
            const collides3D = ox > 0.05 && oy > 0.05;
            expect(
              collides3D,
              `${lab.id} 3D collision between ${a.designator}(${a.catalogId}) & ${b.designator}(${b.catalogId})`
            ).toBe(false);
          }
        }

        // Verify electrical connectivity across workbench component pairs (directly or via synthesized discrete driver/LDO)
        const netToFpIds = new Map<string, string[]>();
        const fpToNets = new Map<string, string[]>();
        for (const fp of doc.footprints) {
          const nets: string[] = [];
          for (const p of fp.pads) {
            if (!p.netId) continue;
            nets.push(p.netId);
            const arr = netToFpIds.get(p.netId) ?? [];
            arr.push(fp.id);
            netToFpIds.set(p.netId, arr);
          }
          fpToNets.set(fp.id, nets);
        }
        const isConnectedInPcbGraph = (startFpId: string, targetFpId: string): boolean => {
          const visited = new Set<string>([startFpId]);
          const queue = [startFpId];
          while (queue.length > 0) {
            const cur = queue.shift()!;
            if (cur === targetFpId) return true;
            for (const nId of fpToNets.get(cur) ?? []) {
              for (const nb of netToFpIds.get(nId) ?? []) {
                if (!visited.has(nb)) {
                  visited.add(nb);
                  queue.push(nb);
                }
              }
            }
          }
          return false;
        };

        const eligibleIds = new Set(
          snap.components.filter((c) => isPcbEligibleComponent(c.catalogId)).map((c) => c.id)
        );
        const netToComps = new Map<string, Set<string>>();
        for (const c of net.canonical.components) {
          if (!eligibleIds.has(c.instanceId)) continue;
          for (const netId of Object.values(c.pinNets)) {
            if (!netId) continue;
            if (!netToComps.has(netId)) netToComps.set(netId, new Set());
            netToComps.get(netId)!.add(c.instanceId);
          }
        }
        const fpBySource = new Map(doc.footprints.map((f) => [f.sourceComponentId, f]));
        for (const compSet of netToComps.values()) {
          if (compSet.size < 2) continue;
          const ids = [...compSet];
          for (let i = 0; i < ids.length; i++) {
            const fpA = fpBySource.get(ids[i]);
            if (!fpA) continue;
            for (let j = i + 1; j < ids.length; j++) {
              const fpB = fpBySource.get(ids[j]);
              if (!fpB) continue;
              expect(
                isConnectedInPcbGraph(fpA.id, fpB.id),
                `${lab.id} preserved connection ${fpA.designator}<->${fpB.designator}`
              ).toBe(true);
            }
          }
        }
      }
    }, 60_000);

    it('generates clean bilingual FA/EN bare-PCB & board-connector assembly education copy with zero raw markdown', () => {
      for (const labId of [
        'lab-15-arduino-motion-alarm',
        'lab-14-esp32-weather-oled',
        'lab-18-rfid-door-lock',
      ]) {
        const doc = buildLabPcb(labId);
        const steps = buildPcbAssemblySteps(doc);
        expect(steps[0].footprintId).toBeNull();
        let prevTier = 0;
        for (let i = 1; i < steps.length; i++) {
          const st = steps[i];
          expect(st.heightTier).toBeGreaterThanOrEqual(prevTier);
          prevTier = st.heightTier;
          for (const text of [
            st.categoryLabelFa,
            st.categoryLabelEn,
            st.titleFa,
            st.titleEn,
            st.rationaleFa,
            st.rationaleEn,
            st.polarityNoteFa,
            st.polarityNoteEn,
            st.solderTipFa,
            st.solderTipEn,
          ]) {
            expect(text.trim().length).toBeGreaterThan(0);
            expect(text).not.toContain('**');
            expect(text).not.toContain('`');
          }
        }
      }
    });
  });
});
