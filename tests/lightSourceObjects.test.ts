/**
 * CircuitLoft — Phase 54 3D Optical Light Sources (`obj-light-candle`, `obj-light-cursor`)
 * & Live Physical Optical Coupling to GL5528 LDR Photoresistor + Shadow Occlusion Tests
 */

import { describe, expect, it } from 'vitest';
import { getHoleWorldPosition } from '../src/core/breadboardGeometry';
import {
  getCatalogDevice,
  SCENE_OBJECT_SPECS,
  searchCatalog,
} from '../src/core/catalog';
import { compileNetlist } from '../src/core/netlist';
import {
  createVclabProject,
  parseVclab,
  serializeVclab,
} from '../src/core/projectFile';
import {
  computeLdrResistanceOhms,
  computeOpticalLdrEffectiveLux,
  computeOpticalShadowOcclusion,
  resolveLdrWorldPosition,
  stepLiveWorkbenchSimulation,
} from '../src/core/simulation';
import type {
  BenchModule,
  PlacedComponent,
  PlacedSceneObject,
  StudioBenchSnapshot,
} from '../src/core/types';
import { checkWorkbenchEntityCollision } from '../src/core/workbenchCollision';
import {
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
} from '../src/store/helpers/storeTypes';
import { useStudioStore } from '../src/store/useStudioStore';

