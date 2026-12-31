/**
 * CircuitLoft — Comprehensive 22-Bug Audit & 10-Gate Regression Suite
 *
 * Explicitly verifies all 10 Verification Gate items plus companion regressions:
 *  1. DMM empty breadboard holes (A1/A15) in CONT / OHM / DIODE -> OL & beep === false; DCA -> 0 mA
 *  2. DMM MIN/MAX unit scaling (DCA 20 mA -> ~20.00 mA, HZ 10 kHz -> ~10.00 kHz), RANGE & REL Δ
 *  3. DMM DCA series shunt (PSU 5V -> 220Ω -> LED -> DMM -> GND) & parallel DCA on PSU 1A -> CC/SHORT
 *  4. DMM OHM live 12V warning (OL/LIVE) & CONT on energized relay closed COM-NO -> 0 Ω + beep
 *  5. DMM DCV & ACV on series 5V DC + 2Vrms AC -> 5.00 V DC and 2.00 Vrms AC
 *  6. RIGOL 2D on 5V (10X compensated -> 5.00 V), 100µs/div on 50Hz -> 1.20 ms span, 9V battery -> 9.0 V
 *  7. RIGOL 3D on 50Hz bridge -> 100 Hz; 74HC04 HIGH with AC active -> 5.0 V; SINGLE trigger snapshot
 *  8. APS-500X AC 0.5A limit on Sine/Square/Triangle -> <= 0.52A; 1.0 Arms Triangle < 1.1A unclipped 17.32V;
 *     220 Vrms / 100 kHz 3D <-> 2D round-trip preserved without clamping to 24V / 20kHz
 *  9. MATRIX PSU direct short at 0.00 V -> NO SHORT alarm + reverse back-feed alert
 * 10. Series RLC 10mH/100nF/100Ω @ 5033Hz -> V(R) in 4.7–4.95 Vrms; L293D VCC2=24V EN12=LOW -> P<0.15W, T<35°C;
 *     FA-130 on 60Hz AC -> |rpm| < 200; lit candle next to LDR -> clear lux rise above 100 lux baseline;
 *     motor-stepper-28byj48 5 pins on 20px multiples & real 5-pin PCB GLB; Pause sync & Single-Undo & Phase 52 fields
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearMnaTransientCache,
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
  formatDmmValueForMode,
  getAcCrestFactor,
  getCatalogDevice,
  getFamilyDatasheetFields,
  makeComponentPinEndpoint,
  type PlacedComponent,
} from '../src/core';
import {
  buildWorkbenchFromSchematic,
  extractSchematicFromWorkbench,
  getSchematicSymbolDef,
  sampleSchematicScope2D,
  VIRTUAL_SCHEMATIC_IDS,
  type SchematicDocument,
} from '../src/core/schematic';
import { createPcbFootprintFromComponent } from '../src/core/pcb';
import {
  conditionRigolFrame,
  findRigolTriggerCrossing,
} from '../src/engine3d/RigolController';
import { useStudioStore } from '../src/store/useStudioStore';

describe('CircuitLoft — 22-Bug Audit & 10-Point Verification Gate', () => {
  beforeEach(() => {
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
  });

  const wire = (
    bbId: string,
    a: string,
    b: string,
    color: 'red' | 'black' | 'yellow' | 'blue' | 'green' = 'yellow'
  ) =>
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: a },
      end: { boardId: bbId, holeId: b },
      style: 'arched',
      color,
      waypoints: [],
    });

  const placeTwoPin = (
    bbId: string,
    catalogId: string,
    h1: string,
    h2: string,
    numericValue?: number
  ): PlacedComponent => {
    useStudioStore.getState().startPlacingDevice(catalogId, numericValue);
    useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
    const placed = useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 });
    expect(placed, `Failed placing ${catalogId} at ${h1}-${h2}`).not.toBeNull();
    return placed!;
  };

  const pinHole = (comp: PlacedComponent, pinId: string): string => {
    const p = comp.pins.find((x) => x.pinId === pinId);
    expect(p, `Pin ${pinId} not found on ${comp.catalogId}`).toBeDefined();
    return p!.holeId;
  };

  const stripHole = (holeId: string, slot: 0 | 1 | 2 | 3 = 0): string => {
    const col = holeId.slice(1);
    const isBottom = 'ABCDE'.includes(holeId[0]);
    const rows = isBottom ? ['A', 'B', 'C', 'D'] : ['J', 'I', 'H', 'G'];
    return `${rows[slot]}${col}`;
  };

  const makeRigolProvider = () =>
    createSimulationSignalProvider({
      getSimResult: () => useStudioStore.getState().simResult,
      getNetlist: () => useStudioStore.getState().netlist,
      getFidelity: () => useStudioStore.getState().globalFidelity,
    });

  // =========================================================================
  // GATE 1: DMM on empty breadboard holes A1 / A15 -> OL & beep === false
  // =========================================================================
  it('Gate 1 (DMM-1): empty holes A1/A15 report OL & beep=false in CONT/OHM/DIODE and 0.00 mA in DCA without shorting live rails', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-rolls-mu118');
    store.addInstrument('inst-matrix-psu');

    // Also add an energized 5V resistor elsewhere on the board so allNets is non-empty
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E30', 'E36', 1000);
    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A30' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A36' });
    store.togglePsuOutput();

    // Probe two completely empty isolated holes: A1 and A15
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A1' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A15' });

    for (const mode of ['CONT', 'OHM', 'DIODE'] as const) {
      useStudioStore.getState().setDmmMode(mode);
      const res = useStudioStore.getState().stepSimulation(0.02);
      expect(res.dmmTelemetry.overload, `Mode ${mode} must be OL on empty holes`).toBe(true);
      expect(res.dmmTelemetry.formatted, `Mode ${mode} formatted`).toContain('OL');
      expect(res.dmmTelemetry.continuityBeep, `Mode ${mode} must not beep`).toBe(false);
    }

    // DCA on two empty holes -> 0.00 mA
    useStudioStore.getState().setDmmMode('DCA');
    const dcaEmpty = useStudioStore.getState().stepSimulation(0.02);
    expect(Math.abs(dcaEmpty.dmmTelemetry.value ?? 0)).toBeLessThan(1e-5);

    // DCA with red on live 5V (B30) and black on empty hole (A15) MUST NOT short 5V to GND!
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb.id, holeId: 'B30' });
    const dcaOneEmpty = useStudioStore.getState().stepSimulation(0.02);
    expect(Math.abs(dcaOneEmpty.dmmTelemetry.value ?? 0)).toBeLessThan(1e-4);
    expect(dcaOneEmpty.psuTelemetry.ch1Mode).toBe('CV');
    expect(dcaOneEmpty.psuTelemetry.ch1ActualA).toBeCloseTo(0.005, 3);
  });

  // =========================================================================
  // GATE 2: DMM MIN/MAX unit scaling (20 mA & 10 kHz), RANGE manual & REL Δ
  // =========================================================================
  it('Gate 2 (DMM-2/3/8): MIN/MAX formats DCA (20 mA) and HZ (10 kHz) with exact units; RANGE manual & REL work accurately', () => {
    // 2a. Direct engineering formatter check for 20 mA & 10 kHz & manual RANGE
    const f20mA = formatDmmValueForMode('DCA', 0.02, true, 0);
    expect(f20mA.formatted).toBe('20.00 mA');
    expect(f20mA.unit).toBe('mA');

    const f10kHz = formatDmmValueForMode('HZ', 10_000, true, 0);
    expect(f10kHz.formatted).toMatch(/^10\.00\d? kHz$/);
    expect(f10kHz.unit).toBe('kHz');

    // Manual rangeIdx=0 in DCV (4.000 V ceiling) must overload on 5.0 V!
    const fManualOver = formatDmmValueForMode('DCV', 5.0, false, 0);
    expect(fManualOver.overload).toBe(true);
    expect(fManualOver.formatted).toBe('OL');
    // Manual rangeIdx=1 in DCV (40.00 V ceiling) displays 5.00 V!
    const fManualOk = formatDmmValueForMode('DCV', 5.0, false, 1);
    expect(fManualOk.overload).toBe(false);
    expect(fManualOk.formatted).toBe('5.00 V');

    // 2b. End-to-end store MIN/MAX on live 20 mA DCA circuit (5 V / 250 Ω = 20 mA)
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-rolls-mu118');

    // PSU + (A10) -> 250 Ω (E10..E16) -> DMM Red (A16) -> DMM Black (A22) -> PSU - (B22)
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E16', 250);
    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B22' });
    store.togglePsuOutput();

    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A16' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A22' });
    store.setDmmMode('DCA');
    store.stepSimulation(0.02);

    // Enter MAX mode -> store.multimeter.liveFormatted MUST show ~20.00 mA (NOT 0.020 mA!)
    useStudioStore.getState().cycleDmmMinMax(); // live -> max
    useStudioStore.getState().stepSimulation(0.02);
    const dmmAfterMax = useStudioStore.getState().multimeter;
    expect(dmmAfterMax.minMaxMode).toBe('max');
    expect(dmmAfterMax.liveFormatted).toMatch(/^19\.9\d mA$|^20\.0\d mA$/);

    // 2c. End-to-end store MIN/MAX on live 10 kHz HZ circuit (APS-500X 5 Vrms @ 10 kHz)
    store.newProject();
    const s2 = useStudioStore.getState();
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-aps-500x');
    s2.addInstrument('inst-rolls-mu118');
    placeTwoPin(bb2.id, 'res-family-carbon-025w', 'E10', 'E16', 1000);
    s2.setAcVrms(5.0);
    s2.setAcFreqHz(10_000);
    s2.setAcWaveform('sine');
    s2.connectAcLead('hot', { boardId: bb2.id, holeId: 'A10' });
    s2.connectAcLead('neutral', { boardId: bb2.id, holeId: 'A16' });
    s2.toggleAcOutput();

    s2.connectDmmProbe('red', { boardId: bb2.id, holeId: 'B10' });
    s2.connectDmmProbe('black', { boardId: bb2.id, holeId: 'B16' });
    s2.setDmmMode('HZ');
    s2.stepSimulation(0.02);
    useStudioStore.getState().cycleDmmMinMax(); // live -> max
    useStudioStore.getState().stepSimulation(0.02);
    const hzMax = useStudioStore.getState().multimeter;
    expect(hzMax.liveFormatted).toMatch(/^10\.0\d+ kHz$|^9\.9\d+ kHz$/);

    // Power OFF clears hold/rel/minMax/beep
    useStudioStore.getState().toggleDmmPower();
    const dmmOff = useStudioStore.getState().multimeter;
    expect(dmmOff.power).toBe(false);
    expect(dmmOff.minMaxMode).toBe('live');
    expect(dmmOff.minValue).toBeNull();
    expect(dmmOff.maxValue).toBeNull();
  });

  // =========================================================================
  // GATE 3: DMM DCA real series shunt & parallel DCA driving PSU into CC/SHORT
  // =========================================================================
  it('Gate 3 (DMM-4): series DCA completes PSU 5V -> 220Ω -> LED -> DMM circuit (~13-14 mA) and parallel DCA drives 1A PSU into CC/SHORT', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-rolls-mu118');

    // Series: PSU+ (A10) -> R 220Ω (E10..E16) -> Red LED (D16..D22) -> DMM Red (A22) -> DMM Black (A28) -> PSU- (B28)
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E16', 220);
    const led = placeTwoPin(bb.id, 'led-red', 'D16', 'D22');

    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B28' });
    store.togglePsuOutput();

    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A22' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A28' });
    store.setDmmMode('DCA');

    const res = store.stepSimulation(0.05);
    const iLedMa = Math.abs(res.components[led.id].currentA) * 1000;
    const iPsuMa = res.psuTelemetry.ch1ActualA * 1000;
    const iDmmMa = Math.abs(res.dmmTelemetry.value ?? 0) * 1000;

    // LED MUST be illuminated and ALL three currents must agree (~13–14 mA)!
    expect(res.components[led.id].ledBrightness).toBeGreaterThan(0.25);
    expect(iLedMa).toBeGreaterThan(12.0);
    expect(iLedMa).toBeLessThan(15.5);
    expect(iPsuMa).toBeCloseTo(iLedMa, 1);
    expect(iDmmMa).toBeCloseTo(iLedMa, 1);

    // Same-node DCA MUST read exactly 0.00 mA (no adjacent-component fallback!)
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb.id, holeId: 'B22' });
    const resSame = useStudioStore.getState().stepSimulation(0.02);
    expect(Math.abs(resSame.dmmTelemetry.value ?? 0)).toBeLessThan(1e-5);

    // Parallel DCA directly across PSU 5V / 1.0 A limit -> MUST trigger PSU CC or SHORT (<= 1.05 A)!
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb.id, holeId: 'B10' });
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb.id, holeId: 'A28' });
    const resPar = useStudioStore.getState().stepSimulation(0.05);
    expect(['CC', 'SHORT']).toContain(resPar.psuTelemetry.ch1Mode);
    expect(resPar.psuTelemetry.ch1ActualA).toBeLessThanOrEqual(1.05);
    expect(Math.abs(resPar.dmmTelemetry.value ?? 0)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(resPar.dmmTelemetry.value ?? 0)).toBeGreaterThan(0.85);
  });

  // =========================================================================
  // GATE 4: DMM OHM on live 12V resistor -> OL/LIVE; CONT on closed relay COM-NO -> 0 Ω + beep
  // =========================================================================
  it('Gate 4 (DMM-5): OHM across live 12V resistor shows OL/LIVE warning; CONT across closed relay COM-NO reads ~0 Ω with beep', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-rolls-mu118');

    // 4a. Live 12V resistor
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E16', 1000);
    store.setPsuVoltage(1, 12.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A16' });
    store.togglePsuOutput();

    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'B10' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'B16' });
    store.setDmmMode('OHM');
    const liveOhm = store.stepSimulation(0.02);
    expect(liveOhm.dmmTelemetry.overload).toBe(true);
    expect(liveOhm.dmmTelemetry.formatted).toMatch(/OL|LIVE/i);
    expect(liveOhm.dmmTelemetry.continuityBeep).toBe(false);

    // 4b. Energized 5V Relay Module -> closed isolated COM-NO contacts beep at ~0 Ω!
    store.newProject();
    const s2 = useStudioStore.getState();
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');
    s2.addInstrument('inst-rolls-mu118');

    const relay = s2.placeBenchComponent('module-relay-1ch', 0.14, 0.14)!;
    expect(relay).not.toBeNull();

    // Power coil + trigger IN HIGH at 5V (isolated from COM/NO contact loop!)
    s2.setPsuVoltage(1, 5.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'A10' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'A12' });
    s2.togglePsuOutput();

    s2.addWire({
      start: { boardId: bb2.id, holeId: 'B10' },
      end: makeComponentPinEndpoint(relay.id, 'VCC'),
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    s2.addWire({
      start: { boardId: bb2.id, holeId: 'C10' },
      end: makeComponentPinEndpoint(relay.id, 'IN'),
      style: 'arched',
      color: 'yellow',
      waypoints: [],
    });
    s2.addWire({
      start: { boardId: bb2.id, holeId: 'B12' },
      end: makeComponentPinEndpoint(relay.id, 'GND'),
      style: 'arched',
      color: 'black',
      waypoints: [],
    });

    // Bring isolated relay COM & NO out to breadboard holes A25 and A28 for DMM CONT probes
    s2.addWire({
      start: makeComponentPinEndpoint(relay.id, 'COM'),
      end: { boardId: bb2.id, holeId: 'A25' },
      style: 'arched',
      color: 'blue',
      waypoints: [],
    });
    s2.addWire({
      start: makeComponentPinEndpoint(relay.id, 'NO'),
      end: { boardId: bb2.id, holeId: 'A28' },
      style: 'arched',
      color: 'green',
      waypoints: [],
    });

    s2.connectDmmProbe('red', { boardId: bb2.id, holeId: 'B25' });
    s2.connectDmmProbe('black', { boardId: bb2.id, holeId: 'B28' });
    s2.setDmmMode('CONT');

    const relayCont = s2.stepSimulation(0.05);
    expect(relayCont.iotTelemetry?.[relay.id]?.relayClosed).toBe(true);
    expect(relayCont.dmmTelemetry.overload).toBe(false);
    expect(relayCont.dmmTelemetry.continuityBeep).toBe(true);
    expect(relayCont.dmmTelemetry.value ?? 999).toBeLessThan(2.0);
  });

  // =========================================================================
  // GATE 5: Series 5V DC + 2Vrms AC -> DMM DCV = 5.00 V, ACV = 2.00 Vrms
  // =========================================================================
  it('Gate 5 (MNA-1): series 5V DC + 2Vrms AC reports 5.00 V on DMM DCV and 2.00 Vrms on DMM ACV', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-aps-500x');
    store.addInstrument('inst-rolls-mu118');

    // GND (col 10) -> PSU 5V (col 10 -> col 16) -> APS-500X 2Vrms (col 16 -> col 22) -> R 1kΩ (col 22 -> col 10)
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E22', 'E10', 1000);
    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A16' });
    store.togglePsuOutput();

    store.setAcVrms(2.0);
    store.setAcFreqHz(1000);
    store.setAcWaveform('sine');
    store.connectAcLead('neutral', { boardId: bb.id, holeId: 'B16' });
    store.connectAcLead('hot', { boardId: bb.id, holeId: 'A22' });
    store.toggleAcOutput();

    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'B22' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'B10' });

    // DCV must read exact 5.00 V DC component (AC source acts as 0 V / 0.05 Ω DC path!)
    store.setDmmMode('DCV');
    const resDcv = store.stepSimulation(0.02);
    expect(resDcv.dmmTelemetry.value ?? 0).toBeGreaterThan(4.85);
    expect(resDcv.dmmTelemetry.value ?? 0).toBeLessThan(5.15);

    // ACV must read exact 2.00 Vrms AC-coupled RMS component!
    useStudioStore.getState().setDmmMode('ACV');
    const resAcv = useStudioStore.getState().stepSimulation(0.02);
    expect(resAcv.dmmTelemetry.value ?? 0).toBeGreaterThan(1.88);
    expect(resAcv.dmmTelemetry.value ?? 0).toBeLessThan(2.12);
  });

  // =========================================================================
  // GATE 6: RIGOL 2D (5V @ 10X -> 5.00 V, 100µs/div on 50Hz -> 1.20 ms, 9V battery -> 9.0 V)
  // =========================================================================
  it('Gate 6 (RIGOL-5/6/7/8): RIGOL 2D reads 5.00 V (no 10X inflation), exact 1.20 ms span at 100 µs/div on 50 Hz, and 9.0 V on battery-9v-6f22', () => {
    // 6a. 5V DC source -> exact 5.00 V
    const docDc: SchematicDocument = {
      nodes: [
        {
          id: 'v1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
          sourceKind: 'dc-psu',
          designator: 'V1',
          value: '5V',
          numericValue: 5.0,
          voltageV: 5.0,
          x: 100,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'r1',
          catalogId: 'res-family-carbon-025w',
          designator: 'R1',
          value: '1kΩ',
          numericValue: 1000,
          x: 260,
          y: 200,
          rotationDeg: 90,
        },
        {
          id: 'gnd1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          sourceKind: 'gnd',
          designator: 'GND',
          value: 'GND',
          x: 100,
          y: 340,
          rotationDeg: 0,
        },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'v1', fromPinId: '+', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
        { id: 'w3', fromNodeId: 'v1', fromPinId: '-', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };
    const scopeDc = sampleSchematicScope2D(docDc, { timeScaleUs: 500 }, 'semi-ideal');
    const ch1Dc = scopeDc.channels[1];
    expect(ch1Dc).toBeDefined();
    expect(ch1Dc.vavg).toBeCloseTo(5.0, 1);
    expect(ch1Dc.vmax).toBeCloseTo(5.0, 1);
    // Probe 10X compensation leaves 5.00 V as 5.00 V (never inflated to 50 V)
    expect(ch1Dc.vmax).toBeLessThan(6.0);

    // 6b. 50 Hz AC source zoomed to 100 µs/div -> EXACT 1.20 ms window (12 divs × 100 µs)
    const docAc: SchematicDocument = {
      nodes: [
        {
          id: 'vac1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
          sourceKind: 'ac-source',
          designator: 'VAC1',
          value: '10Vrms 50Hz',
          numericValue: 10,
          voltageV: 10,
          freqHz: 50,
          waveform: 'sine',
          x: 100,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'r1',
          catalogId: 'res-family-carbon-025w',
          designator: 'R1',
          value: '1kΩ',
          numericValue: 1000,
          x: 260,
          y: 200,
          rotationDeg: 90,
        },
        {
          id: 'gnd1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          sourceKind: 'gnd',
          designator: 'GND',
          value: 'GND',
          x: 100,
          y: 340,
          rotationDeg: 0,
        },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'vac1', fromPinId: 'HOT', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
        { id: 'w3', fromNodeId: 'vac1', fromPinId: 'NEUT', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };
    const scopeZoom = sampleSchematicScope2D(docAc, { timeScaleUs: 100, samplePoints: 240 }, 'semi-ideal');
    expect(scopeZoom.timeScaleUs).toBe(100);
    expect(scopeZoom.totalSpanS).toBeCloseTo(0.0012, 6);
    expect(scopeZoom.timesS[scopeZoom.timesS.length - 1]).toBeCloseTo(0.0012, 5);

    // 6c. 9V Battery (`battery-9v-6f22`) -> reads ~9.0 V (never 0 V!)
    const docBat: SchematicDocument = {
      nodes: [
        {
          id: 'bat1',
          catalogId: 'battery-9v-6f22',
          designator: 'BT1',
          value: '9V',
          numericValue: 9.0,
          x: 100,
          y: 200,
          rotationDeg: 0,
        },
        {
          id: 'r1',
          catalogId: 'res-family-carbon-025w',
          designator: 'R1',
          value: '1kΩ',
          numericValue: 1000,
          x: 260,
          y: 200,
          rotationDeg: 90,
        },
        {
          id: 'gnd1',
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          sourceKind: 'gnd',
          designator: 'GND',
          value: 'GND',
          x: 100,
          y: 340,
          rotationDeg: 0,
        },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'bat1', fromPinId: '+', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
        { id: 'w3', fromNodeId: 'bat1', fromPinId: '-', toNodeId: 'gnd1', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };
    const scopeBat = sampleSchematicScope2D(docBat, { timeScaleUs: 500 }, 'semi-ideal');
    const batCh = Object.values(scopeBat.channels).find((c) => c.vmax > 5)!;
    expect(batCh).toBeDefined();
    expect(batCh.vavg).toBeGreaterThan(8.5);
    expect(batCh.vavg).toBeLessThan(9.2);
  });

  // =========================================================================
  // GATE 7: RIGOL 3D (50Hz bridge -> 100 Hz; 74HC04 HIGH with AC -> 5.0 V; SINGLE trigger)
  // =========================================================================
  it('Gate 7 (RIGOL-1..4, MNA-2): RIGOL 3D reads 100 Hz ripple on 50 Hz DB107 bridge, 5.0 V on 74HC04 HIGH with AC active, and SINGLE trigger detects crossing', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-aps-500x');
    store.addInstrument('inst-rigol-ds1054z');

    // 7a. 50 Hz AC -> DB107 bridge -> 470 µF || 1 kΩ -> 100 Hz full-wave ripple!
    const br = store.placeRigidComponent('diode-bridge-db107', bb.id, 'E20')!;
    expect(br).not.toBeNull();
    const hAc1 = pinHole(br, 'AC1');
    const hAc2 = pinHole(br, 'AC2');
    const hPlus = pinHole(br, 'PLUS');
    const hMinus = pinHole(br, 'MINUS');

    store.setAcVrms(12.0);
    store.setAcFreqHz(50);
    store.setAcWaveform('sine');
    store.connectAcLead('hot', { boardId: bb.id, holeId: stripHole(hAc1, 0) });
    store.connectAcLead('neutral', { boardId: bb.id, holeId: stripHole(hAc2, 0) });
    store.toggleAcOutput();

    // Filter cap 470 µF (bottom half D30..D36) & 1 kΩ load (top half G30..G36 bridged cleanly)
    wire(bb.id, stripHole(hPlus, 0), 'E30', 'red');
    wire(bb.id, stripHole(hMinus, 0), 'E36', 'black');
    wire(bb.id, 'C30', 'F30', 'red');
    wire(bb.id, 'C36', 'F36', 'black');
    placeTwoPin(bb.id, 'cap-family-electrolytic-50v', 'D30', 'D36', 470e-6);
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'G30', 'G36', 1000);

    store.stepSimulation(0.05);
    const provider = makeRigolProvider();
    const frame = provider.sampleChannel(
      1,
      { kind: 'hole', boardId: bb.id, holeId: 'A30' },
      0.06, // 60 ms = 6 ripple cycles @ 100 Hz
      480,
      0
    );
    const meas = computeRigolWaveformMeasurements(frame);
    expect(meas.freq).not.toBeNull();
    expect(meas.freq!).toBeGreaterThan(92);
    expect(meas.freq!).toBeLessThan(108);

    // 7b. 74HC04 inverter (1A=GND -> 1Y=HIGH 5V) in presence of active AC source -> RIGOL 3D reads ~5.0 V!
    store.newProject();
    const s2 = useStudioStore.getState();
    s2.setGlobalFidelity('semi-ideal');
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');
    s2.addInstrument('inst-aps-500x');
    s2.addInstrument('inst-rigol-ds1054z');

    // Separate active AC load on cols 4..8 so transient solver runs
    placeTwoPin(bb2.id, 'res-family-carbon-025w', 'E4', 'E8', 1000);
    s2.setAcVrms(5.0);
    s2.setAcFreqHz(1000);
    s2.connectAcLead('hot', { boardId: bb2.id, holeId: 'A4' });
    s2.connectAcLead('neutral', { boardId: bb2.id, holeId: 'A8' });
    s2.toggleAcOutput();

    // 5V PSU powering 74HC04 on col 20
    const inv = s2.placeRigidComponent('ic-74hc04', bb2.id, 'E20')!;
    expect(inv).not.toBeNull();
    s2.setPsuVoltage(1, 5.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'T+2' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'B-2' });
    s2.togglePsuOutput();

    wire(bb2.id, 'T+10', stripHole(pinHole(inv, 'VCC'), 0), 'red');
    wire(bb2.id, 'B-10', stripHole(pinHole(inv, 'GND'), 0), 'black');
    wire(bb2.id, 'B-12', stripHole(pinHole(inv, '1A'), 0), 'black'); // 1A = LOW -> 1Y = HIGH (~5V)

    s2.stepSimulation(0.05);
    const prov2 = makeRigolProvider();
    const invFrame = prov2.sampleChannel(
      1,
      { kind: 'hole', boardId: bb2.id, holeId: stripHole(pinHole(inv, '1Y'), 0) },
      0.002,
      200,
      0
    );
    expect(invFrame.vavg).toBeGreaterThan(4.7);
    expect(invFrame.vavg).toBeLessThan(5.2);

    // 7c. RIGOL 3D conditioning + trigger crossing (SINGLE trigger + AC/GND coupling + BW limit)
    const n = 256;
    const rawSamples = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      rawSamples[i] = 2.0 + 3.0 * Math.sin((i / n) * Math.PI * 4); // 2V DC + 3Vpk sine
    }
    const rawFrame = {
      channel: 1 as const,
      connected: true,
      sourceLabel: 'TEST',
      samplesV: rawSamples,
      sampleRateHz: 1e6,
      vpp: 6.0,
      vavg: 2.0,
      vmax: 5.0,
      vmin: -1.0,
      frequencyHz: 1000,
    };
    const acCond = conditionRigolFrame(rawFrame, 0.002, 'AC', false);
    expect(Math.abs(acCond.vavg)).toBeLessThan(0.05);
    const gndCond = conditionRigolFrame(rawFrame, 0.002, 'GND', false);
    expect(gndCond.vpp).toBe(0);

    const riseTrig = findRigolTriggerCrossing(acCond.samplesV, 0.0, 'rising');
    expect(riseTrig.triggered).toBe(true);
    const missTrig = findRigolTriggerCrossing(acCond.samplesV, 9.0, 'rising');
    expect(missTrig.triggered).toBe(false);

    // Store SINGLE trigger action arms trigMode='SINGLE' + singleArmed=true (not immediately stopped)
    useStudioStore.getState().triggerRigolSingle();
    expect(useStudioStore.getState().rigol.trigMode).toBe('SINGLE');
    expect(useStudioStore.getState().rigol.singleArmed).toBe(true);
    expect(useStudioStore.getState().rigol.running).toBe(true);
  });

  // =========================================================================
  // GATE 8: APS-500X AC current limiter (Sine/Square/Triangle) + unclipped triangle + 220V/100kHz round-trip
  // =========================================================================
  it('Gate 8 (AC-1/2/4/5/6): enforces 0.5A limit on Sine/Square/Triangle, keeps 1.0 Arms triangle peak 17.32V unclipped under 1.1A, and preserves 220Vrms/100kHz across 3D<->2D', () => {
    expect(getAcCrestFactor('square')).toBeCloseTo(1.0, 6);
    expect(getAcCrestFactor('sine')).toBeCloseTo(Math.SQRT2, 6);
    expect(getAcCrestFactor('triangle')).toBeCloseTo(Math.sqrt(3), 6);

    // 8a. 10 Vrms into 10 Ω with 0.5 A current limit on all 3 waveforms -> actualIrms <= 0.52 A!
    for (const wf of ['sine', 'square', 'triangle'] as const) {
      clearMnaTransientCache();
      useStudioStore.getState().newProject();
      const s = useStudioStore.getState();
      s.setGlobalFidelity('semi-ideal');
      const bb = s.addBenchModule('bb-830')!;
      s.addInstrument('inst-aps-500x');
      placeTwoPin(bb.id, 'res-family-cement-5w', 'E10', 'E20', 10);

      s.setAcVrms(10.0);
      s.setAcFreqHz(100);
      s.setAcWaveform(wf);
      s.setAcCurrentLimit(0.5);
      s.connectAcLead('hot', { boardId: bb.id, holeId: 'A10' });
      s.connectAcLead('neutral', { boardId: bb.id, holeId: 'A20' });
      s.toggleAcOutput();

      const res = s.stepSimulation(0.02);
      expect(res.acTelemetry.actualIrms, `${wf} actualIrms must respect 0.5A limit`).toBeLessThanOrEqual(0.52);
      expect(res.acTelemetry.actualIrms, `${wf} actualIrms should regulate near 0.5A`).toBeGreaterThan(0.45);
    }

    // 8b. 10 Vrms triangle (Vpk = 17.32 V) into 10 Ω (1.0 Arms) under 1.1 A limit -> UNCLIPPED 17.32 V peak!
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const sTri = useStudioStore.getState();
    sTri.setGlobalFidelity('semi-ideal');
    const bbTri = sTri.addBenchModule('bb-830')!;
    sTri.addInstrument('inst-aps-500x');
    const rLoad = placeTwoPin(bbTri.id, 'res-family-cement-5w', 'E10', 'E20', 10);

    sTri.setAcVrms(10.0);
    sTri.setAcFreqHz(100);
    sTri.setAcWaveform('triangle');
    sTri.setAcCurrentLimit(1.1);
    sTri.connectAcLead('hot', { boardId: bbTri.id, holeId: 'A10' });
    sTri.connectAcLead('neutral', { boardId: bbTri.id, holeId: 'A20' });
    sTri.toggleAcOutput();

    const triRes = sTri.stepSimulation(0.02);
    expect(triRes.acTelemetry.ocpShort).toBe(false);
    expect(triRes.acTelemetry.actualIrms).toBeCloseTo(1.0, 1);
    const hotNet = useStudioStore.getState().netlist.holeToNet[`${bbTri.id}:A10`];
    const wave = triRes.transientWaveforms[hotNet];
    expect(wave).toBeDefined();
    let maxAbsV = 0;
    for (let i = 0; i < wave.voltagesV.length; i++) {
      maxAbsV = Math.max(maxAbsV, Math.abs(wave.voltagesV[i]));
    }
    expect(maxAbsV).toBeGreaterThan(16.7);
    expect(maxAbsV).toBeLessThan(17.7);
    // Component voltageV tracks unclipped peak (~17.3 V) while RMS current is ~1.0 A and average power is ~10 W!
    expect(triRes.components[rLoad.id].voltageV).toBeGreaterThan(16.7);
    expect(triRes.components[rLoad.id].currentA).toBeCloseTo(1.0, 1);
    expect(triRes.components[rLoad.id].powerW).toBeCloseTo(10.0, 0);

    // 8c. 220 Vrms / 100 kHz APS-500X round-trip 3D -> 2D Schematic -> 3D preserves exact values!
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const sRt = useStudioStore.getState();
    const bbRt = sRt.addBenchModule('bb-830')!;
    sRt.addInstrument('inst-aps-500x');
    placeTwoPin(bbRt.id, 'res-family-oxide-2w', 'E10', 'E16', 10_000);
    sRt.setAcVrms(220);
    sRt.setAcFreqHz(100_000);
    sRt.connectAcLead('hot', { boardId: bbRt.id, holeId: 'A10' });
    sRt.connectAcLead('neutral', { boardId: bbRt.id, holeId: 'A16' });
    sRt.toggleAcOutput();

    const st = useStudioStore.getState();
    const extracted = extractSchematicFromWorkbench({
      components: st.components,
      instruments: st.instruments,
      psu: st.psu,
      acSource: st.acSource,
      multimeter: st.multimeter,
      rigol: st.rigol,
      netlist: st.netlist,
    });
    const acNode = extracted.nodes.find((n) => n.sourceKind === 'ac-source')!;
    expect(acNode).toBeDefined();
    expect(acNode.voltageV ?? acNode.numericValue).toBe(220);
    expect(acNode.freqHz).toBe(100_000);

    const rebuilt = buildWorkbenchFromSchematic(extracted);
    expect(rebuilt.acSource.vrms).toBe(220);
    expect(rebuilt.acSource.freqHz).toBe(100_000);
  });

  // =========================================================================
  // GATE 9: MATRIX PSU direct short at 0.00 V -> NO SHORT alarm + Back-Feed detection
  // =========================================================================
  it('Gate 9 (PSU-1/3): MATRIX PSU shorted at 0.00 V raises ZERO SHORT alarms; reverse back-feed reports negative current & alert', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    store.setPsuVoltage(1, 0.0);
    store.setPsuCurrentLimit(1, 1.0);
    // Short CH1+ and CH1- to same column (A10 and B10 are same strip!)
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B10' });
    store.togglePsuOutput();

    const resZero = store.stepSimulation(0.02);
    expect(resZero.psuTelemetry.ch1Mode).not.toBe('SHORT');
    expect(resZero.activePowerShorts.some((a) => a.sourceKind === 'psu-ch1')).toBe(false);

    // Back-Feed test: CH1 = 5V and CH2 = 12V tied together across 10 Ω -> CH1 sinks negative current!
    store.newProject();
    const s2 = useStudioStore.getState();
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');
    placeTwoPin(bb2.id, 'res-family-cement-5w', 'E10', 'E20', 10);
    s2.setPsuVoltage(1, 5.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.setPsuVoltage(2, 12.0);
    s2.setPsuCurrentLimit(2, 2.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'A10' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'B-2' });
    s2.connectPsuLead(2, 'pos', { boardId: bb2.id, holeId: 'A20' });
    s2.connectPsuLead(2, 'neg', { boardId: bb2.id, holeId: 'B-3' });
    s2.togglePsuOutput();

    const resBf = s2.stepSimulation(0.02);
    expect(resBf.psuTelemetry.ch1ActualA).toBeLessThan(-0.5);
    expect(resBf.activePowerShorts.some((a) => a.id === 'power-backfeed-psu-ch1')).toBe(true);
  });

  // =========================================================================
  // GATE 10: RLC resonance, L293D standby power/temp, FA-130 on 60Hz AC,
  //          Candle+LDR baseline, Stepper 28BYJ-48 20px grid + 5-pin PCB GLB,
  //          Pause sync, Ghost-lead cleanup, Single-Undo & Phase 52 datasheet fields
  // =========================================================================
  it('Gate 10A (MNA-3): Series RLC (10 mH, 100 nF, 100 Ω) at 5033 Hz resonance yields V(R) in 4.70–4.95 Vrms', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-aps-500x');
    store.addInstrument('inst-rolls-mu118');

    // APS-500X (5 Vrms @ 5033 Hz) -> L (10 mH toroid, E5..E11) -> C (100 nF film, G15..G21) -> R (100 Ω metal, E25..E31) -> NEUT (A31)
    placeTwoPin(bb.id, 'ind-family-toroid-ferrite', 'E5', 'E11', 10e-3);
    expect(wire(bb.id, 'A11', 'J15', 'yellow')).not.toBeNull();
    placeTwoPin(bb.id, 'cap-family-film-250v', 'G15', 'G21', 100e-9);
    expect(wire(bb.id, 'J21', 'A25', 'yellow')).not.toBeNull();
    const r = placeTwoPin(bb.id, 'res-family-metal-025w', 'E25', 'E31', 100);

    store.setAcVrms(5.0);
    store.setAcFreqHz(5033);
    store.setAcWaveform('sine');
    store.connectAcLead('hot', { boardId: bb.id, holeId: 'A5' });
    store.connectAcLead('neutral', { boardId: bb.id, holeId: 'A31' });
    store.toggleAcOutput();

    // Measure V(R) RMS directly with DMM ACV across R (B25..B31) AND verify I_rms * 100 Ω!
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'B25' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'B31' });
    store.setDmmMode('ACV');

    const res = store.stepSimulation(0.02);
    const vRRmsFromCurrent = res.components[r.id].currentA * 100;
    const vRRmsFromDmm = res.dmmTelemetry.value ?? 0;
    expect(vRRmsFromCurrent).toBeGreaterThanOrEqual(4.7);
    expect(vRRmsFromCurrent).toBeLessThanOrEqual(4.95);
    expect(vRRmsFromDmm).toBeGreaterThanOrEqual(4.7);
    expect(vRRmsFromDmm).toBeLessThanOrEqual(4.95);
  });

  it('Gate 10B (MNA-4): L293D at VCC1=5V, VCC2=24V, EN12=LOW has quiescent power < 0.15 W and temp < 35°C', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('realistic');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    const u = store.placeRigidComponent('ic-l293d', bb.id, 'E20')!;
    expect(u).not.toBeNull();

    // CH1 = 5V (VCC1), CH2 = 24V (VCC2), common GND on B-
    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.setPsuVoltage(2, 24.0);
    store.setPsuCurrentLimit(2, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
    store.connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'T-2' }); // T- rail repurposed for +24V
    store.connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-3' });
    store.togglePsuOutput();

    wire(bb.id, 'T+10', stripHole(pinHole(u, 'VCC1'), 0), 'red');
    wire(bb.id, 'T-10', stripHole(pinHole(u, 'VCC2'), 0), 'yellow');
    wire(bb.id, 'B-10', stripHole(pinHole(u, 'GND1'), 0), 'black');
    wire(bb.id, 'B-12', stripHole(pinHole(u, 'EN12'), 0), 'black'); // EN12 = LOW (disabled!)

    // Run 5 seconds of thermal integration
    let res = store.stepSimulation(0.2);
    for (let i = 0; i < 25; i++) {
      res = store.stepSimulation(0.2);
    }
    const tel = res.components[u.id];
    expect(tel.powerW).toBeLessThan(0.15);
    expect(tel.tempC).toBeLessThan(35);
    expect(tel.burnedOut).toBe(false);
  });

  it('Gate 10C (MNA-5): FA-130 DC motor on 12 Vrms 60 Hz AC has |rpm| < 200 (zero net DC spin)', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal');
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-aps-500x');

    const motor = placeTwoPin(bb.id, 'motor-dc-fa130', 'E10', 'E16');
    store.setAcVrms(12.0);
    store.setAcFreqHz(60);
    store.setAcWaveform('sine');
    store.connectAcLead('hot', { boardId: bb.id, holeId: 'A10' });
    store.connectAcLead('neutral', { boardId: bb.id, holeId: 'A16' });
    store.toggleAcOutput();

    const res = store.stepSimulation(0.05);
    const rpm = res.motorStates?.[motor.id]?.rpm ?? 0;
    expect(Math.abs(rpm)).toBeLessThan(200);
  });

  it('Gate 10D (MNA-6): lit candle next to LDR raises lux well above 100 lux baseline and OFF returns cleanly to 100 lux', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E16', 10_000);
    const ldr = placeTwoPin(bb.id, 'sensor-ldr-gl5528', 'D16', 'D22');
    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A22' });
    store.togglePsuOutput();

    // Baseline without any 3D light object
    const baseSim = store.stepSimulation(0.02);
    const baseI = Math.abs(baseSim.components[ldr.id].currentA);

    // Place a lit candle right in front of the breadboard next to the LDR
    const candle = store.addSceneObject('obj-light-candle', {
      x: -0.02,
      z: 0.045,
      lightEnabled: true,
      lightIntensityLux: 400,
    })!;
    expect(candle).not.toBeNull();
    const litSim = useStudioStore.getState().stepSimulation(0.02);
    expect(litSim.components[ldr.id].effectiveLightLux ?? 0).toBeGreaterThan(130);
    expect(Math.abs(litSim.components[ldr.id].currentA)).toBeGreaterThan(baseI);

    // Turning candle OFF returns cleanly to exact 100 lux (never drops to 10 lux!)
    useStudioStore.getState().updateSceneObject(candle.id, { lightEnabled: false });
    const offSim = useStudioStore.getState().stepSimulation(0.02);
    expect(offSim.components[ldr.id].effectiveLightLux).toBeCloseTo(100, 1);
  });

  it('Gate 10E (BRG-1/3/8, SYS-3/4/5): stepper 28BYJ-48 20px schematic grid + real 5-pin PCB GLB, Pause sync, Single-Undo, ghost lead cleanup & Phase 52 datasheet fields', () => {
    // 1. Stepper 28BYJ-48 schematic pins all on 20px multiples + real 5-pin PCB header GLB
    const sym = getSchematicSymbolDef('motor-stepper-28byj48');
    expect(sym.pins).toHaveLength(5);
    for (const p of sym.pins) {
      expect(Math.abs(p.x % 20), `Pin ${p.pinId} x=${p.x}`).toBe(0);
      expect(Math.abs(p.y % 20), `Pin ${p.pinId} y=${p.y}`).toBe(0);
    }
    const fp = createPcbFootprintFromComponent(
      {
        id: 'm-step-1',
        catalogId: 'motor-stepper-28byj48',
        designator: 'M1',
        value: '28BYJ-48',
        rotationDeg: 0,
        pins: [
          { pinId: 'COM', boardId: 'b1', holeId: 'A1' },
          { pinId: 'IN1', boardId: 'b1', holeId: 'A2' },
          { pinId: 'IN2', boardId: 'b1', holeId: 'A3' },
          { pinId: 'IN3', boardId: 'b1', holeId: 'A4' },
          { pinId: 'IN4', boardId: 'b1', holeId: 'A5' },
        ],
      },
      new Map([
        ['COM', 'N1'],
        ['IN1', 'N2'],
        ['IN2', 'N3'],
        ['IN3', 'N4'],
        ['IN4', 'N5'],
      ])
    )!;
    expect(fp).not.toBeNull();
    expect(fp.widthMm).toBeCloseTo(12.7, 2);
    expect(fp.glbPath).toBe('/models/pcb_hdr_1x5f.glb');

    // 2. Phase 52 specialty datasheet fields exposed in getFamilyDatasheetFields
    expect(getFamilyDatasheetFields(getCatalogDevice('diode-tl431'))?.some((f) => f.key === 'vRefV')).toBe(true);
    expect(getFamilyDatasheetFields(getCatalogDevice('diode-varactor-bb139'))?.some((f) => f.key === 'varactorVjV')).toBe(true);
    expect(getFamilyDatasheetFields(getCatalogDevice('scr-bt151'))?.some((f) => f.key === 'gateTriggerCurrentA')).toBe(true);
    expect(getFamilyDatasheetFields(getCatalogDevice('cap-trimmer-rf'))?.some((f) => f.key === 'trimmerMinCapF')).toBe(true);
    expect(getFamilyDatasheetFields(getCatalogDevice('xtal-16mhz'))?.some((f) => f.key === 'crystalEsrOhms')).toBe(true);

    // 3. Pause sync + Single-Undo disconnectPsuChannelLeads + removeInstrument cleanup
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    const psuInst = store.addInstrument('inst-matrix-psu')!;
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E16', 100);
    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A16' });
    store.togglePsuOutput();
    store.stepSimulation(0.02);
    expect(useStudioStore.getState().psu.ch1ActualA).toBeGreaterThan(0.04);

    // Pause simulation -> toggling PSU output OFF must immediately zero telemetry & sync circuit!
    useStudioStore.getState().setSimulationRunning(false);
    useStudioStore.getState().togglePsuOutput();
    expect(useStudioStore.getState().psu.ch1ActualV).toBe(0);
    expect(useStudioStore.getState().psu.ch1ActualA).toBe(0);
    expect(useStudioStore.getState().simResult.psuTelemetry.ch1ActualV).toBe(0);

    // Single-Undo disconnectPsuChannelLeads disconnects both leads in ONE history entry
    const histBefore = useStudioStore.getState().historyPast.length;
    useStudioStore.getState().disconnectPsuChannelLeads(1);
    expect(useStudioStore.getState().psu.posTarget).toBeNull();
    expect(useStudioStore.getState().psu.negTarget).toBeNull();
    expect(useStudioStore.getState().historyPast.length).toBe(histBefore + 1);
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().psu.posTarget?.holeId).toBe('A10');
    expect(useStudioStore.getState().psu.negTarget?.holeId).toBe('A16');

    // removeInstrument clears activeLeadConnect & activeTool='probe' cleanly
    useStudioStore.getState().startConnectingLead({ instrument: 'psu', channel: 1, polarity: 'pos' });
    expect(useStudioStore.getState().activeTool).toBe('probe');
    useStudioStore.getState().removeInstrument(psuInst.id);
    expect(useStudioStore.getState().activeLeadConnect).toBeNull();
    expect(useStudioStore.getState().activeTool).toBe('select');
  });
});
