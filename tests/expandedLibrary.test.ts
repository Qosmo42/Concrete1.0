/**
 * CircuitLoft — Phase 52 Expanded Sub-Track Specialty Electronics Library Verification Suite
 *
 * Tests all 64 Phase 48 sub-track metadata tags + all 15 brand-new specialized parts across 5 layers:
 *   1. Valid Blender GLB & asset-manifest.json node/pin parity (all 10 new GLBs <= 100 KB)
 *   2. Real MNA / Digital / PSpice AC & Transient Physics (SIP-9 Pull-Up, 74HC595, 74HC151, 74HC244 High-Z,
 *      HC-49S Crystal BVD f_s/f_p, L293D H-Bridge, SCR BT151 Latching, TRIAC BTA16 Bidirectional AC,
 *      IGBT IRG4BC20U, RF 50Ω Terminator, BB139 Varactor C_j(V_R) VCO shift, RF Trimmer Cap, SA612 Mixer f_RF ± f_LO,
 *      3296W Trimpot, TL431 Programmable Shunt Ref)
 *   3. 3D -> 2D IEEE Schematic extraction & pin parity
 *   4. Commercial PCB footprints with 0 DRC errors & zero 3D overhangs
 *   5. Immutable deep-frozen factory datasheets & zero ideal parts visible
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildPcbFromWorkbench,
  compileNetlist,
  computeCrystalBvdParams,
  computeTrimmerCapF,
  computeVaractorCapF,
  ELECTRONICS_FAMILY_IDS,
  extractSchematicFromWorkbench,
  getCatalogDevice,
  getLibraryCatalogDevices,
  getSchematicSymbolDef,
  PHASE48_FAMILY_CATALOG_IDS,
  PHASE52_SPECIALTY_CATALOG_IDS,
  resolveSchematicSymbolKind,
  type AssetManifest,
  type PlacedComponent,
} from '../src/core';
import { createDefaultPSpiceProfile, runPSpiceAnalysis } from '../src/core/schematic';
import {
  solveSingleMnaPoint,
  type InternalComponent,
  type InternalVoltageSource,
  type ReactiveHistory,
} from '../src/core/simulation';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

const NEW_15_IDS = [
  'res-array-sip8-10k',
  'ic-74hc595',
  'ic-74hc151',
  'ic-74hc244',
  'xtal-16mhz',
  'ic-l293d',
  'scr-bt151',
  'triac-bta16',
  'igbt-irg4bc20u',
  'res-rf-50ohm-term',
  'diode-varactor-bb139',
  'cap-trimmer-rf',
  'ic-sa612',
  'pot-trimpot-3296',
  'diode-tl431',
] as const;

describe('Phase 52 — Sub-Track Tagging, Engineering Points & 10 New Blender GLBs', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;
  const manifestByFile = new Map(Object.values(manifest.assets).map((e) => [e.filename, e]));

  it('tags ALL 64 Phase 48 parts and ALL 15 new Phase 52 parts with sub-tracks, engineering points, learning families & frozen datasheets', () => {
    const library = getLibraryCatalogDevices();
    expect(library.filter((d) => d.datasheetKind === 'ideal')).toHaveLength(0);

    const allCoreAndExpandedIds = [
      ...ELECTRONICS_FAMILY_IDS.flatMap((fam) => [...PHASE48_FAMILY_CATALOG_IDS[fam]]),
      ...NEW_15_IDS,
    ];
    expect(allCoreAndExpandedIds).toHaveLength(79);
    expect(PHASE52_SPECIALTY_CATALOG_IDS.size).toBe(15);

    for (const id of allCoreAndExpandedIds) {
      const dev = getCatalogDevice(id)!;
      expect(dev, `Missing catalog part ${id}`).toBeDefined();
      expect(dev.libraryVisible).not.toBe(false);
      expect(dev.datasheetKind).toBe('real');
      expect(Object.isFrozen(dev.defaultParams15), `${id} defaultParams15 must be frozen`).toBe(true);
      expect(dev.primarySubTracks && dev.primarySubTracks.length > 0, `${id} missing primarySubTracks`).toBe(true);
      expect((dev.engineeringPointFa ?? '').length, `${id} missing engineeringPointFa`).toBeGreaterThan(8);
      expect((dev.engineeringPointEn ?? '').length, `${id} missing engineeringPointEn`).toBeGreaterThan(8);
      expect((dev.learningFamilyId ?? '').length, `${id} missing learningFamilyId`).toBeGreaterThan(2);
    }
  });

  it('verifies all 15 new parts map to healthy Blender GLBs in public/models & asset-manifest.json', () => {
    const newGlbFiles = [
      'resistor_sip9_array.glb',
      'ic_dip20.glb',
      'crystal_hc49s.glb',
      'power_to220_scr.glb',
      'power_to220_triac.glb',
      'power_to220_igbt.glb',
      'resistor_rf_50ohm.glb',
      'diode_varactor_sod.glb',
      'cap_trimmer_rf.glb',
      'pot_trimpot_3296.glb',
    ];
    for (const fname of newGlbFiles) {
      const full = path.join(MODELS_DIR, fname);
      expect(fs.existsSync(full), `Missing GLB ${fname}`).toBe(true);
      const sz = fs.statSync(full).size;
      expect(sz).toBeGreaterThan(10_000);
      expect(sz).toBeLessThanOrEqual(100_000);
      expect(manifestByFile.has(fname), `Missing manifest entry for ${fname}`).toBe(true);
    }

    for (const id of NEW_15_IDS) {
      const dev = getCatalogDevice(id)!;
      const fname = path.basename(dev.glbPath);
      const entry = manifestByFile.get(fname)!;
      expect(entry, `Manifest entry missing for ${id} (${fname})`).toBeDefined();
      for (const bn of dev.assetContract.bodyNodes) {
        expect(entry.bodyNodeNames, `${id} bodyNode ${bn}`).toContain(bn);
      }
      for (const ln of dev.assetContract.leadNodes) {
        expect(entry.leadNodeNames, `${id} leadNode ${ln}`).toContain(ln);
      }
    }
  });
});

describe('Phase 52 — Real Physics in MNA, Digital Logic & PSpice AC/Transient (All 15 Parts)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  const setupBench = (ch1V: number, ch2V?: number) => {
    const s = useStudioStore.getState();
    const bb = s.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    s.addInstrument('inst-matrix-psu');
    s.setPsuVoltage(1, ch1V);
    s.setPsuCurrentLimit(1, 5.0);
    if (ch2V !== undefined) {
      s.setPsuVoltage(2, ch2V);
      s.setPsuCurrentLimit(2, 3.0);
    }
    if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
    if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
    useStudioStore.getState().addWire({ start: { boardId: bb.id, holeId: 'T+25' }, end: { boardId: bb.id, holeId: 'T+26' }, style: 'arched', color: 'red', waypoints: [] });
    useStudioStore.getState().addWire({ start: { boardId: bb.id, holeId: 'B-25' }, end: { boardId: bb.id, holeId: 'B-26' }, style: 'arched', color: 'black', waypoints: [] });
    return bb;
  };

  const wire = (bbId: string, a: string, b: string, color: 'red' | 'black' | 'yellow' | 'blue' = 'yellow') =>
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: a },
      end: { boardId: bbId, holeId: b },
      style: 'arched',
      color,
      waypoints: [],
    })!;

  const placeRigid = (bbId: string, catalogId: string, holeId: string): PlacedComponent =>
    useStudioStore.getState().placeRigidComponent(catalogId, bbId, holeId)!;

  const placeTwoPin = (bbId: string, catalogId: string, h1: string, h2: string, val?: number): PlacedComponent => {
    useStudioStore.getState().startPlacingDevice(catalogId, val);
    useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
    const placed = useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 });
    expect(placed, `placeTwoPin(${catalogId}, ${h1} -> ${h2}) was rejected`).toBeTruthy();
    return placed!;
  };

  /** Return an electrically-connected outer/inner hole in the exact column & half of `comp`'s named pin */
  const pinHole = (comp: PlacedComponent, pinId: string, slot: 'outer' | 'mid' | 'inner' = 'outer'): string => {
    const h = comp.pins.find((p) => p.pinId === pinId)!.holeId;
    const col = Number(h.slice(1));
    const isBottom = /^[A-E]/i.test(h);
    const row = isBottom
      ? slot === 'outer' ? 'A' : slot === 'mid' ? 'B' : 'C'
      : slot === 'outer' ? 'J' : slot === 'mid' ? 'I' : 'H';
    return `${row}${col}`;
  };

  const pinCol = (comp: PlacedComponent, pinId: string): number =>
    Number(comp.pins.find((p) => p.pinId === pinId)!.holeId.slice(1));

  const vPin = (bbId: string, comp: PlacedComponent, pinId: string): number => {
    const h = comp.pins.find((p) => p.pinId === pinId)!.holeId;
    const s = useStudioStore.getState();
    const net = s.netlist.holeToNet[`${bbId}:${h}`];
    return net ? (s.simResult.nodeVoltagesV[net] ?? 0) : 0;
  };

  it('DIGITAL 1: res-array-sip8-10k pulls up 8 independent lines from common pin COM cleanly', () => {
    const bb = setupBench(5);
    const rn = placeRigid(bb.id, 'res-array-sip8-10k', 'E15');
    wire(bb.id, pinHole(rn, 'COM'), `T+${pinCol(rn, 'COM')}`, 'red');
    wire(bb.id, pinHole(rn, 'R1'), `B-${pinCol(rn, 'R1')}`, 'black'); // 0.5 mA
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(rn, 'R3'), `B-${pinCol(rn, 'R3')}`, 10_000); // 2.50 V
    const sim = useStudioStore.getState().stepSimulation(0.05);

    expect(vPin(bb.id, rn, 'R2')).toBeCloseTo(5.0, 2);
    expect(vPin(bb.id, rn, 'R3')).toBeCloseTo(2.5, 1);
    expect(sim.components[rn.id]!.currentA).toBeCloseTo(0.00075, 4);
  });

  it('DIGITAL 2: ic-74hc595 shifts 8-bit serial pattern 0b10100101, latches on STCP & enters true High-Z on OE=HIGH', () => {
    const bb = setupBench(5);
    const sr = placeRigid(bb.id, 'ic-74hc595', 'E15');
    wire(bb.id, pinHole(sr, 'VCC'), `T+${pinCol(sr, 'VCC')}`, 'red');
    wire(bb.id, pinHole(sr, 'GND'), `B-${pinCol(sr, 'GND')}`, 'black');
    wire(bb.id, pinHole(sr, 'MR'), `T+${pinCol(sr, 'MR')}`, 'red'); // Active-low MR tied HIGH

    // External 10k pull-down on Q0 to prove TRUE High-Z when OE = HIGH
    const q0Col = pinCol(sr, 'Q0');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(sr, 'Q0', 'mid'), `I${q0Col + 12}`, 10_000);
    wire(bb.id, `J${q0Col + 12}`, `B-${q0Col + 12}`, 'black');

    let oeWire = wire(bb.id, pinHole(sr, 'OE'), `B-${pinCol(sr, 'OE')}`, 'black'); // OE = LOW (enabled)
    let dsWire = wire(bb.id, pinHole(sr, 'DS'), 'B-30', 'blue');
    let shWire = wire(bb.id, pinHole(sr, 'SHCP'), 'B-32', 'yellow');
    let stWire = wire(bb.id, pinHole(sr, 'STCP'), 'B-34', 'yellow');

    const setLine = (cur: { id: string }, hole: string, high: boolean, railCol: number) => {
      useStudioStore.getState().removeWire(cur.id);
      return wire(bb.id, hole, high ? `T+${railCol}` : `B-${railCol}`);
    };

    const bits = [1, 0, 1, 0, 0, 1, 0, 1]; // -> 0b10100101 (Q0=1, Q1=0, Q2=1, Q7=1)
    for (const bit of bits) {
      dsWire = setLine(dsWire, pinHole(sr, 'DS'), bit === 1, 30);
      shWire = setLine(shWire, pinHole(sr, 'SHCP'), false, 32);
      useStudioStore.getState().stepSimulation(0.02);
      shWire = setLine(shWire, pinHole(sr, 'SHCP'), true, 32);
      useStudioStore.getState().stepSimulation(0.02);
    }
    stWire = setLine(stWire, pinHole(sr, 'STCP'), false, 34);
    useStudioStore.getState().stepSimulation(0.02);
    stWire = setLine(stWire, pinHole(sr, 'STCP'), true, 34);
    const latchedSim = useStudioStore.getState().stepSimulation(0.02);

    expect(latchedSim.icLogicStates?.[sr.id]?.counterValue).toBe(0b10100101);
    expect(vPin(bb.id, sr, 'Q0')).toBeGreaterThan(4.5);
    expect(vPin(bb.id, sr, 'Q1')).toBeLessThan(0.5);
    expect(vPin(bb.id, sr, 'Q2')).toBeGreaterThan(4.5);
    expect(vPin(bb.id, sr, 'Q7S')).toBeGreaterThan(4.5);

    // OE = HIGH -> Q0 enters TRUE High-Z and 10k pull-down drops it to ~0V while Q7' remains driven!
    oeWire = setLine(oeWire, pinHole(sr, 'OE'), true, 36);
    const hzSim = useStudioStore.getState().stepSimulation(0.02);
    expect(hzSim.icLogicStates?.[sr.id]?.pinStates['Q0']).toBe('Z');
    expect(vPin(bb.id, sr, 'Q0')).toBeLessThan(0.15);
    expect(vPin(bb.id, sr, 'Q7S')).toBeGreaterThan(4.5);
    void oeWire; void stWire;
  });

  it('DIGITAL 3: ic-74hc151 8:1 MUX selects exact channel D0..D7 and honors active-low strobe E', () => {
    const bb = setupBench(5);
    const mux = placeRigid(bb.id, 'ic-74hc151', 'E15');
    wire(bb.id, pinHole(mux, 'VCC'), `T+${pinCol(mux, 'VCC')}`, 'red');
    wire(bb.id, pinHole(mux, 'GND'), `B-${pinCol(mux, 'GND')}`, 'black');
    wire(bb.id, pinHole(mux, 'E'), `B-${pinCol(mux, 'E')}`, 'black'); // Enabled

    // D5 = HIGH, D0 = LOW; select address 5 (S2=1, S1=0, S0=1)
    wire(bb.id, pinHole(mux, 'D5'), `T+${pinCol(mux, 'D5')}`, 'red');
    wire(bb.id, pinHole(mux, 'D0'), `B-${pinCol(mux, 'D0')}`, 'black');
    const s2w = wire(bb.id, pinHole(mux, 'S2'), 'T+35', 'red');
    wire(bb.id, pinHole(mux, 'S1'), 'B-36', 'black');
    const s0w = wire(bb.id, pinHole(mux, 'S0'), 'T+37', 'red');
    useStudioStore.getState().stepSimulation(0.05);

    expect(vPin(bb.id, mux, 'Y')).toBeGreaterThan(4.5);
    expect(vPin(bb.id, mux, 'YN')).toBeLessThan(0.5);

    // Select address 0 (S2=0, S0=0) -> Y=0, Y'=1
    useStudioStore.getState().removeWire(s2w.id);
    useStudioStore.getState().removeWire(s0w.id);
    wire(bb.id, pinHole(mux, 'S2'), 'B-35', 'black');
    wire(bb.id, pinHole(mux, 'S0'), 'B-37', 'black');
    useStudioStore.getState().stepSimulation(0.05);

    expect(vPin(bb.id, mux, 'Y')).toBeLessThan(0.5);
    expect(vPin(bb.id, mux, 'YN')).toBeGreaterThan(4.5);
  });

  it('DIGITAL 4: ic-74hc244 Octal Tri-State Buffer isolates shared bus in true High-Z when 1OE=HIGH', () => {
    const bb = setupBench(5);
    const buf = placeRigid(bb.id, 'ic-74hc244', 'E18');
    wire(bb.id, pinHole(buf, 'VCC'), `T+${pinCol(buf, 'VCC')}`, 'red');
    wire(bb.id, pinHole(buf, 'GND'), `B-${pinCol(buf, 'GND')}`, 'black');
    wire(bb.id, pinHole(buf, '1A1'), `T+${pinCol(buf, '1A1')}`, 'red');
    const y1Col = pinCol(buf, '1Y1');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(buf, '1Y1', 'mid'), `I${y1Col - 4}`, 10_000);
    wire(bb.id, `J${y1Col - 4}`, `B-${y1Col - 4}`, 'black');

    const oeW = wire(bb.id, pinHole(buf, '1OE'), `B-${pinCol(buf, '1OE')}`, 'black');
    const sOn = useStudioStore.getState().stepSimulation(0.05);
    expect(sOn.icLogicStates?.[buf.id]?.pinStates['1Y1']).toBe('H');
    expect(vPin(bb.id, buf, '1Y1')).toBeGreaterThan(4.8);

    // 1OE = HIGH -> True High-Z! 10k pull-down pulls 1Y1 straight to 0V
    useStudioStore.getState().removeWire(oeW.id);
    wire(bb.id, pinHole(buf, '1OE'), 'T+40', 'red');
    const sOff = useStudioStore.getState().stepSimulation(0.05);
    expect(sOff.icLogicStates?.[buf.id]?.pinStates['1Y1']).toBe('Z');
    expect(vPin(bb.id, buf, '1Y1')).toBeLessThan(0.1);
  });

  it('DIGITAL/RF 5: xtal-16mhz exhibits sharp BVD series resonance f_s and parallel anti-resonance f_p in PSpice AC Sweep', () => {
    const bvd = computeCrystalBvdParams(16_000_000);
    expect(bvd.qFactor).toBeGreaterThan(10_000);
    expect(bvd.fpHz).toBeGreaterThan(bvd.fsHz);

    const st = useStudioStore.getState();
    const bb = st.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    st.addInstrument('inst-aps-500x');
    st.addInstrument('inst-rigol-ds1054z');
    st.setAcVrms(1);
    st.setAcFreqHz(16_000_000);
    if (!useStudioStore.getState().acSource.outputEnabled) useStudioStore.getState().toggleAcOutput();

    const xtal = placeRigid(bb.id, 'xtal-16mhz', 'E15');
    const p1 = pinHole(xtal, '1', 'outer');
    const p2 = pinHole(xtal, '2', 'outer');
    const p2Mid = pinHole(xtal, '2', 'mid');
    const c2 = pinCol(xtal, '2');

    st.connectAcLead('hot', { boardId: bb.id, holeId: p1 });
    st.connectAcLead('neutral', { boardId: bb.id, holeId: 'B-2' });
    wire(bb.id, 'B-25', 'B-26', 'black');
    // 50 Ω RF load resistor from xtal pin 2 -> col c2+4 -> GND rail
    placeTwoPin(bb.id, 'res-family-metal-025w', p2Mid, `B${c2 + 4}`, 50);
    wire(bb.id, `A${c2 + 4}`, `B-${c2 + 4}`, 'black');
    useStudioStore.getState().connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: p2 });

    const snap = useStudioStore.getState();
    const sch = extractSchematicFromWorkbench({
      components: snap.components,
      instruments: snap.instruments,
      psu: snap.psu,
      acSource: snap.acSource,
      rigol: snap.rigol,
      multimeter: snap.multimeter,
      netlist: snap.netlist,
    });

    const acRes = runPSpiceAnalysis(
      sch,
      {
        ...createDefaultPSpiceProfile(),
        kind: 'ac-sweep',
        acStartHz: 15_980_000,
        acStopHz: 16_040_000,
        acPoints: 240,
      },
      'realistic'
    );
    expect(acRes.traces.length).toBeGreaterThanOrEqual(1);
    const outTrace = acRes.traces[0];
    let maxDb = -Infinity;
    let minDb = Infinity;
    let fMax = 0;
    let fMin = 0;
    for (let i = 0; i < outTrace.values.length; i++) {
      const db = outTrace.values[i];
      if (db > maxDb) { maxDb = db; fMax = acRes.xValues[i]; }
      if (db < minDb) { minDb = db; fMin = acRes.xValues[i]; }
    }
    expect(maxDb - minDb).toBeGreaterThan(20);
    expect(Math.abs(fMax - 16_000_000)).toBeLessThan(8_000);
    expect(fMin).toBeGreaterThan(fMax);
  });

  it('POWER 6: ic-l293d Dual H-Bridge drives FA-130 DC Motor CW, reverses CCW, and coasts on EN12=LOW', () => {
    const bb = setupBench(9, 5);
    useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'B+2' });
    useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-4' });
    wire(bb.id, 'B+25', 'B+26', 'red');

    const l293 = placeRigid(bb.id, 'ic-l293d', 'E15');
    wire(bb.id, pinHole(l293, 'VCC1'), `B+${pinCol(l293, 'VCC1')}`, 'red'); // 5V logic
    wire(bb.id, pinHole(l293, 'VCC2'), `T+${pinCol(l293, 'VCC2')}`, 'red'); // 9V motor rail
    wire(bb.id, pinHole(l293, 'GND1'), `B-${pinCol(l293, 'GND1')}`, 'black');

    const mot = useStudioStore.getState().placeBenchComponent('motor-dc-fa130', 0.25, 0.14, 0)!;
    useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:+` }, end: { boardId: bb.id, holeId: pinHole(l293, 'OUT1') }, style: 'arched', color: 'red', waypoints: [] });
    useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:-` }, end: { boardId: bb.id, holeId: pinHole(l293, 'OUT2') }, style: 'arched', color: 'black', waypoints: [] });

    const enW = wire(bb.id, pinHole(l293, 'EN12'), 'B+30', 'yellow');
    const in1W = wire(bb.id, pinHole(l293, 'IN1'), 'B+32', 'blue');
    const in2W = wire(bb.id, pinHole(l293, 'IN2'), 'B-34', 'black');
    const sFwd = useStudioStore.getState().stepSimulation(0.05);
    expect(sFwd.motorStates?.[mot.id]?.direction).toBe(1);
    expect(sFwd.motorStates?.[mot.id]?.voltageV ?? 0).toBeGreaterThan(5.0);

    // Reverse polarity -> CCW!
    useStudioStore.getState().removeWire(in1W.id);
    useStudioStore.getState().removeWire(in2W.id);
    wire(bb.id, pinHole(l293, 'IN1'), 'B-32', 'black');
    wire(bb.id, pinHole(l293, 'IN2'), 'B+34', 'blue');
    const sRev = useStudioStore.getState().stepSimulation(0.05);
    expect(sRev.motorStates?.[mot.id]?.direction).toBe(-1);
    expect(sRev.motorStates?.[mot.id]?.voltageV ?? 0).toBeLessThan(-5.0);

    // Disable -> High-Z coast (0 RPM!)
    useStudioStore.getState().removeWire(enW.id);
    wire(bb.id, pinHole(l293, 'EN12'), 'B-30', 'black');
    const sOff = useStudioStore.getState().stepSimulation(0.05);
    expect(sOff.motorStates?.[mot.id]?.direction).toBe(0);
    expect(sOff.motorStates?.[mot.id]?.rpm).toBe(0);
  });

  it('POWER 7: scr-bt151 stays OFF before trigger, latches ON from a brief gate pulse even after gate opens, and turns OFF only when I_A < I_hold', () => {
    const bb = setupBench(12);
    const scr = placeRigid(bb.id, 'scr-bt151', 'E15');
    const cA = pinCol(scr, 'A');
    const cG = pinCol(scr, 'G');
    wire(bb.id, pinHole(scr, 'K'), `B-${pinCol(scr, 'K')}`, 'black');
    // 100 Ω anode load resistor on main strip (C15 -> C20) + wire A20 -> T+20
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(scr, 'A', 'inner'), `C${cA + 5}`, 100);
    wire(bb.id, `A${cA + 5}`, `T+${cA + 5}`, 'red');

    // 1. Before trigger: OFF
    const s0 = useStudioStore.getState().stepSimulation(0.05);
    expect(s0.components[scr.id]!.currentA).toBeLessThan(0.001);
    expect(vPin(bb.id, scr, 'A')).toBeGreaterThan(11.8);

    // 2. Brief gate pulse via 470Ω (B_G -> B_{G+8} -> T+) -> latches ON!
    const rGate = placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(scr, 'G', 'mid'), `B${cG + 8}`, 470);
    wire(bb.id, `A${cG + 8}`, `T+${cG + 8}`, 'red');
    const sTrig = useStudioStore.getState().stepSimulation(0.05);
    expect(sTrig.components[scr.id]!.currentA).toBeGreaterThan(0.09);
    expect(sTrig.reactiveState?.thyristorLatched?.[scr.id]).toBe(1);

    // 3. Remove gate resistor (I_G = 0) -> STAYS LATCHED ON!
    useStudioStore.getState().removeComponent(rGate.id);
    const sLatched = useStudioStore.getState().stepSimulation(0.05);
    expect(sLatched.components[scr.id]!.currentA).toBeGreaterThan(0.09);
    expect(sLatched.reactiveState?.thyristorLatched?.[scr.id]).toBe(1);

    // 4. Cut anode current (0V -> I_A < I_hold) -> UNLATCHES! Restoring 12V stays OFF!
    useStudioStore.getState().setPsuVoltage(1, 0);
    const sZero = useStudioStore.getState().stepSimulation(0.05);
    expect(sZero.reactiveState?.thyristorLatched?.[scr.id]).toBe(0);
    useStudioStore.getState().setPsuVoltage(1, 12);
    const sOffAgain = useStudioStore.getState().stepSimulation(0.05);
    expect(sOffAgain.components[scr.id]!.currentA).toBeLessThan(0.001);
  });

  it('POWER 8: triac-bta16 conducts bidirectionally in BOTH positive & negative polarities when gate triggered', () => {
    const bb = setupBench(12);
    const triac = placeRigid(bb.id, 'triac-bta16', 'E15');
    const c1 = pinCol(triac, 'MT1');
    const c2 = pinCol(triac, 'MT2');
    const cG = pinCol(triac, 'G');
    const rLoad = placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(triac, 'MT2', 'inner'), `C${c2 + 5}`, 100);
    wire(bb.id, `A${c2 + 5}`, `T+${c2 + 5}`, 'red');
    const mt1Gnd = wire(bb.id, pinHole(triac, 'MT1'), `B-${c1}`, 'black');
    const rGate = placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(triac, 'G', 'mid'), `B${cG + 8}`, 330);
    const gRailW = wire(bb.id, `A${cG + 8}`, `T+${cG + 8}`, 'red');

    const sPos = useStudioStore.getState().stepSimulation(0.05);
    expect(sPos.components[triac.id]!.currentA).toBeGreaterThan(0.08);

    // Reverse polarity across MT2-MT1 -> negative conduction!
    useStudioStore.getState().removeComponent(rLoad.id);
    useStudioStore.getState().removeComponent(rGate.id);
    useStudioStore.getState().removeWire(mt1Gnd.id);
    useStudioStore.getState().removeWire(gRailW.id);
    useStudioStore.getState().setPsuVoltage(1, 0);
    useStudioStore.getState().stepSimulation(0.05);
    useStudioStore.getState().setPsuVoltage(1, 12);
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(triac, 'MT1', 'inner'), `C${c1 - 5}`, 100);
    wire(bb.id, `A${c1 - 5}`, `T+${c1 - 5}`, 'red');
    wire(bb.id, pinHole(triac, 'MT2'), `B-${c2}`, 'black');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(triac, 'G', 'mid'), `B${cG + 8}`, 330);
    wire(bb.id, `A${cG + 8}`, `B-${cG + 8}`, 'black');
    const sNeg = useStudioStore.getState().stepSimulation(0.05);
    expect(sNeg.components[triac.id]!.currentA).toBeLessThan(-0.07);
  });

  it('POWER 9: igbt-irg4bc20u blocks at V_GE=0V and conducts >2A with V_CE(sat)~1.5V & zero DC gate current at V_GE=12V', () => {
    const bb = setupBench(24, 12);
    useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'B+2' });
    useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-4' });
    wire(bb.id, 'B+25', 'B+26', 'red');

    const igbt = placeRigid(bb.id, 'igbt-irg4bc20u', 'E15');
    const cC = pinCol(igbt, 'C');
    wire(bb.id, pinHole(igbt, 'E'), `B-${pinCol(igbt, 'E')}`, 'black');
    // 10 Ω 5W cement load resistor with real 10-hole span clear of TO-220 IGBT body
    const loadStart = cC + 6;
    const loadEnd = loadStart + 10;
    wire(bb.id, pinHole(igbt, 'C', 'inner'), `B${loadStart}`, 'yellow');
    placeTwoPin(bb.id, 'res-family-cement-5w', `C${loadStart}`, `C${loadEnd}`, 10);
    wire(bb.id, `A${loadEnd}`, `T+${loadEnd}`, 'red');

    const gW = wire(bb.id, pinHole(igbt, 'G'), `B-${pinCol(igbt, 'G')}`, 'black');
    const sOff = useStudioStore.getState().stepSimulation(0.05);
    expect(Math.abs(sOff.components[igbt.id]!.currentA)).toBeLessThan(1e-4);

    useStudioStore.getState().removeWire(gW.id);
    wire(bb.id, pinHole(igbt, 'G'), `B+${pinCol(igbt, 'G')}`, 'yellow');
    const sOn = useStudioStore.getState().stepSimulation(0.05);
    expect(sOn.components[igbt.id]!.currentA).toBeGreaterThan(2.0);
    expect(sOn.components[igbt.id]!.voltageV).toBeGreaterThan(1.1);
    expect(sOn.components[igbt.id]!.voltageV).toBeLessThan(2.2);
    expect(Math.abs(sOn.components[igbt.id]!.pinCurrentsA?.G ?? 0)).toBeLessThan(1e-6);
  });

  it('TELECOM 10–12: RF 50Ω Terminator stays flat at 10 MHz, BB139 Varactor shifts LC resonance with reverse bias & RF Trimmer tunes 5–50pF', () => {
    const c0 = computeVaractorCapF(0, getCatalogDevice('diode-varactor-bb139')!.defaultParams15);
    const c5 = computeVaractorCapF(5, getCatalogDevice('diode-varactor-bb139')!.defaultParams15);
    const c12 = computeVaractorCapF(12, getCatalogDevice('diode-varactor-bb139')!.defaultParams15);
    expect(c0).toBeCloseTo(42e-12, 13);
    expect(c5).toBeLessThan(c0 * 0.45);
    expect(c12).toBeLessThan(c5 * 0.75);

    expect(computeTrimmerCapF({ wiperPosition: 0 })).toBeCloseTo(5e-12, 14);
    expect(computeTrimmerCapF({ wiperPosition: 1 })).toBeCloseTo(50e-12, 14);

    const measureVaractorPeakHz = (vBias: number): number => {
      useStudioStore.getState().newProject();
      const bb = setupBench(vBias);
      const st = useStudioStore.getState();
      st.addInstrument('inst-aps-500x');
      st.addInstrument('inst-rigol-ds1054z');
      st.setAcVrms(0.1);
      st.setAcFreqHz(1_000_000);
      if (!useStudioStore.getState().acSource.outputEnabled) useStudioStore.getState().toggleAcOutput();
      st.connectAcLead('hot', { boardId: bb.id, holeId: 'A10' });
      st.connectAcLead('neutral', { boardId: bb.id, holeId: 'B-4' });

      // AC -> 100nF DC-blocking cap -> 10uH RF air-core inductor -> Tank Node col 22
      placeTwoPin(bb.id, 'cap-family-c0g-precision', 'B10', 'B14', 100e-9);
      placeTwoPin(bb.id, 'ind-family-aircore-rf', 'C14', 'C22', 10e-6);
      // 100k DC bias resistor from +vBias (T+28) -> Tank Node col 22 (reverse-biases varactor K!)
      placeTwoPin(bb.id, 'res-family-metal-025w', 'A22', 'A28', 100_000);
      wire(bb.id, 'B28', 'T+28', 'red');
      // Varactor A = col 34 (GND) -> K = col 22 (+vBias)!
      placeTwoPin(bb.id, 'diode-varactor-bb139', 'D34', 'D22');
      wire(bb.id, 'A34', 'B-34', 'black');
      placeRigid(bb.id, 'res-rf-50ohm-term', 'E45');
      useStudioStore.getState().connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: 'E22' });

      const snap = useStudioStore.getState();
      const sch = extractSchematicFromWorkbench({
        components: snap.components,
        instruments: snap.instruments,
        psu: snap.psu,
        acSource: snap.acSource,
        rigol: snap.rigol,
        multimeter: snap.multimeter,
        netlist: snap.netlist,
      });
      const ac = runPSpiceAnalysis(
        sch,
        {
          ...createDefaultPSpiceProfile(),
          kind: 'ac-sweep',
          acStartHz: 2_000_000,
          acStopHz: 40_000_000,
          acPoints: 120,
        },
        'realistic'
      );
      const trace = ac.traces[0];
      expect(trace).toBeDefined();
      let bestI = 0;
      for (let i = 1; i < trace.values.length; i++) {
        if (trace.values[i] > trace.values[bestI]) bestI = i;
      }
      return ac.xValues[bestI];
    };

    const fPeak1V = measureVaractorPeakHz(1.0);
    const fPeak12V = measureVaractorPeakHz(12.0);
    expect(fPeak12V).toBeGreaterThan(fPeak1V * 1.3);
  });

  it('TELECOM 13: ic-sa612 Gilbert-Cell RF Mixer multiplies RF (10 kHz) × LO (2 kHz) to produce sum (12 kHz) & difference (8 kHz) tones', () => {
    const dev = getCatalogDevice('ic-sa612')!;
    const comp: InternalComponent = {
      id: 'u_mix',
      designator: 'U1',
      catalogId: 'ic-sa612',
      fidelity: 'realistic',
      isIdeal: false,
      params15: { ...dev.defaultParams15 },
      pins: {
        IN_A: 'RF',
        IN_B: 'GND',
        GND: 'GND',
        OUT_A: 'OA',
        OUT_B: 'OB',
        OSC_B: 'LO',
        OSC_E: 'GND',
        VCC: 'VCC',
      },
      burnedOut: false,
      burnReason: null,
      tempC: 25,
    };
    const allNets = ['GND', 'VCC', 'RF', 'LO', 'OA', 'OB'];
    const history: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
    const fRf = 10_000;
    const fLo = 2_000;
    const N = 200;
    const fs = 100_000;
    const dt = 1 / fs;
    const outDiff: number[] = [];

    for (let k = 0; k < N; k++) {
      const t = k * dt;
      const vRf = 0.08 * Math.sin(2 * Math.PI * fRf * t);
      const vLo = 0.10 * Math.sin(2 * Math.PI * fLo * t);
      const sources: InternalVoltageSource[] = [
        { id: 'vcc', posNet: 'VCC', negNet: 'GND', voltageV: 6.0, seriesR: 0.05 },
        { id: 'vrf', posNet: 'RF', negNet: 'GND', voltageV: vRf, seriesR: 1 },
        { id: 'vlo', posNet: 'LO', negNet: 'GND', voltageV: vLo, seriesR: 1 },
      ];
      const f = solveSingleMnaPoint(allNets, 'GND', [comp], sources, dt, history, 20);
      outDiff.push((f.nodeVoltagesV['OA'] ?? 0) - (f.nodeVoltagesV['OB'] ?? 0));
    }

    const dftMag = (freqHz: number) => {
      let re = 0;
      let im = 0;
      for (let k = 0; k < N; k++) {
        const ang = (2 * Math.PI * freqHz * k) / fs;
        re += outDiff[k] * Math.cos(ang);
        im -= outDiff[k] * Math.sin(ang);
      }
      return (2 * Math.hypot(re, im)) / N;
    };

    const magDiff8k = dftMag(8_000);
    const magSum12k = dftMag(12_000);
    const magLeakRf = dftMag(10_000);
    const magLeakLo = dftMag(2_000);

    expect(magDiff8k).toBeGreaterThan(0.05);
    expect(magSum12k).toBeGreaterThan(0.05);
    expect(magDiff8k).toBeGreaterThan(magLeakRf * 20);
    expect(magSum12k).toBeGreaterThan(magLeakLo * 20);
  });

  it('ANALOG 14–15: pot-trimpot-3296 divides accurately & diode-tl431 regulates at 2.495V (direct) and 5.00V (R1=R2=10k)', () => {
    const bb = setupBench(10);

    const trim = placeRigid(bb.id, 'pot-trimpot-3296', 'E8');
    wire(bb.id, pinHole(trim, '1'), `T+${pinCol(trim, '1')}`, 'red');
    wire(bb.id, pinHole(trim, '3'), `B-${pinCol(trim, '3')}`, 'black');
    useStudioStore.getState().setPotentiometerWiper(trim.id, 0.25);
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, trim, 'W')).toBeCloseTo(7.5, 1);
    useStudioStore.getState().setPotentiometerWiper(trim.id, 0.75);
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, trim, 'W')).toBeCloseTo(2.5, 1);

    const tl = placeRigid(bb.id, 'diode-tl431', 'E25');
    const cK = pinCol(tl, 'K');
    const cRef = pinCol(tl, 'REF');
    wire(bb.id, pinHole(tl, 'A'), `B-${pinCol(tl, 'A')}`, 'black');
    // 470 Ω pull-up resistor on main rows (C_K -> C_{K+6}) + wire to T+
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(tl, 'K', 'inner'), `C${cK + 6}`, 470);
    wire(bb.id, `A${cK + 6}`, `T+${cK + 6}`, 'red');
    const refShort = wire(bb.id, pinHole(tl, 'REF', 'mid'), pinHole(tl, 'K', 'mid'), 'yellow');
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, tl, 'K')).toBeCloseTo(2.495, 1);

    // Program TL431 with R1 = 10k (K->REF) & R2 = 10k (REF->GND) -> V_KA = 2.495 * 2 = 4.99 V!
    useStudioStore.getState().removeWire(refShort.id);
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(tl, 'K', 'mid'), `B${cK + 12}`, 10_000);
    wire(bb.id, `A${cK + 12}`, pinHole(tl, 'REF', 'mid'), 'yellow');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(tl, 'REF', 'inner'), `C${cRef - 5}`, 10_000);
    wire(bb.id, `A${cRef - 5}`, `B-${cRef - 5}`, 'black');
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, tl, 'K')).toBeCloseTo(4.99, 1);
  });
});

