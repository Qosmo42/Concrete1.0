/**
 * CircuitLoft — Scientific EM / RF Wave Camera (دوربین موج) Verification Suite
 *
 * Verifies:
 *  1. Exact SI vacuum wave impedance E / H = η₀ (376.730313668 Ω) for radiating antennas & ESP32 Wi-Fi (< 1%),
 *     and 3.5× near-field H enhancement on AM Ferrite Loopstick.
 *  2. Exact 1/r far-field decay (2× distance -> 0.5×) for antennas vs exact 1/r³ Biot-Savart decay
 *     (2× distance -> 0.125×) for DC/AC coils & 13.56 MHz NFC via `evaluateWorkbenchEmFieldAtPoint`.
 *  3. Channel filtering ('em' | 'e' | 'h') in `evaluateWorkbenchEmFieldAtPoint`.
 *  4. Pure DC magnetostatic coils (inductor & SPDT relay): isOscillating === false, E === 0, eStrength01 === 0,
 *     and linear H-field scaling with DC current (2× supply voltage -> ~2× H).
 *  5. AC-energized inductor & RF balun (`xfmr-rf-balun`): isOscillating === true, H > 0 & Faraday E > 0.
 *  6. Strict zero-emission for unpowered / disconnected / burned parts; powered ESP32 (2.412 GHz Wi-Fi)
 *     & powered RFID-RC522 (13.56 MHz NFC).
 *  7. All 6 RF antenna kinds, Rubber Duck 90° hinge axisDir tilt + live TX->RX Friis `emCouplingLinks`
 *     cross-polarization voltage drop, dipole figure-8 null vs broadside peak, patch forward beam vs rear zero.
 *  8. Store FLIR <-> RF Wave Camera mutual exclusivity & `rfWaveChannel` switching.
 *  9. Static UI/CSS & lazy-isolation guardrails.
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkWorkbenchEntityCollision,
  computeWorkbenchEmField,
  EM_REF_DISTANCE_M,
  ESD_MAT_ANCHOR_BOUNDS,
  ETA_0,
  evaluateWorkbenchEmFieldAtPoint,
  findClearInstrumentPose,
  getCatalogDevice,
  getIcnirpEFieldLimitVPerM,
  INSTRUMENT_MAT_ANCHOR_BOUNDS,
  PHASE54_ANTENNA_IDS,
  resolveFuncGenInstantFreqHz,
  type EmEmitterKind,
  type EmFieldEmitterTelemetry,
  type PlacedComponent,
} from '../src/core';
import {
  BENCH_DESK_DEPTH,
  BENCH_DESK_WIDTH,
  BENCH_MAT_DEPTH,
  BENCH_MAT_THICKNESS,
  BENCH_MAT_WIDTH,
  getInstrumentSupportSurfaceY,
} from '../src/engine3d/WorkbenchEnvironment';
import { resolveInstrumentNonOverlap } from '../src/engine3d/BenchInstrumentsController';
import { RfWaveVisualizer3D } from '../src/engine3d/RfWaveVisualizer3D';
import { useStudioStore } from '../src/store/useStudioStore';

const ROOT_DIR = path.resolve(__dirname, '..');

function setupDcBench(ch1V: number) {
  const s = useStudioStore.getState();
  const bb = s.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
  s.addInstrument('inst-matrix-psu');
  s.setPsuVoltage(1, ch1V);
  s.setPsuCurrentLimit(1, 5.0);
  if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
  if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
  useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
  useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
  useStudioStore.getState().addWire({
    start: { boardId: bb.id, holeId: 'T+25' },
    end: { boardId: bb.id, holeId: 'T+26' },
    style: 'arched',
    color: 'red',
    waypoints: [],
  });
  useStudioStore.getState().addWire({
    start: { boardId: bb.id, holeId: 'B-25' },
    end: { boardId: bb.id, holeId: 'B-26' },
    style: 'arched',
    color: 'black',
    waypoints: [],
  });
  return bb;
}

function setupAcBench(vrms: number, freqHz: number) {
  const s = useStudioStore.getState();
  const bb = s.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
  s.addInstrument('inst-aps-500x');
  s.setAcVrms(vrms);
  s.setAcFreqHz(freqHz);
  if (!useStudioStore.getState().acSource.power) useStudioStore.getState().toggleAcPower();
  if (!useStudioStore.getState().acSource.outputEnabled) useStudioStore.getState().toggleAcOutput();
  return bb;
}

function addBbWire(
  bbId: string,
  a: string,
  b: string,
  color: 'red' | 'black' | 'yellow' | 'blue' = 'yellow'
) {
  return useStudioStore.getState().addWire({
    start: { boardId: bbId, holeId: a },
    end: { boardId: bbId, holeId: b },
    style: 'arched',
    color,
    waypoints: [],
  })!;
}

function placeRigid(bbId: string, catalogId: string, holeId: string): PlacedComponent {
  const placed = useStudioStore.getState().placeRigidComponent(catalogId, bbId, holeId);
  expect(placed, `placeRigidComponent(${catalogId}, ${holeId}) failed`).toBeTruthy();
  return placed!;
}

function placeTwoPin(
  bbId: string,
  catalogId: string,
  h1: string,
  h2: string,
  val?: number
): PlacedComponent {
  useStudioStore.getState().startPlacingDevice(catalogId, val);
  useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
  const placed = useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 });
  expect(placed, `placeTwoPin(${catalogId}, ${h1} -> ${h2}) failed`).toBeTruthy();
  return placed!;
}

function pinHole(
  comp: PlacedComponent,
  pinId: string,
  slot: 'outer' | 'mid' | 'inner' = 'outer'
): string {
  const h = comp.pins.find((p) => p.pinId === pinId)!.holeId;
  const col = Number(h.slice(1));
  const isBottom = /^[A-E]/i.test(h);
  const row = isBottom
    ? slot === 'outer'
      ? 'A'
      : slot === 'mid'
        ? 'B'
        : 'C'
    : slot === 'outer'
      ? 'J'
      : slot === 'mid'
        ? 'I'
        : 'H';
  return `${row}${col}`;
}

function pinCol(comp: PlacedComponent, pinId: string): number {
  return Number(comp.pins.find((p) => p.pinId === pinId)!.holeId.slice(1));
}

describe('EM / RF Wave Camera — Scientific Maxwell, Biot-Savart & Friis Physics', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('enforces exact vacuum impedance E/H = η₀ (<1%) on radiating antennas & ESP32 Wi-Fi, and 3.5× H enhancement on ant-ferrite-loopstick', () => {
    // 1) Radiating monopole antenna (433 MHz helical driven at resonance)
    const bb = setupAcBench(5.0, 1_000_000);
    const ant = placeRigid(bb.id, 'ant-helical-433', 'E15');
    useStudioStore.getState().updateComponentParam15(ant.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: pinHole(ant, 'SIG') });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: pinHole(ant, 'GND') });

    const simAnt = useStudioStore.getState().stepSimulation(0.05);
    const emAnt = simAnt.emFieldEmitters?.find((e) => e.componentId === ant.id);
    expect(emAnt, 'Radiating helical antenna must produce an EM emitter').toBeDefined();
    expect(emAnt!.isOscillating).toBe(true);
    expect(emAnt!.eFieldVPerM).toBeGreaterThan(0);
    expect(emAnt!.hFieldAPerM).toBeGreaterThan(0);
    const antImpedance = emAnt!.eFieldVPerM / emAnt!.hFieldAPerM;
    expect(Math.abs(antImpedance - ETA_0) / ETA_0).toBeLessThan(0.01);

    // 2) AM Ferrite Loopstick (3.5× magnetic dipole near-field enhancement: H = 3.5 * E / η₀)
    // Drive at safe 1.5 Vrms (respects 1 W / 0.5 A coil rating without burning out)
    useStudioStore.getState().newProject();
    const bbLoop = setupAcBench(1.5, 1_000_000);
    const loop = placeRigid(bbLoop.id, 'ant-ferrite-loopstick', 'E15');
    useStudioStore.getState().connectAcLead('hot', { boardId: bbLoop.id, holeId: pinHole(loop, 'A') });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbLoop.id, holeId: pinHole(loop, 'B') });

    const simLoop = useStudioStore.getState().stepSimulation(0.05);
    const emLoop = simLoop.emFieldEmitters?.find((e) => e.componentId === loop.id);
    expect(emLoop, 'Driven ferrite loopstick must produce an EM emitter').toBeDefined();
    expect(emLoop!.kind).toBe('antenna-loopstick');
    expect(emLoop!.eFieldVPerM).toBeGreaterThan(0);
    const expectedLoopH = (3.5 * emLoop!.eFieldVPerM) / ETA_0;
    expect(Math.abs(emLoop!.hFieldAPerM - expectedLoopH) / expectedLoopH).toBeLessThan(0.01);

    // 3) Powered ESP32 DevKit V1 (2.412 GHz Wi-Fi, 15 dBm, E/H = η₀ < 1%)
    useStudioStore.getState().newProject();
    const bbEsp = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const esp = placeRigid(bbEsp.id, 'esp32-devkit-v1', 'B20');
    useStudioStore.getState().updateIotConfig(esp.id, { usbPowered: true });
    const simEsp = useStudioStore.getState().stepSimulation(0.05);
    const emEsp = simEsp.emFieldEmitters?.find((e) => e.componentId === esp.id);
    expect(emEsp, 'USB-powered ESP32 must emit 2.412 GHz Wi-Fi').toBeDefined();
    expect(emEsp!.kind).toBe('wireless-wifi');
    expect(emEsp!.freqHz).toBeCloseTo(2.412e9, -3);
    expect(emEsp!.radiatedPowerDbm).toBe(15);
    const espImpedance = emEsp!.eFieldVPerM / emEsp!.hFieldAPerM;
    expect(Math.abs(espImpedance - ETA_0) / ETA_0).toBeLessThan(0.01);
  });

  it('enforces exact 1/r antenna far-field decay, exact 1/r³ Biot-Savart coil/NFC decay, and strict E/H/EM channel filtering', () => {
    const antennaEmitter: EmFieldEmitterTelemetry = {
      componentId: 'tx_test',
      catalogId: 'ant-helical-433',
      designator: 'ANT1',
      kind: 'antenna-monopole',
      worldPosM: [0, 0.02, 0],
      axisDir: [0, 1, 0],
      isOscillating: true,
      freqHz: 433.92e6,
      eFieldVPerM: 10.0,
      hFieldAPerM: Number((10.0 / ETA_0).toFixed(6)),
      radiatedPowerDbm: 15,
      vswr: 1.1,
      eStrength01: 0.8,
      hStrength01: 0.8,
    };

    // Antenna broadside at r = 0.10 m vs r = 0.20 m -> exact 0.5× (1/r)
    const antR1 = evaluateWorkbenchEmFieldAtPoint([antennaEmitter], [0.1, 0.02, 0], 'em');
    const antR2 = evaluateWorkbenchEmFieldAtPoint([antennaEmitter], [0.2, 0.02, 0], 'em');
    expect(antR2.eFieldVPerM / antR1.eFieldVPerM).toBeCloseTo(0.5, 4);
    expect(antR2.hFieldAPerM / antR1.hFieldAPerM).toBeCloseTo(0.5, 4);
    expect(antR1.eFieldVPerM / antR1.hFieldAPerM).toBeCloseTo(ETA_0, 0);

    // Channel filtering: 'e' zeroes H, 'h' zeroes E, 'em' preserves both
    const chE = evaluateWorkbenchEmFieldAtPoint([antennaEmitter], [0.1, 0.02, 0], 'e');
    const chH = evaluateWorkbenchEmFieldAtPoint([antennaEmitter], [0.1, 0.02, 0], 'h');
    expect(chE.eFieldVPerM).toBeGreaterThan(0);
    expect(chE.hFieldAPerM).toBe(0);
    expect(chH.hFieldAPerM).toBeGreaterThan(0);
    expect(chH.eFieldVPerM).toBe(0);
    expect(antR1.eFieldVPerM).toBeCloseTo(chE.eFieldVPerM, 5);
    expect(antR1.hFieldAPerM).toBeCloseTo(chH.hFieldAPerM, 5);

    // Coil (DC inductor) & NFC (13.56 MHz): 2× distance -> exact 0.125× (1/r³)
    const coilEmitter: EmFieldEmitterTelemetry = {
      componentId: 'coil_test',
      catalogId: 'ind-axial-100u',
      designator: 'L1',
      kind: 'coil-inductor',
      worldPosM: [0, 0.015, 0],
      axisDir: [1, 0, 0],
      isOscillating: false,
      freqHz: 0,
      eFieldVPerM: 0,
      hFieldAPerM: 0.4,
      radiatedPowerDbm: -120,
      vswr: 1,
      eStrength01: 0,
      hStrength01: 0.85,
    };
    const coilR1 = evaluateWorkbenchEmFieldAtPoint([coilEmitter], [0, 0.015, 0.1], 'em');
    const coilR2 = evaluateWorkbenchEmFieldAtPoint([coilEmitter], [0, 0.015, 0.2], 'em');
    expect(coilR1.eFieldVPerM).toBe(0);
    expect(coilR1.powerDensityWPerM2).toBe(0);
    expect(coilR2.hFieldAPerM / coilR1.hFieldAPerM).toBeCloseTo(0.125, 4);

    const nfcEmitter: EmFieldEmitterTelemetry = {
      componentId: 'nfc_test',
      catalogId: 'rfid-rc522',
      designator: 'U1',
      kind: 'wireless-nfc',
      worldPosM: [0, 0.01, 0],
      axisDir: [0, 1, 0],
      isOscillating: true,
      freqHz: 13.56e6,
      eFieldVPerM: 3.5,
      hFieldAPerM: 1.5,
      radiatedPowerDbm: 0,
      vswr: 1.2,
      eStrength01: 0.7,
      hStrength01: 0.9,
    };
    const nfcR1 = evaluateWorkbenchEmFieldAtPoint([nfcEmitter], [EM_REF_DISTANCE_M, 0.01, 0], 'h');
    const nfcR2 = evaluateWorkbenchEmFieldAtPoint([nfcEmitter], [EM_REF_DISTANCE_M * 2, 0.01, 0], 'h');
    expect(nfcR1.eFieldVPerM).toBe(0);
    expect(nfcR2.hFieldAPerM / nfcR1.hFieldAPerM).toBeCloseTo(0.125, 4);
  });

  it('models pure DC inductor & SPDT relay magnetostatics (isOscillating=false, E=0, linear H vs current)', () => {
    // 1) Pure DC Inductor (ind-axial-100u in series with 100 Ω resistor): 5V vs 10V -> ~2× H
    const bb = setupDcBench(5.0);
    const ind = placeTwoPin(bb.id, 'ind-axial-100u', 'E15', 'E20');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'D20', 'D25', 100);
    addBbWire(bb.id, 'A15', 'T+15', 'red');
    addBbWire(bb.id, 'A25', 'B-25', 'black');

    const sim5V = useStudioStore.getState().stepSimulation(0.05);
    const em5V = sim5V.emFieldEmitters?.find((e) => e.componentId === ind.id);
    expect(em5V, 'DC-energized inductor must emit magnetostatic H-field').toBeDefined();
    expect(em5V!.kind).toBe('coil-inductor');
    expect(em5V!.isOscillating).toBe(false);
    expect(em5V!.freqHz).toBe(0);
    expect(em5V!.eFieldVPerM).toBe(0);
    expect(em5V!.eStrength01).toBe(0);
    expect(em5V!.radiatedPowerDbm).toBe(-120);
    expect(em5V!.hFieldAPerM).toBeGreaterThan(0);

    // Double supply voltage -> double DC current -> ~2× H-field
    useStudioStore.getState().setPsuVoltage(1, 10.0);
    const sim10V = useStudioStore.getState().stepSimulation(0.05);
    const em10V = sim10V.emFieldEmitters?.find((e) => e.componentId === ind.id);
    expect(em10V).toBeDefined();
    expect(em10V!.eFieldVPerM).toBe(0);
    expect(em10V!.hFieldAPerM / em5V!.hFieldAPerM).toBeGreaterThan(1.9);
    expect(em10V!.hFieldAPerM / em5V!.hFieldAPerM).toBeLessThan(2.1);

    // 2) Pure DC SPDT Relay (relay-spdt-5v): 2.5V vs 5V -> ~2× H, E === 0
    useStudioStore.getState().newProject();
    const bbRel = setupDcBench(2.5);
    const rel = placeRigid(bbRel.id, 'relay-spdt-5v', 'E15');
    addBbWire(bbRel.id, pinHole(rel, 'COIL1'), `T+${pinCol(rel, 'COIL1')}`, 'red');
    addBbWire(bbRel.id, pinHole(rel, 'COIL2'), `B-${pinCol(rel, 'COIL2')}`, 'black');

    const simRelLow = useStudioStore.getState().stepSimulation(0.05);
    const emRelLow = simRelLow.emFieldEmitters?.find((e) => e.componentId === rel.id);
    expect(emRelLow, 'DC-energized relay coil must emit magnetostatic H-field').toBeDefined();
    expect(emRelLow!.kind).toBe('coil-relay');
    expect(emRelLow!.isOscillating).toBe(false);
    expect(emRelLow!.eFieldVPerM).toBe(0);
    expect(emRelLow!.eStrength01).toBe(0);
    expect(emRelLow!.hFieldAPerM).toBeGreaterThan(0);

    useStudioStore.getState().setPsuVoltage(1, 5.0);
    const simRelHigh = useStudioStore.getState().stepSimulation(0.05);
    const emRelHigh = simRelHigh.emFieldEmitters?.find((e) => e.componentId === rel.id);
    expect(emRelHigh).toBeDefined();
    expect(emRelHigh!.isOscillating).toBe(false);
    expect(emRelHigh!.eFieldVPerM).toBe(0);
    expect(emRelHigh!.hFieldAPerM / emRelLow!.hFieldAPerM).toBeGreaterThan(1.9);
    expect(emRelHigh!.hFieldAPerM / emRelLow!.hFieldAPerM).toBeLessThan(2.1);
  });

  it('models AC-energized inductor & RF balun (xfmr-rf-balun) with oscillating H > 0 and Faraday E > 0', () => {
    // 1) AC-energized inductor at 100 kHz
    const bbInd = setupAcBench(5.0, 100_000);
    const ind = placeTwoPin(bbInd.id, 'ind-axial-100u', 'E15', 'E20');
    placeTwoPin(bbInd.id, 'res-family-metal-025w', 'D20', 'D25', 50);
    useStudioStore.getState().connectAcLead('hot', { boardId: bbInd.id, holeId: 'A15' });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbInd.id, holeId: 'A25' });

    const simInd = useStudioStore.getState().stepSimulation(0.05);
    const emInd = simInd.emFieldEmitters?.find((e) => e.componentId === ind.id);
    expect(emInd, 'AC-energized inductor must emit oscillating EM field').toBeDefined();
    expect(emInd!.kind).toBe('coil-inductor');
    expect(emInd!.isOscillating).toBe(true);
    expect(emInd!.freqHz).toBeGreaterThan(1000);
    expect(emInd!.hFieldAPerM).toBeGreaterThan(0);
    expect(emInd!.eFieldVPerM).toBeGreaterThan(0);

    // 2) AC-energized RF Binocular Balun (xfmr-rf-balun) at 1 MHz with 50 Ω secondary load
    useStudioStore.getState().newProject();
    const bbBal = setupAcBench(5.0, 1_000_000);
    const bal = placeRigid(bbBal.id, 'xfmr-rf-balun', 'E15');
    useStudioStore.getState().connectAcLead('hot', { boardId: bbBal.id, holeId: pinHole(bal, 'PRI1') });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbBal.id, holeId: pinHole(bal, 'PRI2') });
    placeTwoPin(bbBal.id, 'res-family-metal-025w', pinHole(bal, 'SEC1', 'mid'), `B${pinCol(bal, 'SEC1') + 6}`, 50);
    addBbWire(bbBal.id, `A${pinCol(bal, 'SEC1') + 6}`, pinHole(bal, 'SEC2'), 'black');

    const simBal = useStudioStore.getState().stepSimulation(0.05);
    const emBal = simBal.emFieldEmitters?.find((e) => e.componentId === bal.id);
    expect(emBal, 'AC-energized RF balun must emit oscillating EM field').toBeDefined();
    expect(emBal!.kind).toBe('coil-transformer');
    expect(emBal!.isOscillating).toBe(true);
    expect(emBal!.freqHz).toBeGreaterThan(1000);
    expect(emBal!.hFieldAPerM).toBeGreaterThan(0);
    expect(emBal!.eFieldVPerM).toBeGreaterThan(0);
  });

  it('guarantees strict zero-emission for unpowered/disconnected/burned parts, and emits 13.56 MHz NFC on powered RFID-RC522', () => {
    // Unpowered / disconnected antenna, inductor, relay, ESP32, RFID-RC522 -> strictly 0 emitters
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    placeRigid(bb.id, 'ant-helical-433', 'E5');
    placeTwoPin(bb.id, 'ind-axial-100u', 'E10', 'E14');
    placeRigid(bb.id, 'relay-spdt-5v', 'E18');
    const esp = placeRigid(bb.id, 'esp32-devkit-v1', 'B35');
    useStudioStore.getState().updateIotConfig(esp.id, { usbPowered: false });
    const rfid = useStudioStore.getState().placeBenchComponent('rfid-rc522', 0.16, 0.05, 0)!;
    expect(rfid).toBeTruthy();

    const simDead = useStudioStore.getState().stepSimulation(0.05);
    expect(simDead.emFieldEmitters ?? []).toHaveLength(0);
    expect(simDead.emCouplingLinks ?? []).toHaveLength(0);

    // Burned-out antenna & inductor MUST emit strictly 0 even when driven
    const burnedRes = computeWorkbenchEmField({
      components: [
        {
          id: 'burned_ant',
          catalogId: 'ant-helical-433',
          designator: 'ANT1',
          value: '433 MHz',
          rotationDeg: 0,
          pins: [],
          benchPos: [0, 0],
          burnedOut: true,
        },
        {
          id: 'burned_coil',
          catalogId: 'ind-axial-100u',
          designator: 'L1',
          value: '100 µH',
          rotationDeg: 0,
          pins: [],
          benchPos: [0.05, 0],
          burnedOut: false,
        },
      ],
      modules: [bb],
      compTelemetry: {
        burned_ant: {
          componentId: 'burned_ant',
          voltageV: 5,
          currentA: 0.1,
          powerW: 0.5,
          tempC: 180,
          burnedOut: true,
          burnReason: 'overtemp',
          ledBrightness: 0,
          thermalStress: 1,
        },
        burned_coil: {
          componentId: 'burned_coil',
          voltageV: 5,
          currentA: 0.2,
          powerW: 1.0,
          tempC: 200,
          burnedOut: true,
          burnReason: 'overcurrent',
          ledBrightness: 0,
          thermalStress: 1,
        },
      },
      rfAntennaTelemetry: {
        burned_ant: {
          freqHz: 433.92e6,
          resonantFreqHz: 433.92e6,
          vswr: 1.0,
          returnLossDb: 40,
          radiatedPowerDbm: 20,
          eFieldVPerM: 15,
          isTransmitting: true,
          receivedVoltageV: 0,
          coupledFromId: undefined,
        },
      },
    });
    expect(burnedRes.emitters).toHaveLength(0);
    expect(burnedRes.links).toHaveLength(0);

    // Power RFID-RC522 via 3.3V PSU -> emits 13.56 MHz wireless-nfc at 1.5 A/m
    useStudioStore.getState().newProject();
    const bbNfc = setupDcBench(3.3);
    const nfc = useStudioStore.getState().placeBenchComponent('rfid-rc522', 0.16, 0.05, 0)!;
    useStudioStore.getState().addWire({
      start: { boardId: bbNfc.id, holeId: 'T+10' },
      end: { boardId: '__comp__', holeId: `${nfc.id}:3V3` },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    useStudioStore.getState().addWire({
      start: { boardId: bbNfc.id, holeId: 'B-10' },
      end: { boardId: '__comp__', holeId: `${nfc.id}:GND` },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
    const simNfc = useStudioStore.getState().stepSimulation(0.05);
    const emNfc = simNfc.emFieldEmitters?.find((e) => e.componentId === nfc.id);
    expect(emNfc, 'Powered RFID-RC522 must emit 13.56 MHz NFC field').toBeDefined();
    expect(emNfc!.kind).toBe('wireless-nfc');
    expect(emNfc!.freqHz).toBeCloseTo(13.56e6, -2);
    expect(emNfc!.hFieldAPerM).toBeCloseTo(1.5, 4);
    expect(emNfc!.isOscillating).toBe(true);
  });

  it('verifies all 6 antenna kinds, Rubber Duck 90° hinge tilt + TX->RX cross-pol link, dipole figure-8 null, and patch forward/rear pattern', () => {
    const expectedKindById: Record<string, EmEmitterKind> = {
      'ant-helical-433': 'antenna-monopole',
      'ant-whip-telescopic': 'antenna-monopole',
      'ant-rubber-duck-sma': 'antenna-monopole',
      'ant-ferrite-loopstick': 'antenna-loopstick',
      'ant-dipole-mini': 'antenna-dipole',
      'ant-patch-24g': 'antenna-patch',
    };

    const emittersById: Record<string, EmFieldEmitterTelemetry> = {};

    // Drive each of the 6 catalog antennas via live AC bench MNA
    for (const cid of PHASE54_ANTENNA_IDS) {
      useStudioStore.getState().newProject();
      const driveV = cid === 'ant-ferrite-loopstick' ? 1.5 : 5.0;
      const bb = setupAcBench(driveV, 1_000_000);
      const ant = placeRigid(bb.id, cid, 'E15');
      useStudioStore.getState().updateComponentParam15(ant.id, 'resonantFreqHz', 1_000_000);
      const [pA, pB] =
        cid === 'ant-ferrite-loopstick'
          ? ['A', 'B']
          : cid === 'ant-dipole-mini'
            ? ['FEED_A', 'FEED_B']
            : ['SIG', 'GND'];
      useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: pinHole(ant, pA) });
      useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: pinHole(ant, pB) });

      const sim = useStudioStore.getState().stepSimulation(0.05);
      const em = sim.emFieldEmitters?.find((e) => e.componentId === ant.id);
      expect(em, `Antenna ${cid} must emit when AC driven`).toBeDefined();
      expect(em!.kind).toBe(expectedKindById[cid]);
      expect(em!.eFieldVPerM).toBeGreaterThan(0);
      expect(em!.hFieldAPerM).toBeGreaterThan(0);
      emittersById[cid] = em!;
    }

    // Dipole figure-8: strong broadside peak (⊥ axisDir) vs deep null along arms (∥ axisDir)
    const dipole = emittersById['ant-dipole-mini'];
    const [dx, dy, dz] = dipole.worldPosM;
    const [dax, day, daz] = dipole.axisDir; // [1, 0, 0] along arms
    const dipNull = evaluateWorkbenchEmFieldAtPoint([dipole], [dx + dax * 0.1, dy + day * 0.1, dz + daz * 0.1], 'em');
    const dipPeak = evaluateWorkbenchEmFieldAtPoint([dipole], [dx, dy, dz + 0.1], 'em');
    expect(dipPeak.eFieldVPerM).toBeGreaterThan(dipNull.eFieldVPerM * 20);

    // Patch directional beam: forward along axisDir is strong, rear along -axisDir is strictly 0
    const patch = emittersById['ant-patch-24g'];
    const [px, py, pz] = patch.worldPosM;
    const [pax, pay, paz] = patch.axisDir;
    const patchFwd = evaluateWorkbenchEmFieldAtPoint([patch], [px + pax * 0.1, py + pay * 0.1, pz + paz * 0.1], 'em');
    const patchRear = evaluateWorkbenchEmFieldAtPoint([patch], [px - pax * 0.1, py - pay * 0.1, pz - paz * 0.1], 'em');
    expect(patchFwd.eFieldVPerM).toBeGreaterThan(0);
    expect(patchRear.eFieldVPerM).toBe(0);
    expect(patchRear.hFieldAPerM).toBe(0);

    // Rubber Duck 90° hinge axisDir tilt + live TX -> RX Friis emCouplingLinks cross-pol voltage drop
    useStudioStore.getState().newProject();
    const bbLink = setupAcBench(5.0, 1_000_000);
    const tx = placeRigid(bbLink.id, 'ant-rubber-duck-sma', 'E10');
    const rx = placeRigid(bbLink.id, 'ant-rubber-duck-sma', 'E45');
    useStudioStore.getState().updateComponentParam15(tx.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(tx.id, 'wiperPosition', 0);
    useStudioStore.getState().updateComponentParam15(rx.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(rx.id, 'wiperPosition', 0);
    useStudioStore.getState().connectAcLead('hot', { boardId: bbLink.id, holeId: pinHole(tx, 'SIG') });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbLink.id, holeId: pinHole(tx, 'GND') });
    placeTwoPin(bbLink.id, 'res-family-metal-025w', pinHole(rx, 'SIG', 'mid'), `B${pinCol(rx, 'SIG') + 6}`, 50);
    addBbWire(bbLink.id, `A${pinCol(rx, 'SIG') + 6}`, pinHole(rx, 'GND'), 'black');

    const simCo = useStudioStore.getState().stepSimulation(0.05);
    const txEm0 = simCo.emFieldEmitters?.find((e) => e.componentId === tx.id);
    const linkCo = simCo.emCouplingLinks?.find((l) => l.txId === tx.id && l.rxId === rx.id);
    expect(txEm0?.axisDir[1]).toBeGreaterThan(0.99); // Vertical [0, 1, 0]
    expect(linkCo, 'Co-polarized TX -> RX must create an emCouplingLink').toBeDefined();
    expect(linkCo!.polarizationFactor).toBeCloseTo(1.0, 2);
    expect(linkCo!.receivedVoltageV).toBeGreaterThan(0.2);

    // Tilt TX 90° -> axisDir tilts horizontally & TX->RX link cross-pol collapses!
    useStudioStore.getState().updateComponentParam15(tx.id, 'wiperPosition', 1.0);
    const simCross = useStudioStore.getState().stepSimulation(0.05);
    const txEm90 = simCross.emFieldEmitters?.find((e) => e.componentId === tx.id);
    const linkCross = simCross.emCouplingLinks?.find((l) => l.txId === tx.id && l.rxId === rx.id);
    expect(Math.abs(txEm90!.axisDir[0])).toBeGreaterThan(0.99); // Horizontal 90° tilt!
    expect(Math.abs(txEm90!.axisDir[1])).toBeLessThan(0.05);
    expect(linkCross).toBeDefined();
    expect(linkCross!.polarizationFactor).toBeCloseTo(0.08, 2);
    expect(linkCross!.receivedVoltageV).toBeLessThan(linkCo!.receivedVoltageV / 8);
  });
});

describe('EM / RF Wave Camera — Store Mutual Exclusivity, Channels & Static Guardrails', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('enforces strict FLIR <-> RF Wave Camera mutual exclusivity and rfWaveChannel switching', () => {
    const s0 = useStudioStore.getState();
    expect(s0.flirView).toBe(false);
    expect(s0.rfWaveView).toBe(false);
    expect(s0.rfWaveChannel).toBe('em');

    // toggleRfWaveView ON -> turns rfWaveView ON
    useStudioStore.getState().toggleRfWaveView();
    expect(useStudioStore.getState().rfWaveView).toBe(true);
    expect(useStudioStore.getState().flirView).toBe(false);

    // toggleFlirView ON -> automatically disables rfWaveView!
    useStudioStore.getState().toggleFlirView();
    expect(useStudioStore.getState().flirView).toBe(true);
    expect(useStudioStore.getState().rfWaveView).toBe(false);

    // setRfWaveView(true) -> automatically disables flirView!
    useStudioStore.getState().setRfWaveView(true);
    expect(useStudioStore.getState().rfWaveView).toBe(true);
    expect(useStudioStore.getState().flirView).toBe(false);

    // setFlirView(true) -> automatically disables rfWaveView!
    useStudioStore.getState().setFlirView(true);
    expect(useStudioStore.getState().flirView).toBe(true);
    expect(useStudioStore.getState().rfWaveView).toBe(false);

    // setRfWaveView(false) does not clobber flirView
    useStudioStore.getState().setRfWaveView(false);
    expect(useStudioStore.getState().flirView).toBe(true);

    // setFlirView(false) leaves both off
    useStudioStore.getState().setFlirView(false);
    expect(useStudioStore.getState().flirView).toBe(false);
    expect(useStudioStore.getState().rfWaveView).toBe(false);

    // Channel switching ('e' / 'h' / 'em')
    useStudioStore.getState().setRfWaveChannel('e');
    expect(useStudioStore.getState().rfWaveChannel).toBe('e');
    useStudioStore.getState().setRfWaveChannel('h');
    expect(useStudioStore.getState().rfWaveChannel).toBe('h');
    useStudioStore.getState().setRfWaveChannel('em');
    expect(useStudioStore.getState().rfWaveChannel).toBe('em');
  });

  it('enforces UI/CSS testids, TopBar dropdown (zero floating HUD clutter), zero inspector-open lab shift, zero backdrop-filter, and zero PcbEngine3D barrel leak', () => {
    const topBarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/TopBar.tsx'), 'utf-8');
    const hudSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ViewportHud.tsx'), 'utf-8');
    const labOverlaySrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ActiveLabOverlay.tsx'), 'utf-8');
    const ctxSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ComponentContextMenu.tsx'), 'utf-8');
    const cssSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/studio.css'), 'utf-8');
    const engBarrelSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/engine3d/index.ts'), 'utf-8');

    // Required UI testids inside TopBar dropdown (just like Wire Convert)
    expect(topBarSrc).toContain('data-testid="rf-wave-toggle-btn"');
    expect(topBarSrc).toContain('data-testid="rf-wave-menu-btn"');
    expect(topBarSrc).toContain('data-testid="view-tile-rf-wave"');
    expect(topBarSrc).toContain('data-testid="rf-wave-channel-bar"');
    expect(topBarSrc).toContain('data-testid="rf-wave-ch-em"');
    expect(topBarSrc).toContain('data-testid="rf-wave-ch-e"');
    expect(topBarSrc).toContain('data-testid="rf-wave-ch-h"');
    expect(ctxSrc).toContain('data-testid="ctx-view-rf-wave"');

    // Zero floating RF Wave bar cluttering the 3D viewport HUD
    expect(hudSrc).not.toContain('data-testid="rf-wave-channel-bar"');

    // Active lab taskbar pill stays cleanly anchored in the corner (never shifts center via legacy inspector-open)
    expect(labOverlaySrc).not.toContain('inspector-open');

    // Strictly ZERO scale / dBm / V/m / A/m numeric clutter inside rf-wave-channel-bar dropdown
    const barStart = topBarSrc.indexOf('data-testid="rf-wave-channel-bar"');
    expect(barStart).toBeGreaterThan(-1);
    const barEnd = topBarSrc.indexOf('</>', barStart);
    const barBlock = topBarSrc.slice(barStart, barEnd > barStart ? barEnd : barStart + 3000);
    expect(barBlock).not.toMatch(/dBm|V\/m|A\/m|scale|legend|meter|table/i);

    // Zero backdrop-filter in studio.css
    expect(cssSrc).not.toContain('backdrop-filter');

    // Zero PcbEngine3D leak in src/engine3d/index.ts
    expect(engBarrelSrc).not.toContain('PcbEngine3D');
  });

  it('integrates all 3 Phase 55 Blender Telecom Instruments (DG1022Z, DSA815-TG, RF Field Meter) across catalog, physics, and redesigned Instruments tab', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public/models/asset-manifest.json'), 'utf-8')
    );
    const topBarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/TopBar.tsx'), 'utf-8');

    // 1. All 3 new instruments registered in catalog & matched to Blender manifest GLBs
    for (const [id, manifestKey] of [
      ['inst-rigol-dg1022z', 'rigol_dg1022z'],
      ['inst-rigol-dsa815', 'rigol_dsa815_lite'],
      ['inst-rf-field-meter', 'rf_field_meter'],
    ] as const) {
      const dev = getCatalogDevice(id);
      expect(dev, `Catalog missing ${id}`).toBeDefined();
      expect(dev!.category).toBe('instruments');
      const mEntry = manifest.assets?.[manifestKey] ?? manifest[manifestKey];
      expect(mEntry, `Manifest missing ${manifestKey}`).toBeDefined();
      expect(dev!.glbPath).toBe(mEntry.path);
    }

    // 2. Redesigned Instruments ribbon tab: compact 7 instruments with custom SVG icons + NO duplicate lab-tasks card
    expect(topBarSrc).toContain('InstIconRigolScope');
    expect(topBarSrc).toContain('InstIconMatrixPsu');
    expect(topBarSrc).toContain('InstIconApsAc');
    expect(topBarSrc).toContain('InstIconRollsDmm');
    expect(topBarSrc).toContain('InstIconRigolDg1022z');
    expect(topBarSrc).toContain('InstIconRigolDsa815');
    expect(topBarSrc).toContain('InstIconRfFieldMeter');
    expect(topBarSrc).toContain('data-testid="ribbon-inst-dg1022z"');
    expect(topBarSrc).toContain('data-testid="ribbon-inst-dsa815"');
    expect(topBarSrc).toContain('data-testid="ribbon-inst-rfmeter"');
    expect(topBarSrc).not.toContain('data-testid="ribbon-labs-center-btn"');

    // 3. End-to-end live physics: DG1022Z drives 1 MHz antenna -> DSA815-TG Air-Sense locks 1 MHz peak & RF Field Meter reads live E/H/S monotonically with distance!
    const store = useStudioStore.getState();
    store.newProject();
    store.addBenchModule('bb-830', { x: 0, z: 0.05 });
    const boardId = useStudioStore.getState().modules[0].id;

    store.addInstrument('inst-rigol-dg1022z', { x: -0.36, z: -0.19, rotationY: 0.1 });
    store.addInstrument('inst-rigol-dsa815', { x: 0.36, z: -0.19, rotationY: -0.1 });
    const rfmNear = store.addInstrument('inst-rf-field-meter', { x: 0.19, z: 0.13, rotationY: -0.2 });
    expect(rfmNear).not.toBeNull();

    const placedAnt = store.placeRigidComponent('ant-rubber-duck-sma', boardId, 'E20', 0);
    expect(placedAnt).not.toBeNull();
    useStudioStore.getState().updateComponentParam15(placedAnt!.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(placedAnt!.id, 'wiperPosition', 0);
    store.connectFuncGenLead(1, 'sig', { boardId, holeId: 'A20' });
    store.connectFuncGenLead(1, 'gnd', { boardId, holeId: 'A21' });
    store.setFuncGenFreqHz(1, 1_000_000);
    store.setFuncGenVpp(1, 10.0);
    store.toggleFuncGenChannel(1);
    store.setSpectrumCenterFreqHz(1_000_000);
    store.setSpectrumSpanHz(2_000_000);

    const resNear = useStudioStore.getState().stepSimulation(0.016);
    expect(resNear.spectrumTelemetry).toBeDefined();
    expect(resNear.spectrumTelemetry!.binsDbm).toHaveLength(96);
    expect(resNear.spectrumTelemetry!.signalLocked).toBe(true);
    expect(Math.abs(resNear.spectrumTelemetry!.markerFreqHz - 1_000_000)).toBeLessThan(120_000);

    expect(resNear.rfFieldMeterTelemetry).toBeDefined();
    expect(resNear.rfFieldMeterTelemetry!.signalLocked).toBe(true);
    expect(resNear.rfFieldMeterTelemetry!.eFieldVPerM).toBeGreaterThan(0.5);
    expect(resNear.rfFieldMeterTelemetry!.hFieldMaPerM).toBeGreaterThan(1.0);
    expect(resNear.rfFieldMeterTelemetry!.poyntingMwPerM2).toBeGreaterThan(0.5);

    // Move Handheld RF Field Meter further away -> exact 1/r decay must lower E & H readings!
    useStudioStore.getState().moveInstrument(rfmNear!.id, 0.44, 0.22);
    const resFar = useStudioStore.getState().stepSimulation(0.016);
    expect(resFar.rfFieldMeterTelemetry!.eFieldVPerM).toBeLessThan(
      resNear.rfFieldMeterTelemetry!.eFieldVPerM
    );
  });

  it('expands the outer lab workbench and allows instruments to be placed and moved freely outside the central ESD mat', () => {
    // 1. Central ESD mat is gently enlarged, while outer lab desk is substantially wider & deeper
    expect(BENCH_MAT_WIDTH).toBeGreaterThanOrEqual(1.3);
    expect(BENCH_MAT_DEPTH).toBeGreaterThanOrEqual(0.7);
    expect(BENCH_DESK_WIDTH).toBeGreaterThan(BENCH_MAT_WIDTH + 0.7);
    expect(BENCH_DESK_DEPTH).toBeGreaterThan(BENCH_MAT_DEPTH + 0.4);
    expect(INSTRUMENT_MAT_ANCHOR_BOUNDS.maxX).toBeGreaterThan(BENCH_MAT_WIDTH * 0.5 + 0.2);
    expect(INSTRUMENT_MAT_ANCHOR_BOUNDS.minX).toBeLessThan(-BENCH_MAT_WIDTH * 0.5 - 0.2);

    // 2. Vertical seating helper lands at Y = 0 on the ESD mat and flush on outer desk (-BENCH_MAT_THICKNESS) outside it
    expect(getInstrumentSupportSurfaceY(0, -0.18)).toBe(0);
    expect(getInstrumentSupportSurfaceY(-0.84, -0.18)).toBeCloseTo(-BENCH_MAT_THICKNESS, 6);
    expect(getInstrumentSupportSurfaceY(0.84, 0.1)).toBeCloseTo(-BENCH_MAT_THICKNESS, 6);

    // 3. Instruments can be placed and moved cleanly OUTSIDE the central ESD mat (left wing, right wing, rear shelf)
    const emptyScene = { modules: [], components: [], instruments: [], sceneObjects: [] };
    const outsideLeft = checkWorkbenchEntityCollision(
      { kind: 'instrument', catalogId: 'inst-rigol-dg1022z', x: -0.82, z: -0.18, rotationY: 0.18 },
      emptyScene
    );
    expect(outsideLeft.blocked).toBe(false);
    expect(outsideLeft.outOfBounds).toBe(false);

    const outsideRight = checkWorkbenchEntityCollision(
      { kind: 'instrument', catalogId: 'inst-rigol-dsa815', x: 0.82, z: -0.18, rotationY: -0.18 },
      emptyScene
    );
    expect(outsideRight.blocked).toBe(false);
    expect(outsideRight.outOfBounds).toBe(false);

    const farOffDesk = checkWorkbenchEntityCollision(
      { kind: 'instrument', catalogId: 'inst-rigol-dsa815', x: 1.35, z: -0.18, rotationY: 0 },
      emptyScene
    );
    expect(farOffDesk.blocked).toBe(true);
    expect(farOffDesk.outOfBounds).toBe(true);

    // Breadboards remain properly bounded to the enlarged central ESD mat
    const bbInsideMat = checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: 'bb-830', x: 0.58, z: 0.05, rotationY: 0 },
      emptyScene
    );
    expect(bbInsideMat.blocked).toBe(false);
    const bbOutsideMat = checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: 'bb-830', x: ESD_MAT_ANCHOR_BOUNDS.maxX + 0.12, z: 0.05, rotationY: 0 },
      emptyScene
    );
    expect(bbOutsideMat.blocked).toBe(true);
    expect(bbOutsideMat.outOfBounds).toBe(true);

    // 4. Store addInstrument + moveInstrument + resolveInstrumentNonOverlap preserve outer-desk poses without snapping back inside the mat
    const store = useStudioStore.getState();
    store.newProject();
    store.addBenchModule('bb-830', { x: 0, z: 0.05 });
    const dsa = store.addInstrument('inst-rigol-dsa815', { x: 0.82, z: -0.18, rotationY: -0.18 });
    expect(dsa).not.toBeNull();
    expect(dsa!.x).toBeCloseTo(0.82, 4);

    store.moveInstrument(dsa!.id, -0.84, 0.12, 0.2);
    const moved = useStudioStore.getState().instruments.find((i) => i.id === dsa!.id);
    expect(moved).toBeDefined();
    expect(moved!.x).toBeCloseTo(-0.84, 4);
    expect(moved!.z).toBeCloseTo(0.12, 4);

    const resolved = resolveInstrumentNonOverlap(
      'inst-rigol-dg1022z',
      0.84,
      -0.18,
      -0.18,
      useStudioStore.getState().instruments
    );
    expect(resolved.x).toBeCloseTo(0.84, 4);

    // 5. Auto-placement gracefully fans 5+ bench instruments onto outer-desk wings with zero collision
    store.addInstrument('inst-rigol-ds1054z');
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-aps-500x');
    store.addInstrument('inst-rigol-dg1022z');
    const stNow = useStudioStore.getState();
    const extraPose = findClearInstrumentPose('inst-rolls-mu118', {
      modules: stNow.modules,
      components: stNow.components,
      instruments: stNow.instruments,
      sceneObjects: stNow.sceneObjects,
    });
    expect(Math.abs(extraPose.x)).toBeLessThanOrEqual(INSTRUMENT_MAT_ANCHOR_BOUNDS.maxX);
    const checkExtra = checkWorkbenchEntityCollision(
      { kind: 'instrument', catalogId: 'inst-rolls-mu118', ...extraPose },
      {
        modules: stNow.modules,
        components: stNow.components,
        instruments: stNow.instruments,
        sceneObjects: stNow.sceneObjects,
      }
    );
    expect(checkExtra.blocked).toBe(false);
  });

  it('keeps telecom antenna labs focused on a single hero antenna and enforces click-to-radiate target isolation + CST 3D pattern shaders', () => {
    // 1. Both telecom antenna labs auto-build cleanly with strictly ONE antenna and pass 100% of criteria
    for (const [labId, expectedAnt] of [
      ['tel-21-antenna-tx-rx-friis', 'ant-rubber-duck-sma'],
      ['tel-22-balun-dipole-loopstick-em', 'ant-dipole-mini'],
    ] as const) {
      useStudioStore.getState().newProject();
      expect(useStudioStore.getState().autoBuildLab(labId)).toBe(true);
      const st = useStudioStore.getState();
      const antennas = st.components.filter((c) => c.catalogId.startsWith('ant-'));
      expect(antennas, `${labId} must showcase 1 single hero antenna`).toHaveLength(1);
      expect(antennas[0].catalogId).toBe(expectedAnt);

      const evalRes = useStudioStore.getState().evaluateActiveLab();
      expect(evalRes).not.toBeNull();
      expect(evalRes!.passed, `${labId} criteria failed: ${JSON.stringify(evalRes!.criteria)}`).toBe(true);
    }

    // 2. Store rfWaveScope defaults to 'selected' (click-to-radiate) and toggles cleanly
    useStudioStore.getState().newProject();
    expect(useStudioStore.getState().rfWaveScope).toBe('selected');
    useStudioStore.getState().setRfWaveScope('all');
    expect(useStudioStore.getState().rfWaveScope).toBe('all');
    useStudioStore.getState().setRfWaveScope('selected');
    expect(useStudioStore.getState().rfWaveScope).toBe('selected');

    // 3. RfWaveVisualizer3D strictly isolates radiation to the clicked component in 'selected' mode
    const viz = new RfWaveVisualizer3D();
    viz.setActive(true, 'em');
    const mockEmitters: EmFieldEmitterTelemetry[] = [
      {
        componentId: 'ant_1',
        designator: 'ANT1',
        catalogId: 'ant-dipole-mini',
        kind: 'antenna-dipole',
        worldPosM: [0, 0.03, 0],
        axisDir: [0, 1, 0],
        freqHz: 1_000_000,
        isOscillating: true,
        eFieldVPerM: 12.5,
        hFieldAPerM: 0.033,
        eStrength01: 0.85,
        hStrength01: 0.82,
        vswr: 1.08,
        radiatedPowerDbm: 20,
      },
      {
        componentId: 'balun_1',
        designator: 'T1',
        catalogId: 'xfmr-rf-balun',
        kind: 'coil-transformer',
        worldPosM: [0.04, 0.02, 0],
        axisDir: [0, 1, 0],
        freqHz: 1_000_000,
        isOscillating: true,
        eFieldVPerM: 0.4,
        hFieldAPerM: 0.06,
        eStrength01: 0.12,
        hStrength01: 0.78,
        vswr: 1,
        radiatedPowerDbm: -40,
      },
    ];

    const internal = viz as unknown as { activeEmitterCount: number; activeBeaconCount: number };

    // No component clicked yet -> 0 full radiators, 2 subtle clickable target beacons
    viz.syncFieldData(mockEmitters, [], { scope: 'selected', selectedComponentId: null });
    expect(internal.activeEmitterCount).toBe(0);
    expect(internal.activeBeaconCount).toBe(2);

    // Click ANT1 -> ONLY ANT1 radiates, T1 stays quiet as a subtle beacon!
    viz.syncFieldData(mockEmitters, [], { scope: 'selected', selectedComponentId: 'ant_1' });
    expect(internal.activeEmitterCount).toBe(1);
    expect(internal.activeBeaconCount).toBe(1);

    // Switch to Magnetic H-Field and click T1 -> ONLY T1 radiates its magnetic flux loops!
    viz.setActive(true, 'h');
    viz.syncFieldData(mockEmitters, [], { scope: 'selected', selectedComponentId: 'balun_1' });
    expect(internal.activeEmitterCount).toBe(1);
    expect(internal.activeBeaconCount).toBe(1);

    // Explicit 'all' scope -> both emitters radiate simultaneously with 0 beacons
    viz.syncFieldData(mockEmitters, [], { scope: 'all', selectedComponentId: null });
    expect(internal.activeEmitterCount).toBe(2);
    expect(internal.activeBeaconCount).toBe(0);

    viz.dispose();

    // 4. Static check: CST 3D lobe shader, orthogonal E⊥H wave ribbons, dipole streamlines & UI scope controls present
    const vizSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/engine3d/RfWaveVisualizer3D.ts'), 'utf-8');
    const topBarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/TopBar.tsx'), 'utf-8');
    const hudSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/ViewportHud.tsx'), 'utf-8');
    expect(vizSrc).toContain('cstJetColor');
    expect(vizSrc).toContain('createHalfWaveDipoleLobeGeometry');
    expect(vizSrc).toContain('createWaveRibbonGeometry');
    expect(vizSrc).toContain('createDipoleFluxLoopGeometry');
    expect(topBarSrc).toContain('data-testid="rf-wave-scope-selected"');
    expect(topBarSrc).toContain('data-testid="rf-wave-scope-all"');
    expect(hudSrc).not.toContain('data-testid="rf-wave-status-pill"');
  });

  it('implements full real-datasheet physics & controls for RIGOL DG1022Z, RIGOL DSA815-TG, and Wavecontrol SMP-6G', () => {
    const store = useStudioStore.getState();
    store.newProject();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    store.addInstrument('inst-rigol-dg1022z', { x: -0.36, z: -0.19, rotationY: 0.1 });
    store.addInstrument('inst-rigol-dsa815', { x: 0.36, z: -0.19, rotationY: -0.1 });
    store.addInstrument('inst-rf-field-meter', { x: 0.18, z: 0.14, rotationY: -0.15 });

    // --- 1. RIGOL DG1022Z: arbitrary numeric freq, Vpp, Offset, Duty%, Phase°, 50Ω/HiZ, Pulse/Noise, Sweep, CH1->CH2 ---
    store.setFuncGenFreqHz(1, 25_000);
    expect(useStudioStore.getState().funcGen.ch1.freqHz).toBe(25_000);
    store.stepFuncGenFreqDecade(1, 1);
    expect(useStudioStore.getState().funcGen.ch1.freqHz).toBe(250_000);
    store.setFuncGenFreqHz(1, 1_250_000);
    store.setFuncGenVpp(1, 8.4);
    store.setFuncGenOffsetV(1, 1.25);
    store.setFuncGenDutyPct(1, 25);
    store.setFuncGenPhaseDeg(1, 90);
    store.setFuncGenWaveform(1, 'pulse');
    store.toggleFuncGenLoadImpedance(1);
    store.toggleFuncGenInvert(1);
    store.copyFuncGenCh1ToCh2();

    const fg = useStudioStore.getState().funcGen;
    expect(fg.ch1.waveform).toBe('pulse');
    expect(fg.ch1.vpp).toBeCloseTo(8.4, 2);
    expect(fg.ch1.offsetV).toBeCloseTo(1.25, 2);
    expect(fg.ch1.dutyPct).toBe(25);
    expect(fg.ch1.phaseDeg).toBe(90);
    expect(fg.ch1.load50Ohm).toBe(false);
    expect(fg.ch1.inverted).toBe(true);
    expect(fg.ch2.freqHz).toBe(1_250_000);
    expect(fg.ch2.dutyPct).toBe(25);

    // Sweep progression linearly interpolates between sweepStartHz and sweepStopHz
    store.setFuncGenSynthMode('sweep');
    store.setFuncGenSweepParams({ sweepStartHz: 100_000, sweepStopHz: 1_100_000, sweepTimeS: 2.0, sweepSpacing: 'lin' });
    const fgSwp = useStudioStore.getState().funcGen;
    expect(resolveFuncGenInstantFreqHz(fgSwp, 500_000, 0.0)).toBeCloseTo(100_000, 0);
    expect(resolveFuncGenInstantFreqHz(fgSwp, 500_000, 1.0)).toBeCloseTo(600_000, 0);

    // Return to CW sine to drive antenna cleanly at 1 MHz
    store.setFuncGenSynthMode('cw');
    store.setFuncGenWaveform(1, 'sine');
    store.setFuncGenFreqHz(1, 1_000_000);
    store.setFuncGenVpp(1, 10.0);
    store.setFuncGenOffsetV(1, 0);
    const ant = store.placeRigidComponent('ant-rubber-duck-sma', bb.id, 'E20', 0)!;
    useStudioStore.getState().updateComponentParam15(ant.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(ant.id, 'wiperPosition', 0);
    store.connectFuncGenLead(1, 'sig', { boardId: bb.id, holeId: 'A20' });
    store.connectFuncGenLead(1, 'gnd', { boardId: bb.id, holeId: 'A21' });
    store.toggleFuncGenChannel(1);

    // --- 2. RIGOL DSA815-TG: RBW DANL scaling, Preamp (-18 dB), Peak Table, Max-Hold, ΔMarker, Preset ---
    store.setSpectrumCenterFreqHz(1_000_000);
    store.setSpectrumSpanHz(2_000_000);
    store.setSpectrumRbwHz(10_000);
    const simBase = useStudioStore.getState().stepSimulation(0.016);
    const saBase = simBase.spectrumTelemetry!;
    expect(saBase.signalLocked).toBe(true);
    expect(saBase.topPeaks && saBase.topPeaks.length).toBeGreaterThan(0);

    // Narrow RBW 10kHz -> 100Hz lowers noise floor by ~20 dB
    store.setSpectrumRbwHz(100);
    const simNarrow = useStudioStore.getState().stepSimulation(0.016);
    expect(simNarrow.spectrumTelemetry!.noiseFloorDbm).toBeCloseTo(saBase.noiseFloorDbm - 20, 1);

    // Preamp ON lowers noise floor by an additional -18 dB
    store.toggleSpectrumPreamp();
    const simPa = useStudioStore.getState().stepSimulation(0.016);
    expect(simPa.spectrumTelemetry!.preampOn).toBe(true);
    expect(simPa.spectrumTelemetry!.noiseFloorDbm).toBeCloseTo(simNarrow.spectrumTelemetry!.noiseFloorDbm - 18, 1);

    // Max-Hold & Delta Marker
    store.setSpectrumTraceMode('max-hold');
    store.toggleSpectrumDeltaMarker();
    const simHold = useStudioStore.getState().stepSimulation(0.016);
    expect(simHold.spectrumTelemetry!.maxHoldBinsDbm).toHaveLength(96);
    expect(simHold.spectrumTelemetry!.deltaFreqHz).not.toBeNull();
    store.presetSpectrumAnalyzer();
    expect(useStudioStore.getState().spectrumAnalyzer.preampEnabled).toBe(false);

    // --- 3. CIRCUITLOFT SMP-6G: 3-axis X/Y/Z decomposition, 32-bin peak-frequency mini-spectrum, Band Filter & ICNIRP ---
    const rfmTel = simBase.rfFieldMeterTelemetry!;
    expect(rfmTel.signalLocked).toBe(true);
    expect(rfmTel.miniSpectrumDbm).toHaveLength(32);
    expect(rfmTel.peakFrequencies.length).toBeGreaterThan(0);
    expect(Math.hypot(rfmTel.exVPerM, rfmTel.eyVPerM, rfmTel.ezVPerM)).toBeCloseTo(rfmTel.eFieldVPerM, 1);
    expect(rfmTel.icnirpPercent).toBeGreaterThan(0);
    expect(getIcnirpEFieldLimitVPerM(100e6)).toBe(28);
    expect(getIcnirpEFieldLimitVPerM(2.45e9)).toBe(61);

    // Single-axis selection matches exact axis vector component
    store.setRfFieldMeterAxis('y');
    const simAxisY = useStudioStore.getState().stepSimulation(0.016);
    expect(simAxisY.rfFieldMeterTelemetry!.eFieldVPerM).toBeCloseTo(rfmTel.eyVPerM, 2);
    store.setRfFieldMeterAxis('xyz');

    // Band Filter isolation: 433M ISM filter rejects 1 MHz LF emitter, while LF filter captures it!
    store.setRfFieldMeterBand('ism433');
    const simIsm = useStudioStore.getState().stepSimulation(0.016);
    expect(simIsm.rfFieldMeterTelemetry!.signalLocked).toBe(false);
    expect(simIsm.rfFieldMeterTelemetry!.eFieldVPerM).toBe(0);

    store.setRfFieldMeterBand('lf');
    const simLf = useStudioStore.getState().stepSimulation(0.016);
    expect(simLf.rfFieldMeterTelemetry!.signalLocked).toBe(true);
    expect(simLf.rfFieldMeterTelemetry!.dominantFreqHz).toBeCloseTo(1_000_000, -2);

    // Asset manifest & HUD controls verification
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'public/models/asset-manifest.json'), 'utf-8'));
    const rfmEntry = manifest.assets['rf_field_meter'];
    const dsaEntry = manifest.assets['rigol_dsa815_lite'];
    expect(rfmEntry.interactiveNodes.buttons.map((b: { id: string }) => b.id)).toEqual(
      expect.arrayContaining(['Btn_Mode', 'Btn_Axis', 'Btn_Band', 'Btn_Unit', 'Btn_Peak', 'Btn_Hold', 'Btn_Alarm', 'Btn_Wave3D', 'Btn_Power'])
    );
    expect(dsaEntry.interactiveNodes.buttons.map((b: { id: string }) => b.id)).toEqual(
      expect.arrayContaining(['Btn_Freq', 'Btn_Span', 'Btn_Ampt', 'Btn_BW', 'Btn_Trace', 'Btn_TG', 'Btn_Marker', 'Btn_MkrTo', 'Btn_Peak', 'Btn_Auto', 'Btn_Preset'])
    );

    const hudFile = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/InstrumentMiniHud.tsx'), 'utf-8');
    expect(hudFile).toContain('data-testid="dg-freq-input"');
    expect(hudFile).toContain('data-testid="dsa-cf-input"');
    expect(hudFile).toContain('data-testid="dsa-preamp-btn"');
    expect(hudFile).toContain('rfm-band-${bid}');
    expect(hudFile).toContain("'ism433'");
  });

  it('enforces real 3D physical footprints for all 6 RF antennas so ant-dipole-mini arms cannot clip into xfmr-rf-balun or neighboring parts', () => {
    const store = useStudioStore.getState();
    store.newProject();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;

    const balun = store.placeRigidComponent('xfmr-rf-balun', bb.id, 'E10', 0);
    expect(balun).not.toBeNull();

    // Trying to plug 53.2 mm ant-dipole-mini next to T1 on row E or D (where its left arm passes through T1) MUST be blocked!
    expect(store.placeRigidComponent('ant-dipole-mini', bb.id, 'E12', 0)).toBeNull();
    expect(store.placeRigidComponent('ant-dipole-mini', bb.id, 'D12', 0)).toBeNull();
    expect(store.placeRigidComponent('ant-dipole-mini', bb.id, 'E15', 0)).toBeNull();

    // Placing ant-dipole-mini well clear of T1 (e.g. col 25 or row A) succeeds cleanly!
    const clearDipole = store.placeRigidComponent('ant-dipole-mini', bb.id, 'E26', 0);
    expect(clearDipole).not.toBeNull();

    // Trying to overlap ant-ferrite-loopstick (32.2 mm) or ant-patch-24g (19.2 mm) onto T1 MUST also be blocked!
    expect(store.placeRigidComponent('ant-ferrite-loopstick', bb.id, 'E12', 0)).toBeNull();
    expect(store.placeRigidComponent('ant-patch-24g', bb.id, 'E13', 0)).toBeNull();
  });
});
