/**
 * CircuitLoft — Power Electronics Cooling Pads (`cool-pad-to220`, `cool-pad-board`),
 * Miniature BLDC Cooling Fans (`fan-mini-2010-5v`, `fan-mini-3010-5v`, `motor-bldc-fan-12v`),
 * Fan-on-Pad Docking, Forced-Convection Thermal Cooling & Proportional Candle Wind-Blowout Suite
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildPcbFromWorkbench,
  CANDLE_BLOWOUT_WIND_THRESHOLD,
  checkWorkbenchEntityCollision,
  compileNetlist,
  computeCandleWindState,
  computeCompanionFanPose,
  computeComponentThermalCooling,
  computeCoolingFanRpm,
  computeFanMountElevationY,
  COOL_PAD_BOARD_TOP_Y,
  COOLING_FAN_IDS,
  COOLING_FAN_SPECS,
  COOLING_PAD_IDS,
  evaluateFanJetAtPoint,
  extractSchematicFromWorkbench,
  getCatalogDevice,
  getCatalogShortName,
  getCommercialVariants,
  isCoolingFanCatalogId,
  isCoolingPadCatalogId,
  SCENE_OBJECT_SPECS,
  searchCatalog,
  type AssetManifest,
  type BenchModule,
  type JumperWire,
  type MotorVisualState,
  type PlacedComponent,
  type PlacedSceneObject,
} from '../src/core';
import {
  computeOpticalLdrEffectiveLux,
  resolveLdrWorldPosition,
  stepLiveWorkbenchSimulation,
} from '../src/core/simulation';
import { AMBIENT_TEMP_C } from '../src/core/simulation/thermal';
import {
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
} from '../src/store/helpers/storeTypes';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(PROJECT_ROOT, 'public', 'models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

function ensurePsuOn() {
  const st = useStudioStore.getState();
  if (!st.psu.power) st.togglePsuPower();
  if (!useStudioStore.getState().psu.outputEnabled) st.togglePsuOutput();
}

function wireFanAndStep(catalogId: string, volts: number, reversed = false) {
  const st = useStudioStore.getState();
  st.newProject();
  const bb = st.addBenchModule('bb-830')!;
  st.addInstrument('inst-matrix-psu');
  const fan = st.placeBenchComponent(catalogId, 0.14, 0.06, 0)!;
  st.setPsuVoltage(1, volts);
  st.setPsuCurrentLimit(1, 2.0);
  ensurePsuOn();
  st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
  st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
  st.addWire({
    start: { boardId: '__comp__', holeId: `${fan.id}:${reversed ? '-' : '+'}` },
    end: { boardId: bb.id, holeId: 'T+4' },
    style: 'arched',
    color: 'red',
    waypoints: [],
  });
  st.addWire({
    start: { boardId: '__comp__', holeId: `${fan.id}:${reversed ? '+' : '-'}` },
    end: { boardId: bb.id, holeId: 'B-4' },
    style: 'arched',
    color: 'black',
    waypoints: [],
  });
  const res = st.stepSimulation(0.05);
  return {
    fan,
    tel: res.components[fan.id]!,
    motor: res.motorStates?.[fan.id]!,
  };
}

describe('Power Electronics Cooling Pads & Miniature Cooling Fans — Catalog, Assets & UI Wiring', () => {
  it('registers all 4 new cooling/fan devices with power sub-track, GLBs on disk, manifest entries, 5 MPNs & short names', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as AssetManifest;

    const expectedNew = [
      { id: 'cool-pad-to220', assetId: 'cool_pad_to220', isFan: false },
      { id: 'cool-pad-board', assetId: 'cool_pad_board', isFan: false },
      { id: 'fan-mini-2010-5v', assetId: 'fan_mini_2010_5v', isFan: true },
      { id: 'fan-mini-3010-5v', assetId: 'fan_mini_3010_5v', isFan: true },
    ] as const;

    for (const item of expectedNew) {
      const dev = getCatalogDevice(item.id);
      expect(dev, `catalog entry ${item.id}`).toBeDefined();
      expect(dev!.primarySubTracks).toContain('power');
      expect(dev!.glbPath).toBe(`/models/${item.assetId}.glb`);

      const mEntry = manifest.assets[item.assetId];
      expect(mEntry, `asset-manifest entry for ${item.assetId}`).toBeDefined();
      const glbPath = path.join(MODELS_DIR, mEntry.filename);
      expect(fs.existsSync(glbPath), `GLB exists for ${item.id}: ${glbPath}`).toBe(true);
      expect(fs.statSync(glbPath).size).toBeGreaterThan(20_000);
      expect(Math.abs(mEntry.boundingBox.min[1])).toBeLessThan(0.0005);

      if (item.isFan) {
        expect(mEntry.bodyNodeNames).toContain('Motor_Shaft');
        expect(mEntry.pins).toHaveLength(2);
      }

      const variants = getCommercialVariants(item.id);
      expect(variants, `${item.id} commercial variants`).toHaveLength(5);
      expect(getCatalogShortName(dev!, 'fa').length).toBeGreaterThan(2);
      expect(getCatalogShortName(dev!, 'en').length).toBeGreaterThan(2);
    }

    // Power sub-track discoverability via bilingual search
    expect(searchCatalog('کولینگ').map((d) => d.id)).toEqual(
      expect.arrayContaining(['cool-pad-to220', 'cool-pad-board'])
    );
    expect(searchCatalog('heatsink').map((d) => d.id)).toContain('cool-pad-to220');
    expect(searchCatalog('2010').map((d) => d.id)).toContain('fan-mini-2010-5v');
    expect(searchCatalog('3010').map((d) => d.id)).toContain('fan-mini-3010-5v');

    // Type guards cover all cooling pads & fans
    for (const pid of COOLING_PAD_IDS) expect(isCoolingPadCatalogId(pid)).toBe(true);
    for (const fid of COOLING_FAN_IDS) expect(isCoolingFanCatalogId(fid)).toBe(true);
    expect(isCoolingPadCatalogId('fan-mini-2010-5v')).toBe(false);
    expect(isCoolingFanCatalogId('cool-pad-board')).toBe(false);

    // Picker & context menu wiring source checks
    const pickerTreeSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'core', 'pickDevicesTree.ts'),
      'utf8'
    );
    const pickerSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PickDevicesModal.tsx'),
      'utf8'
    );
    expect(pickerSrc).toContain('PICK_DOMAIN_TREE');
    expect(pickerTreeSrc).toContain("id: 'sub:power-cooling'");
    expect(pickerTreeSrc).toContain('pick-cat-power-cooling');

    const ctxSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'ComponentContextMenu.tsx'),
      'utf8'
    );
    expect(ctxSrc).toContain('data-testid="ctx-attach-fan"');
    expect(ctxSrc).toContain('computeCompanionFanPose');
  });

  it('skips 0-pin mechanical cooling pads in 2D Schematic/PCB while keeping mini cooling fans 100% DRC-clean', () => {
    const st = useStudioStore.getState();
    st.newProject();
    const bb = st.addBenchModule('bb-830')!;
    st.addInstrument('inst-matrix-psu');
    st.placeBenchComponent('cool-pad-board', 0.16, 0.08, 0);
    st.placeBenchComponent('cool-pad-to220', 0.04, 0.09, 0);
    const fan = st.placeBenchComponent('fan-mini-3010-5v', 0.16, 0.08, 0)!;
    st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
    st.addWire({
      start: { boardId: '__comp__', holeId: `${fan.id}:+` },
      end: { boardId: bb.id, holeId: 'T+4' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    st.addWire({
      start: { boardId: '__comp__', holeId: `${fan.id}:-` },
      end: { boardId: bb.id, holeId: 'B-4' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });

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
      multimeter: snap.multimeter,
      rigol: snap.rigol,
      netlist,
    });
    expect(sch.nodes.some((n) => n.catalogId === 'fan-mini-3010-5v')).toBe(true);
    expect(sch.nodes.some((n) => n.catalogId === 'cool-pad-board')).toBe(false);
    expect(sch.nodes.some((n) => n.catalogId === 'cool-pad-to220')).toBe(false);

    const pcb = buildPcbFromWorkbench({
      components: snap.components,
      netlist,
      psu: snap.psu,
      acSource: snap.acSource,
    });
    expect(pcb.footprints.some((fp) => fp.catalogId === 'fan-mini-3010-5v')).toBe(true);
    expect(pcb.footprints.some((fp) => fp.catalogId === 'cool-pad-board')).toBe(false);
    expect(pcb.drcViolations.filter((v) => v.severity === 'error')).toHaveLength(0);
  });
});

describe('Miniature BLDC Cooling Fans — Electrical Startup, RPM & Reverse-Polarity Protection', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('simulates fan-mini-2010-5v (20mm 5V): stalled below 2.2V, ~9500 RPM @ 5V, blocked on reverse polarity', () => {
    const low = wireFanAndStep('fan-mini-2010-5v', 1.5);
    expect(low.motor.rpm).toBe(0);
    expect(low.motor.stalled).toBe(true);

    const mid = wireFanAndStep('fan-mini-2010-5v', 3.5);
    expect(mid.motor.rpm).toBeGreaterThan(4500);
    expect(mid.motor.rpm).toBeLessThan(7000);

    const rated = wireFanAndStep('fan-mini-2010-5v', 5.0);
    expect(rated.motor.rpm).toBeGreaterThan(9000);
    expect(rated.motor.rpm).toBeLessThan(10000);
    expect(rated.tel.currentA).toBeGreaterThan(0.08);
    expect(rated.tel.currentA).toBeLessThan(0.18);

    const rev = wireFanAndStep('fan-mini-2010-5v', 5.0, true);
    expect(rev.motor.rpm).toBe(0);
    expect(Math.abs(rev.tel.currentA)).toBeLessThan(0.005);
  });

  it('simulates fan-mini-3010-5v (30mm 5V) and motor-bldc-fan-12v (40mm 12V) with distinct rated RPM curves', () => {
    const low30 = wireFanAndStep('fan-mini-3010-5v', 1.5);
    expect(low30.motor.rpm).toBe(0);

    const rated30 = wireFanAndStep('fan-mini-3010-5v', 5.0);
    expect(rated30.motor.rpm).toBeGreaterThan(7100);
    expect(rated30.motor.rpm).toBeLessThan(7900);
    expect(rated30.tel.currentA).toBeGreaterThan(0.12);
    expect(rated30.tel.currentA).toBeLessThan(0.24);

    const low40 = wireFanAndStep('motor-bldc-fan-12v', 3.0);
    expect(low40.motor.rpm).toBe(0);

    const rated40 = wireFanAndStep('motor-bldc-fan-12v', 12.0);
    expect(rated40.motor.rpm).toBeGreaterThan(5600);
    expect(rated40.motor.rpm).toBeLessThan(6400);

    // Pure RPM helper sanity
    expect(computeCoolingFanRpm('fan-mini-2010-5v', 5.0).rpm).toBe(9500);
    expect(computeCoolingFanRpm('fan-mini-3010-5v', 5.0).rpm).toBe(7500);
    expect(computeCoolingFanRpm('motor-bldc-fan-12v', 12.0).rpm).toBe(6000);
  });
});

describe('Fan-on-Cooling-Pad Docking & Forced-Convection Thermal Cooling Physics', () => {
  it('docks any cooling fan flush on top of cool-pad-board (Y = 12mm) and beside cool-pad-to220 with 0 collision error', () => {
    const boardPad: PlacedComponent = {
      id: 'pad-b1',
      catalogId: 'cool-pad-board',
      designator: 'HS1',
      value: 'CPAD-BOARD',
      rotationDeg: 0,
      pins: [],
      benchPos: [0.16, 0.08],
    };
    const to220Pad: PlacedComponent = {
      id: 'pad-t1',
      catalogId: 'cool-pad-to220',
      designator: 'HS2',
      value: 'HS-TO220',
      rotationDeg: 90,
      pins: [],
      benchPos: [-0.14, 0.08],
    };

    // Mounting elevation over cool-pad-board is exactly +12 mm, and 0 elsewhere
    expect(computeFanMountElevationY('fan-mini-3010-5v', 0.16, 0.08, [boardPad])).toBe(
      COOL_PAD_BOARD_TOP_Y
    );
    expect(computeFanMountElevationY('fan-mini-2010-5v', 0.16, 0.08, [boardPad])).toBe(
      COOL_PAD_BOARD_TOP_Y
    );
    expect(computeFanMountElevationY('fan-mini-3010-5v', 0.3, 0.08, [boardPad])).toBe(0);
    expect(computeFanMountElevationY('cool-pad-to220', 0.16, 0.08, [boardPad])).toBe(0);

    // 1-click companion fan poses
    const boardFanPose = computeCompanionFanPose(boardPad)!;
    expect(boardFanPose.catalogId).toBe('fan-mini-3010-5v');
    expect(boardFanPose.x).toBeCloseTo(0.16, 5);
    expect(boardFanPose.z).toBeCloseTo(0.08, 5);

    const to220FanPose = computeCompanionFanPose(to220Pad)!;
    expect(to220FanPose.catalogId).toBe('fan-mini-2010-5v');
    expect(to220FanPose.rotationDeg).toBe(90);
    // Offset -17mm along local +Z rotated 90° -> world X = -0.14 - 0.017
    expect(to220FanPose.x).toBeCloseTo(-0.157, 4);
    expect(to220FanPose.z).toBeCloseTo(0.08, 4);

    // Collision engine explicitly permits docking a fan on top of cool-pad-board and behind cool-pad-to220!
    const colOnBoard = checkWorkbenchEntityCollision(
      {
        kind: 'bench-component',
        catalogId: 'fan-mini-3010-5v',
        x: boardFanPose.x,
        z: boardFanPose.z,
        rotationDeg: boardFanPose.rotationDeg,
      },
      { modules: [], components: [boardPad], instruments: [], sceneObjects: [] }
    );
    expect(colOnBoard.blocked).toBe(false);

    const colBehindTo220 = checkWorkbenchEntityCollision(
      {
        kind: 'bench-component',
        catalogId: 'fan-mini-2010-5v',
        x: to220FanPose.x,
        z: to220FanPose.z,
        rotationDeg: to220FanPose.rotationDeg,
      },
      { modules: [], components: [to220Pad], instruments: [], sceneObjects: [] }
    );
    expect(colBehindTo220.blocked).toBe(false);
  });

  it('reduces hot component temperature in live MNA simulation with passive cooling pad and even further with spinning fan', () => {
    function runHotResistorThermal(mode: 'none' | 'pad-only' | 'pad-plus-fan') {
      const mod: BenchModule = {
        id: 'bb-1',
        catalogId: 'bb-830',
        kind: 'bb-830',
        label: 'BB1',
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
      };
      // 100 Ω 0.25W resistor across 4.5 V -> P = 0.2025 W (below burnout so steady-state heating is clear)
      const hotR: PlacedComponent = {
        id: 'r-hot',
        catalogId: 'res-family-carbon-025w',
        designator: 'R1',
        value: '100Ω',
        numericValue: 100,
        rotationDeg: 0,
        pins: [
          { pinId: '1', boardId: 'bb-1', holeId: 'J14' },
          { pinId: '2', boardId: 'bb-1', holeId: 'J18' },
        ],
      };

      const components: PlacedComponent[] = [hotR];
      const wires: JumperWire[] = [];

      // Place board cooling pad right along the top edge of the breadboard next to J14..J18
      if (mode === 'pad-only' || mode === 'pad-plus-fan') {
        components.push({
          id: 'pad-board-1',
          catalogId: 'cool-pad-board',
          designator: 'HS1',
          value: 'CPAD-BOARD',
          rotationDeg: 0,
          pins: [],
          benchPos: [-0.038, 0.056],
        });
      }
      if (mode === 'pad-plus-fan') {
        components.push({
          id: 'fan-30-1',
          catalogId: 'fan-mini-3010-5v',
          designator: 'FAN1',
          value: 'FAN-3010',
          rotationDeg: 180,
          pins: [
            { pinId: '+', boardId: '__comp__', holeId: 'fan-30-1:+' },
            { pinId: '-', boardId: '__comp__', holeId: 'fan-30-1:-' },
          ],
          benchPos: [-0.038, 0.056],
        });
        wires.push(
          {
            id: 'w-f1',
            start: { boardId: '__comp__', holeId: 'fan-30-1:+' },
            end: { boardId: 'bb-1', holeId: 'F14' },
            color: 'red',
            style: 'arched',
            waypoints: [],
          },
          {
            id: 'w-f2',
            start: { boardId: '__comp__', holeId: 'fan-30-1:-' },
            end: { boardId: 'bb-1', holeId: 'F18' },
            color: 'black',
            style: 'arched',
            waypoints: [],
          }
        );
      }

      const psu = {
        ...createDefaultPsuState(),
        power: true,
        outputEnabled: true,
        ch1V: 4.5,
        ch1ILim: 2.0,
        posTarget: { boardId: 'bb-1', holeId: 'G14' },
        negTarget: { boardId: 'bb-1', holeId: 'G18' },
      };
      const rigol = createDefaultRigolState();
      const netlist = compileNetlist({
        modules: [mod],
        components,
        wires,
        instruments: [],
        rigol,
      });

      let curComponents = components;
      let prevResult: ReturnType<typeof stepLiveWorkbenchSimulation> | null = null;
      // Step 25s of thermal time to approach steady-state temperature
      for (let step = 0; step < 25; step++) {
        prevResult = stepLiveWorkbenchSimulation({
          modules: [mod],
          components: curComponents,
          netlist,
          psu,
          acSource: createDefaultAcSourceState(),
          multimeter: createDefaultMultimeterState(),
          globalFidelity: 'realistic',
          prevResult,
          dtSec: 1.0,
        });
        curComponents = curComponents.map((c) => {
          const tel = prevResult!.components[c.id];
          return tel ? { ...c, burnedOut: tel.burnedOut } : c;
        });
      }

      return {
        resistorTempC: prevResult!.components['r-hot']!.tempC,
        padTempC: prevResult!.components['pad-board-1']?.tempC ?? AMBIENT_TEMP_C,
        fanRpm: prevResult!.motorStates?.['fan-30-1']?.rpm ?? 0,
      };
    }

    const baseline = runHotResistorThermal('none');
    const passivePad = runHotResistorThermal('pad-only');
    const activeFanOnPad = runHotResistorThermal('pad-plus-fan');

    expect(baseline.resistorTempC).toBeGreaterThan(AMBIENT_TEMP_C + 25);
    // Passive cooling pad cuts temperature rise drastically
    expect(passivePad.resistorTempC).toBeLessThan(baseline.resistorTempC - 12);
    // Cooling pad itself warms up gently from absorbed heat
    expect(passivePad.padTempC).toBeGreaterThan(AMBIENT_TEMP_C + 0.3);
    // Spinning 30mm fan docked on top of the cooling pad cools even further!
    expect(activeFanOnPad.fanRpm).toBeGreaterThan(6000);
    expect(activeFanOnPad.resistorTempC).toBeLessThan(passivePad.resistorTempC - 3);
  });
});

describe('Proportional Candle Wind-Extinguishing Dynamics & LDR Optical Coupling', () => {
  const makeFan = (
    id: string,
    catalogId: (typeof COOLING_FAN_IDS)[number],
    x: number,
    z: number,
    rotationDeg: 0 | 90 | 180 | 270 = 0
  ): PlacedComponent => ({
    id,
    catalogId,
    designator: 'FAN1',
    value: catalogId,
    rotationDeg,
    pins: [],
    benchPos: [x, z],
  });

  const makeCandle = (x: number, z: number, lightEnabled = true): PlacedSceneObject => ({
    id: 'candle-1',
    catalogId: 'obj-light-candle',
    shape: 'light-candle',
    label: 'LIGHT1',
    x,
    y: 0,
    z,
    rotationY: 0,
    dimensionsM: SCENE_OBJECT_SPECS['obj-light-candle'].defaultDimensionsM,
    colorHex: '#f5ead6',
    lightEnabled,
    lightIntensityLux: 450,
    lightFollowCursor: false,
    lightColorHex: '#ffaa44',
  });

  const makeMotorState = (rpm: number): MotorVisualState => ({
    rpm,
    direction: rpm > 0 ? 1 : 0,
    voltageV: rpm > 0 ? 5 : 0,
    currentA: rpm > 0 ? 0.15 : 0,
    shaftAngleRad: 0,
    stalled: false,
  });

  it('scales flame bend, light dimming, and blowout threshold proportionally with fan speed, fan size & distance', () => {
    const fan30 = makeFan('f30', 'fan-mini-3010-5v', 0, 0, 0); // Exhaust points along +Z
    const candleClose = makeCandle(0, 0.08, true);
    const candleFar = makeCandle(0, 0.19, true);

    // 1. Stopped fan -> zero wind, zero bend, no blowout
    const calm = computeCandleWindState(candleClose, [fan30], {
      f30: makeMotorState(0),
    });
    expect(calm.windRatio).toBe(0);
    expect(calm.flameBendRad).toBe(0);
    expect(calm.effectiveLightScale).toBe(1);
    expect(calm.willExtinguish).toBe(false);

    // 2. Low-speed / distant breeze -> flame bends and flickers/dims, but stays lit (< 0.85 threshold)
    const gentleBreeze = computeCandleWindState(candleFar, [fan30], {
      f30: makeMotorState(4500),
    });
    expect(gentleBreeze.windRatio).toBeGreaterThan(0.1);
    expect(gentleBreeze.windRatio).toBeLessThan(CANDLE_BLOWOUT_WIND_THRESHOLD);
    expect(gentleBreeze.flameBendRad).toBeGreaterThan(0.15);
    expect(gentleBreeze.effectiveLightScale).toBeLessThan(0.95);
    expect(gentleBreeze.willExtinguish).toBe(false);
    expect(gentleBreeze.extinguishRatePerSec).toBe(0);

    // 3. Full-speed 30mm fan close to candle -> exceeds threshold and blows out!
    const strongGust = computeCandleWindState(candleClose, [fan30], {
      f30: makeMotorState(COOLING_FAN_SPECS['fan-mini-3010-5v'].ratedRpm),
    });
    expect(strongGust.windRatio).toBeGreaterThanOrEqual(CANDLE_BLOWOUT_WIND_THRESHOLD);
    expect(strongGust.willExtinguish).toBe(true);
    expect(strongGust.extinguishRatePerSec).toBeGreaterThan(0.95);
    expect(strongGust.windDirZ).toBeCloseTo(1, 3);
    expect(strongGust.dominantFanId).toBe('f30');

    // 4. Proportional fan-size hierarchy at same 14 cm distance (40mm > 30mm > 20mm)
    const testCandle = makeCandle(0, 0.14, true);
    const jet20 = evaluateFanJetAtPoint(
      makeFan('f20', 'fan-mini-2010-5v', 0, 0, 0),
      COOLING_FAN_SPECS['fan-mini-2010-5v'].ratedRpm,
      testCandle.x,
      testCandle.z
    );
    const jet30 = evaluateFanJetAtPoint(
      makeFan('f30', 'fan-mini-3010-5v', 0, 0, 0),
      COOLING_FAN_SPECS['fan-mini-3010-5v'].ratedRpm,
      testCandle.x,
      testCandle.z
    );
    const jet40 = evaluateFanJetAtPoint(
      makeFan('f40', 'motor-bldc-fan-12v', 0, 0, 0),
      COOLING_FAN_SPECS['motor-bldc-fan-12v'].ratedRpm,
      testCandle.x,
      testCandle.z
    );
    expect(jet40.windRatio).toBeGreaterThan(jet30.windRatio);
    expect(jet30.windRatio).toBeGreaterThan(jet20.windRatio);
    // At 14 cm: 40mm 12V fan blows candle out, 20mm 5V micro-fan only bends it!
    expect(jet40.windRatio).toBeGreaterThanOrEqual(CANDLE_BLOWOUT_WIND_THRESHOLD);
    expect(jet20.windRatio).toBeLessThan(CANDLE_BLOWOUT_WIND_THRESHOLD);
  });

  it('respects fan exhaust direction (180° away does not blow out) and solid obstacle wind shielding (obj-wall)', () => {
    const candle = makeCandle(0, 0.08, true);

    // Fan rotated 180° -> blows toward -Z, away from candle at +Z
    const fanAway = makeFan('f30-away', 'fan-mini-3010-5v', 0, 0, 180);
    const awayWind = computeCandleWindState(candle, [fanAway], {
      'f30-away': makeMotorState(7500),
    });
    expect(awayWind.windRatio).toBe(0);
    expect(awayWind.willExtinguish).toBe(false);

    // Solid obstacle wall placed directly between fan (0,0) and candle (0,0.08)
    const fanFacing = makeFan('f30-face', 'fan-mini-3010-5v', 0, 0, 0);
    const wall: PlacedSceneObject = {
      id: 'wall-1',
      catalogId: 'obj-wall',
      shape: 'wall',
      label: 'WALL1',
      x: 0,
      y: 0,
      z: 0.04,
      rotationY: 0,
      dimensionsM: [0.09, 0.08, 0.012],
      colorHex: '#cbd5e1',
    };
    const shielded = computeCandleWindState(
      candle,
      [fanFacing],
      { 'f30-face': makeMotorState(7500) },
      [candle, wall]
    );
    expect(shielded.windRatio).toBeLessThan(0.2);
    expect(shielded.willExtinguish).toBe(false);
  });

  it('reduces LDR optical irradiance while wind bends candle and returns to ambient lux once blown out', () => {
    const mod: BenchModule = {
      id: 'bb-1',
      catalogId: 'bb-830',
      kind: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };
    const ldr: PlacedComponent = {
      id: 'ldr-1',
      catalogId: 'sensor-ldr-gl5528',
      designator: 'LDR1',
      value: 'GL5528',
      rotationDeg: 0,
      pins: [
        { pinId: '1', boardId: 'bb-1', holeId: 'E14' },
        { pinId: '2', boardId: 'bb-1', holeId: 'E18' },
      ],
    };
    const ldrPos = resolveLdrWorldPosition(ldr, [mod])!;
    const candleLit = makeCandle(ldrPos[0], ldrPos[2] + 0.05, true);
    const candleOut = makeCandle(ldrPos[0], ldrPos[2] + 0.05, false);

    const optCalm = computeOpticalLdrEffectiveLux(ldr, [mod], [candleLit])!;
    const optWindBent = computeOpticalLdrEffectiveLux(ldr, [mod], [candleLit], {
      'candle-1': 0.5,
    })!;
    const optExtinguished = computeOpticalLdrEffectiveLux(ldr, [mod], [candleOut])!;

    expect(optCalm.effectiveLux).toBeGreaterThan(220);
    expect(optWindBent.effectiveLux).toBeLessThan(optCalm.effectiveLux - 60);
    expect(optWindBent.effectiveLux).toBeGreaterThan(optExtinguished.effectiveLux + 50);
    expect(optExtinguished.effectiveLux).toBeCloseTo(optExtinguished.ambientLux, 1);

    // Direct fan forced-convection cooling check without a pad
    const directRes = computeComponentThermalCooling(
      ldr,
      [mod],
      [ldr, makeFan('f40', 'motor-bldc-fan-12v', ldrPos[0], ldrPos[2] - 0.08, 0)],
      { f40: makeMotorState(6000) }
    );
    expect(directRes.rThMultiplier).toBeLessThan(0.7);
    expect(directRes.activeAirflowRatio).toBeGreaterThan(0.5);
  });
});
