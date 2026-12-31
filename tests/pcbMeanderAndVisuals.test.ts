/**
 * CircuitLoft — Phase 58 PCB Trace Shapes, Meander / Serpentine Length Tuning,
 * Altium 2D Visual Upgrade & Flux/JLCPCB 3D Output Verification Suite
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildRoutedTracePoints,
  checkPolylineSelfClearanceMm,
  computeMicrostripPropagationDelayPs,
  computePolylineLengthMm,
  computeSafeMeanderPitchMm,
  convertPcbTraceToMeander,
  createBlankPcbBoard,
  cyclePcbTraceShape,
  generateMeanderPolyline,
  getPcbCornerRadiusMm,
  PCB_MEANDER_STYLE_ORDER,
  PCB_TRACE_SHAPE_ORDER,
  runPcbDrc,
  solveMeanderForTargetLength,
  straightenPcbTraceGroup,
  type PcbMeanderSide,
} from '../src/core/pcb';
import { useStudioStore } from '../src/store/useStudioStore';
import { PcbCanvas2D } from '../src/ui/PcbCanvas2D';
import { WireDatasheetModal } from '../src/ui/WireDatasheetModal';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('Phase 58 — Advanced PCB Trace Shapes, Interactive Meander & Altium/Flux Visuals', () => {
  describe('1. 5 Trace Shape Modes & Serpentine / Meander Pure Geometry', () => {
    it('cycles cleanly across all 5 trace shape modes (45°, 90°, Curved, Meander, Any-Angle)', () => {
      let mode = PCB_TRACE_SHAPE_ORDER[0];
      const visited = [mode];
      for (let i = 0; i < PCB_TRACE_SHAPE_ORDER.length; i++) {
        mode = cyclePcbTraceShape(mode);
        visited.push(mode);
      }
      expect(visited).toEqual([
        'miter45',
        'ortho90',
        'curved',
        'meander',
        'any-angle',
        'miter45',
      ]);
    });

    it('generates distinct valid polylines for all 5 shape modes with flipKnee support', () => {
      const a = { x: 10, y: 10 };
      const b = { x: 32, y: 22 };

      const m45A = buildRoutedTracePoints(a, b, 'miter45', { flipKnee: false });
      const m45B = buildRoutedTracePoints(a, b, 'miter45', { flipKnee: true });
      expect(m45A.length).toBe(3);
      expect(m45B.length).toBe(3);
      expect(m45A[1]).not.toEqual(m45B[1]);

      const o90A = buildRoutedTracePoints(a, b, 'ortho90', { flipKnee: false });
      const o90B = buildRoutedTracePoints(a, b, 'ortho90', { flipKnee: true });
      expect(o90A).toEqual([a, { x: 32, y: 10 }, b]);
      expect(o90B).toEqual([a, { x: 10, y: 22 }, b]);

      const curved = buildRoutedTracePoints(a, b, 'curved', { flipKnee: false });
      expect(curved.length).toBeGreaterThanOrEqual(8);
      expect(curved[0]).toEqual(a);
      expect(curved[curved.length - 1]).toEqual(b);

      const meander = buildRoutedTracePoints(a, b, 'meander', {
        meanderSpec: { style: 'rounded', amplitudeMm: 3.0, pitchMm: 1.4, side: 'symmetric' },
        traceWidthMm: 0.32,
        minClearanceMm: 0.25,
      });
      expect(meander.length).toBeGreaterThanOrEqual(12);
      expect(computePolylineLengthMm(meander)).toBeGreaterThan(Math.hypot(b.x - a.x, b.y - a.y));

      const free = buildRoutedTracePoints(a, b, 'any-angle');
      expect(free).toEqual([a, b]);
    });

    it('guarantees meanderLength > straightLength and strict DRC self-clearance across ALL 3 styles × 3 sides', () => {
      const start = { x: 10, y: 25 };
      const end = { x: 46, y: 25 };
      const widthMm = 0.32;
      const minClearanceMm = 0.25;
      const sides: PcbMeanderSide[] = ['symmetric', 'left', 'right'];

      for (const style of PCB_MEANDER_STYLE_ORDER) {
        for (const side of sides) {
          // Deliberately pass an unsafe tiny pitch (0.05 mm) to verify auto clearance guard!
          const res = generateMeanderPolyline(
            start,
            end,
            { style, amplitudeMm: 3.2, pitchMm: 0.05, side },
            widthMm,
            minClearanceMm
          );

          expect(res.totalLengthMm).toBeGreaterThan(res.straightLengthMm + 4.0);
          expect(res.addedLengthMm).toBeGreaterThan(4.0);
          expect(res.spec.pitchMm).toBeGreaterThanOrEqual(
            computeSafeMeanderPitchMm(0.05, widthMm, minClearanceMm)
          );

          const minSelfGap = checkPolylineSelfClearanceMm(res.points, widthMm);
          expect(
            minSelfGap,
            `${style}/${side} meander self-clearance must respect minClearanceMm (${minClearanceMm} mm)`
          ).toBeGreaterThanOrEqual(minClearanceMm - 0.02);
        }
      }
    });

    it('solves target physical trace length accurately and computes dielectric propagation delay (FR-4 vs Rogers)', () => {
      const start = { x: 12, y: 20 };
      const end = { x: 40, y: 20 }; // 28 mm straight
      const targetLen = 48.0;

      const solved = solveMeanderForTargetLength(
        start,
        end,
        { style: 'chamfered', pitchMm: 1.5, side: 'symmetric' },
        targetLen,
        0.32,
        0.25
      );
      expect(Math.abs(solved.totalLengthMm - targetLen)).toBeLessThan(0.5);
      expect(checkPolylineSelfClearanceMm(solved.points, 0.32)).toBeGreaterThanOrEqual(0.23);

      const delayFr4 = computeMicrostripPropagationDelayPs(solved.totalLengthMm, 4.4, 0.32, 1.6);
      const delayRogers = computeMicrostripPropagationDelayPs(solved.totalLengthMm, 3.48, 0.32, 1.6);
      expect(delayFr4.delayPs).toBeGreaterThan(delayRogers.delayPs);
      expect(delayFr4.delayPs).toBeGreaterThan(200); // ~48 mm on FR-4 is ~290 ps
      expect(delayFr4.epsEff).toBeGreaterThan(delayRogers.epsEff);
    });
  });

  describe('2. Store Integration: Trace-to-Meander, Straighten, Undo/Redo, Corners & Mounting Holes', () => {
    it('converts an existing trace to meander with 0 DRC errors, re-tunes in place, straightens, and supports Undo/Redo', () => {
      const store = useStudioStore.getState();
      store.newBlankPcb({ widthMm: 80, heightMm: 60 });
      store.pcbAddPart('res-1k', 22, 30, 0);
      store.pcbAddPart('res-1k', 58, 30, 0);

      let doc = useStudioStore.getState().pcbDoc!;
      const [fpA, fpB] = doc.footprints;
      const startPad = fpA.pads[1];
      const endPad = fpB.pads[0];

      const commitRes = useStudioStore.getState().pcbCommitManualRoute({
        startPad: { footprintId: fpA.id, padId: startPad.id },
        endPad: { footprintId: fpB.id, padId: endPad.id },
        segments: [
          {
            layer: 'F.Cu',
            x1: fpA.xMm + startPad.localXMm,
            y1: fpA.yMm + startPad.localYMm,
            x2: fpB.xMm + endPad.localXMm,
            y2: fpB.yMm + endPad.localYMm,
          },
        ],
        widthMm: 0.32,
        shapeMode: 'miter45',
      });
      expect(commitRes.assignedNetId).toBeTruthy();

      doc = useStudioStore.getState().pcbDoc!;
      expect(doc.traces).toHaveLength(1);
      const origTrace = doc.traces[0];
      const straightLen = Math.hypot(origTrace.x2 - origTrace.x1, origTrace.y2 - origTrace.y1);

      // Convert straight trace -> rounded serpentine meander
      const conv = useStudioStore.getState().pcbConvertTraceToMeander(origTrace.id, {
        style: 'rounded',
        amplitudeMm: 3.0,
        pitchMm: 1.4,
        side: 'symmetric',
      });
      expect(conv).not.toBeNull();
      expect(conv!.totalLengthMm).toBeGreaterThan(straightLen + 3.0);

      doc = useStudioStore.getState().pcbDoc!;
      expect(doc.traces.length).toBeGreaterThan(6);
      expect(
        doc.traces.every((t) => t.shapeMode === 'meander' && t.shapeGroupId === conv!.groupId)
      ).toBe(true);
      expect(runPcbDrc(doc).filter((v) => v.severity === 'error')).toHaveLength(0);

      // Re-tune in-place to 45° chamfered meander — preserves exact same shapeGroupId
      const retune = useStudioStore.getState().pcbConvertTraceToMeander(conv!.traceId, {
        style: 'chamfered',
        amplitudeMm: 4.0,
      });
      expect(retune!.groupId).toBe(conv!.groupId);
      expect(retune!.totalLengthMm).toBeGreaterThan(conv!.totalLengthMm);

      // Straighten back to 1 clean segment
      const straightId = useStudioStore.getState().pcbStraightenTrace(retune!.traceId);
      expect(straightId).toBeTruthy();
      expect(useStudioStore.getState().pcbDoc!.traces).toHaveLength(1);

      // Undo restores the chamfered meander group, Redo re-applies straighten
      expect(useStudioStore.getState().pcbUndo()).toBe(true);
      expect(useStudioStore.getState().pcbDoc!.traces.length).toBeGreaterThan(6);
      expect(useStudioStore.getState().pcbRedo()).toBe(true);
      expect(useStudioStore.getState().pcbDoc!.traces).toHaveLength(1);

      // Pure function safety check on missing trace id
      const pureDoc = createBlankPcbBoard({ widthMm: 70, heightMm: 50 });
      expect(getPcbCornerRadiusMm(pureDoc)).toBe(3.0);
      expect(convertPcbTraceToMeander(pureDoc, 'missing', {}).groupId).toBe('');
      expect(straightenPcbTraceGroup(pureDoc, 'missing').doc).toBe(pureDoc);
    });

    it('updates rounded board corner radius and toggles 4× M3 corner mounting holes cleanly', () => {
      const store = useStudioStore.getState();
      store.newBlankPcb({ widthMm: 80, heightMm: 60 });
      expect(getPcbCornerRadiusMm(useStudioStore.getState().pcbDoc!)).toBe(3.0);
      expect(useStudioStore.getState().pcbDoc!.mountingHolesMm).toHaveLength(4);

      store.pcbUpdateFabSpec({ cornerRadiusMm: 5.0 });
      expect(getPcbCornerRadiusMm(useStudioStore.getState().pcbDoc!)).toBe(5.0);

      store.pcbUpdateFabSpec({ mountingHolesEnabled: false });
      expect(useStudioStore.getState().pcbDoc!.mountingHolesMm).toHaveLength(0);

      store.pcbUpdateFabSpec({ mountingHolesEnabled: true });
      expect(useStudioStore.getState().pcbDoc!.mountingHolesMm).toHaveLength(4);
    });
  });

  describe('3. Altium 2D Canvas, Meander Datasheet SSR Markup & 3D Flux/JLCPCB Engine Verification', () => {
    it('renders Altium #05070a rounded outline, dual-layer SVG masked Copper Pour, M3 holes & printed track Net Labels', () => {
      const store = useStudioStore.getState();
      store.newBlankPcb({ widthMm: 80, heightMm: 60 });
      store.pcbAddPart('res-1k', 20, 30, 0);
      store.pcbAddPart('res-1k', 58, 30, 0);
      const doc0 = useStudioStore.getState().pcbDoc!;
      const [fpA, fpB] = doc0.footprints;
      store.pcbCommitManualRoute({
        startPad: { footprintId: fpA.id, padId: fpA.pads[1].id },
        endPad: { footprintId: fpB.id, padId: fpB.pads[0].id },
        explicitNetId: '-15V',
        segments: [
          {
            layer: 'F.Cu',
            x1: fpA.xMm + fpA.pads[1].localXMm,
            y1: fpA.yMm + fpA.pads[1].localYMm,
            x2: fpB.xMm + fpB.pads[0].localXMm,
            y2: fpB.yMm + fpB.pads[0].localYMm,
          },
        ],
        widthMm: 0.65,
      });

      const doc = useStudioStore.getState().pcbDoc!;
      const html = renderToStaticMarkup(
        React.createElement(PcbCanvas2D, {
          doc,
          lang: 'fa',
          theme: 'dark',
          selectedFootprintId: null,
          highlightedNetId: null,
          activeTool: 'select',
          activeLayer: 'F.Cu',
          traceShapeMode: 'meander',
          layers: { fCu: true, bCu: true, silkscreen: true, ratsnest: true },
          onSelectFootprint: () => {},
          onHighlightNet: () => {},
          onChangeTool: () => {},
          onChangeLayer: () => {},
          onToggleLayerVis: () => {},
          onMoveFootprint: () => {},
          onRotateFootprint: () => {},
          onCommitRoute: () => {},
        })
      );

      expect(html).toContain('data-testid="pcb-board-outline"');
      expect(html).toContain('fill="#05070a"');
      expect(html).toContain('rx="3"');
      expect(html).toContain('id="vcPcbPourMaskTop"');
      expect(html).toContain('id="vcPcbPourMaskBot"');
      expect(html).toContain('data-testid="pcb-copper-pour-top"');
      expect(html).toContain('data-testid="pcb-copper-pour-bot"');
      expect(html).toContain('data-testid="pcb-trace-net-labels"');
      expect(html).toContain('-15V');
      expect((html.match(/data-testid="pcb-mounting-hole"/g) ?? []).length).toBe(4);
    });

    it('renders WireDatasheetModal with live Meander Length Tuning controls and propagation delay', () => {
      const html = renderToStaticMarkup(
        React.createElement(WireDatasheetModal, {
          lang: 'fa',
          mode: 'pcb-trace',
          titleCode: '+5V · F.Cu',
          subtitle: '0.32 mm · 1oz',
          autoLengthMm: 36.4,
          netAutoLengthMm: 48.2,
          pcbTrace: {
            id: 'tr_1',
            netId: '+5V',
            layer: 'F.Cu',
            widthMm: 0.32,
            copperOz: 1,
            conductorMaterial: 'copper',
            customLengthMm: null,
          },
          pcbMeander: {
            shapeMode: 'meander',
            meanderSpec: {
              style: 'rounded',
              amplitudeMm: 2.5,
              pitchMm: 1.4,
              side: 'symmetric',
            },
            straightLengthMm: 22.0,
            er: 4.4,
            boardThicknessMm: 1.6,
            minClearanceMm: 0.25,
            onApplyMeander: () => {},
            onStraightenTrace: () => {},
          },
          onClose: () => {},
        })
      );

      expect(html).toContain('data-testid="wireds-meander-section"');
      expect(html).toContain('data-testid="wireds-meander-delay"');
      expect(html).toContain('data-testid="wireds-meander-style-rounded"');
      expect(html).toContain('data-testid="wireds-meander-style-chamfered"');
      expect(html).toContain('data-testid="wireds-meander-style-square"');
      expect(html).toContain('data-testid="wireds-meander-straighten-btn"');
      expect(html).toContain('+14.40 mm');
      expect(html).toContain('ps');
    });

    it('keeps PcbStudioView topbar 5-shape selector, PcbCanvas2D hollow preview & PcbEngine3D Flux 3D studio synced', () => {
      const studioSrc = fs.readFileSync(
        path.resolve(PROJECT_ROOT, 'src/ui/PcbStudioView.tsx'),
        'utf-8'
      );
      expect(studioSrc).toContain('data-testid="pcb-tool-route"');
      expect(studioSrc).toContain('data-testid="pcb-trace-shape-popover"');
      expect(studioSrc).not.toContain('data-testid="pcb-trace-shape-btn"');
      expect(studioSrc).toContain('pcb-shape-opt-');
      expect(studioSrc).toContain('pcbConvertTraceToMeander');
      expect(studioSrc).toContain('pcbStraightenTrace');

      const canvasSrc = fs.readFileSync(
        path.resolve(PROJECT_ROOT, 'src/ui/PcbCanvas2D.tsx'),
        'utf-8'
      );
      expect(canvasSrc).toContain('data-testid="pcb-hollow-route-preview"');
      expect(canvasSrc).toContain('data-testid="pcb-interactive-meander-preview"');
      expect(canvasSrc).toContain('data-testid="pcb-ctx-trace-meander"');
      expect(canvasSrc).toContain('data-testid="pcb-ctx-trace-interactive-tune"');

      const engine3dSrc = fs.readFileSync(
        path.resolve(PROJECT_ROOT, 'src/engine3d/PcbEngine3D.ts'),
        'utf-8'
      );
      expect(engine3dSrc).toContain('getPcbCornerRadiusMm(doc)');
      expect(engine3dSrc).toContain('PcbStudioFloorGrid');
      expect(engine3dSrc).toContain("maskTrace: '#4db853'");
      expect(engine3dSrc).toContain('#fff0a8');
      expect(engine3dSrc).toContain('bgHex: 0x111419');
    });
  });
});
