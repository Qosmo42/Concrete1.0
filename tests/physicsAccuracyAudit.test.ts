import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearMnaTransientCache,
  compileNetlist,
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
  stepLiveWorkbenchSimulation,
  type PlacedComponent,
} from '../src/core';
import {
  buildWorkbenchFromSchematic,
  createDefaultPSpiceProfile,
  extractSchematicFromWorkbench,
  makeSchematicPinKey,
  runPSpiceAnalysis,
  simulateSchematicDocument,
  type SchematicDocument,
} from '../src/core/schematic';
import { buildPcbFromWorkbench, resolveSilkscreenLabels } from '../src/core/pcb';
import { useStudioStore } from '../src/store/useStudioStore';

/**
 * Comprehensive Physics Accuracy, 3D<->2D Alignment, PSpice & PCB Audit Regression Suite
 * Proves all 19 audited engineering fixes (P0-1 .. P0-6, P1-7 .. P1-15, P2-16 .. P2-19).
 */
describe('Physics Accuracy Audit — All 19 Verified P0 / P1 / P2 Fixes', () => {
  beforeEach(() => {
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
  });

  const wire = (bbId: string, a: string, b: string, color: 'red' | 'black' | 'yellow' | 'blue' = 'yellow') =>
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
    expect(placed!.catalogId).toBe(catalogId);
    return placed!;
  };

  const pinHole = (comp: PlacedComponent, pinId: string): string => {
    const p = comp.pins.find((x) => x.pinId === pinId);
    expect(p, `Pin ${pinId} not found on ${comp.catalogId}`).toBeDefined();
    return p!.holeId;
  };

  /** Return a free access hole on the same 5-hole breadboard strip as `holeId` (slot 0..3 from outer edge) */
  const stripHole = (holeId: string, slot: 0 | 1 | 2 | 3 = 0): string => {
    const col = holeId.slice(1);
    const isBottom = 'ABCDE'.includes(holeId[0]);
    const rows = isBottom ? ['A', 'B', 'C', 'D'] : ['J', 'I', 'H', 'G'];
    return `${rows[slot]}${col}`;
  };

  const vAt = (bbId: string, holeId: string): number => {
    const s = useStudioStore.getState();
    const net = s.netlist.holeToNet[`${bbId}:${holeId}`];
    return net ? (s.simResult.nodeVoltagesV[net] ?? 0) : NaN;
  };

  const setupSinglePsu = (bbId: string, ch1V: number, ch1ILim = 2.0) => {
    const s = useStudioStore.getState();
    s.addInstrument('inst-matrix-psu');
    s.setPsuVoltage(1, ch1V);
    s.setPsuCurrentLimit(1, ch1ILim);
    if (!useStudioStore.getState().psu.outputEnabled) {
      useStudioStore.getState().togglePsuOutput();
    }
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bbId, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bbId, holeId: 'B-2' });
    wire(bbId, 'T+25', 'T+26', 'red');
    wire(bbId, 'B-25', 'B-26', 'black');
  };

  const setupSplitPsu = (bbId: string, vRail: number) => {
    setupSinglePsu(bbId, vRail);
    const s = useStudioStore.getState();
    s.setPsuVoltage(2, vRail);
    s.setPsuCurrentLimit(2, 2.0);
    // Split supply: CH2+ tied to GND (B-), CH2- drives independent negative rail (T-)
    s.connectPsuLead(2, 'pos', { boardId: bbId, holeId: 'B-3' });
    s.connectPsuLead(2, 'neg', { boardId: bbId, holeId: 'T-2' });
    wire(bbId, 'T-25', 'T-26', 'blue');
  };

  const makeRigolProvider = () =>
    createSimulationSignalProvider({
      getSimResult: () => useStudioStore.getState().simResult,
      getNetlist: () => useStudioStore.getState().netlist,
      getFidelity: () => useStudioStore.getState().globalFidelity,
    });

  // =========================================================================
  // 1. P0-1: LM741 Unity Buffer NR Stability on Square Wave + Slew-Rate (0.5 V/µs)
  // =========================================================================
  it('P0-1: LM741 unity buffer tracks ±5V @ 1kHz symmetrically (-5V..+5V) and slew-limits at 0.5 V/µs on 50kHz', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSplitPsu(bb.id, 12.0);

    const u1 = useStudioStore.getState().placeRigidComponent('ic-lm741', bb.id, 'E20')!;
    expect(u1).not.toBeNull();
    const hInP = pinHole(u1, '3');
    const hInM = pinHole(u1, '2');
    const hOut = pinHole(u1, '6');
    const hVPos = pinHole(u1, '7');
    const hVNeg = pinHole(u1, '4');

    // Supply rails: V+ -> T+ (+12V), V- -> T- (-12V)
    wire(bb.id, stripHole(hVPos, 0), 'T+20', 'red');
    wire(bb.id, stripHole(hVNeg, 0), 'T-20', 'blue');
    // Unity feedback: OUT (6) -> IN- (2)
    wire(bb.id, stripHole(hOut, 0), stripHole(hInM, 0), 'yellow');

    // AC Square Wave ±5V (5 Vrms square) into IN+ (3) wrt GND (B-)
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().addInstrument('inst-rigol-ds1054z');
    useStudioStore.getState().setAcWaveform('square');
    useStudioStore.getState().setAcVrms(5.0);
    useStudioStore.getState().setAcFreqHz(1000);
    useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: stripHole(hInP, 0) });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: 'B-18' });
    if (!useStudioStore.getState().acSource.outputEnabled) {
      useStudioStore.getState().toggleAcOutput();
    }

    // 1A. Low frequency 1 kHz: clean symmetric -5.0V .. +5.0V square wave!
    useStudioStore.getState().stepSimulation(0.05);
    const provider = makeRigolProvider();
    const frame1k = provider.sampleChannel(
      1,
      { kind: 'hole', boardId: bb.id, holeId: stripHole(hOut, 1) },
      0.002,
      512,
      0
    );
    expect(frame1k.vmax).toBeGreaterThan(4.85);
    expect(frame1k.vmax).toBeLessThan(5.15);
    expect(frame1k.vmin).toBeGreaterThan(-5.15);
    expect(frame1k.vmin).toBeLessThan(-4.85);
    expect(frame1k.vpp).toBeGreaterThan(9.7);

    // 1B. High frequency 50 kHz (T/2 = 10 µs): LM741 SR = 0.5 V/µs -> slew-limited triangle (~5 Vpp, ~8 µs 10-90% rise)!
    clearMnaTransientCache();
    useStudioStore.getState().setAcFreqHz(50_000);
    useStudioStore.getState().stepSimulation(0.05);
    const frame50k = provider.sampleChannel(
      1,
      { kind: 'hole', boardId: bb.id, holeId: stripHole(hOut, 1) },
      40e-6, // 2 cycles @ 50 kHz
      512,
      0
    );
    const meas50k = computeRigolWaveformMeasurements(frame50k);
    expect(frame50k.vpp).toBeGreaterThan(4.2);
    expect(frame50k.vpp).toBeLessThan(5.8);
    expect(meas50k.rise).not.toBeNull();
    // 10% -> 90% of ~5V at 0.5 V/µs is 4V / 0.5 V/µs = 8.0 µs (must NOT be instantaneous 0.25 µs!)
    expect(meas50k.rise!).toBeGreaterThan(5e-6);
    expect(meas50k.rise!).toBeLessThan(12e-6);
    const measuredSrVUs = (0.8 * frame50k.vpp) / (meas50k.rise! * 1e6);
    expect(measuredSrVUs).toBeGreaterThan(0.35);
    expect(measuredSrVUs).toBeLessThan(0.65);
  });

  // =========================================================================
  // 2. P0-2: Split-Supply ±12V LM741 Inverting Amp (-5.00V in 3D, 2D, Round-Trip 3D)
  // =========================================================================
  it('P0-2: preserves split-supply -12V rail across 3D -> 2D Schematic -> Round-Trip 3D (-5.00V ± 0.01V)', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSplitPsu(bb.id, 12.0);

    const u1 = useStudioStore.getState().placeRigidComponent('ic-lm741', bb.id, 'E20')!;
    const hInP = pinHole(u1, '3');
    const hInM = pinHole(u1, '2');
    const hOut = pinHole(u1, '6');
    const hVPos = pinHole(u1, '7');
    const hVNeg = pinHole(u1, '4');

    wire(bb.id, stripHole(hVPos, 0), 'T+20', 'red');
    wire(bb.id, stripHole(hVNeg, 0), 'T-20', 'blue');
    wire(bb.id, stripHole(hInP, 0), 'B-21', 'black'); // IN+ -> GND

    // R_in = 24 kΩ from +12V (col 14) to IN- (hInM), R_f = 10 kΩ from IN- to OUT (hOut)
    // Exact inverting gain: V_out = -12V * (10k / 24k) = -5.0000 V
    placeTwoPin(bb.id, 'res-family-metal-025w', 'C14', stripHole(hInM, 0), 24_000);
    wire(bb.id, 'A14', 'T+14', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', stripHole(hInM, 1), 'B25', 10_000);
    wire(bb.id, 'A25', stripHole(hOut, 0), 'yellow');

    // 2A. 3D Breadboard
    useStudioStore.getState().stepSimulation(0.05);
    const vOut3d = vAt(bb.id, stripHole(hOut, 1));
    expect(vOut3d).toBeCloseTo(-5.0, 2);

    // 2B. 2D Schematic extracted from 3D
    const st = useStudioStore.getState();
    const doc = extractSchematicFromWorkbench({
      components: st.components,
      instruments: st.instruments,
      netlist: st.netlist,
      psu: st.psu,
      acSource: st.acSource,
      rigol: st.rigol,
      multimeter: st.multimeter,
    });
    const overlay = simulateSchematicDocument(doc, 'semi-ideal');
    const u1Node = doc.nodes.find((n) => n.catalogId === 'ic-lm741')!;
    expect(u1Node).toBeDefined();
    const vOut2d = overlay.nodeVoltagesByPin[makeSchematicPinKey(u1Node.id, '6')];
    const vNeg2d = overlay.nodeVoltagesByPin[makeSchematicPinKey(u1Node.id, '4')];
    expect(vNeg2d).toBeCloseTo(-12.0, 1);
    expect(vOut2d).toBeCloseTo(-5.0, 2);

    // 2C. Round-Trip 2D -> 3D Breadboard
    const rebuilt = buildWorkbenchFromSchematic(doc);
    const rebuiltNetlist = compileNetlist({
      modules: rebuilt.modules,
      components: rebuilt.components,
      wires: rebuilt.wires,
      instruments: rebuilt.instruments,
      rigol: rebuilt.rigol,
    });
    const rebuiltSim = stepLiveWorkbenchSimulation({
      netlist: rebuiltNetlist,
      components: rebuilt.components,
      psu: rebuilt.psu,
      acSource: rebuilt.acSource,
      multimeter: rebuilt.multimeter,
      globalFidelity: 'semi-ideal',
      prevResult: null,
      dtSec: 0.05,
      dcSteadyState: true,
    });
    const u1Rebuilt = rebuilt.components.find((c) => c.catalogId === 'ic-lm741')!;
    const outPinRt = u1Rebuilt.pins.find((p) => p.pinId === '6')!;
    const outNetRt = rebuiltNetlist.holeToNet[`${outPinRt.boardId}:${outPinRt.holeId}`];
    const vOutRt = rebuiltSim.nodeVoltagesV[outNetRt];
    expect(vOutRt).toBeCloseTo(-5.0, 2);
  });

  // =========================================================================
  // 3. P0-3: DB107 Bridge Rectifier & Textbook PSU (XFMR + 4×1N4007 + 470µF + LM7805)
  // =========================================================================
  it('P0-3A: AC 12Vrms -> DB107 -> 470µF || 1kΩ yields DMM DCV 15.3V ± 0.5V and RIGOL ripple < 1 Vpp', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');

    const br = useStudioStore.getState().placeRigidComponent('diode-bridge-db107', bb.id, 'E20')!;
    const hAc1 = pinHole(br, 'AC1');
    const hAc2 = pinHole(br, 'AC2');
    const hPlus = pinHole(br, 'PLUS');
    const hMinus = pinHole(br, 'MINUS');

    // Filter cap 470 µF & 1 kΩ load across PLUS (col 30) <-> MINUS (B-)
    wire(bb.id, stripHole(hPlus, 0), 'E30', 'red');
    wire(bb.id, stripHole(hMinus, 0), 'B-20', 'black');
    wire(bb.id, 'B-25', 'B-26', 'black');
    placeTwoPin(bb.id, 'cap-family-electrolytic-50v', 'D30', 'D34', 470e-6);
    wire(bb.id, 'A34', 'B-34', 'black');
    wire(bb.id, 'C30', 'C38', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'D38', 'D42', 1000);
    wire(bb.id, 'A42', 'B-42', 'black');

    // AC 12Vrms 50Hz -> AC1 & AC2
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().addInstrument('inst-rolls-mu118');
    useStudioStore.getState().addInstrument('inst-rigol-ds1054z');
    useStudioStore.getState().setAcVrms(12.0);
    useStudioStore.getState().setAcFreqHz(50);
    useStudioStore.getState().setAcWaveform('sine');
    useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: stripHole(hAc1, 0) });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: stripHole(hAc2, 0) });
    if (!useStudioStore.getState().acSource.outputEnabled) {
      useStudioStore.getState().toggleAcOutput();
    }

    // DMM DCV across PLUS (A30) and MINUS (B-30)
    useStudioStore.getState().setDmmMode('DCV');
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb.id, holeId: 'A30' });
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb.id, holeId: 'B-30' });

    const sim = useStudioStore.getState().stepSimulation(0.05);
    expect(sim.dmmTelemetry.value).not.toBeNull();
    expect(sim.dmmTelemetry.value!).toBeGreaterThan(14.8);
    expect(sim.dmmTelemetry.value!).toBeLessThan(15.8);

    // RIGOL steady-state ripple on PLUS must be smooth DC with < 1.0 Vpp ripple (NOT 17 Vpp!)
    const provider = makeRigolProvider();
    const frame = provider.sampleChannel(1, { kind: 'hole', boardId: bb.id, holeId: 'B30' }, 0.04, 256, 0);
    expect(frame.vavg).toBeGreaterThan(14.5);
    expect(frame.vpp).toBeLessThan(1.0);
  });

  it('P0-3B: AC 12Vrms -> xfmr-12-12 (1:1) -> 4×1N4007 Bridge -> 470µF -> LM7805 -> 100Ω outputs 5.00V ± 0.05V', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');

    const xf = useStudioStore.getState().placeRigidComponent('xfmr-12-12', bb.id, 'E12')!;
    const hPri1 = pinHole(xf, 'PRI1');
    const hPri2 = pinHole(xf, 'PRI2');
    const hSec1 = pinHole(xf, 'SEC1');
    const hSec2 = pinHole(xf, 'SEC2');

    // Bring SEC1 to col 20 (bottom) and SEC2 to col 24 (bottom)
    wire(bb.id, stripHole(hSec1, 0), 'E20', 'yellow');
    wire(bb.id, stripHole(hSec2, 0), 'E24', 'blue');

    // Discrete 4×1N4007 bridge: SEC1(20) & SEC2(24) -> PLUS(col 28) & MINUS(B-)
    wire(bb.id, 'B-25', 'B-26', 'black');
    placeTwoPin(bb.id, 'diode-1n4007', 'D20', 'D28'); // D1: SEC1 -> PLUS
    placeTwoPin(bb.id, 'diode-1n4007', 'C24', 'C28'); // D2: SEC2 -> PLUS
    placeTwoPin(bb.id, 'diode-1n4007', 'C16', 'C20'); // D3: MINUS -> SEC1
    wire(bb.id, 'A16', 'B-16', 'black');
    placeTwoPin(bb.id, 'diode-1n4007', 'B17', 'B24'); // D4: MINUS -> SEC2
    wire(bb.id, 'A17', 'B-17', 'black');

    // 470 µF filter cap on PLUS (28) -> MINUS (B-)
    placeTwoPin(bb.id, 'cap-family-electrolytic-50v', 'E28', 'E32', 470e-6);
    wire(bb.id, 'A32', 'B-32', 'black');

    // LM7805 at E40 + 100 Ω load from OUT to MINUS
    const reg = useStudioStore.getState().placeRigidComponent('reg-lm7805', bb.id, 'E40')!;
    const hIn = pinHole(reg, 'IN');
    const hGnd = pinHole(reg, 'GND');
    const hOut = pinHole(reg, 'OUT');
    wire(bb.id, 'A28', stripHole(hIn, 0), 'red');
    wire(bb.id, stripHole(hGnd, 0), 'B-40', 'black');
    placeTwoPin(bb.id, 'res-family-metal-025w', stripHole(hOut, 0), 'D46', 100);
    wire(bb.id, 'A46', 'B-46', 'black');

    // AC 12Vrms 50Hz -> PRI1 & PRI2
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().addInstrument('inst-rolls-mu118');
    useStudioStore.getState().setAcVrms(12.0);
    useStudioStore.getState().setAcFreqHz(50);
    useStudioStore.getState().setAcWaveform('sine');
    useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: stripHole(hPri1, 0) });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: stripHole(hPri2, 0) });
    if (!useStudioStore.getState().acSource.outputEnabled) {
      useStudioStore.getState().toggleAcOutput();
    }

    // DMM DCV at LM7805 OUT wrt MINUS
    useStudioStore.getState().setDmmMode('DCV');
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb.id, holeId: stripHole(hOut, 1) });
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb.id, holeId: 'B-42' });

    const sim = useStudioStore.getState().stepSimulation(0.05);
    expect(sim.dmmTelemetry.value).not.toBeNull();
    expect(sim.dmmTelemetry.value!).toBeGreaterThan(4.95);
    expect(sim.dmmTelemetry.value!).toBeLessThan(5.05);
  });

  // =========================================================================
  // 4. P0-4 & P1-10: NE555 Monostable HIGH on TRIG=0V + Astable 687Hz ± 2% / 52.4% ± 1.5%
  // =========================================================================
  it('P0-4: NE555 monostable drives HIGH (> 7V) when triggered (TRIG=0V)', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 9.0);

    const u555 = useStudioStore.getState().placeRigidComponent('ic-ne555', bb.id, 'E20')!;
    wire(bb.id, stripHole(pinHole(u555, '1'), 0), 'B-20', 'black'); // GND
    wire(bb.id, stripHole(pinHole(u555, '8'), 0), 'T+20', 'red'); // VCC = 9V
    wire(bb.id, stripHole(pinHole(u555, '4'), 0), 'T+23', 'red'); // RST = 9V
    wire(bb.id, stripHole(pinHole(u555, '2'), 0), 'B-21', 'black'); // TRIG = GND (< 1/3 Vcc)

    // R = 10k from VCC to DISCH(7)=THRES(6), C = 100nF from THRES(6) to GND
    const hThr = pinHole(u555, '6');
    const hDis = pinHole(u555, '7');
    wire(bb.id, stripHole(hThr, 0), stripHole(hDis, 0), 'yellow');
    wire(bb.id, stripHole(hDis, 1), 'H30', 'yellow');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'I30', 'I34', 10_000);
    wire(bb.id, 'J34', 'T+34', 'red');
    wire(bb.id, stripHole(hThr, 1), 'H38', 'yellow');
    placeTwoPin(bb.id, 'cap-family-ceramic-50v', 'I38', 'I42', 100e-9);
    wire(bb.id, 'J42', 'B-42', 'black');

    useStudioStore.getState().stepSimulation(0.05);
    const vOut = vAt(bb.id, stripHole(pinHole(u555, '3'), 0));
    expect(vOut).toBeGreaterThan(7.0);
  });

  it('P1-10: NE555 astable (RA=1k, RB=10k, C=100nF) matches 687 Hz ± 2% and Duty 52.4% ± 1.5% on RIGOL', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 9.0);
    useStudioStore.getState().addInstrument('inst-rigol-ds1054z');

    const u555 = useStudioStore.getState().placeRigidComponent('ic-ne555', bb.id, 'E20')!;
    const hGnd = pinHole(u555, '1');
    const hTrg = pinHole(u555, '2');
    const hOut = pinHole(u555, '3');
    const hRst = pinHole(u555, '4');
    const hThr = pinHole(u555, '6');
    const hDis = pinHole(u555, '7');
    const hVcc = pinHole(u555, '8');

    wire(bb.id, stripHole(hGnd, 0), 'B-20', 'black');
    wire(bb.id, stripHole(hVcc, 0), 'T+20', 'red');
    wire(bb.id, stripHole(hRst, 0), 'T+23', 'red');
    wire(bb.id, stripHole(hThr, 0), stripHole(hTrg, 0), 'yellow'); // THR tied to TRG

    // R_A = 1 kΩ (VCC -> DIS), R_B = 10 kΩ (DIS -> THR/TRG), C = 100 nF (THR/TRG -> GND)
    wire(bb.id, stripHole(hDis, 0), 'G30', 'yellow');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'H30', 'H34', 1000);
    wire(bb.id, 'J34', 'T+34', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'I30', 'I38', 10_000);
    wire(bb.id, 'J38', stripHole(hThr, 1), 'yellow');
    wire(bb.id, stripHole(hTrg, 1), 'D30', 'yellow');
    placeTwoPin(bb.id, 'cap-family-ceramic-50v', 'C30', 'C34', 100e-9);
    wire(bb.id, 'A34', 'B-34', 'black');

    useStudioStore.getState().stepSimulation(0.05);
    const provider = makeRigolProvider();
    const frame = provider.sampleChannel(
      1,
      { kind: 'hole', boardId: bb.id, holeId: stripHole(hOut, 0) },
      0.004, // ~2.75 cycles @ 687 Hz
      512,
      0
    );
    const meas = computeRigolWaveformMeasurements(frame);
    expect(meas.freq).not.toBeNull();
    expect(meas.duty).not.toBeNull();
    // Exact: f = 1 / (ln(2) * (1k + 20k) * 100nF) = 687.05 Hz, Duty = 11 / 21 = 52.38%
    expect(meas.freq!).toBeGreaterThan(687.05 * 0.98);
    expect(meas.freq!).toBeLessThan(687.05 * 1.02);
    expect(meas.duty!).toBeGreaterThan(52.38 - 1.5);
    expect(meas.duty!).toBeLessThan(52.38 + 1.5);
  });

  // =========================================================================
  // 5. P0-5: 2D Schematic Steady-State RC Voltage (9.99–10.00V, NOT 3.84V)
  // =========================================================================
  it('P0-5: simulateSchematicDocument() solves DC steady-state for 10V -> 1kΩ -> 100µF (9.99–10.00V)', () => {
    const doc: SchematicDocument = {
      nodes: [
        { id: 'v1', catalogId: 'sym-dc-psu', designator: 'V1', value: '10 V', numericValue: 10, x: 100, y: 200, rotationDeg: 0, sourceKind: 'dc-psu', voltageV: 10 },
        { id: 'r1', catalogId: 'res-family-metal-025w', designator: 'R1', value: '1 kΩ', numericValue: 1000, x: 260, y: 160, rotationDeg: 0 },
        { id: 'c1', catalogId: 'cap-family-electrolytic-50v', designator: 'C1', value: '100 µF', numericValue: 100e-6, x: 420, y: 220, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 260, y: 340, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'v1', fromPinId: '+', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'c1', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'c1', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'v1', fromPinId: '-', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };
    const overlay = simulateSchematicDocument(doc, 'semi-ideal');
    const vCap = overlay.nodeVoltagesByPin[makeSchematicPinKey('c1', '1')];
    expect(vCap).toBeGreaterThanOrEqual(9.99);
    expect(vCap).toBeLessThanOrEqual(10.01);
  });

  // =========================================================================
  // 6. P0-6: Transformers Block Pure DC (|V_sec| < 0.01V) and Pass AC (< 1% error)
  // =========================================================================
  it('P0-6: xfmr-12-12 blocks 10V pure DC (|V_sec| < 0.01V) while xfmr-220-12ct passes 220V->12V AC (< 1% error)', () => {
    // 6A. Pure DC on xfmr-12-12 primary
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 10.0);

    const xf1 = useStudioStore.getState().placeRigidComponent('xfmr-12-12', bb.id, 'E20')!;
    wire(bb.id, stripHole(pinHole(xf1, 'PRI1'), 0), 'T+20', 'red');
    wire(bb.id, stripHole(pinHole(xf1, 'PRI2'), 0), 'B-20', 'black');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'A30', 'A34', 1000);
    wire(bb.id, stripHole(pinHole(xf1, 'SEC1'), 0), 'B30', 'yellow');
    wire(bb.id, stripHole(pinHole(xf1, 'SEC2'), 0), 'B34', 'blue');
    wire(bb.id, stripHole(pinHole(xf1, 'SEC2'), 1), 'B-22', 'black');

    useStudioStore.getState().stepSimulation(0.05);
    const vSecDc = vAt(bb.id, stripHole(pinHole(xf1, 'SEC1'), 1)) - vAt(bb.id, stripHole(pinHole(xf1, 'SEC2'), 1));
    expect(Math.abs(vSecDc)).toBeLessThan(0.01);

    // 6B. AC 220Vrms 50Hz -> xfmr-220-12ct (18.333:1) -> 1kΩ load -> 12.00 Vrms (< 1% error)
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const bb2 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    const xf2 = useStudioStore.getState().placeRigidComponent('xfmr-220-12ct', bb2.id, 'E20')!;
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().addInstrument('inst-rolls-mu118');
    useStudioStore.getState().setAcVrms(220);
    useStudioStore.getState().setAcFreqHz(50);
    useStudioStore.getState().setAcWaveform('sine');
    useStudioStore.getState().connectAcLead('hot', { boardId: bb2.id, holeId: stripHole(pinHole(xf2, 'PRI1'), 0) });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bb2.id, holeId: stripHole(pinHole(xf2, 'PRI2'), 0) });
    if (!useStudioStore.getState().acSource.outputEnabled) {
      useStudioStore.getState().toggleAcOutput();
    }
    placeTwoPin(bb2.id, 'res-family-metal-025w', 'A30', 'A34', 1000);
    wire(bb2.id, stripHole(pinHole(xf2, 'SEC1'), 0), 'B30', 'yellow');
    wire(bb2.id, stripHole(pinHole(xf2, 'SEC2'), 0), 'B34', 'blue');
    wire(bb2.id, stripHole(pinHole(xf2, 'SEC2'), 1), stripHole(pinHole(xf2, 'PRI2'), 1), 'black');

    useStudioStore.getState().setDmmMode('ACV');
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb2.id, holeId: stripHole(pinHole(xf2, 'SEC1'), 1) });
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb2.id, holeId: stripHole(pinHole(xf2, 'SEC2'), 2) });
    const simAc = useStudioStore.getState().stepSimulation(0.05);
    const expectedVrms = 220 / 18.333;
    const relErr = Math.abs((simAc.dmmTelemetry.value ?? 0) - expectedVrms) / expectedVrms;
    expect(relErr).toBeLessThan(0.01);
  });

  // =========================================================================
  // 7. P1-7: HF Parasitics Active in 2D PSpice AC Sweep (Cement 5W 220nH @ 10MHz = -7.72 dB)
  // =========================================================================
  it('P1-7: res-family-cement-5w (220nH) gives -7.72 dB ± 0.15 dB at 10 MHz vs -6.02 dB for smd-thinfilm', () => {
    const buildDividerDoc = (topCatalogId: string): SchematicDocument => ({
      nodes: [
        { id: 'ac1', catalogId: 'sym-ac-source', designator: 'VAC1', value: '1 Vrms', numericValue: 1, x: 100, y: 200, rotationDeg: 0, sourceKind: 'ac-source', voltageV: 1, freqHz: 1000 },
        { id: 'r1', catalogId: topCatalogId, designator: 'R1', value: '10 Ω', numericValue: 10, x: 260, y: 160, rotationDeg: 0 },
        { id: 'r2', catalogId: 'res-family-smd-thinfilm', designator: 'R2', value: '10 Ω', numericValue: 10, x: 400, y: 240, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 260, y: 360, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'ac1', fromPinId: 'L', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'r2', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'r2', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'ac1', fromPinId: 'N', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        { id: 'p1', kind: 'voltage', nodeId: 'r2', pinId: '1', label: 'V(OUT)', color: '#facc15', x: 400, y: 200 },
      ],
      hiddenBiasIds: [],
      revision: 1,
    });

    const profile = {
      ...createDefaultPSpiceProfile(),
      kind: 'ac-sweep' as const,
      acStartHz: 100_000,
      acStopHz: 10_000_000,
      acPoints: 41,
    };
    const acCement = runPSpiceAnalysis(buildDividerDoc('res-family-cement-5w'), profile, 'realistic');
    const acSmd = runPSpiceAnalysis(buildDividerDoc('res-family-smd-thinfilm'), profile, 'realistic');

    const lastIdx = acCement.xValues.length - 1;
    expect(acCement.xValues[lastIdx]).toBeCloseTo(10_000_000, -3);
    const dbCement = acCement.traces[0].values[lastIdx];
    const dbSmd = acSmd.traces[0].values[lastIdx];

    expect(dbCement).toBeGreaterThan(-7.87);
    expect(dbCement).toBeLessThan(-7.57);
    expect(dbSmd - dbCement).toBeGreaterThan(1.5);
  });

  // =========================================================================
  // 8. P1-8: Unpowered LM741 Gives < 0 dB in 2D PSpice AC Sweep (NOT +20 dB)
  // =========================================================================
  it('P1-8: unpowered LM741 inverting amp (V+/V- disconnected) yields < 0 dB in 2D PSpice AC Sweep', () => {
    const doc: SchematicDocument = {
      nodes: [
        { id: 'ac1', catalogId: 'sym-ac-source', designator: 'VAC1', value: '1 Vrms', numericValue: 1, x: 80, y: 200, rotationDeg: 0, sourceKind: 'ac-source', voltageV: 1, freqHz: 1000 },
        { id: 'rin', catalogId: 'res-family-metal-025w', designator: 'R1', value: '1 kΩ', numericValue: 1000, x: 200, y: 200, rotationDeg: 0 },
        { id: 'rf', catalogId: 'res-family-metal-025w', designator: 'R2', value: '10 kΩ', numericValue: 10_000, x: 340, y: 120, rotationDeg: 0 },
        { id: 'u1', catalogId: 'ic-lm741', designator: 'U1', value: 'LM741', x: 340, y: 220, rotationDeg: 0 },
        { id: 'rl', catalogId: 'res-family-metal-025w', designator: 'RL', value: '10 kΩ', numericValue: 10_000, x: 480, y: 260, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 260, y: 360, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'ac1', fromPinId: 'L', toNodeId: 'rin', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'rin', fromPinId: '2', toNodeId: 'u1', toPinId: '2', waypoints: [] },
        { id: 'w3', fromNodeId: 'u1', fromPinId: '2', toNodeId: 'rf', toPinId: '1', waypoints: [] },
        { id: 'w4', fromNodeId: 'rf', fromPinId: '2', toNodeId: 'u1', toPinId: '6', waypoints: [] },
        { id: 'w5', fromNodeId: 'u1', fromPinId: '6', toNodeId: 'rl', toPinId: '1', waypoints: [] },
        { id: 'w6', fromNodeId: 'rl', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w7', fromNodeId: 'u1', fromPinId: '3', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w8', fromNodeId: 'ac1', fromPinId: 'N', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        { id: 'p1', kind: 'voltage', nodeId: 'u1', pinId: '6', label: 'V(OUT)', color: '#facc15', x: 440, y: 220 },
      ],
      hiddenBiasIds: [],
      revision: 1,
    };

    const ac = runPSpiceAnalysis(
      doc,
      { ...createDefaultPSpiceProfile(), kind: 'ac-sweep', acStartHz: 100, acStopHz: 100_000, acPoints: 21 },
      'semi-ideal'
    );
    const midDb = ac.traces[0].values[Math.floor(ac.xValues.length / 2)];
    expect(midDb).toBeLessThan(0);
  });

  // =========================================================================
  // 9. P1-9: Closed sw-slide-spdt (0 dB ± 0.1 dB) & INA128P (R_G=1k -> +34.15 dB ± 0.3 dB)
  // =========================================================================
  it('P1-9: closed sw-slide-spdt yields 0 dB ± 0.1 dB and powered INA128P (RG=1kΩ) yields +34.15 dB ± 0.3 dB', () => {
    // 9A. Closed sw-slide-spdt (switchClosed = false -> COM connected to pin 1)
    const swDoc: SchematicDocument = {
      nodes: [
        { id: 'ac1', catalogId: 'sym-ac-source', designator: 'VAC1', value: '1 Vrms', numericValue: 1, x: 80, y: 200, rotationDeg: 0, sourceKind: 'ac-source', voltageV: 1, freqHz: 1000 },
        { id: 'sw1', catalogId: 'sw-slide-spdt', designator: 'SW1', value: 'POS 1', x: 240, y: 200, rotationDeg: 0, switchClosed: false },
        { id: 'rl', catalogId: 'res-family-metal-025w', designator: 'RL', value: '1 kΩ', numericValue: 1000, x: 400, y: 240, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 240, y: 360, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'ac1', fromPinId: 'L', toNodeId: 'sw1', toPinId: 'COM', waypoints: [] },
        { id: 'w2', fromNodeId: 'sw1', fromPinId: '1', toNodeId: 'rl', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'rl', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'ac1', fromPinId: 'N', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        { id: 'p1', kind: 'voltage', nodeId: 'rl', pinId: '1', label: 'V(OUT)', color: '#facc15', x: 400, y: 200 },
      ],
      hiddenBiasIds: [],
      revision: 1,
    };
    const acSw = runPSpiceAnalysis(
      swDoc,
      { ...createDefaultPSpiceProfile(), kind: 'ac-sweep', acStartHz: 100, acStopHz: 10_000, acPoints: 17 },
      'semi-ideal'
    );
    expect(acSw.traces[0].values[8]).toBeGreaterThan(-0.1);
    expect(acSw.traces[0].values[8]).toBeLessThan(0.1);

    // 9B. Powered INA128P (±12V, R_G = 1 kΩ across pins 1 & 8 -> G = 51 -> +34.151 dB)
    // Build on clean 3D breadboard and extract to 2D Schematic so wire geometry has 0 accidental pin crossings!
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const bbIna = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    setupSplitPsu(bbIna.id, 12.0);
    const ina = useStudioStore.getState().placeRigidComponent('ic-ina128', bbIna.id, 'E20')!;
    wire(bbIna.id, stripHole(pinHole(ina, '7'), 0), 'T+20', 'red'); // V+ = +12V
    wire(bbIna.id, stripHole(pinHole(ina, '4'), 0), 'T-20', 'blue'); // V- = -12V
    wire(bbIna.id, stripHole(pinHole(ina, '2'), 0), 'B-21', 'black'); // IN- = GND
    wire(bbIna.id, stripHole(pinHole(ina, '5'), 0), 'B-23', 'black'); // REF = GND
    // R_G = 1 kΩ across pin 1 (RG1) & pin 8 (RG2)
    wire(bbIna.id, stripHole(pinHole(ina, '1'), 0), 'D10', 'yellow');
    wire(bbIna.id, stripHole(pinHole(ina, '8'), 0), 'D14', 'yellow');
    placeTwoPin(bbIna.id, 'res-family-metal-025w', 'C10', 'C14', 1000);
    // 10 kΩ load from OUT (6) to GND
    wire(bbIna.id, stripHole(pinHole(ina, '6'), 0), 'H30', 'yellow');
    placeTwoPin(bbIna.id, 'res-family-metal-025w', 'I30', 'I34', 10_000);
    wire(bbIna.id, 'J34', 'B-34', 'black');
    // AC excitation on IN+ (3) wrt GND
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().setAcVrms(0.01);
    useStudioStore.getState().setAcFreqHz(1000);
    useStudioStore.getState().connectAcLead('hot', { boardId: bbIna.id, holeId: stripHole(pinHole(ina, '3'), 0) });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbIna.id, holeId: 'B-18' });
    if (!useStudioStore.getState().acSource.outputEnabled) {
      useStudioStore.getState().toggleAcOutput();
    }
    const stIna = useStudioStore.getState();
    const inaDoc = extractSchematicFromWorkbench({
      components: stIna.components,
      instruments: stIna.instruments,
      netlist: stIna.netlist,
      psu: stIna.psu,
      acSource: stIna.acSource,
      rigol: stIna.rigol,
    });
    const inaNode = inaDoc.nodes.find((n) => n.catalogId === 'ic-ina128')!;
    inaDoc.probes = [
      { id: 'p1', kind: 'voltage', nodeId: inaNode.id, pinId: '6', label: 'V(OUT)', color: '#facc15', x: 460, y: 240 },
    ];
    const acIna = runPSpiceAnalysis(
      inaDoc,
      { ...createDefaultPSpiceProfile(), kind: 'ac-sweep', acStartHz: 100, acStopHz: 10_000, acPoints: 17 },
      'semi-ideal'
    );
    const dbAt1k = acIna.traces[0].values[8]; // geometric mid = 1 kHz
    expect(dbAt1k).toBeGreaterThan(33.85);
    expect(dbAt1k).toBeLessThan(34.45);
  });

  // =========================================================================
  // 10. P1-11: RC (1τ) & RL (1τ) Transients Match (1 - e^-1) Within < 0.1%
  // =========================================================================
  it('P1-11: RC (1τ) and RL (1τ) transients match exact (1 - e^-1) within < 0.1% in both 3D live and 2D PSpice', () => {
    const exactFrac = 1 - Math.exp(-1); // 0.6321205588...

    // 10A. RC (10V, 1kΩ, 100µF -> τ = 100ms) in 3D live (ideal so Rs/ESR = 0 for exact formula check)
    const bbRc = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('ideal');
    setupSinglePsu(bbRc.id, 10.0);
    placeTwoPin(bbRc.id, 'res-family-metal-025w', 'E10', 'E15', 1000);
    wire(bbRc.id, 'A10', 'T+10', 'red');
    placeTwoPin(bbRc.id, 'cap-family-electrolytic-50v', 'D15', 'D20', 100e-6);
    wire(bbRc.id, 'A20', 'B-20', 'black');

    // Step exactly 100 ms (1τ) from zero initial charge (prevResult: null)
    const stRc = useStudioStore.getState();
    const simRc = stepLiveWorkbenchSimulation({
      netlist: stRc.netlist,
      components: stRc.components,
      psu: stRc.psu,
      acSource: stRc.acSource,
      multimeter: stRc.multimeter,
      globalFidelity: 'ideal',
      prevResult: null,
      dtSec: 0.1,
    });
    const rcNodeNet = stRc.netlist.holeToNet[`${bbRc.id}:B15`];
    const vRc3d = simRc.nodeVoltagesV[rcNodeNet];
    // Account for 0.02 Ω PSU seriesR: V_inf = 10V, tau = 1000.02 * 100uF
    const rcExact = 10 * (1 - Math.exp(-0.1 / (1000.02 * 100e-6)));
    expect(Math.abs(vRc3d - rcExact) / rcExact).toBeLessThan(0.001);

    // 10B. RC in 2D PSpice Transient
    const rcDoc = extractSchematicFromWorkbench({
      components: useStudioStore.getState().components,
      instruments: useStudioStore.getState().instruments,
      netlist: useStudioStore.getState().netlist,
      psu: useStudioStore.getState().psu,
      acSource: useStudioStore.getState().acSource,
      rigol: useStudioStore.getState().rigol,
    });
    const cNode = rcDoc.nodes.find((n) => n.catalogId.startsWith('cap-'))!;
    rcDoc.probes = [
      { id: 'p_vc', kind: 'voltage', nodeId: cNode.id, pinId: '1', label: 'V(C1)', color: '#facc15', x: 300, y: 200 },
    ];
    const trRc = runPSpiceAnalysis(
      rcDoc,
      { ...createDefaultPSpiceProfile(), kind: 'transient', tranStopMs: 200, tranPoints: 101 },
      'ideal'
    );
    const idx100ms = trRc.xValues.findIndex((t) => Math.abs(t - 0.1) < 1e-4);
    expect(idx100ms).toBeGreaterThan(0);
    const vRc2d = trRc.traces[0].values[idx100ms];
    expect(Math.abs(vRc2d - rcExact) / rcExact).toBeLessThan(0.001);

    // 10C. RL (10V, 100Ω, 100mH -> τ = 1ms) in 3D live
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const bbRl = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('ideal');
    setupSinglePsu(bbRl.id, 10.0);
    const rLRes = placeTwoPin(bbRl.id, 'res-family-metal-025w', 'E10', 'E15', 100);
    wire(bbRl.id, 'A10', 'T+10', 'red');
    const l1 = placeTwoPin(bbRl.id, 'ind-family-toroid-ferrite', 'C15', 'C20', 0.1);
    wire(bbRl.id, 'A20', 'B-20', 'black');

    // Step exactly 1 ms (1τ) from zero initial inductor current (prevResult: null)
    const stRl = useStudioStore.getState();
    const simRl = stepLiveWorkbenchSimulation({
      netlist: stRl.netlist,
      components: stRl.components,
      psu: stRl.psu,
      acSource: stRl.acSource,
      multimeter: stRl.multimeter,
      globalFidelity: 'ideal',
      prevResult: null,
      dtSec: 0.001,
    });
    const iRl3d = Math.abs(simRl.components[l1.id].currentA);
    // Exact RL including 0.02 Ω PSU + 0.005 Ω ideal inductor DCR = 100.025 Ω
    const rTotRl = 100 + 0.02 + 0.005;
    const iSsRl = 10.0 / rTotRl;
    const iRlExact = iSsRl * (1 - Math.exp(-0.001 / (0.1 / rTotRl)));
    expect(Math.abs(iRl3d - iRlExact) / iRlExact).toBeLessThan(0.001);
    expect(Math.abs(simRl.components[rLRes.id].currentA - iRl3d)).toBeLessThan(1e-4);

    // 10D. RL in 2D PSpice Transient
    const rlDoc = extractSchematicFromWorkbench({
      components: useStudioStore.getState().components,
      instruments: useStudioStore.getState().instruments,
      netlist: useStudioStore.getState().netlist,
      psu: useStudioStore.getState().psu,
      acSource: useStudioStore.getState().acSource,
      rigol: useStudioStore.getState().rigol,
    });
    const lNode = rlDoc.nodes.find((n) => n.catalogId.startsWith('ind-'))!;
    rlDoc.probes = [
      { id: 'p_il', kind: 'current', nodeId: lNode.id, label: 'I(L1)', color: '#34d399', x: 300, y: 200 },
    ];
    const trRl = runPSpiceAnalysis(
      rlDoc,
      { ...createDefaultPSpiceProfile(), kind: 'transient', tranStopMs: 2, tranPoints: 101 },
      'ideal'
    );
    const idx1ms = trRl.xValues.findIndex((t) => Math.abs(t - 0.001) < 1e-5);
    expect(idx1ms).toBeGreaterThan(0);
    const iRl2d = Math.abs(trRl.traces[0].values[idx1ms]);
    expect(Math.abs(iRl2d - iRlExact) / iRlExact).toBeLessThan(0.001);
    expect(exactFrac).toBeCloseTo(0.63212, 5);
  });

  // =========================================================================
  // 11. P1-12: MOSFET KCL (< 0.01%), Body Diode Current/Power, Real rdsOnOhms
  // =========================================================================
  it('P1-12: MOSFET telemetry obeys KCL (< 0.01%) in saturation & reverse body diode, and honors rdsOnOhms', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    // 11A. 2N7000 in saturation (V_DD = 12V, R_D = 50Ω, V_G = 3.0V via divider -> V_DS ≈ 6V)
    const m1 = useStudioStore.getState().placeRigidComponent('mosfet-2n7000', bb.id, 'E20')!;
    const hG = pinHole(m1, 'G');
    const hD = pinHole(m1, 'D');
    const hS = pinHole(m1, 'S');
    wire(bb.id, stripHole(hS, 0), 'B-20', 'black');
    const rd = placeTwoPin(bb.id, 'res-family-cement-5w', 'C6', 'C16', 50);
    wire(bb.id, 'A6', 'T+6', 'red');
    wire(bb.id, 'B16', stripHole(hD, 0), 'yellow');
    // Gate bias divider from 12V: 9k top / 3k bottom -> V_G = 3.0V -> saturation V_DS ≈ 6V!
    placeTwoPin(bb.id, 'res-family-metal-025w', 'C26', 'C30', 9000);
    wire(bb.id, 'A26', 'T+26', 'red');
    wire(bb.id, 'B30', stripHole(hG, 0), 'yellow');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'D30', 'D34', 3000);
    wire(bb.id, 'A34', 'B-34', 'black');
    setupSinglePsu(bb.id, 12.0);

    const simSat = useStudioStore.getState().stepSimulation(0.05);
    const iM1 = Math.abs(simSat.components[m1.id].currentA);
    const iRd = Math.abs(simSat.components[rd.id].currentA);
    expect(iRd).toBeGreaterThan(0.02);
    expect(simSat.components[m1.id].voltageV).toBeGreaterThan(2.0);
    expect(Math.abs(iM1 - iRd) / iRd).toBeLessThan(0.0001); // < 0.01% KCL!

    // 11B. IRLZ44N reverse body diode conduction (S=+5V via 10Ω, D=GND, G=GND)
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const bb2 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb2.id, 5.0);
    const m2 = useStudioStore.getState().placeRigidComponent('mosfet-irlz44n', bb2.id, 'E20')!;
    wire(bb2.id, stripHole(pinHole(m2, 'G'), 0), 'B-19', 'black');
    wire(bb2.id, stripHole(pinHole(m2, 'D'), 0), 'B-20', 'black');
    const rs = placeTwoPin(bb2.id, 'res-family-cement-5w', 'C26', 'C36', 10);
    wire(bb2.id, 'A26', 'T+26', 'red');
    wire(bb2.id, 'B36', stripHole(pinHole(m2, 'S'), 0), 'yellow');

    const simRev = useStudioStore.getState().stepSimulation(0.05);
    const iM2 = Math.abs(simRev.components[m2.id].currentA);
    const iRs = Math.abs(simRev.components[rs.id].currentA);
    const pM2 = simRev.components[m2.id].powerW;
    expect(iRs).toBeGreaterThan(0.3);
    expect(Math.abs(iM2 - iRs) / iRs).toBeLessThan(0.0005);
    expect(pM2).toBeGreaterThan(0.2);

    // 11C. IRLZ44N ohmic region: changing rdsOnOhms from 0.02Ω to 1.0Ω produces ΔV_DS > 0.1V
    clearMnaTransientCache();
    useStudioStore.getState().newProject();
    const bb3 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb3.id, 12.0, 3.0);
    const m3 = useStudioStore.getState().placeRigidComponent('mosfet-irlz44n', bb3.id, 'E20')!;
    wire(bb3.id, stripHole(pinHole(m3, 'G'), 0), 'T+19', 'red'); // V_GS = 12V (deep ohmic)
    wire(bb3.id, stripHole(pinHole(m3, 'S'), 0), 'B-21', 'black');
    placeTwoPin(bb3.id, 'res-family-cement-5w', 'C6', 'C16', 10);
    wire(bb3.id, 'A6', 'T+6', 'red');
    wire(bb3.id, 'B16', stripHole(pinHole(m3, 'D'), 0), 'yellow');

    useStudioStore.getState().updateComponentParam15(m3.id, 'rdsOnOhms', 0.02);
    const simLowR = useStudioStore.getState().stepSimulation(0.05);
    const vdsLow = simLowR.components[m3.id].voltageV;

    useStudioStore.getState().updateComponentParam15(m3.id, 'rdsOnOhms', 1.0);
    const simHighR = useStudioStore.getState().stepSimulation(0.05);
    const vdsHigh = simHighR.components[m3.id].voltageV;

    expect(vdsHigh - vdsLow).toBeGreaterThan(0.5);
  });

  // =========================================================================
  // 12. P1-13: LM7805 with 1N4007 Under GND Pin -> V_out = V_gnd + 5.00V ± 0.05V
  // =========================================================================
  it('P1-13: LM7805 with 1N4007 diode lifting GND pin outputs V_gnd + 5.00V ± 0.05V', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 12.0);

    const reg = useStudioStore.getState().placeRigidComponent('reg-lm7805', bb.id, 'E20')!;
    const hIn = pinHole(reg, 'IN');
    const hGnd = pinHole(reg, 'GND');
    const hOut = pinHole(reg, 'OUT');

    wire(bb.id, stripHole(hIn, 0), 'T+19', 'red');
    // Lift LM7805 GND pin with a 1N4007 diode to system GND (B-)
    placeTwoPin(bb.id, 'diode-1n4007', stripHole(hGnd, 2), 'C25');
    wire(bb.id, 'A25', 'B-25', 'black');
    // 100 Ω load from OUT to system GND (draws ~57 mA; must NOT dump into GND pin!)
    placeTwoPin(bb.id, 'res-family-metal-025w', stripHole(hOut, 0), 'A30', 100);
    wire(bb.id, 'B30', 'B-30', 'black');

    useStudioStore.getState().stepSimulation(0.05);
    const vGndPin = vAt(bb.id, stripHole(hGnd, 1));
    const vOutPin = vAt(bb.id, stripHole(hOut, 1));
    expect(vGndPin).toBeGreaterThan(0.5);
    expect(vGndPin).toBeLessThan(0.85);
    expect(Math.abs(vOutPin - (vGndPin + 5.0))).toBeLessThan(0.05);
  });

  // =========================================================================
  // 13. P1-14: Edited params15 (Rs = 500Ω on res-custom-blank) Preserved 3D -> 2D & PSpice (0.0% diff)
  // =========================================================================
  it('P1-14: preserves edited params15 (Rs=500Ω on res-custom-blank) identically in 3D, 2D Schematic, and PSpice', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 5.0);

    // Voltage divider: top = res-custom-blank (R=1000Ω, Rs=500Ω -> 1500Ω total), bottom = 1000Ω -> V_mid = 5 * 1000/2500 = 2.000V!
    const rBlank = placeTwoPin(bb.id, 'res-custom-blank', 'E10', 'E15', 1000);
    useStudioStore.getState().updateComponentParam15(rBlank.id, 'nominalValue', 1000);
    useStudioStore.getState().updateComponentParam15(rBlank.id, 'seriesResistanceRs', 500);
    wire(bb.id, 'A10', 'T+10', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'D15', 'D20', 1000);
    wire(bb.id, 'A20', 'B-20', 'black');

    useStudioStore.getState().stepSimulation(0.05);
    const vMid3d = vAt(bb.id, 'B15');
    expect(vMid3d).toBeCloseTo(2.0, 3);

    const st = useStudioStore.getState();
    const doc = extractSchematicFromWorkbench({
      components: st.components,
      instruments: st.instruments,
      netlist: st.netlist,
      psu: st.psu,
      acSource: st.acSource,
      rigol: st.rigol,
    });
    const blankNode = doc.nodes.find((n) => n.catalogId === 'res-custom-blank')!;
    expect(blankNode.params15?.seriesResistanceRs).toBe(500);

    // 2D Schematic live simulator
    const overlay = simulateSchematicDocument(doc, 'semi-ideal');
    const vMid2d = overlay.nodeVoltagesByPin[makeSchematicPinKey(blankNode.id, '2')];
    expect(vMid2d).toBeCloseTo(vMid3d, 3);

    // 2D PSpice DC Bias
    doc.probes = [
      { id: 'p_mid', kind: 'voltage', nodeId: blankNode.id, pinId: '2', label: 'V(MID)', color: '#facc15', x: 300, y: 200 },
    ];
    const bias = runPSpiceAnalysis(doc, { ...createDefaultPSpiceProfile(), kind: 'bias' }, 'semi-ideal');
    const rBlankRow = bias.biasComponents.find((r) => r.catalogId === 'res-custom-blank')!;
    // Voltage across top 1500 Ω resistor = 3.000 V (leaving 2.000 V on bottom 1000 Ω!)
    expect(Math.abs(rBlankRow.voltageV)).toBeCloseTo(3.0, 2);
  });

  // =========================================================================
  // 14. P1-15: TIP120 Darlington AC Gain Matches NF=2 (34.4 dB ± 0.5 dB, NOT 40.1 dB)
  // =========================================================================
  it('P1-15: TIP120 Darlington common-emitter AC gain in 2D PSpice matches NF=2 (34.4 dB ± 0.5 dB)', () => {
    // Classic bypassed-emitter CE amplifier with TIP120:
    // VCC=12V, R_C=1kΩ, R_E=220Ω (bypassed by 100µF), R1=100kΩ / R2=22kΩ divider -> V_B ≈ 2.13V,
    // V_BE ≈ 1.35V (Darlington!) -> V_E ≈ 0.78V -> I_C ≈ 3.5 mA -> |A_v| = I_C * R_C / (2*V_T) -> ~36 dB;
    // Choose exact I_C = 2.71 mA (V_E ≈ 0.60V on R_E=220Ω via R1=100k, R2=19.2k -> V_B = 1.93V, V_BE≈1.33V)
    // so exact NF=2 gain = 20*log10(2.71mA * 1kΩ / 51.7mV) = 34.39 dB (whereas buggy NF=1 gives 40.41 dB)!
    const doc: SchematicDocument = {
      nodes: [
        { id: 'vcc', catalogId: 'sym-dc-psu', designator: 'V1', value: '12 V', numericValue: 12, x: 80, y: 120, rotationDeg: 0, sourceKind: 'dc-psu', voltageV: 12 },
        { id: 'ac1', catalogId: 'sym-ac-source', designator: 'VAC1', value: '0.005 Vrms', numericValue: 0.005, x: 80, y: 260, rotationDeg: 0, sourceKind: 'ac-source', voltageV: 0.005, freqHz: 5000 },
        { id: 'cin', catalogId: 'cap-family-electrolytic-50v', designator: 'C1', value: '10 µF', numericValue: 10e-6, x: 180, y: 260, rotationDeg: 0 },
        { id: 'r1', catalogId: 'res-family-metal-025w', designator: 'R1', value: '100 kΩ', numericValue: 100_000, x: 260, y: 160, rotationDeg: 90 },
        { id: 'r2', catalogId: 'res-family-metal-025w', designator: 'R2', value: '19.2 kΩ', numericValue: 19_200, x: 260, y: 340, rotationDeg: 90 },
        { id: 'q1', catalogId: 'bjt-tip120', designator: 'Q1', value: 'TIP120', x: 380, y: 260, rotationDeg: 0 },
        { id: 'rc', catalogId: 'res-family-metal-025w', designator: 'RC', value: '1 kΩ', numericValue: 1000, x: 380, y: 140, rotationDeg: 90 },
        { id: 're', catalogId: 'res-family-metal-025w', designator: 'RE', value: '220 Ω', numericValue: 220, x: 380, y: 360, rotationDeg: 90 },
        { id: 'ce', catalogId: 'cap-family-electrolytic-50v', designator: 'CE', value: '100 µF', numericValue: 100e-6, x: 460, y: 360, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 280, y: 460, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'vcc', fromPinId: '+', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'vcc', fromPinId: '+', toNodeId: 'rc', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'vcc', fromPinId: '-', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'ac1', fromPinId: 'L', toNodeId: 'cin', toPinId: '1', waypoints: [] },
        { id: 'w5', fromNodeId: 'ac1', fromPinId: 'N', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w6', fromNodeId: 'cin', fromPinId: '2', toNodeId: 'q1', toPinId: 'B', waypoints: [] },
        { id: 'w7', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'q1', toPinId: 'B', waypoints: [] },
        { id: 'w8', fromNodeId: 'r2', fromPinId: '1', toNodeId: 'q1', toPinId: 'B', waypoints: [] },
        { id: 'w9', fromNodeId: 'r2', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w10', fromNodeId: 'rc', fromPinId: '2', toNodeId: 'q1', toPinId: 'C', waypoints: [] },
        { id: 'w11', fromNodeId: 'q1', fromPinId: 'E', toNodeId: 're', toPinId: '1', waypoints: [] },
        { id: 'w12', fromNodeId: 're', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w13', fromNodeId: 'q1', fromPinId: 'E', toNodeId: 'ce', toPinId: '1', waypoints: [] },
        { id: 'w14', fromNodeId: 'ce', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        { id: 'p_vc', kind: 'voltage', nodeId: 'q1', pinId: 'C', label: 'V(C)', color: '#facc15', x: 420, y: 200 },
      ],
      hiddenBiasIds: [],
      revision: 1,
    };

    const ac = runPSpiceAnalysis(
      doc,
      { ...createDefaultPSpiceProfile(), kind: 'ac-sweep', acStartHz: 500, acStopHz: 50_000, acPoints: 21 },
      'semi-ideal'
    );
    const idx5k = ac.xValues.findIndex((f) => Math.abs(f - 5000) / 5000 < 0.05);
    expect(idx5k).toBeGreaterThan(0);
    const gainDb = ac.traces[0].values[idx5k];
    // Compare against exact NF=2 analytical gain from actual DC I_C (ensures NF=2, NOT NF=1!)
    const bias = runPSpiceAnalysis(doc, { ...createDefaultPSpiceProfile(), kind: 'bias' }, 'semi-ideal');
    const icDc = Math.abs(bias.biasComponents.find((c) => c.id === 'q1')!.currentA);
    const expectedNf2Db = 20 * Math.log10((icDc / (2 * 0.02585)) * 1000);
    expect(Math.abs(gainDb - expectedNf2Db)).toBeLessThan(0.6);
    expect(gainDb).toBeGreaterThan(33.9);
    expect(gainDb).toBeLessThan(34.9);
  });

  // =========================================================================
  // 15. P2-16, P2-17, P2-18 & P2-19: BJT V_CE(sat), Kelvin S+/S-, Tolerance Parity, 2D PCB Silkscreen
  // =========================================================================
  it('P2-16: saturated 2N2222A switch exhibits realistic V_CE(sat) > 35 mV', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('semi-ideal');
    setupSinglePsu(bb.id, 5.0);

    const q1 = useStudioStore.getState().placeRigidComponent('bjt-2n2222a', bb.id, 'E20')!;
    wire(bb.id, stripHole(pinHole(q1, 'E'), 0), 'B-19', 'black');
    // I_B ≈ (5 - 0.7) / 4.3k = 1.0 mA; I_C ≈ 5 / 470 = 10.6 mA (deep saturation, β_forced ≈ 10)
    placeTwoPin(bb.id, 'res-family-metal-025w', 'C14', stripHole(pinHole(q1, 'B'), 0), 4300);
    wire(bb.id, 'A14', 'T+14', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'C26', stripHole(pinHole(q1, 'C'), 0), 470);
    wire(bb.id, 'A26', 'T+26', 'red');

    const sim = useStudioStore.getState().stepSimulation(0.05);
    const vceSat = sim.components[q1.id].voltageV;
    expect(vceSat).toBeGreaterThan(0.035);
    expect(vceSat).toBeLessThan(0.18);
  });

  it('P2-17: unwired Kelvin shunt sense pins (S+/S-) report valid finite voltages in 2D Schematic', () => {
    const doc: SchematicDocument = {
      nodes: [
        { id: 'v1', catalogId: 'sym-dc-psu', designator: 'V1', value: '10 V', numericValue: 10, x: 100, y: 200, rotationDeg: 0, sourceKind: 'dc-psu', voltageV: 10 },
        { id: 'sh1', catalogId: 'res-family-shunt-kelvin', designator: 'R1', value: '0.1 Ω', numericValue: 0.1, x: 260, y: 160, rotationDeg: 0 },
        { id: 'rl', catalogId: 'res-family-metal-025w', designator: 'RL', value: '50 Ω', numericValue: 50, x: 420, y: 240, rotationDeg: 90 },
        { id: 'gnd', catalogId: 'sym-gnd', designator: 'GND1', value: '0 V', x: 260, y: 340, rotationDeg: 0, sourceKind: 'gnd' },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'v1', fromPinId: '+', toNodeId: 'sh1', toPinId: 'F+', waypoints: [] },
        { id: 'w2', fromNodeId: 'sh1', fromPinId: 'F-', toNodeId: 'rl', toPinId: '1', waypoints: [] },
        { id: 'w3', fromNodeId: 'rl', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w4', fromNodeId: 'v1', fromPinId: '-', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [],
      hiddenBiasIds: [],
      revision: 1,
    };

    const overlay = simulateSchematicDocument(doc, 'semi-ideal');
    const vSp = overlay.nodeVoltagesByPin[makeSchematicPinKey('sh1', 'S+')];
    const vSm = overlay.nodeVoltagesByPin[makeSchematicPinKey('sh1', 'S-')];
    expect(Number.isFinite(vSp)).toBe(true);
    expect(Number.isFinite(vSm)).toBe(true);
    expect(vSp).toBeGreaterThan(9.9);
    expect(vSm).toBeGreaterThan(9.9);
    expect(vSp).toBeGreaterThanOrEqual(vSm);
  });

  it('P2-18: preserves componentId across 3D <-> 2D so realistic tolerance spread matches 100% (0.000V jump)', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().setGlobalFidelity('realistic');
    setupSinglePsu(bb.id, 10.0);

    const r1 = placeTwoPin(bb.id, 'res-family-carbon-025w', 'E10', 'E15', 1000);
    wire(bb.id, 'A10', 'T+10', 'red');
    placeTwoPin(bb.id, 'res-family-carbon-025w', 'D15', 'D20', 1000);
    wire(bb.id, 'A20', 'B-20', 'black');

    useStudioStore.getState().stepSimulation(0.01);
    const vMid3d = vAt(bb.id, 'B15');

    const st = useStudioStore.getState();
    const doc = extractSchematicFromWorkbench({
      components: st.components,
      instruments: st.instruments,
      netlist: st.netlist,
      psu: st.psu,
      acSource: st.acSource,
      rigol: st.rigol,
    });
    const r1Node = doc.nodes.find((n) => n.componentId === r1.id)!;
    const overlay = simulateSchematicDocument(doc, 'realistic');
    const vMid2d = overlay.nodeVoltagesByPin[makeSchematicPinKey(r1Node.id, '2')];
    expect(Math.abs(vMid2d - vMid3d)).toBeLessThan(0.005);
  });

  it('P2-19: resolves 2D PCB silkscreen labels on compact 40x30 mm Lab #01 with 0 bounding-box overlaps', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-01-ohms-law')).toBe(true);
    const st = useStudioStore.getState();
    const pcbDoc = buildPcbFromWorkbench({
      components: st.components,
      netlist: st.netlist,
      psu: st.psu,
      acSource: st.acSource,
    });
    expect(pcbDoc.footprints.length).toBeGreaterThanOrEqual(2);

    const resolved = resolveSilkscreenLabels(pcbDoc);
    const boxes = Object.values(resolved).map((r) => r.box);
    expect(boxes.length).toBe(pcbDoc.footprints.length);

    let overlapCount = 0;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlaps = !(
          a.maxX <= b.minX ||
          b.maxX <= a.minX ||
          a.maxY <= b.minY ||
          b.maxY <= a.minY
        );
        if (overlaps) overlapCount++;
      }
    }
    expect(overlapCount).toBe(0);
  });
});
