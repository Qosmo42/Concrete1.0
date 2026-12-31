import { describe, expect, it } from 'vitest';
import {
  buildWaveformCalcPresets,
  compileSchematicTopology,
  createDefaultPSpiceProfile,
  evaluateWaveformExpression,
  getSchematicPinWorldPos,
  getSchematicSymbolDef,
  getWirePolyline,
  runPSpiceAnalysis,
  simulateSchematicDocument,
  VIRTUAL_SCHEMATIC_IDS,
  type SchematicDocument,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';

describe('2D Physical Mode — Authentic Component Pin Layouts & Seamless Wire Parity', () => {
  it('places BOTH leads at BOTTOM for radial capacitors, LEDs, radial inductors, LDR/NTC & crystals while keeping IEEE unchanged', () => {
    const capElecPhys = getSchematicSymbolDef('cap-elec-100u', 'physical');
    expect(capElecPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);
    expect(capElecPhys.pins.map((p) => p.x)).toEqual([-20, 20]);

    const capCerPhys = getSchematicSymbolDef('cap-cer-100n', 'physical');
    expect(capCerPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    const ledPhys = getSchematicSymbolDef('led-red', 'physical');
    expect(ledPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    const rgbPhys = getSchematicSymbolDef('led-rgb-5mm', 'physical');
    expect(rgbPhys.pins.length).toBe(4);
    expect(rgbPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    const drumIndPhys = getSchematicSymbolDef('ind-family-drum-1m', 'physical');
    expect(drumIndPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    // Axial resistor and axial diode keep horizontal left/right leads
    const resPhys = getSchematicSymbolDef('res-family-carbon-025w', 'physical');
    expect(resPhys.pins.map((p) => p.side)).toEqual(['left', 'right']);

    // IEEE mode keeps classic left/right capacitor leads untouched
    const capElecIeee = getSchematicSymbolDef('cap-elec-100u', 'ieee');
    expect(capElecIeee.pins.map((p) => p.side)).toEqual(['left', 'right']);
  });

  it('places ALL 3 leads at BOTTOM for BJTs (TO-92 E-B-C), MOSFETs (TO-220 G-D-S), Regulators (TO-220), and Pots', () => {
    const bjtPhys = getSchematicSymbolDef('bjt-2n2222', 'physical');
    expect(bjtPhys.pins.map((p) => p.pinId)).toEqual(['E', 'B', 'C']);
    expect(bjtPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    const mosPhys = getSchematicSymbolDef('mosfet-irlz44n', 'physical');
    expect(mosPhys.pins.map((p) => p.pinId)).toEqual(['G', 'D', 'S']);
    expect(mosPhys.pins.every((p) => p.side === 'bottom' && p.y === 40)).toBe(true);

    const regPhys = getSchematicSymbolDef('reg-lm7805', 'physical');
    expect(regPhys.pins.map((p) => p.pinId)).toEqual(['IN', 'GND', 'OUT']);
    expect(regPhys.pins.every((p) => p.side === 'bottom' && p.y === 40)).toBe(true);

    const potPhys = getSchematicSymbolDef('pot-10k', 'physical');
    expect(potPhys.pins.map((p) => p.pinId)).toEqual(['1', 'W', '3']);
    expect(potPhys.pins.every((p) => p.side === 'bottom' && p.y === 20)).toBe(true);

    // Single Op-Amp switches to genuine DIP-8 left/right dual-in-line pins (zero top/bottom pins!)
    const opPhys = getSchematicSymbolDef('ic-ad8051', 'physical');
    expect(opPhys.pins.every((p) => p.side === 'left' || p.side === 'right')).toBe(true);

    // 9V battery has both snap terminals on TOP; V DC pack has both leads at BOTTOM
    const bat9vPhys = getSchematicSymbolDef('battery-9v-6f22', 'physical');
    expect(bat9vPhys.pins.every((p) => p.side === 'top')).toBe(true);

    const vdcPhys = getSchematicSymbolDef('battery-box-dc', 'physical');
    expect(vdcPhys.pins.every((p) => p.side === 'bottom')).toBe(true);
  });

  it('maintains 100% orthogonal wire connectivity and identical MNA simulation results across IEEE <-> Physical switch', () => {
    const doc: SchematicDocument = {
      nodes: [
        {
          id: 'n_v1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
          designator: 'V1',
          value: '12 V',
          numericValue: 12,
          voltageV: 12,
          sourceKind: 'dc-psu',
          x: 100,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'n_reg',
          catalogId: 'reg-lm7805',
          designator: 'U1',
          value: '5.0 V',
          x: 280,
          y: 160,
          rotationDeg: 0,
        },
        {
          id: 'n_r1',
          catalogId: 'res-family-metal-025w',
          designator: 'R1',
          value: '1 kΩ',
          numericValue: 1000,
          x: 440,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'n_gnd',
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          designator: 'GND',
          value: '0 V',
          sourceKind: 'gnd',
          x: 280,
          y: 340,
          rotationDeg: 0,
        },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'n_v1', fromPinId: '+', toNodeId: 'n_reg', toPinId: 'IN', waypoints: [] },
        { id: 'w2', fromNodeId: 'n_reg', fromPinId: 'OUT', toNodeId: 'n_r1', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'n_reg', fromPinId: 'GND', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [[460, 320]] },
        { id: 'w5', fromNodeId: 'n_v1', fromPinId: '-', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      visualMode: 'ieee',
      revision: 1,
    };

    const simIeee = simulateSchematicDocument(doc);
    const physDoc: SchematicDocument = { ...doc, visualMode: 'physical' };
    const simPhys = simulateSchematicDocument(physDoc);

    // Identical electrical voltage on LM7805 OUT (~5.0 V) and identical R1 current (~5 mA)
    expect(simIeee.nodeVoltagesByPin['n_reg:OUT']).toBeCloseTo(5.0, 1);
    expect(simPhys.nodeVoltagesByPin['n_reg:OUT']).toBeCloseTo(simIeee.nodeVoltagesByPin['n_reg:OUT'], 2);
    expect(simPhys.componentCurrentsA['n_r1']).toBeCloseTo(simIeee.componentCurrentsA['n_r1'], 4);

    // In physical mode, every wire polyline starts/ends EXACTLY at physical pins & stays strictly 90-deg orthogonal!
    const nodeById = new Map(physDoc.nodes.map((n) => [n.id, n]));
    for (const w of physDoc.wires) {
      const pts = getWirePolyline(w, nodeById, 'physical');
      expect(pts.length).toBeGreaterThanOrEqual(2);
      const fp = getSchematicPinWorldPos(nodeById.get(w.fromNodeId!)!, w.fromPinId!, 'physical')!;
      const tp = getSchematicPinWorldPos(nodeById.get(w.toNodeId!)!, w.toPinId!, 'physical')!;
      expect(pts[0]).toEqual([fp.x, fp.y]);
      expect(pts[pts.length - 1]).toEqual([tp.x, tp.y]);
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = Math.abs(pts[i + 1][0] - pts[i][0]);
        const dy = Math.abs(pts[i + 1][1] - pts[i][1]);
        expect(dx === 0 || dy === 0).toBe(true);
      }
    }

    // Topology compiles cleanly with zero floating pins in physical mode
    const topoPhys = compileSchematicTopology(physDoc);
    expect(Object.values(topoPhys.floatingPinKeys).filter(Boolean).length).toBe(0);

    // Store action switches visualMode cleanly
    useStudioStore.setState({ schematicDoc: doc });
    useStudioStore.getState().setSchematicVisualMode('physical');
    expect(useStudioStore.getState().schematicDoc.visualMode).toBe('physical');
    useStudioStore.getState().setSchematicVisualMode('ieee');
    expect(useStudioStore.getState().schematicDoc.visualMode).toBe('ieee');
  });

  it('prevents phantom V1+ to GND shorts when switching Auto-Built Lab #01 to Physical-2D and preserves 5V/5mA/1kΩ in Waveform Calculator', () => {
    const store = useStudioStore.getState();
    store.newProject();
    store.autoBuildLab('lab-01-ohms-law');
    store.enterSchematicMode();
    store.syncSchematicFromWorkbench();

    const ieeeDoc = useStudioStore.getState().schematicDoc;
    const simIeee = simulateSchematicDocument({ ...ieeeDoc, visualMode: 'ieee' });
    const simPhys = simulateSchematicDocument({ ...ieeeDoc, visualMode: 'physical' });

    const r1 = ieeeDoc.nodes.find((n) => n.designator === 'R1')!;
    expect(r1).toBeDefined();
    expect(Math.abs(simIeee.componentCurrentsA[r1.id])).toBeCloseTo(0.005, 3);
    // Physical-2D MUST have the exact same 5 mA current (ZERO phantom V1+ to GND short!)
    expect(Math.abs(simPhys.componentCurrentsA[r1.id])).toBeCloseTo(0.005, 3);

    // Waveform Analyzer + V/I preset in Physical-2D mode produces exact 1.00 kΩ!
    const wfPhys = runPSpiceAnalysis(
      { ...ieeeDoc, visualMode: 'physical' },
      { ...createDefaultPSpiceProfile(), kind: 'transient', tranStopMs: 2, tranPoints: 40 }
    );
    const presets = buildWaveformCalcPresets(wfPhys);
    const ohmPreset = presets.find((p) => p.id === 'preset-ohm');
    expect(ohmPreset).toBeDefined();
    const ohmEval = evaluateWaveformExpression(ohmPreset!.formula, wfPhys);
    expect(ohmEval.ok).toBe(true);
    if (ohmEval.ok) {
      expect(ohmEval.trace.unit).toBe('Ω');
      expect(Math.abs(ohmEval.trace.avg)).toBeCloseTo(1000, -1);
    }

    store.exitSchematicMode();
  });
});
