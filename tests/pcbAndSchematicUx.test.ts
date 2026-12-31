/**
 * CircuitLoft — Phase 55 (Mission 5) Unit Tests
 *
 * Verifies:
 * 1. Viewport-clamped RTL/LTR context menu positioning (`clampContextMenuPosition`)
 * 2. 2D Schematic mirror (`mirrorSchematicNode` + `getSchematicPinWorldPos`), duplicate
 *    (`duplicateSchematicNode`), and right-click context menu wiring
 * 3. 2D PCB trace layer flip (`flipPcbTraceLayer` + store `pcbFlipTraceLayer`), library
 *    3D GLB paths, and 2D context menu + ghost helper badge
 * 4. 2D PCB package orientation classification & Pin-1 pad resolution across all package families
 * 5. Pure "3D Output" mode in `PcbEngine3D` (full-board instant default + `showFullBoard()`)
 *    and complete removal of legacy step-by-step assembly panels from `PcbStudioView.tsx`
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildPreviewFootprintFromCatalog,
  buildSamplePcbCircuit,
  createBlankPcbBoard,
  flipPcbTraceLayer,
  listPcbLibraryParts,
} from '../src/core/pcb';
import { getSchematicPinWorldPos } from '../src/core/schematic/pinDefinitions';
import type { SchematicSymbolNode } from '../src/core/schematic/types';
import { PcbEngine3D } from '../src/engine3d/PcbEngine3D';
import { getTranslations } from '../src/i18n/translations';
import { useStudioStore } from '../src/store/useStudioStore';
import { clampContextMenuPosition } from '../src/ui/contextMenuClamp';
import { classifyPcbSilkPackageStyle, resolvePin1Pad } from '../src/ui/PcbOrientationGraphics';
import { PcbPartsLibraryModal } from '../src/ui/PcbPartsLibraryModal';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('Phase 55 — Context Menu Viewport Clamping (RTL & LTR)', () => {
  it('keeps menu inside viewport bounds on both LTR and RTL layouts', () => {
    const ltrEdge = clampContextMenuPosition(1260, 700, 256, 280, 1280, 720, 8, false);
    expect(ltrEdge.left).toBeGreaterThanOrEqual(8);
    expect(ltrEdge.left + 256).toBeLessThanOrEqual(1280 - 8);
    expect(ltrEdge.top).toBeGreaterThanOrEqual(8);
    expect(ltrEdge.top + 280).toBeLessThanOrEqual(720 - 8);

    const rtlMid = clampContextMenuPosition(600, 200, 256, 200, 1280, 720, 8, true);
    // RTL opens cleanly to the left of the pointer cursor
    expect(rtlMid.left).toBe(600 - 256);
    expect(rtlMid.top).toBe(200);

    const rtlLeftEdge = clampContextMenuPosition(40, 10, 256, 200, 1280, 720, 8, true);
    expect(rtlLeftEdge.left).toBeGreaterThanOrEqual(8);
    expect(rtlLeftEdge.top).toBeGreaterThanOrEqual(8);
  });
});

describe('Phase 55 — 2D Schematic Mirror, Duplicate & Right-Click Context Menu', () => {
  it('mirrors schematic pin world coordinates horizontally when node.mirrored is true', () => {
    const baseNode: SchematicSymbolNode = {
      id: 'node-opamp-1',
      catalogId: 'ic-lm741',
      designator: 'U1',
      value: 'LM741',
      x: 400,
      y: 300,
      rotationDeg: 0,
      mirrored: false,
    };
    const mirroredNode: SchematicSymbolNode = { ...baseNode, mirrored: true };

    const normalPos = getSchematicPinWorldPos(baseNode, '3');
    const mirroredPos = getSchematicPinWorldPos(mirroredNode, '3');
    expect(normalPos).not.toBeNull();
    expect(mirroredPos).not.toBeNull();
    if (normalPos && mirroredPos) {
      // Mirrored X must be symmetric about node.x = 400 and flip left <-> right
      expect(mirroredPos.x).toBeCloseTo(2 * baseNode.x - normalPos.x, 4);
      expect(mirroredPos.y).toBeCloseTo(normalPos.y, 4);
      expect(normalPos.side).toBe('left');
      expect(mirroredPos.side).toBe('right');
    }

    const normalOut = getSchematicPinWorldPos(baseNode, '6');
    const mirroredOut = getSchematicPinWorldPos(mirroredNode, '6');
    expect(normalOut?.side).toBe('right');
    expect(mirroredOut?.side).toBe('left');
  });

  it('supports mirrorSchematicNode and duplicateSchematicNode in studio store', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    const added = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 260,
      y: 220,
    });
    expect(added).not.toBeNull();
    const addedId = added!.id;

    useStudioStore.getState().mirrorSchematicNode(addedId);
    let doc = useStudioStore.getState().schematicDoc;
    const orig = doc?.nodes.find((n) => n.id === addedId);
    expect(orig?.mirrored).toBe(true);

    const dup = useStudioStore.getState().duplicateSchematicNode(addedId);
    expect(dup).not.toBeNull();
    expect(dup!.id).not.toBe(addedId);

    doc = useStudioStore.getState().schematicDoc;
    const storedDup = doc?.nodes.find((n) => n.id === dup!.id);
    expect(storedDup).toBeDefined();
    expect(storedDup?.catalogId).toBe('res-family-carbon-025w');
    expect(storedDup?.designator).not.toBe(orig?.designator);
    expect(storedDup?.x).not.toBe(orig?.x);
  });

  it('wires full CST-style right-click context menu in SchematicStudioView.tsx', () => {
    const src = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicStudioView.tsx'),
      'utf8'
    );
    expect(src).toContain('data-testid="schematic-context-menu"');
    expect(src).toContain('mirrorSchematicNode');
    expect(src).toContain('duplicateSchematicNode');
  });
});

describe('Phase 55 — 2D PCB Trace Flip, Library 3D GLBs & Package Orientation Markers', () => {
  it('flips a copper trace segment cleanly between F.Cu and B.Cu via core helper and store action', () => {
    const sample = buildSamplePcbCircuit('ne555-blinker');
    expect(sample.traces.length).toBeGreaterThan(0);
    const targetTrace = sample.traces[0];
    const origLayer = targetTrace.layer;
    const expectedLayer = origLayer === 'F.Cu' ? 'B.Cu' : 'F.Cu';

    const flipped = flipPcbTraceLayer(sample, targetTrace.id);
    const updated = flipped.traces.find((t) => t.id === targetTrace.id);
    expect(updated?.layer).toBe(expectedLayer);

    // Also verify Zustand store action updates pcbDoc cleanly
    useStudioStore.getState().loadSamplePcb('ne555-blinker');
    const storeDocBefore = useStudioStore.getState().pcbDoc!;
    const tr0 = storeDocBefore.traces[0];
    useStudioStore.getState().pcbFlipTraceLayer(tr0.id);
    const storeDocAfter = useStudioStore.getState().pcbDoc!;
    const trAfter = storeDocAfter.traces.find((t) => t.id === tr0.id);
    expect(trAfter?.layer).toBe(tr0.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu');
  });

  it('provides a valid GLB model path for every commercial PCB library part including KF301 terminals', () => {
    const parts = listPcbLibraryParts();
    expect(parts.length).toBeGreaterThan(20);
    for (const part of parts) {
      expect(part.glbPath).toMatch(/^\/models\/.+\.glb$/);
      const glbDiskPath = path.join(PROJECT_ROOT, 'public', part.glbPath.replace(/^\//, ''));
      expect(fs.existsSync(glbDiskPath), `Missing GLB file on disk: ${part.glbPath}`).toBe(true);
    }
    const pwrTerm = parts.find((p) => p.catalogId === 'pcb-header-pwr-2pin');
    expect(pwrTerm?.glbPath).toBe('/models/pcb_kf301_2p.glb');
  });

  it('classifies all physical PCB package styles & resolves Pin 1 cleanly for 2D silkscreen markers', () => {
    const cases: Array<[string, string]> = [
      ['ic-ne555', 'dip'],
      ['pcb-header-pwr-2pin', 'terminal'],
      ['reg-lm7805', 'to220'],
      ['mosfet-irlz44n', 'to220'],
      ['bjt-bc547b', 'to92'],
      ['diode-tl431', 'to92'],
      ['led-red', 'led'],
      ['cap-family-low-esr-smps', 'cap-elec'],
      ['cap-elec-100u', 'cap-elec'],
      ['diode-1n4007', 'diode'],
      ['sw-tactile', 'multi-corner'],
      ['diode-bridge-db107', 'multi-corner'],
    ];

    for (const [catalogId, expectedStyle] of cases) {
      const fp = buildPreviewFootprintFromCatalog(catalogId, 'U1');
      expect(fp, `Preview footprint missing for ${catalogId}`).not.toBeNull();
      expect(classifyPcbSilkPackageStyle(fp!), `Package style mismatch for ${catalogId}`).toBe(
        expectedStyle
      );
      const pin1 = resolvePin1Pad(fp!);
      expect(pin1, `Missing Pin 1 pad for ${catalogId}`).not.toBeNull();
    }
  });

  it('wires 2D PCB right-click context menu and ghost orientation helper pill in PcbCanvas2D.tsx', () => {
    const src = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'ui', 'PcbCanvas2D.tsx'), 'utf8');
    expect(src).toContain('data-testid="pcb-context-menu"');
    expect(src).toContain('data-testid="pcb-place-ghost-badge"');
    expect(src).toContain('PcbFootprintSilkscreenMarks');
  });
});

describe('Phase 55 — Pure "3D Output" PCB Viewer (No Step-by-Step Assembly Clutter)', () => {
  it('defaults PcbEngine3D to full-board instant mode and preserves showFullBoard() / setAssemblyStep() API', () => {
    const sampleDoc = buildSamplePcbCircuit('ne555-blinker');
    const maxStep = sampleDoc.assemblySteps.length - 1;
    expect(maxStep).toBeGreaterThan(0);

    const engine = new PcbEngine3D();
    expect(engine.isFullBoardMode()).toBe(true);

    engine.setDocument(sampleDoc);
    expect(engine.getAssemblyStep()).toBe(maxStep);
    expect(engine.isFullBoardMode()).toBe(true);

    // Backwards-compatible legacy API still works without throwing
    engine.setAssemblyStep(0);
    expect(engine.isFullBoardMode()).toBe(false);
    expect(engine.getAssemblyStep()).toBe(0);

    // Restoring pure 3D Output jumps straight back to full board
    engine.showFullBoard();
    expect(engine.isFullBoardMode()).toBe(true);
    expect(engine.getAssemblyStep()).toBe(maxStep);

    engine.dispose();
  });

  it('removes all legacy step-by-step assembly UI from PcbStudioView.tsx and exposes pure 3D Output controls', () => {
    const viewSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbStudioView.tsx'),
      'utf8'
    );
    // Legacy assembly clutter MUST be completely gone
    expect(viewSrc).not.toContain('pcb-assembly-panel');
    expect(viewSrc).not.toContain('pcb-playback-bar');
    expect(viewSrc).not.toContain('pcb-current-step-badge');
    expect(viewSrc).not.toContain('autoPlaying');
    expect(viewSrc).not.toContain('buildPcbAssemblySteps');

    // Pure 3D Output controls MUST be present
    expect(viewSrc).toContain('data-testid="pcb-3d-pure-output"');
    expect(viewSrc).toContain('data-testid="pcb-3d-save-png-btn"');
    expect(viewSrc).toContain('data-testid="pcb-3d-back-2d-btn"');
    expect(viewSrc).toContain('data-testid="pcb-footprint-3d-popover"');
    expect(viewSrc).toContain('engine.showFullBoard()');

    // Bilingual 3D Output tab label check
    expect(getTranslations('fa').pcbTab3D).toBe('خروجی سه‌بعدی');
    expect(getTranslations('en').pcbTab3D).toBe('3D Output');
  });
});

describe('Phase 57 — PCB Slim Single-Row OrCAD Topbar, Full-Page Parts Library Modal & Zero Clutter', () => {
  it('removes floating tool/layer dock and corner zoom box from PcbCanvas2D.tsx', () => {
    const canvasSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbCanvas2D.tsx'),
      'utf8'
    );
    expect(canvasSrc).not.toContain('vc-pcb-2d-dock');
    expect(canvasSrc).not.toContain('pcb-2d-tool-dock');
    expect(canvasSrc).not.toContain('vc-pcb-2d-zoom-bar');
    expect(canvasSrc).toContain('PcbCanvas2DHandle');
  });

  it('uses a slim single-row topbar in PcbStudioView.tsx with Sample Boards, extra tabs, and floating corner boxes removed', () => {
    const pcbSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbStudioView.tsx'),
      'utf8'
    );
    // Multi-tab CST ribbon, Sample Boards UI, and floating corner boxes are completely removed
    expect(pcbSrc).not.toContain('data-testid="pcb-cst-ribbon"');
    expect(pcbSrc).not.toContain('pcb-ribbon-tab-');
    expect(pcbSrc).not.toContain('data-testid="pcb-sample-');
    expect(pcbSrc).not.toContain('ne555-blinker');
    expect(pcbSrc).not.toContain('loadSamplePcb');
    expect(pcbSrc).not.toContain('vc-pcb-side-panel');
    expect(pcbSrc).toContain('data-testid="pcb-fab-drawer-btn"');
    expect(pcbSrc).toContain('data-testid="pcb-fab-drawer"');
    expect(pcbSrc).not.toContain('vc-pcb-3d-info-pill');
    expect(pcbSrc).not.toContain('PcbPartLibraryPanel');

    // Slim single-row topbar with full-page PCB Parts Library modal trigger & pure 3D Output CTA
    expect(pcbSrc).toContain('data-testid="pcb-single-topbar"');
    expect(pcbSrc).toContain('data-testid="pcb-open-library-btn"');
    expect(pcbSrc).toContain('PcbPartsLibraryModal');
    expect(pcbSrc).toContain('data-testid="pcb-tool-select"');
    expect(pcbSrc).toContain('data-testid="pcb-tool-route"');
    expect(pcbSrc).toContain('data-testid="pcb-tool-via"');
    expect(pcbSrc).toContain('data-testid="pcb-layer-fcu"');
    expect(pcbSrc).toContain('data-testid="pcb-layer-bcu"');
    expect(pcbSrc).toContain('data-testid="pcb-zoom-fit-btn"');
    expect(pcbSrc).toContain('data-testid="pcb-tab-3d"');
  });

  it('implements full-page PcbPartsLibraryModal.tsx with clear Selected state, 3D GLB preview, and Elements/Fab tabs', () => {
    const modalSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbPartsLibraryModal.tsx'),
      'utf8'
    );
    expect(modalSrc).toContain('data-testid="pcb-parts-library-modal"');
    expect(modalSrc).toContain('data-testid="pcb-lib-tab-parts"');
    expect(modalSrc).toContain('data-testid="pcb-lib-tab-elements"');
    expect(modalSrc).toContain('data-testid="pcb-lib-tab-fab"');
    expect(modalSrc).toContain('data-testid="pcb-lib-selected-badge"');
    expect(modalSrc).toContain('data-testid="pcb-lib-place-cta"');
    expect(modalSrc).toContain('Model3DPreviewCanvas');
    expect(modalSrc).toContain('MiniPcbOrientationDiagram');
    expect(modalSrc).toContain('PcbFabPanel');
    expect(modalSrc).toContain('pcb-header-pwr-2pin');
  });

  it('guarantees 100% CSS class parity across all PCB UI components and unclipped fixed-anchor topbar popovers', () => {
    const css = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'styles', 'studio.css'),
      'utf8'
    );
    const pcbUiFiles = [
      'PcbStudioView.tsx',
      'PcbPartsLibraryModal.tsx',
      'PcbCanvas2D.tsx',
      'PcbFabPanel.tsx',
    ];
    const missing: string[] = [];
    for (const file of pcbUiFiles) {
      const src = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'ui', file), 'utf8');
      const classes = new Set(src.match(/vc-[a-z0-9-]+/g) ?? []);
      for (const cls of classes) {
        const re = new RegExp(`\\.${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s,:\\.\\{\\[]`);
        if (!re.test(css)) {
          missing.push(`${file}: .${cls}`);
        }
      }
    }
    expect(missing).toEqual([]);

    // Fixed-anchor popovers sit outside the horizontal-scrolling topbar so they are never clipped
    const pcbSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbStudioView.tsx'),
      'utf8'
    );
    expect(pcbSrc).toContain('vc-pcb-fixed-popover');
    expect(pcbSrc).toContain('computeFixedPopoverPos');
    // Layer pills style visible / hidden / active-draw / active-pour explicitly
    expect(css).toContain('.vc-slim-layer-pill.fcu.active-draw');
    expect(css).toContain('.vc-slim-layer-pill.bcu.active-draw');
    expect(css).toContain('.vc-slim-layer-pill.active-pour');
    expect(css).toContain('.vc-pcb-lib-detail-3d-stage');
  });

  it('renders PcbPartsLibraryModal cleanly across all 3 tabs (Parts, Elements & Tools, Board Fab & IPC-2221)', () => {
    const doc = createBlankPcbBoard({ widthMm: 80, heightMm: 60 });
    const baseProps = {
      open: true,
      lang: 'fa' as const,
      theme: 'dark' as const,
      doc,
      placingCatalogId: null,
      activeTool: 'select' as const,
      activeLayer: 'F.Cu' as const,
      highlightedNetId: null,
      manualTraceWidthMm: 0.32,
      previewPaused: true,
      onStartPlacePart: () => {},
      onActivateTool: () => {},
      onSelectCopperLayer: () => {},
      onChangeManualTraceWidth: () => {},
      onResizeBoard: () => {},
      onUpdateFabSpec: () => {},
      onSetSoldermask: () => {},
      onApplyIpcToNet: () => {},
      onHighlightNet: () => {},
      onDeleteNetTraces: () => {},
      onClose: () => {},
    };

    const partsHtml = renderToStaticMarkup(
      React.createElement(PcbPartsLibraryModal, { ...baseProps, initialTab: 'parts' })
    );
    expect(partsHtml).toContain('data-testid="pcb-parts-library-modal"');
    expect(partsHtml).toContain('data-testid="pcb-lib-selected-badge"');
    expect(partsHtml).toContain('vc-pcb-lib-detail-3d-stage');
    expect(partsHtml).toContain('data-testid="pcb-lib-place-cta"');

    const elementsHtml = renderToStaticMarkup(
      React.createElement(PcbPartsLibraryModal, { ...baseProps, initialTab: 'elements' })
    );
    expect(elementsHtml).toContain('data-testid="pcb-lib-elements-panel"');
    expect(elementsHtml).toContain('data-testid="pcb-elem-kf301-btn"');
    expect(elementsHtml).toContain('data-testid="pcb-elem-via-btn"');
    expect(elementsHtml).toContain('data-testid="pcb-trace-width-input"');

    const fabHtml = renderToStaticMarkup(
      React.createElement(PcbPartsLibraryModal, { ...baseProps, initialTab: 'fab' })
    );
    expect(fabHtml).toContain('data-testid="pcb-lib-fab-panel"');
    expect(fabHtml).toContain('data-testid="pcb-soldermask-swatches"');
    expect(fabHtml).toContain('data-testid="pcb-efficiency-score"');
  });
});

describe('Phase 57 — 2D Schematic OrCAD/PSpice Topbar, Quick Essentials Rail, Zoom-Out 0.08 & Root Datasheet Fix', () => {
  it('replaces multi-tab ribbon with slim OrCAD bar + Quick Essentials rail, removes top-left props box & probes from right-click menu, and lowers min zoom to 0.08', () => {
    const schSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicStudioView.tsx'),
      'utf8'
    );
    const symSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicCanvasSymbols.tsx'),
      'utf8'
    );

    // Slim single-row OrCAD Capture / PSpice topbar + Quick Essentials rail
    expect(schSrc).toContain('data-testid="schematic-single-topbar"');
    expect(schSrc).toContain('data-testid="sch-quick-essentials-rail"');
    expect(schSrc).toContain('data-testid="sch-topbar-quick-search"');
    expect(schSrc).toContain('data-testid="sch-toggle-palette-btn"');
    expect(schSrc).toContain('data-testid="sch-profile-select"');
    expect(schSrc).toContain('data-testid="pspice-tool-probe-v"');
    expect(schSrc).toContain('data-testid="pspice-tool-probe-vdiff"');
    expect(schSrc).toContain('data-testid="pspice-tool-probe-i"');
    expect(schSrc).toContain('data-testid="pspice-tool-probe-w"');
    expect(schSrc).toContain('data-testid="sch-open-pspice-plot-btn"');
    expect(schSrc).toContain('data-testid="sch-open-scope-btn"');
    expect(schSrc).toContain('data-testid="sch-open-dmm-btn"');
    expect(schSrc).toContain('data-testid="sch-visual-mode-toggle"');
    // Redundant 9V battery rail item consolidated into adjustable V DC source (`bat-box-dc`)
    expect(schSrc).toContain("id: 'bat-box-dc'");
    expect(schSrc).toContain("catalogId: 'battery-box-dc'");

    // Old CST multi-tab ribbon, 3D sync buttons, bias V/I/W toggles, top-left floating props box, and component right-click probe items are GONE
    expect(schSrc).not.toContain('data-testid="schematic-cst-ribbon"');
    expect(schSrc).not.toContain('data-testid="schematic-sync-from-3d-btn"');
    expect(schSrc).not.toContain('data-testid="schematic-build-to-3d-btn"');
    expect(schSrc).not.toContain('data-testid="pspice-toggle-v"');
    expect(schSrc).not.toContain('data-testid="pspice-toggle-i"');
    expect(schSrc).not.toContain('data-testid="pspice-toggle-w"');
    expect(schSrc).not.toContain('data-testid="schematic-props-panel"');
    expect(schSrc).not.toContain('className="vc-sch-props');
    expect(schSrc).not.toContain('data-testid="sch-ctx-probe-v"');
    expect(schSrc).not.toContain('data-testid="sch-ctx-probe-i"');

    // Deep zoom-out to 8% (0.08) across all zoom paths
    expect(schSrc).toContain('export const SCHEMATIC_MIN_ZOOM = 0.08');
    expect(schSrc).not.toContain('Math.max(0.35');

    // PSpice smart double-click inline editor on value label + body datasheet modal
    expect(schSrc).toContain('data-testid="sch-inline-value-editor"');
    expect(schSrc).toContain('onDoubleClickValue={handleDoubleClickValue}');
    expect(symSrc).toContain('onDoubleClickValue');
    expect(symSrc).toContain("pointerEvents={isGhost ? 'none' : 'all'}");
  });

  it('mounts ComponentDatasheetModal at App root so it renders in schematic, pcb, learning, and 3D modes', () => {
    const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'App.tsx'), 'utf8');
    expect(appSrc).toContain('const datasheetModalNode =');
    // Root mount appears in schematic, learning, pcb, AND workbench branches
    const mountCount = (appSrc.match(/\{datasheetModalNode\}/g) ?? []).length;
    expect(mountCount).toBeGreaterThanOrEqual(4);

    const dsSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'ComponentDatasheetModal.tsx'),
      'utf8'
    );
    expect(dsSrc).toContain('schematicNodeId');
    expect(dsSrc).toContain('data-schematic-source-modal="true"');
    expect(dsSrc).toContain('isBattery9v');
  });

  it('opens ComponentDatasheetModal for 2D nodes without 3D componentId and applies inline/datasheet edits live (resistor, DC, AC, adjustable 9V battery)', () => {
    const s0 = useStudioStore.getState();
    s0.clearSchematic();
    s0.enterSchematicMode();

    // 1. Standalone 2D Resistor (NO 3D componentId)
    const resNode = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 240,
      y: 200,
      value: '1 kΩ',
      numericValue: 1000,
    });
    expect(resNode.componentId).toBeUndefined();

    useStudioStore.getState().openSchematicDatasheetModal(resNode.id, 'datasheet');
    expect(useStudioStore.getState().datasheetModal).toEqual({
      componentId: '',
      schematicNodeId: resNode.id,
      tab: 'datasheet',
    });

    // Inline / Datasheet value edit on standalone 2D node
    const editRes = useStudioStore.getState().updateSchematicNodeValue(resNode.id, '4.7k');
    expect(editRes.valid).toBe(true);
    let updatedRes = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === resNode.id)!;
    expect(updatedRes.numericValue).toBeCloseTo(4700, 1);
    expect(updatedRes.value).toBe('4.7 kΩ');

    // Parameter15 datasheet override directly on 2D node
    useStudioStore.getState().updateSchematicNodeProps(resNode.id, {
      params15: { ...(updatedRes.params15 ?? {}), tolerancePercent: 1 } as never,
      datasheetEdited: true,
    });
    updatedRes = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === resNode.id)!;
    expect(updatedRes.datasheetEdited).toBe(true);
    expect(updatedRes.params15?.tolerancePercent).toBe(1);

    // 2. Virtual DC Source & Virtual AC Source Datasheet editing
    const dcNode = useStudioStore.getState().addSchematicNode({
      catalogId: 'sym-dc-psu',
      x: 120,
      y: 200,
      sourceKind: 'dc-psu',
      voltageV: 5,
      value: '5 V',
      numericValue: 5,
    });
    useStudioStore.getState().openSchematicDatasheetModal(dcNode.id, 'datasheet');
    expect(useStudioStore.getState().datasheetModal?.schematicNodeId).toBe(dcNode.id);
    const dcEdit = useStudioStore.getState().updateSchematicNodeValue(dcNode.id, '12');
    expect(dcEdit.valid).toBe(true);
    const updatedDc = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === dcNode.id)!;
    expect(updatedDc.voltageV).toBeCloseTo(12, 3);
    expect(updatedDc.value).toBe('12 V');

    const acNode = useStudioStore.getState().addSchematicNode({
      catalogId: 'sym-ac-source',
      x: 120,
      y: 320,
      sourceKind: 'ac-source',
      voltageV: 5,
      freqHz: 1000,
      waveform: 'sine',
      value: '5 Vrms / 1 kHz',
    });
    useStudioStore.getState().openSchematicDatasheetModal(acNode.id, 'datasheet');
    expect(useStudioStore.getState().datasheetModal?.schematicNodeId).toBe(acNode.id);
    useStudioStore.getState().updateSchematicNodeProps(acNode.id, {
      voltageV: 10,
      freqHz: 2000,
      waveform: 'square',
    });
    const updatedAc = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === acNode.id)!;
    expect(updatedAc.voltageV).toBe(10);
    expect(updatedAc.freqHz).toBe(2000);
    expect(updatedAc.waveform).toBe('square');
    expect(updatedAc.value).toContain('10');

    // 3. Adjustable 9V Battery (`battery-9v-6f22`) in 2D Schematic
    const batNode = useStudioStore.getState().addSchematicNode({
      catalogId: 'battery-9v-6f22',
      x: 360,
      y: 200,
      value: '9 V',
      numericValue: 9,
      voltageV: 9,
    });
    useStudioStore.getState().openSchematicDatasheetModal(batNode.id, 'datasheet');
    expect(useStudioStore.getState().datasheetModal?.schematicNodeId).toBe(batNode.id);
    const batEdit = useStudioStore.getState().updateSchematicNodeValue(batNode.id, '12V');
    expect(batEdit.valid).toBe(true);
    const updatedBat = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === batNode.id)!;
    expect(updatedBat.voltageV).toBeCloseTo(12, 3);
    expect(updatedBat.params15?.nominalValue).toBeCloseTo(12, 3);
    expect(updatedBat.value).toBe('12 V');

    // Clean up modal and exit back cleanly
    useStudioStore.getState().closeDatasheetModal();
    expect(useStudioStore.getState().datasheetModal).toBeNull();
    useStudioStore.getState().exitSchematicMode();
  });
});

describe('Phase 59 — DC Battery Box, PSU Coarse/Fine Knobs, V± Probes, Datasheet Cleanup, Physical-2D & 3D Boot Fix', () => {
  it('enforces PSU Coarse (0–30 V integer steps) and strict single-turn Fine (0.0–0.9 V without wrapping)', () => {
    const store = useStudioStore.getState();
    store.setPsuVoltage(1, 5.0);
    expect(useStudioStore.getState().psu.ch1V).toBe(5.0);

    // Fine knob steps 0.0 -> 0.9 and stops at 0.9 without rolling into 6.0
    for (let i = 0; i < 15; i++) {
      useStudioStore.getState().stepPsuVoltageFine(1, 1);
    }
    expect(useStudioStore.getState().psu.ch1V).toBeCloseTo(5.9, 4);

    // Fine knob steps down to 5.0 and stops at 0.0 without dropping into 4.9
    for (let i = 0; i < 15; i++) {
      useStudioStore.getState().stepPsuVoltageFine(1, -1);
    }
    expect(useStudioStore.getState().psu.ch1V).toBeCloseTo(5.0, 4);

    // Coarse knob steps up to 30 V and caps cleanly at 30.0 V
    useStudioStore.getState().stepPsuVoltageFine(1, 4); // 5.4 V
    expect(useStudioStore.getState().psu.ch1V).toBeCloseTo(5.4, 4);
    useStudioStore.getState().stepPsuVoltageCoarse(1, 25); // 30.0 V max
    expect(useStudioStore.getState().psu.ch1V).toBe(30);
    useStudioStore.getState().stepPsuVoltageFine(1, 3); // stays 30.0 V
    expect(useStudioStore.getState().psu.ch1V).toBe(30);
    useStudioStore.getState().setPsuVoltage(1, 5.0);
  });

  it('assigns distinct colors to each V± differential probe, preserves reference node coords, and deletes pair cleanly', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    store.enterSchematicMode();

    const r1 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 200,
      y: 200,
      value: '1 kΩ',
      numericValue: 1000,
    });
    const r2 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 340,
      y: 200,
      value: '2 kΩ',
      numericValue: 2000,
    });

    const p1 = useStudioStore.getState().addSchematicProbe({
      kind: 'voltage-diff',
      nodeId: r1.id,
      pinId: '1',
      refNodeId: r1.id,
      refPinId: '2',
      refX: 220,
      refY: 200,
      label: 'V(R1.1−R1.2)',
      x: 180,
      y: 200,
    });
    const p2 = useStudioStore.getState().addSchematicProbe({
      kind: 'voltage-diff',
      nodeId: r2.id,
      pinId: '1',
      refNodeId: r2.id,
      refPinId: '2',
      refX: 360,
      refY: 200,
      label: 'V(R2.1−R2.2)',
      x: 320,
      y: 200,
    });

    expect(p1.refNodeId).toBe(r1.id);
    expect(p1.refPinId).toBe('2');
    expect(p1.refX).toBe(220);
    expect(p2.color).not.toBe(p1.color);

    // Removing the reference node also cleans up the paired differential probe
    useStudioStore.getState().removeSchematicNode(r1.id);
    const remaining = useStudioStore.getState().schematicDoc.probes ?? [];
    expect(remaining.some((p) => p.id === p1.id)).toBe(false);
    expect(remaining.some((p) => p.id === p2.id)).toBe(true);
    useStudioStore.getState().exitSchematicMode();
  });

  it('registers closed adjustable battery-box-dc in catalog, 2D Schematic, and 3D value editor (0.1–100 V)', () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    store.enterSchematicMode();

    const bat = useStudioStore.getState().addSchematicNode({
      catalogId: 'battery-box-dc',
      x: 180,
      y: 200,
      value: '10 V',
      numericValue: 10,
      voltageV: 10,
    });
    const edit = useStudioStore.getState().updateSchematicNodeValue(bat.id, '15.5V');
    expect(edit.valid).toBe(true);
    const updated = useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === bat.id)!;
    expect(updated.voltageV).toBeCloseTo(15.5, 3);
    expect(updated.value).toBe('15.5 V');
    useStudioStore.getState().exitSchematicMode();
  });

  it('removes left datasheet controls card, separates right-click Datasheet/Pinout, adds collapsible HUDs, and cleans ?mode=pcb in App.tsx', () => {
    const dsSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'ComponentDatasheetModal.tsx'),
      'utf8'
    );
    const schSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'SchematicStudioView.tsx'),
      'utf8'
    );
    const rigolHudSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'RigolMiniHud.tsx'),
      'utf8'
    );
    const instHudSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'InstrumentMiniHud.tsx'),
      'utf8'
    );
    const vpHudSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'ViewportHud.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'App.tsx'), 'utf8');

    // Top-left "تنظیمات و مقدار قطعه" box is gone in ComponentDatasheetModal (both 2D & 3D)
    expect(dsSrc).not.toContain('data-testid="ds-component-controls"');
    expect(dsSrc).not.toContain('className="vc-ds-col-right"');
    // Connected pin detection accounts for PSU, AC, DMM, RIGOL & 2D schematic wires
    expect(dsSrc).toContain('PSU CH1+');
    expect(dsSrc).toContain('DMM RED');
    expect(dsSrc).toContain('getSchematicPinWorldPos');
    // Direct click-to-edit value in datasheet header & 3D ViewportHud
    expect(dsSrc).toContain('data-testid="ds-header-value-btn"');
    expect(vpHudSrc).toContain('data-testid="hud-quick-value-pill"');
    // Separate right-click Datasheet & Connected Pins in 2D Schematic
    expect(schSrc).toContain('data-testid="sch-ctx-properties"');
    expect(schSrc).toContain('data-testid="sch-ctx-pinout"');
    // Collapsible bottom HUDs for RIGOL, PSU, AC, DMM
    expect(rigolHudSrc).toContain('data-testid="rigol-collapse-hud-btn"');
    expect(instHudSrc).toContain('data-testid="psu-collapse-hud-btn"');
    expect(instHudSrc).toContain('data-testid="ac-collapse-hud-btn"');
    expect(instHudSrc).toContain('data-testid="dmm-collapse-hud-btn"');
    // Clean URL ?mode= removal so app boots cleanly into 3D Workbench
    expect(appSrc).toContain("cleanUrl.searchParams.delete('mode')");
    expect(appSrc).toContain("appMode === 'workbench' && url.searchParams.has('mode')");
  });
});
