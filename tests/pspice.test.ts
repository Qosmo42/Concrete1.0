import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  extractSchematicFromWorkbench,
  runPSpiceAnalysis,
  sampleSchematicScope2D,
  SCOPE_2D_TIME_SCALES_US,
  simulateSchematicDocument,
  createDefaultPSpiceProfile,
  type SchematicDocument,
} from '../src/core/schematic';
import {
  computeScopeTrigLimitV,
  conditionScopeChannelSamples,
  parseScopeVoltageInput,
  stepScopeTimeScaleUs,
  stepScopeTrigLevelV,
  stepScopeVScale,
} from '../src/ui/PSpiceRigolScopePanel';
import {
  clearMnaTransientCache,
  getMnaTransientCacheStats,
  isWorkbenchCircuitDynamic,
  stepLiveWorkbenchSimulation,
} from '../src/core/simulation';
import { useStudioStore } from '../src/store/useStudioStore';

function buildCustomDiodeSchematic(): SchematicDocument {
  return {
    nodes: [
      {
        id: 'n_v1',
        catalogId: 'sym-dc-psu',
        designator: 'V1',
        value: '5 V',
        numericValue: 5,
        x: 100,
        y: 200,
        rotationDeg: 0,
        sourceKind: 'dc-psu',
        voltageV: 5,
      },
      {
        id: 'n_d1',
        catalogId: 'diode-1n4007',
        designator: 'D1',
        value: '1N4007',
        x: 260,
        y: 160,
        rotationDeg: 0,
      },
      {
        id: 'n_r1',
        catalogId: 'res-1k',
        designator: 'R1',
        value: '1 kΩ',
        numericValue: 1000,
        x: 420,
        y: 160,
        rotationDeg: 0,
      },
      {
        id: 'n_gnd',
        catalogId: 'sym-gnd',
        designator: 'GND1',
        value: '0 V',
        x: 260,
        y: 320,
        rotationDeg: 0,
        sourceKind: 'gnd',
      },
    ],
    wires: [
      { id: 'w1', fromNodeId: 'n_v1', fromPinId: '+', toNodeId: 'n_d1', toPinId: 'A', waypoints: [] },
      { id: 'w2', fromNodeId: 'n_d1', fromPinId: 'K', toNodeId: 'n_r1', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_v1', fromPinId: '-', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [
      {
        id: 'prb_vout',
        kind: 'voltage',
        nodeId: 'n_r1',
        pinId: '1',
        label: 'V(N1)',
        color: '#facc15',
        x: 380,
        y: 160,
      },
      {
        id: 'prb_id1',
        kind: 'current',
        nodeId: 'n_d1',
        label: 'I(D1)',
        color: '#34d399',
        x: 260,
        y: 160,
      },
    ],
    hiddenBiasIds: [],
    revision: 1,
  };
}

function buildRcChargingSchematic(): SchematicDocument {
  // 5 V DC -> 1 kΩ -> 10 µF -> GND => tau = R*C = 10 ms!
  return {
    nodes: [
      {
        id: 'n_v1',
        catalogId: 'sym-dc-psu',
        designator: 'V1',
        value: '5 V',
        numericValue: 5,
        x: 100,
        y: 200,
        rotationDeg: 0,
        sourceKind: 'dc-psu',
        voltageV: 5,
      },
      {
        id: 'n_r1',
        catalogId: 'res-1k',
        designator: 'R1',
        value: '1 kΩ',
        numericValue: 1000,
        x: 260,
        y: 160,
        rotationDeg: 0,
      },
      {
        id: 'n_c1',
        catalogId: 'cap-elec-10u',
        designator: 'C1',
        value: '10 µF',
        numericValue: 10e-6,
        x: 420,
        y: 220,
        rotationDeg: 90,
      },
      {
        id: 'n_gnd',
        catalogId: 'sym-gnd',
        designator: 'GND1',
        value: '0 V',
        x: 260,
        y: 340,
        rotationDeg: 0,
        sourceKind: 'gnd',
      },
    ],
    wires: [
      { id: 'w1', fromNodeId: 'n_v1', fromPinId: '+', toNodeId: 'n_r1', toPinId: '1', waypoints: [] },
      { id: 'w2', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_c1', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_c1', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_v1', fromPinId: '-', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [
      {
        id: 'prb_vc',
        kind: 'voltage',
        nodeId: 'n_c1',
        pinId: '1',
        label: 'V(C1)',
        color: '#22d3ee',
        x: 420,
        y: 180,
      },
    ],
    hiddenBiasIds: [],
    revision: 1,
  };
}

describe('Phase 10 — PSpice Pro Multi-Domain Engine, Probes, Dismissible Badges & 60 FPS MNA Cache', () => {
  beforeEach(() => {
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
  });

  it('solves DC Bias Point on Lab #03 Voltage Divider with exact V, I, and W operating points', () => {
    const store = useStudioStore.getState();
    expect(store.autoBuildLab('lab-03-voltage-divider')).toBe(true);
    const s = useStudioStore.getState();

    const doc = extractSchematicFromWorkbench({
      components: s.components,
      instruments: s.instruments,
      netlist: s.netlist,
      psu: s.psu,
      acSource: s.acSource,
      rigol: s.rigol,
    });
    expect(doc.probes).toEqual([]);
    expect(doc.hiddenBiasIds).toEqual([]);

    const overlay = simulateSchematicDocument(doc, 'semi-ideal');
    expect(overlay.converged).toBe(true);
    expect(Object.keys(overlay.componentPowerW).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(overlay.pinNetIds).length).toBeGreaterThanOrEqual(4);

    const bias = runPSpiceAnalysis(
      doc,
      { ...createDefaultPSpiceProfile(), kind: 'bias' },
      'semi-ideal'
    );
    expect(bias.kind).toBe('bias');
    expect(bias.biasNodes.some((n) => n.netId === 'GND' && Math.abs(n.voltageV) < 0.01)).toBe(true);
    expect(bias.biasNodes.some((n) => Math.abs(n.voltageV - 10) < 0.15)).toBe(true);
    expect(bias.biasNodes.some((n) => Math.abs(n.voltageV - 5.0) < 0.15)).toBe(true);

    const r1 = bias.biasComponents.find((c) => c.designator === 'R1');
    const r2 = bias.biasComponents.find((c) => c.designator === 'R2');
    expect(r1).toBeDefined();
    expect(r2).toBeDefined();
    expect(Math.abs(r1!.voltageV)).toBeGreaterThan(4.8);
    expect(Math.abs(r1!.voltageV)).toBeLessThan(5.2);
    expect(Math.abs(r1!.currentA)).toBeGreaterThan(0.0047);
    expect(Math.abs(r1!.currentA)).toBeLessThan(0.0053);
    expect(r1!.powerW).toBeGreaterThan(0.023);
    expect(r1!.powerW).toBeLessThan(0.027);
  });

  it('solves nonlinear DC Sweep on 1N4007 Diode + 1 kΩ resistor showing authentic Shockley knee curve', () => {
    const doc = buildCustomDiodeSchematic();
    const res = runPSpiceAnalysis(
      doc,
      {
        ...createDefaultPSpiceProfile(),
        kind: 'dc-sweep',
        dcStartV: 0,
        dcStopV: 5,
        dcSteps: 51,
      },
      'semi-ideal'
    );

    expect(res.kind).toBe('dc-sweep');
    expect(res.xValues.length).toBe(51);
    expect(res.xUnit).toBe('V');
    expect(res.traces.length).toBe(2);

    const vOutTrace = res.traces.find((t) => t.probeId === 'prb_vout')!;
    const iDiodeTrace = res.traces.find((t) => t.probeId === 'prb_id1')!;
    expect(vOutTrace).toBeDefined();
    expect(iDiodeTrace).toBeDefined();

    // Below knee (V_in = 0.2 V, index 2): diode blocks -> tiny current < 0.05 mA
    expect(iDiodeTrace.values[2]).toBeLessThan(0.0001);
    expect(vOutTrace.values[2]).toBeLessThan(0.05);

    // Above knee (V_in = 5.0 V, last index): Vf ≈ 0.7 V -> V_out ≈ 4.2–4.4 V, I ≈ 4.2–4.4 mA
    const lastIdx = res.xValues.length - 1;
    expect(vOutTrace.values[lastIdx]).toBeGreaterThan(4.0);
    expect(vOutTrace.values[lastIdx]).toBeLessThan(4.5);
    expect(iDiodeTrace.values[lastIdx]).toBeGreaterThan(0.004);
    expect(iDiodeTrace.values[lastIdx]).toBeLessThan(0.0046);

    // Also verify Lab #04 RC Low-Pass (which uses AC Source instead of DC PSU) sweeps cleanly as DC!
    useStudioStore.getState().autoBuildLab('lab-04-rc-lowpass');
    const s8 = useStudioStore.getState();
    const doc8 = extractSchematicFromWorkbench({
      components: s8.components,
      instruments: s8.instruments,
      netlist: s8.netlist,
      psu: s8.psu,
      acSource: s8.acSource,
      rigol: s8.rigol,
    });
    const res8 = runPSpiceAnalysis(
      doc8,
      { ...createDefaultPSpiceProfile(), kind: 'dc-sweep', dcStartV: 0, dcStopV: 6, dcSteps: 31 },
      'semi-ideal'
    );
    expect(res8.traces.length).toBeGreaterThanOrEqual(1);
    expect(res8.traces[0].max).toBeGreaterThan(4.5);
  });

  it('solves Time-Domain Transient for RC charging (tau = 10 ms) and AC sine wave (Lab #06)', () => {
    // 1. RC exponential step charging
    const rcDoc = buildRcChargingSchematic();
    const trRc = runPSpiceAnalysis(
      rcDoc,
      { ...createDefaultPSpiceProfile(), kind: 'transient', tranStopMs: 50, tranPoints: 101 },
      'semi-ideal'
    );
    expect(trRc.kind).toBe('transient');
    expect(trRc.xValues.length).toBe(101);
    expect(trRc.xUnit).toBe('s');
    const vc = trRc.traces[0];
    expect(vc.values[0]).toBeLessThan(0.2); // starts uncharged near 0 V
    // At t = 10 ms (index 20 = 1*tau), Vc ≈ 5 * (1 - 1/e) = 3.16 V
    expect(vc.values[20]).toBeGreaterThan(2.85);
    expect(vc.values[20]).toBeLessThan(3.45);
    // At t = 50 ms (5*tau), Vc ≈ 4.97 V
    expect(vc.values[100]).toBeGreaterThan(4.85);

    // 2. AC Sine Wave on Lab #06 RC Low-Pass Filter (1 kHz)
    useStudioStore.getState().autoBuildLab('lab-06-rc-lowpass');
    const s6 = useStudioStore.getState();
    const doc6 = extractSchematicFromWorkbench({
      components: s6.components,
      instruments: s6.instruments,
      netlist: s6.netlist,
      psu: s6.psu,
      acSource: s6.acSource,
      rigol: s6.rigol,
    });
    const trAc = runPSpiceAnalysis(
      doc6,
      { ...createDefaultPSpiceProfile(), kind: 'transient', tranStopMs: 4, tranPoints: 120 },
      'semi-ideal'
    );
    expect(trAc.traces.length).toBeGreaterThanOrEqual(1);
    // 5 Vrms @ 1 kHz through 1 kΩ + 100 nF (fc=1.59 kHz): |H(1kHz)| ≈ 0.847 -> Vpp ≈ 12.0 V
    expect(trAc.traces[0].vpp).toBeGreaterThan(9.5);
    expect(trAc.traces[0].vpp).toBeLessThan(13.5);
  });

  it('solves Complex Small-Signal AC Bode Sweep on Lab #06 (1 kΩ + 100 nF) detecting -3 dB cutoff f_c ≈ 1.59 kHz within ±5%', () => {
    useStudioStore.getState().autoBuildLab('lab-06-rc-lowpass');
    const s = useStudioStore.getState();
    const doc = extractSchematicFromWorkbench({
      components: s.components,
      instruments: s.instruments,
      netlist: s.netlist,
      psu: s.psu,
      acSource: s.acSource,
      rigol: s.rigol,
    });

    const ac = runPSpiceAnalysis(
      doc,
      {
        ...createDefaultPSpiceProfile(),
        kind: 'ac-sweep',
        acStartHz: 10,
        acStopHz: 1_000_000,
        acPoints: 80,
      },
      'semi-ideal'
    );

    expect(ac.kind).toBe('ac-sweep');
    expect(ac.xLogScale).toBe(true);
    expect(ac.xUnit).toBe('Hz');
    expect(ac.xValues.length).toBe(80);
    expect(ac.traces.length).toBeGreaterThanOrEqual(1);

    const bode = ac.traces[0];
    expect(bode.unit).toBe('dB');
    expect(bode.phaseDeg?.length).toBe(80);
    // Passband at 10 Hz ≈ 0 dB
    expect(bode.values[0]).toBeGreaterThan(-0.2);
    expect(bode.values[0]).toBeLessThan(0.2);
    // High-frequency attenuation at 1 MHz ≈ -56 dB
    expect(bode.values[79]).toBeLessThan(-45);
    // Phase rolls from ~0° to ~-90°
    expect(bode.phaseDeg![0]).toBeGreaterThan(-5);
    expect(bode.phaseDeg![79]).toBeLessThan(-80);

    // Lab #06 BFS column ordering: R1 (hop 1 from VAC1) sits cleanly ABOVE C1 (hop 2)!
    const r1Node = doc.nodes.find((n) => n.designator === 'R1');
    const c1Node = doc.nodes.find((n) => n.designator === 'C1');
    expect(r1Node).toBeDefined();
    expect(c1Node).toBeDefined();
    expect(r1Node!.y).toBeLessThan(c1Node!.y);

    // Exact analytical cutoff f_c = 1 / (2*pi*1000*100e-9) = 1591.55 Hz (±5% = 1512..1671 Hz)
    expect(bode.cutoffHz).not.toBeNull();
    expect(bode.cutoffHz!).toBeGreaterThan(1591.55 * 0.95);
    expect(bode.cutoffHz!).toBeLessThan(1591.55 * 1.05);
    expect(ac.summaryNoteFa).toContain('\u2066-3 dB\u2069');
    expect(ac.summaryNoteFa).not.toContain('3dB−');
  });

  it('supports store V/I/W bias toggles, individual bias badge dismiss/restore, and probe add/remove lifecycle', () => {
    const store = useStudioStore.getState();
    store.autoBuildLab('lab-06-rc-lowpass');
    store.syncSchematicFromWorkbench();

    // Default V/I/W toggles (Phase 17: all false for clean uncluttered canvas; probes used on demand)
    expect(useStudioStore.getState().schematicShowV).toBe(false);
    expect(useStudioStore.getState().schematicShowI).toBe(false);
    expect(useStudioStore.getState().schematicShowW).toBe(false);

    useStudioStore.getState().toggleSchematicShowW();
    expect(useStudioStore.getState().schematicShowW).toBe(true);
    useStudioStore.getState().toggleSchematicShowV();
    expect(useStudioStore.getState().schematicShowV).toBe(true);
    useStudioStore.getState().toggleSchematicShowV();
    expect(useStudioStore.getState().schematicShowV).toBe(false);
    useStudioStore.getState().toggleSchematicShowW();
    expect(useStudioStore.getState().schematicShowW).toBe(false);

    // Individual badge dismiss & restore
    useStudioStore.getState().dismissSchematicBiasBadge('v:N1');
    useStudioStore.getState().dismissSchematicBiasBadge('i:sch_r1');
    expect(useStudioStore.getState().schematicDoc.hiddenBiasIds).toEqual(['v:N1', 'i:sch_r1']);

    useStudioStore.getState().restoreSchematicBiasBadges();
    expect(useStudioStore.getState().schematicDoc.hiddenBiasIds).toEqual([]);

    // Probe add, PSpice run, and remove
    const cNode = useStudioStore.getState().schematicDoc.nodes.find((n) => n.catalogId.startsWith('cap-'))!;
    expect(cNode).toBeDefined();

    const prb = useStudioStore.getState().addSchematicProbe({
      kind: 'voltage',
      nodeId: cNode.id,
      pinId: '1',
      label: 'V(C1)',
      x: cNode.x,
      y: cNode.y,
    });
    expect(useStudioStore.getState().schematicDoc.probes.length).toBe(1);

    const res = useStudioStore.getState().runPspiceAnalysis('ac-sweep');
    expect(res).not.toBeNull();
    expect(useStudioStore.getState().pspicePlotterOpen).toBe(true);
    expect(res!.traces.some((t) => t.probeId === prb.id)).toBe(true);
    expect(res!.traces[0].cutoffHz!).toBeGreaterThan(1510);
    expect(res!.traces[0].cutoffHz!).toBeLessThan(1675);

    // Preserve probe across 3D->2D re-sync
    useStudioStore.getState().syncSchematicFromWorkbench();
    expect(useStudioStore.getState().schematicDoc.probes.some((p) => p.id === prb.id)).toBe(true);

    // Removing the probe immediately drops its trace
    useStudioStore.getState().removeSchematicProbe(prb.id);
    expect(useStudioStore.getState().schematicDoc.probes.length).toBe(0);
    expect(
      useStudioStore.getState().pspiceResult?.traces.some((t) => t.probeId === prb.id)
    ).toBe(false);
  });

  it('caches steady-state MNA transient solves in O(1), detects dynamic vs static circuits, and avoids idle store broadcasts', () => {
    const store = useStudioStore.getState();
    store.autoBuildLab('lab-06-rc-lowpass');
    clearMnaTransientCache();

    const s = useStudioStore.getState();
    const r1 = stepLiveWorkbenchSimulation({
      netlist: s.netlist,
      components: s.components,
      psu: s.psu,
      acSource: s.acSource,
      multimeter: s.multimeter,
      globalFidelity: s.globalFidelity,
      prevResult: null,
      dtSec: 0.05,
    });
    expect(r1.transientCacheHit).toBe(false);
    expect(getMnaTransientCacheStats().misses).toBe(1);
    expect(getMnaTransientCacheStats().hits).toBe(0);

    // Repeating with identical steady-state inputs MUST reuse cached waveforms in O(1)!
    const r2 = stepLiveWorkbenchSimulation({
      netlist: s.netlist,
      components: s.components,
      psu: s.psu,
      acSource: s.acSource,
      multimeter: s.multimeter,
      globalFidelity: s.globalFidelity,
      prevResult: r1,
      dtSec: 0.05,
    });
    expect(r2.transientCacheHit).toBe(true);
    expect(r2.transientWaveforms).toBe(r1.transientWaveforms);
    expect(getMnaTransientCacheStats().hits).toBe(1);

    // Changing AC frequency MUST invalidate cache and recompute fresh waveforms!
    const r3 = stepLiveWorkbenchSimulation({
      netlist: s.netlist,
      components: s.components,
      psu: s.psu,
      acSource: { ...s.acSource, freqHz: 2500 },
      multimeter: s.multimeter,
      globalFidelity: s.globalFidelity,
      prevResult: r2,
      dtSec: 0.05,
    });
    expect(r3.transientCacheHit).toBe(false);
    expect(r3.transientWaveforms).not.toBe(r2.transientWaveforms);
    expect(getMnaTransientCacheStats().misses).toBe(2);

    // Zero-waste Zustand broadcasts on steady-state Voltage Divider (Lab #03)
    useStudioStore.getState().autoBuildLab('lab-03-voltage-divider');
    expect(isWorkbenchCircuitDynamic(useStudioStore.getState())).toBe(false);

    // Advance past 7*tau (40 s) to reach exact thermal equilibrium (31.50°C)
    for (let i = 0; i < 20; i++) {
      useStudioStore.getState().stepSimulation(2.0);
    }
    expect(isWorkbenchCircuitDynamic(useStudioStore.getState())).toBe(false);

    let subscriberCalls = 0;
    const unsub = useStudioStore.subscribe(() => {
      subscriberCalls++;
    });
    for (let i = 0; i < 10; i++) {
      useStudioStore.getState().stepSimulation(0.05);
    }
    unsub();
    expect(subscriberCalls).toBe(0);

    // Idle event-driven Lab #28 (ESP32 ultrasonic alarm) is NOT continuously dynamic
    useStudioStore.getState().autoBuildLab('lab-28-esp32-ultrasonic-alarm');
    expect(isWorkbenchCircuitDynamic(useStudioStore.getState())).toBe(false);

    // Powered Blink MCU (Lab #21) IS dynamic!
    useStudioStore.getState().autoBuildLab('lab-21-arduino-blink');
    useStudioStore.getState().stepSimulation(0.05);
    expect(isWorkbenchCircuitDynamic(useStudioStore.getState())).toBe(true);
  });

  it('supports Phase 11 wire-anywhere V/I probing, PSpice wire-probe tracing, and dedicated scope/dmm instrument views', () => {
    const store = useStudioStore.getState();
    expect(store.autoBuildLab('lab-03-voltage-divider')).toBe(true);
    store.syncSchematicFromWorkbench();
    store.runSchematicSimulation();

    const s = useStudioStore.getState();
    const sim = s.schematicSim!;
    expect(sim.nodeNetList.length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(sim.wireVoltagesV).length).toBe(s.schematicDoc.wires.length);
    expect(Object.keys(sim.wireCurrentsA).length).toBe(s.schematicDoc.wires.length);

    // Find the midpoint series wire between R1 and R2 (excluding the 0 A high-Z DMM voltmeter lead!)
    const r1Node = s.schematicDoc.nodes.find((n) => n.designator === 'R1')!;
    const r2Node = s.schematicDoc.nodes.find((n) => n.designator === 'R2')!;
    const dmmNode = s.schematicDoc.nodes.find((n) => n.sourceKind === 'dmm');
    const midWire = s.schematicDoc.wires.find(
      (w) =>
        (w.fromNodeId === r1Node.id && w.toNodeId === r2Node.id) ||
        (w.fromNodeId === r2Node.id && w.toNodeId === r1Node.id)
    )!;
    expect(midWire).toBeDefined();
    expect(sim.wireVoltagesV[midWire.id]).toBeGreaterThan(4.4);
    expect(sim.wireVoltagesV[midWire.id]).toBeLessThan(5.6);
    expect(Math.abs(sim.wireCurrentsA[midWire.id])).toBeGreaterThan(0.004);
    expect(Math.abs(sim.wireCurrentsA[midWire.id])).toBeLessThan(0.006);
    // High-Z DMM probe lead carries 0 A by KCL while reading ~4.93 V!
    if (dmmNode) {
      const dmmWire = s.schematicDoc.wires.find(
        (w) => w.fromNodeId === dmmNode.id || w.toNodeId === dmmNode.id
      );
      if (dmmWire) expect(sim.wireCurrentsA[dmmWire.id]).toBe(0);
    }

    // Pin a wire-anchored Voltage Probe and Current Probe right on that wire!
    const midNet = sim.pinNetIds[`${midWire.fromNodeId}:${midWire.fromPinId}`];
    const vWirePrb = useStudioStore.getState().addSchematicProbe({
      kind: 'voltage',
      nodeId: '',
      wireId: midWire.id,
      netId: midNet,
      label: `V(${midNet})`,
      x: 320,
      y: 165,
      anchorX: 320,
      anchorY: 165,
    });
    const iWirePrb = useStudioStore.getState().addSchematicProbe({
      kind: 'current',
      nodeId: '',
      wireId: midWire.id,
      netId: midNet,
      label: 'I(branch)',
      x: 340,
      y: 165,
      anchorX: 340,
      anchorY: 165,
    });

    // Dedicated instrument views ('scope' and 'dmm') sync cleanly with pspicePlotterOpen
    expect(useStudioStore.getState().schematicInstrumentView).toBe('none');
    useStudioStore.getState().setPspiceProfile({ kind: 'transient' });
    useStudioStore.getState().openSchematicInstrument('scope');
    expect(useStudioStore.getState().schematicInstrumentView).toBe('scope');
    expect(useStudioStore.getState().pspicePlotterOpen).toBe(true);

    const pspiceRes = useStudioStore.getState().pspiceResult!;
    expect(pspiceRes).not.toBeNull();
    expect(pspiceRes.kind).toBe('transient');
    const vTrace = pspiceRes.traces.find((t) => t.probeId === vWirePrb.id);
    const iTrace = pspiceRes.traces.find((t) => t.probeId === iWirePrb.id);
    expect(vTrace).toBeDefined();
    expect(iTrace).toBeDefined();
    expect(vTrace!.avg).toBeGreaterThan(4.6);
    expect(vTrace!.avg).toBeLessThan(5.4);
    expect(Math.abs(iTrace!.avg)).toBeGreaterThan(0.0045);

    // Wire-anchored probe ALSO works seamlessly in AC Bode mode (-6.02 dB for 2:1 divider!)
    const acWire = useStudioStore.getState().runPspiceAnalysis('ac-sweep')!;
    const vAcTrace = acWire.traces.find((t) => t.probeId === vWirePrb.id);
    expect(vAcTrace).toBeDefined();
    expect(vAcTrace!.avg).toBeCloseTo(-6.02, 1);

    // Switch to dedicated 2D Multimeter view and then close back to full schematic
    useStudioStore.getState().openSchematicInstrument('dmm');
    expect(useStudioStore.getState().schematicInstrumentView).toBe('dmm');
    expect(useStudioStore.getState().pspicePlotterOpen).toBe(false);

    useStudioStore.getState().closeSchematicInstrument();
    expect(useStudioStore.getState().schematicInstrumentView).toBe('none');
    expect(useStudioStore.getState().pspicePlotterOpen).toBe(false);

    // Deleting the wire cleanly removes its wire-anchored probes!
    useStudioStore.getState().removeSchematicWire(midWire.id);
    expect(useStudioStore.getState().schematicDoc.probes.some((p) => p.wireId === midWire.id)).toBe(false);
  });

  it('samples authentic multi-channel 2D RIGOL DS1054Z waveforms with edge triggering & MEASURE metrics on Lab #06', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-06-rc-lowpass')).toBe(true);
    useStudioStore.getState().syncSchematicFromWorkbench();
    const doc = useStudioStore.getState().schematicDoc;

    const scope = sampleSchematicScope2D(doc, { samplePoints: 240 }, 'semi-ideal');
    expect(scope.timesS).toHaveLength(240);
    expect(scope.channels[1].connected).toBe(true);
    expect(scope.channels[1].voltagesV).toHaveLength(240);
    expect(scope.triggered).toBe(true);

    // 5 Vrms / 1 kHz through 1 kΩ + 100 nF RC low-pass -> ~12 Vpp, ~4.2 Vrms, ~1 kHz sine wave!
    expect(scope.channels[1].vpp).toBeGreaterThan(9.5);
    expect(scope.channels[1].vpp).toBeLessThan(13.5);
    expect(scope.channels[1].vrms).toBeGreaterThan(3.0);
    expect(scope.channels[1].freqHz).not.toBeNull();
    expect(scope.channels[1].freqHz!).toBeGreaterThan(850);
    expect(scope.channels[1].freqHz!).toBeLessThan(1150);
    expect(scope.channels[1].dutyPct!).toBeGreaterThan(40);
    expect(scope.channels[1].dutyPct!).toBeLessThan(60);
    expect(scope.suggestedTimeScaleUs).toBeGreaterThanOrEqual(100);
    expect(scope.channels[1].suggestedVScale).toBeGreaterThanOrEqual(1);
  });

  it('steps TIME/DIV smoothly across full 0.5µs..100ms ladder & samples exact 12×timeScaleUs windows without clamping', () => {
    // 1. Traverse entire 17-step 1-2-5 ladder CW (100 ms -> 0.5 µs) and CCW (0.5 µs -> 100 ms)
    expect(SCOPE_2D_TIME_SCALES_US[0]).toBe(0.5);
    expect(SCOPE_2D_TIME_SCALES_US[SCOPE_2D_TIME_SCALES_US.length - 1]).toBe(100_000);

    let cur = 100_000;
    const visitedDown: number[] = [cur];
    for (let i = 0; i < SCOPE_2D_TIME_SCALES_US.length - 1; i++) {
      cur = stepScopeTimeScaleUs(cur, 1); // CW zooms IN (smaller time/div)
      visitedDown.push(cur);
    }
    expect(cur).toBe(0.5);
    expect(visitedDown).toEqual([...SCOPE_2D_TIME_SCALES_US].reverse());

    const visitedUp: number[] = [cur];
    for (let i = 0; i < SCOPE_2D_TIME_SCALES_US.length - 1; i++) {
      cur = stepScopeTimeScaleUs(cur, -1); // CCW zooms OUT (larger time/div)
      visitedUp.push(cur);
    }
    expect(cur).toBe(100_000);
    expect(visitedUp).toEqual([...SCOPE_2D_TIME_SCALES_US]);

    // 2. Functional V/DIV stepping across 10X (10mV..100V) and 1X (1mV..10V)
    let v10 = 100;
    for (let i = 0; i < 20; i++) v10 = stepScopeVScale(v10, 1, 10);
    expect(v10).toBe(0.01);
    let v1 = 10;
    for (let i = 0; i < 20; i++) v1 = stepScopeVScale(v1, 1, 1);
    expect(v1).toBe(0.001);

    // 3. Exact 12 × timeScaleUs capture span across 0.5µs, 10µs, 500µs, 50ms, and 100ms!
    expect(useStudioStore.getState().autoBuildLab('lab-06-rc-lowpass')).toBe(true);
    useStudioStore.getState().syncSchematicFromWorkbench();
    const doc = useStudioStore.getState().schematicDoc;

    for (const tUs of [0.5, 10, 500, 50_000, 100_000]) {
      const res = sampleSchematicScope2D(doc, { timeScaleUs: tUs, samplePoints: 180 }, 'semi-ideal');
      expect(res.timeScaleUs).toBe(tUs);
      const expectedSpanS = (tUs * 12) / 1e6;
      expect(res.totalSpanS).toBeCloseTo(expectedSpanS, 9);
      expect(res.timesS[0]).toBe(0);
      expect(res.timesS[res.timesS.length - 1]).toBeCloseTo(expectedSpanS, 9);
    }

    // Zoomed-in 0.5µs/div on 1 kHz AC still locks trigger cleanly on rising edge!
    const zoomed = sampleSchematicScope2D(
      doc,
      { timeScaleUs: 0.5, samplePoints: 180, trigCh: 1, trigLevelV: 0, trigSlope: 'rising' },
      'semi-ideal'
    );
    expect(zoomed.triggered).toBe(true);
  });

  it('unlocks TRIG LVL past 0.20 V at 50 mV/div, supports Shift fast-step & direct typing, and reads exact 5.00 V (never 50 V) on 10X probe', () => {
    // 1. TRIG LVL must NEVER lock at ±0.20 V on 50 mV/div!
    expect(computeScopeTrigLimitV(0.05, 5.0)).toBeCloseTo(6.5, 3);
    expect(computeScopeTrigLimitV(0.05, 0)).toBeGreaterThanOrEqual(1.0);

    let trig = 0;
    for (let i = 0; i < 60; i++) {
      trig = stepScopeTrigLevelV(trig, 1, 0.05, 5.0, false);
    }
    expect(trig).toBeGreaterThan(2.5);
    expect(trig).toBeLessThanOrEqual(6.5);

    // Shift key steps 5× faster
    const normalStep = stepScopeTrigLevelV(0, 1, 1.0, 5.0, false);
    const shiftStep = stepScopeTrigLevelV(0, 1, 1.0, 5.0, true);
    expect(shiftStep).toBeCloseTo(normalStep * 5, 3);

    // Direct typing parser handles V & mV cleanly
    expect(parseScopeVoltageInput('2.5')).toBeCloseTo(2.5, 6);
    expect(parseScopeVoltageInput('-1.25 V')).toBeCloseTo(-1.25, 6);
    expect(parseScopeVoltageInput('500mV')).toBeCloseTo(0.5, 6);
    expect(parseScopeVoltageInput('abc')).toBeNull();

    // 2. Exact 5.00 V reading on a 5 V DC circuit (NEVER multiplied by 10 to 50.0 V on 10X probe!)
    const dc5Doc: SchematicDocument = {
      nodes: [
        {
          id: 'n_v5',
          catalogId: 'sym-dc-psu',
          designator: 'V1',
          value: '5 V',
          numericValue: 5,
          x: 120,
          y: 200,
          rotationDeg: 0,
          sourceKind: 'dc-psu',
          voltageV: 5,
        },
        {
          id: 'n_r',
          catalogId: 'res-1k',
          designator: 'R1',
          value: '1 kΩ',
          numericValue: 1000,
          x: 280,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'n_g',
          catalogId: 'sym-gnd',
          designator: 'GND1',
          value: '0 V',
          x: 200,
          y: 320,
          rotationDeg: 0,
          sourceKind: 'gnd',
        },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'n_v5', fromPinId: '+', toNodeId: 'n_r', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'n_r', fromPinId: '2', toNodeId: 'n_g', toPinId: 'GND', waypoints: [] },
        { id: 'w3', fromNodeId: 'n_v5', fromPinId: '-', toNodeId: 'n_g', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        {
          id: 'prb_5v',
          kind: 'voltage',
          nodeId: 'n_r',
          pinId: '1',
          label: 'V(5V)',
          color: '#facc15',
          x: 240,
          y: 200,
        },
      ],
      hiddenBiasIds: [],
      revision: 1,
    };

    const scope5 = sampleSchematicScope2D(dc5Doc, { timeScaleUs: 500, samplePoints: 120 }, 'semi-ideal');
    expect(scope5.channels[1].connected).toBe(true);
    expect(scope5.channels[1].vavg).toBeCloseTo(5.0, 1);
    expect(scope5.channels[1].vmax).toBeCloseTo(5.0, 1);

    const dcSamples = conditionScopeChannelSamples(
      scope5.channels[1].voltagesV,
      'DC',
      scope5.channels[1].vavg,
      false,
      scope5.timesS[1] - scope5.timesS[0]
    );
    expect(dcSamples[60]).toBeCloseTo(5.0, 1);
    expect(dcSamples[60]).toBeLessThan(6.0); // Strictly NOT 50 V!

    // 3. Structural wiring check: functional updaters, useDeferredValue, zero *10 voltage bug, direct TRIG input
    const panelSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'src', 'ui', 'PSpiceRigolScopePanel.tsx'),
      'utf8'
    );
    expect(panelSrc).toContain('useDeferredValue(timeScaleUs)');
    expect(panelSrc).toContain('setTimeScaleUs((prev) => stepScopeTimeScaleUs');
    expect(panelSrc).toContain('setChVScale((prev) =>');
    expect(panelSrc).toContain('data-testid="rigol2d-trig-input"');
    expect(panelSrc).not.toContain('* chProbeAtten[');
  });
});
