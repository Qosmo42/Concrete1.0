/**
 * CircuitLoft — Phase 14 Real Stateful CMOS Digital Logic & MSI IC Simulation Engine
 *
 * Evaluates all 11 commercial digital ICs in < 0.2 ms/tick with multi-pass combinational/ripple settling:
 *  - 7 Basic CMOS Gate ICs (DIP-14):
 *      SN74HC04N (6× NOT), SN74HC08N (4× AND), SN74HC32N (4× OR),
 *      SN74HC00N (4× NAND), SN74HC02N (4× NOR), SN74HC86N (4× XOR), CD74HC266E (4× XNOR)
 *  - 4 Commercial MSI / Sequential ICs:
 *      SN74HC74N (Dual Rising-Edge D Flip-Flop w/ Async CLR & PR)
 *      SN74HC90N (4-Bit BCD Decade Counter QA..QD, R0/R9 Resets)
 *      CD4511BE  (4-Bit BCD -> 7-Segment Latch/Decoder/Driver w/ LT, BL, LE)
 *      CD4026BE  (Decade Counter + 7-Segment Driver + Carry-Out CO + Async RST)
 *
 * Supports lossless 6-digit HH:MM:SS hardware clock cascading (6× CD4026 + 2× 74HC08 Mod-60/Mod-24 Reset)
 * settling cleanly within a single simulation tick on 00:00:59 -> 00:01:00 and 23:59:59 -> 00:00:00!
 */

import type { IcLogicVisualState } from '../contracts';
import { isDigitalLogicCatalogId } from '../phase14Catalog';
import type { PlacedComponent } from '../types';
import type { IotMnaPinDrive } from './iotLogicModels';

/** Standard active-high 7-segment encoding [a, b, c, d, e, f, g] for digits 0..9 */
export const SEVEN_SEG_DIGIT_TABLE: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  // a, b, c, d, e, f, g
  [1, 1, 1, 1, 1, 1, 0], // 0
  [0, 1, 1, 0, 0, 0, 0], // 1
  [1, 1, 0, 1, 1, 0, 1], // 2
  [1, 1, 1, 1, 0, 0, 1], // 3
  [0, 1, 1, 0, 0, 1, 1], // 4
  [1, 0, 1, 1, 0, 1, 1], // 5
  [1, 0, 1, 1, 1, 1, 1], // 6
  [1, 1, 1, 0, 0, 0, 0], // 7
  [1, 1, 1, 1, 1, 1, 1], // 8
  [1, 1, 1, 1, 0, 1, 1], // 9
];

/** Decode a 7-bit segment pattern into its human-readable character ('0'..'9', '-', ' ') */
export function decodeSevenSegPattern(
  a: boolean,
  b: boolean,
  c: boolean,
  d: boolean,
  e: boolean,
  f: boolean,
  g: boolean
): string {
  const bits = [a ? 1 : 0, b ? 1 : 0, c ? 1 : 0, d ? 1 : 0, e ? 1 : 0, f ? 1 : 0, g ? 1 : 0];
  for (let digit = 0; digit < SEVEN_SEG_DIGIT_TABLE.length; digit++) {
    const row = SEVEN_SEG_DIGIT_TABLE[digit];
    if (
      row[0] === bits[0] &&
      row[1] === bits[1] &&
      row[2] === bits[2] &&
      row[3] === bits[3] &&
      row[4] === bits[4] &&
      row[5] === bits[5] &&
      row[6] === bits[6]
    ) {
      return String(digit);
    }
  }
  // Alternative 6 without top bar a (0,0,1,1,1,1,1) & 9 without bottom bar d (1,1,1,0,0,1,1)
  if (!a && !b && c && d && e && f && g) return '6';
  if (a && b && c && !d && !e && f && g) return '9';
  if (!a && !b && !c && !d && !e && !f && g) return '-';
  if (!a && !b && !c && !d && !e && !f && !g) return ' ';
  return '?';
}

interface Dff74State {
  q1: 0 | 1;
  q2: 0 | 1;
  prevClk1: 0 | 1 | null;
  prevClk2: 0 | 1 | null;
}

interface Counter90State {
  qa: 0 | 1;
  mod5: number; // 0..4
  prevCka: 0 | 1 | null;
  prevCkb: 0 | 1 | null;
}

