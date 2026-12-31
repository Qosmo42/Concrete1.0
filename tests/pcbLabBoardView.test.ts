/**
 * CircuitLoft — Independent Movable & Deletable Component Labels (2D Schematic + 2D PCB)
 * + Strictly Locked Pin/Pad Labels + Clean CAD-Only 2D PCB View (Lab-Board & Timing Bar Removed)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSamplePcbCircuit } from '../src/core/pcb';
import { VIRTUAL_SCHEMATIC_IDS } from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('PCB Lab-Board Removal & Independent Movable/Deletable Labels (2D Schematic + 2D PCB)', () => {
  it('removes the PCB Lab-Board visual mode switcher and bottom Digital Timing Waveform bar from PcbStudioView', () => {
    const studioSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbStudioView.tsx'),
      'utf8'
    );
    expect(studioSrc).not.toContain('PcbTimingWaveformBar');
    expect(studioSrc).not.toContain('pcb-visual-mode-toggle');
    expect(studioSrc).not.toContain('pcb-mode-lab-board');

    const canvasSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbCanvas2D.tsx'),
      'utf8'
    );
    expect(canvasSrc).toContain('const isLabBoard = false;');
  });

  it('supports independent moving, resetting, hiding/deleting, and undoing PCB footprint silkscreen labels in store', () => {
    const sample = buildSamplePcbCircuit('ne555-blinker');
    useStudioStore.getState().setPcbDocWithHistory(sample, true);
    const fp0 = useStudioStore.getState().pcbDoc!.footprints[0];
    expect(fp0).toBeDefined();

    // Move silkscreen label independently without moving the footprint itself
    const origX = fp0.xMm;
    const origY = fp0.yMm;
    useStudioStore.getState().pcbMoveFootprintLabel(fp0.id, { dx: 6.5, dy: -4.2 });
    const afterMove = useStudioStore.getState().pcbDoc!.footprints.find((f) => f.id === fp0.id)!;
    expect(afterMove.xMm).toBe(origX);
    expect(afterMove.yMm).toBe(origY);
    expect(afterMove.labelOffsetMm).toEqual({ dx: 6.5, dy: -4.2 });

    // Delete/hide ONLY the silkscreen label (footprint & pads stay intact)
    useStudioStore.getState().pcbSetFootprintLabelHidden(fp0.id, true);
    const afterHide = useStudioStore.getState().pcbDoc!.footprints.find((f) => f.id === fp0.id)!;
    expect(afterHide.labelHidden).toBe(true);
    expect(afterHide.pads.length).toBe(fp0.pads.length);

    // Undo cleanly restores the deleted silkscreen label
    expect(useStudioStore.getState().pcbUndo()).toBe(true);
    const afterUndo = useStudioStore.getState().pcbDoc!.footprints.find((f) => f.id === fp0.id)!;
    expect(afterUndo.labelHidden).toBeFalsy();
    expect(afterUndo.labelOffsetMm).toEqual({ dx: 6.5, dy: -4.2 });

    // Reset offset cleanly clears labelOffsetMm
    useStudioStore.getState().pcbMoveFootprintLabel(fp0.id, undefined);
    const afterReset = useStudioStore.getState().pcbDoc!.footprints.find((f) => f.id === fp0.id)!;
    expect(afterReset.labelOffsetMm).toBeUndefined();
  });

  it('supports independent moving, deleting/hiding, and restoring 2D Schematic component labels while keeping node intact', () => {
    const st = useStudioStore.getState();
    st.clearSchematic();
    const added = st.addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 200,
      y: 200,
      designatorPrefix: 'V',
      value: '12 V',
      voltageV: 12,
      sourceKind: 'dc-psu',
    });

    // Move label freely via labelOffset without moving component coordinates
    useStudioStore.getState().updateSchematicNodeProps(added.id, { labelOffset: { dx: 28, dy: -16 } });
    const moved = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === added.id)!;
    expect(moved.x).toBe(200);
    expect(moved.y).toBe(200);
    expect(moved.labelOffset).toEqual({ dx: 28, dy: -16 });

    // Delete ONLY the label (`labelHidden: true`) while component remains intact
    useStudioStore.getState().updateSchematicNodeProps(added.id, { labelHidden: true });
    const hidden = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === added.id)!;
    expect(hidden).toBeDefined();
    expect(hidden.labelHidden).toBe(true);

    // Restore label cleanly
    useStudioStore.getState().updateSchematicNodeProps(added.id, { labelHidden: false });
    const restored = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === added.id)!;
    expect(restored.labelHidden).toBe(false);
  });

  it('wires independent label context menus & drag/delete in both PcbCanvas2D and SchematicStudioView while keeping pad/pin labels locked', () => {
    const pcbCanvasSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbCanvas2D.tsx'),
      'utf8'
    );
    const pcbOrientSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbOrientationGraphics.tsx'),
      'utf8'
    );
    const schSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicStudioView.tsx'),
      'utf8'
    );
    const schSymSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicCanvasSymbols.tsx'),
      'utf8'
    );

    // PCB independent label interaction & context menu
    expect(pcbCanvasSrc).toContain('handleLabelPointerDown');
    expect(pcbCanvasSrc).toContain('data-testid="pcb-ctx-move-label"');
    expect(pcbCanvasSrc).toContain('data-testid="pcb-ctx-delete-label"');
    expect(pcbCanvasSrc).toContain('data-testid="pcb-ctx-restore-label"');
    // PCB pin/pad labels strictly locked (pointerEvents="none")
    expect(pcbOrientSrc).toContain('<g pointerEvents="none" data-package-style={style}>');

    // Schematic independent label interaction & context menu
    expect(schSrc).toContain('selectedLabelNodeId');
    expect(schSrc).toContain('data-testid="sch-ctx-move-label"');
    expect(schSrc).toContain('data-testid="sch-ctx-delete-label"');
    expect(schSrc).toContain('data-testid="sch-ctx-restore-label"');
    expect(schSymSrc).toContain('!node.labelHidden');
    expect(schSymSrc).toContain('onContextMenuLabel');
  });
});
