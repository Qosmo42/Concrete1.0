/**
 * CircuitLoft — Unified Right-Click Policy, Compact Context Menu & Wire/Trace Datasheet Physics Tests
 *
 * Verifies all 3 unified upgrades across 3D Breadboard, 2D Schematic, and PCB Studio:
 *  1. Compact right-click context menus (`min-width: 156px; max-width: 196px`, 11–11.5px typography, zero backdrop-filter)
 *  2. Unified Altium/KiCad/OrCAD right-click state machine (`resolveUnifiedRightClickAction`) across all 3 studios
 *     (finishes/cancels drafts on 1st right-click without opening menu; exits active tools/placement to Select without menu;
 *      opens menu strictly in Select mode)
 *  3. Physical Wire & Copper Trace Datasheet (`R = rho * L / A` across Copper / Aluminum / Silver-Plated / Tinned Copper,
 *     AWG 30..18, PCB 0.5oz/1oz/2oz + IPC-2221 ampacity, segment vs net scope) and LIVE voltage drop in MNA 3D & 2D PSpice!
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AWG_PRESETS,
  CONDUCTOR_MATERIALS,
  PCB_COPPER_OZ_THICKNESS_M,
  PCB_TRACE_WIDTH_PRESETS_MM,
  buildSamplePcbCircuit,
  compileNetlist,
  computeJumperWireAutoLengthMm,
  computePcbNetAutoLengthMm,
  computePcbTraceAutoLengthMm,
  computePcbTraceMetrics,
  computeRoundWireMetrics,
  computeSchematicWireAutoLengthMm,
  findNearestAwg,
  formatConductorResistance,
  isResistiveConductorWire,
  resolveUnifiedRightClickAction,
  stepLiveWorkbenchSimulation,
  updatePcbTraceDatasheet,
  type BenchModule,
  type JumperWire,
  type PlacedComponent,
} from '../src/core';
import {
  VIRTUAL_SCHEMATIC_IDS,
  compileSchematicTopology,
  createDefaultPSpiceProfile,
  makeSchematicPinKey,
  runPSpiceAnalysis,
  simulateSchematicDocument,
  type SchematicDocument,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';

const ROOT_DIR = path.resolve(__dirname, '..');

describe('1. Compact Context Menu Styling & Structural Parity across 3 Studios', () => {
  it('enforces compact 156–196px context menu CSS and zero backdrop-filter', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/studio.css'), 'utf8');
    expect(css).not.toMatch(/backdrop-filter/i);
    expect(css).toContain('min-width: 156px;');
    expect(css).toContain('max-width: 196px;');
    expect(css).toContain('.vc-wireds-modal');
  });

  it('wires Wire/Trace Datasheet context menu item and compact clamping in all 3 studios', () => {
    const ctx3d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ComponentContextMenu.tsx'), 'utf8');
    const sch2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/SchematicStudioView.tsx'), 'utf8');
    const pcb2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/PcbCanvas2D.tsx'), 'utf8');

    expect(ctx3d).toContain('ctx-wire-datasheet');
    expect(sch2d).toContain('sch-ctx-wire-datasheet');
    expect(pcb2d).toContain('pcb-ctx-trace-datasheet');
    // Ensure old bloated 256px hardcoded width was removed from PCB context menu
    expect(pcb2d).not.toContain('width: 256');
  });
});

describe('2. Unified Altium/KiCad/OrCAD Right-Click Exit Policy across 3 Studios', () => {
  it('prioritizes finishing/canceling active wire or trace draft without opening context menu', () => {
    // 3D wireDraft
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: true,
        isPlacing: false,
        activeTool: 'wire',
      })
    ).toBe('finish-or-cancel-draft');

    // 2D schematic wireDraft
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: true,
        isPlacing: false,
        activeTool: 'select',
      })
    ).toBe('finish-or-cancel-draft');

    // PCB traceDraft
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: true,
        isPlacing: false,
        activeTool: 'route',
      })
    ).toBe('finish-or-cancel-draft');
  });

  it('exits any active tool, placement, probe, move, or lead-connect mode to Select without opening menu', () => {
    const activeCases = [
      { hasActiveDraft: false, isPlacing: true, activeTool: 'select' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'wire' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'route' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'via' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'probe' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'probe-v' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'delete' },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'select', hasActiveLeadConnect: true },
      { hasActiveDraft: false, isPlacing: false, activeTool: 'select', isMovingOrDragging: true },
    ];
    for (const st of activeCases) {
      expect(resolveUnifiedRightClickAction(st)).toBe('exit-active-mode');
    }
  });

  it('opens the context menu ONLY in clean Select mode with no active draft, placement, or drag', () => {
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: false,
        isPlacing: false,
        activeTool: 'select',
        hasActiveLeadConnect: false,
        isMovingOrDragging: false,
      })
    ).toBe('open-context-menu');
  });

  it('wires resolveUnifiedRightClickAction into StudioEngine (3D), SchematicStudioView (2D), and PcbCanvas2D (PCB)', () => {
    const eng3d = fs.readFileSync(path.join(ROOT_DIR, 'src/engine3d/StudioEngine.ts'), 'utf8');
    const sch2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/SchematicStudioView.tsx'), 'utf8');
    const pcb2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/PcbCanvas2D.tsx'), 'utf8');

    expect(eng3d).toContain('resolveUnifiedRightClickAction');
    expect(sch2d).toContain('resolveUnifiedRightClickAction');
    expect(pcb2d).toContain('resolveUnifiedRightClickAction');
  });

  it('3D store cancelActiveDraft follows 2-step Altium/KiCad cancel: 1st clears wireDraft, 2nd exits tool/placement/leadConnect to select', () => {
    const store = useStudioStore.getState();
    store.newProject();
    useStudioStore.setState({
      activeTool: 'wire',
      placingCatalogId: 'res-family-carbon-025w',
      wireDraft: {
        start: { boardId: 'mod_bb1', holeId: 'A1' },
        waypoints: [],
        hoverHole: null,
      },
      activeLeadConnect: { instrument: 'rigol', channel: 1 },
    });

    // 1st right-click / Esc: cancels active wireDraft cleanly without losing tool
    useStudioStore.getState().cancelActiveDraft();
    expect(useStudioStore.getState().wireDraft).toBeNull();
    expect(useStudioStore.getState().activeTool).toBe('wire');

    // 2nd right-click / Esc: exits active tool, placement, and leadConnect back to Select
    useStudioStore.getState().cancelActiveDraft();
    const after = useStudioStore.getState();
    expect(after.wireDraft).toBeNull();
    expect(after.placingCatalogId).toBeNull();
    expect(after.activeLeadConnect).toBeNull();
    expect(after.activeTool).toBe('select');
  });

  it('exits Zoom, Pan, Focused Instrument, Cursor-Follow Flashlight, Meander Tune, and Inline/Text Edit on 1st right-click before opening context menu on 2nd right-click', () => {
    // 1st right-click while in Zoom / Pan / Focus / Cursor-Light / Meander / Inline-Edit -> exits mode (NO menu)
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: false,
        isPlacing: false,
        activeTool: 'select',
        isMovingOrDragging: false,
        hasActiveLeadConnect: false,
        hasActiveViewOrSpecialMode: true,
      })
    ).toBe('exit-active-mode');

    // 2nd right-click once back in clean idle mode -> opens context menu
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: false,
        isPlacing: false,
        activeTool: 'select',
        isMovingOrDragging: false,
        hasActiveLeadConnect: false,
        hasActiveViewOrSpecialMode: false,
      })
    ).toBe('open-context-menu');

    // Store: cancelActiveDraft exits Zoom & Pan back to Orbit; entering Move/Wire also resets Zoom/Pan
    const store = useStudioStore.getState();
    store.newProject();
    store.setViewMouseControl('zoom');
    expect(useStudioStore.getState().viewMouseControl).toBe('zoom');
    useStudioStore.getState().cancelActiveDraft();
    expect(useStudioStore.getState().viewMouseControl).toBe('orbit');

    store.setViewMouseControl('pan');
    expect(useStudioStore.getState().viewMouseControl).toBe('pan');
    useStudioStore.getState().setActiveTool('wire');
    expect(useStudioStore.getState().viewMouseControl).toBe('orbit');
    useStudioStore.getState().setActiveTool('select');

    // Source parity across all 3 studios
    const eng3d = fs.readFileSync(path.join(ROOT_DIR, 'src/engine3d/StudioEngine.ts'), 'utf8');
    const sch2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/SchematicStudioView.tsx'), 'utf8');
    const pcb2d = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/PcbCanvas2D.tsx'), 'utf8');
    const hud = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ViewportHud.tsx'), 'utf8');

    expect(eng3d).toContain("state.viewMouseControl !== 'orbit'");
    expect(eng3d).toContain("state.setViewMouseControl('orbit')");
    expect(eng3d).toContain('state.focusedInstrumentId !== null');
    expect(eng3d).toContain('activeCursorLight !== null');
    expect(sch2d).toContain('hasActiveViewOrSpecialMode: Boolean(textEdit || inlineEdit || diffProbeAnchor)');
    expect(pcb2d).toContain('hasActiveViewOrSpecialMode: Boolean(meanderTune)');
    expect(pcb2d).toContain('if (e.button === 2 && (dragFp || dragLabel || movingVia || meanderTune || placingCatalogId))');
    expect(hud).toContain("viewMouseControl === 'zoom' || viewMouseControl === 'pan'");
  });
});

describe('3. Exact Physical R = rho * L / A & IPC-2221 / Ampacity Calculations', () => {
  it('matches exact textbook resistivities for all 4 conductor materials', () => {
    expect(CONDUCTOR_MATERIALS.copper.resistivityOhmM).toBeCloseTo(1.68e-8, 12);
    expect(CONDUCTOR_MATERIALS.aluminum.resistivityOhmM).toBeCloseTo(2.82e-8, 12);
    expect(CONDUCTOR_MATERIALS['silver-plated'].resistivityOhmM).toBeCloseTo(1.59e-8, 12);
    expect(CONDUCTOR_MATERIALS['tinned-copper'].resistivityOhmM).toBeCloseTo(1.8e-8, 12);
    expect(AWG_PRESETS.map((p) => p.awg)).toEqual([30, 26, 24, 22, 20, 18]);
    expect(PCB_TRACE_WIDTH_PRESETS_MM).toEqual([0.2, 0.25, 0.32, 0.65, 1.0]);
  });

  it('computes exact round-wire R = rho * L / (pi * r^2) and material-scaled ampacity', () => {
    const dMm = 0.255; // 30 AWG
    const lenMm = 1000; // 1.0 m
    const areaM2 = Math.PI * ((dMm * 1e-3) / 2) ** 2;

    const cu = computeRoundWireMetrics({ material: 'copper', diameterMm: dMm, lengthMm: lenMm });
    const al = computeRoundWireMetrics({ material: 'aluminum', diameterMm: dMm, lengthMm: lenMm });
    const ag = computeRoundWireMetrics({ material: 'silver-plated', diameterMm: dMm, lengthMm: lenMm });
    const sn = computeRoundWireMetrics({ material: 'tinned-copper', diameterMm: dMm, lengthMm: lenMm });

    expect(cu.resistanceOhms).toBeCloseTo((1.68e-8 * 1.0) / areaM2, 6);
    expect(al.resistanceOhms).toBeCloseTo((2.82e-8 * 1.0) / areaM2, 6);
    expect(ag.resistanceOhms).toBeCloseTo((1.59e-8 * 1.0) / areaM2, 6);
    expect(sn.resistanceOhms).toBeCloseTo((1.8e-8 * 1.0) / areaM2, 6);

    // Ordering: Silver-Plated < Copper < Tinned Copper < Aluminum
    expect(ag.resistanceOhms).toBeLessThan(cu.resistanceOhms);
    expect(cu.resistanceOhms).toBeLessThan(sn.resistanceOhms);
    expect(sn.resistanceOhms).toBeLessThan(al.resistanceOhms);

    // Aluminum has lower ampacity than Copper of equal diameter
    expect(al.maxCurrentA).toBeLessThan(cu.maxCurrentA);
    expect(findNearestAwg(0.255)).toBe(30);
    expect(findNearestAwg(0.644)).toBe(22);
    expect(formatConductorResistance(0.045)).toContain('mΩ');
    expect(formatConductorResistance(10.0)).toContain('Ω');
  });

  it('computes exact rectangular PCB trace R = rho * L / (w * t) across 0.5oz, 1oz, 2oz + IPC-2221 ampacity', () => {
    const wMm = 0.25;
    const lenMm = 100; // 10 cm
    const mHalf = computePcbTraceMetrics({ material: 'copper', widthMm: wMm, copperOz: 0.5, lengthMm: lenMm });
    const mOne = computePcbTraceMetrics({ material: 'copper', widthMm: wMm, copperOz: 1, lengthMm: lenMm });
    const mTwo = computePcbTraceMetrics({ material: 'copper', widthMm: wMm, copperOz: 2, lengthMm: lenMm });

    const expected1oz = (1.68e-8 * (lenMm * 1e-3)) / ((wMm * 1e-3) * PCB_COPPER_OZ_THICKNESS_M[1]);
    expect(mOne.resistanceOhms).toBeCloseTo(expected1oz, 6);
    // 0.5oz has exactly 2x resistance of 1oz; 2oz has exactly 0.5x resistance of 1oz
    expect(mHalf.resistanceOhms / mOne.resistanceOhms).toBeCloseTo(2.0, 5);
    expect(mTwo.resistanceOhms / mOne.resistanceOhms).toBeCloseTo(0.5, 5);
    // IPC-2221 ampacity increases strictly with copper thickness
    expect(mTwo.maxCurrentA).toBeGreaterThan(mOne.maxCurrentA);
    expect(mOne.maxCurrentA).toBeGreaterThan(mHalf.maxCurrentA);
  });

  it('computes auto geometric lengths cleanly for 3D, 2D, and PCB conductors', () => {
    const mod: BenchModule = {
      id: 'bb1',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };
    const wire3d: JumperWire = {
      id: 'w1',
      start: { boardId: 'bb1', holeId: 'A1' },
      end: { boardId: 'bb1', holeId: 'A11' }, // 10 pitches = 25.4 mm straight
      style: 'routed',
      color: 'red',
      waypoints: [],
    };
    const auto3d = computeJumperWireAutoLengthMm(wire3d, [mod], []);
    // 25.4 mm + 10 mm plunge tails = ~35.4 mm
    expect(auto3d).toBeCloseTo(35.4, 0);

    const auto2d = computeSchematicWireAutoLengthMm([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
    // 200 px * 0.254 mm/px = 50.8 mm
    expect(auto2d).toBeCloseTo(50.8, 1);

    const tr = { netId: 'VCC', x1: 0, y1: 0, x2: 30, y2: 40 };
    expect(computePcbTraceAutoLengthMm(tr)).toBeCloseTo(50.0, 2);
    expect(
      computePcbNetAutoLengthMm(
        [
          tr,
          { netId: 'VCC', x1: 30, y1: 40, x2: 40, y2: 40 },
          { netId: 'GND', x1: 0, y1: 0, x2: 20, y2: 0 },
        ],
        'VCC'
      )
    ).toBeCloseTo(60.0, 2);
  });
});

describe('4. Live Physical Voltage Drop in MNA (3D Breadboard + 2D Schematic + PSpice)', () => {
  // Exact length of 30 AWG (0.255 mm) Aluminum wire whose resistance is EXACTLY 10.000 Ω:
  // R = rho * L / A => L = R * pi * (d/2)^2 / rho
  const D_30AWG_MM = 0.255;
  const AREA_30AWG_M2 = Math.PI * ((D_30AWG_MM * 1e-3) / 2) ** 2;
  const LEN_FOR_10_OHM_AL_MM = ((10.0 * AREA_30AWG_M2) / CONDUCTOR_MATERIALS.aluminum.resistivityOhmM) * 1e3;

  it('produces exact 5.00 V voltage drop in 3D Breadboard MNA when a 10 Ω Aluminum wire feeds a 10 Ω load at 10 V', () => {
    useStudioStore.getState().newProject();
    const snap = useStudioStore.getState();

    const bb: BenchModule = {
      id: 'bb1',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };
    const rLoad: PlacedComponent = {
      id: 'r_load',
      catalogId: 'res-family-carbon-025w',
      designator: 'R1',
      value: '10 Ω',
      numericValue: 10,
      rotationDeg: 0,
      fidelityOverride: 'ideal',
      pins: [
        { pinId: '1', boardId: 'bb1', holeId: 'E10' },
        { pinId: '2', boardId: 'bb1', holeId: 'E15' },
      ],
    };

    const psu = {
      ...snap.psu,
      power: true,
      outputEnabled: true,
      ch1V: 10.0,
      ch1ILim: 3.0,
      posTarget: { boardId: 'bb1', holeId: 'T+1' },
      negTarget: { boardId: 'bb1', holeId: 'B-1' },
    };
    const acSource = { ...snap.acSource, power: false, outputEnabled: false };
    const rigol = { ...snap.rigol };
    const multimeter = { ...snap.multimeter, power: false };

    // Case A: Default jumper wires (no custom conductor => zero-resistance ideal breadboard bridge)
    const defaultWires: JumperWire[] = [
      {
        id: 'w_supply',
        start: { boardId: 'bb1', holeId: 'T+5' },
        end: { boardId: 'bb1', holeId: 'C10' },
        style: 'arched',
        color: 'red',
        waypoints: [],
      },
      {
        id: 'w_gnd',
        start: { boardId: 'bb1', holeId: 'C15' },
        end: { boardId: 'bb1', holeId: 'B-5' },
        style: 'arched',
        color: 'black',
        waypoints: [],
      },
    ];

    const nlDefault = compileNetlist({
      modules: [bb],
      components: [rLoad],
      wires: defaultWires,
      instruments: [],
      rigol,
    });
    expect(nlDefault.resistiveWires?.length ?? 0).toBe(0);

    const simDefault = stepLiveWorkbenchSimulation({
      netlist: nlDefault,
      components: [rLoad],
      psu,
      acSource,
      multimeter,
      globalFidelity: 'ideal',
      prevResult: null,
      dtSec: 0.05,
      dcSteadyState: true,
    });
    // With PSU internal output resistance (0.02 Ω), 10 V across 10 Ω load reads ~9.98 V (~1.00 A)
    expect(Math.abs(simDefault.components['r_load'].voltageV)).toBeCloseTo(9.98, 2);
    expect(Math.abs(simDefault.components['r_load'].currentA)).toBeCloseTo(1.0, 2);

    // Case B: Configure supply wire to 30 AWG Aluminum with L = LEN_FOR_10_OHM_AL_MM (exact 10.00 Ω!)
    const aluminumWires: JumperWire[] = [
      {
        ...defaultWires[0],
        conductor: {
          material: 'aluminum',
          awg: 30,
          diameterMm: D_30AWG_MM,
          customLengthMm: LEN_FOR_10_OHM_AL_MM,
        },
      },
      defaultWires[1],
    ];
    expect(isResistiveConductorWire(aluminumWires[0].conductor)).toBe(true);

    const nlAl = compileNetlist({
      modules: [bb],
      components: [rLoad],
      wires: aluminumWires,
      instruments: [],
      rigol,
    });
    expect(nlAl.resistiveWires).toHaveLength(1);
    expect(nlAl.resistiveWires![0].resistanceOhms).toBeCloseTo(10.0, 3);

    const simAl = stepLiveWorkbenchSimulation({
      netlist: nlAl,
      components: [rLoad],
      psu,
      acSource,
      multimeter,
      globalFidelity: 'ideal',
      prevResult: null,
      dtSec: 0.05,
      dcSteadyState: true,
    });
    // Exact 10V / (10Ω wire + 10Ω load) = 0.50 A => 5.00 V across load!
    expect(Math.abs(simAl.components['r_load'].voltageV)).toBeCloseTo(5.0, 2);
    expect(Math.abs(simAl.components['r_load'].currentA)).toBeCloseTo(0.5, 2);
    // Synthetic wire resistor must NOT leak into component telemetry map
    expect(simAl.components['__wire_res__:w_supply']).toBeUndefined();

    // Case C: Switch the SAME wire from Aluminum to Pure Copper (R drops by 1.68 / 2.82 => 5.9574 Ω)
    const copperWires: JumperWire[] = [
      {
        ...defaultWires[0],
        conductor: {
          material: 'copper',
          awg: 30,
          diameterMm: D_30AWG_MM,
          customLengthMm: LEN_FOR_10_OHM_AL_MM,
        },
      },
      defaultWires[1],
    ];
    const nlCu = compileNetlist({
      modules: [bb],
      components: [rLoad],
      wires: copperWires,
      instruments: [],
      rigol,
    });
    const rCuExpected = 10.0 * (1.68 / 2.82);
    expect(nlCu.resistiveWires![0].resistanceOhms).toBeCloseTo(rCuExpected, 3);

    const simCu = stepLiveWorkbenchSimulation({
      netlist: nlCu,
      components: [rLoad],
      psu,
      acSource,
      multimeter,
      globalFidelity: 'ideal',
      prevResult: null,
      dtSec: 0.05,
      dcSteadyState: true,
    });
    // Account for PSU internal output impedance (0.02 Ω)
    const expectedLoadVCu = 10.0 * (10.0 / (10.0 + rCuExpected + 0.02));
    expect(Math.abs(simCu.components['r_load'].voltageV)).toBeCloseTo(expectedLoadVCu, 2);
  });

  it('produces exact 5.00 V voltage drop in 2D Schematic simulator AND PSpice DC bias with a 10 Ω resistive wire', () => {
    const doc: SchematicDocument = {
      nodes: [
        {
          id: 'n_psu',
          catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
          designator: 'V1',
          value: '10V',
          numericValue: 10,
          voltageV: 10,
          sourceKind: 'dc-psu',
          x: 100,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'n_r1',
          catalogId: 'res-family-carbon-025w',
          designator: 'R1',
          value: '10 Ω',
          numericValue: 10,
          x: 280,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'n_gnd',
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          designator: 'GND',
          value: '0V',
          sourceKind: 'gnd',
          x: 100,
          y: 340,
          rotationDeg: 0,
        },
      ],
      wires: [
        {
          id: 'sw_supply',
          fromNodeId: 'n_psu',
          fromPinId: '+',
          toNodeId: 'n_r1',
          toPinId: '1',
          waypoints: [],
          conductor: {
            material: 'aluminum',
            awg: 30,
            diameterMm: D_30AWG_MM,
            customLengthMm: LEN_FOR_10_OHM_AL_MM,
          },
        },
        {
          id: 'sw_ret1',
          fromNodeId: 'n_r1',
          fromPinId: '2',
          toNodeId: 'n_gnd',
          toPinId: 'GND',
          waypoints: [],
        },
        {
          id: 'sw_ret2',
          fromNodeId: 'n_psu',
          fromPinId: '-',
          toNodeId: 'n_gnd',
          toPinId: 'GND',
          waypoints: [],
        },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };

    const topo = compileSchematicTopology(doc);
    expect(topo.resistiveWires).toHaveLength(1);
    expect(topo.resistiveWires![0].resistanceOhms).toBeCloseTo(10.0, 3);

    const overlay = simulateSchematicDocument(doc, 'ideal');
    const vR1Pin1 = overlay.nodeVoltagesByPin[makeSchematicPinKey('n_r1', '1')];
    expect(vR1Pin1).toBeCloseTo(5.0, 1);
    expect(Math.abs(overlay.componentCurrentsA['n_r1'])).toBeCloseTo(0.5, 2);

    const pspiceBias = runPSpiceAnalysis(
      doc,
      {
        ...createDefaultPSpiceProfile(),
        kind: 'bias',
      },
      'ideal'
    );
    const r1Row = pspiceBias.biasComponents.find((r) => r.designator === 'R1');
    expect(r1Row).toBeDefined();
    expect(Math.abs(r1Row!.voltageV)).toBeCloseTo(5.0, 1);
    expect(Math.abs(r1Row!.currentA)).toBeCloseTo(0.5, 2);
  });
});

describe('5. PCB Trace Datasheet Editing (Segment vs Net Scope) & Store Actions', () => {
  it('updates either a single segment or all traces of the same net via updatePcbTraceDatasheet', () => {
    const sample = buildSamplePcbCircuit('led-driver');
    const doc = {
      ...sample,
      traces: [
        {
          id: 'tr_a1',
          netId: 'VCC',
          layer: 'F.Cu' as const,
          x1: 10,
          y1: 10,
          x2: 20,
          y2: 10,
          widthMm: 0.32,
          isPowerNet: true,
        },
        {
          id: 'tr_a2',
          netId: 'VCC',
          layer: 'F.Cu' as const,
          x1: 20,
          y1: 10,
          x2: 20,
          y2: 25,
          widthMm: 0.32,
          isPowerNet: true,
        },
        {
          id: 'tr_b1',
          netId: 'GND',
          layer: 'B.Cu' as const,
          x1: 10,
          y1: 30,
          x2: 35,
          y2: 30,
          widthMm: 0.65,
          isPowerNet: true,
        },
      ],
    };

    // Segment-only update
    const segDoc = updatePcbTraceDatasheet(
      doc,
      'tr_a1',
      {
        conductorMaterial: 'silver-plated',
        copperOzOverride: 2,
        widthMm: 0.65,
        layer: 'B.Cu',
        customLengthMm: 45,
      },
      'segment'
    );
    const a1Seg = segDoc.traces.find((t) => t.id === 'tr_a1')!;
    const a2Seg = segDoc.traces.find((t) => t.id === 'tr_a2')!;
    const b1Seg = segDoc.traces.find((t) => t.id === 'tr_b1')!;
    expect(a1Seg.conductorMaterial).toBe('silver-plated');
    expect(a1Seg.copperOzOverride).toBe(2);
    expect(a1Seg.widthMm).toBe(0.65);
    expect(a1Seg.layer).toBe('B.Cu');
    expect(a1Seg.customLengthMm).toBe(45);
    // Sibling segment on same net remains unchanged in segment scope
    expect(a2Seg.conductorMaterial).toBeUndefined();
    expect(a2Seg.widthMm).toBe(0.32);
    expect(a2Seg.layer).toBe('F.Cu');
    expect(b1Seg.widthMm).toBe(0.65);

    // Whole-net update
    const netDoc = updatePcbTraceDatasheet(
      doc,
      'tr_a1',
      {
        conductorMaterial: 'aluminum',
        copperOzOverride: 0.5,
        widthMm: 1.0,
        layer: 'B.Cu',
        customLengthMm: 80,
      },
      'net'
    );
    const a1Net = netDoc.traces.find((t) => t.id === 'tr_a1')!;
    const a2Net = netDoc.traces.find((t) => t.id === 'tr_a2')!;
    const b1Net = netDoc.traces.find((t) => t.id === 'tr_b1')!;
    expect(a1Net.conductorMaterial).toBe('aluminum');
    expect(a2Net.conductorMaterial).toBe('aluminum');
    expect(a1Net.copperOzOverride).toBe(0.5);
    expect(a2Net.copperOzOverride).toBe(0.5);
    expect(a1Net.widthMm).toBe(1.0);
    expect(a2Net.widthMm).toBe(1.0);
    expect(a1Net.layer).toBe('B.Cu');
    expect(a2Net.layer).toBe('B.Cu');
    // Unrelated net remains completely untouched
    expect(b1Net.conductorMaterial).toBeUndefined();
    expect(b1Net.widthMm).toBe(0.65);
  });

  it('persists wire conductor edits via 3D store updateWireConductor and clears back to ideal on undefined', () => {
    const store = useStudioStore.getState();
    store.newProject();
    const bb = useStudioStore.getState().addBenchModule('bb-830');
    expect(bb).not.toBeNull();
    const bbId = bb!.id;
    const wire = useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: 'A1' },
      end: { boardId: bbId, holeId: 'A10' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    expect(wire).not.toBeNull();

    useStudioStore.getState().updateWireConductor(wire!.id, {
      material: 'aluminum',
      awg: 30,
      diameterMm: 0.255,
      customLengthMm: 500,
    });
    let updated = useStudioStore.getState().wires.find((w) => w.id === wire!.id)!;
    expect(updated.conductor?.material).toBe('aluminum');
    expect(updated.conductor?.customLengthMm).toBe(500);
    expect(useStudioStore.getState().netlist.resistiveWires?.length).toBe(1);

    useStudioStore.getState().updateWireConductor(wire!.id, undefined);
    updated = useStudioStore.getState().wires.find((w) => w.id === wire!.id)!;
    expect(updated.conductor).toBeUndefined();
    expect(useStudioStore.getState().netlist.resistiveWires?.length ?? 0).toBe(0);
  });
});

describe('7. Empty-Canvas 3D View Context Menu, Workspace Top View & Ctrl+C / Ctrl+V Copy-Paste', () => {
  it('removes redundant view-cam-top from TopBar, frames full ESD workspace in top preset, and opens canvas context menu without overwriting selection', () => {
    const topBarSrc = fs.readFileSync(path.resolve(ROOT_DIR, 'src/ui/TopBar.tsx'), 'utf-8');
    expect(topBarSrc).not.toContain('data-testid="view-cam-top"');
    expect(topBarSrc).toContain('data-testid="view-angle-top"');

    const engineSrc = fs.readFileSync(path.resolve(ROOT_DIR, 'src/engine3d/StudioEngine.ts'), 'utf-8');
    const topIdx = engineSrc.indexOf("if (preset === 'top')");
    expect(topIdx).toBeGreaterThan(-1);
    const topBlock = engineSrc.slice(topIdx, topIdx + 950);
    expect(topBlock).toContain('computeBenchBoundingBox');
    expect(topBlock).toContain('BENCH_MAT_WIDTH');
    expect(topBlock).toContain('BENCH_MAT_DEPTH');
    expect(topBlock).not.toContain('computeModulesBoundingBox');

    const ctxMenuSrc = fs.readFileSync(
      path.resolve(ROOT_DIR, 'src/ui/ComponentContextMenu.tsx'),
      'utf-8'
    );
    expect(ctxMenuSrc).toContain("target.kind === 'canvas'");
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-orbit"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-pan"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-zoom"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-top"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-reset"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-view-ortho"');
    expect(ctxMenuSrc).toContain('data-testid="ctx-paste"');

    // Store openContextMenu with kind: 'canvas' preserves existing selection cleanly
    const store = useStudioStore.getState();
    store.newProject();
    const bb = useStudioStore.getState().addBenchModule('bb-830')!;
    useStudioStore.getState().setSelection({ kind: 'module', id: bb.id });
    useStudioStore.getState().openContextMenu({
      x: 320,
      y: 220,
      target: { kind: 'canvas', id: 'viewport' },
    });
    const after = useStudioStore.getState();
    expect(after.contextMenu?.target).toEqual({ kind: 'canvas', id: 'viewport' });
    expect(after.selection).toEqual({ kind: 'module', id: bb.id });
  });

  it('copies and pastes breadboard resistors with custom value & datasheet params across non-overlapping holes with Undo/Redo', () => {
    useStudioStore.getState().newProject();
    const bb = useStudioStore.getState().addBenchModule('bb-830')!;

    useStudioStore.getState().startPlacingDevice('res-family-carbon-025w', 4700);
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const r1 = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E14' })!;
    expect(r1).not.toBeNull();
    useStudioStore.getState().updateComponentParam15(r1.id, 'tolerancePercent', 1);
    useStudioStore.getState().setSelection({ kind: 'component', id: r1.id });

    // Ctrl+C copy
    const copied = useStudioStore.getState().copySelection();
    expect(copied?.kind).toBe('component');
    expect(copied?.kind === 'component' && copied.sourceDesignator).toBe(r1.designator);

    // 1st Ctrl+V paste -> lands cleanly on non-overlapping holes with identical value & datasheet param
    const paste1 = useStudioStore.getState().pasteClipboard();
    expect(paste1?.pasted).toBe(true);
    expect(paste1?.mode).toBe('placed');
    const st1 = useStudioStore.getState();
    expect(st1.components).toHaveLength(2);
    const r2 = st1.components.find((c) => c.id === paste1?.id)!;
    expect(r2.numericValue).toBe(4700);
    expect(r2.params15?.tolerancePercent).toBe(1);
    expect(r2.datasheetEdited).toBe(true);
    expect(st1.selection).toEqual({ kind: 'component', id: r2.id });

    // Zero hole overlap between R1 and R2
    const r1Holes = new Set(r1.pins.map((p) => `${p.boardId}:${p.holeId}`));
    for (const p of r2.pins) {
      expect(r1Holes.has(`${p.boardId}:${p.holeId}`)).toBe(false);
    }

    // 2nd Ctrl+V paste -> stamps R3 without colliding with R1 or R2
    const paste2 = useStudioStore.getState().pasteClipboard();
    expect(paste2?.pasted).toBe(true);
    expect(paste2?.mode).toBe('placed');
    expect(useStudioStore.getState().components).toHaveLength(3);

    // Undo cleanly removes R3
    expect(useStudioStore.getState().undo()).toBe(true);
    expect(useStudioStore.getState().components).toHaveLength(2);
  });

  it('copies and pastes bench components and scene light objects preserving properties', () => {
    useStudioStore.getState().newProject();
    const candle = useStudioStore.getState().addSceneObject('obj-light-candle', {
      x: -0.2,
      z: 0.1,
      lightIntensityLux: 650,
      lightColorHex: '#f87171',
    })!;
    expect(candle).not.toBeNull();
    useStudioStore.getState().setSelection({ kind: 'scene-object', id: candle.id });

    const copiedCandle = useStudioStore.getState().copySelection();
    expect(copiedCandle?.kind).toBe('scene-object');
    const pastedCandle = useStudioStore.getState().pasteClipboard();
    expect(pastedCandle?.pasted).toBe(true);
    expect(useStudioStore.getState().sceneObjects).toHaveLength(2);
    const clone = useStudioStore.getState().sceneObjects.find((o) => o.id === pastedCandle?.id)!;
    expect(clone.lightIntensityLux).toBe(650);
    expect(clone.lightColorHex).toBe('#f87171');
  });

  it('merges Home tab groups into Simulation tab starting from the right and removes the Home tab', () => {
    const topBarSrc = fs.readFileSync(path.resolve(ROOT_DIR, 'src/ui/TopBar.tsx'), 'utf-8');
    expect(topBarSrc).toContain("export type RibbonTabId = 'simulation' | 'instruments' | 'view';");
    expect(topBarSrc).toContain("useState<RibbonTabId>('simulation')");
    expect(topBarSrc).not.toContain("{ id: 'home',");
    expect(topBarSrc).not.toContain("activeTab === 'home'");

    const simStart = topBarSrc.indexOf("activeTab === 'simulation'");
    const instStart = topBarSrc.indexOf("activeTab === 'instruments'");
    expect(simStart).toBeGreaterThan(-1);
    expect(instStart).toBeGreaterThan(simStart);

    const simPanel = topBarSrc.slice(simStart, instStart);
    const idxNew = simPanel.indexOf('data-testid="ribbon-new-project-btn"');
    const idxOpen = simPanel.indexOf('data-testid="ribbon-open-project-btn"');
    const idxSave = simPanel.indexOf('data-testid="ribbon-save-split"');
    const idxCode = simPanel.indexOf('data-testid="ribbon-tool-code"');
    const idxWire = simPanel.indexOf('data-testid="topbar-wire-tool-btn"');
    const idxRun = simPanel.indexOf('data-testid="sim-play-pause-btn"');
    const idxSch = simPanel.indexOf('data-testid="ribbon-schematic-btn"');
    const idxPcb = simPanel.indexOf('data-testid="ribbon-pcb-btn"');

    expect(idxNew).toBeGreaterThan(-1);
    expect(idxOpen).toBeGreaterThan(idxNew);
    expect(idxSave).toBeGreaterThan(idxOpen);
    expect(idxCode).toBeGreaterThan(idxSave);
    expect(idxWire).toBeGreaterThan(idxCode);
    expect(idxRun).toBeGreaterThan(idxWire);
    expect(idxSch).toBeGreaterThan(idxRun);
    expect(idxPcb).toBeGreaterThan(idxSch);

    const cssSrc = fs.readFileSync(path.resolve(ROOT_DIR, 'src/styles/studio.css'), 'utf-8');
    const bandIdx = cssSrc.indexOf('.vc-ribbon-band {');
    expect(bandIdx).toBeGreaterThan(-1);
    const bandRule = cssSrc.slice(bandIdx, bandIdx + 260);
    expect(bandRule).toContain('justify-content: flex-start;');
  });

  it('renders RigolMiniHud as a clean single-band card bar without circular rotary knobs or upper strip, keeping all numeric inputs and key actions', () => {
    const hudSrc = fs.readFileSync(path.resolve(ROOT_DIR, 'src/ui/RigolMiniHud.tsx'), 'utf-8');
    // Zero circular rotary knobs, zero upper hardware strip, zero bottom hint bar
    expect(hudSrc).not.toContain('InteractiveRotaryKnob');
    expect(hudSrc).not.toContain('vc-rigol-top-row');
    expect(hudSrc).not.toContain('vc-rigol-hint-bar');
    expect(hudSrc).toContain('vc-rigol-hud-cardbar');

    // Keeps all direct numeric cards + important brought-down controls (CH1-4, MEAS, ALL, 4/6, DISP, CURS, RUN, AUTO, DEF, collapse, exit)
    expect(hudSrc).toContain('data-testid="rigol-vscale-input"');
    expect(hudSrc).toContain('data-testid="rigol-offset-input"');
    expect(hudSrc).toContain('data-testid="rigol-timescale-input"');
    expect(hudSrc).toContain('data-testid="rigol-hpos-input"');
    expect(hudSrc).toContain('data-testid="rigol-triglevel-input"');
    expect(hudSrc).toContain('data-testid="rigol-measure-btn"');
    expect(hudSrc).toContain('data-testid="rigol-all-measure-btn"');
    expect(hudSrc).toContain('data-testid="rigol-measure-setup-btn"');
    expect(hudSrc).toContain('data-testid="rigol-display-btn"');
    expect(hudSrc).toContain('data-testid="rigol-cursor-btn"');
    expect(hudSrc).toContain('data-testid="rigol-runstop-btn"');
    expect(hudSrc).toContain('data-testid="rigol-auto-btn"');
    expect(hudSrc).toContain('data-testid="rigol-collapse-hud-btn"');

    // 3D 1-click LCD screen zoom after initial focus
    const rigolCtrlSrc = fs.readFileSync(
      path.resolve(ROOT_DIR, 'src/engine3d/RigolController.ts'),
      'utf-8'
    );
    expect(rigolCtrlSrc).toContain('entry.screenMesh = obj;');
    expect(rigolCtrlSrc).toContain('raycastScreenId(raycaster: THREE.Raycaster)');

    const engSrc = fs.readFileSync(
      path.resolve(ROOT_DIR, 'src/engine3d/StudioEngine.ts'),
      'utf-8'
    );
    expect(engSrc).toContain('const rigolScreenId = this.rigol?.raycastScreenId(this.raycaster) ?? null;');
    expect(engSrc).toContain("state.issueCameraCommand('rigol-screen', rigolScreenId);");
    expect(engSrc).toContain("state.issueCameraCommand('rigol-focus', rigolScreenId);");
  });
});
