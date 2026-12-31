/**
 * CircuitLoft — Digital Systems & PCB Design Sub-Track (4 New PCB/Black-Box Labs + 11 Core = 15 Total)
 *
 * Strictly isolated inside `subTrack: 'digital'`, with `pcbFocused: true` and
 * `targetBlackBoxStudio: 'digital'` for packaging combinational/sequential hardware
 * into reusable ICs and exporting clean 2-layer PCBs.
 */

import {
  buildLabEvaluationResult,
  checkBomCriterion,
  checkComponentMetricCriterion,
  checkIcLogicCriterion,
  checkSafetyCriterion,
  checkSourceCriterion,
} from '../labVerifier';
import type { LabDefinition } from '../types';

export const DIGITAL_EXTRA_LABS: readonly LabDefinition[] = [
  // 1. 1-Bit Full Adder (PCB & Black-Box Ready)
  {
    id: 'dig-pcb-01-full-adder-bbx',
    number: 12,
    track: 'logic',
    discipline: 'digital',
    subTrack: 'digital',
    targetBlackBoxStudio: 'digital',
    pcbFocused: true,
    difficulty: 'medium',
    schematicId: 'dig-pcb-01',
    titleFa: 'تسک ۱۲: جمع‌کننده کامل ۱بیتی (Full Adder) تا خروجی PCB و بلک‌باکس',
    titleEn: 'Task 12: 1-Bit Full Adder (74HC86 + 74HC08 + 74HC32) → PCB & Black-Box',
    subtitleFa: 'ساخت جمع‌کننده کامل $S = A \\oplus B \\oplus C_{\\mathrm{in}}$ و $C_{\\mathrm{out}}$ با DIP-4 و انتقال به PCB و استودیو دیجیتال',
    subtitleEn: 'Implement $S = A \\oplus B \\oplus C_{\\mathrm{in}}$ and $C_{\\mathrm{out}} = AB + C_{\\mathrm{in}}(A \\oplus B)$ ready for PCB layout & Black-Box export',
    theoryFa: 'جمع‌کننده کامل بلوک پایه واحد حساب و منطق (ALU) است. با تنظیم ورودی $A=1, B=1, C_{\\mathrm{in}}=1$ هر دو خروجی $S=1$ و $C_{\\mathrm{out}}=1$ فعال می‌شوند و مدار آماده تبدیل مستقیم به برد PCB دوطرفه و آی‌سی بلک‌باکس است.',
    theoryEn: 'A 1-bit full adder forms the building block of every ALU. With $A=1, B=1, C_{\\mathrm{in}}=1$, both Sum ($S=1$) and Carry-Out ($C_{\\mathrm{out}}=1$) assert HIGH, ready for PCB routing and Digital Studio Black-Box packaging.',
    stepsFa: [
      'آی‌سی‌های 74HC86 (XOR)، 74HC08 (AND) و 74HC32 (OR) را روی شکاف وسط بردبورد قرار داده و تغذیه $+5\\,\\mathrm{V}$ و GND آن‌ها را ببندید.',
      'دیپ‌سوئیچ ۴تایی DS-04 را با کلیدهای ۱، ۲ و ۳ روشن ($A=1, B=1, C_{\\mathrm{in}}=1$) به ورودی گیت‌ها وصل کنید.',
      'خروجی‌های Sum (LED سبز) و Carry (LED زرد) را از طریق مقاومت $330\\,\\Omega$ ببندید و پس از تأیید وارد بخش طراحی PCB یا بلک‌باکس شوید.',
    ],
    stepsEn: [
      'Place 74HC86 (XOR), 74HC08 (AND), and 74HC32 (OR) across the trench with $+5\\,\\mathrm{V}$ VCC and GND rails.',
      'Configure DIP-4 switches 1, 2, 3 ON ($A=1, B=1, C_{\\mathrm{in}}=1$) feeding the two-stage XOR/AND/OR network.',
      'Drive Sum (Green LED) and Carry-Out (Yellow LED) via $330\\,\\Omega$ resistors, verify, then inspect in PCB Studio or package as a Black-Box.',
    ],
    expectedOutputFa: 'برای $1+1+1=11_2$ هر دو LED سبز (Sum) و زرد (Carry) روشن شده و PCB مدار با ۰ خطای DRC آماده می‌شود.',
    expectedOutputEn: 'For $1+1+1 = 11_2$, both Sum (Green) and Carry (Yellow) LEDs illuminate with a 0-DRC PCB ready.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه ۵ ولت', labelEn: 'MATRIX +5V PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴تایی DS-04', labelEn: '4-Pos DIP Switch', qty: 1 },
      { catalogId: 'ic-74hc86', labelFa: 'آی‌سی XOR 74HC86', labelEn: 'SN74HC86N Quad XOR', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND 74HC08', labelEn: 'SN74HC08N Quad AND', qty: 1 },
      { catalogId: 'ic-74hc32', labelFa: 'آی‌سی OR 74HC32', labelEn: 'SN74HC32N Quad OR', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت متال‌فیلم (۵ عدد)', labelEn: 'Pull-down & LED Resistors (5x)', qty: 5 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز (Sum)', labelEn: 'Green LED (Sum)', qty: 1 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد (Carry)', labelEn: 'Yellow LED (Carry)', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2' },
      components: [
        { catalogId: 'sw-dip-4', designator: 'SW1', anchorHole: 'E8', iotConfig: { dipStates: [true, true, true, false] } }, // 1A=E8..4A=E11, 1B=F8..4B=F11
        { catalogId: 'ic-74hc86', designator: 'U1', anchorHole: 'E16' }, // 1A=16,1B=17,1Y=18, 2A=19,2B=20,2Y=21, GND=22, VCC=F16
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E28' }, // 1A=28,1B=29,1Y=30, 2A=31,2B=32,2Y=33, GND=34, VCC=F28
        { catalogId: 'ic-74hc32', designator: 'U3', anchorHole: 'E40' }, // 1A=40,1B=41,1Y=42, GND=46, VCC=F40
        { catalogId: 'res-family-metal-025w', designator: 'RP1', pin1Hole: 'C8', pin2Hole: 'C4', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP2', pin1Hole: 'B9', pin2Hole: 'B5', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP3', pin1Hole: 'D10', pin2Hole: 'D6', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RS', pin1Hole: 'D21', pin2Hole: 'D25', params15Override: { nominalValue: 330 } },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'C25', pin2Hole: 'C26' },
        { catalogId: 'res-family-metal-025w', designator: 'RC', pin1Hole: 'D42', pin2Hole: 'D48', params15Override: { nominalValue: 330 } },
        { catalogId: 'led-yellow', designator: 'D2', pin1Hole: 'C48', pin2Hole: 'C50' },
      ],
      wires: [
        // DIP switch VCC top rails + pull-downs
        { fromHole: 'J8', toHole: 'T+8', color: 'red' },
        { fromHole: 'J9', toHole: 'T+9', color: 'red' },
        { fromHole: 'J10', toHole: 'T+10', color: 'red' },
        { fromHole: 'A4', toHole: 'B-4', color: 'black' },
        { fromHole: 'A5', toHole: 'B-5', color: 'black' },
        { fromHole: 'A6', toHole: 'B-6', color: 'black' },
        // IC Power & GND
        { fromHole: 'J16', toHole: 'T+16', color: 'red' },
        { fromHole: 'A22', toHole: 'B-22', color: 'black' },
        { fromHole: 'J28', toHole: 'T+28', color: 'red' },
        { fromHole: 'A34', toHole: 'B-34', color: 'black' },
        { fromHole: 'J40', toHole: 'T+40', color: 'red' },
        { fromHole: 'A46', toHole: 'B-46', color: 'black' },
        // A(8) -> U1:1A(16) & U2:1A(28); B(9) -> U1:1B(17) & U2:1B(29); Cin(10) -> U1:2B(20) & U2:2B(32)
        { fromHole: 'A8', toHole: 'A16', color: 'yellow' },
        { fromHole: 'B16', toHole: 'A28', color: 'yellow' },
        { fromHole: 'A9', toHole: 'A17', color: 'orange' },
        { fromHole: 'C9', toHole: 'A29', color: 'orange' },
        { fromHole: 'A10', toHole: 'A20', color: 'blue' },
        { fromHole: 'B10', toHole: 'A32', color: 'blue' },
        // P = A XOR B (U1:1Y = 18) -> U1:2A(19) & U2:2A(31)
        { fromHole: 'A18', toHole: 'A19', color: 'green' },
        { fromHole: 'B18', toHole: 'A31', color: 'green' },
        // U2:1Y(30) & U2:2Y(33) -> U3:1A(40) & U3:1B(41)
        { fromHole: 'A30', toHole: 'A40', color: 'purple' },
        { fromHole: 'A33', toHole: 'A41', color: 'white' },
        // LED cathodes to GND
        { fromHole: 'A26', toHole: 'B-26', color: 'black' },
        { fromHole: 'A50', toHole: 'B-50', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('dig-pcb-01-full-adder-bbx', [
        checkBomCriterion(ctx, DIGITAL_EXTRA_LABS[0].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'dig01-sum',
          catalogId: 'ic-74hc86',
          labelFa: 'خروجی Sum جمع‌کننده کامل (2Y = HIGH)',
          labelEn: 'Full Adder Sum Output (74HC86 2Y = HIGH)',
          expectedPins: { '2Y': 'H' },
          targetText: '2Y = H',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'dig01-carry',
          catalogId: 'ic-74hc32',
          labelFa: 'خروجی Carry جمع‌کننده کامل (1Y = HIGH)',
          labelEn: 'Full Adder Carry Output (74HC32 1Y = HIGH)',
          expectedPins: { '1Y': 'H' },
          targetText: '1Y = H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'dig01-led-sum',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز خروجی Sum',
          labelEn: 'Sum Green LED Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25%',
        }),
      ]),
  },

  // 2. 2-to-1 Digital Multiplexer (MUX) -> PCB & Digital Black-Box
  {
    id: 'dig-pcb-02-mux-2to1-bbx',
    number: 13,
    track: 'logic',
    discipline: 'digital',
    subTrack: 'digital',
    targetBlackBoxStudio: 'digital',
    pcbFocused: true,
    difficulty: 'medium',
    schematicId: 'dig-pcb-02',
    titleFa: 'تسک ۱۳: مالتی‌پلکسر دیجیتال ۲ به ۱ (MUX 2:1) آماده PCB و بلک‌باکس',
    titleEn: 'Task 13: 2-to-1 Digital Multiplexer (74HC04 + 74HC08 + 74HC32) → PCB',
    subtitleFa: 'پیاده‌سازی مدار انتخاب داده $Y = \\overline{S}\\cdot D_0 + S\\cdot D_1$ با کلید DIP-4 و طراحی برد PCB دوطرفه',
    subtitleEn: 'Build $Y = \\overline{S}\\cdot D_0 + S\\cdot D_1$ data selector with DIP-4 inputs ready for PCB & Digital Black-Box',
    theoryFa: 'مالتی‌پلکسر ۲ به ۱ مسیر داده را بر اساس بیت انتخاب $S$ بین دو ورودی $D_0$ و $D_1$ سوییچ می‌کند. وقتی $S=1, D_0=0, D_1=1$ است، خروجی $Y = D_1 = 1$ فعال می‌شود.',
    theoryEn: 'A 2:1 multiplexer routes either $D_0$ ($S=0$) or $D_1$ ($S=1$) to output $Y = \\overline{S}\\cdot D_0 + S\\cdot D_1$.',
    stepsFa: [
      'آی‌سی‌های 74HC04 (NOT)، 74HC08 (AND) و 74HC32 (OR) را روی بردبورد نصب و تغذیه $+5\\,\\mathrm{V}$ را وصل کنید.',
      'بیت‌های $S=1, D_0=0, D_1=1$ را از دیپ‌سوئیچ DS-04 به گیت‌ها بدهید.',
      'روشن شدن LED خروجی $Y$ را تأیید کرده و طرح PCB دوطرفه آن را در تب طراحی PCB بررسی کنید.',
    ],
    stepsEn: [
      'Place 74HC04, 74HC08, and 74HC32 across the trench with $+5\\,\\mathrm{V}$ and GND rails.',
      'Wire $S=1, D_0=0, D_1=1$ from DIP-4 switches through NOT, dual-AND, and OR stages.',
      'Verify $Y = HIGH$ on Green LED, then inspect the auto-routed PCB or package as a Black-Box IC.',
    ],
    expectedOutputFa: 'خروجی مالتی‌پلکسر $Y = 1$ (LED سبز روشن) با برد PCB بدون خطای DRC.',
    expectedOutputEn: 'Multiplexer output $Y = 1$ (Green LED ON) with clean 0-DRC PCB output.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه ۵ ولت', labelEn: 'MATRIX +5V PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴تایی DS-04', labelEn: '4-Pos DIP Switch', qty: 1 },
      { catalogId: 'ic-74hc04', labelFa: 'آی‌سی NOT 74HC04', labelEn: 'SN74HC04N Hex Inverter', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND 74HC08', labelEn: 'SN74HC08N Quad AND', qty: 1 },
      { catalogId: 'ic-74hc32', labelFa: 'آی‌سی OR 74HC32', labelEn: 'SN74HC32N Quad OR', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت متال‌فیلم (۴ عدد)', labelEn: 'Pull-down & LED Resistors (4x)', qty: 4 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز خروجی Y', labelEn: 'Green Output LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2' },
      components: [
        { catalogId: 'sw-dip-4', designator: 'SW1', anchorHole: 'E8', iotConfig: { dipStates: [true, false, true, false] } }, // S=8(1), D0=9(0), D1=10(1)
        { catalogId: 'ic-74hc04', designator: 'U1', anchorHole: 'E16' }, // 1A=16, 1Y=17, GND=22, VCC=F16
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E28' }, // 1A=28,1B=29,1Y=30, 2A=31,2B=32,2Y=33, GND=34, VCC=F28
        { catalogId: 'ic-74hc32', designator: 'U3', anchorHole: 'E40' }, // 1A=40,1B=41,1Y=42, GND=46, VCC=F40
        { catalogId: 'res-family-metal-025w', designator: 'RP1', pin1Hole: 'C8', pin2Hole: 'C4', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP2', pin1Hole: 'B9', pin2Hole: 'B5', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP3', pin1Hole: 'D10', pin2Hole: 'D6', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RLED', pin1Hole: 'D42', pin2Hole: 'D48', params15Override: { nominalValue: 330 } },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'C48', pin2Hole: 'C50' },
      ],
      wires: [
        { fromHole: 'J8', toHole: 'T+8', color: 'red' },
        { fromHole: 'J9', toHole: 'T+9', color: 'red' },
        { fromHole: 'J10', toHole: 'T+10', color: 'red' },
        { fromHole: 'A4', toHole: 'B-4', color: 'black' },
        { fromHole: 'A5', toHole: 'B-5', color: 'black' },
        { fromHole: 'A6', toHole: 'B-6', color: 'black' },
        { fromHole: 'J16', toHole: 'T+16', color: 'red' },
        { fromHole: 'A22', toHole: 'B-22', color: 'black' },
        { fromHole: 'J28', toHole: 'T+28', color: 'red' },
        { fromHole: 'A34', toHole: 'B-34', color: 'black' },
        { fromHole: 'J40', toHole: 'T+40', color: 'red' },
        { fromHole: 'A46', toHole: 'B-46', color: 'black' },
        // S(8) -> U1:1A(16) & U2:2A(31); ~S(17) -> U2:1A(28); D0(9) -> U2:1B(29); D1(10) -> U2:2B(32)
        { fromHole: 'A8', toHole: 'A16', color: 'yellow' },
        { fromHole: 'B16', toHole: 'A31', color: 'yellow' },
        { fromHole: 'A17', toHole: 'A28', color: 'green' },
        { fromHole: 'A9', toHole: 'A29', color: 'orange' },
        { fromHole: 'A10', toHole: 'A32', color: 'blue' },
        // U2:1Y(30) & U2:2Y(33) -> U3:1A(40) & U3:1B(41)
        { fromHole: 'A30', toHole: 'A40', color: 'purple' },
        { fromHole: 'A33', toHole: 'A41', color: 'white' },
        { fromHole: 'A50', toHole: 'B-50', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('dig-pcb-02-mux-2to1-bbx', [
        checkBomCriterion(ctx, DIGITAL_EXTRA_LABS[1].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'dig02-y',
          catalogId: 'ic-74hc32',
          labelFa: 'خروجی مالتی‌پلکسر Y = HIGH (انتخاب D1)',
          labelEn: 'MUX Output Y = HIGH (D1 Selected)',
          expectedPins: { '1Y': 'H' },
          targetText: '1Y = H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'dig02-led',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED خروجی مالتی‌پلکسر',
          labelEn: 'MUX Green LED Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25%',
        }),
      ]),
  },

  // 3. NAND SR-Latch Switch Debouncer (PCB Design Focus)
  {
    id: 'dig-pcb-03-sr-latch-debounce',
    number: 14,
    track: 'logic',
    discipline: 'digital',
    subTrack: 'digital',
    targetBlackBoxStudio: 'digital',
    pcbFocused: true,
    difficulty: 'hard',
    schematicId: 'dig-pcb-03',
    titleFa: 'تسک ۱۴: لچ حافظه SR با گیت NAND 74HC00 (حذف پرش کلید در PCB)',
    titleEn: 'Task 14: Active-Low NAND SR Latch Debouncer (74HC00) → PCB',
    subtitleFa: 'ساخت حافظه تک‌بیتی متقاطع با 74HC00 برای تولید سیگنال تمیز بدون نویز کلید روی برد PCB',
    subtitleEn: 'Cross-couple two 74HC00 NAND gates as an SR latch debouncer for glitch-free PCB clock/control buttons',
    theoryFa: 'در بردهای دیجیتال واقعی، پرش مکانیکی کلید چندین پالس کلاک کاذب تولید می‌کند. دو گیت NAND متقاطع (74HC00) با ورودی $\\overline{S}=0, \\overline{R}=1$ خروجی $Q=1$ و $\\overline{Q}=0$ را بدون هیچ پرشی قفل می‌کنند.',
    theoryEn: 'Mechanical pushbuttons bounce for milliseconds. A cross-coupled 74HC00 NAND SR latch locks $Q=1, \\overline{Q}=0$ cleanly on $\\overline{S}=0, \\overline{R}=1$ for reliable digital PCB inputs.',
    stepsFa: [
      'آی‌سی چهارگیت NAND مدل 74HC00 را در ستون ۲۰ قرار داده و $+5\\,\\mathrm{V}$ و GND را وصل کنید.',
      'خروجی گیت ۱ (1Y) را به ورودی دوم گیت ۲ (2A) و خروجی گیت ۲ (2Y) را به ورودی دوم گیت ۱ (1B) متقاطع ببندید.',
      'با دیپ‌سوئیچ ورودی $\\overline{S}=0$ و $\\overline{R}=1$ اعمال کرده و روشن شدن $Q$ (LED سبز) را تأیید کنید.',
    ],
    stepsEn: [
      'Seat 74HC00 at E20 with $+5\\,\\mathrm{V}$ VCC and GND.',
      'Cross-couple 1Y (E22) to 2A (E23) and 2Y (E25) to 1B (E21).',
      'Set $\\overline{S}=0, \\overline{R}=1$ via DIP-4 and confirm $Q=HIGH$ (Green LED ON) and $\\overline{Q}=LOW$.',
    ],
    expectedOutputFa: 'قفل شدن خروجی $Q = 1$ (LED سبز روشن) و $\\overline{Q} = 0$ روی 74HC00 آماده طراحی PCB.',
    expectedOutputEn: 'Cleanly latched $Q=1$ (Green LED ON) and $\\overline{Q}=0$ ready for PCB layout.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه ۵ ولت', labelEn: 'MATRIX +5V PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴تایی DS-04', labelEn: '4-Pos DIP Switch', qty: 1 },
      { catalogId: 'ic-74hc00', labelFa: 'آی‌سی NAND 74HC00', labelEn: 'SN74HC00N Quad NAND', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت متال‌فیلم (۳ عدد)', labelEn: 'Pull-down & LED Resistors (3x)', qty: 3 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز خروجی Q', labelEn: 'Green LED (Q)', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2' },
      components: [
        { catalogId: 'sw-dip-4', designator: 'SW1', anchorHole: 'E10', iotConfig: { dipStates: [false, true, false, false] } }, // ~S=10(0), ~R=11(1)
        { catalogId: 'ic-74hc00', designator: 'U1', anchorHole: 'E20' }, // 1A=20,1B=21,1Y=22, 2A=23,2B=24,2Y=25, GND=26, VCC=F20
        { catalogId: 'res-family-metal-025w', designator: 'RP1', pin1Hole: 'C10', pin2Hole: 'C6', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP2', pin1Hole: 'D11', pin2Hole: 'D7', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RLED', pin1Hole: 'D22', pin2Hole: 'D30', params15Override: { nominalValue: 330 } },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'C30', pin2Hole: 'C32' },
      ],
      wires: [
        { fromHole: 'J10', toHole: 'T+10', color: 'red' },
        { fromHole: 'J11', toHole: 'T+11', color: 'red' },
        { fromHole: 'A6', toHole: 'B-6', color: 'black' },
        { fromHole: 'A7', toHole: 'B-7', color: 'black' },
        { fromHole: 'J20', toHole: 'T+20', color: 'red' },
        { fromHole: 'A26', toHole: 'B-26', color: 'black' },
        { fromHole: 'A10', toHole: 'A20', color: 'yellow' }, // ~S -> 1A
        { fromHole: 'A11', toHole: 'A24', color: 'orange' }, // ~R -> 2B
        { fromHole: 'A22', toHole: 'A23', color: 'green' },  // Q(1Y) -> 2A
        { fromHole: 'A25', toHole: 'A21', color: 'blue' },   // ~Q(2Y) -> 1B
        { fromHole: 'A32', toHole: 'B-32', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('dig-pcb-03-sr-latch-debounce', [
        checkBomCriterion(ctx, DIGITAL_EXTRA_LABS[2].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'dig03-q',
          catalogId: 'ic-74hc00',
          labelFa: 'حالت قفل‌شده لچ SR (Q=1Y=H و ~Q=2Y=L)',
          labelEn: 'Latched SR State (1Y=H, 2Y=L)',
          expectedPins: { '1Y': 'H', '2Y': 'L' },
          targetText: '1Y=H, 2Y=L',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'dig03-led',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز خروجی Q',
          labelEn: 'Q Output Green LED Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25%',
        }),
      ]),
  },

  // 4. 3-Bit Even Parity Generator -> Digital Studio Black-Box & PCB
  {
    id: 'dig-pcb-04-parity-generator-bbx',
    number: 15,
    track: 'logic',
    discipline: 'digital',
    subTrack: 'digital',
    targetBlackBoxStudio: 'digital',
    pcbFocused: true,
    difficulty: 'hard',
    schematicId: 'dig-pcb-04',
    titleFa: 'تسک ۱۵: مولد بیت توازن ۳بیتی (Even Parity) با 74HC86 ← PCB و بلک‌باکس',
    titleEn: 'Task 15: 3-Bit Even Parity Generator (74HC86) → PCB & Digital Black-Box',
    subtitleFa: 'تولید بیت تشخیص خطا $P = D_0 \\oplus D_1 \\oplus D_2$ برای انتقال داده دیجیتال و بسته‌بندی به استودیو سیستم دیجیتال',
    subtitleEn: 'Generate error-detection parity bit $P = D_0 \\oplus D_1 \\oplus D_2$ ready for PCB routing and Digital Studio Black-Box',
    theoryFa: 'مولد بیت توازن زوج (Even Parity) در گذرگاه‌های حافظه و پروتکل UART تعداد بیت‌های یک را چک می‌کند: با آبشار دو گیت XOR از آی‌سی 74HC86، برای ورودی فرد ($100_2$ یا $111_2$) خروجی $P=1$ می‌شود تا تعداد کل یک‌ها زوج بماند.',
    theoryEn: 'An even-parity generator cascades two 74HC86 XOR gates ($P = D_0 \\oplus D_1 \\oplus D_2$) to flag odd bit counts for UART and memory ECC buses.',
    stepsFa: [
      'آی‌سی 74HC86 را در ستون ۲۰ و دیپ‌سوئیچ DS-04 را در ستون ۱۰ قرار دهید.',
      'بیت‌های داده $D_0=1, D_1=0, D_2=0$ را با دو گیت XOR آبشاری ترکیب کنید.',
      'روشن شدن LED زرد بیت توازن $P=1$ را تأیید کرده و مدار را در PCB Studio و بلک‌باکس استودیو دیجیتال بررسی کنید.',
    ],
    stepsEn: [
      'Place 74HC86 at E20 and DIP-4 at E10 with $+5\\,\\mathrm{V}$ and GND rails.',
      'Cascade Gate 1 ($D_0 \\oplus D_1$) into Gate 2 ($\\oplus D_2$) with $D_0=1, D_1=0, D_2=0$.',
      'Confirm Parity Yellow LED ON ($P=1$), inspect in PCB Studio, and export to Digital Systems Studio.',
    ],
    expectedOutputFa: 'خروجی بیت توازن $P = 1$ (LED زرد روشن) و آماده تولید PCB دوطرفه و بلک‌باکس دیجیتال.',
    expectedOutputEn: 'Even parity bit $P = 1$ (Yellow LED ON), ready for 2-layer PCB & Digital Black-Box handoff.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه ۵ ولت', labelEn: 'MATRIX +5V PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴تایی DS-04', labelEn: '4-Pos DIP Switch', qty: 1 },
      { catalogId: 'ic-74hc86', labelFa: 'آی‌سی XOR 74HC86', labelEn: 'SN74HC86N Quad XOR', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت متال‌فیلم (۴ عدد)', labelEn: 'Pull-down & LED Resistors (4x)', qty: 4 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد بیت توازن P', labelEn: 'Yellow Parity LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2' },
      components: [
        { catalogId: 'sw-dip-4', designator: 'SW1', anchorHole: 'E10', iotConfig: { dipStates: [true, false, false, false] } }, // D0=10(1), D1=11(0), D2=12(0)
        { catalogId: 'ic-74hc86', designator: 'U1', anchorHole: 'E20' }, // 1A=20,1B=21,1Y=22, 2A=23,2B=24,2Y=25, GND=26, VCC=F20
        { catalogId: 'res-family-metal-025w', designator: 'RP1', pin1Hole: 'C10', pin2Hole: 'C6', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP2', pin1Hole: 'B11', pin2Hole: 'B7', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RP3', pin1Hole: 'D12', pin2Hole: 'D8', params15Override: { nominalValue: 10_000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RLED', pin1Hole: 'D25', pin2Hole: 'D30', params15Override: { nominalValue: 330 } },
        { catalogId: 'led-yellow', designator: 'D1', pin1Hole: 'C30', pin2Hole: 'C32' },
      ],
      wires: [
        { fromHole: 'J10', toHole: 'T+10', color: 'red' },
        { fromHole: 'J11', toHole: 'T+11', color: 'red' },
        { fromHole: 'J12', toHole: 'T+12', color: 'red' },
        { fromHole: 'A6', toHole: 'B-6', color: 'black' },
        { fromHole: 'A7', toHole: 'B-7', color: 'black' },
        { fromHole: 'A8', toHole: 'B-8', color: 'black' },
        { fromHole: 'J20', toHole: 'T+20', color: 'red' },
        { fromHole: 'A26', toHole: 'B-26', color: 'black' },
        { fromHole: 'A10', toHole: 'A20', color: 'yellow' },
        { fromHole: 'A11', toHole: 'A21', color: 'orange' },
        { fromHole: 'A22', toHole: 'A23', color: 'green' },
        { fromHole: 'A12', toHole: 'A24', color: 'blue' },
        { fromHole: 'A32', toHole: 'B-32', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('dig-pcb-04-parity-generator-bbx', [
        checkBomCriterion(ctx, DIGITAL_EXTRA_LABS[3].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'dig04-p',
          catalogId: 'ic-74hc86',
          labelFa: 'خروجی بیت توازن زوج (2Y = HIGH)',
          labelEn: 'Even Parity Output (74HC86 2Y = HIGH)',
          expectedPins: { '2Y': 'H' },
          targetText: '2Y = H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'dig04-led',
          catalogId: 'led-yellow',
          labelFa: 'روشن شدن LED زرد بیت توازن',
          labelEn: 'Parity Yellow LED Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25%',
        }),
      ]),
  },
];
