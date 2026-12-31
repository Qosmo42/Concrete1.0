import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildSavedPcbBlackBoxDefinition,
  checkSavedPcbUnsupportedMcus,
  evaluateBlackBoxICs,
  exportBlackBoxToJson,
  hasDynamicActiveBlackBox,
  isReal3dPcbBoardBlackBox,
  isSavedPcbBlackBox,
  parseBlackBoxImportJson,
  registerBlackBox,
  resetBlackBoxStates,
  unregisterBlackBox,
  type SavedPcbSourceDoc,
} from '../src/core/blackbox';
import { getCatalogDevice } from '../src/core/catalog';
import { buildPcbFromWorkbench, buildSamplePcbCircuit } from '../src/core/pcb';
import { makeHoleKey } from '../src/core/breadboardGeometry';
import { getBenchComponentLocalBounds } from '../src/core/workbenchCollision';
import { makeComponentPinEndpoint, type PlacedComponent } from '../src/core/types';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function makeSevenSegCounterPcbDoc(): SavedPcbSourceDoc {
  return {
    widthMm: 64,
    heightMm: 48,
    thicknessMm: 1.6,
    soldermask: 'teal',
    copperPour: true,
    boardName: '7-Seg Counter Board',
    gndNetId: 'NET_GND',
    routedNetCount: 5,
    footprints: [
      {
        id: 'fp_pwr',
        sourceComponentId: 'comp_pwr',
        catalogId: 'pcb-conn-kf301-2p',
        designator: 'J_PWR',
        partNumber: 'KF301-2P',
        value: '+5V DC',
        pcbConnectorKind: 'screw-tb',
        xMm: 10,
        yMm: 24,
        rotationDeg: 0,
        bodyWidthMm: 10.2,
        bodyHeightMm: 7.5,
        pads: [
          { pinId: 'VCC', pinName: '+5V', localXMm: 0, localYMm: -2.54, diameterMm: 2.0, drillMm: 1.1, netId: 'NET_VCC' },
          { pinId: 'GND', pinName: 'GND', localXMm: 0, localYMm: 2.54, diameterMm: 2.0, drillMm: 1.1, netId: 'NET_GND' },
        ],
      },
      {
        id: 'fp_ic',
        sourceComponentId: 'comp_ic',
        catalogId: 'ic-cd4026',
        designator: 'U1',
        partNumber: 'CD4026BE',
        value: 'CD4026',
        xMm: 28,
        yMm: 24,
        rotationDeg: 0,
        bodyWidthMm: 19.5,
        bodyHeightMm: 7.6,
        pads: [
          { pinId: '1', pinName: 'CLK', localXMm: -8.89, localYMm: 3.81, diameterMm: 1.5, drillMm: 0.85, netId: 'NET_CLK' },
          { pinId: '8', pinName: 'GND', localXMm: 8.89, localYMm: 3.81, diameterMm: 1.5, drillMm: 0.85, netId: 'NET_GND' },
          { pinId: '16', pinName: 'VCC', localXMm: -8.89, localYMm: -3.81, diameterMm: 1.5, drillMm: 0.85, netId: 'NET_VCC' },
        ],
      },
      {
        id: 'fp_seg',
        sourceComponentId: 'comp_seg',
        catalogId: 'display-7seg-5161as',
        designator: 'DS1',
        partNumber: '5161AS',
        value: '7-SEG',
        xMm: 48,
        yMm: 22,
        rotationDeg: 0,
        bodyWidthMm: 12.6,
        bodyHeightMm: 19.0,
        pads: [
          { pinId: 'a', pinName: 'A', localXMm: -2.54, localYMm: -7.62, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_SEGA' },
          { pinId: 'com1', pinName: 'COM', localXMm: 0, localYMm: -7.62, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_GND' },
        ],
      },
      {
        id: 'fp_led',
        sourceComponentId: 'comp_led',
        catalogId: 'led-red',
        designator: 'D1',
        partNumber: 'LED-5MM',
        value: 'Green',
        xMm: 48,
        yMm: 40,
        rotationDeg: 0,
        bodyWidthMm: 5.2,
        bodyHeightMm: 5.2,
        pads: [
          { pinId: 'A', pinName: 'A', localXMm: -1.27, localYMm: 0, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_LED' },
          { pinId: 'K', pinName: 'K', localXMm: 1.27, localYMm: 0, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_GND' },
        ],
      },
      {
        id: 'fp_r1',
        sourceComponentId: 'comp_r1',
        catalogId: 'res-family-metal-025w',
        designator: 'R1',
        partNumber: 'MF-0.25W-1%',
        value: '330 Ω',
        xMm: 28,
        yMm: 40,
        rotationDeg: 0,
        bodyWidthMm: 10.2,
        bodyHeightMm: 2.8,
        isTwoPinAxial: true,
        pads: [
          { pinId: '1', pinName: '1', localXMm: -5.08, localYMm: 0, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_VCC' },
          { pinId: '2', pinName: '2', localXMm: 5.08, localYMm: 0, diameterMm: 1.4, drillMm: 0.8, netId: 'NET_LED' },
        ],
      },
    ],
    traces: [
      { layer: 'F.Cu', widthMm: 0.45, x1: 10, y1: 21.46, x2: 19.11, y2: 20.19, netId: 'NET_VCC' },
      { layer: 'B.Cu', widthMm: 0.45, x1: 10, y1: 26.54, x2: 36.89, y2: 27.81, netId: 'NET_GND' },
      { layer: 'F.Cu', widthMm: 0.35, x1: 33.08, y1: 40, x2: 46.73, y2: 40, netId: 'NET_LED' },
    ],
    vias: [{ xMm: 22, yMm: 30, diameterMm: 0.9, drillMm: 0.45 }],
  };
}

const cleanupIds: string[] = [];

afterEach(() => {
  while (cleanupIds.length > 0) {
    const id = cleanupIds.pop();
    if (id) unregisterBlackBox(id);
  }
  resetBlackBoxStates();
});

describe('Dual-Mode Saved 3D PCB Board (Real 3D PCB on Bench vs Compact DIP IC)', () => {
  it('supports both board-3d (bench-component) and dip-ic (multi-pin-rigid) representations from the same PCB', () => {
    const doc = makeSevenSegCounterPcbDoc();
    const sourceComponents = [
      { id: 'comp_seg', params15: { sevenSegColor: 'green' } },
      { id: 'comp_led', params15: { ledColor: 'green' } },
      { id: 'comp_r1', bandCount: 5 as const },
    ];

    const boardDef = buildSavedPcbBlackBoxDefinition({
      name: '7-Seg Real PCB',
      doc,
      renderMode: 'board-3d',
      sourceComponents,
    });
    const dipDef = buildSavedPcbBlackBoxDefinition({
      name: '7-Seg DIP Chip',
      doc,
      renderMode: 'dip-ic',
    });

    registerBlackBox(boardDef);
    registerBlackBox(dipDef);
    cleanupIds.push(boardDef.id, dipDef.id);

    // 1. Real 3D PCB Board mode assertions
    expect(isSavedPcbBlackBox(boardDef)).toBe(true);
    expect(isReal3dPcbBoardBlackBox(boardDef)).toBe(true);
    expect(boardDef.pcbModuleSpec?.renderMode).toBe('board-3d');
    expect(boardDef.pcbModuleSpec?.footprints?.length).toBe(5);
    expect(boardDef.pcbModuleSpec?.traces?.length).toBe(3);
    expect(boardDef.pcbModuleSpec?.vias?.length).toBe(1);
    expect(boardDef.pcbModuleSpec?.boardPinPositions?.length).toBe(boardDef.pins.length);

    // Preserves source component colors & band count
    const segSnap = boardDef.pcbModuleSpec?.footprints?.find((f) => f.id === 'fp_seg');
    const ledSnap = boardDef.pcbModuleSpec?.footprints?.find((f) => f.id === 'fp_led');
    const resSnap = boardDef.pcbModuleSpec?.footprints?.find((f) => f.id === 'fp_r1');
    expect(segSnap?.sevenSegColor).toBe('green');
    expect(ledSnap?.ledColor).toBe('green');
    expect(resSnap?.bandCount).toBe(5);

    const boardCatalog = getCatalogDevice(boardDef.id);
    expect(boardCatalog).toBeDefined();
    expect(boardCatalog?.placementMode).toBe('bench-component');
    expect(boardCatalog?.straddlesTrench).toBe(false);
    expect(boardCatalog?.pins.length).toBe(boardDef.pins.length);

    // Dynamic ESD bench bounding box matches exact physical board dimensions (64 x 48 mm)
    const bounds = getBenchComponentLocalBounds(boardDef.id);
    expect(bounds.minY).toBe(0);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(0.064, 3);
    expect(bounds.maxZ - bounds.minZ).toBeCloseTo(0.048, 3);
    expect(bounds.maxY).toBeGreaterThan(0.01);

    // 2. Compact DIP IC mode assertions (backward-compatible breadboard chip)
    expect(isSavedPcbBlackBox(dipDef)).toBe(true);
    expect(isReal3dPcbBoardBlackBox(dipDef)).toBe(false);
    expect(dipDef.pcbModuleSpec?.renderMode).toBe('dip-ic');
    const dipCatalog = getCatalogDevice(dipDef.id);
    expect(dipCatalog?.placementMode).toBe('multi-pin-rigid');
    expect(dipCatalog?.straddlesTrench).toBe(true);
  });

  it('round-trips a Real 3D PCB board cleanly through .vcbbx.json export/import', () => {
    const doc = makeSevenSegCounterPcbDoc();
    const boardDef = buildSavedPcbBlackBoxDefinition({
      name: 'Exportable 7-Seg PCB',
      doc,
      renderMode: 'board-3d',
    });

    const json = exportBlackBoxToJson(boardDef);
    const parsed = parseBlackBoxImportJson(json);

    expect(parsed.pcbModuleSpec?.renderMode).toBe('board-3d');
    expect(parsed.pcbModuleSpec?.widthMm).toBe(64);
    expect(parsed.pcbModuleSpec?.heightMm).toBe(48);
    expect(parsed.pcbModuleSpec?.footprints?.length).toBe(5);
    expect(parsed.pcbModuleSpec?.traces?.length).toBe(3);
    expect(parsed.pcbModuleSpec?.boardPinPositions?.length).toBe(boardDef.pins.length);
  });

  it('places a Real 3D PCB directly on the 3D ESD workbench mat via placeBenchComponent', () => {
    const doc = makeSevenSegCounterPcbDoc();
    const boardDef = buildSavedPcbBlackBoxDefinition({
      name: 'Bench Placed 7-Seg PCB',
      doc,
      renderMode: 'board-3d',
    });
    const store = useStudioStore.getState();
    store.newProject();
    const saved = store.saveBlackBoxDefinition(boardDef);
    cleanupIds.push(saved.id);

    const placed = useStudioStore.getState().placeBenchComponent(saved.id, 0.16, 0.04, 0);
    expect(placed).not.toBeNull();
    expect(placed?.catalogId).toBe(saved.id);
    expect(placed?.benchPos?.[0]).toBeCloseTo(0.16, 4);
    expect(placed?.benchPos?.[1]).toBeCloseTo(0.04, 4);
    expect(placed?.pins.length).toBe(saved.pins.length);
    expect(placed?.pins.every((p) => p.boardId === '__comp__')).toBe(true);
  });

  it('keeps mounted 7-segment display & LED strictly dark when unpowered, and animates live when VCC/GND are powered', () => {
    const doc = makeSevenSegCounterPcbDoc();
    const boardDef = buildSavedPcbBlackBoxDefinition({
      name: 'Live Counter 7-Seg PCB',
      doc,
      renderMode: 'board-3d',
    });
    registerBlackBox(boardDef);
    cleanupIds.push(boardDef.id);

    const comp: PlacedComponent = {
      id: 'inst_pcb_live_1',
      catalogId: boardDef.id,
      designator: 'PCB1',
      value: boardDef.partCode,
      pins: [],
      benchPos: [0.15, 0.04],
      rotationDeg: 0,
    };

    const pinNets = new Map<string, Record<string, string>>([
      [comp.id, { VCC: 'NET_VCC', GND: 'NET_GND' }],
    ]);

    // 1. Strictly dark when unpowered (VCC = 0V)
    const unpowered = evaluateBlackBoxICs({
      components: [comp],
      compPinNets: pinNets,
      nodeVoltagesV: { NET_VCC: 0, NET_GND: 0 },
      connectedNetSet: new Set(['NET_VCC', 'NET_GND']),
      dtSec: 0.1,
      simTimeS: 0.1,
      allowClockEdges: true,
    });
    const offSnap = unpowered.blackboxStates[comp.id];
    expect(offSnap?.powered).toBe(false);
    expect(offSnap?.pcbVisuals?.sevenSegs['fp_seg']?.brightness).toBe(0);
    expect(offSnap?.pcbVisuals?.sevenSegs['fp_seg']?.digit).toBeNull();
    expect(offSnap?.pcbVisuals?.leds['fp_led']).toBe(0);

    // 2. Alive when powered with real +5V & 0V GND
    const powered0 = evaluateBlackBoxICs({
      components: [comp],
      compPinNets: pinNets,
      nodeVoltagesV: { NET_VCC: 5.0, NET_GND: 0.0 },
      connectedNetSet: new Set(['NET_VCC', 'NET_GND']),
      dtSec: 0.05,
      simTimeS: 0.05,
      allowClockEdges: true,
    });
    const onSnap0 = powered0.blackboxStates[comp.id];
    expect(onSnap0?.powered).toBe(true);
    expect(onSnap0?.pcbVisuals?.sevenSegs['fp_seg']?.brightness).toBeGreaterThan(0.5);
    expect(onSnap0?.pcbVisuals?.sevenSegs['fp_seg']?.digit).toBe(0);
    expect(onSnap0?.pcbVisuals?.leds['fp_led']).toBeGreaterThan(0.2);

    // 3. Autonomous CD4026 clock ticks forward over 4 × 0.25s frames (1.0s > 0.85s period) & signals dynamic animation ONLY when powered
    expect(hasDynamicActiveBlackBox([comp], unpowered.blackboxStates)).toBe(false);
    expect(hasDynamicActiveBlackBox([comp], powered0.blackboxStates)).toBe(true);
    let lastTick = powered0;
    for (let step = 1; step <= 4; step++) {
      lastTick = evaluateBlackBoxICs({
        components: [comp],
        compPinNets: pinNets,
        nodeVoltagesV: { NET_VCC: 5.0, NET_GND: 0.0 },
        connectedNetSet: new Set(['NET_VCC', 'NET_GND']),
        dtSec: 0.25,
        simTimeS: 0.05 + step * 0.25,
        allowClockEdges: true,
      });
    }
    expect(lastTick.blackboxStates[comp.id]?.pcbVisuals?.sevenSegs['fp_seg']?.digit).toBe(1);
  });

  it('wires both Save-to-3D mode cards in PcbStudioView and keeps PcbEngine3D isolated from workbench 3D engine', () => {
    const pcbViewSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/ui/PcbStudioView.tsx'),
      'utf8'
    );
    expect(pcbViewSrc).toContain('data-testid="pcb-save-mode-selector"');
    expect(pcbViewSrc).toContain('data-testid="pcb-save-mode-board-3d"');
    expect(pcbViewSrc).toContain('data-testid="pcb-save-mode-dip-ic"');
    expect(pcbViewSrc).toContain("useState<SavedPcbRenderMode>('board-3d')");

    // Guardrail #3: workbench ComponentRig & pcbBoardMesh MUST NOT import PcbEngine3D
    const rigSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/engine3d/ComponentRig.ts'),
      'utf8'
    );
    const boardMeshSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/engine3d/componentRig/pcbBoardMesh.ts'),
      'utf8'
    );
    expect(rigSrc).not.toMatch(/from\s+['"][^'"]*PcbEngine3D/);
    expect(boardMeshSrc).not.toMatch(/from\s+['"][^'"]*PcbEngine3D/);
    expect(pcbViewSrc).toContain('checkSavedPcbUnsupportedMcus');
    expect(pcbViewSrc).toContain('data-testid="pcb-save-3d-mcu-blocked"');
  });
});

describe('Saved PCB 3D Guardrails (No Arduino/ESP32), Real MNA Subcircuit Physics & HC-SR04 Post-PCB Placement', () => {
  it('blocks PCBs containing Arduino Uno (ATmega328P) or ESP32 (ESP-WROOM-32) from Save-to-3D at core and import layers', () => {
    const store = useStudioStore.getState();
    store.newProject();
    store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 });
    store.placeBenchComponent('arduino-uno-r3', -0.15, 0.02, 0);
    const sUno = useStudioStore.getState();
    const unoPcb = buildPcbFromWorkbench({
      components: sUno.components,
      netlist: sUno.netlist,
      psu: sUno.psu,
      acSource: sUno.acSource,
    });

    const unoCheck = checkSavedPcbUnsupportedMcus(unoPcb);
    expect(unoCheck.blocked).toBe(true);
    expect(unoCheck.mcus).toContain('arduino-uno-r3');
    expect(unoCheck.reasonFa).toContain('Arduino Uno');
    expect(() =>
      buildSavedPcbBlackBoxDefinition({ name: 'Uno Board', doc: unoPcb, renderMode: 'board-3d' })
    ).toThrow(/Arduino Uno/i);

    // ESP32 DevKit V1 -> ESP-WROOM-32 PCB must also be blocked
    store.newProject();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 });
    expect(bb).not.toBeNull();
    store.placeRigidComponent('esp32-devkit-v1', bb!.id, 'B20', 0);
    const sEsp = useStudioStore.getState();
    const espPcb = buildPcbFromWorkbench({
      components: sEsp.components,
      netlist: sEsp.netlist,
      psu: sEsp.psu,
      acSource: sEsp.acSource,
    });

    const espCheck = checkSavedPcbUnsupportedMcus(espPcb);
    expect(espCheck.blocked).toBe(true);
    expect(espCheck.mcus).toContain('esp32-devkit-v1');
    expect(espCheck.reasonFa).toContain('ESP32');
    expect(() =>
      buildSavedPcbBlackBoxDefinition({ name: 'ESP32 Board', doc: espPcb, renderMode: 'board-3d' })
    ).toThrow(/ESP32/i);

    // Non-MCU PCB (Zener regulator) must pass cleanly
    const zenerPcb = buildSamplePcbCircuit('zener-regulator');
    expect(checkSavedPcbUnsupportedMcus(zenerPcb).blocked).toBe(false);
  });

  it('simulates a saved Zener 5.1V Regulator Real 3D PCB via exact real MNA physics (regulation + live LED + power cutoff)', () => {
    const connectWire = (
      start: { boardId: string; holeId: string },
      end: { boardId: string; holeId: string }
    ) => useStudioStore.getState().addWire({ start, end, color: 'red', style: 'routed', waypoints: [] });
    const setPsuEnabled = (enabled: boolean) => {
      const st = useStudioStore.getState();
      if (st.psu.outputEnabled !== enabled) st.togglePsuOutput();
    };

    const zenerDoc = buildSamplePcbCircuit('zener-regulator');
    const boardDef = buildSavedPcbBlackBoxDefinition({
      name: 'Zener 5V1 Real PCB',
      doc: zenerDoc,
      renderMode: 'board-3d',
    });
    expect(boardDef.pcbModuleSpec?.internalSubcircuit?.components.length).toBeGreaterThanOrEqual(6);
    expect(boardDef.pcbModuleSpec?.internalSubcircuit?.externalPinToNet['VCC']).toBe('VIN_12V');
    expect(boardDef.pcbModuleSpec?.internalSubcircuit?.externalPinToNet['GND']).toBe('GND');
    expect(boardDef.pcbModuleSpec?.internalSubcircuit?.externalPinToNet['OUT']).toBe('VREG_5V1');

    const store = useStudioStore.getState();
    store.newProject();
    const saved = store.saveBlackBoxDefinition(boardDef);
    cleanupIds.push(saved.id);

    const bb = store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 })!;
    const pcb = useStudioStore.getState().placeBenchComponent(saved.id, 0.16, 0.04, 0)!;
    expect(pcb).not.toBeNull();

    // Wire MATRIX PSU CH1 (+12V) to PCB VCC & GND through breadboard terminals
    const st1 = useStudioStore.getState();
    st1.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A5' });
    st1.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A10' });
    connectWire({ boardId: bb.id, holeId: 'B5' }, makeComponentPinEndpoint(pcb.id, 'VCC'));
    connectWire({ boardId: bb.id, holeId: 'B10' }, makeComponentPinEndpoint(pcb.id, 'GND'));
    connectWire({ boardId: bb.id, holeId: 'B15' }, makeComponentPinEndpoint(pcb.id, 'OUT'));
    useStudioStore.getState().setPsuVoltage(1, 12.0);
    setPsuEnabled(false);
    useStudioStore.getState().stepSimulation(0.05);

    const ledFpId = zenerDoc.footprints.find((f) => f.catalogId === 'led-green')?.id ?? '';
    expect(ledFpId).toBeTruthy();

    // 1. PSU OFF -> V(OUT) ~ 0V & onboard Green LED strictly dark
    const offState = useStudioStore.getState();
    const outNet = offState.netlist.holeToNet[makeHoleKey(bb.id, 'B15')];
    expect(Math.abs(offState.simResult.nodeVoltagesV[outNet] ?? 0)).toBeLessThan(0.05);
    expect(offState.simResult.blackboxStates?.[pcb.id]?.powered).toBe(false);
    expect(offState.simResult.blackboxStates?.[pcb.id]?.pcbVisuals?.leds[ledFpId]).toBe(0);

    // 2. PSU ON at +12V -> Exact real 5.1V Zener regulation & glowing Green LED!
    setPsuEnabled(true);
    for (let k = 0; k < 4; k++) {
      useStudioStore.getState().stepSimulation(0.1);
    }
    const on12 = useStudioStore.getState();
    const vOut12 = on12.simResult.nodeVoltagesV[outNet] ?? 0;
    expect(vOut12).toBeGreaterThan(4.7);
    expect(vOut12).toBeLessThan(5.5);
    expect(on12.simResult.blackboxStates?.[pcb.id]?.powered).toBe(true);
    expect(on12.simResult.blackboxStates?.[pcb.id]?.pcbVisuals?.leds[ledFpId] ?? 0).toBeGreaterThan(0.35);

    // 3. Lower PSU to +3.0V (below 5.1V breakdown) -> output tracks below 3V (proves real circuit, not fake constant!)
    useStudioStore.getState().setPsuVoltage(1, 3.0);
    for (let k = 0; k < 4; k++) {
      useStudioStore.getState().stepSimulation(0.1);
    }
    const on3 = useStudioStore.getState();
    const vOut3 = on3.simResult.nodeVoltagesV[outNet] ?? 0;
    expect(vOut3).toBeGreaterThan(1.5);
    expect(vOut3).toBeLessThan(2.9);
  });

  it('simulates a bilateral 10k/10k voltage divider PCB accurately with real external breadboard loading in BOTH board-3d and dip-ic modes', () => {
    const dividerDoc: SavedPcbSourceDoc = {
      widthMm: 42,
      heightMm: 32,
      thicknessMm: 1.6,
      soldermask: 'green',
      copperPour: true,
      boardName: '10k Divider',
      gndNetId: 'GND',
      routedNetCount: 3,
      footprints: [
        {
          id: 'fp_j_pwr',
          catalogId: 'pcb-header-pwr-2pin',
          designator: 'J_PWR',
          partNumber: 'KF301-2P',
          value: '+10V DC',
          pcbConnectorKind: 'screw-tb',
          xMm: 8,
          yMm: 16,
          rotationDeg: 0,
          bodyWidthMm: 10.2,
          bodyHeightMm: 7.6,
          pads: [
            { pinId: '1', pinName: '+V', localXMm: -2.54, localYMm: 0, netId: 'VIN' },
            { pinId: '2', pinName: 'GND', localXMm: 2.54, localYMm: 0, netId: 'GND' },
          ],
        },
        {
          id: 'fp_r1',
          catalogId: 'res-family-metal-025w',
          designator: 'R1',
          partNumber: 'MF-0.25W-1%',
          value: '10 kΩ',
          xMm: 22,
          yMm: 11,
          rotationDeg: 0,
          bodyWidthMm: 10.2,
          bodyHeightMm: 2.8,
          isTwoPinAxial: true,
          pads: [
            { pinId: '1', pinName: '1', localXMm: -5.08, localYMm: 0, netId: 'VIN' },
            { pinId: '2', pinName: '2', localXMm: 5.08, localYMm: 0, netId: 'VMID' },
          ],
        },
        {
          id: 'fp_r2',
          catalogId: 'res-family-metal-025w',
          designator: 'R2',
          partNumber: 'MF-0.25W-1%',
          value: '10 kΩ',
          xMm: 22,
          yMm: 21,
          rotationDeg: 0,
          bodyWidthMm: 10.2,
          bodyHeightMm: 2.8,
          isTwoPinAxial: true,
          pads: [
            { pinId: '1', pinName: '1', localXMm: -5.08, localYMm: 0, netId: 'VMID' },
            { pinId: '2', pinName: '2', localXMm: 5.08, localYMm: 0, netId: 'GND' },
          ],
        },
      ],
      traces: [],
    };

    for (const mode of ['board-3d', 'dip-ic'] as const) {
      const connectWire = (
        start: { boardId: string; holeId: string },
        end: { boardId: string; holeId: string }
      ) => useStudioStore.getState().addWire({ start, end, color: 'red', style: 'routed', waypoints: [] });
      const setPsuEnabled = (enabled: boolean) => {
        const st = useStudioStore.getState();
        if (st.psu.outputEnabled !== enabled) st.togglePsuOutput();
      };

      const def = buildSavedPcbBlackBoxDefinition({
        name: `Divider ${mode}`,
        doc: dividerDoc,
        renderMode: mode,
      });
      const store = useStudioStore.getState();
      store.newProject();
      const saved = store.saveBlackBoxDefinition(def);
      cleanupIds.push(saved.id);

      const bb = store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 })!;
      let outEp: { boardId: string; holeId: string };
      let gndEp: { boardId: string; holeId: string };

      if (mode === 'board-3d') {
        const pcb = useStudioStore.getState().placeBenchComponent(saved.id, 0.16, 0.04, 0)!;
        const st = useStudioStore.getState();
        st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A5' });
        st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A10' });
        connectWire({ boardId: bb.id, holeId: 'B5' }, makeComponentPinEndpoint(pcb.id, 'VCC'));
        connectWire({ boardId: bb.id, holeId: 'B10' }, makeComponentPinEndpoint(pcb.id, 'GND'));
        connectWire({ boardId: bb.id, holeId: 'B15' }, makeComponentPinEndpoint(pcb.id, 'OUT'));
        outEp = { boardId: bb.id, holeId: 'C15' };
        gndEp = { boardId: bb.id, holeId: 'C10' };
      } else {
        const dip = useStudioStore.getState().placeRigidComponent(saved.id, bb.id, 'E20', 0)!;
        const pinById = new Map(dip.pins.map((p) => [p.pinId, p]));
        // Pick a free hole in the SAME 5-hole vertical breadboard strip as each DIP IC pin (E->D, F->G)
        const freeStripHole = (holeId: string, offset = 1): string => {
          const row = holeId[0];
          const col = holeId.slice(1);
          const aeRows = ['E', 'D', 'C', 'B', 'A'];
          const fjRows = ['F', 'G', 'H', 'I', 'J'];
          if (aeRows.includes(row)) return `${aeRows[Math.min(4, aeRows.indexOf(row) + offset)]}${col}`;
          return `${fjRows[Math.min(4, fjRows.indexOf(row) + offset)]}${col}`;
        };
        const vccHole = pinById.get('VCC')!;
        const gndHole = pinById.get('GND')!;
        const outHole = pinById.get('OUT')!;
        const st = useStudioStore.getState();
        st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: freeStripHole(vccHole.holeId, 1) });
        st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: freeStripHole(gndHole.holeId, 1) });
        expect(
          connectWire({ boardId: bb.id, holeId: freeStripHole(outHole.holeId, 1) }, { boardId: bb.id, holeId: 'B40' })
        ).not.toBeNull();
        expect(
          connectWire({ boardId: bb.id, holeId: freeStripHole(gndHole.holeId, 2) }, { boardId: bb.id, holeId: 'B45' })
        ).not.toBeNull();
        outEp = { boardId: bb.id, holeId: 'C40' };
        gndEp = { boardId: bb.id, holeId: 'C45' };
      }

      useStudioStore.getState().setPsuVoltage(1, 8.0);
      setPsuEnabled(true);
      useStudioStore.getState().stepSimulation(0.05);

      const unloadedState = useStudioStore.getState();
      const outNet = unloadedState.netlist.holeToNet[makeHoleKey(outEp.boardId, outEp.holeId)];
      // Unloaded 10k / 10k of 8.0V = exact 4.00V!
      expect(unloadedState.simResult.nodeVoltagesV[outNet]).toBeCloseTo(4.0, 1);

      // Attach external 10k load on breadboard from OUT to GND -> parallel 5k / (10k + 5k) * 8V = exact 2.667V!
      unloadedState.startPlacingDevice('res-family-metal-025w', 10_000);
      unloadedState.setTwoPinPin1(outEp);
      const loadRes = useStudioStore.getState().commitTwoPinPlacement(gndEp);
      expect(loadRes).not.toBeNull();
      useStudioStore.getState().stepSimulation(0.05);

      const loadedState = useStudioStore.getState();
      const outNetLoaded = loadedState.netlist.holeToNet[makeHoleKey(outEp.boardId, outEp.holeId)];
      expect(loadedState.simResult.nodeVoltagesV[outNetLoaded]).toBeCloseTo(8.0 / 3, 1);
    }
  });

  it('drives a real CD4511 + 5161AS 7-Segment Real 3D PCB via true CMOS logic & MNA segment currents (BCD 5 -> BCD 2 -> Power OFF)', () => {
    const bcdDoc: SavedPcbSourceDoc = {
      widthMm: 62,
      heightMm: 46,
      thicknessMm: 1.6,
      soldermask: 'blue',
      copperPour: true,
      boardName: 'BCD 7Seg Real PCB',
      gndNetId: 'GND',
      routedNetCount: 12,
      footprints: [
        {
          id: 'fp_j_pwr',
          catalogId: 'pcb-header-pwr-2pin',
          designator: 'J_PWR',
          partNumber: 'KF301-2P',
          value: '+5V DC',
          pcbConnectorKind: 'screw-tb',
          xMm: 8,
          yMm: 12,
          rotationDeg: 0,
          bodyWidthMm: 10.2,
          bodyHeightMm: 7.6,
          pads: [
            { pinId: '1', pinName: 'VCC', localXMm: -2.54, localYMm: 0, netId: 'VCC' },
            { pinId: '2', pinName: 'GND', localXMm: 2.54, localYMm: 0, netId: 'GND' },
          ],
        },
        {
          id: 'fp_j_bcd',
          catalogId: 'pcb-header-1x4',
          designator: 'J_BCD',
          partNumber: 'HDR-1x4',
          value: 'BCD IN',
          pcbConnectorKind: 'female-header',
          xMm: 8,
          yMm: 32,
          rotationDeg: 0,
          bodyWidthMm: 12.7,
          bodyHeightMm: 5.08,
          pads: [
            { pinId: '1', pinName: 'D0', localXMm: -3.81, localYMm: 0, netId: 'N_D0' },
            { pinId: '2', pinName: 'D1', localXMm: -1.27, localYMm: 0, netId: 'N_D1' },
            { pinId: '3', pinName: 'D2', localXMm: 1.27, localYMm: 0, netId: 'N_D2' },
            { pinId: '4', pinName: 'D3', localXMm: 3.81, localYMm: 0, netId: 'N_D3' },
          ],
        },
        {
          id: 'fp_u1',
          catalogId: 'ic-cd4511',
          designator: 'U1',
          partNumber: 'CD4511BE',
          value: 'CD4511',
          xMm: 28,
          yMm: 23,
          rotationDeg: 0,
          bodyWidthMm: 19.5,
          bodyHeightMm: 7.6,
          pads: [
            { pinId: '1', pinName: 'B', netId: 'N_D1' },
            { pinId: '2', pinName: 'C', netId: 'N_D2' },
            { pinId: '3', pinName: 'LT', netId: 'VCC' },
            { pinId: '4', pinName: 'BI', netId: 'VCC' },
            { pinId: '5', pinName: 'LE', netId: 'GND' },
            { pinId: '6', pinName: 'D', netId: 'N_D3' },
            { pinId: '7', pinName: 'A', netId: 'N_D0' },
            { pinId: '8', pinName: 'GND', netId: 'GND' },
            { pinId: '9', pinName: 'e', netId: 'SEG_E' },
            { pinId: '10', pinName: 'd', netId: 'SEG_D' },
            { pinId: '11', pinName: 'c', netId: 'SEG_C' },
            { pinId: '12', pinName: 'b', netId: 'SEG_B' },
            { pinId: '13', pinName: 'a', netId: 'SEG_A' },
            { pinId: '14', pinName: 'g', netId: 'SEG_G' },
            { pinId: '15', pinName: 'f', netId: 'SEG_F' },
            { pinId: '16', pinName: 'VCC', netId: 'VCC' },
          ],
        },
        // 7 current-limiting 330 Ohm resistors driving the real 5161AS segments
        ...(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).map((seg, idx) => ({
          id: `fp_r_${seg}`,
          catalogId: 'res-family-metal-025w',
          designator: `R${idx + 1}`,
          partNumber: 'MF-0.25W-1%',
          value: '330 Ω',
          xMm: 40,
          yMm: 8 + idx * 5,
          rotationDeg: 0 as const,
          bodyWidthMm: 10.2,
          bodyHeightMm: 2.8,
          isTwoPinAxial: true,
          pads: [
            { pinId: '1', pinName: '1', netId: `SEG_${seg.toUpperCase()}` },
            { pinId: '2', pinName: '2', netId: `LED_${seg.toUpperCase()}` },
          ],
        })),
        {
          id: 'fp_ds1',
          catalogId: 'display-7seg-5161as',
          designator: 'DS1',
          partNumber: '5161AS',
          value: '7-SEG',
          xMm: 52,
          yMm: 23,
          rotationDeg: 0,
          bodyWidthMm: 12.6,
          bodyHeightMm: 19.0,
          pads: [
            { pinId: 'a', pinName: 'a', netId: 'LED_A' },
            { pinId: 'b', pinName: 'b', netId: 'LED_B' },
            { pinId: 'c', pinName: 'c', netId: 'LED_C' },
            { pinId: 'd', pinName: 'd', netId: 'LED_D' },
            { pinId: 'e', pinName: 'e', netId: 'LED_E' },
            { pinId: 'f', pinName: 'f', netId: 'LED_F' },
            { pinId: 'g', pinName: 'g', netId: 'LED_G' },
            { pinId: 'com1', pinName: 'COM', netId: 'GND' },
            { pinId: 'com2', pinName: 'COM', netId: 'GND' },
          ],
        },
      ],
      traces: [],
    };

    const def = buildSavedPcbBlackBoxDefinition({
      name: 'CD4511 Real 3D PCB',
      doc: bcdDoc,
      renderMode: 'board-3d',
    });
    const store = useStudioStore.getState();
    store.newProject();
    const saved = store.saveBlackBoxDefinition(def);
    cleanupIds.push(saved.id);

    const connectWire = (
      start: { boardId: string; holeId: string },
      end: { boardId: string; holeId: string }
    ) => useStudioStore.getState().addWire({ start, end, color: 'red', style: 'routed', waypoints: [] });
    const setPsuEnabled = (enabled: boolean) => {
      const st = useStudioStore.getState();
      if (st.psu.outputEnabled !== enabled) st.togglePsuOutput();
    };

    const bb = store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 })!;
    const pcb = useStudioStore.getState().placeBenchComponent(saved.id, 0.16, 0.04, 0)!;
    const st = useStudioStore.getState();
    st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A5' });
    st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A10' });
    connectWire({ boardId: bb.id, holeId: 'B5' }, makeComponentPinEndpoint(pcb.id, 'VCC'));
    connectWire({ boardId: bb.id, holeId: 'B10' }, makeComponentPinEndpoint(pcb.id, 'GND'));

    // Wire BCD = 5 (D0=1, D1=0, D2=1, D3=0)
    const wD0 = connectWire({ boardId: bb.id, holeId: 'C5' }, makeComponentPinEndpoint(pcb.id, 'D0'))!;
    const wD1 = connectWire({ boardId: bb.id, holeId: 'C10' }, makeComponentPinEndpoint(pcb.id, 'D1'))!;
    const wD2 = connectWire({ boardId: bb.id, holeId: 'D5' }, makeComponentPinEndpoint(pcb.id, 'D2'))!;
    connectWire({ boardId: bb.id, holeId: 'D10' }, makeComponentPinEndpoint(pcb.id, 'D3'));

    useStudioStore.getState().setPsuVoltage(1, 5.0);
    setPsuEnabled(true);
    useStudioStore.getState().stepSimulation(0.05);

    const seg5 = useStudioStore.getState().simResult.blackboxStates?.[pcb.id]?.pcbVisuals?.sevenSegs['fp_ds1'];
    expect(seg5?.digit).toBe(5);
    expect(seg5?.a).toBe(true);
    expect(seg5?.b).toBe(false);
    expect(seg5?.c).toBe(true);
    expect(seg5?.d).toBe(true);
    expect(seg5?.e).toBe(false);
    expect(seg5?.f).toBe(true);
    expect(seg5?.g).toBe(true);
    expect(seg5?.brightness).toBeGreaterThan(0.5);

    // Re-wire BCD = 2 (D0=0, D1=1, D2=0, D3=0) -> display must switch live to exact digit 2!
    const st2 = useStudioStore.getState();
    st2.removeWire(wD0.id);
    st2.removeWire(wD1.id);
    st2.removeWire(wD2.id);
    connectWire({ boardId: bb.id, holeId: 'E10' }, makeComponentPinEndpoint(pcb.id, 'D0'));
    connectWire({ boardId: bb.id, holeId: 'E5' }, makeComponentPinEndpoint(pcb.id, 'D1'));
    connectWire({ boardId: bb.id, holeId: 'F10' }, makeComponentPinEndpoint(pcb.id, 'D2'));
    useStudioStore.getState().stepSimulation(0.05);

    const seg2 = useStudioStore.getState().simResult.blackboxStates?.[pcb.id]?.pcbVisuals?.sevenSegs['fp_ds1'];
    expect(seg2?.digit).toBe(2);
    expect(seg2?.a).toBe(true);
    expect(seg2?.b).toBe(true);
    expect(seg2?.c).toBe(false);
    expect(seg2?.d).toBe(true);
    expect(seg2?.e).toBe(true);
    expect(seg2?.f).toBe(false);
    expect(seg2?.g).toBe(true);

    // Power OFF -> display goes strictly dark!
    setPsuEnabled(false);
    useStudioStore.getState().stepSimulation(0.05);
    const segOff = useStudioStore.getState().simResult.blackboxStates?.[pcb.id]?.pcbVisuals?.sevenSegs['fp_ds1'];
    expect(segOff?.brightness).toBe(0);
    expect(segOff?.digit).toBeNull();
  });

  it('reliably mounts HC-SR04 Ultrasonic sensor on breadboard (middle, edge cols, power-rail edge & rotated 90°) right after bringing a PCB from PCB Studio', () => {
    const store = useStudioStore.getState();
    store.newProject();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0, rotationY: 0 })!;

    // Simulate full PCB Studio -> Save Real 3D PCB -> Return to 3D -> Place PCB -> Place HC-SR04 flow
    store.enterPcbMode();
    expect(useStudioStore.getState().appMode).toBe('pcb');

    const ledPcbDoc = buildSamplePcbCircuit('led-driver');
    const saved = useStudioStore.getState().saveBlackBoxDefinition(
      buildSavedPcbBlackBoxDefinition({
        name: 'LED Driver PCB',
        doc: ledPcbDoc,
        renderMode: 'board-3d',
      })
    );
    cleanupIds.push(saved.id);

    useStudioStore.getState().exitPcbMode();
    useStudioStore.getState().startPlacingDevice(saved.id);
    expect(useStudioStore.getState().appMode).toBe('workbench');

    const placedPcb = useStudioStore.getState().placeBenchComponent(saved.id, -0.16, 0.04, 0);
    expect(placedPcb).not.toBeNull();

    // Now pick HC-SR04 and test mounting across edge columns, power-rail edge & 90° rotation
    useStudioStore.getState().startPlacingDevice('sensor-hcsr04');
    expect(useStudioStore.getState().placingCatalogId).toBe('sensor-hcsr04');

    // 1. Left edge column 1 (auto-clamps cleanly to cols 1..4 instead of silently failing!)
    const sEdgeL = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'I1', 0);
    expect(sEdgeL).not.toBeNull();
    expect(sEdgeL?.pins.map((p) => p.holeId)).toEqual(['I1', 'I2', 'I3', 'I4']);

    // 2. Right edge column 63 (auto-clamps cleanly to cols 60..63!)
    const sEdgeR = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'I63', 0);
    expect(sEdgeR).not.toBeNull();
    expect(sEdgeR?.pins.map((p) => p.holeId)).toEqual(['I60', 'I61', 'I62', 'I63']);

    // 3. Clicking front bottom power rail (`B+25`) snaps cleanly to adjacent main row `A`,
    //    and clicking top back power rail (`T+25`) snaps cleanly to adjacent main row `J`!
    const sBotRailSnap = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'B+25', 0);
    expect(sBotRailSnap).not.toBeNull();
    expect(sBotRailSnap?.pins.every((p) => p.holeId.startsWith('A'))).toBe(true);

    const sTopRailSnap = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'T+25', 0);
    expect(sTopRailSnap).not.toBeNull();
    expect(sTopRailSnap?.pins.every((p) => p.holeId.startsWith('J'))).toBe(true);

    // Clear test sensors before checking rotated edge-bank clamping so 45mm ultrasonic bodies don't overlap each other
    useStudioStore.getState().removeComponent(sBotRailSnap!.id);
    useStudioStore.getState().removeComponent(sTopRailSnap!.id);

    // 4. Rotated 90° on edge row `A30` clamps cleanly inside the A..E 5-row bank!
    const sRot90 = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'A30', 90);
    expect(sRot90).not.toBeNull();
    expect(sRot90?.pins.length).toBe(4);

    // 5. Rotated 180° on left edge column `A1` auto-clamps cleanly onto cols 1..4 instead of falling off the board!
    const sRot180 = useStudioStore.getState().placeRigidComponent('sensor-hcsr04', bb.id, 'A1', 180);
    expect(sRot180).not.toBeNull();
    expect(sRot180?.pins.map((p) => p.holeId)).toEqual(['A4', 'A3', 'A2', 'A1']);
  });
});
