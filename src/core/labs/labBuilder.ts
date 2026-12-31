/**
 * CircuitLoft — Atomic Auto-Build Materializer for All 20 Progressive Labs
 *
 * Converts a declarative LabBenchPreset into a clean, non-overlapping StudioBenchSnapshot:
 * - Rear instrument row at z = -0.22 m (PSU x = -0.36, RIGOL x = 0, AC x = +0.35, DMM x = +0.28 z = +0.05)
 * - MB-102 830 Breadboard centered cleanly at (0, 0, +0.05)
 * - Exact non-shorted breadboard hole coordinates, trench-straddling ICs/Transformers/Switches
 * - Neat color-coded jumper wires + connected needle-point probes + live energized outputs
 */

import { getCatalogDevice, getDefaultIotConfig, getDefaultParams15, SCENE_OBJECT_SPECS } from '../catalog';
import { formatEngineeringValue, formatResistance } from '../colorCodes';
import { resolveRigidPinHoles } from '../breadboardGeometry';
import { DEFAULT_RIGOL_MEASUREMENTS } from '../contracts';
import { AMBIENT_TEMP_C } from '../simulation/thermal';
import {
  makeComponentPinEndpoint,
  type AcSourceState,
  type BenchModule,
  type JumperWire,
  type MultimeterState,
  type PinConnection,
  type PlacedComponent,
  type PlacedInstrument,
  type PlacedSceneObject,
  type PsuState,
  type RigolState,
  type StudioBenchSnapshot,
  type WireEndpoint,
} from '../types';
import type { LabBenchPreset } from './types';
import { routeBenEaterFlatWires } from './flatWireRouter';

function makeFreshRigol(): RigolState {
  return {
    power: true,
    running: true,
    singleArmed: false,
    activeCh: 1,
    channels: {
      1: {
        channel: 1,
        enabled: true,
        vScale: 2.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#facc15',
      },
      2: {
        channel: 2,
        enabled: false,
        vScale: 2.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#22d3ee',
      },
      3: {
        channel: 3,
        enabled: false,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#e879f9',
      },
      4: {
        channel: 4,
        enabled: false,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#3b82f6',
      },
    },
    timeScaleUs: 500,
    hPosDivs: 0,
    trigCh: 1,
    trigLevel: 0,
    trigMode: 'AUTO',
    trigSlope: 'rising',
    showMeasure: true,
    showCursor: false,
    selectedMeasurements: [...DEFAULT_RIGOL_MEASUREMENTS],
    calLugActive: false,
    displayMenuOpen: false,
    measureMenuOpen: false,
    gridBrightness: 0.65,
    displayVectors: true,
    persistence: false,
    bwLimit: false,
  };
}

function makeFreshPsu(): PsuState {
  return {
    power: true,
    outputEnabled: false,
    activeCh: 1,
    ch1V: 5.0,
    ch1ILim: 1.0,
    ch1ActualV: 0,
    ch1ActualA: 0,
    ch1Mode: 'OFF',
    ch2V: 12.0,
    ch2ILim: 1.0,
    ch2ActualV: 0,
    ch2ActualA: 0,
    ch2Mode: 'OFF',
    ch3V: 5.0,
    shortActive: false,
    posTarget: null,
    negTarget: null,
    ch2PosTarget: null,
    ch2NegTarget: null,
  };
}

function makeFreshAc(): AcSourceState {
  return {
    power: true,
    outputEnabled: false,
    vrms: 12.0,
    freqHz: 50,
    waveform: 'sine',
    currentLimitA: 2.0,
    actualVrms: 0,
    actualIrms: 0,
    ocpShort: false,
    hotTarget: null,
    neutralTarget: null,
  };
}

function makeFreshDmm(): MultimeterState {
  return {
    power: true,
    mode: 'DCV',
    hold: false,
    heldDisplay: null,
    relActive: false,
    relReference: null,
    minMaxMode: 'live',
    minValue: null,
    maxValue: null,
    autoRange: true,
    manualRangeIdx: 0,
    backlightOn: true,
    liveReading: null,
    liveUnit: 'V',
    liveFormatted: '0.000 V',
    overload: false,
    continuityBeep: false,
    redTarget: null,
    blackTarget: null,
  };
}

/**
 * Materialize a LabBenchPreset into an atomic, clean StudioBenchSnapshot.
 */
