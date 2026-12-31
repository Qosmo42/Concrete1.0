/**
 * CircuitLoft — Real-Wire Behavioral Black-Box DIP IC Simulation Engine
 *
 * Evaluates EVERY custom user Black-Box IC (`bbx-*`) strictly through real physical
 * breadboard net voltages:
 *   - ZERO side channels or hidden bus shortcuts!
 *   - Every chip verifies real `V(VCC) >= 2.8 V`, `V(GND) <= 0.8 V`, and `V(VCC) - V(GND) >= 2.5 V`.
 *     Cutting VCC or GND immediately powers off the IC (all outputs go High-Z / 0 V).
 *   - Supports:
 *       1. `'truth-table'`     — Arbitrary user-packaged combinational logic circuits
 *       2. `'analog-transfer'` — Arbitrary user-packaged analog transfer functions (piecewise-linear)
 */

import type { IotMnaPinDrive } from '../simulation/iotLogicModels';
import type { PlacedComponent } from '../types';
import { getBlackBoxDefinition, isBlackBoxCatalogId } from './blackboxRegistry';
import type {
  BlackBoxDefinition,
  BlackBoxRuntimeSnapshot,
  SavedPcbLiveVisuals,
  SavedPcbSevenSegVisual,
} from './types';

const V_HIGH = 4.85;
const V_LOW = 0.05;
const R_OUT_OHMS = 50;
const V_IN_HIGH_THRESHOLD = 2.0;

