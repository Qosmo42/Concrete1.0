/**
 * CircuitLoft — Phase 15 Ben Eater 5-Breadboard Flat-Wire 24-Hour Digital Clock (Lab #30)
 *
 * Inspired by Ben Eater's iconic 5-board hardware digital clock ("Building the hours for my digital clock"):
 *  - BB1 (z = -0.110): 6× 5161AS 7-segment displays (HH:MM:SS) + 4× discrete red colon LEDs + 6× 220 Ω common-cathode resistors
 *  - BB2 (z = -0.055): 6× CD4511BE BCD-to-7-segment decoders + 2× 100 nF decoupling caps + 42 green flat segment lines
 *  - BB3 (z =  0.000): Dedicated Ben Eater flat-wire orthogonal bus highway (ZERO ICs!)
 *  - BB4 (z = +0.055): 6× SN74HC90N BCD decade counters (explicit QA->CKB on every IC) + 2× SN74HC08N Mod-60 / Mod-24 reset gates
 *  - BB5 (z = +0.110): APS-500X AC (9 Vrms 60 Hz) → 4× 1N4007 Full-Wave Bridge Rectifier → 1000 µF C_IN → LM7805CT +5V regulator + NE555 1 Hz clock + 74HC86 XOR set-time logic + BTN_MIN / BTN_HR pushbuttons
 *
 * 100% flush solid-core 22 AWG orthogonal wires (`style: 'routed'`, `routeFlatWires: true`) — ZERO arched jumpers!
 */

import { DEFAULT_BREADBOARD_CONFIG } from '../breadboardGeometry';
import type { LabBenchPreset, LabBomItem, LabPresetComponent, LabPresetWire } from './types';

type RailPrefix = 'T+' | 'T-' | 'B+' | 'B-';

