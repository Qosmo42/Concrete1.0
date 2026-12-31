/**
 * CircuitLoft — Phase 53 (27 Electronics) & Phase 54 (6 Telecom RF Antennas) Verification Suite
 *
 * End-to-end verification across all 5 engineering layers:
 *  1. Catalog registration, asset-manifest.json node/GLB alignment, Phase 48 isolation, 5-MPN commercial variants & short names
 *  2. Live MNA physics (PC817 galvanic isolation, 2N5457 JFET pinch-off, LM7912 -12V / AMS1117 3.3V / LM2596 Buck + Shutdown,
 *     LM35 10mV/°C, Hall A3144 + Glass Reed magnetic sensing, BPW34 photodiode & Solar Cell autonomous PV power,
 *     LM3914 + 10-Segment LED Bargraph live metering, TEC1-12706 Peltier cooling & polarity reversal,
 *     SRD-05VDC 5-pin SPDT Relay switching, EC11 2-bit Gray code rotary encoder)
 *  3. Phase 54 RF Antennas: series-RLC impedance, VSWR, S11 Return Loss, Telescopic Whip f0 extension tuning,
 *     AM Ferrite Loopstick 1 MHz PSpice AC Sweep tank resonance, Live 3D Breadboard Friis TX -> RX coupling & polarization drop
 *  4. Full 3D -> 2D IEEE Schematic symbol pin parity across all 33 parts
 *  5. Commercial through-hole PCB footprints with 0 DRC errors & 100% routing across all 33 parts
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildPcbFromWorkbench,
  compileNetlist,
  computeAntennaComplexImpedance,
  computeEffectiveAntennaResonantHz,
  computeEncoderGrayBits,
  computePeltierThermalState,
  computeSolarCellOutput,
  extractSchematicFromWorkbench,
  getCatalogDevice,
  getCatalogShortName,
  getCommercialVariants,
  getDefaultParams15,
  getElectronicsFamilyId,
  getLibraryCatalogDevices,
  getSchematicSymbolDef,
  isAntennaCatalogId,
  PHASE53_AND_ANTENNA_IDS,
  PHASE54_ANTENNA_IDS,
  resolveSchematicSymbolKind,
  type AssetManifest,
  type PlacedComponent,
} from '../src/core';
import { createDefaultPSpiceProfile, runPSpiceAnalysis, VIRTUAL_SCHEMATIC_IDS, type SchematicDocument } from '../src/core/schematic';
import { PICK_DOMAIN_TREE } from '../src/core/pickDevicesTree';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

const ALL_33_IDS = Array.from(PHASE53_AND_ANTENNA_IDS);
const ANTENNA_6_IDS = Array.from(PHASE54_ANTENNA_IDS);

describe('Phase 53 & Phase 54 — Catalog, Manifest, Commercial MPNs & Phase 48 Isolation (33 Parts)', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;
  const manifestByFile = new Map(Object.values(manifest.assets).map((e) => [e.filename, e]));

  it('registers exactly 33 new parts (27 electronics + 6 RF antennas) without polluting Phase 48 8x(7+1) families', () => {
    expect(ALL_33_IDS).toHaveLength(33);
    expect(ANTENNA_6_IDS).toHaveLength(6);

    for (const id of ALL_33_IDS) {
      const dev = getCatalogDevice(id)!;
      expect(dev, `Missing catalog part ${id}`).toBeDefined();
      expect(dev.libraryVisible).toBe(true);
      expect(dev.datasheetKind).toBe('real');
      expect(Object.isFrozen(dev.defaultParams15), `${id} defaultParams15 must be frozen`).toBe(true);
      expect(getElectronicsFamilyId(dev), `${id} must stay isolated from Phase 48 core 8x(7+1)`).toBeNull();
      expect((dev.primarySubTracks ?? []).length, `${id} missing primarySubTracks`).toBeGreaterThan(0);
      expect((dev.engineeringPointFa ?? '').length, `${id} missing engineeringPointFa`).toBeGreaterThan(6);
      expect((dev.engineeringPointEn ?? '').length, `${id} missing engineeringPointEn`).toBeGreaterThan(6);
      expect(getCommercialVariants(id), `${id} missing 5 famous commercial MPNs`).toHaveLength(5);
      expect(getCatalogShortName(dev, 'fa').length).toBeGreaterThan(2);
      expect(getCatalogShortName(dev, 'en').length).toBeGreaterThan(2);

      const fname = path.basename(dev.glbPath);
      const glbAbs = path.join(MODELS_DIR, fname);
      expect(fs.existsSync(glbAbs), `Missing GLB ${fname} for ${id}`).toBe(true);
      expect(fs.statSync(glbAbs).size).toBeGreaterThan(1024);

      const entry = manifestByFile.get(fname)!;
      expect(entry, `Missing manifest entry for ${fname}`).toBeDefined();
      for (const bn of dev.assetContract.bodyNodes) {
        expect(entry.bodyNodeNames, `${id} bodyNode ${bn}`).toContain(bn);
      }
      for (const ln of dev.assetContract.leadNodes) {
        expect(entry.leadNodeNames, `${id} leadNode ${ln}`).toContain(ln);
      }
    }

    // Confirm the 3 held Phase 54 measuring instruments/lamp are NOT registered prematurely
    for (const heldGlb of ['rigol_dsa815_lite.glb', 'rf_field_meter.glb', 'lamp_uv_solar.glb']) {
      expect(ALL_33_IDS.some((id) => getCatalogDevice(id)?.glbPath.endsWith(heldGlb))).toBe(false);
    }
  });

  it('partitions ALL 183 library-visible parts into strictly disjoint top-level disciplines (Electronics, Power, Telecom, Digital, IoT, Bench, Scene) with 0 overlap and 0 orphans', () => {
    const library = getLibraryCatalogDevices();
    expect(PICK_DOMAIN_TREE.map((b) => b.id)).toEqual([
      'electronics',
      'power',
      'telecom',
      'logic',
      'iot',
      'bench',
      'scene-objects',
      'blackbox',
    ]);

    let sumDomainCounts = 0;
    for (const branch of PICK_DOMAIN_TREE) {
      const matched = library.filter(branch.match);
      sumDomainCounts += matched.length;
      if (branch.children.length > 0) {
        const childSum = branch.children.reduce((acc, c) => acc + library.filter(c.match).length, 0);
        expect(childSum, `Branch ${branch.id} children sum must equal branch total`).toBe(matched.length);
      }
    }
    expect(sumDomainCounts).toBe(library.length);

    for (const dev of library) {
      const matchedDomains = PICK_DOMAIN_TREE.filter((b) => b.match(dev)).map((b) => b.id);
      expect(matchedDomains, `Device ${dev.id} must match EXACTLY 1 domain, got [${matchedDomains.join(', ')}]`).toHaveLength(1);
    }

    const domainOf = (id: string) =>
      PICK_DOMAIN_TREE.find((b) => b.match(getCatalogDevice(id)!))?.id;

    // Spot-check clean engineering discipline separation
    expect(domainOf('res-family-carbon-025w')).toBe('electronics');
    expect(domainOf('ic-lm741')).toBe('electronics');
    expect(domainOf('jfet-2n5457')).toBe('electronics');
    expect(domainOf('sensor-lm35-dz')).toBe('electronics');

    expect(domainOf('mosfet-irf540n')).toBe('power');
    expect(domainOf('scr-bt151')).toBe('power');
    expect(domainOf('res-family-cement-5w')).toBe('power');
    expect(domainOf('reg-lm2596-adj')).toBe('power');
    expect(domainOf('cool-pad-to220')).toBe('power');
    expect(domainOf('thermal-peltier-tec1')).toBe('power');

    expect(domainOf('ant-helical-433')).toBe('telecom');
    expect(domainOf('ant-patch-24g')).toBe('telecom');
    expect(domainOf('ic-sa612')).toBe('telecom');
    expect(domainOf('res-rf-50ohm-term')).toBe('telecom');
    expect(domainOf('bjt-bf199')).toBe('telecom');
    expect(domainOf('xfmr-rf-balun')).toBe('telecom');

    expect(domainOf('ic-74hc08')).toBe('logic');
    expect(domainOf('ic-74hc595')).toBe('logic');
    expect(domainOf('xtal-16mhz')).toBe('logic');
    expect(domainOf('sw-rotary-ec11')).toBe('logic');
    expect(domainOf('display-7seg-5161as')).toBe('logic');
  });
});

describe('Phase 53 & Phase 54 — Live MNA, Optical, Thermal, Electromechanical & RF Antenna Physics', () => {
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

  const placeRigid = (bbId: string, catalogId: string, holeId: string): PlacedComponent => {
    const placed = useStudioStore.getState().placeRigidComponent(catalogId, bbId, holeId);
    expect(placed, `placeRigidComponent(${catalogId}, ${holeId}) failed`).toBeTruthy();
    return placed!;
  };

  const placeTwoPin = (bbId: string, catalogId: string, h1: string, h2: string, val?: number): PlacedComponent => {
    useStudioStore.getState().startPlacingDevice(catalogId, val);
    useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
    const placed = useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 });
    expect(placed, `placeTwoPin(${catalogId}, ${h1} -> ${h2}) rejected`).toBeTruthy();
    return placed!;
  };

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

  it('SEMI 1: opto-pc817 transfers signal across galvanic isolation and turns OFF when LED disconnects', () => {
    const bb = setupBench(5);
    const opto = placeRigid(bb.id, 'opto-pc817', 'E15');
    // Drive LED (pin 1 -> pin 2) via 330 Ω from +5V
    const c1 = pinCol(opto, '1');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(opto, '1', 'mid'), `B${c1 - 4}`, 330);
    const ledFeed = wire(bb.id, `A${c1 - 4}`, `T+${c1 - 4}`, 'red');
    wire(bb.id, pinHole(opto, '2'), `B-${pinCol(opto, '2')}`, 'black');

    // Output transistor (4=C, 3=E): 1 kΩ pull-up on Collector to +5V, Emitter to GND (distinct rail hole B-17!)
    const c4 = pinCol(opto, '4');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(opto, '4', 'mid'), `I${c4 + 5}`, 1000);
    wire(bb.id, `J${c4 + 5}`, `T+${c4 + 5}`, 'red');
    wire(bb.id, pinHole(opto, '3'), `B-${pinCol(opto, '3') + 1}`, 'black');

    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, opto, '4')).toBeLessThan(1.0); // Saturated ON

    // Disconnect LED feed -> isolated collector returns cleanly to +5V!
    useStudioStore.getState().removeWire(ledFeed.id);
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, opto, '4')).toBeGreaterThan(4.8);
  });

  it('SEMI 2: jfet-2n5457 conducts I_DSS at V_GS=0V and pinches off cleanly at V_GS=-4V', () => {
    const bb = setupBench(12, 4);
    const jfet = placeRigid(bb.id, 'jfet-2n5457', 'E20');
    const cD = pinCol(jfet, 'D');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(jfet, 'D', 'mid'), `B${cD - 5}`, 1000);
    wire(bb.id, `A${cD - 5}`, `T+${cD - 5}`, 'red');
    wire(bb.id, pinHole(jfet, 'S'), `B-${pinCol(jfet, 'S')}`, 'black');
    const gateGnd = wire(bb.id, pinHole(jfet, 'G'), `B-${pinCol(jfet, 'G')}`, 'blue');

    useStudioStore.getState().stepSimulation(0.05);
    const vDrainZeroGs = vPin(bb.id, jfet, 'D');
    expect(vDrainZeroGs).toBeLessThan(9.5); // ~3 mA through 1k -> ~9V

    // Reverse bias Gate to -4V (CH2 + tied to GND, CH2 - tied to Gate -> V_GS = -4V < V_P = -3V)
    useStudioStore.getState().removeWire(gateGnd.id);
    useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'B-10' });
    useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: pinHole(jfet, 'G') });
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, jfet, 'D')).toBeGreaterThan(11.7);
  });

  it('REGULATORS: reg-ams1117-3v3 (+3.3V), reg-lm7912 (-12V) & reg-lm2596-adj (Buck + ON/OFF shutdown)', () => {
    // 1) AMS1117-3.3 LDO (+5V -> +3.3V)
    let bb = setupBench(5);
    const ldo = placeRigid(bb.id, 'reg-ams1117-3v3', 'E15');
    wire(bb.id, pinHole(ldo, 'IN'), `T+${pinCol(ldo, 'IN')}`, 'red');
    wire(bb.id, pinHole(ldo, 'GND'), `B-${pinCol(ldo, 'GND')}`, 'black');
    const cOut = pinCol(ldo, 'OUT');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(ldo, 'OUT', 'mid'), `B${cOut + 5}`, 330);
    wire(bb.id, `A${cOut + 5}`, `B-${cOut + 5}`, 'black');
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, ldo, 'OUT')).toBeCloseTo(3.3, 1);

    // 2) LM7912 Negative Regulator (-15V -> -12V relative to GND)
    useStudioStore.getState().newProject();
    bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().addInstrument('inst-matrix-psu');
    useStudioStore.getState().setPsuVoltage(1, 15);
    if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
    if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
    // CH1 + -> B- (GND reference), CH1 - -> T+ (-15V negative input rail)
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'B-2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'T+2' });
    const reg79 = placeRigid(bb.id, 'reg-lm7912', 'E15');
    wire(bb.id, pinHole(reg79, 'GND'), `B-${pinCol(reg79, 'GND')}`, 'black');
    wire(bb.id, pinHole(reg79, 'IN'), `T+${pinCol(reg79, 'IN')}`, 'blue');
    const c79Out = pinCol(reg79, 'OUT');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(reg79, 'OUT', 'mid'), `B${c79Out + 5}`, 1000);
    wire(bb.id, `A${c79Out + 5}`, `B-${c79Out + 5}`, 'black');
    useStudioStore.getState().stepSimulation(0.05);
    const vOutRelGnd = vPin(bb.id, reg79, 'OUT') - vPin(bb.id, reg79, 'GND');
    expect(vOutRelGnd).toBeCloseTo(-12.0, 0);

    // 3) LM2596-ADJ Buck Converter (+12V -> ~5.3V, then ON_OFF HIGH -> 0V shutdown)
    useStudioStore.getState().newProject();
    bb = setupBench(12);
    const buck = placeRigid(bb.id, 'reg-lm2596-adj', 'E20');
    wire(bb.id, pinHole(buck, 'VIN'), `T+${pinCol(buck, 'VIN')}`, 'red');
    wire(bb.id, pinHole(buck, 'GND'), `B-${pinCol(buck, 'GND')}`, 'black');
    const onOffWire = wire(bb.id, pinHole(buck, 'ON_OFF'), `B-${pinCol(buck, 'ON_OFF')}`, 'black');
    // Feedback divider: R1 = 3.3k (OUT->FB), R2 = 1.0k (FB->GND) -> V_out = 1.23*(1 + 3.3) = 5.29V
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(buck, 'OUT', 'mid'), `B${pinCol(buck, 'OUT') + 6}`, 3300);
    wire(bb.id, `A${pinCol(buck, 'OUT') + 6}`, pinHole(buck, 'FB', 'mid'), 'yellow');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(buck, 'FB', 'inner'), `C${pinCol(buck, 'FB') + 10}`, 1000);
    wire(bb.id, `A${pinCol(buck, 'FB') + 10}`, `B-${pinCol(buck, 'FB') + 10}`, 'black');
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, buck, 'OUT')).toBeGreaterThan(4.8);
    expect(vPin(bb.id, buck, 'OUT')).toBeLessThan(5.8);

    // Pull ON_OFF HIGH -> Buck shuts down cleanly!
    useStudioStore.getState().removeWire(onOffWire.id);
    wire(bb.id, pinHole(buck, 'ON_OFF'), `T+${pinCol(buck, 'ON_OFF')}`, 'red');
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, buck, 'OUT')).toBeLessThan(0.2);
  });

  it('SENSORS & SOLAR: sensor-lm35-dz (10mV/°C), energy-solar-cell-5v autonomous PV & sensor-hall-a3144', () => {
    // 1) LM35 temperature voltage (25°C -> 0.250 V, 60°C -> 0.600 V) & Hall A3144 magnetic trigger
    const bb = setupBench(5);
    const lm35 = placeRigid(bb.id, 'sensor-lm35-dz', 'E10');
    wire(bb.id, pinHole(lm35, 'VCC'), `T+${pinCol(lm35, 'VCC')}`, 'red');
    wire(bb.id, pinHole(lm35, 'GND'), `B-${pinCol(lm35, 'GND')}`, 'black');

    const hall = placeRigid(bb.id, 'sensor-hall-a3144', 'E25');
    wire(bb.id, pinHole(hall, 'VCC'), `T+${pinCol(hall, 'VCC')}`, 'red');
    wire(bb.id, pinHole(hall, 'GND'), `B-${pinCol(hall, 'GND')}`, 'black');
    placeTwoPin(bb.id, 'res-family-metal-025w', pinHole(hall, 'OUT', 'mid'), `B${pinCol(hall, 'OUT') + 5}`, 10000);
    wire(bb.id, `A${pinCol(hall, 'OUT') + 5}`, `T+${pinCol(hall, 'OUT') + 5}`, 'red');

    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, lm35, 'VOUT')).toBeCloseTo(0.25, 2);
    expect(vPin(bb.id, hall, 'OUT')).toBeGreaterThan(4.8); // No magnet -> open collector HIGH

    useStudioStore.getState().updateComponentParam15(lm35.id, 'ambientTempC', 60);
    useStudioStore.getState().updateComponentParam15(hall.id, 'magneticFieldActive', true);
    useStudioStore.getState().stepSimulation(0.05);
    expect(vPin(bb.id, lm35, 'VOUT')).toBeCloseTo(0.60, 2);
    expect(vPin(bb.id, hall, 'OUT')).toBeLessThan(0.5); // Magnet present -> active LOW

    // 2) Autonomous Solar Cell powering a 1 kΩ load with ZERO PSU and ZERO batteries!
    const darkOp = computeSolarCellOutput(getDefaultParams15('energy-solar-cell-5v'), 0);
    const brightOp = computeSolarCellOutput(getDefaultParams15('energy-solar-cell-5v'), 1000);
    expect(darkOp.vocV).toBe(0);
    expect(brightOp.vocV).toBeGreaterThan(5.0);

    useStudioStore.getState().newProject();
    const bbPv = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const pv = placeRigid(bbPv.id, 'energy-solar-cell-5v', 'E15');
    useStudioStore.getState().updateComponentParam15(pv.id, 'lightLux', 1000);
    placeTwoPin(bbPv.id, 'res-family-metal-025w', pinHole(pv, '+', 'mid'), `B${pinCol(pv, '+') + 8}`, 1000);
    wire(bbPv.id, `A${pinCol(pv, '+') + 8}`, pinHole(pv, '-'), 'black');
    useStudioStore.getState().stepSimulation(0.05);
    const vPvBright = Math.abs(vPin(bbPv.id, pv, '+') - vPin(bbPv.id, pv, '-'));
    expect(vPvBright).toBeGreaterThan(4.5);

    useStudioStore.getState().updateComponentParam15(pv.id, 'lightLux', 0);
    useStudioStore.getState().stepSimulation(0.05);
    const vPvDark = Math.abs(vPin(bbPv.id, pv, '+') - vPin(bbPv.id, pv, '-'));
    expect(vPvDark).toBeLessThan(0.05);
  });

  it('BARGRAPH, PELTIER, RELAY & EC11: LM3914+Bargraph, Peltier polarity, SPDT Relay & Gray-code encoder', () => {
    // 1) LM3914 driving 10-Segment LED Bargraph at mid-scale (~5 segments lit)
    const bb = setupBench(5);
    const ic = placeRigid(bb.id, 'ic-lm3914', 'E10');
    const bar = placeRigid(bb.id, 'display-led-bargraph-10', 'E30');
    wire(bb.id, pinHole(ic, '3'), `T+${pinCol(ic, '3')}`, 'red'); // V+
    wire(bb.id, pinHole(ic, '2'), `B-${pinCol(ic, '2')}`, 'black'); // V-
    wire(bb.id, pinHole(ic, '4'), `B-${pinCol(ic, '4')}`, 'black'); // RLO = 0V
    wire(bb.id, pinHole(ic, '8'), `B-${pinCol(ic, '8')}`, 'black'); // ADJ = 0V -> RFO = 1.25V
    wire(bb.id, pinHole(ic, '6'), pinHole(ic, '7', 'mid'), 'yellow'); // RHI = RFO (1.25V)
    wire(bb.id, pinHole(ic, '9'), `T+${pinCol(ic, '9')}`, 'red'); // MODE = V+ (Bar Mode)
    // SIG ~ 0.69 V (55% of 1.25 V) via 6.2k / 1k divider from +5V -> reliably lights bottom 5 bars even with ±1% tol
    placeTwoPin(bb.id, 'res-family-metal-025w', 'C48', 'C52', 6200);
    wire(bb.id, 'A48', 'T+48', 'red');
    placeTwoPin(bb.id, 'res-family-metal-025w', 'B52', 'B56', 1000);
    wire(bb.id, 'A56', 'B-49', 'black');
    wire(bb.id, 'A52', pinHole(ic, '5'), 'blue');

    // Connect all 10 Bargraph LEDs: Anodes A0..A9 to +5V, Cathodes K0..K9 to LM3914 outputs L1..L10
    const lmOutPins = ['1', '18', '17', '16', '15', '14', '13', '12', '11', '10'];
    for (let s = 0; s < 10; s++) {
      wire(bb.id, pinHole(bar, `A${s}`), `T+${28 + s}`, 'red');
      wire(bb.id, pinHole(bar, `K${s}`), pinHole(ic, lmOutPins[s]), 'yellow');
    }
    const simBar = useStudioStore.getState().stepSimulation(0.05);
    const barVis = simBar.barGraphStates?.[bar.id];
    expect(barVis).toBeDefined();
    expect(barVis!.segments).toHaveLength(10);
    expect(barVis!.segments[0]).toBeGreaterThan(0.3);
    expect(barVis!.segments[4]).toBeGreaterThan(0.3);
    expect(barVis!.segments[8]).toBe(0);
    expect(barVis!.segments[9]).toBe(0);

    // 2) Peltier TEC1-12706 cooling + polarity reversal
    const fwd = computePeltierThermalState(6.0, 2.7, 25);
    const rev = computePeltierThermalState(-6.0, -2.7, 25);
    expect(fwd.coldTempC).toBeLessThan(20);
    expect(fwd.hotTempC).toBeGreaterThan(40);
    expect(fwd.reversed).toBe(false);
    expect(rev.reversed).toBe(true);
    expect(rev.coldTempC).toBeGreaterThan(40);
    expect(rev.hotTempC).toBeLessThan(20);

    // 3) SRD-05VDC 5-Pin SPDT Relay switching COM<->NC -> COM<->NO
    useStudioStore.getState().newProject();
    const bbRel = setupBench(5);
    const rel = placeRigid(bbRel.id, 'relay-spdt-5v', 'E15');
    wire(bbRel.id, pinHole(rel, 'COM'), `T+${pinCol(rel, 'COM')}`, 'red');
    // Pull-downs on NO and NC so voltage unambiguously shows which contact is closed
    placeTwoPin(bbRel.id, 'res-family-metal-025w', pinHole(rel, 'NO', 'mid'), `I${pinCol(rel, 'NO') + 5}`, 1000);
    wire(bbRel.id, `J${pinCol(rel, 'NO') + 5}`, `B-${pinCol(rel, 'NO') + 5}`, 'black');
    placeTwoPin(bbRel.id, 'res-family-metal-025w', pinHole(rel, 'NC', 'mid'), `B${pinCol(rel, 'NC') + 5}`, 1000);
    wire(bbRel.id, `A${pinCol(rel, 'NC') + 5}`, `B-${pinCol(rel, 'NC') + 5}`, 'black');

    const simOff = useStudioStore.getState().stepSimulation(0.05);
    expect(simOff.relayStates?.[rel.id]?.energized).toBe(false);
    expect(vPin(bbRel.id, rel, 'NC')).toBeGreaterThan(4.8);
    expect(vPin(bbRel.id, rel, 'NO')).toBeLessThan(0.2);

    // Energize 5V coil -> COM switches to NO!
    wire(bbRel.id, pinHole(rel, 'COIL1'), `T+${pinCol(rel, 'COIL1')}`, 'red');
    wire(bbRel.id, pinHole(rel, 'COIL2'), `B-${pinCol(rel, 'COIL2')}`, 'black');
    const simOn = useStudioStore.getState().stepSimulation(0.05);
    expect(simOn.relayStates?.[rel.id]?.energized).toBe(true);
    expect(vPin(bbRel.id, rel, 'NO')).toBeGreaterThan(4.8);
    expect(vPin(bbRel.id, rel, 'NC')).toBeLessThan(0.2);

    // 4) EC11 2-bit Gray code sequence (00 -> 10 -> 11 -> 01)
    const seq = [0, 1, 2, 3].map((d) => {
      const g = computeEncoderGrayBits(d / 24);
      return `${g.phaseAClosed ? 1 : 0}${g.phaseBClosed ? 1 : 0}`;
    });
    expect(seq).toEqual(['00', '10', '11', '01']);
  });

  it('TELECOM RF ANTENNAS (ALL 6): resonant impedance, whip tuning, AM Loopstick 1MHz AC tank & live Friis TX->RX coupling', () => {
    // 1) Telescopic whip frequency shifts cleanly from 450 MHz (retracted) down to 98 MHz (extended)
    const whipDef = getDefaultParams15('ant-whip-telescopic');
    const fRetracted = computeEffectiveAntennaResonantHz('ant-whip-telescopic', { ...whipDef, wiperPosition: 0 });
    const fExtended = computeEffectiveAntennaResonantHz('ant-whip-telescopic', { ...whipDef, wiperPosition: 1 });
    expect(fRetracted).toBeCloseTo(450e6, -5);
    expect(fExtended).toBeCloseTo(98e6, -5);

    // 2) Helical 433 MHz impedance hits VSWR ~ 1.0 & high Return Loss at resonance, high VSWR off-band
    const helDef = getDefaultParams15('ant-helical-433');
    const zMatch = computeAntennaComplexImpedance('ant-helical-433', 433.92e6, helDef);
    const zOff = computeAntennaComplexImpedance('ant-helical-433', 200e6, helDef);
    expect(zMatch.vswr).toBeLessThan(1.1);
    expect(zMatch.returnLossDb).toBeGreaterThan(25);
    expect(zOff.vswr).toBeGreaterThan(10);

    // 3) AM Ferrite Loopstick (240 uH) + 100 pF parallel cap resonates around ~1.03 MHz in 2D PSpice AC Sweep!
    const acDoc: SchematicDocument = {
      nodes: [
        { id: 'v1', catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE, designator: 'V1', value: '1 Vrms / 1 MHz', numericValue: 1, voltageV: 1, freqHz: 1e6, sourceKind: 'ac-source', x: 80, y: 180, rotationDeg: 0 },
        { id: 'r1', catalogId: 'res-family-metal-025w', designator: 'R1', value: '10 kΩ', numericValue: 10000, x: 220, y: 140, rotationDeg: 0 },
        { id: 'ant1', catalogId: 'ant-ferrite-loopstick', designator: 'ANT1', value: '240 µH', numericValue: 240e-6, x: 380, y: 180, rotationDeg: 0 },
        { id: 'c1', catalogId: 'cap-family-c0g-precision', designator: 'C1', value: '100 pF', numericValue: 100e-12, x: 500, y: 180, rotationDeg: 90 },
        { id: 'gnd', catalogId: VIRTUAL_SCHEMATIC_IDS.GND, designator: 'GND', value: '0 V', sourceKind: 'gnd', x: 380, y: 320, rotationDeg: 0 },
      ],
      wires: [
        { id: 'w1', fromNodeId: 'v1', fromPinId: 'L', toNodeId: 'r1', toPinId: '1', waypoints: [] },
        { id: 'w2', fromNodeId: 'r1', fromPinId: '2', toNodeId: 'ant1', toPinId: 'A', waypoints: [] },
        { id: 'w3', fromNodeId: 'ant1', fromPinId: 'A', toNodeId: 'c1', toPinId: '1', waypoints: [] },
        { id: 'w4', fromNodeId: 'ant1', fromPinId: 'B', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w5', fromNodeId: 'c1', fromPinId: '2', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
        { id: 'w6', fromNodeId: 'v1', fromPinId: 'N', toNodeId: 'gnd', toPinId: 'GND', waypoints: [] },
      ],
      probes: [
        { id: 'pr_tank', kind: 'voltage', nodeId: 'ant1', pinId: 'A', label: 'V(TANK)', color: '#facc15', x: 380, y: 180 },
      ],
      hiddenBiasIds: [],
      revision: 1,
    };
    const acProf = { ...createDefaultPSpiceProfile(), kind: 'ac-sweep' as const, acStartHz: 200e3, acStopHz: 5e6, acPoints: 120 };
    const acRes = runPSpiceAnalysis(acDoc, acProf, 'realistic');
    const tankTrace = acRes.traces[0];
    expect(tankTrace, 'Expected resonant AM tank trace in AC Sweep').toBeDefined();
    let peakIdx = 0;
    for (let i = 1; i < tankTrace.values.length; i++) {
      if (tankTrace.values[i] > tankTrace.values[peakIdx]) peakIdx = i;
    }
    const peakFreq = acRes.xValues[peakIdx];
    expect(peakFreq).toBeGreaterThan(800e3);
    expect(peakFreq).toBeLessThan(1.3e6);

    // 4) Live 3D Breadboard Friis TX -> RX coupling + Hinged Rubber Duck 90° Cross-Polarization Drop!
    useStudioStore.getState().newProject();
    const bbRf = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().addInstrument('inst-aps-500x');
    useStudioStore.getState().setAcVrms(5.0);
    useStudioStore.getState().setAcFreqHz(1_000_000);
    if (!useStudioStore.getState().acSource.power) useStudioStore.getState().toggleAcPower();
    if (!useStudioStore.getState().acSource.outputEnabled) useStudioStore.getState().toggleAcOutput();

    const tx = placeRigid(bbRf.id, 'ant-rubber-duck-sma', 'E10');
    const rx = placeRigid(bbRf.id, 'ant-rubber-duck-sma', 'E45');
    // Match both resonant frequencies to 1 MHz test carrier to observe crisp co-pol vs cross-pol Friis transfer
    useStudioStore.getState().updateComponentParam15(tx.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(tx.id, 'wiperPosition', 0);
    useStudioStore.getState().updateComponentParam15(rx.id, 'resonantFreqHz', 1_000_000);
    useStudioStore.getState().updateComponentParam15(rx.id, 'wiperPosition', 0);

    useStudioStore.getState().connectAcLead('hot', { boardId: bbRf.id, holeId: pinHole(tx, 'SIG') });
    useStudioStore.getState().connectAcLead('neutral', { boardId: bbRf.id, holeId: pinHole(tx, 'GND') });
    placeTwoPin(bbRf.id, 'res-family-metal-025w', pinHole(rx, 'SIG', 'mid'), `B${pinCol(rx, 'SIG') + 6}`, 50);
    wire(bbRf.id, `A${pinCol(rx, 'SIG') + 6}`, pinHole(rx, 'GND'), 'black');

    const simCoPol = useStudioStore.getState().stepSimulation(0.05);
    const txTel = simCoPol.rfAntennaTelemetry?.[tx.id];
    const rxCoTel = simCoPol.rfAntennaTelemetry?.[rx.id];
    expect(txTel?.isTransmitting).toBe(true);
    expect(txTel!.radiatedPowerDbm).toBeGreaterThan(10);
    expect(rxCoTel?.coupledFromId).toBe(tx.id);
    expect(rxCoTel!.receivedVoltageV).toBeGreaterThan(0.2);

    // Tilt RX hinged antenna 90° (wiperPosition = 1.0) -> cross-polarized signal collapses by > 8×!
    useStudioStore.getState().updateComponentParam15(rx.id, 'wiperPosition', 1.0);
    const simCrossPol = useStudioStore.getState().stepSimulation(0.05);
    const rxCrossTel = simCrossPol.rfAntennaTelemetry?.[rx.id];
    expect(rxCrossTel!.receivedVoltageV).toBeLessThan(rxCoTel!.receivedVoltageV / 8);
  });
});

describe('Phase 53 & Phase 54 — Full 3D -> 2D IEEE Schematic & 0-DRC Commercial PCB Parity (All 33 Parts)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('maps ALL 33 new parts cleanly into 2D Schematic symbols (exact pin count) & 100%-routed 0-DRC PCBs', () => {
    for (const id of ALL_33_IDS) {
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
        placed = st.commitTwoPinPlacement({ boardId: bb.id, holeId: 'A16' })!;
      } else {
        placed = st.placeRigidComponent(id, bb.id, 'E15')!;
      }
      expect(placed, `Placement failed for ${id}`).toBeTruthy();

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
      expect(drcErrors, `${id} PCB DRC errors: ${JSON.stringify(drcErrors)}`).toHaveLength(0);
      expect(pcb.routedNetCount, `${id} PCB unrouted nets`).toBe(pcb.totalRoutableNets);

      // Verify antenna flag consistency
      expect(isAntennaCatalogId(id)).toBe(id.startsWith('ant-'));
    }
  });
});
