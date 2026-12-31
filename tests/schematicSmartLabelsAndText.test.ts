/**
 * CircuitLoft — 2D Schematic Smart Pin/Wire-Aware Label Placement & Free Text Annotations Suite
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseVclab, serializeVclab } from '../src/core/projectFile';
import {
  SCHEMATIC_ANNOTATION_SIZE_PRESETS,
  SCHEMATIC_FONT_FAMILIES,
  SCHEMATIC_FONT_ORDER,
  VIRTUAL_SCHEMATIC_IDS,
  computeSmartLabelPlacement,
  getSchematicSymbolDef,
  segmentIntersectsBox,
  type SchematicSymbolNode,
  type SchematicWireEdge,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';
import { SchematicSymbolSvg } from '../src/ui/SchematicCanvasSymbols';
import { SchematicAnnotationSvg, SchematicStudioView } from '../src/ui/SchematicStudioView';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function makeNode(
  overrides: Partial<SchematicSymbolNode> & Pick<SchematicSymbolNode, 'id' | 'catalogId' | 'designator'>
): SchematicSymbolNode {
  return {
    value: '1 kΩ',
    x: 300,
    y: 260,
    rotationDeg: 0,
    ...overrides,
  };
}

describe('2D Schematic — 1. Pin-Aware & Wire-Aware Smart Label Placement', () => {
  it('places horizontal resistor label on top and automatically shifts vertical (90°/270°) resistor label to right/left away from leads & wires', () => {
    const def = getSchematicSymbolDef('res-family-carbon-025w');

    const horiz = makeNode({ id: 'r0', catalogId: 'res-family-carbon-025w', designator: 'R1', rotationDeg: 0 });
    const p0 = computeSmartLabelPlacement(horiz, def, [], []);
    expect(p0.side).toBe('top');
    expect(p0.penalty).toBeLessThan(10);

    const vert90 = makeNode({ id: 'r90', catalogId: 'res-family-carbon-025w', designator: 'R1', rotationDeg: 90 });
    const vertWireTop: SchematicWireEdge = {
      id: 'w_top',
      waypoints: [],
      points: [
        [300, 140],
        [300, 220],
      ],
    };
    const vertWireBot: SchematicWireEdge = {
      id: 'w_bot',
      waypoints: [],
      points: [
        [300, 300],
        [300, 380],
      ],
    };
    const p90 = computeSmartLabelPlacement(vert90, def, [vertWireTop, vertWireBot], []);
    expect(['right', 'left']).toContain(p90.side);
    expect(segmentIntersectsBox(300, 140, 300, 220, p90.box, 2)).toBe(false);
    expect(segmentIntersectsBox(300, 300, 300, 380, p90.box, 2)).toBe(false);

    const vert270 = makeNode({ id: 'r270', catalogId: 'res-family-carbon-025w', designator: 'R1', rotationDeg: 270 });
    const p270 = computeSmartLabelPlacement(vert270, def, [vertWireTop, vertWireBot], []);
    expect(['right', 'left']).toContain(p270.side);
    expect(segmentIntersectsBox(300, 140, 300, 220, p270.box, 2)).toBe(false);
  });

  it('dodges real wires on the right side of a vertical resistor by automatically choosing the clear left side', () => {
    const def = getSchematicSymbolDef('res-family-carbon-025w');
    const vert = makeNode({ id: 'r1', catalogId: 'res-family-carbon-025w', designator: 'R1', value: '10 kΩ', rotationDeg: 90 });
    // Run a busy vertical wire directly through the right-side label zone (x = 340, y = 220..300)
    const blockingRightWire: SchematicWireEdge = {
      id: 'w_right_bus',
      waypoints: [],
      points: [
        [340, 200],
        [340, 320],
      ],
    };

    const placement = computeSmartLabelPlacement(vert, def, [blockingRightWire], []);
    expect(placement.side).toBe('left');
    expect(segmentIntersectsBox(340, 200, 340, 320, placement.box, 2)).toBe(false);
  });

  it('adapts cleanly for rotated DC sources, mirrored BJTs, neighboring components, and 4-sided Op-Amps', () => {
    // 1. DC PSU: 0° has pins top/bottom -> left; 90° has pins left/right -> top/bottom
    const psuDef = getSchematicSymbolDef(VIRTUAL_SCHEMATIC_IDS.DC_PSU);
    const psu0 = makeNode({
      id: 'v0',
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      designator: 'V1',
      value: '5 V',
      sourceKind: 'dc-psu',
      rotationDeg: 0,
    });
    expect(computeSmartLabelPlacement(psu0, psuDef, [], []).side).toBe('left');

    const psu90 = { ...psu0, rotationDeg: 90 as const };
    const psu90Place = computeSmartLabelPlacement(psu90, psuDef, [], []);
    expect(['top', 'bottom']).toContain(psu90Place.side);

    // 2. BJT: 0° has pins left/top/bottom -> right; mirrored (X) has pins right/top/bottom -> left!
    const bjtDef = getSchematicSymbolDef('bjt-2n2222');
    const bjt0 = makeNode({ id: 'q1', catalogId: 'bjt-2n2222', designator: 'Q1', value: '2N2222', rotationDeg: 0 });
    expect(computeSmartLabelPlacement(bjt0, bjtDef, [], []).side).toBe('right');
    const bjtMirrored = { ...bjt0, mirrored: true };
    expect(computeSmartLabelPlacement(bjtMirrored, bjtDef, [], []).side).toBe('left');

    // 3. Neighbor blocking top of a horizontal resistor -> automatically shifts to bottom!
    const resDef = getSchematicSymbolDef('res-family-carbon-025w');
    const resMid = makeNode({ id: 'rm', catalogId: 'res-family-carbon-025w', designator: 'R2', x: 300, y: 260, rotationDeg: 0 });
    const neighborAbove = makeNode({
      id: 'r_above',
      catalogId: 'res-family-carbon-025w',
      designator: 'R3',
      x: 300,
      y: 220,
      rotationDeg: 0,
    });
    expect(computeSmartLabelPlacement(resMid, resDef, [], [neighborAbove]).side).toBe('bottom');

    // 4. 4-sided Op-Amp (pins on left, right, top, bottom) -> selects conflict-free corner!
    const opampDef = getSchematicSymbolDef('ic-lm741');
    const opamp = makeNode({ id: 'u1', catalogId: 'ic-lm741', designator: 'U1', value: 'LM741', rotationDeg: 0 });
    const opPlace = computeSmartLabelPlacement(opamp, opampDef, [], []);
    expect(['top-right', 'bottom-right']).toContain(opPlace.side);
  });

  it('renders upright horizontal label with background stroke halo & manual labelOffset that resets on rotate', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    const added = store.addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 300,
      y: 260,
      rotationDeg: 90,
      value: '2.2 kΩ',
    });

    store.updateSchematicNodeProps(added.id, { labelOffset: { dx: 18, dy: -12 } });
    let node = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === added.id)!;
    expect(node.labelOffset).toEqual({ dx: 18, dy: -12 });

    const def = getSchematicSymbolDef(node.catalogId);
    const smart = computeSmartLabelPlacement(node, def, [], []);
    const html = renderToStaticMarkup(
      React.createElement(
        'svg',
        null,
        React.createElement(SchematicSymbolSvg, {
          node,
          theme: 'dark',
          selected: false,
          wireMode: false,
          hoveredPinKey: null,
          activeWireStartKey: null,
          labelPlacement: smart,
        })
      )
    );
    expect(html).toContain(`data-testid="sch-label-${node.id}"`);
    expect(html).toContain(`data-label-side="${smart.side}"`);
    expect(html).toContain('data-label-offset="custom"');
    expect(html).toContain('paint-order:stroke');
    expect(html).toContain(`x="${smart.x + 18}"`);

    // Rotating the component clears manual labelOffset so smart placement re-engages!
    store.rotateSchematicNode(added.id, 90);
    node = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === added.id)!;
    expect(node.rotationDeg).toBe(180);
    expect(node.labelOffset).toBeUndefined();
  });
});

describe('2D Schematic — 2. Free Text Annotations (`SchematicTextAnnotation`)', () => {
  it('defines all 4 distinct standard fonts and size presets', () => {
    expect(SCHEMATIC_FONT_ORDER).toEqual(['sans', 'mono', 'serif', 'cad']);
    expect(SCHEMATIC_FONT_FAMILIES.sans.css).toContain('Vazirmatn');
    expect(SCHEMATIC_FONT_FAMILIES.mono.css).toContain('JetBrains Mono');
    expect(SCHEMATIC_FONT_FAMILIES.serif.css).toContain('Georgia');
    expect(SCHEMATIC_FONT_FAMILIES.cad.css).toContain('Bahnschrift');
    expect(SCHEMATIC_ANNOTATION_SIZE_PRESETS).toEqual([10, 12, 14, 18, 24, 32]);
  });

  it('supports CRUD, size clamping (8..64), duplicate, move, Undo/Redo, and .vclab round-trip persistence', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();

    const created = store.addSchematicAnnotation({
      text: 'طبقه تقویت‌کننده ورودی\nGain = -10 V/V',
      x: 240,
      y: 120,
      fontFamily: 'sans',
      fontSizePx: 18,
      color: '#38bdf8',
      bold: true,
      italic: false,
      framed: true,
    });
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(1);
    expect(created.fontSizePx).toBe(18);

    // Update font, italic, and clamp out-of-range size
    store.updateSchematicAnnotation(created.id, {
      fontFamily: 'mono',
      fontSizePx: 120,
      italic: true,
    });
    let ann = useStudioStore.getState().schematicDoc.annotations![0];
    expect(ann.fontFamily).toBe('mono');
    expect(ann.fontSizePx).toBe(64);
    expect(ann.italic).toBe(true);

    // Move & duplicate
    store.moveSchematicAnnotation(created.id, 300, 160);
    ann = useStudioStore.getState().schematicDoc.annotations![0];
    expect(ann.x).toBe(300);
    expect(ann.y).toBe(160);

    const dup = store.duplicateSchematicAnnotation(created.id);
    expect(dup).not.toBeNull();
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(2);

    // Undo removes duplicate, Redo restores duplicate
    expect(store.schematicUndo()).toBe(true);
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(1);
    expect(store.schematicRedo()).toBe(true);
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(2);

    // Export -> serialize -> parse -> load .vclab preserves annotations 100%!
    const exported = store.exportVclabProject();
    expect(exported.schematic2d.annotations).toHaveLength(2);
    const parsed = parseVclab(serializeVclab(exported));
    expect(parsed.valid).toBe(true);
    expect(parsed.project?.schematic2d.annotations).toHaveLength(2);

    store.clearSchematic();
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(0);

    store.loadVclabProject(parsed.project!);
    const restored = useStudioStore.getState().schematicDoc.annotations ?? [];
    expect(restored).toHaveLength(2);
    expect(restored[0].text).toContain('طبقه تقویت‌کننده ورودی');
    expect(restored[0].fontFamily).toBe('mono');
    expect(restored[0].framed).toBe(true);

    // Delete annotation cleanly
    store.removeSchematicAnnotation(restored[0].id);
    expect(useStudioStore.getState().schematicDoc.annotations).toHaveLength(1);
  });

  it('renders Text tool (T) button, SVG multiline annotations with RTL/LTR support, and floating format bar hooks in SchematicStudioView', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    const added = store.addSchematicAnnotation({
      text: 'منبع تغذیه ۵ ولت\nLine 2',
      x: 200,
      y: 140,
      fontFamily: 'cad',
      fontSizePx: 16,
      bold: true,
      framed: true,
    });

    const viewHtml = renderToStaticMarkup(React.createElement(SchematicStudioView));
    expect(viewHtml).toContain('data-testid="schematic-tool-text"');
    expect(viewHtml).toContain('data-testid="sch-ess-text"');

    // Render SVG annotation directly for deterministic SSR markup verification (Zustand v5 SSR reads initial state)
    const annSvg = renderToStaticMarkup(
      React.createElement(
        'svg',
        null,
        React.createElement(SchematicAnnotationSvg, {
          annotation: added,
          selected: true,
          theme: 'dark',
          ink: '#e2e8f0',
          inkMuted: '#94a3b8',
          fill: '#070c14',
          selectedGlow: '#38bdf8',
        })
      )
    );
    expect(annSvg).toContain(`data-testid="sch-annotation-${added.id}"`);
    expect(annSvg).toContain('data-font-family="cad"');
    expect(annSvg).toContain('data-font-size="16"');
    expect(annSvg).toContain('direction="rtl"');
    expect(annSvg).toContain('منبع تغذیه ۵ ولت');
    expect(annSvg).toContain('Line 2');
    expect(annSvg).toContain('Bahnschrift');

    const src = fs.readFileSync(
      path.resolve(PROJECT_ROOT, 'src/ui/SchematicStudioView.tsx'),
      'utf-8'
    );
    expect(src).toContain('data-testid="schematic-annotations-layer"');
    expect(src).toContain('data-testid="sch-text-format-bar"');
    expect(src).toContain('data-testid="sch-text-inline-editor"');
    expect(src).toContain('data-testid="sch-ctx-add-text"');
    expect(src).toContain('data-testid="sch-ctx-reset-label"');
  });
});
