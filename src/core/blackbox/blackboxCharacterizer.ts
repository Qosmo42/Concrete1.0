/**
 * CircuitLoft — Phase 18 Automatic Live Circuit Black-Box Characterizer
 *
 * Inspects ANY breadboard circuit on the workbench, auto-detects its inputs, outputs &
 * minimal JEDEC DIP package (`dip-8`..`dip-24`), and runs the REAL `compileNetlist` +
 * `stepLiveWorkbenchSimulation` MNA engine across all binary input combinations (up to 64)
 * or a 6-point analog transfer sweep — with ZERO mutation of live workbench state!
 */

import { makeHoleKey } from '../breadboardGeometry';
import { compileNetlist } from '../netlist';
import { structuredCloneSafe } from '../projectFile';
import { resetDigitalLogicStates, stepLiveWorkbenchSimulation } from '../simulation';
import type { IotMnaPinDrive } from '../simulation/iotLogicModels';
import type {
  AcSourceState,
  BenchModule,
  JumperWire,
  MultimeterState,
  PlacedComponent,
  PlacedInstrument,
  PsuState,
  RigolState,
} from '../types';
import { getMinimalBlackBoxPackage } from './blackboxRegistry';
import {
  BLACKBOX_PACKAGE_PIN_COUNT,
  type BlackBoxAccentId,
  type BlackBoxAnalogSample,
  type BlackBoxBehaviorKind,
  type BlackBoxDefinition,
  type BlackBoxPackageKind,
  type BlackBoxPinDef,
  type BlackBoxTruthRow,
} from './types';

export interface BlackBoxPinMapping {
  pinId: string;
  componentId: string;
  componentPinId?: string;
  dipBitIndex?: number;
}

export interface BlackBoxDraft {
  suggestedId: string;
  partCode: string;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  packageKind: BlackBoxPackageKind;
  accent: BlackBoxAccentId;
  behaviorKind: BlackBoxBehaviorKind;
  pins: BlackBoxPinDef[];
  inputComponentMap: Record<string, BlackBoxPinMapping>;
  outputComponentMap: Record<string, BlackBoxPinMapping>;
  sourceSummary: {
    componentCount: number;
    wireCount: number;
    sourceLabId?: string;
  };
}

/**
 * Inspect the current 3D workbench circuit and produce an editable `BlackBoxDraft`
 * auto-detected from switches, potentiometers, LEDs, displays, and logic ICs.
 */