export function materializeLabPreset(labId: string, preset: LabBenchPreset): StudioBenchSnapshot {
  const slug = labId.replace(/[^a-z0-9]/gi, '_');
  const boardId = `mod_${slug}_bb1`;

  const bbModule: BenchModule = {
    id: boardId,
    kind: 'bb-830',
    catalogId: 'bb-830',
    label: 'BB1',
    x: preset.primaryBoardPos ? preset.primaryBoardPos[0] : 0,
    y: 0,
    z: preset.primaryBoardPos ? preset.primaryBoardPos[1] : 0.05,
    rotationY: 0,
  };

  const modules: BenchModule[] = [bbModule];
  if (preset.extraModules) {
    preset.extraModules.forEach((em, idx) => {
      const kind = em.kind ?? 'bb-830';
      modules.push({
        id: `mod_${slug}_bb${idx + 2}`,
        kind,
        catalogId: kind,
        label: em.label ?? `BB${idx + 2}`,
        x: em.x,
        y: 0,
        z: em.z,
        rotationY: em.rotationY ?? 0,
      });
    });
  }

  const getBoard = (boardIdx?: number): BenchModule => modules[boardIdx ?? 0] ?? bbModule;
  const getBoardId = (boardIdx?: number): string => getBoard(boardIdx).id;

  const instruments: PlacedInstrument[] = [];
  const pickedSet = new Set<string>(modules.map((m) => m.catalogId));

  const psu = makeFreshPsu();
  const acSource = makeFreshAc();
  const rigol = makeFreshRigol();
  const multimeter = makeFreshDmm();

  if (preset.usePsu) {
    instruments.push({
      id: `inst_${slug}_psu`,
      catalogId: 'inst-matrix-psu',
      label: 'PSU1',
      x: preset.usePsu.pose?.x ?? -0.36,
      y: 0,
      z: preset.usePsu.pose?.z ?? -0.22,
      rotationY: preset.usePsu.pose?.rotationY ?? 0.08,
    });
    pickedSet.add('inst-matrix-psu');
    psu.power = true;
    psu.outputEnabled = preset.usePsu.outputEnabled ?? true;
    psu.ch1V = preset.usePsu.ch1V;
    psu.ch1ILim = preset.usePsu.ch1ILim ?? 1.0;
    psu.posTarget = { boardId: getBoardId(preset.usePsu.ch1PosBoardIdx), holeId: preset.usePsu.ch1PosHole };
    psu.negTarget = { boardId: getBoardId(preset.usePsu.ch1NegBoardIdx), holeId: preset.usePsu.ch1NegHole };
    if (preset.usePsu.ch2V !== undefined && preset.usePsu.ch2PosHole && preset.usePsu.ch2NegHole) {
      psu.ch2V = preset.usePsu.ch2V;
      psu.ch2ILim = preset.usePsu.ch2ILim ?? 1.0;
      psu.ch2PosTarget = { boardId, holeId: preset.usePsu.ch2PosHole };
      psu.ch2NegTarget = { boardId, holeId: preset.usePsu.ch2NegHole };
    }
  }

  if (preset.useRigol) {
    instruments.push({
      id: `inst_${slug}_rigol`,
      catalogId: 'inst-rigol-ds1054z',
      label: 'OSC1',
      x: preset.useRigol.pose?.x ?? 0,
      y: 0,
      z: preset.useRigol.pose?.z ?? -0.22,
      rotationY: preset.useRigol.pose?.rotationY ?? 0,
    });
    pickedSet.add('inst-rigol-ds1054z');
    rigol.power = true;
    rigol.running = true;
    rigol.showMeasure = true;
    if (preset.useRigol.timeScaleUs !== undefined) rigol.timeScaleUs = preset.useRigol.timeScaleUs;
    if (preset.useRigol.trigLevel !== undefined) rigol.trigLevel = preset.useRigol.trigLevel;
    if (preset.useRigol.selectedMeasurements) {
      rigol.selectedMeasurements = [...preset.useRigol.selectedMeasurements];
    }
    if (preset.useRigol.ch1Hole) {
      rigol.channels[1].enabled = true;
      rigol.channels[1].probeTarget = {
        kind: 'hole',
        boardId: getBoardId(preset.useRigol.ch1BoardIdx),
        holeId: preset.useRigol.ch1Hole,
      };
      if (preset.useRigol.ch1VScale !== undefined) rigol.channels[1].vScale = preset.useRigol.ch1VScale;
      if (preset.useRigol.ch1OffsetDivs !== undefined) rigol.channels[1].offsetDivs = preset.useRigol.ch1OffsetDivs;
      if (preset.useRigol.ch1Coupling !== undefined) rigol.channels[1].coupling = preset.useRigol.ch1Coupling;
    }
    if (preset.useRigol.ch2Hole) {
      rigol.channels[2].enabled = true;
      rigol.channels[2].probeTarget = {
        kind: 'hole',
        boardId: getBoardId(preset.useRigol.ch2BoardIdx),
        holeId: preset.useRigol.ch2Hole,
      };
      if (preset.useRigol.ch2VScale !== undefined) rigol.channels[2].vScale = preset.useRigol.ch2VScale;
    }
  }

  if (preset.useAc) {
    instruments.push({
      id: `inst_${slug}_ac`,
      catalogId: 'inst-aps-500x',
      label: 'AC1',
      x: preset.useAc.pose?.x ?? 0.35,
      y: 0,
      z: preset.useAc.pose?.z ?? -0.22,
      rotationY: preset.useAc.pose?.rotationY ?? -0.08,
    });
    pickedSet.add('inst-aps-500x');
    acSource.power = true;
    acSource.outputEnabled = preset.useAc.outputEnabled ?? true;
    acSource.vrms = preset.useAc.vrms;
    acSource.freqHz = preset.useAc.freqHz;
    acSource.waveform = preset.useAc.waveform ?? 'sine';
    acSource.currentLimitA = preset.useAc.currentLimitA ?? 2.0;
    acSource.hotTarget = { boardId: getBoardId(preset.useAc.hotBoardIdx), holeId: preset.useAc.hotHole };
    acSource.neutralTarget = { boardId: getBoardId(preset.useAc.neutralBoardIdx), holeId: preset.useAc.neutralHole };
  }

  if (preset.useDmm) {
    instruments.push({
      id: `inst_${slug}_dmm`,
      catalogId: 'inst-rolls-mu118',
      label: 'DMM1',
      x: preset.useDmm.pose?.x ?? 0.28,
      y: 0,
      z: preset.useDmm.pose?.z ?? 0.05,
      rotationY: preset.useDmm.pose?.rotationY ?? -0.2,
    });
    pickedSet.add('inst-rolls-mu118');
    multimeter.power = true;
    multimeter.mode = preset.useDmm.mode;
    multimeter.redTarget = { boardId: getBoardId(preset.useDmm.redBoardIdx), holeId: preset.useDmm.redHole };
    multimeter.blackTarget = { boardId: getBoardId(preset.useDmm.blackBoardIdx), holeId: preset.useDmm.blackHole };
  }

  // Place components cleanly with deterministic unique designators
  const prefixCounts = new Map<string, number>();
  const components: PlacedComponent[] = [];
  const compIdByDesignator = new Map<string, string>();

  for (let i = 0; i < preset.components.length; i++) {
    const spec = preset.components[i];
    const dev = getCatalogDevice(spec.catalogId);
    if (!dev) continue;
    pickedSet.add(dev.id);

    const count = (prefixCounts.get(dev.designatorPrefix) ?? 0) + 1;
    prefixCounts.set(dev.designatorPrefix, count);
    const designator = spec.designator ?? `${dev.designatorPrefix}${count}`;
    const compId = `cmp_${slug}_${i + 1}`;
    compIdByDesignator.set(designator, compId);

    let pins: PinConnection[] = [];
    const rot = spec.rotationDeg ?? 0;
    const targetMod = getBoard(spec.boardIdx);

    if (spec.benchPos || dev.placementMode === 'bench-component') {
      pins = dev.pins.map((p) => {
        const ep = makeComponentPinEndpoint(compId, p.id);
        return { pinId: p.id, boardId: ep.boardId, holeId: ep.holeId };
      });
    } else if (dev.placementMode === 'two-pin-stretch' && spec.pin1Hole && spec.pin2Hole) {
      pins = [
        { pinId: dev.pins[0].id, boardId: targetMod.id, holeId: spec.pin1Hole },
        { pinId: dev.pins[1].id, boardId: targetMod.id, holeId: spec.pin2Hole },
      ];
    } else if (dev.placementMode === 'multi-pin-rigid' && spec.anchorHole) {
      const resolved = resolveRigidPinHoles(targetMod, spec.anchorHole, dev.pins, rot);
      if (resolved.valid) {
        pins = resolved.mappedPins.map((p) => ({
          pinId: p.pinId,
          boardId: p.boardId,
          holeId: p.holeId,
        }));
      }
    }

    const base15 = getDefaultParams15(dev.id);
    const params15 = {
      ...base15,
      ...(spec.params15Override ?? {}),
      ...(spec.wiperPosition !== undefined ? { wiperPosition: spec.wiperPosition } : {}),
      ...(spec.switchClosed !== undefined ? { switchClosed: spec.switchClosed } : {}),
    };

    const baseIot = getDefaultIotConfig(dev.id);
    const iotConfig =
      baseIot || spec.iotConfig
        ? { ...(baseIot ?? {}), ...(spec.iotConfig ?? {}) }
        : undefined;

    const overrideNom = spec.params15Override?.nominalValue;
    const effectiveNumericValue =
      typeof overrideNom === 'number' && Number.isFinite(overrideNom) && overrideNom > 0 && dev.parametricPassive
        ? overrideNom
        : dev.defaultNumericValue;

    const valueStr =
      dev.id === 'sw-tactile' && spec.switchClosed !== undefined
        ? spec.switchClosed
          ? 'CLOSED'
          : 'OPEN'
        : typeof overrideNom === 'number' && Number.isFinite(overrideNom) && overrideNom > 0 && dev.parametricPassive
          ? dev.category === 'resistors'
            ? formatResistance(overrideNom)
            : dev.unit
              ? formatEngineeringValue(overrideNom, dev.unit)
              : dev.defaultValue
          : dev.defaultValue;

    components.push({
      id: compId,
      catalogId: dev.id,
      designator,
      value: valueStr,
      numericValue: effectiveNumericValue,
      bandCount: dev.defaultBandCount,
      tolerancePercent: dev.defaultTolerancePercent,
      rotationDeg: rot,
      benchPos: spec.benchPos,
      pins,
      iotConfig,
      params15,
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    });
  }

  const resolveEndpoint = (
    hole?: string,
    compPin?: [string, string],
    boardIdx?: number
  ): WireEndpoint => {
    if (compPin) {
      const targetCompId = compIdByDesignator.get(compPin[0]) ?? compPin[0];
      return makeComponentPinEndpoint(targetCompId, compPin[1]);
    }
    return { boardId: getBoardId(boardIdx), holeId: hole ?? 'A1' };
  };

  // Resolve RIGOL component-pin probes if specified
  if (preset.useRigol?.ch1CompPin) {
    const ep = resolveEndpoint(undefined, preset.useRigol.ch1CompPin);
    rigol.channels[1].enabled = true;
    rigol.channels[1].probeTarget = { kind: 'hole', boardId: ep.boardId, holeId: ep.holeId };
    if (preset.useRigol.ch1VScale !== undefined) rigol.channels[1].vScale = preset.useRigol.ch1VScale;
    if (preset.useRigol.ch1OffsetDivs !== undefined) rigol.channels[1].offsetDivs = preset.useRigol.ch1OffsetDivs;
    if (preset.useRigol.ch1Coupling !== undefined) rigol.channels[1].coupling = preset.useRigol.ch1Coupling;
  }
  if (preset.useRigol?.ch2CompPin) {
    const ep = resolveEndpoint(undefined, preset.useRigol.ch2CompPin);
    rigol.channels[2].enabled = true;
    rigol.channels[2].probeTarget = { kind: 'hole', boardId: ep.boardId, holeId: ep.holeId };
    if (preset.useRigol.ch2VScale !== undefined) rigol.channels[2].vScale = preset.useRigol.ch2VScale;
  }

  let wires: JumperWire[] = preset.wires.map((w, idx) => ({
    id: `wire_${slug}_${idx + 1}`,
    start: resolveEndpoint(w.fromHole, w.fromCompPin, w.fromBoardIdx),
    end: resolveEndpoint(w.toHole, w.toCompPin, w.toBoardIdx),
    style: w.style ?? 'arched',
    color: w.color,
    waypoints: w.waypoints ? w.waypoints.map((wp) => ({ ...wp })) : [],
  }));

  if (preset.routeFlatWires) {
    wires = routeBenEaterFlatWires(modules, components, wires, preset.wires);
  }

  const sceneObjects: PlacedSceneObject[] = (preset.sceneObjects ?? []).map((so, idx) => {
    const spec = SCENE_OBJECT_SPECS[so.catalogId];
    pickedSet.add(so.catalogId);
    return {
      id: `obj_${slug}_${idx + 1}`,
      catalogId: so.catalogId,
      shape: spec.shape,
      label: so.label ?? `OBJ${idx + 1}`,
      x: so.x,
      y: so.y ?? 0,
      z: so.z,
      rotationY: so.rotationY ?? 0,
      dimensionsM: so.dimensionsM ?? [...spec.defaultDimensionsM],
      colorHex: so.colorHex ?? spec.defaultColorHex,
      reflectivity: so.reflectivity ?? spec.defaultReflectivity,
    };
  });

  return {
    modules,
    instruments,
    components,
    wires,
    sceneObjects,
    rigol,
    psu,
    acSource,
    multimeter,
    globalFidelity: 'realistic',
    pickedDeviceIds: Array.from(pickedSet),
  };
}