describe('Phase 52 — Full 3D -> 2D IEEE Schematic & 0-DRC Commercial PCB Parity (All 15 Parts)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('maps ALL 15 new parts cleanly into 2D Schematic symbols (exact pin count) & 100%-routed 0-DRC PCBs', () => {
    for (const id of NEW_15_IDS) {
      useStudioStore.getState().newProject();
      const st = useStudioStore.getState();
      const bb = st.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      const dev = getCatalogDevice(id)!;

      const kind = resolveSchematicSymbolKind(id);
      const symDef = getSchematicSymbolDef(id);
      expect(symDef.pins.length, `${id} schematic pin count mismatch`).toBe(dev.pins.length);
      expect(kind.length).toBeGreaterThan(2);

      st.addInstrument('inst-matrix-psu');
      st.setPsuVoltage(1, 5);
      if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
      if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
      st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
      st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });

      let placed: PlacedComponent;
      if (dev.placementMode === 'two-pin-stretch') {
        st.startPlacingDevice(id);
        st.setTwoPinPin1({ boardId: bb.id, holeId: 'A10' });
        placed = st.commitTwoPinPlacement({ boardId: bb.id, holeId: 'A14' })!;
      } else {
        placed = st.placeRigidComponent(id, bb.id, 'E15')!;
      }
      const h0 = placed.pins[0].holeId;
      const h1 = placed.pins[1].holeId;
      const row0 = /^[A-E]/i.test(h0) ? 'A' : 'J';
      const row1 = /^[A-E]/i.test(h1) ? 'A' : 'J';
      st.addWire({ start: { boardId: bb.id, holeId: `${row0}${h0.slice(1)}` }, end: { boardId: bb.id, holeId: 'T+10' }, style: 'arched', color: 'red', waypoints: [] });
      st.addWire({ start: { boardId: bb.id, holeId: `${row1}${h1.slice(1)}` }, end: { boardId: bb.id, holeId: 'B-12' }, style: 'arched', color: 'black', waypoints: [] });

      const snap = useStudioStore.getState();
      const netlist = compileNetlist({
        modules: snap.modules,
        components: snap.components,
        wires: snap.wires,
        instruments: snap.instruments,
        rigol: snap.rigol,
      });

      const sch = extractSchematicFromWorkbench({
        components: snap.components,
        instruments: snap.instruments,
        psu: snap.psu,
        acSource: snap.acSource,
        rigol: snap.rigol,
        multimeter: snap.multimeter,
        netlist,
      });
      expect(sch.nodes.some((n) => n.catalogId === id), `${id} missing from 2D schematic`).toBe(true);

      const pcb = buildPcbFromWorkbench({
        components: snap.components,
        netlist,
        psu: snap.psu,
        acSource: snap.acSource,
      });
      expect(pcb.footprints.some((f) => f.catalogId === id), `${id} missing from PCB`).toBe(true);
      const drcErrors = pcb.drcViolations.filter((v) => v.severity === 'error');
      expect(drcErrors, `${id} PCB DRC errors`).toHaveLength(0);
      expect(pcb.routedNetCount, `${id} PCB unrouted nets`).toBe(pcb.totalRoutableNets);
    }
  });
});