export function detectCircuitBlackBoxDraft(input: {
  components: PlacedComponent[];
  wires: JumperWire[];
  modules: BenchModule[];
  activeLabId?: string | null;
}): BlackBoxDraft {
  const { components, wires, activeLabId } = input;

  const inputMappings: BlackBoxPinMapping[] = [];
  const outputMappings: BlackBoxPinMapping[] = [];

  const inNames = ['A', 'B', 'C', 'D', 'E', 'F'];
  let inIdx = 0;

  // 1. Detect switch / DIP / pot inputs
  for (const comp of components) {
    if (comp.catalogId === 'sw-dip-4') {
      // Check which DIP switch channels (1A/1B .. 4A/4B) are present on the breadboard
      const wiredBits: number[] = [];
      for (let bit = 0; bit < 4; bit++) {
        const pIn = comp.pins.find((p) => p.pinId === `${bit + 1}A`);
        const pOut = comp.pins.find((p) => p.pinId === `${bit + 1}B`);
        if (pIn && pOut) wiredBits.push(bit);
      }
      const activeBits = wiredBits.length > 0 ? wiredBits : [0, 1];
      for (const bit of activeBits) {
        if (inputMappings.length >= 6) break;
        const pid = inNames[inIdx++] ?? `IN${inIdx}`;
        inputMappings.push({
          pinId: pid,
          componentId: comp.id,
          componentPinId: `${bit + 1}B`,
          dipBitIndex: bit,
        });
      }
    } else if (comp.catalogId === 'sw-tactile' || comp.catalogId === 'sw-slide-spdt') {
      if (inputMappings.length >= 6) continue;
      const pid = inNames[inIdx++] ?? `IN${inIdx}`;
      inputMappings.push({
        pinId: pid,
        componentId: comp.id,
        componentPinId: comp.catalogId === 'sw-tactile' ? '2A' : '2',
      });
    }
  }

  // Fallback input detection: if no switches found, detect logic gate inputs or first resistor/pot input
  const hasDigitalGates = components.some(
    (c) => c.catalogId.startsWith('ic-74hc') || c.catalogId.startsWith('ic-cd4')
  );
  if (inputMappings.length === 0) {
    const firstGate = components.find((c) => c.catalogId.startsWith('ic-74hc'));
    if (firstGate) {
      const candidatePins = firstGate.catalogId === 'ic-74hc04' ? ['1A'] : ['1A', '1B'];
      for (const cp of candidatePins) {
        const pid = inNames[inIdx++] ?? `IN${inIdx}`;
        inputMappings.push({
          pinId: pid,
          componentId: firstGate.id,
          componentPinId: cp,
        });
      }
    } else {
      const potOrRes = components.find(
        (c) => c.catalogId.startsWith('pot-') || c.catalogId.startsWith('res-')
      );
      if (potOrRes) {
        inputMappings.push({
          pinId: 'IN',
          componentId: potOrRes.id,
          componentPinId: '1',
        });
      } else {
        inputMappings.push({
          pinId: 'A',
          componentId: components[0]?.id ?? '',
          componentPinId: components[0]?.pins[0]?.pinId ?? '1',
        });
      }
    }
  }

  // 2. Detect LED / display / motor / resistor midpoint outputs
  let outIdx = 0;
  for (const comp of components) {
    if (comp.catalogId.startsWith('led-') && comp.catalogId !== 'led-rgb-5mm') {
      const label =
        outputMappings.length === 0
          ? 'Y'
          : outputMappings.length === 1
            ? 'Y2'
            : `Y${++outIdx}`;
      outputMappings.push({
        pinId: label,
        componentId: comp.id,
        componentPinId: '1', // Anode
      });
    } else if (comp.catalogId === 'motor-dc-fa130') {
      outputMappings.push({
        pinId: `OUT${outputMappings.length + 1}`,
        componentId: comp.id,
        componentPinId: '+',
      });
    }
  }

  if (outputMappings.length === 0) {
    const firstGate = components.find((c) => c.catalogId.startsWith('ic-74hc'));
    if (firstGate) {
      outputMappings.push({
        pinId: 'Y',
        componentId: firstGate.id,
        componentPinId: '1Y',
      });
    } else {
      const pot = components.find((c) => c.catalogId.startsWith('pot-'));
      const resistors = components.filter((c) => c.catalogId.startsWith('res-'));
      if (pot) {
        outputMappings.push({ pinId: 'OUT', componentId: pot.id, componentPinId: 'W' });
      } else if (resistors.length >= 2) {
        outputMappings.push({
          pinId: 'OUT',
          componentId: resistors[1].id,
          componentPinId: '1',
        });
      } else if (components.length > 0) {
        const last = components[components.length - 1];
        outputMappings.push({
          pinId: 'OUT',
          componentId: last.id,
          componentPinId: last.pins[last.pins.length - 1]?.pinId ?? '2',
        });
      } else {
        outputMappings.push({ pinId: 'Y', componentId: '', componentPinId: '1' });
      }
    }
  }

  const behaviorKind: BlackBoxBehaviorKind =
    !hasDigitalGates &&
    !components.some((c) => c.catalogId.startsWith('sw-')) &&
    components.some((c) => c.catalogId.startsWith('res-') || c.catalogId.startsWith('pot-'))
      ? 'analog-transfer'
      : 'truth-table';

  // Arrange JEDEC DIP pins cleanly:
  //   Bottom row (1..N/2): Pin 1 = VCC, followed by inputs, Pin N/2 = GND
  //   Top row (N/2+1..N): Outputs (right-to-left) + NC padding if needed
  const neededBottom = 2 + inputMappings.length; // VCC + inputs + GND
  const neededTop = Math.max(1, outputMappings.length);
  const minPins = Math.max(neededBottom, neededTop) * 2;
  const packageKind = getMinimalBlackBoxPackage(minPins);
  const totalPins = BLACKBOX_PACKAGE_PIN_COUNT[packageKind];
  const nPerSide = totalPins / 2;

  const pins: BlackBoxPinDef[] = [];
  pins.push({ pinNumber: 1, id: 'VCC', label: 'VCC', dir: 'vcc' });
  inputMappings.forEach((m, idx) => {
    pins.push({ pinNumber: 2 + idx, id: m.pinId, label: m.pinId, dir: 'in' });
  });
  for (let p = 2 + inputMappings.length; p < nPerSide; p++) {
    pins.push({ pinNumber: p, id: `NC${p}`, label: 'NC', dir: 'out' });
  }
  pins.push({ pinNumber: nPerSide, id: 'GND', label: 'GND', dir: 'gnd' });

  outputMappings.forEach((m, idx) => {
    const pinNumber = nPerSide + 1 + idx;
    if (pinNumber <= totalPins) {
      pins.push({ pinNumber, id: m.pinId, label: m.pinId, dir: 'out' });
    }
  });
  for (let p = nPerSide + 1 + outputMappings.length; p <= totalPins; p++) {
    pins.push({ pinNumber: p, id: `NC${p}`, label: 'NC', dir: 'out' });
  }

  const inputComponentMap: Record<string, BlackBoxPinMapping> = {};
  for (const m of inputMappings) inputComponentMap[m.pinId] = m;
  const outputComponentMap: Record<string, BlackBoxPinMapping> = {};
  for (const m of outputMappings) outputComponentMap[m.pinId] = m;

  const slug = Math.random().toString(36).slice(2, 6).toUpperCase();
  const suggestedId = `bbx-custom-${slug.toLowerCase()}`;
  const partCode = `BBX-${slug}`;

  return {
    suggestedId,
    partCode,
    nameFa:
      behaviorKind === 'analog-transfer'
        ? `ماژول آنالوگ اختصاصی (${partCode})`
        : `آی‌سی منطقی اختصاصی (${partCode})`,
    nameEn:
      behaviorKind === 'analog-transfer'
        ? `Custom Analog Module (${partCode})`
        : `Custom Logic IC (${partCode})`,
    descriptionFa: `بلک‌باکس ساخته شده از ${components.length} قطعه و ${wires.length} سیم با شبیه‌سازی واقعی MNA.`,
    descriptionEn: `Black-Box IC characterized via real MNA from ${components.length} components and ${wires.length} wires.`,
    packageKind,
    accent: behaviorKind === 'analog-transfer' ? 'amber' : 'emerald',
    behaviorKind,
    pins,
    inputComponentMap,
    outputComponentMap,
    sourceSummary: {
      componentCount: components.length,
      wireCount: wires.length,
      sourceLabId: activeLabId ?? undefined,
    },
  };
}