export const BEN_EATER_CLOCK_BOM: LabBomItem[] = [
  { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102 (۵ عدد پشته‌ای)', labelEn: 'MB-102 830 Breadboard (×5 Stacked)', qty: 5 },
  { catalogId: 'inst-aps-500x', labelFa: 'منبع متناوب AC ۹Vrms (APS-500X)', labelEn: 'APS-500X 9 Vrms 60 Hz AC Source', qty: 1 },
  { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
  { catalogId: 'diode-1n4007', labelFa: 'دیود یکسوساز پل 1N4007 (۴ عدد)', labelEn: '1N4007 Bridge Rectifier Diode (×4)', qty: 4 },
  { catalogId: 'reg-lm7805', labelFa: 'رگولاتور ۵ ولت LM7805CT', labelEn: 'LM7805CT +5V Regulator', qty: 1 },
  { catalogId: 'cap-elec-1000u', labelFa: 'خازن صافی ورودی ۱۰۰۰ µF', labelEn: '1000 µF Input Filter Cap', qty: 1 },
  { catalogId: 'cap-cer-100n', labelFa: 'خازن دکوپلاژ ۱۰۰ nF (۳ عدد)', labelEn: '100 nF Decoupling Cap (×3)', qty: 3 },
  { catalogId: 'ic-ne555', labelFa: 'آی‌سی کلاک ۱ هرتز NE555', labelEn: 'NE555 1 Hz Master Clock IC', qty: 1 },
  { catalogId: 'res-4k7', labelFa: 'مقاومت ۴.۷ kΩ کلاک (۲ عدد)', labelEn: '4.7 kΩ Clock Resistor (×2)', qty: 2 },
  { catalogId: 'cap-elec-100u', labelFa: 'خازن زمان‌سنج ۱۰۰ µF', labelEn: '100 µF Timing Capacitor', qty: 1 },
  { catalogId: 'ic-74hc90', labelFa: 'شمارنده BCD مدل SN74HC90N (۶ عدد)', labelEn: 'SN74HC90N BCD Counter (×6)', qty: 6 },
  { catalogId: 'ic-cd4511', labelFa: 'دیکدر سون‌سگمنت CD4511BE (۶ عدد)', labelEn: 'CD4511BE BCD→7-Seg Decoder (×6)', qty: 6 },
  { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مد-۶۰/مد-۲۴ SN74HC08N (۲ عدد)', labelEn: 'SN74HC08N Mod-60/24 Gate (×2)', qty: 2 },
  { catalogId: 'ic-74hc86', labelFa: 'آی‌سی XOR تنظیم زمان SN74HC86N', labelEn: 'SN74HC86N Set-Time XOR Gate', qty: 1 },
  { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS (۶ عدد)', labelEn: '5161AS 7-Segment Display (×6)', qty: 6 },
  { catalogId: 'res-220', labelFa: 'مقاومت ۲۲۰ Ω نمایشگر و دونقطه (۱۰ عدد)', labelEn: '220 Ω Display/Colon Resistor (×10)', qty: 10 },
  { catalogId: 'led-red', labelFa: 'ال‌ای‌دی قرمز دونقطه (۴ عدد)', labelEn: '5mm Red Colon LED (×4)', qty: 4 },
  { catalogId: 'sw-tactile', labelFa: 'کلید فشاری تنظیم ساعت/دقیقه (۲ عدد)', labelEn: 'Tactile Set-Time Pushbutton (×2)', qty: 2 },
  { catalogId: 'res-10k', labelFa: 'مقاومت پول‌داون ۱۰ kΩ کلیدها (۲ عدد)', labelEn: '10 kΩ Button Pull-Down (×2)', qty: 2 },
];

/** Exact Ben Eater 5-board stacked flat-wire 24-hour digital clock preset */
export function buildBenEaterDigitalClockPreset(): LabBenchPreset {
  const railOffsets = DEFAULT_BREADBOARD_CONFIG.railColOffsets; // length 50, values -29..+29
  const usedRailHoles = new Set<string>();

  const reserveRail = (boardIdx: number, rail: RailPrefix, idx1to50: number): string => {
    const hole = `${rail}${idx1to50}`;
    usedRailHoles.add(`${boardIdx}:${hole}`);
    return hole;
  };

  /** Allocate the nearest unused rail hole (5..24 or 27..46) aligned closest to a main column `col1to63` */
  const allocRailNear = (boardIdx: number, rail: RailPrefix, col1to63: number): string => {
    const targetOff = col1to63 - 32;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 1; i <= 50; i++) {
      // Reserve 1..4, 25..26, 48..50 for rail backbone & center bridges (leaving T-47 at col 58 exact above DISP_S1!)
      if (i <= 4 || i === 25 || i === 26 || i >= 48) continue;
      const key = `${boardIdx}:${rail}${i}`;
      if (usedRailHoles.has(key)) continue;
      const d = Math.abs(railOffsets[i - 1] - targetOff);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) {
      // Fallback: scan any free hole 1..50
      for (let i = 1; i <= 50; i++) {
        const key = `${boardIdx}:${rail}${i}`;
        if (!usedRailHoles.has(key)) {
          bestIdx = i;
          break;
        }
      }
    }
    return reserveRail(boardIdx, rail, Math.max(1, bestIdx));
  };

  const components: LabPresetComponent[] = [];
  const wires: LabPresetWire[] = [];

  const flatWire = (
    fromBoardIdx: number,
    fromHole: string,
    toBoardIdx: number,
    toHole: string,
    color: LabPresetWire['color'],
    routeChannel?: LabPresetWire['routeChannel']
  ) => {
    wires.push({
      fromBoardIdx,
      fromHole,
      toBoardIdx,
      toHole,
      color,
      style: 'routed',
      ...(routeChannel ? { routeChannel } : {}),
    });
  };

  // =========================================================================
  // 1. 5-BOARD INTERLOCKED +5V / GND POWER RAIL BACKBONE
  // =========================================================================
  for (let b = 0; b < 5; b++) {
    // Center power-rail bridges across mid-rail split (cols 31 <-> 33)
    flatWire(b, reserveRail(b, 'T+', 25), b, reserveRail(b, 'T+', 26), 'red');
    flatWire(b, reserveRail(b, 'T-', 25), b, reserveRail(b, 'T-', 26), 'black');
    flatWire(b, reserveRail(b, 'B+', 25), b, reserveRail(b, 'B+', 26), 'red');
    flatWire(b, reserveRail(b, 'B-', 25), b, reserveRail(b, 'B-', 26), 'black');

    // Intra-board T <-> B ties routed cleanly along far-left & far-right margins
    // (On BB4, U_S1 occupies cols 57..63 to the right edge, so right-side power ties drop cleanly through the 2-col alley at cols 55..56!)
    flatWire(b, reserveRail(b, 'T+', 3), b, reserveRail(b, 'B+', 3), 'red', 'left-edge');
    flatWire(b, reserveRail(b, 'T-', 4), b, reserveRail(b, 'B-', 4), 'black', 'left-edge');
    if (b === 3) {
      flatWire(b, allocRailNear(b, 'T+', 55), b, allocRailNear(b, 'B+', 55), 'red');
      flatWire(b, allocRailNear(b, 'T-', 56), b, allocRailNear(b, 'B-', 56), 'black');
    } else {
      flatWire(b, reserveRail(b, 'T+', 48), b, reserveRail(b, 'B+', 48), 'red', 'right-edge');
      flatWire(b, reserveRail(b, 'T-', 48), b, reserveRail(b, 'B-', 48), 'black', 'right-edge');
    }
  }

  for (let b = 0; b < 4; b++) {
    // Short flush vertical jumpers linking adjacent breadboard rails left & right
    flatWire(b, reserveRail(b, 'B+', 1), b + 1, reserveRail(b + 1, 'T+', 1), 'red');
    flatWire(b, reserveRail(b, 'B-', 2), b + 1, reserveRail(b + 1, 'T-', 2), 'black');
    flatWire(b, reserveRail(b, 'B+', 49), b + 1, reserveRail(b + 1, 'T+', 49), 'red');
    flatWire(b, reserveRail(b, 'B-', 50), b + 1, reserveRail(b + 1, 'T-', 50), 'black');
  }

  // =========================================================================
  // 2. STAGE DEFINITIONS (H10, H1, M10, M1, S10, S1) ACROSS BB1, BB2, BB4
  // =========================================================================
  // Phase 29: Every BB4 IC has >= 2 full empty columns (3.66 mm air gap!) on both sides
  // while preserving U_S1 at E57 (D57 QA->CKB), DISP_S1 at E56, and U_DEC_S1 at E54.
  const stages = [
    { key: 'H10', dispCol: 8, decCol: 4, cntCol: 3 },
    { key: 'H1', dispCol: 16, decCol: 14, cntCol: 12 },
    { key: 'M10', dispCol: 28, decCol: 24, cntCol: 30 },
    { key: 'M1', dispCol: 37, decCol: 34, cntCol: 39 },
    { key: 'S10', dispCol: 47, decCol: 44, cntCol: 48 },
    { key: 'S1', dispCol: 56, decCol: 54, cntCol: 57 },
  ] as const;

  // =========================================================================
  // 3. BB1 (boardIdx 0, z = -0.110): 6× 5161AS + 6× 220Ω COM + 4× Colon LEDs
  // =========================================================================
  for (const st of stages) {
    components.push({
      catalogId: 'display-7seg-5161as',
      designator: `DISP_${st.key}`,
      boardIdx: 0,
      anchorHole: `E${st.dispCol}`,
    });
    // Common-cathode current-limiting 220 Ω resistor dead-vertical on TOP half of BB1 (COM2 I-row -> exact aligned T- hole!)
    components.push({
      catalogId: 'res-220',
      designator: `R_COM_${st.key}`,
      boardIdx: 0,
      pin1Hole: `I${st.dispCol + 2}`,
      pin2Hole: allocRailNear(0, 'T-', st.dispCol + 2),
    });
  }

  // Dual vertical red colon LEDs between HH:MM (cols 23..25) and MM:SS (cols 43..45)
  const colons = [
    { num: 1, colA: 23, colK: 25 },
    { num: 2, colA: 43, colK: 45 },
  ] as const;
  for (const col of colons) {
    // Upper colon dot
    components.push(
      { catalogId: 'led-red', designator: `D_COL${col.num}A`, boardIdx: 0, pin1Hole: `G${col.colA}`, pin2Hole: `G${col.colK}` },
      { catalogId: 'res-220', designator: `R_COL${col.num}A`, boardIdx: 0, pin1Hole: `I${col.colK}`, pin2Hole: allocRailNear(0, 'T-', col.colK) }
    );
    flatWire(0, `J${col.colA}`, 0, allocRailNear(0, 'T+', col.colA), 'red');

    // Lower colon dot
    components.push(
      { catalogId: 'led-red', designator: `D_COL${col.num}B`, boardIdx: 0, pin1Hole: `C${col.colA}`, pin2Hole: `C${col.colK}` },
      { catalogId: 'res-220', designator: `R_COL${col.num}B`, boardIdx: 0, pin1Hole: `B${col.colK}`, pin2Hole: allocRailNear(0, 'B-', col.colK) }
    );
    flatWire(0, `A${col.colA}`, 0, allocRailNear(0, 'B+', col.colA), 'red');
  }

  // =========================================================================
  // 4. BB2 (boardIdx 1, z = -0.055): 6× CD4511BE Decoders + 42 Green Segment Buses
  // =========================================================================
  // 2× 100 nF power-rail decoupling capacitors seated cleanly in BB2 top power rail (cols 20 & 40, clear of all J-row VCC ties)
  components.push(
    { catalogId: 'cap-cer-100n', designator: 'C_DEC1', boardIdx: 1, pin1Hole: allocRailNear(1, 'T+', 20), pin2Hole: allocRailNear(1, 'T-', 20) },
    { catalogId: 'cap-cer-100n', designator: 'C_DEC2', boardIdx: 1, pin1Hole: allocRailNear(1, 'T+', 40), pin2Hole: allocRailNear(1, 'T-', 40) }
  );

  for (const st of stages) {
    const dc = st.decCol;
    const sc = st.dispCol;
    components.push({
      catalogId: 'ic-cd4511',
      designator: `U_DEC_${st.key}`,
      boardIdx: 1,
      anchorHole: `E${dc}`,
    });

    // Local flush power & control ties: VCC=+5V, LT=+5V, BL=+5V, LE=GND, GND=GND
    flatWire(1, `J${dc}`, 1, allocRailNear(1, 'T+', dc), 'red');
    flatWire(1, `A${dc + 2}`, 1, allocRailNear(1, 'B+', dc + 2), 'red');
    flatWire(1, `A${dc + 3}`, 1, allocRailNear(1, 'B+', dc + 3), 'red');
    flatWire(1, `A${dc + 4}`, 1, allocRailNear(1, 'B-', dc + 4), 'black');
    flatWire(1, `A${dc + 7}`, 1, allocRailNear(1, 'B-', dc + 7), 'black');

    // 7 green flat segment lines (BB1 5161AS <-> BB2 CD4511BE: f=F+1, g=F+2, a=F+3, b=F+4, c=F+5, d=F+6, e=F+7)
    // Phase 21: Strictly outermost rows J & A (±13.97 mm) for +3.90 mm wide-open daylight outside every 5161AS housing!
    flatWire(0, `J${sc}`, 1, `G${dc + 2}`, 'green'); // g
    flatWire(0, `J${sc + 1}`, 1, `G${dc + 1}`, 'green'); // f
    flatWire(0, `J${sc + 3}`, 1, `G${dc + 3}`, 'green'); // a
    flatWire(0, `J${sc + 4}`, 1, `G${dc + 4}`, 'green'); // b
    // Bottom-side segments (c, d, e) drop straight into BB2 from outermost row A
    flatWire(0, `A${sc + 3}`, 1, `G${dc + 5}`, 'green'); // c
    flatWire(0, `A${sc + 1}`, 1, `G${dc + 6}`, 'green'); // d
    flatWire(0, `A${sc}`, 1, `G${dc + 7}`, 'green'); // e
  }

  // =========================================================================
  // 5. BB4 (boardIdx 3, z = +0.055): 6× SN74HC90N + 2× SN74HC08N (Mod-60 / Mod-24)
  // =========================================================================
  for (const st of stages) {
    const cc = st.cntCol;
    const dc = st.decCol;
    components.push({
      catalogId: 'ic-74hc90',
      designator: `U_${st.key}`,
      boardIdx: 3,
      anchorHole: `E${cc}`,
    });

    // Power & Reset-9 ties (74HC90: VCC=E+4, R91=E+5, R92=E+6, GND=F+4)
    flatWire(3, `A${cc + 4}`, 3, allocRailNear(3, 'B+', cc + 4), 'red');
    flatWire(3, `J${cc + 4}`, 3, allocRailNear(3, 'T-', cc + 4), 'black');
    flatWire(3, `A${cc + 5}`, 3, allocRailNear(3, 'B-', cc + 5), 'black');
    flatWire(3, `A${cc + 6}`, 3, allocRailNear(3, 'B-', cc + 6), 'black');

    // Explicit flush QA (F+2) -> CKB (E+0) jumper on EVERY 74HC90 for full decade ÷2×÷5 mode!
    flatWire(3, `G${cc + 2}`, 3, `D${cc}`, 'blue');

    // 4-bit green BCD bus routed cleanly across BB3 dedicated highway (74HC90 -> CD4511)
    // 74HC90 outputs: QA=F+2, QD=F+3, QB=F+5, QC=F+6 -> CD4511 inputs: B=E+0, C=E+1, D=E+5, A=E+6
    flatWire(3, `I${cc + 2}`, 1, `C${dc + 6}`, 'green', 'bb3-bcd'); // QA -> A
    flatWire(3, `I${cc + 5}`, 1, `C${dc}`, 'green', 'bb3-bcd'); // QB -> B
    flatWire(3, `I${cc + 6}`, 1, `C${dc + 1}`, 'green', 'bb3-bcd'); // QC -> C
    flatWire(3, `I${cc + 3}`, 1, `C${dc + 5}`, 'green', 'bb3-bcd'); // QD -> D
  }

  // Free-running Mod-10 stages (U_S1 at E57, U_M1 at E39): tie R01 & R02 to GND
  flatWire(3, 'A58', 3, allocRailNear(3, 'B-', 58), 'black'); // U_S1.R01
  flatWire(3, 'A59', 3, allocRailNear(3, 'B-', 59), 'black'); // U_S1.R02
  flatWire(3, 'A40', 3, allocRailNear(3, 'B-', 40), 'black'); // U_M1.R01
  flatWire(3, 'A41', 3, allocRailNear(3, 'B-', 41), 'black'); // U_M1.R02

  // U_MOD24 (SN74HC08N at BB4 E21, cols 21..27): resets H10 (E3) & H1 (E12) when H10==2 (QB=F8) AND H1==4 (QC=F18)
  components.push({ catalogId: 'ic-74hc08', designator: 'U_MOD24', boardIdx: 3, anchorHole: 'E21' });
  flatWire(3, 'J21', 3, allocRailNear(3, 'T+', 21), 'red'); // VCC
  flatWire(3, 'A27', 3, allocRailNear(3, 'B-', 27), 'black'); // GND
  flatWire(3, 'H8', 3, 'C21', 'blue'); // U_H10.QB -> 1A
  flatWire(3, 'H18', 3, 'C22', 'blue'); // U_H1.QC -> 1B
  flatWire(3, 'C23', 3, 'C13', 'blue'); // 1Y -> U_H1.R01
  flatWire(3, 'D13', 3, 'D14', 'blue'); // U_H1.R01 -> U_H1.R02
  flatWire(3, 'B13', 3, 'B4', 'blue'); // U_H1.R01 -> U_H10.R01
  flatWire(3, 'D4', 3, 'D5', 'blue'); // U_H10.R01 -> U_H10.R02

  // Horizontal white carry/rollover cascades within BB4 (authentic negative-edge QD 1->0)
  flatWire(3, 'H60', 3, 'H48', 'white'); // U_S1.QD -> U_S10.CKA
  flatWire(3, 'H42', 3, 'H30', 'white'); // U_M1.QD -> U_M10.CKA
  flatWire(3, 'H15', 3, 'H3', 'white'); // U_H1.QD -> U_H10.CKA

  // =========================================================================
  // 6. BB5 (boardIdx 4, z = +0.110): AC Bridge → C_IN → LM7805 + NE555 + XOR + Buttons
  // =========================================================================
  // 6a. Bottom-Left: APS-500X 9 Vrms 60 Hz (J6=Hot, A6=Neut) → 4× 1N4007 Graetz Bridge → C_IN 1000 µF → LM7805CT (+5.00 V)
  //     Removing C_IN triggers genuine 120 Hz rectifier brown-out on LM7805, halting the entire 5-board clock!
  components.push(
    // Full-wave 4-diode bridge: RECT_GND = col 2, AC_HOT = top col 6, AC_NEUT = bot col 6, RECT_POS = col 11
    { catalogId: 'diode-1n4007', designator: 'D_BR3', boardIdx: 4, pin1Hole: 'H2', pin2Hole: 'H6' },
    { catalogId: 'diode-1n4007', designator: 'D_BR4', boardIdx: 4, pin1Hole: 'C2', pin2Hole: 'C6' },
    { catalogId: 'diode-1n4007', designator: 'D_BR1', boardIdx: 4, pin1Hole: 'F6', pin2Hole: 'F11' },
    { catalogId: 'diode-1n4007', designator: 'D_BR2', boardIdx: 4, pin1Hole: 'E6', pin2Hole: 'E11' },
    // 1000 µF bulk smoothing capacitor C_IN (+ col 12, - col 14, row A — clear of D-row taps & VR1) + LM7805CT + C_OUT 100 nF
    { catalogId: 'cap-elec-1000u', designator: 'C_IN', boardIdx: 4, pin1Hole: 'A12', pin2Hole: 'A14' },
    { catalogId: 'reg-lm7805', designator: 'VR1', boardIdx: 4, anchorHole: 'E17' },
    { catalogId: 'cap-cer-100n', designator: 'C_OUT', boardIdx: 4, pin1Hole: 'C18', pin2Hole: 'C19' }
  );
  // Bridge DC− (col 2 top & bottom) -> 5-board GND rail
  flatWire(4, 'J2', 4, allocRailNear(4, 'T-', 2), 'black');
  flatWire(4, 'A2', 4, allocRailNear(4, 'B-', 2), 'black');
  // Bridge DC+ (F11 & E11 tied together) -> C_IN+ (col 12) -> VR1.IN (col 16)
  flatWire(4, 'G11', 4, 'D11', 'red');
  flatWire(4, 'H11', 4, 'E12', 'red');
  flatWire(4, 'D12', 4, 'C16', 'red');
  // Filter cap & regulator ground ties + regulated +5.00 V bus feed onto 5-board power backbone
  flatWire(4, 'D14', 4, allocRailNear(4, 'B-', 14), 'black'); // C_IN- -> GND
  flatWire(4, 'A17', 4, allocRailNear(4, 'B-', 17), 'black'); // VR1 GND -> GND
  flatWire(4, 'A19', 4, allocRailNear(4, 'B-', 19), 'black'); // C_OUT- -> GND
  flatWire(4, 'A18', 4, allocRailNear(4, 'B+', 18), 'red'); // VR1 +5.00V -> 5-board power backbone!

  // 6b. Center-Left: NE555 1 Hz Master Clock (cols 21..27, T = 0.693 * 14.1k * 100uF = 0.977s ~ 1.02 Hz)
  components.push(
    { catalogId: 'ic-ne555', designator: 'U_CLK', boardIdx: 4, anchorHole: 'E23' },
    { catalogId: 'res-4k7', designator: 'RA', boardIdx: 4, pin1Hole: 'G21', pin2Hole: 'G24' },
    { catalogId: 'res-4k7', designator: 'RB', boardIdx: 4, pin1Hole: 'J24', pin2Hole: 'J27' },
    { catalogId: 'cap-elec-100u', designator: 'CT', boardIdx: 4, pin1Hole: 'A24', pin2Hole: 'A21' }
  );
  flatWire(4, 'J23', 4, allocRailNear(4, 'T+', 23), 'red'); // NE555 VCC (pin 8)
  flatWire(4, 'J21', 4, allocRailNear(4, 'T+', 21), 'red'); // RA top -> +5V
  flatWire(4, 'A26', 4, allocRailNear(4, 'B+', 26), 'red'); // NE555 RESET (pin 4) -> +5V
  flatWire(4, 'D23', 4, allocRailNear(4, 'B-', 23), 'black'); // NE555 GND (pin 1)
  flatWire(4, 'D21', 4, allocRailNear(4, 'B-', 21), 'black'); // CT- -> GND
  flatWire(4, 'G25', 4, 'G27', 'blue'); // THR (F25) -> RB right
  flatWire(4, 'H25', 4, 'D24', 'blue'); // THR (F25) -> TRG (E24) & CT+
  // 1 Hz Clock output (NE555 pin 3 = E25; RIGOL probes C25) -> U_S1.CKA (BB4 F57)
  flatWire(4, 'B25', 3, 'H57', 'blue');

  // 6c. Center: U_MOD60 (SN74HC08N at BB5 E30, cols 30..36) using top-facing Gates 3 & 4 (F31..F36) facing BB4 directly!
  //     Top pins of DIP-14 at E30: F30=VCC, F31=4B, F32=4A, F33=4Y, F34=3B, F35=3A, F36=3Y; Bottom: E36=GND
  components.push({ catalogId: 'ic-74hc08', designator: 'U_MOD60', boardIdx: 4, anchorHole: 'E30' });
  flatWire(4, 'J30', 4, allocRailNear(4, 'T+', 30), 'red'); // VCC
  flatWire(4, 'A36', 4, allocRailNear(4, 'B-', 36), 'black'); // GND
  // Minutes Mod-60 (Gate 4): U_M10.QB (BB4 F35) & U_M10.QC (BB4 F36) -> U_M10.R01/R02 (BB4 E31/E32)
  flatWire(3, 'H35', 4, 'H32', 'blue'); // U_M10.QB -> 4A
  flatWire(3, 'H36', 4, 'H31', 'blue'); // U_M10.QC -> 4B
  flatWire(4, 'H33', 3, 'C31', 'blue'); // 4Y -> U_M10.R01
  flatWire(3, 'D31', 3, 'D32', 'blue'); // U_M10.R01 -> U_M10.R02
  // Seconds Mod-60 (Gate 3): U_S10.QB (BB4 F53) & U_S10.QC (BB4 F54) -> U_S10.R01/R02 (BB4 E49/E50)
  flatWire(3, 'H53', 4, 'H35', 'blue'); // U_S10.QB -> 3A
  flatWire(3, 'H54', 4, 'H34', 'blue'); // U_S10.QC -> 3B
  flatWire(4, 'H36', 3, 'C49', 'blue'); // 3Y -> U_S10.R01
  flatWire(3, 'D49', 3, 'D50', 'blue'); // U_S10.R01 -> U_S10.R02

  // 6d. Center-Right: U_XOR (SN74HC86N at BB5 E39, cols 39..45) combining rollover + Set-Time buttons
  components.push({ catalogId: 'ic-74hc86', designator: 'U_XOR', boardIdx: 4, anchorHole: 'E39' });
  flatWire(4, 'J39', 4, allocRailNear(4, 'T+', 39), 'red'); // VCC
  flatWire(4, 'A45', 4, allocRailNear(4, 'B-', 45), 'black'); // GND

  // Minutes rollover + BTN_MIN XOR (Gate 1: 1A=E39, 1B=E40, 1Y=E41)
  flatWire(3, 'G54', 4, 'C39', 'white'); // U_S10.QC -> XOR.1A
  flatWire(4, 'C41', 3, 'H39', 'white'); // XOR.1Y -> U_M1.CKA

  // Hours rollover + BTN_HR XOR (Gate 2: 2A=E42, 2B=E43, 2Y=E44)
  flatWire(3, 'G36', 4, 'C42', 'white'); // U_M10.QC -> XOR.2A
  flatWire(4, 'C44', 3, 'H12', 'white'); // XOR.2Y -> U_H1.CKA

  // 6e. Bottom-Right: BTN_MIN (تنظیم دقیقه) & BTN_HR (تنظیم ساعت) pushbuttons w/ 10 kΩ pull-downs
  components.push(
    { catalogId: 'sw-tactile', designator: 'BTN_MIN', boardIdx: 4, anchorHole: 'E49', switchClosed: false },
    { catalogId: 'res-10k', designator: 'R_MIN', boardIdx: 4, pin1Hole: 'C50', pin2Hole: 'C53' },
    { catalogId: 'sw-tactile', designator: 'BTN_HR', boardIdx: 4, anchorHole: 'E57', switchClosed: false },
    { catalogId: 'res-10k', designator: 'R_HR', boardIdx: 4, pin1Hole: 'C58', pin2Hole: 'C61' }
  );
  // BTN_MIN (1B=F48 -> +5V, 2A=E50 -> R_MIN & XOR.1B)
  flatWire(4, 'J48', 4, allocRailNear(4, 'T+', 48), 'red');
  flatWire(4, 'A53', 4, allocRailNear(4, 'B-', 53), 'black');
  flatWire(4, 'B50', 4, 'B40', 'blue');

  // BTN_HR (1B=F56 -> +5V, 2A=E58 -> R_HR & XOR.2B)
  flatWire(4, 'J56', 4, allocRailNear(4, 'T+', 56), 'red');
  flatWire(4, 'A61', 4, allocRailNear(4, 'B-', 61), 'black');
  flatWire(4, 'B58', 4, 'B43', 'blue');

  return {
    primaryBoardPos: [0, -0.11],
    extraModules: [
      { kind: 'bb-830', label: 'BB2', x: 0, z: -0.055 },
      { kind: 'bb-830', label: 'BB3', x: 0, z: 0.0 },
      { kind: 'bb-830', label: 'BB4', x: 0, z: 0.055 },
      { kind: 'bb-830', label: 'BB5', x: 0, z: 0.11 },
    ],
    routeFlatWires: true,
    useAc: {
      vrms: 9.0,
      freqHz: 60,
      waveform: 'sine',
      currentLimitA: 3.0,
      hotHole: 'J6',
      hotBoardIdx: 4,
      neutralHole: 'A6',
      neutralBoardIdx: 4,
      outputEnabled: true,
      pose: { x: -0.34, z: 0.02, rotationY: 0.14 },
    },
    useRigol: {
      ch1Hole: 'C25',
      ch1BoardIdx: 4,
      ch1VScale: 2,
      ch1OffsetDivs: -1.5,
      timeScaleUs: 200_000,
      trigLevel: 2.0,
      selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
      pose: { x: 0.34, z: -0.04, rotationY: -0.14 },
    },
    components,
    wires,
  };
}
