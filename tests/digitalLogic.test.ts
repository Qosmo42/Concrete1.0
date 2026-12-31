import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEVICE_CATALOG,
  LAB_CATALOG,
  VIRTUAL_SCHEMATIC_IDS,
  clearMnaTransientCache,
  computeLdrResistanceOhms,
  computeNtcResistanceOhms,
  countDiagonalRoutedSegments,
  evaluateDigitalLogicICs,
  get74hc90Count,
  getCatalogDevice,
  getMnaTransientCacheStats,
  raycastUltrasonicToSceneObjects,
  resetDigitalLogicStates,
  set74hc90CountForTesting,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';
import type { BenchModule, PlacedComponent, PlacedSceneObject } from '../src/core/types';

describe('Phase 14 — Digital Logic Engine, Commercial Parts, 3D Scene Raycast & 6-Digit HH:MM:SS Digital Clock', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
    resetDigitalLogicStates();
  });

  it('verifies commercial catalog naming cleanup (zero آرمانی/تئوری/واقعی/Theoretical in nameFa/nameEn) and all 25 new parts', () => {
    for (const dev of DEVICE_CATALOG) {
      expect(dev.nameFa, `${dev.id} nameFa`).not.toMatch(/آرمانی|مدل تئوری|واقعی/);
      expect(dev.nameEn, `${dev.id} nameEn`).not.toMatch(/Theoretical|\bIdeal\b/);
    }
    expect(getCatalogDevice('ic-74hc04')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc08')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc32')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc00')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc02')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc86')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc266')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc74')?.category).toBe('logic');
    expect(getCatalogDevice('ic-74hc90')?.category).toBe('logic');
    expect(getCatalogDevice('ic-cd4511')?.category).toBe('logic');
    expect(getCatalogDevice('ic-cd4026')?.category).toBe('logic');
    expect(getCatalogDevice('obj-cube')?.category).toBe('scene-objects');
    expect(getCatalogDevice('obj-wall')?.placementMode).toBe('scene-object');
  });

  it('evaluates full truth tables for all 7 commercial 74HCxx CMOS logic gate ICs (NOT, AND, OR, NAND, NOR, XOR, XNOR)', () => {
    const evalGate = (catalogId: string, a: 0 | 1, b: 0 | 1): number => {
      const comp: PlacedComponent = {
        id: `test_${catalogId}`,
        catalogId,
        designator: 'U1',
        value: catalogId,
        rotationDeg: 0,
        pins: [],
      };
      const pinNets = new Map<string, Record<string, string>>([
        [
          comp.id,
          catalogId === 'ic-74hc04'
            ? { VCC: 'VCC', GND: 'GND', '1A': 'NA', '1Y': 'NY' }
            : { VCC: 'VCC', GND: 'GND', '1A': 'NA', '1B': 'NB', '1Y': 'NY' },
        ],
      ]);
      const res = evaluateDigitalLogicICs({
        components: [comp],
        compPinNets: pinNets,
        nodeVoltagesV: { VCC: 5, GND: 0, NA: a * 5, NB: b * 5 },
        connectedNetSet: new Set(['VCC', 'GND', 'NA', 'NB', 'NY']),
        allowClockEdges: true,
      });
      return (res.digitalNetVoltagesV['NY'] ?? 0) > 2.5 ? 1 : 0;
    };

    // NOT (74HC04)
    expect(evalGate('ic-74hc04', 0, 0)).toBe(1);
    expect(evalGate('ic-74hc04', 1, 0)).toBe(0);

    // 2-input gates across (0,0), (0,1), (1,0), (1,1)
    const pairs: Array<[0 | 1, 0 | 1]> = [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ];
    expect(pairs.map(([a, b]) => evalGate('ic-74hc08', a, b))).toEqual([0, 0, 0, 1]); // AND
    expect(pairs.map(([a, b]) => evalGate('ic-74hc32', a, b))).toEqual([0, 1, 1, 1]); // OR
    expect(pairs.map(([a, b]) => evalGate('ic-74hc00', a, b))).toEqual([1, 1, 1, 0]); // NAND
    expect(pairs.map(([a, b]) => evalGate('ic-74hc02', a, b))).toEqual([1, 0, 0, 0]); // NOR
    expect(pairs.map(([a, b]) => evalGate('ic-74hc86', a, b))).toEqual([0, 1, 1, 0]); // XOR
    expect(pairs.map(([a, b]) => evalGate('ic-74hc266', a, b))).toEqual([1, 0, 0, 1]); // XNOR
  });

  it('evaluates SN74HC74N rising-edge D Flip-Flop & SN74HC90N -> CD4511BE -> 5161AS 0..9 decade counter', () => {
    const dff: PlacedComponent = {
      id: 'u_dff',
      catalogId: 'ic-74hc74',
      designator: 'U1',
      value: 'SN74HC74N',
      rotationDeg: 0,
      pins: [],
    };
    const dffNets = new Map<string, Record<string, string>>([
      [
        dff.id,
        {
          VCC: 'VCC',
          GND: 'GND',
          '1CLR': 'CLR',
          '1PR': 'PR',
          '1D': 'D1',
          '1CLK': 'CLK',
          '1Q': 'Q1',
          '1QN': 'QN1',
        },
      ],
    ]);
    const conn = new Set(['VCC', 'GND', 'CLR', 'PR', 'D1', 'CLK', 'Q1', 'QN1']);
    const stepDff = (clk: number, d: number, clr = 1, pr = 1) =>
      evaluateDigitalLogicICs({
        components: [dff],
        compPinNets: dffNets,
        nodeVoltagesV: { VCC: 5, GND: 0, CLR: clr * 5, PR: pr * 5, D1: d * 5, CLK: clk * 5 },
        connectedNetSet: conn,
        allowClockEdges: true,
      });

    // Init CLK=0 -> Q=0
    expect(stepDff(0, 1).digitalNetVoltagesV['Q1']).toBe(0);
    // Rising edge with D=1 -> Q=1, QN=0
    const r1 = stepDff(1, 1);
    expect(r1.digitalNetVoltagesV['Q1']).toBe(5);
    expect(r1.digitalNetVoltagesV['QN1']).toBe(0);
    // Steady HIGH with D=0 -> holds Q=1
    expect(stepDff(1, 0).digitalNetVoltagesV['Q1']).toBe(5);
    // Async active-low CLR=0 -> Q=0 immediately
    expect(stepDff(1, 1, 0, 1).digitalNetVoltagesV['Q1']).toBe(0);

    // Now test 74HC90 -> CD4511 chained counting 0..9 -> 0!
    resetDigitalLogicStates();
    const c90: PlacedComponent = { id: 'u_90', catalogId: 'ic-74hc90', designator: 'U2', value: '74HC90', rotationDeg: 0, pins: [] };
    const dec: PlacedComponent = { id: 'u_4511', catalogId: 'ic-cd4511', designator: 'U3', value: 'CD4511', rotationDeg: 0, pins: [] };
    const chainNets = new Map<string, Record<string, string>>([
      [c90.id, { VCC: 'VCC', GND: 'GND', CKA: 'CLK', CKB: 'QA', R01: 'GND', R02: 'GND', R91: 'GND', R92: 'GND', QA: 'QA', QB: 'QB', QC: 'QC', QD: 'QD' }],
      [dec.id, { VCC: 'VCC', GND: 'GND', A: 'QA', B: 'QB', C: 'QC', D: 'QD', LT: 'VCC', BL: 'VCC', LE: 'GND', a: 'SA', b: 'SB', c: 'SC', d: 'SD', e: 'SE', f: 'SF', g: 'SG' }],
    ]);
    const chainConn = new Set(['VCC', 'GND', 'CLK', 'QA', 'QB', 'QC', 'QD', 'SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'SG']);
    const tickChain = (clk: number) =>
      evaluateDigitalLogicICs({
        components: [c90, dec],
        compPinNets: chainNets,
        nodeVoltagesV: { VCC: 5, GND: 0, CLK: clk * 5 },
        connectedNetSet: chainConn,
        allowClockEdges: true,
      });

    // Authentic negative-edge (1 -> 0) TI SN74HC90N decade counting 0..9 -> 0!
    expect(tickChain(0).icLogicStates[dec.id].decodedDigit).toBe('0');
    const seenDigits: string[] = ['0'];
    for (let pulse = 1; pulse <= 10; pulse++) {
      tickChain(1); // Rising edge does NOT advance negative-edge 74HC90
      const lo = tickChain(0); // Falling edge 1 -> 0 advances cleanly!
      seenDigits.push(lo.icLogicStates[dec.id].decodedDigit ?? '?');
    }
    expect(seenDigits).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
  });

  it('runs Lab #30 Ben Eater 5-Breadboard Flat-Wire 24-Hour Digital Clock (HH:MM:SS) with Mod-60, Mod-24 & BTN_MIN/BTN_HR buttons', { timeout: 60_000 }, () => {
    const store = useStudioStore.getState();
    expect(store.autoBuildLab('lab-30-digital-clock-hhmmss')).toBe(true);

    const s0 = useStudioStore.getState();
    // 5 vertically stacked MB-102 breadboards + 100% flat routed wires + 0 diagonals + 0 shorts!
    expect(s0.modules).toHaveLength(5);
    expect(s0.modules.map((m) => Number(m.z.toFixed(3)))).toEqual([-0.11, -0.055, 0, 0.055, 0.11]);
    expect(s0.wires.length).toBeGreaterThanOrEqual(180);
    expect(s0.wires.every((w) => w.style === 'routed')).toBe(true);
    expect(countDiagonalRoutedSegments(s0.modules, s0.wires)).toBe(0);
    expect(s0.netlist.shortCircuits).toEqual([]);
    expect(s0.simResult.activePowerShorts).toHaveLength(0);

    // BB3 (z = 0) is strictly a dedicated flat-wire bus channel with ZERO components/ICs!
    const bb3Id = s0.modules[2].id;
    expect(s0.components.filter((c) => c.pins.some((p) => p.boardId === bb3Id))).toHaveLength(0);

    // Instruments positioned cleanly left (APS-500X AC Source) & right (RIGOL DS1054Z)
    const acInst = s0.instruments.find((i) => i.catalogId === 'inst-aps-500x')!;
    const rigolInst = s0.instruments.find((i) => i.catalogId === 'inst-rigol-ds1054z')!;
    expect(acInst.x).toBeCloseTo(-0.34, 2);
    expect(rigolInst.x).toBeCloseTo(0.34, 2);

    const findComp = (des: string) => useStudioStore.getState().components.find((c) => c.designator === des)!;
    const uS1 = findComp('U_S1');
    const uS10 = findComp('U_S10');
    const uM1 = findComp('U_M1');
    const uM10 = findComp('U_M10');
    const uH1 = findComp('U_H1');
    const uH10 = findComp('U_H10');
    const dS1 = findComp('DISP_S1');
    const dS10 = findComp('DISP_S10');
    const dM1 = findComp('DISP_M1');
    const dM10 = findComp('DISP_M10');
    const dH1 = findComp('DISP_H1');
    const dH10 = findComp('DISP_H10');
    const btnMin = findComp('BTN_MIN');
    const btnHr = findComp('BTN_HR');
    expect(uS1 && uS10 && uM1 && uM10 && uH1 && uH10).toBeTruthy();
    expect(dS1 && dS10 && dM1 && dM10 && dH1 && dH10).toBeTruthy();
    expect(btnMin && btnHr).toBeTruthy();

    const readClock = (): string => {
      const ss = useStudioStore.getState().simResult.sevenSegStates ?? {};
      return `${ss[dH10.id]?.digitChar ?? '?'}${ss[dH1.id]?.digitChar ?? '?'}:${ss[dM10.id]?.digitChar ?? '?'}${ss[dM1.id]?.digitChar ?? '?'}:${ss[dS10.id]?.digitChar ?? '?'}${ss[dS1.id]?.digitChar ?? '?'}`;
    };

    // Initial power-on state: 00:00:00
    expect(readClock()).toBe('00:00:00');

    // Step 1.5 s of real NE555 1 Hz clock ticks -> advances live to 00:00:01..00:00:02!
    for (let i = 0; i < 6; i++) useStudioStore.getState().stepSimulation(0.25);
    expect(get74hc90Count(uS1.id)).toBeGreaterThanOrEqual(1);
    expect(readClock()).toMatch(/^00:00:0[12]$/);

    // Seed to 00:00:59 and advance 1 full NE555 clock cycle -> Mod-60 rollover to 00:01:00!
    set74hc90CountForTesting(uH10.id, 0);
    set74hc90CountForTesting(uH1.id, 0);
    set74hc90CountForTesting(uM10.id, 0);
    set74hc90CountForTesting(uM1.id, 0);
    set74hc90CountForTesting(uS10.id, 5);
    set74hc90CountForTesting(uS1.id, 9);
    let hit000100 = false;
    for (let i = 0; i < 16; i++) {
      useStudioStore.getState().stepSimulation(0.1);
      if (readClock() === '00:01:00') {
        hit000100 = true;
        break;
      }
    }
    expect(hit000100).toBe(true);

    // Seed to 23:59:59 and advance 1 full NE555 clock cycle -> Mod-24 midnight rollover to 00:00:00!
    set74hc90CountForTesting(uH10.id, 2);
    set74hc90CountForTesting(uH1.id, 3);
    set74hc90CountForTesting(uM10.id, 5);
    set74hc90CountForTesting(uM1.id, 9);
    set74hc90CountForTesting(uS10.id, 5);
    set74hc90CountForTesting(uS1.id, 9);
    let hitMidnight = false;
    for (let i = 0; i < 16; i++) {
      useStudioStore.getState().stepSimulation(0.1);
      if (readClock() === '00:00:00') {
        hitMidnight = true;
        break;
      }
    }
    expect(hitMidnight).toBe(true);

    // Test interactive Set-Time buttons BTN_MIN & BTN_HR through 74HC86 XOR gate!
    set74hc90CountForTesting(uH10.id, 0);
    set74hc90CountForTesting(uH1.id, 0);
    set74hc90CountForTesting(uM10.id, 0);
    set74hc90CountForTesting(uM1.id, 0);
    set74hc90CountForTesting(uS10.id, 0);
    set74hc90CountForTesting(uS1.id, 0);
    useStudioStore.getState().stepSimulation(0.02);
    expect(readClock()).toBe('00:00:00');

    // Press & release BTN_MIN -> advances Minutes to 00:01:00
    useStudioStore.getState().toggleSwitchState(btnMin.id);
    useStudioStore.getState().stepSimulation(0.02);
    useStudioStore.getState().toggleSwitchState(btnMin.id);
    useStudioStore.getState().stepSimulation(0.02);
    expect(get74hc90Count(uM1.id)).toBe(1);
    expect(readClock()).toBe('00:01:00');

    // Press & release BTN_HR -> advances Hours to 01:01:00
    useStudioStore.getState().toggleSwitchState(btnHr.id);
    useStudioStore.getState().stepSimulation(0.02);
    useStudioStore.getState().toggleSwitchState(btnHr.id);
    useStudioStore.getState().stepSimulation(0.02);
    expect(get74hc90Count(uH1.id)).toBe(1);
    expect(readClock()).toBe('01:01:00');
  });

  it('simulates GL5528 LDR, MF52-103 NTC, standalone 6F22 9V + LM7805 +5V regulator, RGB LED & FA-130 bidirectional DC motor', () => {
    // 1. LDR & NTC exact physics formulas
    expect(computeLdrResistanceOhms({ iotConfig: { lightLux: 10 } })).toBeCloseTo(10_000, -1);
    expect(computeLdrResistanceOhms({ iotConfig: { lightLux: 1000 } })).toBeLessThan(500);
    expect(computeNtcResistanceOhms({ iotConfig: { ambientTempC: 25 } })).toBeCloseTo(10_000, -1);
    expect(computeNtcResistanceOhms({ iotConfig: { ambientTempC: 60 } })).toBeLessThan(3_000);

    // 2. Standalone 6F22 9V Battery -> LM7805CT -> 1 kΩ load (ZERO bench PSU!)
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const bat = store.placeBenchComponent('battery-9v-6f22', -0.15, 0.08)!;
    const reg = store.placeRigidComponent('reg-lm7805', bb.id, 'E20', 0)!; // IN=E19, GND=E20, OUT=E21
    const load = store.commitTwoPinPlacement
      ? (() => {
          store.startPlacingDevice('res-1k');
          store.setTwoPinPin1({ boardId: bb.id, holeId: 'D21' });
          return store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'D26' })!;
        })()
      : null;
    expect(load).not.toBeNull();
    store.addWire({ start: { boardId: '__comp__', holeId: `${bat.id}:+` }, end: { boardId: bb.id, holeId: 'A19' }, style: 'arched', color: 'red', waypoints: [] });
    store.addWire({ start: { boardId: '__comp__', holeId: `${bat.id}:-` }, end: { boardId: bb.id, holeId: 'A20' }, style: 'arched', color: 'black', waypoints: [] });
    store.addWire({ start: { boardId: bb.id, holeId: 'A26' }, end: { boardId: bb.id, holeId: 'B20' }, style: 'arched', color: 'black', waypoints: [] });

    const sim = useStudioStore.getState().stepSimulation(0.05);
    const outNet = useStudioStore.getState().netlist.holeToNet[`${bb.id}:E21`];
    const gndNet = useStudioStore.getState().netlist.holeToNet[`${bb.id}:E20`];
    const vOut = (sim.nodeVoltagesV[outNet] ?? 0) - (sim.nodeVoltagesV[gndNet] ?? 0);
    expect(vOut).toBeGreaterThan(4.9);
    expect(vOut).toBeLessThan(5.1);

    // 3. FA-130 DC Motor bidirectional rotation (+5V CW vs -5V CCW)
    const mot = useStudioStore.getState().placeBenchComponent('motor-dc-fa130', 0.16, 0.08)!;
    const wMotP = useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:+` }, end: { boardId: bb.id, holeId: 'C21' }, style: 'arched', color: 'red', waypoints: [] });
    const wMotN = useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:-` }, end: { boardId: bb.id, holeId: 'C20' }, style: 'arched', color: 'black', waypoints: [] });
    const simCw = useStudioStore.getState().stepSimulation(0.05);
    expect(simCw.motorStates?.[mot.id]?.direction).toBe(1);
    expect(simCw.motorStates?.[mot.id]?.rpm ?? 0).toBeGreaterThan(7000);
    expect(simCw.motorStates?.[mot.id]?.shaftAngleRad ?? 0).toBeGreaterThan(1);

    // Reverse polarity -> CCW!
    useStudioStore.getState().removeWire(wMotP!.id);
    useStudioStore.getState().removeWire(wMotN!.id);
    useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:+` }, end: { boardId: bb.id, holeId: 'C20' }, style: 'arched', color: 'black', waypoints: [] });
    useStudioStore.getState().addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:-` }, end: { boardId: bb.id, holeId: 'C21' }, style: 'arched', color: 'red', waypoints: [] });
    const simCcw = useStudioStore.getState().stepSimulation(0.05);
    expect(simCcw.motorStates?.[mot.id]?.direction).toBe(-1);
    expect(simCcw.motorStates?.[mot.id]?.rpm ?? 0).toBeLessThan(-7000);
  });

  it('raycasts HC-SR04 accurately against all 5 scene object shapes, returns null when empty/off-axis, and persists sceneObjects in Undo/Redo & .vclab', () => {
    const bb: BenchModule = { id: 'bb1', kind: 'bb-830', catalogId: 'bb-830', label: 'BB1', x: 0, y: 0, z: 0.05, rotationY: 0 };
    const sonar: PlacedComponent = {
      id: 'sonar1',
      catalogId: 'sensor-hcsr04',
      designator: 'SONAR1',
      value: 'HC-SR04',
      rotationDeg: 0,
      pins: [
        { pinId: 'VCC', boardId: 'bb1', holeId: 'I31' },
        { pinId: 'TRIG', boardId: 'bb1', holeId: 'I32' },
        { pinId: 'ECHO', boardId: 'bb1', holeId: 'I33' },
        { pinId: 'GND', boardId: 'bb1', holeId: 'I34' },
      ],
    };

    // No scene object -> MUST return null (Out of Range / NO TARGET, never fake 35 cm!)
    expect(raycastUltrasonicToSceneObjects(sonar, [bb], [])).toBeNull();

    // Object off to the side -> null!
    const offAxis: PlacedSceneObject = {
      id: 'o_side',
      catalogId: 'obj-cube',
      shape: 'cube',
      label: 'OBJ1',
      x: 0.35,
      y: 0,
      z: 0.2,
      rotationY: 0,
      dimensionsM: [0.03, 0.03, 0.03],
      colorHex: '#38bdf8',
    };
    expect(raycastUltrasonicToSceneObjects(sonar, [bb], [offAxis])).toBeNull();

    // All 5 shapes placed directly in front at z = 0.20 m -> crisp hit ~12..16 cm!
    const shapes: Array<{ catalogId: PlacedSceneObject['catalogId']; shape: PlacedSceneObject['shape']; dims: [number, number, number] }> = [
      { catalogId: 'obj-cube', shape: 'cube', dims: [0.03, 0.03, 0.03] },
      { catalogId: 'obj-cuboid', shape: 'cuboid', dims: [0.044, 0.028, 0.02] },
      { catalogId: 'obj-sphere', shape: 'sphere', dims: [0.03, 0.03, 0.03] },
      { catalogId: 'obj-cylinder', shape: 'cylinder', dims: [0.026, 0.034, 0.026] },
      { catalogId: 'obj-wall', shape: 'wall', dims: [0.05, 0.036, 0.006] },
    ];
    for (const s of shapes) {
      const obj: PlacedSceneObject = {
        id: `o_${s.shape}`,
        catalogId: s.catalogId,
        shape: s.shape,
        label: s.shape,
        x: 0.002,
        y: 0,
        z: 0.2,
        rotationY: 0,
        dimensionsM: s.dims,
        colorHex: '#fff',
      };
      const hit = raycastUltrasonicToSceneObjects(sonar, [bb], [obj]);
      expect(hit, `Expected hit for ${s.shape}`).not.toBeNull();
      expect(hit!.distanceCm).toBeGreaterThan(10);
      expect(hit!.distanceCm).toBeLessThan(18);
    }

    // Store CRUD + Undo/Redo + .vclab persistence for sceneObjects
    const st = useStudioStore.getState();
    const added = st.addSceneObject('obj-wall', { x: 0.02, z: 0.22 })!;
    expect(useStudioStore.getState().sceneObjects).toHaveLength(1);
    expect(useStudioStore.getState().selection).toEqual({ kind: 'scene-object', id: added.id });

    useStudioStore.getState().moveSceneObject(added.id, 0.02, 0.3);
    expect(useStudioStore.getState().sceneObjects[0].z).toBeCloseTo(0.3, 4);

    // Export & re-load .vclab preserves sceneObjects!
    const vclab = useStudioStore.getState().exportVclabProject();
    expect(vclab.breadboard3d.sceneObjects).toHaveLength(1);
    useStudioStore.getState().newProject();
    expect(useStudioStore.getState().sceneObjects).toHaveLength(0);
    useStudioStore.getState().loadVclabProject(vclab);
    expect(useStudioStore.getState().sceneObjects).toHaveLength(1);
    expect(useStudioStore.getState().sceneObjects[0].z).toBeCloseTo(0.3, 4);

    // deleteSelection removes selected scene-object & undo restores it!
    useStudioStore.getState().setSelection({ kind: 'scene-object', id: useStudioStore.getState().sceneObjects[0].id });
    useStudioStore.getState().deleteSelection();
    expect(useStudioStore.getState().sceneObjects).toHaveLength(0);
    expect(useStudioStore.getState().undo()).toBe(true);
    expect(useStudioStore.getState().sceneObjects).toHaveLength(1);
  });

  it('supports Proteus-style 2D IEEE logic gate capture (74HC08 A,B->Y) -> 3D DIP-14 auto-materialization (1A,1B->1Y + VCC/GND) -> 2D round-trip', () => {
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    const v1 = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 100,
      y: 200,
      voltageV: 5,
      value: '5 V',
      numericValue: 5,
    });
    const gnd = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
      x: 100,
      y: 320,
    });
    const andGate = useStudioStore.getState().addSchematicNode({
      catalogId: 'ic-74hc08',
      x: 280,
      y: 200,
    });
    const r1 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-330',
      x: 420,
      y: 200,
    });
    const led = useStudioStore.getState().addSchematicNode({
      catalogId: 'led-green',
      x: 560,
      y: 200,
    });

    const addW = useStudioStore.getState().addSchematicWire;
    addW({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' });
    addW({ fromNodeId: v1.id, fromPinId: '+', toNodeId: andGate.id, toPinId: 'A' });
    addW({ fromNodeId: v1.id, fromPinId: '+', toNodeId: andGate.id, toPinId: 'B' });
    addW({ fromNodeId: andGate.id, fromPinId: 'Y', toNodeId: r1.id, toPinId: '1' });
    addW({ fromNodeId: r1.id, fromPinId: '2', toNodeId: led.id, toPinId: '1' });
    addW({ fromNodeId: led.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' });

    // Live 2D simulation (Phase 17 explicit Run Mode): A=5V & B=5V -> Y=5V -> Green LED lights up!
    const sim2d = useStudioStore.getState().runSchematicSimulation()!;
    expect(sim2d.ledBrightnessByNode[led.id] ?? 0).toBeGreaterThan(0.25);

    // Auto-sync 2D -> 3D -> builds DIP-14 SN74HC08N with VCC=+5V, GND=0V, 1A/1B->1Y, LED glowing!
    useStudioStore.getState().exitSchematicMode();
    const wb = useStudioStore.getState();
    expect(wb.netlist.shortCircuits).toEqual([]);
    const ic3d = wb.components.find((c) => c.catalogId === 'ic-74hc08')!;
    const led3d = wb.components.find((c) => c.catalogId === 'led-green')!;
    expect(ic3d).toBeDefined();
    expect(wb.simResult.icLogicStates?.[ic3d.id]?.powered).toBe(true);
    expect(wb.simResult.icLogicStates?.[ic3d.id]?.pinStates['1Y']).toBe('H');
    expect(wb.simResult.components[led3d.id]?.ledBrightness ?? 0).toBeGreaterThan(0.25);

    // Round-trip 3D -> 2D extracts ic-74hc08 back cleanly with A, B, Y wired!
    useStudioStore.getState().enterSchematicMode();
    const docRt = useStudioStore.getState().schematicDoc;
    expect(docRt.nodes.filter((n) => n.catalogId === 'ic-74hc08')).toHaveLength(1);
  });

  it('keeps 100% transient cache hit rate across Lab #30 digit increments and strips raw markdown from all 40 labs', () => {
    clearMnaTransientCache();
    expect(useStudioStore.getState().autoBuildLab('lab-30-digital-clock-hhmmss')).toBe(true);
    const afterBuild = getMnaTransientCacheStats();
    expect(afterBuild.misses).toBe(1);

    // Step 45 ticks (2.25 s -> crosses multiple 1 Hz clock cycles and CD4026 digit changes 0 -> 1 -> 2)
    for (let i = 0; i < 45; i++) {
      const res = useStudioStore.getState().stepSimulation(0.05);
      expect(res.transientCacheHit).toBe(true);
    }
    const afterTicks = getMnaTransientCacheStats();
    expect(afterTicks.misses).toBe(1);
    expect(afterTicks.hits).toBe(45);

    // Zero raw Markdown backticks or ** bold markers in user-facing prose across all 40 labs
    for (const lab of LAB_CATALOG) {
      const texts = [
        lab.titleFa,
        lab.titleEn,
        lab.subtitleFa,
        lab.subtitleEn,
        lab.theoryFa,
        lab.theoryEn,
        lab.expectedOutputFa,
        lab.expectedOutputEn,
        ...lab.stepsFa,
        ...lab.stepsEn,
        ...lab.bom.flatMap((b) => [b.labelFa, b.labelEn]),
      ];
      for (const txt of texts) {
        expect(txt, `Lab #${lab.number} raw backtick`).not.toContain('`');
        expect(txt, `Lab #${lab.number} raw bold`).not.toContain('**');
      }
    }
  });

  it('Phase 15 Wire-Cut Reactivity: cutting 7-seg, CD4511 GND/VCC/BL, 74HC90 QA->CKB, NE555 R_A/C/GND/RST, OLED SDA/SCL/GND, or HC-SR04 TRIG/ECHO immediately reacts on frame 0', { timeout: 90_000 }, () => {
    const findWire = (boardId: string, holeId: string) =>
      useStudioStore
        .getState()
        .wires.find(
          (w) =>
            (w.start.boardId === boardId && w.start.holeId === holeId) ||
            (w.end.boardId === boardId && w.end.holeId === holeId)
        );

    // 1. Lab #30: Cut 7-segment wire ('a' segment of DISP_S1: BB1.J59 -> BB2.G57) -> segment 'a' immediately goes dark!
    expect(useStudioStore.getState().autoBuildLab('lab-30-digital-clock-hhmmss')).toBe(true);
    let st = useStudioStore.getState();
    const bb1 = st.modules[0].id;
    const bb2 = st.modules[1].id;
    const bb4 = st.modules[3].id;
    const bb5 = st.modules[4].id;
    const dispS1 = st.components.find((c) => c.designator === 'DISP_S1')!;
    const decS1 = st.components.find((c) => c.designator === 'U_DEC_S1')!;
    const uS1 = st.components.find((c) => c.designator === 'U_S1')!;
    expect(st.simResult.sevenSegStates?.[dispS1.id]?.a).toBeGreaterThan(0.3);

    const segAWire = findWire(bb1, 'J59')!;
    expect(segAWire).toBeDefined();
    useStudioStore.getState().removeWire(segAWire.id);
    let res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.sevenSegStates?.[dispS1.id]?.a).toBe(0);
    expect(res.sevenSegStates?.[dispS1.id]?.b).toBeGreaterThan(0.3);

    // 2. Cut CD4511 GND, VCC, and BL wires -> each immediately turns off/blanks DISP_S1!
    useStudioStore.getState().undo();
    const decGndWire = findWire(bb2, 'A61')!; // U_DEC_S1 (E54) GND = E61 -> A61
    expect(decGndWire).toBeDefined();
    useStudioStore.getState().removeWire(decGndWire.id);
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.icLogicStates?.[decS1.id]?.powered).toBe(false);
    expect(res.sevenSegStates?.[dispS1.id]?.digitChar).toBe(' ');

    useStudioStore.getState().undo();
    const decVccWire = findWire(bb2, 'J54')!; // U_DEC_S1 VCC = F54 -> J54
    expect(decVccWire).toBeDefined();
    useStudioStore.getState().removeWire(decVccWire.id);
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.icLogicStates?.[decS1.id]?.powered).toBe(false);
    expect(res.sevenSegStates?.[dispS1.id]?.digitChar).toBe(' ');

    useStudioStore.getState().undo();
    const decBlWire = findWire(bb2, 'A57')!; // U_DEC_S1 BL = E57 -> A57
    expect(decBlWire).toBeDefined();
    useStudioStore.getState().removeWire(decBlWire.id);
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.icLogicStates?.[decS1.id]?.decodedDigit).toBe(' ');
    expect(res.sevenSegStates?.[dispS1.id]?.digitChar).toBe(' ');

    // 3. Cut 74HC90 QA -> CKB jumper on U_S1 (BB4 G59 -> D57) -> QB/QC/QD MUST freeze (count stays 0..1)!
    useStudioStore.getState().undo();
    set74hc90CountForTesting(uS1.id, 0);
    const qaCkbWire = findWire(bb4, 'D57')!;
    expect(qaCkbWire).toBeDefined();
    useStudioStore.getState().removeWire(qaCkbWire.id);
    for (let i = 0; i < 16; i++) {
      useStudioStore.getState().stepSimulation(0.25);
    }
    expect(get74hc90Count(uS1.id)).toBeLessThanOrEqual(1);

    // 4. Cut NE555 R_A, C, GND, and RESET wires -> NE555 pin 3 immediately halts oscillation (Vpp < 0.2 V)!
    for (const hole of ['J21', 'D21', 'D23', 'A26']) {
      expect(useStudioStore.getState().autoBuildLab('lab-30-digital-clock-hhmmss')).toBe(true);
      const b5 = useStudioStore.getState().modules[4].id;
      const wCut = findWire(b5, hole)!;
      expect(wCut, `NE555 wire at BB5:${hole}`).toBeDefined();
      useStudioStore.getState().removeWire(wCut.id);
      const afterCut = useStudioStore.getState().stepSimulation(0.05);
      const outNet = useStudioStore.getState().netlist.holeToNet[`${b5}:C25`];
      const wave = outNet ? afterCut.transientWaveforms[outNet] : undefined;
      const vpp =
        wave && wave.voltagesV.length > 0
          ? Math.max(...wave.voltagesV) - Math.min(...wave.voltagesV)
          : 0;
      expect(vpp, `NE555 cut ${hole} must stop oscillation on C25`).toBeLessThan(0.2);
    }

    // 5. Lab #19 (ESP32 + OLED + HC-SR04): Cut OLED SDA, SCL, GND -> OLED turns OFF; cut HC-SR04 TRIG or ECHO -> NO SENSOR!
    expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
    const getOled = () => {
      const s = useStudioStore.getState();
      const c = s.components.find((x) => x.catalogId === 'oled-096-i2c')!;
      return s.simResult.iotTelemetry?.[c.id];
    };
    const findCompWire = (catalogId: string, pinId: string) => {
      const s = useStudioStore.getState();
      const comp = s.components.find((c) => c.catalogId === catalogId)!;
      const p = comp.pins.find((x) => x.pinId === pinId)!;
      if (p.boardId === '__comp__') {
        return s.wires.find(
          (w) =>
            (w.start.boardId === '__comp__' && w.start.holeId === p.holeId) ||
            (w.end.boardId === '__comp__' && w.end.holeId === p.holeId)
        );
      }
      const net = s.netlist.holeToNet[`${p.boardId}:${p.holeId}`];
      return s.wires.find(
        (w) =>
          s.netlist.holeToNet[`${w.start.boardId}:${w.start.holeId}`] === net ||
          s.netlist.holeToNet[`${w.end.boardId}:${w.end.holeId}`] === net
      );
    };

    // Baseline Lab #19: OLED is ON and displaying real distance
    expect(getOled()?.powered).toBe(true);
    expect(getOled()?.oledData?.primaryText).toMatch(/cm/);

    // Cut OLED SDA, SCL, GND -> OLED must turn OFF immediately!
    for (const pin of ['SDA', 'SCL', 'GND']) {
      expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
      const w = findCompWire('oled-096-i2c', pin)!;
      expect(w, `OLED ${pin} wire`).toBeDefined();
      useStudioStore.getState().removeWire(w.id);
      useStudioStore.getState().stepSimulation(0.05);
      expect(getOled()?.powered, `OLED should turn OFF when ${pin} is cut`).toBe(false);
    }

    // Cut HC-SR04 TRIG or ECHO -> OLED must report NO SENSOR immediately!
    for (const pin of ['TRIG', 'ECHO']) {
      expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
      const w = findCompWire('sensor-hcsr04', pin)!;
      expect(w, `HC-SR04 ${pin} wire`).toBeDefined();
      useStudioStore.getState().removeWire(w.id);
      useStudioStore.getState().stepSimulation(0.05);
      expect(getOled()?.oledData?.primaryText, `HC-SR04 cut ${pin} -> NO SENSOR`).toBe('NO SENSOR');
    }
  });

  it('Phase 16 Lab #30 AC→Bridge→C_IN→LM7805 Brown-Out: removing C_IN browns out LM7805 & halts the 6-digit clock', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-30-digital-clock-hhmmss')).toBe(true);
    const s0 = useStudioStore.getState();
    const vr1 = s0.components.find((c) => c.designator === 'VR1')!;
    const cIn = s0.components.find((c) => c.designator === 'C_IN')!;
    const dispS1 = s0.components.find((c) => c.designator === 'DISP_S1')!;

    // Baseline: 9 Vrms AC -> 4x 1N4007 Bridge -> 1000 uF C_IN -> LM7805 regulates smoothly at +5.00 V!
    expect(s0.acSource.outputEnabled).toBe(true);
    expect(s0.acSource.vrms).toBe(9);
    expect(s0.simResult.components[vr1.id]?.voltageV).toBeGreaterThan(4.8);
    expect(s0.simResult.components[vr1.id]?.acBrownout).toBeUndefined();
    expect(s0.simResult.sevenSegStates?.[dispS1.id]?.digitChar).not.toBe(' ');

    // Remove the 1000 µF bulk filter capacitor C_IN -> genuine 120 Hz rectifier dropout browns out LM7805!
    useStudioStore.getState().removeComponent(cIn.id);
    const afterCapRemoved = useStudioStore.getState().stepSimulation(0.05);
    expect(afterCapRemoved.components[vr1.id]?.acBrownout).toBe(true);
    expect(afterCapRemoved.components[vr1.id]?.voltageV).toBeLessThan(1.5);
    // Clock displays immediately darken because +5V rail collapsed below logic threshold!
    expect(afterCapRemoved.sevenSegStates?.[dispS1.id]?.digitChar).toBe(' ');

    // Restore C_IN via undo() -> LM7805 immediately recovers +5.00 V and clock resumes!
    useStudioStore.getState().undo();
    const afterRestore = useStudioStore.getState().stepSimulation(0.05);
    expect(afterRestore.components[vr1.id]?.acBrownout).toBeUndefined();
    expect(afterRestore.components[vr1.id]?.voltageV).toBeGreaterThan(4.8);
    expect(afterRestore.sevenSegStates?.[dispS1.id]?.digitChar).not.toBe(' ');
  });

  it('Phase 16 FA-130 DC Motor Thermal Equilibrium: safe ~48–56°C at 6V, warms ~85–92°C at 9V, burns out at 14V', () => {
    const runMotorAtVoltage = (volts: number, totalSec: number) => {
      useStudioStore.getState().newProject();
      const store = useStudioStore.getState();
      const bb = store.addBenchModule('bb-830')!;
      store.addInstrument('inst-matrix-psu');
      const mot = store.placeBenchComponent('motor-dc-fa130', 0.14, 0.05, 0)!;
      store.setPsuVoltage(1, volts);
      store.setPsuCurrentLimit(1, 3.0);
      store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
      store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
      store.addWire({
        start: { boardId: bb.id, holeId: 'T+10' },
        end: { boardId: '__comp__', holeId: `${mot.id}:+` },
        style: 'arched',
        color: 'red',
        waypoints: [],
      });
      store.addWire({
        start: { boardId: bb.id, holeId: 'B-10' },
        end: { boardId: '__comp__', holeId: `${mot.id}:-` },
        style: 'arched',
        color: 'black',
        waypoints: [],
      });
      store.togglePsuOutput();
      const steps = Math.ceil(totalSec / 1.0);
      for (let i = 0; i < steps; i++) {
        useStudioStore.getState().stepSimulation(1.0);
      }
      const s = useStudioStore.getState();
      return {
        tel: s.simResult.components[mot.id]!,
        motor: s.simResult.motorStates?.[mot.id]!,
      };
    };

    // Rated 6 V for 120 seconds: realistic running current ~0.24 A, stabilizes ~54°C, NEVER explodes!
    const at6V = runMotorAtVoltage(6.0, 120);
    expect(at6V.tel.burnedOut).toBe(false);
    expect(at6V.tel.currentA).toBeGreaterThan(0.18);
    expect(at6V.tel.currentA).toBeLessThan(0.30);
    expect(at6V.tel.tempC).toBeGreaterThan(46);
    expect(at6V.tel.tempC).toBeLessThan(60);
    expect(at6V.motor.rpm).toBeGreaterThan(10_000);

    // 9 V upper operating envelope: warms ~85–92°C, stays unburned!
    const at9V = runMotorAtVoltage(9.0, 120);
    expect(at9V.tel.burnedOut).toBe(false);
    expect(at9V.tel.tempC).toBeGreaterThan(80);
    expect(at9V.tel.tempC).toBeLessThan(98);

    // 14 V severe overvoltage: exceeds 135°C maxTempC and burns out!
    const at14V = runMotorAtVoltage(14.0, 60);
    expect(at14V.tel.burnedOut).toBe(true);
  });

  it('Phase 16 4-Pin BCD4-7SEG Hex Display (0–F) + Multi-Color 7-Segment Support + Global 3D Overlap Guard', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
    store.togglePsuOutput();

    // Place 4-pin BCD4-7SEG at E20 (pins A=E20, B=E21, C=E22, D=E23)
    const bcd4 = store.placeRigidComponent('display-7seg-bcd4', bb.id, 'E20', 0)!;
    expect(bcd4).not.toBeNull();
    expect(bcd4.pins.map((p) => `${p.pinId}:${p.holeId}`)).toEqual(['A:E20', 'B:E21', 'C:E22', 'D:E23']);

    // Unconnected BCD4 display stays cleanly blank
    let res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.sevenSegStates?.[bcd4.id]?.digitChar).toBe(' ');
    expect(res.sevenSegStates?.[bcd4.id]?.ledColor).toBe('red');

    // Global 3D Overlap Guard: placing another component overlapping BCD4 body or pins MUST be rejected!
    expect(useStudioStore.getState().placeRigidComponent('display-7seg-bcd4', bb.id, 'E21', 0)).toBeNull();
    expect(useStudioStore.getState().placeRigidComponent('ic-74hc08', bb.id, 'E19', 0)).toBeNull();
    useStudioStore.getState().startPlacingDevice('res-1k');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'F19' });
    expect(useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'F23' })).toBeNull();

    // Wire binary 1010 (A=0, B=1, C=0, D=1 -> 10 = 'A') onto BCD4 pins!
    const w = (h1: string, h2: string) =>
      useStudioStore.getState().addWire({
        start: { boardId: bb.id, holeId: h1 },
        end: { boardId: bb.id, holeId: h2 },
        style: 'arched',
        color: 'green',
        waypoints: [],
      });
    w('A20', 'B-16'); // A = 0
    w('A21', 'T+17'); // B = 1 (2)
    w('A22', 'B-18'); // C = 0
    w('A23', 'T+19'); // D = 1 (8) -> 2 + 8 = 10 = 'A'
    res = useStudioStore.getState().stepSimulation(0.05);
    expect(res.sevenSegStates?.[bcd4.id]?.digitChar).toBe('A');
    expect(res.sevenSegStates?.[bcd4.id]?.a).toBe(1);
    expect(res.sevenSegStates?.[bcd4.id]?.d).toBe(0);

    // Multi-color 7-segment color selection across all 6 colors ('red'..'white')
    for (const color of ['green', 'blue', 'amber', 'cyan', 'white', 'red'] as const) {
      useStudioStore.getState().setSevenSegColor(bcd4.id, color);
      const rCol = useStudioStore.getState().stepSimulation(0.05);
      expect(rCol.sevenSegStates?.[bcd4.id]?.ledColor).toBe(color);
    }
  });
});