export interface CharacterizeCircuitInput {
  modules: BenchModule[];
  components: PlacedComponent[];
  wires: JumperWire[];
  instruments: PlacedInstrument[];
  psu: PsuState;
  acSource: AcSourceState;
  rigol: RigolState;
  multimeter: MultimeterState;
  pins: BlackBoxPinDef[];
  behaviorKind: BlackBoxBehaviorKind;
  inputComponentMap?: Record<string, BlackBoxPinMapping>;
  outputComponentMap?: Record<string, BlackBoxPinMapping>;
}

export interface CharacterizeCircuitResult {
  behaviorKind: BlackBoxBehaviorKind;
  truthTable?: BlackBoxTruthRow[];
  analogCurve?: BlackBoxAnalogSample[];
  elapsedMs: number;
}

/**
 * Characterize a live workbench circuit using the REAL `compileNetlist` + `stepLiveWorkbenchSimulation`
 * MNA engine without mutating any live workbench state.
 */
export function characterizeWorkbenchCircuit(
  input: CharacterizeCircuitInput
): CharacterizeCircuitResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const baseComponents = structuredCloneSafe(input.components);
  const basePsu = structuredCloneSafe(input.psu);
  if (basePsu.posTarget && basePsu.negTarget) {
    basePsu.power = true;
    basePsu.outputEnabled = true;
    if (basePsu.ch1V < 1) basePsu.ch1V = 5;
  }

  const netlist = compileNetlist({
    modules: input.modules,
    components: baseComponents,
    wires: input.wires,
    instruments: input.instruments,
    rigol: input.rigol,
  });

  const getCompPinNet = (compId: string, pinId?: string): string | null => {
    const c = baseComponents.find((x) => x.id === compId);
    if (!c) return null;
    const p = pinId ? c.pins.find((x) => x.pinId === pinId) : c.pins[0];
    if (!p) return null;
    return netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)] ?? null;
  };

  if (input.behaviorKind === 'analog-transfer') {
    const outPin = input.pins.find((p) => p.dir === 'out');
    const outMap = outPin ? input.outputComponentMap?.[outPin.id] : undefined;
    const outNet = outMap ? getCompPinNet(outMap.componentId, outMap.componentPinId) : null;
    const sampleVolts = [0, 1, 2, 3, 4, 5];
    const analogCurve: BlackBoxAnalogSample[] = [];

    for (const vinV of sampleVolts) {
      const testPsu: PsuState = { ...basePsu, power: true, outputEnabled: true, ch1V: vinV };
      const res = stepLiveWorkbenchSimulation({
        netlist,
        components: baseComponents,
        psu: testPsu,
        acSource: input.acSource,
        multimeter: input.multimeter,
        globalFidelity: 'semi-ideal',
        prevResult: null,
        dtSec: 0.05,
        modules: input.modules,
      });
      const voutV = outNet ? Math.max(0, res.nodeVoltagesV[outNet] ?? 0) : 0;
      analogCurve.push({ vinV, voutV: Number(voutV.toFixed(3)) });
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      behaviorKind: 'analog-transfer',
      analogCurve,
      elapsedMs: Number((t1 - t0).toFixed(2)),
    };
  }

  // ---- Truth-table sweep (up to 6 binary inputs => <= 64 MNA combinations) ----
  const inPins = input.pins.filter((p) => p.dir === 'in').slice(0, 6);
  const outPins = input.pins.filter((p) => p.dir === 'out' && !p.id.startsWith('NC'));
  const comboCount = 1 << inPins.length;
  const truthTable: BlackBoxTruthRow[] = [];

  for (let mask = 0; mask < comboCount; mask++) {
    const trialComps = structuredCloneSafe(baseComponents);
    const extraPinDrives: IotMnaPinDrive[] = [];
    const inputsRec: Record<string, 0 | 1> = {};

    for (let i = 0; i < inPins.length; i++) {
      const pin = inPins[i];
      const bit: 0 | 1 = (mask & (1 << i)) !== 0 ? 1 : 0;
      inputsRec[pin.id] = bit;

      const mapping = input.inputComponentMap?.[pin.id];
      if (!mapping) continue;
      const comp = trialComps.find((c) => c.id === mapping.componentId);
      if (!comp) continue;

      if (comp.catalogId === 'sw-dip-4' && mapping.dipBitIndex !== undefined) {
        const curDip = Array.isArray(comp.iotConfig?.dipStates)
          ? [...(comp.iotConfig!.dipStates as boolean[])]
          : [false, false, false, false];
        curDip[mapping.dipBitIndex] = bit === 1;
        comp.iotConfig = { ...(comp.iotConfig ?? {}), dipStates: curDip };
      } else if (comp.catalogId === 'sw-tactile' || comp.catalogId === 'sw-slide-spdt') {
        comp.params15 = { ...(comp.params15 ?? ({} as PlacedComponent['params15'])), switchClosed: bit === 1 } as PlacedComponent['params15'];
      } else {
        // Direct pin/net test stimulus for bare logic gates / arbitrary input nodes
        const targetNet = getCompPinNet(mapping.componentId, mapping.componentPinId);
        if (targetNet) {
          extraPinDrives.push({
            componentId: '__bbx_stim__',
            pinId: pin.id,
            netId: targetNet,
            driveVoltageV: bit === 1 ? 4.85 : 0.05,
            impedanceOhms: 25,
          });
        }
      }
    }

    resetDigitalLogicStates();
    const res = stepLiveWorkbenchSimulation({
      netlist,
      components: trialComps,
      psu: basePsu,
      acSource: input.acSource,
      multimeter: input.multimeter,
      globalFidelity: 'semi-ideal',
      prevResult: null,
      dtSec: 0.05,
      modules: input.modules,
      extraPinDrives,
    });

    const outputsRec: Record<string, 0 | 1> = {};
    const outputVoltsRec: Record<string, number> = {};

    for (const op of outPins) {
      const mapping = input.outputComponentMap?.[op.id];
      let bit: 0 | 1 = 0;
      let vMeasured = 0.05;

      if (mapping) {
        const targetComp = trialComps.find((c) => c.id === mapping.componentId);
        const targetNet = getCompPinNet(mapping.componentId, mapping.componentPinId);
        const tel = res.components[mapping.componentId];
        if (targetComp?.catalogId.startsWith('led-') && tel) {
          const isLit = (tel.ledBrightness ?? 0) > 0.12;
          bit = isLit ? 1 : 0;
          vMeasured = isLit ? 4.85 : 0.05;
        } else if (targetNet) {
          const rawV = res.nodeVoltagesV[targetNet] ?? 0;
          bit = rawV >= 2.0 ? 1 : 0;
          vMeasured = bit === 1 ? 4.85 : 0.05;
        }
      }

      outputsRec[op.id] = bit;
      outputVoltsRec[op.id] = vMeasured;
    }

    truthTable.push({
      inputs: inputsRec,
      outputs: outputsRec,
      outputVolts: outputVoltsRec,
    });
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    behaviorKind: 'truth-table',
    truthTable,
    elapsedMs: Number((t1 - t0).toFixed(2)),
  };
}