interface Decoder4511State {
  latchedBcd: number; // 0..15
}

interface Counter4026State {
  count: number; // 0..9
  prevClk: 0 | 1 | null;
}

interface ShiftReg595State {
  shiftReg: number; // 8-bit internal shift register (bit0=Q0 .. bit7=Q7)
  latchReg: number; // 8-bit storage output latch
  prevShcp: 0 | 1 | null;
  prevStcp: 0 | 1 | null;
}

const dff74States = new Map<string, Dff74State>();
const counter90States = new Map<string, Counter90State>();
const decoder4511States = new Map<string, Decoder4511State>();
const counter4026States = new Map<string, Counter4026State>();
const shiftReg595States = new Map<string, ShiftReg595State>();

/** Clear all stateful digital IC flip-flops & counters (call on newProject / autoBuildLab / test reset) */
export function resetDigitalLogicStates(): void {
  dff74States.clear();
  counter90States.clear();
  decoder4511States.clear();
  counter4026States.clear();
  shiftReg595States.clear();
}

/** Test/preset helper: directly seed a CD4026 counter's digit (e.g. for fast 23:59:58 clock rollover testing!) */
export function setCd4026CountForTesting(componentId: string, count0to9: number): void {
  const existing = counter4026States.get(componentId);
  const clamped = ((Math.floor(count0to9) % 10) + 10) % 10;
  counter4026States.set(componentId, {
    count: clamped,
    prevClk: existing?.prevClk ?? 0,
  });
}

export function getCd4026Count(componentId: string): number {
  return counter4026States.get(componentId)?.count ?? 0;
}

/** Test/preset helper: directly seed an SN74HC90N BCD decade counter's digit (0..9) */
export function set74hc90CountForTesting(componentId: string, count0to9: number): void {
  const clamped = ((Math.floor(count0to9) % 10) + 10) % 10;
  counter90States.set(componentId, {
    qa: (clamped & 1) ? 1 : 0,
    mod5: (clamped >> 1) % 5,
    prevCka: null,
    prevCkb: null,
  });
}

export function get74hc90Count(componentId: string): number {
  const st = counter90States.get(componentId);
  if (!st) return 0;
  return (st.mod5 << 1) | st.qa;
}

export interface DigitalLogicEvalInput {
  components: PlacedComponent[];
  compPinNets: Map<string, Record<string, string>>;
  nodeVoltagesV: Record<string, number>;
  /** Set of net IDs connected to at least 2 pins/sources (to distinguish floating unconnected pins!) */
  connectedNetSet?: Set<string>;
  /** True on the primary live tick so edge-triggered ICs advance cleanly */
  allowClockEdges: boolean;
}

export interface DigitalLogicEvalOutput {
  pinDrives: IotMnaPinDrive[];
  icLogicStates: Record<string, IcLogicVisualState>;
  /** Net voltages updated by digital logic propagation during micro-passes */
  digitalNetVoltagesV: Record<string, number>;
}

const QUAD_GATE_PINS = [
  ['1A', '1B', '1Y'],
  ['2A', '2B', '2Y'],
  ['3A', '3B', '3Y'],
  ['4A', '4B', '4Y'],
] as const;

const HEX_NOT_PINS = [
  ['1A', '1Y'],
  ['2A', '2Y'],
  ['3A', '3Y'],
  ['4A', '4Y'],
  ['5A', '5Y'],
  ['6A', '6Y'],
] as const;

const SEG_PIN_ORDER = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;

/**
 * Evaluate all CMOS digital logic & MSI ICs present on the workbench.
 * Runs up to 8 ultra-fast combinational/ripple settling micro-passes so cascaded
 * Mod-60 / Mod-24 CD4026 + 74HC08 hardware clocks settle cleanly within 1 tick (< 0.1 ms).
 */