/** Standard 7-segment digit patterns (0..9, A..F) for live 3D PCB 7-segment displays */
const SEVEN_SEG_HEX_PATTERNS: ReadonlyArray<[boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = [
  [true, true, true, true, true, true, false],     // 0
  [false, true, true, false, false, false, false], // 1
  [true, true, false, true, true, false, true],    // 2
  [true, true, true, true, false, false, true],    // 3
  [false, true, true, false, false, true, true],   // 4
  [true, false, true, true, false, true, true],    // 5
  [true, false, true, true, true, true, true],     // 6
  [true, true, true, false, false, false, false],  // 7
  [true, true, true, true, true, true, true],      // 8
  [true, true, true, true, false, true, true],     // 9
  [true, true, true, false, true, true, true],     // A
  [false, false, true, true, true, true, true],    // b
  [true, false, false, true, true, true, false],   // C
  [false, true, true, true, true, false, true],    // d
  [true, false, false, true, true, true, true],    // E
  [true, false, false, false, true, true, true],   // F
];

interface SavedPcbCounterState {
  count: number;
  lastClk: 0 | 1;
  oscAccumS: number;
}

const savedPcbCounters = new Map<string, SavedPcbCounterState>();

function pcbHasAutonomousClock(def: BlackBoxDefinition): boolean {
  const fps = def.pcbModuleSpec?.footprints;
  if (fps && fps.length > 0) {
    if (
      fps.some((f) => {
        const cid = f.catalogId.toLowerCase();
        return cid.includes('ne555') || cid.includes('cd4026') || cid.includes('74hc90');
      })
    ) {
      return true;
    }
  }
  const subs = def.pcbModuleSpec?.internalSubcircuit?.components;
  if (subs && subs.length > 0) {
    return subs.some((c) => {
      const cid = c.catalogId.toLowerCase();
      return cid.includes('ne555') || cid.includes('cd4026') || cid.includes('74hc90');
    });
  }
  return false;
}

function makeOffSevenSeg(): SavedPcbSevenSegVisual {
  return { a: false, b: false, c: false, d: false, e: false, f: false, g: false, dp: false, brightness: 0, digit: null };
}

function makeDigitSevenSeg(digit: number, brightness: number, dp = false): SavedPcbSevenSegVisual {
  const idx = ((Math.floor(digit) % 16) + 16) % 16;
  const [a, b, c, d, e, f, g] = SEVEN_SEG_HEX_PATTERNS[idx];
  return { a, b, c, d, e, f, g, dp, brightness, digit: idx };
}

/** Reset stateful Black-Box & Saved 3D PCB counter caches (clean lifecycle hook for newProject / labs / tests) */
export function resetBlackBoxStates(): void {
  savedPcbCounters.clear();
}

export interface BlackBoxEvalInput {
  components: PlacedComponent[];
  compPinNets: Map<string, Record<string, string>>;
  nodeVoltagesV: Record<string, number>;
  connectedNetSet?: Set<string>;
  dtSec: number;
  simTimeS: number;
  allowClockEdges: boolean;
}

export interface BlackBoxEvalOutput {
  pinDrives: IotMnaPinDrive[];
  blackboxStates: Record<string, BlackBoxRuntimeSnapshot>;
  blackboxNetVoltagesV: Record<string, number>;
}

/** Check if any Black Box or Saved 3D PCB on the workbench requires continuous dynamic stepping */
export function hasDynamicActiveBlackBox(
  components: PlacedComponent[],
  blackboxStates?: Record<string, BlackBoxRuntimeSnapshot>
): boolean {
  for (const c of components) {
    if (c.burnedOut || !isBlackBoxCatalogId(c.catalogId)) continue;
    const def = getBlackBoxDefinition(c.catalogId);
    if (!def?.pcbModuleSpec) continue;
    if (def.pcbModuleSpec.renderMode !== 'board-3d' && !def.pcbModuleSpec.internalSubcircuit) continue;
    if (!pcbHasAutonomousClock(def)) continue;
    if (blackboxStates?.[c.id]?.powered) return true;
  }
  return false;
}

/**
 * Evaluate all Black-Box DIP ICs present on the workbench using strict real-wire MNA voltages.
 */
export function evaluateBlackBoxICs(input: BlackBoxEvalInput): BlackBoxEvalOutput {
  const bbxComps: Array<{ comp: PlacedComponent; def: BlackBoxDefinition }> = [];
  for (const c of input.components) {
    if (c.burnedOut || !isBlackBoxCatalogId(c.catalogId)) continue;
    const def = getBlackBoxDefinition(c.catalogId);
    if (def) bbxComps.push({ comp: c, def });
  }

  if (bbxComps.length === 0) {
    return { pinDrives: [], blackboxStates: {}, blackboxNetVoltagesV: {} };
  }

  const netV: Record<string, number> = { ...input.nodeVoltagesV };
  const connectedSet = input.connectedNetSet;

  const getPinNet = (compId: string, pinId: string): string | null => {
    const net = input.compPinNets.get(compId)?.[pinId];
    if (!net || net.startsWith('FLOAT_')) return null;
    if (connectedSet && !connectedSet.has(net)) return null;
    return net;
  };

  const readPinV = (compId: string, pinId: string): number => {
    const net = getPinNet(compId, pinId);
    if (!net) return 0;
    return netV[net] ?? 0;
  };

  const readPinBit = (compId: string, pinId: string): 0 | 1 =>
    readPinV(compId, pinId) >= V_IN_HIGH_THRESHOLD ? 1 : 0;

  const checkPower = (
    compId: string,
    def: BlackBoxDefinition
  ): { powered: boolean; vccV: number } => {
    const vccPin = def.pins.find((p) => p.dir === 'vcc')?.id ?? 'VCC';
    const gndPin = def.pins.find((p) => p.dir === 'gnd')?.id ?? 'GND';
    const vccNet = getPinNet(compId, vccPin);
    const gndNet = getPinNet(compId, gndPin);
    if (!vccNet || !gndNet) return { powered: false, vccV: 0 };
    const vPos = netV[vccNet] ?? 0;
    const vNeg = netV[gndNet] ?? 0;
    const vSup = vPos - vNeg;
    const ok = vPos >= 2.8 && vNeg <= 0.8 && vSup >= 2.5;
    return { powered: ok, vccV: ok ? Number(vSup.toFixed(2)) : 0 };
  };

  const driveMap = new Map<string, IotMnaPinDrive>();
  const clearCompDrives = (compId: string) => {
    for (const k of Array.from(driveMap.keys())) {
      if (k.startsWith(`${compId}:`)) driveMap.delete(k);
    }
  };
  const setPinDrive = (
    compId: string,
    pinId: string,
    driveVoltageV: number,
    impedanceOhms = R_OUT_OHMS
  ) => {
    const net = getPinNet(compId, pinId);
    if (!net) return;
    netV[net] = driveVoltageV;
    driveMap.set(`${compId}:${pinId}`, {
      componentId: compId,
      pinId,
      netId: net,
      driveVoltageV,
      impedanceOhms,
    });
  };
  const setLogicPin = (compId: string, pinId: string, bit: 0 | 1) => {
    setPinDrive(compId, pinId, bit ? V_HIGH : V_LOW);
  };

  // ---- Combinational Custom Black Boxes (`truth-table` & `analog-transfer`) — 3 micro-passes for chaining ----
  for (let pass = 0; pass < 3; pass++) {
    for (const { comp, def } of bbxComps) {
      const pwr = checkPower(comp.id, def);
      if (!pwr.powered) {
        clearCompDrives(comp.id);
        continue;
      }

      if (def.behaviorKind === 'truth-table') {
        const inPins = def.pins.filter((p) => p.dir === 'in');
        const outPins = def.pins.filter((p) => p.dir === 'out');
        const curInputs: Record<string, 0 | 1> = {};
        for (const p of inPins) {
          curInputs[p.id] = readPinBit(comp.id, p.id);
        }

        const matchedRow = (def.truthTable ?? []).find((row) =>
          inPins.every((p) => (row.inputs[p.id] ?? 0) === curInputs[p.id])
        );

        for (const op of outPins) {
          if (matchedRow) {
            const bit = matchedRow.outputs[op.id] ?? 0;
            const vOut =
              matchedRow.outputVolts && typeof matchedRow.outputVolts[op.id] === 'number'
                ? matchedRow.outputVolts[op.id]
                : bit
                  ? V_HIGH
                  : V_LOW;
            setPinDrive(comp.id, op.id, vOut);
          } else {
            setLogicPin(comp.id, op.id, 0);
          }
        }
      } else if (def.behaviorKind === 'analog-transfer') {
        const inPin = def.pins.find((p) => p.dir === 'in');
        const outPins = def.pins.filter((p) => p.dir === 'out');
        const vin = inPin ? readPinV(comp.id, inPin.id) : 0;
        const curve = [...(def.analogCurve ?? [])].sort((a, b) => a.vinV - b.vinV);
        let vout = 0;
        if (curve.length === 1) {
          vout = curve[0].voutV;
        } else if (curve.length >= 2) {
          if (vin <= curve[0].vinV) {
            vout = curve[0].voutV;
          } else if (vin >= curve[curve.length - 1].vinV) {
            vout = curve[curve.length - 1].voutV;
          } else {
            for (let i = 0; i < curve.length - 1; i++) {
              const a = curve[i];
              const b = curve[i + 1];
              if (vin >= a.vinV && vin <= b.vinV) {
                const span = Math.max(1e-6, b.vinV - a.vinV);
                const t = (vin - a.vinV) / span;
                vout = a.voutV + t * (b.voutV - a.voutV);
                break;
              }
            }
          }
        }
        vout = Math.max(0, Math.min(pwr.vccV, vout));
        for (const op of outPins) {
          setPinDrive(comp.id, op.id, Number(vout.toFixed(3)));
        }
      }
    }
  }

  // ---- Build final `blackboxStates` runtime snapshots for 3D Status LEDs, Real 3D PCB Visuals & Inspector ----
  const blackboxStates: Record<string, BlackBoxRuntimeSnapshot> = {};

  const computePcbBoardVisuals = (
    compId: string,
    def: BlackBoxDefinition,
    powered: boolean,
    vccV: number,
    pinLevels: Record<string, 0 | 1>
  ): SavedPcbLiveVisuals | undefined => {
    const fps = def.pcbModuleSpec?.footprints;
    if (!fps || fps.length === 0) return undefined;

    const leds: Record<string, number> = {};
    const rgbLeds: Record<string, { r: number; g: number; b: number }> = {};
    const sevenSegs: Record<string, SavedPcbSevenSegVisual> = {};

    const sevenSegFps = fps
      .filter((f) => f.catalogId.startsWith('display-7seg'))
      .sort((a, b) => b.xMm - a.xMm); // Right-to-left place value (ones -> tens -> hundreds)
    const ledFps = fps.filter(
      (f) => f.catalogId.startsWith('led-') && f.catalogId !== 'led-rgb-5mm'
    );
    const rgbFps = fps.filter((f) => f.catalogId === 'led-rgb-5mm');

    if (sevenSegFps.length === 0 && ledFps.length === 0 && rgbFps.length === 0) {
      return undefined;
    }

    if (!powered) {
      savedPcbCounters.delete(compId);
      for (const f of sevenSegFps) sevenSegs[f.id] = makeOffSevenSeg();
      for (const f of ledFps) leds[f.id] = 0;
      for (const f of rgbFps) rgbLeds[f.id] = { r: 0, g: 0, b: 0 };
      return { leds, rgbLeds, sevenSegs };
    }

    const powerGlow = Math.min(1, Math.max(0.35, (vccV - 2.2) / 2.8));
    const upperPins = new Map<string, 0 | 1>();
    for (const [k, v] of Object.entries(pinLevels)) {
      upperPins.set(k.toUpperCase(), v);
    }

    // Track real clock / autonomous NE555 counter for 7-segment & blinking LEDs
    let ctr = savedPcbCounters.get(compId);
    if (!ctr) {
      ctr = { count: 0, lastClk: 0, oscAccumS: 0 };
      savedPcbCounters.set(compId, ctr);
    }
    const clkKey = ['CLK', 'CP', 'CLOCK', 'PULSE'].find((k) => upperPins.has(k));
    const rstKey = ['RST', 'RESET', 'CLR', 'MR'].find((k) => upperPins.has(k));
    if (rstKey && upperPins.get(rstKey) === 1) {
      ctr.count = 0;
    } else if (clkKey) {
      const clkBit = upperPins.get(clkKey) ?? 0;
      if (input.allowClockEdges && clkBit === 1 && ctr.lastClk === 0) {
        ctr.count = (ctr.count + 1) % 10000;
      }
      ctr.lastClk = clkBit;
    } else if (pcbHasAutonomousClock(def) && input.allowClockEdges) {
      ctr.oscAccumS += Math.max(0, Math.min(0.25, input.dtSec));
      if (ctr.oscAccumS >= 0.85) {
        ctr.oscAccumS -= 0.85;
        ctr.count = (ctr.count + 1) % 10000;
      }
    }

    // 1. Live 7-Segment displays on the real 3D PCB
    if (sevenSegFps.length > 0) {
      const directSegs = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
      const hasDirectSegPins = directSegs.every((s) => upperPins.has(s));
      const bcdSets: Array<[string, string, string, string]> = [
        ['D0', 'D1', 'D2', 'D3'],
        ['B0', 'B1', 'B2', 'B3'],
        ['A', 'B', 'C', 'D'],
        ['IN0', 'IN1', 'IN2', 'IN3'],
      ];
      const matchedBcd = !hasDirectSegPins
        ? bcdSets.find((set) => set.some((k) => upperPins.has(k)))
        : undefined;

      if (hasDirectSegPins) {
        const segState: SavedPcbSevenSegVisual = {
          a: upperPins.get('A') === 1,
          b: upperPins.get('B') === 1,
          c: upperPins.get('C') === 1,
          d: upperPins.get('D') === 1,
          e: upperPins.get('E') === 1,
          f: upperPins.get('F') === 1,
          g: upperPins.get('G') === 1,
          dp: upperPins.get('DP') === 1,
          brightness: powerGlow,
          digit: null,
        };
        for (const f of sevenSegFps) sevenSegs[f.id] = segState;
      } else if (matchedBcd) {
        const bcdVal =
          (upperPins.get(matchedBcd[0]) ?? 0) +
          ((upperPins.get(matchedBcd[1]) ?? 0) << 1) +
          ((upperPins.get(matchedBcd[2]) ?? 0) << 2) +
          ((upperPins.get(matchedBcd[3]) ?? 0) << 3);
        for (let i = 0; i < sevenSegFps.length; i++) {
          sevenSegs[sevenSegFps[i].id] = makeDigitSevenSeg(bcdVal, powerGlow, false);
        }
      } else if (clkKey || pcbHasAutonomousClock(def)) {
        let rem = ctr.count;
        for (let i = 0; i < sevenSegFps.length; i++) {
          const d = rem % 10;
          rem = Math.floor(rem / 10);
          sevenSegs[sevenSegFps[i].id] = makeDigitSevenSeg(d, powerGlow, i === 0 && (ctr.count & 1) === 1);
        }
      } else {
        // Analog-voltage or static powered 7-seg board: map primary input voltage 0..5V -> 0..9
        const inPin = def.pins.find((p) => p.dir === 'in');
        const vin = inPin ? readPinV(compId, inPin.id) : 0;
        const digit = inPin && vin > 0.15 ? Math.min(9, Math.round((vin / 5) * 9)) : 0;
        for (let i = 0; i < sevenSegFps.length; i++) {
          sevenSegs[sevenSegFps[i].id] = makeDigitSevenSeg(digit, powerGlow, false);
        }
      }
    }

    // 2. Live 5mm LEDs on the real 3D PCB
    const outPin = def.pins.find((p) => p.dir === 'out');
    const inPin = def.pins.find((p) => p.dir === 'in');
    const outV = outPin ? readPinV(compId, outPin.id) : 0;
    const inV = inPin ? readPinV(compId, inPin.id) : 0;
    const hasOsc = pcbHasAutonomousClock(def);
    for (let i = 0; i < ledFps.length; i++) {
      const lf = ledFps[i];
      if (hasOsc) {
        leds[lf.id] = ((ctr.count + i) & 1) === 0 ? powerGlow : 0.08;
      } else if (outV > 0.6) {
        leds[lf.id] = Math.min(1, Math.max(0.25, outV / 4.2));
      } else if (inV > 0.6) {
        leds[lf.id] = Math.min(1, Math.max(0.25, inV / 4.2));
      } else {
        leds[lf.id] = powerGlow * 0.85;
      }
    }

    // 3. Live RGB LEDs on the real 3D PCB
    for (const rf of rgbFps) {
      const rBit = upperPins.get('R') ?? upperPins.get('RED') ?? (inV > 1.2 ? 1 : 0);
      const gBit = upperPins.get('G') ?? upperPins.get('GRN') ?? (outV > 1.2 ? 1 : 1);
      const bBit = upperPins.get('B') ?? upperPins.get('BLU') ?? (hasOsc ? ((ctr.count & 1) as 0 | 1) : 0);
      rgbLeds[rf.id] = {
        r: rBit ? powerGlow : 0,
        g: gBit ? powerGlow : 0,
        b: bBit ? powerGlow : 0,
      };
    }

    return { leds, rgbLeds, sevenSegs };
  };

  for (const { comp, def } of bbxComps) {
    const pwr = checkPower(comp.id, def);
    const pinLevels: Record<string, 0 | 1> = {};
    for (const p of def.pins) {
      pinLevels[p.id] = pwr.powered ? readPinBit(comp.id, p.id) : 0;
    }
    const pcbVisuals = computePcbBoardVisuals(comp.id, def, pwr.powered, pwr.vccV, pinLevels);

    if (!pwr.powered) {
      blackboxStates[comp.id] = {
        powered: false,
        vccV: 0,
        pinLevels,
        ...(pcbVisuals ? { pcbVisuals } : {}),
        statusTextFa: 'بدون تغذیه (VCC/GND متصل نیست)',
        statusTextEn: 'Unpowered (VCC/GND disconnected)',
      };
      continue;
    }

    if (def.behaviorKind === 'truth-table') {
      const outPins = def.pins.filter((p) => p.dir === 'out');
      const outSummary = outPins.map((p) => `${p.label}=${pinLevels[p.id]}`).join(' ');
      blackboxStates[comp.id] = {
        powered: true,
        vccV: pwr.vccV,
        pinLevels,
        ...(pcbVisuals ? { pcbVisuals } : {}),
        statusTextFa: `فعال (${pwr.vccV}V) • ${outSummary}`,
        statusTextEn: `Active (${pwr.vccV}V) • ${outSummary}`,
      };
    } else {
      const outPin = def.pins.find((p) => p.dir === 'out');
      const vOut = outPin ? readPinV(comp.id, outPin.id) : 0;
      blackboxStates[comp.id] = {
        powered: true,
        vccV: pwr.vccV,
        pinLevels,
        ...(pcbVisuals ? { pcbVisuals } : {}),
        statusTextFa: `فعال (${pwr.vccV}V) • Vout=${vOut.toFixed(2)}V`,
        statusTextEn: `Active (${pwr.vccV}V) • Vout=${vOut.toFixed(2)}V`,
        meta: { voutV: Number(vOut.toFixed(3)) },
      };
    }
  }

  return {
    pinDrives: Array.from(driveMap.values()),
    blackboxStates,
    blackboxNetVoltagesV: netV,
  };
}
