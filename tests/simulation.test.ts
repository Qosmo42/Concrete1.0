import { describe, it, expect, beforeEach } from 'vitest';
import {
  AMBIENT_TEMP_C,
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
  defaultMnaEngine,
  DEVICE_CATALOG,
  flirIronbowHex,
  getDefaultParams15,
  isPolarizedElectrolyticCatalogId,
  isWorkbenchCircuitDynamic,
  PARAM15_FIELDS,
  RIGOL_MEASUREMENT_CATALOG,
  stepComponentThermalAndBurnout,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

describe('Phase 2 Simulation — 15 Factors, 3-Level Fidelity, Live MNA, Shorts, Burnout & RIGOL Feed', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('provides valid calibrated 15-factor engineering parameters on all 59 catalog devices', () => {
    expect(DEVICE_CATALOG.length).toBeGreaterThanOrEqual(45);
    expect(PARAM15_FIELDS.length).toBeGreaterThanOrEqual(15);

    for (const dev of DEVICE_CATALOG) {
      if (dev.placementMode === 'scene-object') continue;
      const p = dev.defaultParams15;
      expect(p, `${dev.id} missing defaultParams15`).toBeDefined();
      expect(Number.isFinite(p.nominalValue)).toBe(true);
      expect(p.tolerancePercent).toBeGreaterThanOrEqual(0);
      expect(p.seriesResistanceRs).toBeGreaterThanOrEqual(0);
      expect(p.parallelLeakageR).toBeGreaterThan(0);
      expect(p.maxVoltageV).toBeGreaterThan(0);
      expect(p.maxCurrentA).toBeGreaterThan(0);
      expect(p.parasiticCapF).toBeGreaterThanOrEqual(0);
      expect(p.leadInductanceH).toBeGreaterThanOrEqual(0);
      expect(p.ratedPowerW).toBeGreaterThan(0);
      expect(p.thermalResistanceCPerW).toBeGreaterThan(0);
      expect(p.thermalCapacitanceJPerC).toBeGreaterThan(0);
      expect(p.maxTempC).toBeGreaterThan(AMBIENT_TEMP_C);
    }
  });

  it('solves Ohm law & voltage divider accurately via MNA and distinguishes Ideal vs Real datasheet parts', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // 1) IDEAL datasheet parts: 10V -> R1 (RES-1K-IDEAL) -> mid -> R2 (RES-1K-IDEAL) -> GND
    store.startPlacingDevice('res-1k-ideal');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const r1Ideal = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E20' })!;
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D20' });
    const r2Ideal = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D30' })!;

    store.setPsuVoltage(1, 10.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A30' });
    store.togglePsuOutput();

    const idealRes = store.stepSimulation(0.05);
    expect(idealRes.converged).toBe(true);
    expect(idealRes.psuTelemetry.ch1Mode).toBe('CV');
    expect(idealRes.psuTelemetry.ch1ActualV).toBeCloseTo(10.0, 1);
    expect(idealRes.psuTelemetry.ch1ActualA).toBeCloseTo(0.005, 4);
    expect(idealRes.components[r1Ideal.id].voltageV).toBeCloseTo(5.0, 2);
    expect(idealRes.components[r2Ideal.id].voltageV).toBeCloseTo(5.0, 2);
    expect(idealRes.components[r1Ideal.id].tempC).toBe(AMBIENT_TEMP_C);

    // 2) REAL datasheet parts: deterministic 5% tolerance offsets real voltage divider distinctly from exact 5.000V
    store.newProject();
    const s2 = useStudioStore.getState();
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');
    s2.startPlacingDevice('res-1k');
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'E10' });
    const r1Real = s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'E20' })!;
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'D20' });
    s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'D30' })!;

    s2.setPsuVoltage(1, 10.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'A10' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'A30' });
    s2.togglePsuOutput();

    const realRes1 = s2.stepSimulation(0.05);
    const realRes2 = s2.stepSimulation(0.05);
    expect(realRes1.components[r1Real.id].currentA).toBeCloseTo(realRes2.components[r1Real.id].currentA, 4);
    // Real ±5% tolerance shifts operating point measurably away from exact 5.000V / 5.000mA ideal point
    const shiftedV = Math.abs(realRes1.components[r1Real.id].voltageV - 5.0);
    const shiftedI = Math.abs(realRes1.components[r1Real.id].currentA - 0.005);
    expect(shiftedV > 0.001 || shiftedI > 0.00002).toBe(true);
  });

  it('MANDATORY REGRESSION: 30V across real 1kΩ (1/4W) resistor heats >100°C and burns out -> 0A, while RES-1K-IDEAL stays 25°C & 30mA', () => {
    // 1) Real 1/4W 1kΩ resistor on MB-102 powered by 30V MATRIX PSU CH1
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const rReal = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' })!;

    store.setPsuVoltage(1, 30.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A16' });
    store.togglePsuOutput();

    let maxTempObserved = AMBIENT_TEMP_C;
    let burnedTick = -1;
    // Step 40 × 0.1s = 4.0 seconds
    for (let i = 0; i < 40; i++) {
      const stepRes = store.stepSimulation(0.1);
      const tel = stepRes.components[rReal.id];
      if (tel.tempC > maxTempObserved) maxTempObserved = tel.tempC;
      if (tel.burnedOut && burnedTick === -1) burnedTick = i;
    }

    expect(maxTempObserved).toBeGreaterThan(100);
    expect(burnedTick).toBeGreaterThanOrEqual(0);
    expect(burnedTick).toBeLessThan(35); // Burns cleanly within < 3.5 seconds!
    expect(useStudioStore.getState().components.find((c) => c.id === rReal.id)?.burnedOut).toBe(true);

    // After burnout, current MUST be 0 A (true open circuit!)
    const postBurn = store.stepSimulation(0.1);
    expect(postBurn.components[rReal.id].burnedOut).toBe(true);
    expect(postBurn.components[rReal.id].currentA).toBe(0);
    expect(postBurn.psuTelemetry.ch1ActualA).toBeLessThan(0.0005);

    // 2) Same 30V across Ideal RES-1K-IDEAL -> stays 25°C, NEVER burns out, exact 30 mA!
    store.newProject();
    const s2 = useStudioStore.getState();
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');

    s2.startPlacingDevice('res-1k-ideal');
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'E10' });
    const rIdeal = s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'E16' })!;

    s2.setPsuVoltage(1, 30.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'A10' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'A16' });
    s2.togglePsuOutput();

    let lastIdealRes = s2.stepSimulation(0.1);
    for (let i = 0; i < 40; i++) {
      lastIdealRes = s2.stepSimulation(0.1);
    }
    expect(lastIdealRes.components[rIdeal.id].tempC).toBe(AMBIENT_TEMP_C);
    expect(lastIdealRes.components[rIdeal.id].burnedOut).toBe(false);
    expect(lastIdealRes.components[rIdeal.id].currentA).toBeCloseTo(0.03, 3);
  });

  it('powers a 5mm Red LED + 220Ω series resistor safely with glowing brightness and live PSU mA', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // PSU 5V -> R1 (220Ω, E10->E16) -> LED1 (Red, D16 anode -> D20 cathode) -> GND
    store.startPlacingDevice('res-220');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const r1 = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' })!;

    store.startPlacingDevice('led-red');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    const led = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D20' })!;

    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 0.5);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A20' });
    store.togglePsuOutput();

    const res = store.stepSimulation(0.1);
    expect(res.psuTelemetry.ch1Mode).toBe('CV');
    // Expected current ~ (5 - 1.9) / (220 + 12) ≈ 13.3 mA
    expect(res.components[led.id].currentA).toBeGreaterThan(0.008);
    expect(res.components[led.id].currentA).toBeLessThan(0.022);
    expect(res.components[led.id].ledBrightness).toBeGreaterThan(0.6);
    expect(res.components[led.id].burnedOut).toBe(false);
    expect(res.components[r1.id].burnedOut).toBe(false);
  });

  it('triggers real DC PSU CC/SHORT voltage collapse when outputs are shorted across low resistance', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // Direct jumper wire short between A10 and A20
    store.addWire({
      start: { boardId: bb.id, holeId: 'E10' },
      end: { boardId: bb.id, holeId: 'E20' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });

    store.setPsuVoltage(1, 12.0);
    store.setPsuCurrentLimit(1, 1.5);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A20' });
    store.togglePsuOutput();

    const res = store.stepSimulation(0.05);
    expect(res.psuTelemetry.ch1Mode).toBe('SHORT');
    expect(res.psuTelemetry.shortActive).toBe(true);
    expect(res.psuTelemetry.ch1ActualV).toBeLessThan(0.5);
    expect(res.psuTelemetry.ch1ActualA).toBeCloseTo(1.5, 2);
    expect(res.activePowerShorts.length).toBeGreaterThan(0);
    expect(res.activePowerShorts[0].sourceKind).toBe('psu-ch1');
  });

  it('burns out an unprotected LED on 12V -> becomes TRUE 0A open-circuit -> restores on repairComponent', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // Connect 12V directly across Red LED (no current-limiting resistor!)
    store.startPlacingDevice('led-red');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const led = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E15' })!;

    store.setPsuVoltage(1, 12.0);
    store.setPsuCurrentLimit(1, 2.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A15' });
    store.togglePsuOutput();

    const burnStep = store.stepSimulation(0.1);
    expect(burnStep.components[led.id].burnedOut).toBe(true);
    expect(burnStep.newlyBurnedIds).toContain(led.id);
    expect(useStudioStore.getState().components[0].burnedOut).toBe(true);
    expect(useStudioStore.getState().lastBurnoutEvent?.componentId).toBe(led.id);

    // Next step: burned LED MUST stamp as a TRUE open-circuit (0 A current, 0 brightness!)
    const afterBurn = store.stepSimulation(0.1);
    expect(afterBurn.components[led.id].burnedOut).toBe(true);
    expect(afterBurn.components[led.id].currentA).toBe(0);
    expect(afterBurn.components[led.id].ledBrightness).toBe(0);
    expect(afterBurn.psuTelemetry.ch1ActualA).toBeLessThan(0.001);

    // Lower voltage to safe 2.0V and repair -> resumes normal operation!
    store.setPsuVoltage(1, 2.0);
    store.repairComponent(led.id);
    expect(useStudioStore.getState().components[0].burnedOut).toBe(false);
    const repaired = store.stepSimulation(0.1);
    expect(repaired.components[led.id].burnedOut).toBe(false);
    expect(repaired.components[led.id].currentA).toBeGreaterThan(0.001);
  });

  it('blows a 500 mA glass fuse on 2A overload and triggers reverse-polarity burnout on electrolytic cap', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // 1. Fuse (500 mA) in series with 10Ω resistor across 12V -> ~1.2A > 0.5A -> fuse blows!
    store.startPlacingDevice('fuse-500ma');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const fuse = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' })!;

    store.startPlacingDevice('res-10');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D22' })!;

    store.setPsuVoltage(1, 12.0);
    store.setPsuCurrentLimit(1, 3.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A22' });
    store.togglePsuOutput();

    const step1 = store.stepSimulation(0.05);
    expect(step1.components[fuse.id].burnedOut).toBe(true);
    expect(step1.components[fuse.id].burnReason).toBe('fuse_blown');

    // Next step: circuit is completely open (0 A)
    const step2 = store.stepSimulation(0.05);
    expect(step2.psuTelemetry.ch1ActualA).toBeLessThan(0.001);

    // 2. Electrolytic capacitor reverse polarity thermal unit check
    const revOut = stepComponentThermalAndBurnout({
      catalogId: 'cap-elec-100u',
      prevTempC: 25,
      alreadyBurnedOut: false,
      prevBurnReason: null,
      voltageV: -5.0, // Reverse biased!
      currentA: 0.02,
      powerW: 0.1,
      params15: getDefaultParams15('cap-elec-100u'),
      dtSec: 0.1,
    });
    expect(revOut.burnedOut).toBe(true);
    expect(revOut.burnReason).toBe('reverse_polarity');

    // Verify FLIR Ironbow colormap spans cool blue -> hot yellow-white
    expect(flirIronbowHex(25)).toMatch(/^#[0-9a-f]{6}$/);
    expect(flirIronbowHex(25)).not.toBe(flirIronbowHex(160));
  });

  it('simulates AC Source + Step-Down Transformer + 1N4007 Rectifier and feeds TRUE waveform to RIGOL DS1054Z', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-aps-500x');
    store.addInstrument('inst-rigol-ds1054z');

    // Place 18.33:1 Step-Down Transformer straddling center trench at col 20
    // Final manifest orientation: PRI1=F19, PRI2=F21 | SEC1=E19, CT=E20, SEC2=E21
    const xfmr = store.placeRigidComponent('xfmr-220-12ct', bb.id, 'E20', 0)!;
    expect(xfmr).not.toBeNull();

    // Place 1N4007 Rectifier Diode from SEC1 (D19) to Load node (D26)
    store.startPlacingDevice('diode-1n4007');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D19' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D26' })!;

    // Place 1kΩ load resistor from C26 to SEC2 (C21)
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'C26' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'C21' })!;

    // Connect APS-500X 220Vrms 50Hz AC to PRI1 (J19) and PRI2 (J21)
    store.setAcVrms(220);
    store.setAcFreqHz(50);
    store.setAcWaveform('sine');
    store.connectAcLead('hot', { boardId: bb.id, holeId: 'J19' });
    store.connectAcLead('neutral', { boardId: bb.id, holeId: 'J21' });
    store.toggleAcOutput();

    // Tie SEC2 (A21) to neutral/ground reference (G21) for single-ended oscilloscope probing
    store.addWire({
      start: { boardId: bb.id, holeId: 'A21' },
      end: { boardId: bb.id, holeId: 'G21' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });

    const sim = store.stepSimulation(0.05);
    expect(sim.acTelemetry.active).toBe(true);
    expect(sim.acTelemetry.ocpShort).toBe(false);

    // Feed live simulation into RIGOL DS1054Z SignalSourceProvider
    const provider = createSimulationSignalProvider({
      getSimResult: () => useStudioStore.getState().simResult,
      getNetlist: () => useStudioStore.getState().netlist,
      getFidelity: () => useStudioStore.getState().globalFidelity,
    });

    // CH1 probing transformer secondary SEC1 (B19): ~12 Vrms -> ~34 Vpp 50 Hz sine!
    const secFrame = provider.sampleChannel(
      1,
      { kind: 'hole', boardId: bb.id, holeId: 'B19' },
      0.04, // 2 full 50Hz cycles
      256,
      0
    );
    expect(secFrame.connected).toBe(true);
    expect(secFrame.vpp).toBeGreaterThan(25);
    expect(secFrame.vpp).toBeLessThan(40);
    expect(secFrame.frequencyHz).toBeCloseTo(50, 0);

    // CH2 probing rectified output after 1N4007 (B26): positive half-wave only (vmin ≈ 0V, vmax ≈ +15..16V)!
    const rectFrame = provider.sampleChannel(
      2,
      { kind: 'hole', boardId: bb.id, holeId: 'B26' },
      0.04,
      256,
      0
    );
    expect(rectFrame.connected).toBe(true);
    expect(rectFrame.vmax).toBeGreaterThan(12);
    expect(rectFrame.vmin).toBeGreaterThan(-0.5); // Negative half clipped by 1N4007!

    // CH3 disconnected -> flat 0V thermal noise floor (NO fake waveform!)
    const openFrame = provider.sampleChannel(3, null, 0.04, 128, 0);
    expect(openFrame.connected).toBe(false);
    expect(openFrame.vpp).toBeLessThan(0.01);
  });

  it('converges LM741 Op-Amp non-inverting amplifier & measures resistance on ROLLS MU118 DMM', async () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-rolls-mu118');

    // Test direct ISimulationEngine.solveDC on LM741 unity-gain buffer (IN+ = 3.0V, OUT wired to IN-)
    const u1 = store.placeRigidComponent('ic-lm741', bb.id, 'E20', 0)!;
    expect(u1).not.toBeNull();
    // LM741 pins: 2=IN-(E21), 3=IN+(E22), 6=OUT(F22)
    // Wire OUT (F22) back to IN- (E21)
    store.addWire({
      start: { boardId: bb.id, holeId: 'G22' },
      end: { boardId: bb.id, holeId: 'D21' },
      style: 'arched',
      color: 'yellow',
      waypoints: [],
    });

    const netlist = useStudioStore.getState().netlist;
    const inPlusNet = netlist.holeToNet[`${bb.id}:E22`];
    const outNet = netlist.holeToNet[`${bb.id}:F22`];

    const dcSol = await defaultMnaEngine.solveDC(netlist.canonical, {
      fidelity: 'ideal',
      voltageSources: [{ id: 'vin', posNet: inPlusNet, negNet: 'REF_GND', dcV: 3.0 }],
    });
    expect(dcSol.converged).toBe(true);
    expect(dcSol.nodeVoltagesV[outNet]).toBeCloseTo(3.0, 1);

    // Measure a real ±1% 4.7k resistor with ROLLS MU118 in OHM mode (must read within real ±1.5% tolerance!)
    store.startPlacingDevice('res-4k7');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E40' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E46' });

    store.setDmmMode('OHM');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A40' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A46' });

    const dmmStep = store.stepSimulation(0.05);
    expect(dmmStep.dmmTelemetry.value).toBeGreaterThan(4630);
    expect(dmmStep.dmmTelemetry.value).toBeLessThan(4770);
    expect(dmmStep.dmmTelemetry.overload).toBe(false);
  });

  it('supports interactive potentiometer wiper, tactile switch toggle & .vclab v1.1 round-trip', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // Place 10k pot (1=E19, W=E20, 3=E21) across 10V PSU
    const pot = store.placeRigidComponent('pot-10k', bb.id, 'E20', 0)!;
    store.setPsuVoltage(1, 10.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A19' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A21' });
    store.togglePsuOutput();
    store.setGlobalFidelity('ideal');

    // Wiper at 0.25 -> V(W) = 10 * (1 - 0.25) = 7.5V
    store.setPotentiometerWiper(pot.id, 0.25);
    const r1 = store.stepSimulation(0.05);
    const wNet = useStudioStore.getState().netlist.holeToNet[`${bb.id}:E20`];
    expect(r1.nodeVoltagesV[wNet]).toBeCloseTo(7.5, 1);

    // Wiper at 0.80 -> V(W) = 10 * (1 - 0.80) = 2.0V
    store.setPotentiometerWiper(pot.id, 0.8);
    const r2 = store.stepSimulation(0.05);
    expect(r2.nodeVoltagesV[wNet]).toBeCloseTo(2.0, 1);

    // Place tactile switch straddling trench at col 35 (1A=E34, 1B=F34, 2A=E36, 2B=F36) & verify OPEN -> CLOSED toggle
    const sw = store.placeRigidComponent('sw-tactile', bb.id, 'E35', 0)!;
    expect(sw).not.toBeNull();
    expect(sw.pins.map((p) => `${p.pinId}:${p.holeId}`)).toEqual(['1A:E34', '1B:F34', '2A:E36', '2B:F36']);
    expect(useStudioStore.getState().netlist.shortedComponentIds).not.toContain(sw.id);
    expect(useStudioStore.getState().components.find((c) => c.id === sw.id)?.params15?.switchClosed).toBe(false);
    store.toggleSwitchState(sw.id);
    expect(useStudioStore.getState().components.find((c) => c.id === sw.id)?.params15?.switchClosed).toBe(true);

    // Edit a 15-factor parameter & round-trip through .vclab v1.1
    store.updateComponentParam15(pot.id, 'maxTempC', 135);
    store.setComponentFidelityOverride(pot.id, 'realistic');
    const exported = store.exportVclabProject();
    expect(exported.version).toBe('1.1.0');
    expect(exported.breadboard3d.psu.ch1V).toBe(10);

    store.newProject();
    store.loadVclabProject(exported);
    const restored = useStudioStore.getState();
    const restoredPot = restored.components.find((c) => c.id === pot.id)!;
    expect(restoredPot.params15?.maxTempC).toBe(135);
    expect(restoredPot.fidelityOverride).toBe('realistic');
    expect(restored.psu.ch1V).toBe(10);
  });

  it('preserves store referential stability during steady-state stepSimulation ticks so autoSave flushes cleanly', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // Powered LED + 220Ω resistor reaches thermal equilibrium after warm-up ticks
    store.startPlacingDevice('res-220');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' });
    store.startPlacingDevice('led-red');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D20' });

    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A20' });
    store.togglePsuOutput();

    // Reach thermal steady state (~30s simulated)
    for (let i = 0; i < 40; i++) {
      store.stepSimulation(1.0);
    }

    const before = useStudioStore.getState();
    store.stepSimulation(0.06);
    const after = useStudioStore.getState();

    // Zero spurious object churn -> App.tsx debounced autoSave is NOT reset at 16 Hz!
    expect(after.components).toBe(before.components);
    expect(after.psu).toBe(before.psu);
    expect(after.acSource).toBe(before.acSource);
    expect(after.multimeter).toBe(before.multimeter);
  });

  it('supports showViOverlay, RIGOL screen preset & configurable 15-metric RIGOL measurements (max 6)', () => {
    const store = useStudioStore.getState();
    expect(RIGOL_MEASUREMENT_CATALOG).toHaveLength(15);
    expect(store.showViOverlay).toBe(false);
    store.toggleShowViOverlay();
    expect(useStudioStore.getState().showViOverlay).toBe(true);

    // Toggle RIGOL measurements up to 6 max cap
    store.setRigolMeasurements(['vpp', 'vrms', 'freq', 'duty', 'period', 'vtop']);
    expect(useStudioStore.getState().rigol.selectedMeasurements).toEqual([
      'vpp',
      'vrms',
      'freq',
      'duty',
      'period',
      'vtop',
    ]);
    // Adding a 7th shifts oldest out to preserve max 6
    store.toggleRigolMeasurement('rise');
    expect(useStudioStore.getState().rigol.selectedMeasurements).toHaveLength(6);
    expect(useStudioStore.getState().rigol.selectedMeasurements).toContain('rise');
    // Removing one reduces count to 5
    store.toggleRigolMeasurement('rise');
    expect(useStudioStore.getState().rigol.selectedMeasurements).toHaveLength(5);

    // Compute all 15 metrics on 1 kHz 3Vpp CAL square wave
    const provider = createSimulationSignalProvider({
      getSimResult: () => useStudioStore.getState().simResult,
      getNetlist: () => useStudioStore.getState().netlist,
      getFidelity: () => useStudioStore.getState().globalFidelity,
    });
    const calFrame = provider.sampleChannel(1, { kind: 'cal-lug', instrumentId: 'osc1' }, 0.004, 1024, 0);
    const m = computeRigolWaveformMeasurements(calFrame);
    expect(m.vpp!).toBeGreaterThan(2.8);
    expect(m.vmax!).toBeGreaterThan(2.9);
    expect(m.vmin!).toBeLessThan(0.2);
    expect(m.vtop!).toBeGreaterThan(2.9);
    expect(m.vbase!).toBeLessThan(0.15);
    expect(m.vavg!).toBeCloseTo(1.5, 0);
    expect(m.vrms!).toBeGreaterThan(1.8);
    expect(m.freq!).toBeCloseTo(1000, -1);
    expect(m.period!).toBeCloseTo(0.001, 4);
    expect(m.duty!).toBeCloseTo(50, 0);
    expect(m.negDuty!).toBeCloseTo(50, 0);
    expect(m.posWidth!).toBeCloseTo(0.0005, 4);
    expect(m.rise).not.toBeNull();
    expect(m.fall).not.toBeNull();
  });

  it('Phase 16 ROLLS MU118 all 9 modes (OFF/DCV/ACV/mV/HZ/DCA/DIODE/CONT/OHM + Hold/Rel/MinMax/Range/Backlight) & RIGOL resetRigolDefaults + menus', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-rolls-mu118');
    store.addInstrument('inst-rigol-ds1054z');
    store.addInstrument('inst-matrix-psu');
    store.addInstrument('inst-aps-500x');

    // 1. Place a 1N4007 silicon diode across E10 (A) -> E15 (K) and verify DIODE mode forward Vf (~0.5–0.75 V) vs reverse OL!
    store.startPlacingDevice('diode-1n4007');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E15' });

    store.setDmmMode('DIODE');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A10' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A15' });
    let res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.overload).toBe(false);
    expect(res.dmmTelemetry.value!).toBeGreaterThan(0.45);
    expect(res.dmmTelemetry.value!).toBeLessThan(0.85);

    // Reverse probes on diode -> OL!
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A15' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A10' });
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.overload).toBe(true);
    expect(res.dmmTelemetry.formatted).toBe('OL');

    // 2. Continuity beep (< 50 Ω) on same node + OFF mode + stepDmmMode
    store.setDmmMode('CONT');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A10' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'B10' });
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.continuityBeep).toBe(true);

    store.setDmmMode('OFF');
    expect(useStudioStore.getState().multimeter.power).toBe(false);
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.formatted).toBe('OFF');
    store.stepDmmMode(1);
    expect(useStudioStore.getState().multimeter.mode).toBe('DCV');
    expect(useStudioStore.getState().multimeter.power).toBe(true);

    // 3. mV high-precision mode + REL Δ + HOLD + MIN/MAX + RANGE + BACKLIGHT on a 100 Ω / 1 kΩ divider (~0.454 V = 454 mV)
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E25' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E30' });
    store.startPlacingDevice('res-100');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D30' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D35' });
    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A25' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A35' });
    store.togglePsuOutput();

    store.setDmmMode('mV');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'A30' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'B35' });
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.unit).toBe('mV');
    expect(res.dmmTelemetry.value!).toBeGreaterThan(400);
    expect(res.dmmTelemetry.value!).toBeLessThan(510);

    // REL Δ zeroes out the reference reading
    store.toggleDmmRel();
    expect(useStudioStore.getState().multimeter.relActive).toBe(true);
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(Math.abs(res.dmmTelemetry.value!)).toBeLessThan(1.0);
    store.toggleDmmRel();

    // HOLD latches display even when PSU turns off
    store.toggleDmmHold();
    const heldFmt = useStudioStore.getState().multimeter.heldDisplay;
    expect(heldFmt).toBeTruthy();
    store.togglePsuOutput();
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().multimeter.liveFormatted).toBe(heldFmt);
    store.toggleDmmHold();
    store.togglePsuOutput();

    // MIN/MAX, RANGE, BACKLIGHT toggles
    store.cycleDmmMinMax();
    expect(useStudioStore.getState().multimeter.minMaxMode).toBe('max');
    store.cycleDmmMinMax();
    expect(useStudioStore.getState().multimeter.minMaxMode).toBe('min');
    store.cycleDmmMinMax();
    expect(useStudioStore.getState().multimeter.minMaxMode).toBe('live');

    store.cycleDmmRange();
    expect(useStudioStore.getState().multimeter.autoRange).toBe(false);
    store.toggleDmmBacklight();
    expect(useStudioStore.getState().multimeter.backlightOn).toBe(false);

    // 4. DCA series ammeter mode (insert DMM probes across open series break to 1 kΩ resistor -> ~5.0 mA!)
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E45' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E50' });
    store.addWire({
      start: { boardId: bb.id, holeId: 'A50' },
      end: { boardId: bb.id, holeId: 'C35' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
    store.setDmmMode('DCA');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'B25' }); // +5V node
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'A45' }); // top of 1 kΩ load
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.unit).toBe('mA');
    expect(Math.abs(res.dmmTelemetry.value!)).toBeGreaterThan(0.004);
    expect(Math.abs(res.dmmTelemetry.value!)).toBeLessThan(0.006);

    // 5. HZ frequency mode on APS-500X 250 Hz sine wave
    store.setAcVrms(10);
    store.setAcFreqHz(250);
    store.connectAcLead('hot', { boardId: bb.id, holeId: 'J10' });
    store.connectAcLead('neutral', { boardId: bb.id, holeId: 'J15' });
    store.toggleAcOutput();
    store.setDmmMode('HZ');
    store.connectDmmProbe('red', { boardId: bb.id, holeId: 'I10' });
    store.connectDmmProbe('black', { boardId: bb.id, holeId: 'I15' });
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.dmmTelemetry.value!).toBeGreaterThan(220);
    expect(res.dmmTelemetry.value!).toBeLessThan(280);

    // 6. RIGOL DS1054Z front-panel menus, display toggles & factory resetRigolDefaults()
    store.connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: 'H10' });
    store.setRigolChannelVScale(1, 5.0);
    store.setRigolTimeScale(2000);
    store.toggleRigolDisplayMenu();
    expect(useStudioStore.getState().rigol.displayMenuOpen).toBe(true);
    store.toggleRigolMeasureMenu();
    expect(useStudioStore.getState().rigol.measureMenuOpen).toBe(true);
    expect(useStudioStore.getState().rigol.displayMenuOpen).toBe(false);
    store.setRigolGridBrightness(0.9);
    store.toggleRigolDisplayVectors();
    store.toggleRigolPersistence();
    store.toggleRigolBwLimit();
    expect(useStudioStore.getState().rigol.gridBrightness).toBe(0.9);
    expect(useStudioStore.getState().rigol.displayVectors).toBe(false);
    expect(useStudioStore.getState().rigol.persistence).toBe(true);
    expect(useStudioStore.getState().rigol.bwLimit).toBe(true);

    // Factory reset restores default scales/menus/display while preserving connected probeTarget!
    store.resetRigolDefaults();
    const rAfter = useStudioStore.getState().rigol;
    expect(rAfter.channels[1].vScale).toBe(1.0);
    expect(rAfter.channels[1].probeTarget).toEqual({ kind: 'hole', boardId: bb.id, holeId: 'H10' });
    expect(rAfter.timeScaleUs).toBe(500);
    expect(rAfter.displayMenuOpen).toBe(false);
    expect(rAfter.measureMenuOpen).toBe(false);
    expect(rAfter.displayVectors).toBe(true);
    expect(rAfter.persistence).toBe(false);
    expect(rAfter.bwLimit).toBe(false);
  });

  it('Phase 25 Fix #1: burns out reversed cap-family-electrolytic-50v on 12V with reverse_polarity and opens circuit', () => {
    expect(isPolarizedElectrolyticCatalogId('cap-elec-100u')).toBe(true);
    expect(isPolarizedElectrolyticCatalogId('cap-elec-1000u')).toBe(true);
    expect(isPolarizedElectrolyticCatalogId('cap-family-electrolytic-50v')).toBe(true);
    expect(isPolarizedElectrolyticCatalogId('cap-cer-100n')).toBe(false);
    expect(isPolarizedElectrolyticCatalogId('cap-family-ceramic-50v')).toBe(false);
    expect(isPolarizedElectrolyticCatalogId('cap-family-film-250v')).toBe(false);
    expect(isPolarizedElectrolyticCatalogId('cap-100u-ideal')).toBe(false);

    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // Place adjustable electrolytic cap (pin1 = '+', pin2 = '-') REVERSED across 12 V PSU!
    store.startPlacingDevice('cap-family-electrolytic-50v', 100e-6);
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' }); // '+' pin -> GND
    const revCap = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' })!; // '-' pin -> +12 V
    expect(revCap).not.toBeNull();

    store.setPsuVoltage(1, 12.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A16' }); // +12 V to '-' cathode!
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A10' }); // GND to '+' anode!
    store.togglePsuOutput();

    const step1 = store.stepSimulation(0.05);
    expect(step1.components[revCap.id].burnedOut).toBe(true);
    expect(step1.components[revCap.id].burnReason).toBe('reverse_polarity');
    expect(step1.newlyBurnedIds).toContain(revCap.id);
    expect(useStudioStore.getState().components.find((c) => c.id === revCap.id)?.burnedOut).toBe(true);
    expect(useStudioStore.getState().components.find((c) => c.id === revCap.id)?.burnReason).toBe('reverse_polarity');

    // Next step: burned electrolytic cap acts as a true open circuit (0 A)
    const step2 = store.stepSimulation(0.05);
    expect(step2.components[revCap.id].burnedOut).toBe(true);
    expect(step2.components[revCap.id].currentA).toBe(0);
    expect(step2.psuTelemetry.ch1ActualA).toBeLessThan(0.001);
  });

  it('Phase 25 Fix #2: simulates real-time live 3D DC RC charging (tau=0.1s), exponential discharge after PSU OFF, RL ramp & O(1) steady-state convergence', () => {
    const store = useStudioStore.getState();
    store.setGlobalFidelity('semi-ideal'); // Exact nominal 1 kΩ & 100 µF (tau = 0.100 s)
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // 1. Live RC Charging: 5 V -> R1 (1 kΩ, E10->E16) -> C1 (100 µF, D16->D22) -> GND
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' });

    store.startPlacingDevice('cap-elec-100u');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    const cap = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D22' })!;

    store.setPsuVoltage(1, 5.0);
    store.setPsuCurrentLimit(1, 0.5);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A22' });
    store.togglePsuOutput();

    // t = 0.01 s -> V_c = 5 * (1 - e^-0.1) ≈ 0.476 V
    const resT01 = store.stepSimulation(0.01);
    expect(resT01.components[cap.id].voltageV).toBeGreaterThan(0.42);
    expect(resT01.components[cap.id].voltageV).toBeLessThan(0.53);
    expect(resT01.reactiveState?.activeTransient).toBe(true);
    expect(
      isWorkbenchCircuitDynamic({ components: useStudioStore.getState().components, simResult: resT01 })
    ).toBe(true);

    // Step to t = 0.10 s (1*tau) -> V_c = 5 * (1 - e^-1) ≈ 3.16 V
    let resTau = resT01;
    for (let i = 1; i < 10; i++) {
      resTau = store.stepSimulation(0.01);
    }
    expect(resTau.components[cap.id].voltageV).toBeGreaterThan(3.02);
    expect(resTau.components[cap.id].voltageV).toBeLessThan(3.28);

    // Step to t = 0.50 s (5*tau) -> V_c = 5 * (1 - e^-5) ≈ 4.966 V
    let res5Tau = resTau;
    for (let i = 10; i < 50; i++) {
      res5Tau = store.stepSimulation(0.01);
    }
    expect(res5Tau.components[cap.id].voltageV).toBeGreaterThan(4.9);
    expect(res5Tau.components[cap.id].voltageV).toBeLessThan(5.02);

    // Reach full steady state (t >= 1.5 s) -> activeTransient flips false for O(1) 60 FPS fast path!
    let resSteady = res5Tau;
    for (let i = 0; i < 25; i++) {
      resSteady = store.stepSimulation(0.05);
    }
    expect(resSteady.components[cap.id].voltageV).toBeCloseTo(5.0, 2);
    expect(resSteady.reactiveState?.activeTransient).toBe(false);
    expect(
      isWorkbenchCircuitDynamic({ components: useStudioStore.getState().components, simResult: resSteady })
    ).toBe(false);

    // 2. Real Exponential Discharge through parallel load (R_load = 1 kΩ + Red LED) after PSU output turns OFF!
    store.newProject();
    const s2 = useStudioStore.getState();
    s2.setGlobalFidelity('semi-ideal');
    const bb2 = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');

    // PSU 5V -> R_chg (100Ω, B10->B16) -> node16; C1 (100µF, E16->E22) || R_load (1kΩ, A16->A22) || LED(G16->G22 via F-jumpers)
    s2.startPlacingDevice('res-100');
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'B10' });
    const rChg = s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'B16' })!;
    expect(rChg).not.toBeNull();

    s2.startPlacingDevice('cap-elec-100u');
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'E16' });
    const cap2 = s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'E22' })!;
    expect(cap2).not.toBeNull();

    s2.startPlacingDevice('res-1k');
    s2.setTwoPinPin1({ boardId: bb2.id, holeId: 'A16' });
    const rLoad = s2.commitTwoPinPlacement({ boardId: bb2.id, holeId: 'A22' })!;
    expect(rLoad).not.toBeNull();

    s2.setPsuVoltage(1, 5.0);
    s2.setPsuCurrentLimit(1, 1.0);
    s2.connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'A10' });
    s2.connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'B22' });
    s2.togglePsuOutput();

    // Charge to steady-state divider voltage: 5 * 1000 / 1100 ≈ 4.545 V
    let chgRes = s2.stepSimulation(0.05);
    for (let i = 0; i < 15; i++) {
      chgRes = s2.stepSimulation(0.05);
    }
    const vStart = chgRes.components[cap2.id].voltageV;
    expect(vStart).toBeCloseTo(4.545, 1);

    // Turn PSU output OFF -> capacitor discharges exponentially through R_load (tau = 1k * 100u = 0.1 s), ZERO current back into R_chg!
    s2.togglePsuOutput();
    const disT01 = s2.stepSimulation(0.01);
    expect(disT01.reactiveState?.activeTransient).toBe(true);
    expect(disT01.components[rChg.id].currentA).toBe(0);
    expect(disT01.components[cap2.id].voltageV).toBeCloseTo(vStart * Math.exp(-0.1), 1);
    expect(Math.abs(disT01.components[rLoad.id].currentA)).toBeGreaterThan(0.0038);

    // At t = 0.10 s (1*tau discharge) -> V_c ≈ vStart * e^-1 ≈ 1.67 V
    let disTau = disT01;
    for (let i = 1; i < 10; i++) {
      disTau = s2.stepSimulation(0.01);
    }
    expect(disTau.components[cap2.id].voltageV).toBeGreaterThan(1.5);
    expect(disTau.components[cap2.id].voltageV).toBeLessThan(1.85);

    // After t = 1.0 s (10*tau) -> fully discharged near 0 V
    let disEnd = disTau;
    for (let i = 0; i < 20; i++) {
      disEnd = s2.stepSimulation(0.05);
    }
    expect(Math.abs(disEnd.components[cap2.id].voltageV)).toBeLessThan(0.01);
    expect(disEnd.reactiveState?.activeTransient).toBe(false);

    // 3. RL transient sanity: 5 V -> 10 Ω -> 100 mH inductor (tau = L/R = 10 ms) ramps smoothly from 0 A -> 0.50 A
    s2.newProject();
    const s3 = useStudioStore.getState();
    s3.setGlobalFidelity('ideal');
    const bb3 = s3.addBenchModule('bb-830')!;
    s3.addInstrument('inst-matrix-psu');
    s3.startPlacingDevice('res-10');
    s3.setTwoPinPin1({ boardId: bb3.id, holeId: 'E10' });
    s3.commitTwoPinPlacement({ boardId: bb3.id, holeId: 'E16' });
    s3.startPlacingDevice('ind-family-drum-power', 0.1);
    s3.setTwoPinPin1({ boardId: bb3.id, holeId: 'D16' });
    const ind = s3.commitTwoPinPlacement({ boardId: bb3.id, holeId: 'D22' })!;
    s3.setPsuVoltage(1, 5.0);
    s3.setPsuCurrentLimit(1, 1.0);
    s3.connectPsuLead(1, 'pos', { boardId: bb3.id, holeId: 'A10' });
    s3.connectPsuLead(1, 'neg', { boardId: bb3.id, holeId: 'A22' });
    s3.togglePsuOutput();

    const rlTau = s3.stepSimulation(0.01); // 1*tau -> I = 0.50 A * (1 - 1/e) ≈ 0.316 A
    expect(rlTau.components[ind.id].currentA).toBeGreaterThan(0.27);
    expect(rlTau.components[ind.id].currentA).toBeLessThan(0.36);
    let rlSteady = rlTau;
    for (let i = 0; i < 15; i++) rlSteady = s3.stepSimulation(0.01);
    expect(rlSteady.components[ind.id].currentA).toBeCloseTo(0.5, 2);
  });

  it('Phase 25 Fix #3: honors setGlobalFidelity and setComponentFidelityOverride live in stepLiveWorkbenchSimulation', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');

    // 10 V across two real 1 kΩ (±5%) resistors R1 & R2
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const r1 = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' })!;
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    const r2 = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D22' })!;

    store.setPsuVoltage(1, 10.0);
    store.setPsuCurrentLimit(1, 1.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A22' });
    store.togglePsuOutput();

    // 1. 'realistic' applies real ±5% manufacturing tolerance -> shifts away from exact 5.000 V / 5.000 mA
    store.setGlobalFidelity('realistic');
    const resReal = store.stepSimulation(0.05);
    expect(resReal.fidelity).toBe('realistic');
    const shiftRealV = Math.abs(resReal.components[r1.id].voltageV - 5.0);
    const shiftRealI = Math.abs(resReal.components[r1.id].currentA - 0.005);
    expect(shiftRealV > 0.001 || shiftRealI > 0.00002).toBe(true);

    // 2. 'semi-ideal' removes tolerance spread -> exact 5.000 V divider while keeping real Rs & thermal heating!
    store.setGlobalFidelity('semi-ideal');
    const resSemi = store.stepSimulation(0.05);
    expect(resSemi.fidelity).toBe('semi-ideal');
    expect(resSemi.components[r1.id].voltageV).toBeCloseTo(5.0, 3);
    expect(resSemi.components[r2.id].voltageV).toBeCloseTo(5.0, 3);

    // 3. 'ideal' removes all parasitics AND prevents thermal heating / burnout even at 30 V!
    store.setGlobalFidelity('ideal');
    store.setPsuVoltage(1, 30.0);
    let resIdeal = store.stepSimulation(0.1);
    for (let i = 0; i < 20; i++) {
      resIdeal = store.stepSimulation(0.1);
    }
    expect(resIdeal.fidelity).toBe('ideal');
    expect(resIdeal.components[r1.id].voltageV).toBeCloseTo(15.0, 3);
    expect(resIdeal.components[r1.id].tempC).toBe(AMBIENT_TEMP_C);
    expect(resIdeal.components[r1.id].burnedOut).toBe(false);

    // 4. Per-component fidelityOverride('realistic') on R1 ONLY while globalFidelity='ideal'
    //    -> R1 immediately gains realistic tolerance & heats up above ambient while R2 stays strictly 25.0 °C!
    store.setComponentFidelityOverride(r1.id, 'realistic');
    // Capture cold realistic voltage at 25 °C, then run thermal warm-up steps
    const resOverrideCold = store.stepSimulation(0.01);
    let resOverride = resOverrideCold;
    for (let i = 0; i < 15; i++) {
      resOverride = store.stepSimulation(0.1);
    }
    expect(resOverride.components[r1.id].tempC).toBeGreaterThan(AMBIENT_TEMP_C + 5);
    expect(resOverride.components[r2.id].tempC).toBe(AMBIENT_TEMP_C);
    expect(resOverride.components[r2.id].burnedOut).toBe(false);
    // R1 shifts away from exact ideal 15.000 V due to realistic ±5% tolerance and/or thermal TCR drift
    // (checking both cold & hot states eliminates chance cancellation when random ID tolerance ≈ -tc*ΔT!)
    const coldShift = Math.abs(resOverrideCold.components[r1.id].voltageV - 15.0);
    const hotShift = Math.abs(resOverride.components[r1.id].voltageV - 15.0);
    const thermalDelta = Math.abs(
      resOverride.components[r1.id].voltageV - resOverrideCold.components[r1.id].voltageV
    );
    expect(Math.max(coldShift, hotShift)).toBeGreaterThan(0.005);
    expect(thermalDelta).toBeGreaterThan(0.001);
  });

  it('never injects phantom ±15 V supply rails into LM741 / Lab #07 when wired PSU is at 0..2.5 V', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-07-ntc-temp-comparator')).toBe(true);

    const st0 = useStudioStore.getState();
    const u1 = st0.components.find((c) => c.catalogId === 'ic-lm741')!;
    const led = st0.components.find((c) => c.catalogId === 'led-red')!;
    const rLed = st0.components.find((c) => c.catalogId === 'res-330')!;
    expect(u1).toBeDefined();
    expect(led).toBeDefined();
    expect(rLed).toBeDefined();

    // Sweep low PSU voltages (0 V, 0.5 V, 1.0 V, 1.5 V, 2.0 V, 2.5 V):
    // LM741 output must NEVER exceed V_psu and the over-temp LED must stay completely OFF!
    for (const vPsu of [0.0, 0.5, 1.0, 1.5, 2.0, 2.5]) {
      useStudioStore.getState().setPsuVoltage(1, vPsu);
      const sim = useStudioStore.getState().stepSimulation(0.05);
      const u1Tel = sim.components[u1.id];
      const ledTel = sim.components[led.id];
      const rLedTel = sim.components[rLed.id];

      expect(u1Tel.voltageV, `LM741 Vout at PSU=${vPsu}V`).toBeLessThanOrEqual(vPsu + 0.05);
      expect(u1Tel.voltageV, `LM741 Vout >= 0 at PSU=${vPsu}V`).toBeGreaterThanOrEqual(-0.05);
      expect(ledTel.ledBrightness, `LED must stay OFF at PSU=${vPsu}V`).toBeLessThan(0.02);
      expect(Math.abs(rLedTel.currentA), `LED resistor current ~0 at PSU=${vPsu}V`).toBeLessThan(0.001);
      if (vPsu <= 1.5) {
        expect(u1Tel.powerW, `Unpowered LM741 dissipates 0 W at PSU=${vPsu}V`).toBe(0);
      }
    }

    // At nominal 9.0 V PSU (55 °C NTC > reference), LM741 drives HIGH (~7.5 V) and lights the LED!
    useStudioStore.getState().setPsuVoltage(1, 9.0);
    const sim9V = useStudioStore.getState().stepSimulation(0.05);
    expect(sim9V.components[u1.id].voltageV).toBeGreaterThan(5.5);
    expect(sim9V.components[u1.id].voltageV).toBeLessThan(8.2);
    expect(sim9V.components[led.id].ledBrightness).toBeGreaterThan(0.5);
    expect(Math.abs(sim9V.components[rLed.id].currentA)).toBeGreaterThan(0.01);
  });
});