/** Convenience builder that characterizes and constructs a complete ready-to-register `BlackBoxDefinition` */
export function buildCharacterizedBlackBoxDefinition(
  draft: BlackBoxDraft,
  bench: Omit<CharacterizeCircuitInput, 'pins' | 'behaviorKind' | 'inputComponentMap' | 'outputComponentMap'>,
  overrides?: Partial<
    Pick<
      BlackBoxDefinition,
      'id' | 'partCode' | 'nameFa' | 'nameEn' | 'descriptionFa' | 'descriptionEn' | 'packageKind' | 'accent' | 'pins' | 'behaviorKind'
    >
  >
): { definition: BlackBoxDefinition; elapsedMs: number } {
  const pins = overrides?.pins ?? draft.pins;
  const behaviorKind = overrides?.behaviorKind ?? draft.behaviorKind;
  const charRes = characterizeWorkbenchCircuit({
    ...bench,
    pins,
    behaviorKind,
    inputComponentMap: draft.inputComponentMap,
    outputComponentMap: draft.outputComponentMap,
  });

  const definition: BlackBoxDefinition = {
    id: overrides?.id ?? draft.suggestedId,
    partCode: overrides?.partCode ?? draft.partCode,
    nameFa: overrides?.nameFa ?? draft.nameFa,
    nameEn: overrides?.nameEn ?? draft.nameEn,
    descriptionFa: overrides?.descriptionFa ?? draft.descriptionFa,
    descriptionEn: overrides?.descriptionEn ?? draft.descriptionEn,
    packageKind: overrides?.packageKind ?? draft.packageKind,
    accent: overrides?.accent ?? draft.accent,
    pins: structuredCloneSafe(pins),
    behaviorKind,
    truthTable: charRes.truthTable,
    analogCurve: charRes.analogCurve,
    sourceSummary: { ...draft.sourceSummary },
    createdAt: new Date().toISOString(),
  };

  return { definition, elapsedMs: charRes.elapsedMs };
}