function buildLdrDividerCircuit() {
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

  // 5V PSU -> 10kΩ (C10..C14) -> LDR GL5528 (E14..E18) -> GND (A18)
  const rTop: PlacedComponent = {
    id: 'r-top',
    catalogId: 'res-family-carbon-025w',
    designator: 'R1',
    value: '10kΩ',
    numericValue: 10_000,
    rotationDeg: 0,
    pins: [
      { pinId: '1', boardId: 'bb-1', holeId: 'C10' },
      { pinId: '2', boardId: 'bb-1', holeId: 'C14' },
    ],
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

  const psu = {
    ...createDefaultPsuState(),
    power: true,
    outputEnabled: true,
    ch1V: 5.0,
    ch1ILim: 1.0,
    posTarget: { boardId: 'bb-1', holeId: 'A10' },
    negTarget: { boardId: 'bb-1', holeId: 'A18' },
  };

  const modules = [mod];
  const components = [rTop, ldr];
  const rigol = createDefaultRigolState();
  const netlist = compileNetlist({
    modules,
    components,
    wires: [],
    instruments: [],
    rigol,
  });

  const ldrPos = resolveLdrWorldPosition(ldr, modules);
  return {
    mod,
    modules,
    rTop,
    ldr,
    components,
    psu,
    acSource: createDefaultAcSourceState(),
    multimeter: createDefaultMultimeterState(),
    rigol,
    netlist,
    ldrPos,
  };
}

describe('Phase 54 — 3D Optical Light Sources & Live LDR Physics Coupling', () => {
  it('registers obj-light-candle & obj-light-cursor in SCENE_OBJECT_SPECS, catalog, store, and .vclab persistence', () => {
    expect(SCENE_OBJECT_SPECS['obj-light-candle']).toBeDefined();
    expect(SCENE_OBJECT_SPECS['obj-light-cursor']).toBeDefined();
    expect(SCENE_OBJECT_SPECS['obj-light-candle'].shape).toBe('light-candle');
    expect(SCENE_OBJECT_SPECS['obj-light-cursor'].shape).toBe('light-cursor');

    const candleDev = getCatalogDevice('obj-light-candle');
    const cursorDev = getCatalogDevice('obj-light-cursor');
    expect(candleDev?.category).toBe('scene-objects');
    expect(candleDev?.placementMode).toBe('scene-object');
    expect(candleDev?.physicalPreviewId).toBe('scene-light-candle');
    expect(cursorDev?.category).toBe('scene-objects');
    expect(cursorDev?.placementMode).toBe('scene-object');
    expect(cursorDev?.physicalPreviewId).toBe('scene-light-cursor');

    // Bilingual search discoverability
    expect(searchCatalog('شمع').map((d) => d.id)).toContain('obj-light-candle');
    expect(searchCatalog('چراغ‌قوه').map((d) => d.id)).toContain('obj-light-cursor');
    expect(searchCatalog('flashlight').map((d) => d.id)).toContain('obj-light-cursor');

    // Store creation + .vclab round-trip serialization
    useStudioStore.getState().newProject();
    const candle = useStudioStore.getState().addSceneObject('obj-light-candle', {
      x: 0.14,
      z: 0.18,
      lightIntensityLux: 480,
      lightColorHex: '#ffb347',
    });
    const flashlight = useStudioStore.getState().addSceneObject('obj-light-cursor', {
      x: 0.0,
      z: 0.02,
      y: 0.062,
      lightIntensityLux: 850,
      lightFollowCursor: true,
      lightColorHex: '#e0f2fe',
    });
    expect(candle).not.toBeNull();
    expect(flashlight).not.toBeNull();
    expect(candle!.lightEnabled).toBe(true);
    expect(candle!.lightIntensityLux).toBe(480);
    expect(candle!.lightFollowCursor).toBe(false);
    expect(flashlight!.lightEnabled).toBe(true);
    expect(flashlight!.lightIntensityLux).toBe(850);
    expect(flashlight!.lightFollowCursor).toBe(true);
    expect(flashlight!.y).toBeCloseTo(0.062, 4);

    const st = useStudioStore.getState();
    const snapshot: StudioBenchSnapshot = {
      modules: st.modules,
      components: st.components,
      wires: st.wires,
      instruments: st.instruments,
      sceneObjects: st.sceneObjects,
      pickedDeviceIds: st.pickedDeviceIds,
      psu: st.psu,
      acSource: st.acSource,
      multimeter: st.multimeter,
      rigol: st.rigol,
      globalFidelity: st.globalFidelity,
    };
    const vclab = createVclabProject({
      name: 'Optical Light Test',
      snapshot,
      netlist: st.netlist.canonical,
    });
    const parsed = parseVclab(serializeVclab(vclab));
    expect(parsed.valid).toBe(true);
    const savedObjs = parsed.project!.breadboard3d.sceneObjects ?? [];
    const savedCandle = savedObjs.find((o) => o.catalogId === 'obj-light-candle');
    const savedFlash = savedObjs.find((o) => o.catalogId === 'obj-light-cursor');
    expect(savedCandle).toBeDefined();
    expect(savedCandle!.lightEnabled).toBe(true);
    expect(savedCandle!.lightIntensityLux).toBe(480);
    expect(savedCandle!.lightColorHex).toBe('#ffb347');
    expect(savedFlash).toBeDefined();
    expect(savedFlash!.lightEnabled).toBe(true);
    expect(savedFlash!.lightIntensityLux).toBe(850);
    expect(savedFlash!.lightFollowCursor).toBe(true);
    expect(savedFlash!.lightColorHex).toBe('#e0f2fe');
    expect(savedFlash!.y).toBeCloseTo(0.062, 4);
  });

  it('couples obj-light-candle & obj-light-cursor live to GL5528 LDR via inverse-square optics and updates MNA current without mutating params15', () => {
    const c = buildLdrDividerCircuit();
    const [lx, , lz] = c.ldrPos;

    // 1. Candle far away (30 cm) vs candle close to LDR (3.5 cm in front of breadboard)
    const candleFar: PlacedSceneObject = {
      id: 'light-candle-1',
      catalogId: 'obj-light-candle',
      shape: 'light-candle',
      label: 'LIGHT1',
      x: lx,
      y: 0,
      z: lz + 0.30,
      rotationY: 0,
      dimensionsM: SCENE_OBJECT_SPECS['obj-light-candle'].defaultDimensionsM,
      colorHex: '#fef3c7',
      lightEnabled: true,
      lightIntensityLux: 350,
      lightFollowCursor: false,
      lightColorHex: '#ffb347',
    };
    const candleNear: PlacedSceneObject = {
      ...candleFar,
      z: lz + 0.035,
    };

    const optFar = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [candleFar])!;
    const optNear = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [candleNear])!;
    // Unified ambient baseline (100 lux) + inverse-square candle contribution:
    // near candle contribution must be >4x far candle contribution and raise effectiveLux well above 100 lux!
    expect(optNear.ambientLux).toBe(100);
    expect(optNear.lightContributionLux).toBeGreaterThan(optFar.lightContributionLux * 4);
    expect(optNear.effectiveLux).toBeGreaterThan(optFar.effectiveLux * 2.2);

    const simFar = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [candleFar],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    const simNear = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [candleNear],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });

    const iFar = Math.abs(simFar.components['ldr-1'].currentA);
    const iNear = Math.abs(simNear.components['ldr-1'].currentA);
    const vFar = Math.abs(simFar.components['ldr-1'].voltageV);
    const vNear = Math.abs(simNear.components['ldr-1'].voltageV);
    // Closer candle -> much higher lux -> lower LDR resistance -> higher divider current & lower V_LDR!
    expect(simNear.components['ldr-1'].effectiveLightLux!).toBeGreaterThan(150);
    expect(iNear).toBeGreaterThan(iFar * 1.06);
    expect(vNear).toBeLessThan(vFar * 0.65);

    // Factory params15 MUST remain completely untouched
    expect(c.ldr.params15).toBeUndefined();

    // 2. Cursor flashlight directly overhead: low height (y=0.032m) vs high elevation (y=0.14m) vs off to side (+10cm)
    const flashLow: PlacedSceneObject = {
      id: 'light-cursor-1',
      catalogId: 'obj-light-cursor',
      shape: 'light-cursor',
      label: 'LIGHT2',
      x: lx,
      y: 0.032,
      z: lz,
      rotationY: 0,
      dimensionsM: SCENE_OBJECT_SPECS['obj-light-cursor'].defaultDimensionsM,
      colorHex: '#334155',
      lightEnabled: true,
      lightIntensityLux: 900,
      lightFollowCursor: true,
      lightColorHex: '#e0f2fe',
    };
    const flashHigh: PlacedSceneObject = { ...flashLow, y: 0.14 };
    const flashSide: PlacedSceneObject = { ...flashLow, x: lx + 0.10 };

    const optLow = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [flashLow])!;
    const optHigh = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [flashHigh])!;
    const optSide = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [flashSide])!;
    const luxLow = optLow.effectiveLux;
    const luxHigh = optHigh.effectiveLux;
    const luxSide = optSide.effectiveLux;

    // Directly overhead & close yields high beam illuminance; raising or moving sideways drops strongly
    expect(luxLow).toBeGreaterThan(700);
    expect(optLow.lightContributionLux).toBeGreaterThan(optHigh.lightContributionLux * 5);
    expect(optLow.lightContributionLux).toBeGreaterThan(optSide.lightContributionLux * 10);
    expect(luxLow).toBeGreaterThan(luxHigh * 3.5);
    expect(luxLow).toBeGreaterThan(luxSide * 6);

    const simFlashOnLdr = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [flashLow],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    // At ~800 lux, R_LDR ≈ 460 Ω -> divider V_LDR ≈ 5V * 460 / 10460 ≈ 0.22V!
    expect(Math.abs(simFlashOnLdr.components['ldr-1'].voltageV)).toBeLessThan(0.45);
    expect(Math.abs(simFlashOnLdr.components['ldr-1'].currentA)).toBeGreaterThan(0.00045);
  });

  it('blocks light via solid obj-wall shadow occlusion and returns LDR to dark resistance when turned OFF', () => {
    const c = buildLdrDividerCircuit();
    const [lx, , lz] = c.ldrPos;

    // Candle 6 cm in front of LDR
    const candleOn: PlacedSceneObject = {
      id: 'candle-1',
      catalogId: 'obj-light-candle',
      shape: 'light-candle',
      label: 'LIGHT1',
      x: lx,
      y: 0,
      z: lz + 0.06,
      rotationY: 0,
      dimensionsM: SCENE_OBJECT_SPECS['obj-light-candle'].defaultDimensionsM,
      colorHex: '#fef3c7',
      lightEnabled: true,
      lightIntensityLux: 500,
      lightFollowCursor: false,
      lightColorHex: '#ffb347',
    };

    // Reflector wall placed directly between candle (lz + 0.06) and LDR (lz)
    const wallBetween: PlacedSceneObject = {
      id: 'wall-1',
      catalogId: 'obj-wall',
      shape: 'wall',
      label: 'OBJ1',
      x: lx,
      y: 0,
      z: lz + 0.03,
      rotationY: 0,
      dimensionsM: SCENE_OBJECT_SPECS['obj-wall'].defaultDimensionsM,
      colorHex: '#94a3b8',
    };

    const candleOff: PlacedSceneObject = { ...candleOn, lightEnabled: false };

    const litOpt = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [candleOn])!;
    const shadowedOpt = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [candleOn, wallBetween])!;
    const offOpt = computeOpticalLdrEffectiveLux(c.ldr, c.modules, [candleOff])!;

    expect(litOpt.occludedByIds).toHaveLength(0);
    expect(shadowedOpt.occludedByIds).toContain('wall-1');
    // Wall blocks 92% of direct candle contribution, and turning candle OFF returns cleanly to unified 100 lux baseline
    expect(shadowedOpt.lightContributionLux).toBeLessThan(litOpt.lightContributionLux * 0.15);
    expect(shadowedOpt.effectiveLux).toBeLessThan(litOpt.effectiveLux * 0.55);
    expect(offOpt.effectiveLux).toBeCloseTo(100, 1);

    // Explicitly configuring dark room (10 lux via iotConfig.lightLux) respects the datasheet ambient slider
    const darkLdr = { ...c.ldr, iotConfig: { lightLux: 10 } };
    const darkOffOpt = computeOpticalLdrEffectiveLux(darkLdr, c.modules, [candleOff])!;
    expect(darkOffOpt.effectiveLux).toBeCloseTo(10, 1);

    // Direct ray-segment occlusion check
    const occ = computeOpticalShadowOcclusion(
      [lx, 0.038, lz + 0.06],
      c.ldrPos,
      [candleOn, wallBetween],
      candleOn.id
    );
    expect(occ.occluded).toBe(true);
    expect(occ.factor).toBeCloseTo(0.08, 3);

    // Verify full MNA circuit reacts: dark / shadowed LDR has high R (~5–10 kΩ) vs lit LDR (~1.3 kΩ)
    const simLit = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [candleOn],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    const simShadow = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [candleOn, wallBetween],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    const simOff = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: c.components,
      modules: c.modules,
      sceneObjects: [candleOff],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });

    const vLit = Math.abs(simLit.components['ldr-1'].voltageV);
    const vShadow = Math.abs(simShadow.components['ldr-1'].voltageV);
    const vOff = Math.abs(simOff.components['ldr-1'].voltageV);
    // V_LDR rises clearly when shadowed or turned OFF (100 lux baseline -> ~2.0 kΩ vs 10k -> ~0.83 V, vs lit ~0.42 V)
    expect(vShadow).toBeGreaterThan(vLit * 1.5);
    expect(vOff).toBeGreaterThan(vShadow);
    expect(vOff).toBeGreaterThan(0.75);
    expect(vOff).toBeLessThan(0.95);

    // In dark-room ambient (10 lux via iotConfig.lightLux), turning candle OFF returns to ~10 kΩ -> ~2.50 V!
    const simDarkOff = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: [c.rTop, darkLdr],
      modules: c.modules,
      sceneObjects: [candleOff],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    const vDarkOff = Math.abs(simDarkOff.components['ldr-1'].voltageV);
    expect(vDarkOff).toBeGreaterThan(2.2);
    expect(vDarkOff).toBeLessThan(2.8);
  });

  it('enforces desk collision for obj-light-candle while allowing hovering obj-light-cursor freely over breadboards', () => {
    const c = buildLdrDividerCircuit();
    const scene = {
      modules: c.modules,
      components: c.components,
      instruments: [],
      sceneObjects: [],
    };

    // Candle on top of breadboard at (0, 0) MUST be blocked
    const candleOnBoard = checkWorkbenchEntityCollision(
      {
        kind: 'scene-object',
        x: 0,
        y: 0,
        z: 0,
        dimensionsM: SCENE_OBJECT_SPECS['obj-light-candle'].defaultDimensionsM,
        shape: 'light-candle',
        rotationY: 0,
      },
      scene
    );
    expect(candleOnBoard.blocked).toBe(true);

    // Hovering cursor flashlight directly over breadboard at (0, 0.048, 0) MUST be allowed
    const cursorOverBoard = checkWorkbenchEntityCollision(
      {
        kind: 'scene-object',
        x: 0,
        y: 0.048,
        z: 0,
        dimensionsM: SCENE_OBJECT_SPECS['obj-light-cursor'].defaultDimensionsM,
        shape: 'light-cursor',
        rotationY: 0,
      },
      scene
    );
    expect(cursorOverBoard.blocked).toBe(false);
    expect(cursorOverBoard.hits).toHaveLength(0);
  });

  it('preserves 100% legacy manual LDR behavior whenever no 3D light source object is on the bench', () => {
    const c = buildLdrDividerCircuit();
    // Place an unrelated solid cube — still NO light sources
    const cube: PlacedSceneObject = {
      id: 'cube-1',
      catalogId: 'obj-cube',
      shape: 'cube',
      label: 'OBJ1',
      x: 0.15,
      y: 0,
      z: 0.15,
      rotationY: 0,
      dimensionsM: SCENE_OBJECT_SPECS['obj-cube'].defaultDimensionsM,
      colorHex: '#38bdf8',
    };

    expect(computeOpticalLdrEffectiveLux(c.ldr, c.modules, [])).toBeNull();
    expect(computeOpticalLdrEffectiveLux(c.ldr, c.modules, [cube])).toBeNull();

    // Manual iotConfig.lightLux = 500 -> exact legacy formula R(500) = 10k * (10/500)^0.7 ≈ 647 Ω
    const manualLdr: PlacedComponent = {
      ...c.ldr,
      iotConfig: { lightLux: 500 },
    };
    const expectedR = computeLdrResistanceOhms(manualLdr);
    const expectedV = (5.0 * expectedR) / (10_000 + expectedR);

    const sim = stepLiveWorkbenchSimulation({
      netlist: c.netlist,
      components: [c.rTop, manualLdr],
      modules: c.modules,
      sceneObjects: [cube],
      psu: c.psu,
      acSource: c.acSource,
      multimeter: c.multimeter,
      globalFidelity: 'realistic',
      prevResult: null,
      dtSec: 0.016,
    });
    expect(sim.components['ldr-1'].effectiveLightLux).toBeUndefined();
    expect(Math.abs(sim.components['ldr-1'].voltageV)).toBeCloseTo(expectedV, 2);

    // Ensure hole helper sanity
    const wp = getHoleWorldPosition(c.mod, 'E14');
    expect(wp).not.toBeNull();
  });
});