export function evaluateDigitalLogicICs(input: DigitalLogicEvalInput): DigitalLogicEvalOutput {
  const logicComps = input.components.filter(
    (c) => !c.burnedOut && isDigitalLogicCatalogId(c.catalogId)
  );
  if (logicComps.length === 0) {
    return { pinDrives: [], icLogicStates: {}, digitalNetVoltagesV: {} };
  }

  // Build quick net-fanout map to know if a pin is genuinely wired or floating
  const netPinCount = new Map<string, number>();
  for (const pins of input.compPinNets.values()) {
    for (const net of Object.values(pins)) {
      if (net && !net.startsWith('FLOAT_')) {
        netPinCount.set(net, (netPinCount.get(net) ?? 0) + 1);
      }
    }
  }
  const isNetConnected = (netId: string | undefined): boolean => {
    if (!netId || netId.startsWith('FLOAT_')) return false;
    if (input.connectedNetSet && input.connectedNetSet.has(netId)) return true;
    return (netPinCount.get(netId) ?? 0) >= 2;
  };

  // Working voltage map combining MNA node voltages with propagated digital output overrides
  const workingV: Record<string, number> = { ...input.nodeVoltagesV };
  const drivenNetOutputs = new Map<string, { voltageV: number; impedanceOhms: number; componentId: string; pinId: string }>();
  const icLogicStates: Record<string, IcLogicVisualState> = {};

  // Phase 15: Run 2 zero-edge combinational/latched-output seeding pre-passes BEFORE any edge detection
  // so every counter/flip-flop's existing output & every combinational gate (74HC08/74HC86) populates
  // `workingV` regardless of component placement order (prevents false pass-0 falling edges on H10..S1!).
  const PRE_PASSES = input.allowClockEdges ? 2 : 0;
  const MAX_PASSES = PRE_PASSES + (input.allowClockEdges ? 18 : 6);

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const allowEdgesThisPass = input.allowClockEdges && pass >= PRE_PASSES;
    let anyOutputChanged = false;
    drivenNetOutputs.clear();

    for (const comp of logicComps) {
      const pins = input.compPinNets.get(comp.id) ?? {};
      const vccNet = pins['VCC'];
      const gndNet = pins['GND'];
      const vGnd = gndNet ? (workingV[gndNet] ?? 0) : 0;
      const vVcc = vccNet ? (workingV[vccNet] ?? 0) : 0;
      const vSup = vVcc - vGnd;

      const isCd4000 = comp.catalogId === 'ic-cd4511' || comp.catalogId === 'ic-cd4026';
      const maxV = isCd4000 ? 18.5 : 7.0;
      // Strict physical supply check: BOTH VCC and GND must be genuinely wired (not isolated single-pin strips!)
      const powered = Boolean(
        vccNet &&
          gndNet &&
          !vccNet.startsWith('FLOAT_') &&
          !gndNet.startsWith('FLOAT_') &&
          isNetConnected(vccNet) &&
          isNetConnected(gndNet) &&
          vSup >= 1.8 &&
          vSup <= maxV
      );

      const pinStates: Record<string, 'H' | 'L' | 'Z'> = {};
      if (vccNet) pinStates['VCC'] = powered ? 'H' : 'L';
      if (gndNet) pinStates['GND'] = isNetConnected(gndNet) ? 'L' : 'Z';

      if (!powered) {
        icLogicStates[comp.id] = { powered: false, vccV: isNetConnected(gndNet) ? vSup : 0, pinStates };
        continue;
      }

      const threshold = vGnd + 0.5 * vSup;
      const vHighOut = vVcc;
      const vLowOut = vGnd;

      const readBit = (pinId: string, defaultIfFloating: 0 | 1 = 0): 0 | 1 => {
        const net = pins[pinId];
        if (!net || net.startsWith('FLOAT_') || !isNetConnected(net)) {
          pinStates[pinId] = 'Z';
          return defaultIfFloating;
        }
        const v = workingV[net] ?? 0;
        const bit: 0 | 1 = v >= threshold ? 1 : 0;
        pinStates[pinId] = bit ? 'H' : 'L';
        return bit;
      };

      const driveOut = (pinId: string, bit: 0 | 1, impedanceOhms = 40): void => {
        pinStates[pinId] = bit ? 'H' : 'L';
        const net = pins[pinId];
        if (!net || net.startsWith('FLOAT_')) return;
        const nextV = bit ? vHighOut : vLowOut;
        const prevV = workingV[net];
        if (prevV === undefined || Math.abs(prevV - nextV) > 0.35) {
          anyOutputChanged = true;
        }
        workingV[net] = nextV;
        drivenNetOutputs.set(`${comp.id}:${pinId}`, {
          componentId: comp.id,
          pinId,
          voltageV: nextV,
          impedanceOhms,
        });
      };

      // ---- 1. HEX INVERTER (74HC04) ----
      if (comp.catalogId === 'ic-74hc04') {
        for (const [inPin, outPin] of HEX_NOT_PINS) {
          if (!isNetConnected(pins[inPin]) && !isNetConnected(pins[outPin])) continue;
          const a = readBit(inPin, 0);
          driveOut(outPin, a ? 0 : 1);
        }
        icLogicStates[comp.id] = { powered: true, vccV: vSup, pinStates };
        continue;
      }

      // ---- 2. QUAD 2-INPUT GATES (74HC08/32/00/02/86/266) ----
      if (
        comp.catalogId === 'ic-74hc08' ||
        comp.catalogId === 'ic-74hc32' ||
        comp.catalogId === 'ic-74hc00' ||
        comp.catalogId === 'ic-74hc02' ||
        comp.catalogId === 'ic-74hc86' ||
        comp.catalogId === 'ic-74hc266'
      ) {
        for (const [pinA, pinB, pinY] of QUAD_GATE_PINS) {
          if (!isNetConnected(pins[pinA]) && !isNetConnected(pins[pinB]) && !isNetConnected(pins[pinY])) {
            continue;
          }
          const a = readBit(pinA, 0);
          const b = readBit(pinB, 0);
          let y: 0 | 1 = 0;
          if (comp.catalogId === 'ic-74hc08') y = a & b ? 1 : 0;
          else if (comp.catalogId === 'ic-74hc32') y = a | b ? 1 : 0;
          else if (comp.catalogId === 'ic-74hc00') y = a & b ? 0 : 1;
          else if (comp.catalogId === 'ic-74hc02') y = a | b ? 0 : 1;
          else if (comp.catalogId === 'ic-74hc86') y = a ^ b ? 1 : 0;
          else if (comp.catalogId === 'ic-74hc266') y = a ^ b ? 0 : 1;
          driveOut(pinY, y);
        }
        icLogicStates[comp.id] = { powered: true, vccV: vSup, pinStates };
        continue;
      }

      // ---- 3. DUAL D FLIP-FLOP (74HC74) ----
      if (comp.catalogId === 'ic-74hc74') {
        let st = dff74States.get(comp.id);
        if (!st) {
          st = { q1: 0, q2: 0, prevClk1: null, prevClk2: null };
          dff74States.set(comp.id, st);
        }
        // Channel 1
        const clr1 = readBit('1CLR', 1);
        const pr1 = readBit('1PR', 1);
        const d1 = readBit('1D', 0);
        const clk1 = readBit('1CLK', 0);
        let q1Out: 0 | 1 = st.q1;
        let qn1Out: 0 | 1 = st.q1 ? 0 : 1;
        if (!allowEdgesThisPass) {
          // Pre-pass: drive existing latched state without mutating flip-flop state or prevClk
          q1Out = st.q1;
          qn1Out = st.q1 ? 0 : 1;
        } else if (clr1 === 0 && pr1 === 0) {
          q1Out = 1;
          qn1Out = 1;
        } else if (clr1 === 0) {
          st.q1 = 0;
          q1Out = 0;
          qn1Out = 1;
        } else if (pr1 === 0) {
          st.q1 = 1;
          q1Out = 1;
          qn1Out = 0;
        } else {
          if (st.prevClk1 === 0 && clk1 === 1) {
            st.q1 = d1;
          }
          q1Out = st.q1;
          qn1Out = st.q1 ? 0 : 1;
        }
        if (allowEdgesThisPass) st.prevClk1 = clk1;
        driveOut('1Q', q1Out);
        driveOut('1QN', qn1Out);

        // Channel 2
        const clr2 = readBit('2CLR', 1);
        const pr2 = readBit('2PR', 1);
        const d2 = readBit('2D', 0);
        const clk2 = readBit('2CLK', 0);
        let q2Out: 0 | 1 = st.q2;
        let qn2Out: 0 | 1 = st.q2 ? 0 : 1;
        if (!allowEdgesThisPass) {
          q2Out = st.q2;
          qn2Out = st.q2 ? 0 : 1;
        } else if (clr2 === 0 && pr2 === 0) {
          q2Out = 1;
          qn2Out = 1;
        } else if (clr2 === 0) {
          st.q2 = 0;
          q2Out = 0;
          qn2Out = 1;
        } else if (pr2 === 0) {
          st.q2 = 1;
          q2Out = 1;
          qn2Out = 0;
        } else {
          if (st.prevClk2 === 0 && clk2 === 1) {
            st.q2 = d2;
          }
          q2Out = st.q2;
          qn2Out = st.q2 ? 0 : 1;
        }
        if (allowEdgesThisPass) st.prevClk2 = clk2;
        driveOut('2Q', q2Out);
        driveOut('2QN', qn2Out);

        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: (st.q2 << 1) | st.q1,
        };
        continue;
      }

      // ---- 4. 4-BIT BCD DECADE COUNTER (74HC90 / 74LS90 — Authentic Negative-Edge Triggered!) ----
      if (comp.catalogId === 'ic-74hc90') {
        let st = counter90States.get(comp.id);
        if (!st) {
          st = { qa: 0, mod5: 0, prevCka: null, prevCkb: null };
          counter90States.set(comp.id, st);
        }
        const r01 = readBit('R01', 0);
        const r02 = readBit('R02', 0);
        const r91 = readBit('R91', 0);
        const r92 = readBit('R92', 0);
        const cka = readBit('CKA', 0);
        const ckbConnected = isNetConnected(pins['CKB']);
        const ckbTiedToQa = Boolean(pins['CKB'] && pins['QA'] && pins['CKB'] === pins['QA']);
        const ckb = ckbTiedToQa ? st.qa : readBit('CKB', 0);
        if (ckbTiedToQa) pinStates['CKB'] = st.qa ? 'H' : 'L';

        if (allowEdgesThisPass) {
          if (r91 === 1 && r92 === 1) {
            if (st.qa !== 1 || st.mod5 !== 4) anyOutputChanged = true;
            st.qa = 1;
            st.mod5 = 4; // 9 = 1001
          } else if (r01 === 1 && r02 === 1) {
            if (st.qa !== 0 || st.mod5 !== 0) anyOutputChanged = true;
            st.qa = 0;
            st.mod5 = 0; // 0 = 0000
          } else {
            // Authentic TI SN74HC90 / 74LS90 negative-edge (HIGH -> LOW) triggering on CKA & CKB!
            // Cutting the QA -> CKB jumper MUST freeze the mod-5 stage (QB/QC/QD)!
            const ckaFalling = st.prevCka === 1 && cka === 0;
            const prevQa = st.qa;
            if (ckaFalling) {
              st.qa = st.qa ? 0 : 1;
              anyOutputChanged = true;
              if (ckbTiedToQa && prevQa === 1 && st.qa === 0) {
                st.mod5 = (st.mod5 + 1) % 5;
              }
            }
            if (ckbConnected && !ckbTiedToQa && st.prevCkb === 1 && ckb === 0) {
              st.mod5 = (st.mod5 + 1) % 5;
              anyOutputChanged = true;
            }
          }
          st.prevCka = cka;
          st.prevCkb = ckbTiedToQa ? st.qa : ckb;
        }

        const qb: 0 | 1 = (st.mod5 & 1) ? 1 : 0;
        const qc: 0 | 1 = (st.mod5 & 2) ? 1 : 0;
        const qd: 0 | 1 = (st.mod5 & 4) ? 1 : 0;
        driveOut('QA', st.qa);
        driveOut('QB', qb);
        driveOut('QC', qc);
        driveOut('QD', qd);

        const bcdVal = (qd << 3) | (qc << 2) | (qb << 1) | st.qa;
        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: bcdVal,
          decodedDigit: bcdVal <= 9 ? String(bcdVal) : ' ',
        };
        continue;
      }

      // ---- 5. BCD TO 7-SEGMENT LATCH/DECODER/DRIVER (CD4511BE) ----
      if (comp.catalogId === 'ic-cd4511') {
        let st = decoder4511States.get(comp.id);
        if (!st) {
          st = { latchedBcd: 0 };
          decoder4511States.set(comp.id, st);
        }
        const aBit = readBit('A', 0);
        const bBit = readBit('B', 0);
        const cBit = readBit('C', 0);
        const dBit = readBit('D', 0);
        const lt = readBit('LT', 1); // Active-low Lamp Test (must tie HIGH for normal display)
        const bl = readBit('BL', 0); // Active-low Blanking: defaults LOW (blank!) if BL -> +5V wire is cut!
        const le = readBit('LE', 0); // Latch Enable (0 = transparent, 1 = hold)

        const bcdIn = (dBit << 3) | (cBit << 2) | (bBit << 1) | aBit;
        if (le === 0) {
          st.latchedBcd = bcdIn;
        }

        let segs: readonly [number, number, number, number, number, number, number];
        let decodedDigit: string;
        if (lt === 0) {
          segs = [1, 1, 1, 1, 1, 1, 1];
          decodedDigit = '8';
        } else if (bl === 0 || st.latchedBcd > 9) {
          segs = [0, 0, 0, 0, 0, 0, 0];
          decodedDigit = ' ';
        } else {
          segs = SEVEN_SEG_DIGIT_TABLE[st.latchedBcd];
          decodedDigit = String(st.latchedBcd);
        }

        // 180 Ohm segment current-limiting output driver (safe direct connection to 5161AS!)
        for (let i = 0; i < 7; i++) {
          driveOut(SEG_PIN_ORDER[i], segs[i] ? 1 : 0, 180);
        }
        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: st.latchedBcd,
          decodedDigit,
        };
        continue;
      }

      // ---- 6. DECADE COUNTER + 7-SEGMENT DRIVER (CD4026BE) ----
      if (comp.catalogId === 'ic-cd4026') {
        let st = counter4026States.get(comp.id);
        if (!st) {
          st = { count: 0, prevClk: null };
          counter4026States.set(comp.id, st);
        }
        const clk = readBit('CLK', 0);
        const cki = readBit('CKI', 0); // Clock Inhibit (0 = count enabled)
        const de = readBit('DE', 0);   // Display Enable: defaults LOW (blank!) if DE -> +5V wire is cut!
        const rst = readBit('RST', 0); // Async Reset (1 = reset to 0)

        if (allowEdgesThisPass) {
          if (rst === 1) {
            if (st.count !== 0) {
              st.count = 0;
              anyOutputChanged = true;
            }
          } else if (cki === 0 && st.prevClk === 0 && clk === 1) {
            st.count = (st.count + 1) % 10;
            anyOutputChanged = true;
          }
          st.prevClk = clk;
        }

        const segs = de === 1 ? SEVEN_SEG_DIGIT_TABLE[st.count] : ([0, 0, 0, 0, 0, 0, 0] as const);
        // Authentic TI CD4026B Carry Out (CO): HIGH for counts 0..4, LOW for 5..9 -> rising edge on 9 -> 0!
        const co: 0 | 1 = st.count < 5 ? 1 : 0;
        const ungC: 0 | 1 = st.count === 2 ? 0 : 1; // Ungated 'c' segment (high for all digits except 2)

        for (let i = 0; i < 7; i++) {
          driveOut(SEG_PIN_ORDER[i], segs[i] ? 1 : 0, 180);
        }
        driveOut('CO', co, 45);
        driveOut('DEO', de, 45);
        driveOut('UNG', ungC, 45);

        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: st.count,
          decodedDigit: de === 1 ? String(st.count) : ' ',
        };
        continue;
      }

      // ---- 7. 8-BIT SIPO SHIFT REGISTER + STORAGE LATCH (SN74HC595N) ----
      if (comp.catalogId === 'ic-74hc595') {
        let st = shiftReg595States.get(comp.id);
        if (!st) {
          st = { shiftReg: 0, latchReg: 0, prevShcp: null, prevStcp: null };
          shiftReg595States.set(comp.id, st);
        }
        const ds = readBit('DS', 0);
        const shcp = readBit('SHCP', 0);
        const stcp = readBit('STCP', 0);
        const mr = readBit('MR', 1); // Active-low Master Reset (defaults HIGH when unconnected)
        const oe = readBit('OE', 0); // Active-low Output Enable (0 = enabled, 1 = High-Z)

        if (allowEdgesThisPass) {
          if (mr === 0) {
            if (st.shiftReg !== 0) {
              st.shiftReg = 0;
              anyOutputChanged = true;
            }
          } else if (st.prevShcp === 0 && shcp === 1) {
            const nextShift = ((st.shiftReg << 1) | ds) & 0xff;
            if (nextShift !== st.shiftReg) {
              st.shiftReg = nextShift;
              anyOutputChanged = true;
            }
          }
          if (st.prevStcp === 0 && stcp === 1) {
            if (st.latchReg !== st.shiftReg) {
              st.latchReg = st.shiftReg;
              anyOutputChanged = true;
            }
          }
          st.prevShcp = shcp;
          st.prevStcp = stcp;
        }

        // Q7' (Q7S) always outputs MSB of shift register (never tri-stated per SN74HC595 datasheet)
        driveOut('Q7S', ((st.shiftReg >> 7) & 1) as 0 | 1, 35);

        const qPins = ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'] as const;
        if (oe === 0) {
          for (let b = 0; b < 8; b++) {
            driveOut(qPins[b], ((st.latchReg >> b) & 1) as 0 | 1, 35);
          }
        } else {
          // True High-Z: do not stamp drivers onto Q0..Q7 nets!
          for (let b = 0; b < 8; b++) {
            pinStates[qPins[b]] = 'Z';
          }
        }

        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: st.latchReg,
        };
        continue;
      }

      // ---- 8. 8-TO-1 DIGITAL MULTIPLEXER (SN74HC151N) ----
      if (comp.catalogId === 'ic-74hc151') {
        const strobeE = readBit('E', 0); // Active-low Enable strobe
        const s0 = readBit('S0', 0);
        const s1 = readBit('S1', 0);
        const s2 = readBit('S2', 0);
        const dPins = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const;
        const dBits: Array<0 | 1> = dPins.map((p) => readBit(p, 0));
        const sel = s0 | (s1 << 1) | (s2 << 2);
        const yBit: 0 | 1 = strobeE === 0 ? dBits[sel] : 0;
        const ynBit: 0 | 1 = yBit ? 0 : 1;
        driveOut('Y', yBit, 35);
        driveOut('YN', ynBit, 35);
        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
          counterValue: sel,
        };
        continue;
      }

      // ---- 9. OCTAL TRI-STATE BUS BUFFER — 2×4-BIT (SN74HC244N) ----
      if (comp.catalogId === 'ic-74hc244') {
        const oe1 = readBit('1OE', 1); // Active-low Bank 1 Output Enable (High -> True High-Z!)
        const oe2 = readBit('2OE', 1); // Active-low Bank 2 Output Enable (High -> True High-Z!)
        const bank1: ReadonlyArray<readonly [string, string]> = [
          ['1A1', '1Y1'],
          ['1A2', '1Y2'],
          ['1A3', '1Y3'],
          ['1A4', '1Y4'],
        ];
        const bank2: ReadonlyArray<readonly [string, string]> = [
          ['2A1', '2Y1'],
          ['2A2', '2Y2'],
          ['2A3', '2Y3'],
          ['2A4', '2Y4'],
        ];
        for (const [inPin, outPin] of bank1) {
          const val = readBit(inPin, 0);
          if (oe1 === 0) {
            driveOut(outPin, val, 28);
          } else {
            pinStates[outPin] = 'Z';
          }
        }
        for (const [inPin, outPin] of bank2) {
          const val = readBit(inPin, 0);
          if (oe2 === 0) {
            driveOut(outPin, val, 28);
          } else {
            pinStates[outPin] = 'Z';
          }
        }
        icLogicStates[comp.id] = {
          powered: true,
          vccV: vSup,
          pinStates,
        };
        continue;
      }
    }

    // Never exit early during the combinational pre-passes — must run at least 1 edge pass!
    if (allowEdgesThisPass && !anyOutputChanged) break;
  }

  const pinDrives: IotMnaPinDrive[] = [];
  const digitalNetVoltagesV: Record<string, number> = {};
  for (const d of drivenNetOutputs.values()) {
    const netId = input.compPinNets.get(d.componentId)?.[d.pinId];
    if (!netId || netId.startsWith('FLOAT_')) continue;
    pinDrives.push({
      componentId: d.componentId,
      pinId: d.pinId,
      netId,
      driveVoltageV: d.voltageV,
      impedanceOhms: d.impedanceOhms,
    });
    digitalNetVoltagesV[netId] = d.voltageV;
  }

  return { pinDrives, icLogicStates, digitalNetVoltagesV };
}
