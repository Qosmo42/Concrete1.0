/**
 * CircuitLoft 2.0 — 40 Curated University-Grade Labs Across 4×10 Tracks (Phase 14)
 *
 * Tracks:
 *  - analog  (Labs #01–#10): Fundamentals, RC Filters, LM7805 Linear Supply, LDR/NTC Sensors,
 *                            Full-Wave Bridge Rectifier, CE BJT Amplifier, NE555 + IRFZ44N PWM Driver
 *  - modules (Labs #11–#20): Arduino Uno & ESP32 Embedded Systems (Blink, RGB Mixer, SG90 Servo,
 *                            DHT22 Weather OLED/LCD, PIR Alarm, Real 3D Raycast HC-SR04 Radar & Alarm,
 *                            Soil Auto-Irrigation w/ FA-130 Pump Motor, RFID Door Lock)
 *  - logic   (Labs #21–#30): Authentic CMOS 74HCxx & MSI Digital Systems (NOT/AND, NAND/NOR,
 *                            Half-Adder, BCD→7-Seg CD4511, 2-Bit XNOR Comparator, 74HC74 ÷2/÷4,
 *                            74HC90 BCD Counter, CD4026 Decade Counter, Mod-60 Stopwatch,
 *                            and Flagship #30 Dual-Breadboard 6-Digit Hardware Digital Clock HH:MM:SS!)
 *  - hybrid  (Labs #31–#40): Multi-Domain Engineering Capstones combining Linear Power, Analog
 *                            Sensors, Op-Amps, CMOS Logic Gates, Microcontrollers, Actuators & 3D Targets
 *
 * Removable Auto-Build Feature Flag:
 *  Flip `ENABLE_LAB_AUTO_BUILD` to `false` to cleanly hide/disable the Auto-Build button
 *  without touching any core lab definitions or verification logic.
 */

import {
  buildLabEvaluationResult,
  checkBomCriterion,
  checkComponentMetricCriterion,
  checkDmmCriterion,
  checkIcLogicCriterion,
  checkMotorCriterion,
  checkPinVoltageDiffCriterion,
  checkRgbLedCriterion,
  checkRigolCh1Criterion,
  checkSafetyCriterion,
  checkSevenSegCriterion,
  checkSourceCriterion,
} from './labVerifier';
import type { IotConfigMap } from '../types';
import type { ElectronicsSubTrackId, TargetStudioId } from '../subtracks';
import { BEN_EATER_CLOCK_BOM, buildBenEaterDigitalClockPreset } from './benEaterClockPreset';
import {
  ANALOG_EXTRA_LABS,
  buildAnalogTrackLabs,
  buildBioTrackLabs,
  buildEmbeddedTrackLabs,
  DIGITAL_EXTRA_LABS,
  POWER_EXTRA_LABS,
  TELECOM_LABS,
} from './tracks';
import type {
  EngineeringDiscipline,
  EngineeringDisciplineSpec,
  LabDefinition,
  LabPresetComponent,
  LabPresetWire,
  LabTrack,
} from './types';

/** Typed helper preventing TypeScript from widening heterogeneous iotConfig properties to `undefined` */
const iot = (c: IotConfigMap): IotConfigMap => c;

/** Master feature flag for the cleanly removable Auto-Build button & action */
export const ENABLE_LAB_AUTO_BUILD = true;

// =========================================================================
// DETERMINISTIC BREADBOARD WIRING HELPERS (ZERO PIN OVERLAP / RAIL <= 50)
// =========================================================================

/** Exact world X coordinate of an HC-SR04 seated at `I{anchorCol}` on a breadboard at `boardX` */
function hcsr04WorldX(anchorCol: number, boardX = 0): number {
  return Number((boardX + (anchorCol - 32 + 0.5) * 0.00254).toFixed(5));
}

/** Build a clean NE555 astable oscillator at `E{c}` occupying cols `[c-2 .. c+4]` */
function buildNe555Clock(opts: {
  icCol: number;
  rACatalog: string;
  rBCatalog: string;
  cCatalog: string;
  boardIdx?: number;
  railIdx: number;
  icDesignator?: string;
  rADesignator?: string;
  rBDesignator?: string;
  cDesignator?: string;
}): { components: LabPresetComponent[]; wires: LabPresetWire[] } {
  const c = opts.icCol;
  const b = opts.boardIdx;
  const r = opts.railIdx;
  return {
    components: [
      { catalogId: 'ic-ne555', designator: opts.icDesignator ?? 'U_CLK', boardIdx: b, anchorHole: `E${c}` },
      { catalogId: opts.rACatalog, designator: opts.rADesignator ?? 'RA', boardIdx: b, pin1Hole: `G${c - 2}`, pin2Hole: `G${c + 1}` },
      { catalogId: opts.rBCatalog, designator: opts.rBDesignator ?? 'RB', boardIdx: b, pin1Hole: `J${c + 1}`, pin2Hole: `J${c + 4}` },
      { catalogId: opts.cCatalog, designator: opts.cDesignator ?? 'CT', boardIdx: b, pin1Hole: `A${c + 1}`, pin2Hole: `A${c - 2}` },
    ],
    wires: [
      { fromHole: `T+${r}`, fromBoardIdx: b, toHole: `J${c}`, toBoardIdx: b, color: 'red' },
      { fromHole: `T+${r + 1}`, fromBoardIdx: b, toHole: `J${c - 2}`, toBoardIdx: b, color: 'red' },
      { fromHole: `T+${r + 2}`, fromBoardIdx: b, toHole: `A${c + 3}`, toBoardIdx: b, color: 'orange' },
      { fromHole: `B-${r}`, fromBoardIdx: b, toHole: `D${c}`, toBoardIdx: b, color: 'black' },
      { fromHole: `B-${r + 1}`, fromBoardIdx: b, toHole: `D${c - 2}`, toBoardIdx: b, color: 'black' },
      { fromHole: `G${c + 2}`, fromBoardIdx: b, toHole: `G${c + 4}`, toBoardIdx: b, color: 'yellow' },
      { fromHole: `H${c + 2}`, fromBoardIdx: b, toHole: `D${c + 1}`, toBoardIdx: b, color: 'green' },
    ],
  };
}

/** Wire a CD4511BE at `E{icCol}` directly to a 5161AS 7-segment display at `E{dispCol}` */
function wireCd4511ToDisp(
  icCol: number,
  dispCol: number,
  railIdx: number,
  options?: { boardIdx?: number; tieBlToVcc?: boolean }
): LabPresetWire[] {
  const b = options?.boardIdx;
  const tieBl = options?.tieBlToVcc ?? true;
  const wires: LabPresetWire[] = [
    { fromHole: `T+${railIdx}`, fromBoardIdx: b, toHole: `J${icCol}`, toBoardIdx: b, color: 'red' },
    { fromHole: `B-${railIdx}`, fromBoardIdx: b, toHole: `A${icCol + 7}`, toBoardIdx: b, color: 'black' },
    { fromHole: `T+${railIdx + 1}`, fromBoardIdx: b, toHole: `A${icCol + 2}`, toBoardIdx: b, color: 'red' },
    { fromHole: `B-${railIdx + 1}`, fromBoardIdx: b, toHole: `A${icCol + 4}`, toBoardIdx: b, color: 'black' },
    { fromHole: `B-${railIdx + 2}`, fromBoardIdx: b, toHole: `A${dispCol + 2}`, toBoardIdx: b, color: 'black' },
    { fromHole: `T-${railIdx + 2}`, fromBoardIdx: b, toHole: `J${dispCol + 2}`, toBoardIdx: b, color: 'black' },
    // Segments a..g (Phase 21: strictly outermost rows J & A = ±13.97 mm for +3.50 mm wide-open daylight outside 5161AS!)
    { fromHole: `G${icCol + 3}`, fromBoardIdx: b, toHole: `J${dispCol + 3}`, toBoardIdx: b, color: 'orange' },
    { fromHole: `G${icCol + 4}`, fromBoardIdx: b, toHole: `J${dispCol + 4}`, toBoardIdx: b, color: 'yellow' },
    { fromHole: `G${icCol + 5}`, fromBoardIdx: b, toHole: `A${dispCol + 3}`, toBoardIdx: b, color: 'green' },
    { fromHole: `G${icCol + 6}`, fromBoardIdx: b, toHole: `A${dispCol + 1}`, toBoardIdx: b, color: 'blue' },
    { fromHole: `G${icCol + 7}`, fromBoardIdx: b, toHole: `A${dispCol}`, toBoardIdx: b, color: 'purple' },
    { fromHole: `G${icCol + 1}`, fromBoardIdx: b, toHole: `J${dispCol + 1}`, toBoardIdx: b, color: 'white' },
    { fromHole: `G${icCol + 2}`, fromBoardIdx: b, toHole: `J${dispCol}`, toBoardIdx: b, color: 'grey' },
  ];
  if (tieBl) {
    wires.push({
      fromHole: `T+${railIdx + 2}`,
      fromBoardIdx: b,
      toHole: `A${icCol + 3}`,
      toBoardIdx: b,
      color: 'red',
    });
  }
  return wires;
}

/** Wire a CD4026BE counter/driver at `E{icCol}` directly to a 5161AS display at `E{dispCol}` */
function wireCd4026ToDisp(
  icCol: number,
  dispCol: number,
  railIdx: number,
  boardIdx?: number
): LabPresetWire[] {
  const b = boardIdx;
  return [
    { fromHole: `T+${railIdx}`, fromBoardIdx: b, toHole: `J${icCol}`, toBoardIdx: b, color: 'red' },
    { fromHole: `T+${railIdx + 1}`, fromBoardIdx: b, toHole: `A${icCol + 2}`, toBoardIdx: b, color: 'red' },
    { fromHole: `B-${railIdx}`, fromBoardIdx: b, toHole: `A${icCol + 1}`, toBoardIdx: b, color: 'black' },
    { fromHole: `B-${railIdx + 1}`, fromBoardIdx: b, toHole: `A${icCol + 7}`, toBoardIdx: b, color: 'black' },
    { fromHole: `B-${railIdx + 2}`, fromBoardIdx: b, toHole: `A${dispCol + 2}`, toBoardIdx: b, color: 'black' },
    { fromHole: `T-${railIdx + 2}`, fromBoardIdx: b, toHole: `J${dispCol + 2}`, toBoardIdx: b, color: 'black' },
    // Segments a..g (CD4026BE pinout: a=F+6, b=F+4, c=F+3, d=F+7, e=F+5, f=E+5, g=E+6; Phase 21: outermost rows J & A!)
    { fromHole: `G${icCol + 6}`, fromBoardIdx: b, toHole: `J${dispCol + 3}`, toBoardIdx: b, color: 'orange' },
    { fromHole: `G${icCol + 4}`, fromBoardIdx: b, toHole: `J${dispCol + 4}`, toBoardIdx: b, color: 'yellow' },
    { fromHole: `G${icCol + 3}`, fromBoardIdx: b, toHole: `A${dispCol + 3}`, toBoardIdx: b, color: 'green' },
    { fromHole: `G${icCol + 7}`, fromBoardIdx: b, toHole: `A${dispCol + 1}`, toBoardIdx: b, color: 'blue' },
    { fromHole: `G${icCol + 5}`, fromBoardIdx: b, toHole: `A${dispCol}`, toBoardIdx: b, color: 'purple' },
    { fromHole: `C${icCol + 5}`, fromBoardIdx: b, toHole: `J${dispCol + 1}`, toBoardIdx: b, color: 'white' },
    { fromHole: `C${icCol + 6}`, fromBoardIdx: b, toHole: `J${dispCol}`, toBoardIdx: b, color: 'grey' },
  ];
}

const ALL_DECIMAL_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Phase 20: 6 University Engineering Disciplines (3 active + 3 Coming Soon roadmap tracks) */
export const DISCIPLINE_SPECS: readonly EngineeringDisciplineSpec[] = [
  {
    id: 'electronics',
    titleFa: 'الکترونیک (آنالوگ و پایه)',
    titleEn: 'Electronics & Analog',
    subtitleFa: 'قانون اهم، فیلترهای RC، رگولاتورها، ترانزیستور BJT/MOSFET، آپ‌امپ و کنترل آنالوگ',
    subtitleEn: "Ohm's law, RC filters, linear supplies, BJT/MOSFET amps, op-amps & analog control",
    accentHex: '#38bdf8',
    iconKind: 'electronics',
  },
  {
    id: 'digital',
    titleFa: 'الکترونیک دیجیتال و مدارهای منطقی',
    titleEn: 'Digital Logic & Systems',
    subtitleFa: 'گیت‌های 74HCxx، فلیپ‌فلاپ، شمارنده BCD، دیکدر سون‌سگمنت و ساعت دیجیتال ۶ رقمی',
    subtitleEn: '74HCxx CMOS gates, flip-flops, BCD counters, 7-seg decoders & 6-digit hardware clock',
    accentHex: '#a78bfa',
    iconKind: 'digital',
  },
  {
    id: 'embedded',
    titleFa: 'سیستم‌های نهفته، میکروکنترلر و IoT',
    titleEn: 'Embedded Systems & IoT',
    subtitleFa: 'آردوینو Uno و ESP32، برنامه‌نویسی C++، رادار اولتراسونیک، OLED/LCD، RFID و اتوماسیون',
    subtitleEn: 'Arduino Uno & ESP32 C++ firmware, 3D raycast sonar, OLED/LCD, RFID & smart automation',
    accentHex: '#34d399',
    iconKind: 'embedded',
  },
  {
    id: 'telecom',
    titleFa: 'مخابرات و RF',
    titleEn: 'Telecommunications & RF',
    subtitleFa: 'مدولاسیون AM/FM، فیلترهای میان‌گذر RLC، نوسان‌سازهای RF و میکسر سیگنال',
    subtitleEn: 'AM/FM modulation, active RLC bandpass filters, RF oscillators & signal mixers',
    accentHex: '#f59e0b',
    iconKind: 'telecom',
    comingSoon: true,
    comingSoonNoteFa: 'آزمایش‌های تخصصی مخابرات آنالوگ، مدولاسیون AM/FM و مدارهای RF به‌زودی اضافه می‌شوند.',
    comingSoonNoteEn: 'RF oscillators, AM/FM modulation & active filter labs are coming in the next release.',
  },
  {
    id: 'power',
    titleFa: 'الکترونیک قدرت و کنترل',
    titleEn: 'Power Electronics & Control',
    subtitleFa: 'مبدل‌های سوییچینگ Buck/Boost، درایور پل H، اینورتر PWM و کنترلر PID حلقه بسته',
    subtitleEn: 'Buck/Boost SMPS converters, H-Bridge motor drivers, PWM inverters & closed-loop PID',
    accentHex: '#fb7185',
    iconKind: 'power',
    comingSoon: true,
    comingSoonNoteFa: 'آزمایش‌های مبدل‌های Buck/Boost، پل H و کنترل حلقه بسته PID به‌زودی منتشر می‌شوند.',
    comingSoonNoteEn: 'Buck/Boost SMPS, H-Bridge inverters & PID closed-loop control labs are coming soon.',
  },
  {
    id: 'bioelectronics',
    titleFa: 'مهندسی پزشکی و بیوالکترونیک',
    titleEn: 'Bioelectronics & Medical',
    subtitleFa: 'تقویت‌کننده ابزاردقیق ECG/EMG با INA128، فیلتر حذف ۵۰ هرتز و پالس‌اکسیمتر نوری',
    subtitleEn: 'ECG/EMG instrumentation amps (INA128), 50/60 Hz notch filters & optical pulse oximetry',
    accentHex: '#2dd4bf',
    iconKind: 'bioelectronics',
    comingSoon: true,
    comingSoonNoteFa: 'آزمایش‌های ثبت سیگنال قلبی ECG، فیلتر ناچ ۵۰ هرتز و ابزاردقیق پزشکی به‌زودی اضافه می‌شوند.',
    comingSoonNoteEn: 'ECG/EMG front-ends, 50 Hz notch filters & biomedical sensor labs are coming soon.',
  },
];

type RawLabDefinition = Omit<LabDefinition, 'discipline' | 'subTrack'> & {
  discipline?: EngineeringDiscipline;
  subTrack?: ElectronicsSubTrackId;
};

const RAW_UNIVERSITY_LABS: RawLabDefinition[] = [
  // =========================================================================
  // TRACK 1: ANALOG & POWER ELECTRONICS (LABS #01–#10)
  // =========================================================================
  {
    id: 'lab-01-ohms-law',
    number: 1,
    track: 'analog',
    difficulty: 'easy',
    schematicId: 'lab-01',
    titleFa: 'آزمایش ۱: قانون اهم و تلفات توان',
    titleEn: "Lab 1: Ohm's Law & Power Dissipation",
    subtitleFa: 'تأیید رابطه $V = I \\cdot R$ و توان $P = \\frac{V^2}{R}$ با منبع ۵ ولت و مقاومت ۱ کیلواهم',
    subtitleEn: 'Verify $V = I \\cdot R$ and $P = \\frac{V^2}{R}$ using a 5 V DC supply, 1 kΩ resistor & DMM',
    theoryFa:
      'قانون اهم رابطه خطی بین ولتاژ ($V$)، جریان ($I$) و مقاومت ($R$) را بیان می‌کند: $I = \\frac{V}{R}$. با اعمال ولتاژ $5\\,\\mathrm{V}$ دو سر مقاومت $1\\,\\mathrm{k\\Omega}$، جریان عبوری حدود $5.0\\,\\mathrm{mA}$ و توان تلف‌شده $P = \\frac{V^2}{R} = 25\\,\\mathrm{mW}$ است که کاملاً در محدوده ایمن مقاومت $0.25\\,\\mathrm{W}$ قرار دارد.',
    theoryEn:
      "Ohm's Law defines the linear relation $I = \\frac{V}{R}$. Applying $5.0\\,\\mathrm{V}$ across a $1\\,\\mathrm{k\\Omega}$ axial resistor draws $\\approx 5.0\\,\\mathrm{mA}$ and dissipates $P = \\frac{V^2}{R} = 25\\,\\mathrm{mW}$, safely below a 1/4W resistor's thermal rating.",
    stepsFa: [
      'بردبورد MB-102، منبع تغذیه MATRIX و مولتی‌متر ROLLS MU118 را روی میز کار قرار دهید.',
      'مقاومت $1\\,\\mathrm{k\\Omega}$ (R1) را بین دو ستون مستقل E15 و E20 نصب کنید.',
      'خروجی CH1 منبع تغذیه را روی $5.0\\,\\mathrm{V}$ تنظیم کرده و ریل T+ را به A15 و B− را به A20 ببندید.',
      'پراب‌های مولتی‌متر (DCV) را به C15 و C20 وصل کرده و ولتاژ $5.0\\,\\mathrm{V}$ و جریان $5.0\\,\\mathrm{mA}$ را تأیید کنید.',
    ],
    stepsEn: [
      'Place an MB-102 breadboard, MATRIX DC PSU, and ROLLS MU118 DMM on the workbench.',
      'Insert a 1 kΩ resistor (R1) across distinct columns E15 to E20.',
      'Set PSU CH1 to 5.0 V and jumper T+ to A15 and B− to A20.',
      'Connect DMM probes (DCV) to C15 and C20 to verify ~5.0 V and ~5.0 mA.',
    ],
    expectedOutputFa: 'قرائت ولتاژ $5.0\\,\\mathrm{V}$ روی مولتی‌متر، جریان $5.0\\,\\mathrm{mA}$ و توان تلف‌شده $25\\,\\mathrm{mW}$ بدون خطای حرارتی.',
    expectedOutputEn: '~5.0 V on the ROLLS DMM, ~5.0 mA through R1, and 25 mW safe dissipation.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال ROLLS MU118', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم (RES-1K)', labelEn: '1 kΩ Resistor (RES-1K)', qty: 1, requiredValueHint: '1 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'C15', blackHole: 'C20' },
      components: [{ catalogId: 'res-1k', designator: 'R1', pin1Hole: 'E15', pin2Hole: 'E20' }],
      wires: [
        { fromHole: 'T+12', toHole: 'A15', color: 'red' },
        { fromHole: 'B-16', toHole: 'A20', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkComponentMetricCriterion(ctx, {
          id: 'r1-v',
          catalogId: 'res-1k',
          labelFa: 'ولتاژ دو سر مقاومت R1 (≈ 5 V)',
          labelEn: 'Voltage across R1 (≈ 5 V)',
          metric: 'voltageAbs',
          min: 4.2,
          max: 5.8,
          unit: 'V',
          targetText: '4.2–5.8 V',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'r1-i',
          catalogId: 'res-1k',
          labelFa: 'جریان مقاومت R1 (≈ 5 mA)',
          labelEn: 'Current through R1 (≈ 5 mA)',
          metric: 'currentAbs',
          min: 0.0038,
          max: 0.0062,
          unit: 'A',
          targetText: '3.8–6.2 mA',
        }),
        checkDmmCriterion(ctx, {
          id: 'dmm-v',
          labelFa: 'قرائت ولتاژ DCV روی مولتی‌متر',
          labelEn: 'ROLLS MU118 DCV Reading (≈ 5 V)',
          minAbs: 4.2,
          maxAbs: 5.8,
          targetText: '4.2–5.8 V',
        }),
      ]);
    },
  },

  {
    id: 'lab-02-led-driver',
    number: 2,
    track: 'analog',
    difficulty: 'easy',
    schematicId: 'lab-02',
    titleFa: 'آزمایش ۲: مدار محدودکننده جریان LED',
    titleEn: 'Lab 2: LED Current-Limiting Driver',
    subtitleFa: 'راه‌اندازی ایمن LED قرمز با مقاومت سری $330\\,\\Omega$ در تغذیه $5\\,\\mathrm{V}$',
    subtitleEn: 'Safely drive a Red 5mm LED from 5 V using a $330\\,\\Omega$ current-limiting resistor',
    theoryFa:
      'دیود نورانی (LED) مشخصه نمایی غیرخطی دارد و افت ولتاژ مستقیم LED قرمز حدود $V_f \\approx 1.9\\,\\mathrm{V}$ است. مقاومت سری $R_s = 330\\,\\Omega$ جریان مدار را طبق رابطه $I = \\frac{V_s - V_f}{R_s} = \\frac{5 - 1.9}{330} \\approx 9.4\\,\\mathrm{mA}$ محدود کرده و از سوختن دیود جلوگیری می‌کند.',
    theoryEn:
      'An LED exhibits a steep exponential I–V curve with $V_f \\approx 1.9\\,\\mathrm{V}$ (Red). A $330\\,\\Omega$ series resistor limits forward current safely to $I = \\frac{V_s - V_f}{R_s} = \\frac{5 - 1.9}{330} \\approx 9.4\\,\\mathrm{mA}$.',
    stepsFa: [
      'مقاومت $330\\,\\Omega$ (R1) را بین ستون ۱۴ و ۱۹ (E14 تا E19) قرار دهید.',
      'LED قرمز (D1) را با آند در D19 و کاتد در D22 نصب کنید.',
      'منبع تغذیه ۵ ولت را از T+ به A14 و از B− به A22 متصل کرده و خروجی را روشن کنید.',
      'روشنایی یکنواخت LED و جریان ایمن ~9.4 mA را بررسی نمایید.',
    ],
    stepsEn: [
      'Insert a 330 Ω resistor (R1) from E14 to E19.',
      'Place a Red LED (D1) with Anode (+) at D19 and Cathode (−) at D22.',
      'Wire 5.0 V PSU from T+ to A14 and B− to A22, then enable output.',
      'Confirm steady red LED emission at ~9.4 mA with zero thermal stress.',
    ],
    expectedOutputFa: 'روشنایی واضح LED قرمز با جریان ایمن $8\\text{–}12\\,\\mathrm{mA}$ و افت ولتاژ $V_f \\approx 1.9\\,\\mathrm{V}$.',
    expectedOutputEn: 'Steady Red LED glow at ~8–12 mA with $V_f \\approx 1.9\\,\\mathrm{V}$ and zero burnout.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (RES-330)', labelEn: '330 Ω Resistor (RES-330)', qty: 1, requiredValueHint: '330 Ω' },
      { catalogId: 'led-red', labelFa: 'ال‌ای‌دی قرمز ۵ میلی‌متری', labelEn: '5mm Red LED (LED-RED)', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E14', pin2Hole: 'E19' },
        { catalogId: 'led-red', designator: 'D1', pin1Hole: 'D19', pin2Hole: 'D22' },
      ],
      wires: [
        { fromHole: 'T+11', toHole: 'A14', color: 'red' },
        { fromHole: 'B-18', toHole: 'A22', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkComponentMetricCriterion(ctx, {
          id: 'led-glow',
          catalogId: 'led-red',
          labelFa: 'روشن بودن LED قرمز',
          labelEn: 'Red LED Illuminated',
          metric: 'ledBrightness',
          min: 0.2,
          unit: '%',
          targetText: '≥ 20% glow',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'led-i',
          catalogId: 'led-red',
          labelFa: 'جریان ایمن LED (4–22 mA)',
          labelEn: 'Safe LED Current (4–22 mA)',
          metric: 'currentAbs',
          min: 0.004,
          max: 0.022,
          unit: 'A',
          targetText: '4–22 mA',
        }),
      ]);
    },
  },

  {
    id: 'lab-03-voltage-divider',
    number: 3,
    track: 'analog',
    difficulty: 'easy',
    schematicId: 'lab-03',
    titleFa: 'آزمایش ۳: مقسم ولتاژ مقاومتی',
    titleEn: 'Lab 3: Resistive Voltage Divider',
    subtitleFa: 'تقسیم ولتاژ $10\\,\\mathrm{V}$ به $5.0\\,\\mathrm{V}$ با دو مقاومت سری $1\\,\\mathrm{k\\Omega}$ و مولتی‌متر',
    subtitleEn: 'Divide $10\\,\\mathrm{V}$ DC down to $\\approx 5.0\\,\\mathrm{V}$ using matched $1\\,\\mathrm{k\\Omega}$ resistors & DMM',
    theoryFa:
      'در یک مقسم ولتاژ سری بدون بار، ولتاژ گره میانی برابر است با $V_{\\mathrm{out}} = V_{\\mathrm{in}} \\cdot \\frac{R_2}{R_1 + R_2}$. با انتخاب $R_1 = R_2 = 1\\,\\mathrm{k\\Omega}$ و $V_{\\mathrm{in}} = 10\\,\\mathrm{V}$، ولتاژ گره خروجی دقیقاً حدود $5.0\\,\\mathrm{V}$ (با در نظر گرفتن تلرانس ساخت مقاومت‌ها) خواهد بود.',
    theoryEn:
      'An unloaded resistive voltage divider scales input voltage via $V_{\\mathrm{out}} = V_{\\mathrm{in}} \\cdot \\frac{R_2}{R_1 + R_2}$. With $R_1 = R_2 = 1\\,\\mathrm{k\\Omega}$ and $V_{\\mathrm{in}} = 10\\,\\mathrm{V}$, the midpoint sits at $\\approx 5.0\\,\\mathrm{V}$.',
    stepsFa: [
      'دو مقاومت $1\\,\\mathrm{k\\Omega}$ (R1 و R2) را به صورت سری با گره مشترک ستون ۲۰ نصب کنید (E14–E20 و D20–D26).',
      'منبع تغذیه DC را روی $10.0\\,\\mathrm{V}$ تنظیم کرده و T+ را به A14 و B− را به A26 وصل کنید.',
      'مولتی‌متر ROLLS MU118 را در حالت DCV بین گره میانی C20 و زمین B− قرار دهید.',
      'قرائت حدود $5.0\\,\\mathrm{V}$ روی صفحه نمایشگر DMM را تأیید کنید.',
    ],
    stepsEn: [
      'Wire two 1 kΩ resistors (R1, R2) in series sharing column 20 (E14–E20 and D20–D26).',
      'Set PSU CH1 to 10.0 V and jumper T+ to A14 and B− to A26.',
      'Attach ROLLS MU118 DMM (DCV mode) between midpoint C20 and GND (B−).',
      'Verify ~5.0 V on the DMM LCD and ~5.0 mA series current.',
    ],
    expectedOutputFa: 'ولتاژ گره میانی حدود $5.0\\,\\mathrm{V}$ روی مولتی‌متر و جریان سری حدود $5.0\\,\\mathrm{mA}$.',
    expectedOutputEn: '~5.0 V midpoint voltage on the DMM and ~5.0 mA series divider current.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال ROLLS MU118', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم (۲ عدد)', labelEn: '1 kΩ Resistor (×2)', qty: 2, requiredValueHint: '2× 1 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 10.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'C20', blackHole: 'B-16' },
      components: [
        { catalogId: 'res-1k', designator: 'R1', pin1Hole: 'E14', pin2Hole: 'E20' },
        { catalogId: 'res-1k', designator: 'R2', pin1Hole: 'D20', pin2Hole: 'D26' },
      ],
      wires: [
        { fromHole: 'T+11', toHole: 'A14', color: 'red' },
        { fromHole: 'B-21', toHole: 'A26', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkComponentMetricCriterion(ctx, {
          id: 'div-v',
          catalogId: 'res-1k',
          labelFa: 'ولتاژ تقسیم‌شده روی مقاومت (≈ 5 V)',
          labelEn: 'Divided Resistor Voltage (≈ 5 V)',
          metric: 'voltageAbs',
          min: 4.2,
          max: 5.8,
          unit: 'V',
          targetText: '4.2–5.8 V',
        }),
        checkDmmCriterion(ctx, {
          id: 'div-dmm',
          labelFa: 'قرائت ۵ ولت روی مولتی‌متر DMM',
          labelEn: 'DMM Midpoint Reading (≈ 5 V)',
          minAbs: 4.2,
          maxAbs: 5.8,
          targetText: '4.2–5.8 V',
        }),
      ]);
    },
  },

  {
    id: 'lab-04-rc-lowpass',
    number: 4,
    track: 'analog',
    difficulty: 'medium',
    schematicId: 'lab-04',
    titleFa: 'آزمایش ۴: فیلتر پایین‌گذر RC مرتبه اول',
    titleEn: 'Lab 4: 1st-Order RC Low-Pass Filter',
    subtitleFa: 'تحلیل پاسخ فرکانسی و شیفت فاز در $f_c = \\frac{1}{2\\pi R C} \\approx 1.59\\,\\mathrm{kHz}$ با RIGOL دوکاناله',
    subtitleEn: 'Measure attenuation & phase lag of $R = 1\\,\\mathrm{k\\Omega}, C = 100\\,\\mathrm{nF}$ ($f_c = 1.59\\,\\mathrm{kHz}$) on RIGOL CH1/CH2',
    theoryFa:
      'فیلتر پایین‌گذر RC سیگنال‌های زیر فرکانس قطع $f_c = \\frac{1}{2\\pi R C} \\approx 1.59\\,\\mathrm{kHz}$ را عبور داده و فرکانس‌های بالاتر را با شیب $-20\\,\\mathrm{dB/dec}$ تضعیف می‌کند. در تحریک $5\\,\\mathrm{V_{rms}}$ با فرکانس $1\\,\\mathrm{kHz}$، بهره دامنه $|H(j\\omega)| = \\frac{1}{\\sqrt{1 + (f/f_c)^2}} \\approx 0.85$ بوده و روی کانال ۱ اسیلوسکوپ حدود $11.9\\,\\mathrm{V_{pp}}$ مشاهده می‌شود.',
    theoryEn:
      'A first-order RC low-pass filter passes frequencies below $f_c = \\frac{1}{2\\pi R C} \\approx 1.59\\,\\mathrm{kHz}$ and rolls off at $-20\\,\\mathrm{dB/dec}$. Driven at $5\\,\\mathrm{V_{rms}}$ / $1\\,\\mathrm{kHz}$, the output magnitude is $|H(j\\omega)| = \\frac{1}{\\sqrt{1 + (f/f_c)^2}} \\approx 0.85$ ($\\approx 11.9\\,\\mathrm{V_{pp}}$) with a $-32^\\circ$ phase lag relative to CH2.',
    stepsFa: [
      'مقاومت $1\\,\\mathrm{k\\Omega}$ (E14 تا E20) و خازن سرامیکی $100\\,\\mathrm{nF}$ (D20 تا D25) را به صورت سری نصب کنید.',
      'منبع متناوب APS-500X را روی $5.0\\,\\mathrm{V_{rms}}$ و $1000\\,\\mathrm{Hz}$ به A14 و زمین B− ببندید و A25 را زمین کنید.',
      'پراب CH1 اسیلوسکوپ RIGOL را به گره خروجی خازن (C20) و CH2 را به ورودی (C14) وصل کنید.',
      'تضعیف دامنه و تأخیر فاز بین دو موج را روی صفحه RIGOL مشاهده کنید.',
    ],
    stepsEn: [
      'Wire RES-1K (E14–E20) and CAP-CER-100N (D20–D25) in series, grounding A25 to B−.',
      'Configure APS-500X to 5.0 Vrms / 1000 Hz sine across A14 and B−.',
      'Connect RIGOL CH1 to filtered output C20 and CH2 to input C14.',
      'Inspect the attenuated 1 kHz output (~11.9 Vpp) and phase shift on RIGOL.',
    ],
    expectedOutputFa: 'موج سینوسی فیلترشده $1\\,\\mathrm{kHz}$ با دامنه حدود $10\\text{–}12.5\\,\\mathrm{V_{pp}}$ روی CH1 در مقایسه با ورودی $14.1\\,\\mathrm{V_{pp}}$ روی CH2.',
    expectedOutputEn: 'Filtered 1 kHz sine wave (~10–12.5 Vpp) on CH1 lagging the 14.1 Vpp input on CH2.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع متناوب AC (APS-500X)', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم (RES-1K)', labelEn: '1 kΩ Resistor (RES-1K)', qty: 1 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن سرامیکی ۱۰۰ نانوفاراد', labelEn: '100 nF Ceramic Cap', qty: 1 },
    ],
    buildPreset: () => ({
      useAc: { vrms: 5.0, freqHz: 1000, waveform: 'sine', hotHole: 'A14', neutralHole: 'B-2', outputEnabled: true },
      useRigol: {
        ch1Hole: 'C20',
        ch1VScale: 5,
        ch2Hole: 'C14',
        ch2VScale: 5,
        timeScaleUs: 250,
        trigLevel: 0,
        selectedMeasurements: ['vpp', 'vrms', 'freq', 'vmax', 'vmin'],
      },
      components: [
        { catalogId: 'res-1k', designator: 'R1', pin1Hole: 'E14', pin2Hole: 'E20' },
        { catalogId: 'cap-cer-100n', designator: 'C1', pin1Hole: 'D20', pin2Hole: 'D25' },
      ],
      wires: [{ fromHole: 'B-20', toHole: 'A25', color: 'black' }],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'ac'),
        checkRigolCh1Criterion(ctx, {
          id: 'lpf-wave',
          labelFa: 'موج خروجی فیلتر پایین‌گذر روی RIGOL CH1',
          labelEn: 'Filtered Low-Pass Output on RIGOL CH1',
          targetText: 'Vpp 6–13.6 V · f ≈ 1 kHz',
          minVpp: 6.0,
          maxVpp: 13.6,
          minFreqHz: 700,
          maxFreqHz: 1300,
        }),
      ]);
    },
  },

  {
    id: 'lab-05-lm7805-regulator',
    number: 5,
    track: 'analog',
    difficulty: 'medium',
    schematicId: 'lab-05',
    titleFa: 'آزمایش ۵: منبع تغذیه خطی تثبیت‌شده +۵ ولت (LM7805)',
    titleEn: 'Lab 5: LM7805 Linear +5V Regulated Power Supply',
    subtitleFa: 'تبدیل باتری کتابی $9\\,\\mathrm{V}$ به خروجی پایدار $+5.0\\,\\mathrm{V}$ با رگولاتور TO-220 و خازن دکوپلاژ',
    subtitleEn: 'Regulate a 6F22 9 V battery down to a rock-steady $+5.0\\,\\mathrm{V}$ rail using LM7805CT & DMM',
    theoryFa:
      'رگولاتور خطی سه‌پایه LM7805CT با ولتاژ افت داخلی $V_{\\mathrm{do}} \\approx 2.0\\,\\mathrm{V}$، هر ولتاژ ورودی بین $7\\,\\mathrm{V}$ تا $35\\,\\mathrm{V}$ (مانند باتری $9\\,\\mathrm{V}$ مدل 6F22) را به یک خروجی تثبیت‌شده $V_{\\mathrm{out}} = 5.0\\,\\mathrm{V}$ تبدیل می‌کند. توان تلف‌شده در رگولاتور برابر $P_D = (V_{\\mathrm{in}} - V_{\\mathrm{out}}) \\cdot I_L$ است و خازن $100\\,\\mathrm{nF}$ پایداری حلقه داخلی را تضمین می‌کند.',
    theoryEn:
      'The 3-terminal LM7805CT linear regulator (pinout IN–GND–OUT, $V_{\\mathrm{do}} \\approx 2.0\\,\\mathrm{V}$) steps an unregulated $9\\,\\mathrm{V}$ 6F22 battery down to a steady $V_{\\mathrm{out}} = 5.0\\,\\mathrm{V}$ rail across the $1\\,\\mathrm{k\\Omega}$ load, with $P_D = (V_{\\mathrm{in}} - V_{\\mathrm{out}}) \\cdot I_L$ and a $100\\,\\mathrm{nF}$ output bypass capacitor.',
    stepsFa: [
      'باتری ۹ ولت 6F22 را کنار بردبورد بگذارید و قطب (+) آن را به ورودی IN رگولاتور LM7805 (ستون ۱۹) و (−) را به ریل زمین B− متصل کنید.',
      'رگولاتور LM7805CT را در E20 نصب کنید (IN=E19، GND=E20، OUT=E21) و پایه GND را به B− ببندید.',
      'خازن دکوپلاژ $100\\,\\mathrm{nF}$ و مقاومت بار $1\\,\\mathrm{k\\Omega}$ را به صورت موازی بین پایه OUT (ستون ۲۱) و زمین B− وصل کنید.',
      'ولتاژ خروجی تثبیت‌شده $+5.0\\,\\mathrm{V}$ را با مولتی‌متر ROLLS MU118 اندازه‌گیری و تأیید کنید.',
    ],
    stepsEn: [
      'Place the 6F22 9 V battery beside the breadboard; wire (+) to LM7805 IN (col 19) and (−) to GND rail B−.',
      'Insert LM7805CT at E20 (IN=E19, GND=E20, OUT=E21) and tie GND (A20) to B−.',
      'Wire 100 nF decoupling cap (D21–D25) and 1 kΩ load resistor (C21–C28) from OUT to GND.',
      'Probe regulated OUT (A21) against B− with ROLLS MU118 (DCV) to verify ~5.00 V.',
    ],
    expectedOutputFa: 'ولتاژ خروجی تثبیت‌شده حدود $5.0\\,\\mathrm{V}$ روی مولتی‌متر و دو سر بار $1\\,\\mathrm{k\\Omega}$ با جریان $5\\,\\mathrm{mA}$.',
    expectedOutputEn: 'Regulated ~5.0 V output measured on ROLLS MU118 across the 1 kΩ load (~5 mA).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'battery-9v-6f22', labelFa: 'باتری کتابی ۹ ولت 6F22', labelEn: '6F22 9V Alkaline Battery', qty: 1 },
      { catalogId: 'reg-lm7805', labelFa: 'رگولاتور ولتاژ +۵ ولت LM7805CT', labelEn: 'LM7805CT +5V Regulator', qty: 1 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن دکوپلاژ ۱۰۰ نانوفاراد', labelEn: '100 nF Bypass Capacitor', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت بار ۱ کیلواهم', labelEn: '1 kΩ Load Resistor', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال ROLLS MU118', labelEn: 'ROLLS MU118 DMM', qty: 1 },
    ],
    buildPreset: () => ({
      useDmm: { mode: 'DCV', redHole: 'A21', blackHole: 'B-21' },
      components: [
        { catalogId: 'battery-9v-6f22', designator: 'BAT1', benchPos: [-0.14, 0.05] },
        { catalogId: 'reg-lm7805', designator: 'VR1', anchorHole: 'E20' },
        { catalogId: 'cap-cer-100n', designator: 'C1', pin1Hole: 'C21', pin2Hole: 'C25' },
        { catalogId: 'res-1k', designator: 'R1', pin1Hole: 'B21', pin2Hole: 'B28' },
      ],
      wires: [
        { fromCompPin: ['BAT1', '+'], toHole: 'A19', color: 'red' },
        { fromCompPin: ['BAT1', '-'], toHole: 'B-4', color: 'black' },
        { fromHole: 'A20', toHole: 'B-16', color: 'black' },
        { fromHole: 'E25', toHole: 'B-20', color: 'black' },
        { fromHole: 'A28', toHole: 'B-24', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu-or-battery'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'reg-5v-out',
          catalogId: 'reg-lm7805',
          posPinId: 'OUT',
          negPinId: 'GND',
          labelFa: 'ولتاژ خروجی تثبیت‌شده LM7805 (≈ 5.0 V)',
          labelEn: 'LM7805 Regulated Output Voltage (≈ 5.0 V)',
          minV: 4.6,
          maxV: 5.4,
          targetText: '4.6–5.4 V',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'load-r1-v',
          catalogId: 'res-1k',
          labelFa: 'ولتاژ دو سر مقاومت بار R1 (≈ 5 V)',
          labelEn: 'Regulated Voltage Across Load R1 (≈ 5 V)',
          metric: 'voltageAbs',
          min: 4.5,
          max: 5.5,
          unit: 'V',
          targetText: '4.5–5.5 V',
        }),
        checkDmmCriterion(ctx, {
          id: 'dmm-5v',
          labelFa: 'قرائت ~۵.۰ ولت روی مولتی‌متر',
          labelEn: 'ROLLS MU118 DMM Reading (≈ 5.0 V)',
          minAbs: 4.5,
          maxAbs: 5.5,
          targetText: '4.5–5.5 V',
        }),
      ]);
    },
  },

  {
    id: 'lab-06-ldr-photocell',
    number: 6,
    track: 'analog',
    difficulty: 'medium',
    schematicId: 'lab-06',
    titleFa: 'آزمایش ۶: فتوسل چراغ شب خودکار با LDR و BJT',
    titleEn: 'Lab 6: LDR GL5528 Automatic Night-Light Photocell',
    subtitleFa: 'کلیدزنی خودکار LED زرد در تاریکی ($10\\,\\mathrm{lux}$) با مقسم نوری GL5528 و ترانزیستور 2N2222A',
    subtitleEn: 'Automatically turn on a Yellow LED in darkness ($10\\,\\mathrm{lux}$) via GL5528 LDR & 2N2222A BJT',
    theoryFa:
      'مقاومت فتورزیستور CdS مدل GL5528 با کاهش نور به‌شدت افزایش می‌یابد: $R_{\\mathrm{LDR}}(E) \\approx R_{10}\\left(\\frac{10}{E}\\right)^{\\gamma}$. در روشنایی زیاد ($E = 1000\\,\\mathrm{lux}$)، مقاومت $R_{\\mathrm{LDR}} \\approx 400\\,\\Omega$ ولتاژ بیس را زیر $0.6\\,\\mathrm{V}$ نگه داشته و LED خاموش می‌ماند؛ در تاریکی ($E = 10\\,\\mathrm{lux}$)، $R_{\\mathrm{LDR}} \\approx 10\\,\\mathrm{k\\Omega}$ شده و جریان بیس $I_B$ ترانزیستور 2N2222A را به اشباع برده و چراغ شب روشن می‌شود.',
    theoryEn:
      'The GL5528 CdS photoresistor obeys $R_{\\mathrm{LDR}}(E) \\approx R_{10}\\left(\\frac{10}{E}\\right)^{\\gamma}$. In bright daylight ($1000\\,\\mathrm{lux}$, $R \\approx 400\\,\\Omega$) the BJT base stays below $0.6\\,\\mathrm{V}$ (OFF); in darkness ($10\\,\\mathrm{lux}$, $R \\approx 10\\,\\mathrm{k\\Omega}$) sufficient base current saturates Q1 (2N2222A) and illuminates the Yellow night-light LED.',
    stepsFa: [
      'ترانزیستور 2N2222A (E-B-C) را در E24 قرار داده و امیتر (A23) را به زمین B− وصل کنید.',
      'مقاومت بایاس $10\\,\\mathrm{k\\Omega}$ را از +۶ ولت (D18) به بیس (D24) و سنسور نوری LDR GL5528 (نور ۱۰ لوکس) را از بیس (C24) به زمین (C19) ببندید.',
      'مقاومت $330\\,\\Omega$ و LED زرد را از +۶ ولت به کلکتور (C25) متصل کنید.',
      'منبع تغذیه ۶ ولت را روشن کرده و سپس اسلایدر نور LDR را در Inspector تغییر دهید تا روشن/خاموش شدن خودکار چراغ را ببینید.',
    ],
    stepsEn: [
      'Place 2N2222A (E-B-C) at E24 and tie Emitter (A23) to GND (B−).',
      'Wire 10 kΩ bias resistor from +6 V (D18) to Base (D24) and GL5528 LDR (10 lux) from Base (C24) to GND (C19).',
      'Connect 330 Ω resistor and Yellow LED in series from +6 V into Collector (C25).',
      'Enable PSU at 6.0 V, then sweep the LDR Lux slider in Inspector to test automatic dusk-to-dawn switching!',
    ],
    expectedOutputFa: 'در تاریکی ($10\\,\\mathrm{lux}$)، ترانزیستور 2N2222A به اشباع رفته و LED زرد با جریان حدود $11\\,\\mathrm{mA}$ روشن می‌شود.',
    expectedOutputEn: 'In darkness (10 lux), Q1 saturates and drives the Yellow LED brightly at ~11 mA.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sensor-ldr-gl5528', labelFa: 'سنسور نور LDR مدل GL5528', labelEn: 'GL5528 CdS Photoresistor (LDR)', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت بایاس ۱۰ کیلواهم', labelEn: '10 kΩ Divider Resistor', qty: 1 },
      { catalogId: 'bjt-2n2222a', labelFa: 'ترانزیستور 2N2222A NPN', labelEn: '2N2222A NPN BJT', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت کلکتور ۳۳۰ اهم', labelEn: '330 Ω Collector Resistor', qty: 1 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد ۵ میلی‌متری', labelEn: '5mm Yellow LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 6.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'bjt-2n2222a', designator: 'Q1', anchorHole: 'E24' },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'D18', pin2Hole: 'D24' },
        {
          catalogId: 'sensor-ldr-gl5528',
          designator: 'LDR1',
          pin1Hole: 'B24',
          pin2Hole: 'B19',
          iotConfig: iot({ lightLux: 10 }),
          params15Override: { lightLux: 10 },
        },
        { catalogId: 'res-330', designator: 'R2', pin1Hole: 'D34', pin2Hole: 'D29' },
        { catalogId: 'led-yellow', designator: 'D1', pin1Hole: 'C29', pin2Hole: 'C25' },
      ],
      wires: [
        { fromHole: 'T+14', toHole: 'A18', color: 'red' },
        { fromHole: 'B-15', toHole: 'A19', color: 'black' },
        { fromHole: 'B-19', toHole: 'A23', color: 'black' },
        { fromHole: 'T+28', toHole: 'A34', color: 'red' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkComponentMetricCriterion(ctx, {
          id: 'nightlight-led',
          catalogId: 'led-yellow',
          labelFa: 'روشن شدن LED زرد چراغ شب در تاریکی',
          labelEn: 'Yellow Night-Light LED Illuminated in Darkness',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'ldr-bjt-ic',
          catalogId: 'bjt-2n2222a',
          labelFa: 'جریان کلکتور 2N2222A در حالت اشباع',
          labelEn: '2N2222A Saturated Collector Current',
          metric: 'currentAbs',
          min: 0.003,
          max: 0.03,
          unit: 'A',
          targetText: '3–30 mA',
        }),
      ]);
    },
  },

  {
    id: 'lab-07-ntc-temp-comparator',
    number: 7,
    track: 'analog',
    difficulty: 'medium',
    schematicId: 'lab-07',
    titleFa: 'آزمایش ۷: مقایسه‌گر هشدار دمای بالا با NTC و LM741',
    titleEn: 'Lab 7: NTC Thermistor Over-Temp Comparator (LM741)',
    subtitleFa: 'مقایسه پل وتستون ترمیستور MF52-103 ($55^\\circ\\mathrm{C}$) با آستانه $25^\\circ\\mathrm{C}$ و هشدار LED قرمز',
    subtitleEn: 'Compare MF52-103 NTC thermistor ($55^\\circ\\mathrm{C}$) against a mid-rail reference on LM741 to trip an alert LED',
    theoryFa:
      'ترمیستور NTC مدل MF52-103 از قانون استاینهارت-هارت بتا پیروی می‌کند: $R(T) = R_{25}\\exp\\left(B\\left(\\frac{1}{T} - \\frac{1}{T_0}\\right)\\right)$ با $R_{25} = 10\\,\\mathrm{k\\Omega}$ و $B = 3950\\,\\mathrm{K}$. در دمای $55^\\circ\\mathrm{C}$، مقاومت NTC به حدود $3.0\\,\\mathrm{k\\Omega}$ کاهش یافته و ولتاژ پایه غیرمعکوس‌کننده ($V_+ \\approx 6.9\\,\\mathrm{V}$) از ولتاژ مرجع ($V_- = 4.5\\,\\mathrm{V}$) بیشتر می‌شود، لذا خروجی LM741 به اشباع مثبت رفته و LED قرمز هشدار را روشن می‌کند.',
    theoryEn:
      'The MF52-103 NTC thermistor follows $R(T) = R_{25}\\exp\\left(B\\left(\\frac{1}{T} - \\frac{1}{T_0}\\right)\\right)$ ($R_{25}=10\\,\\mathrm{k\\Omega}, B=3950\\,\\mathrm{K}$). At $55^\\circ\\mathrm{C}$, $R_{\\mathrm{NTC}} \\approx 3.0\\,\\mathrm{k\\Omega}$ lifts $V_+ \\approx 6.9\\,\\mathrm{V}$ above the $V_- = 4.5\\,\\mathrm{V}$ reference, driving LM741 Pin 6 HIGH to light the over-temp Red LED.',
    stepsFa: [
      'آپ‌امپ LM741 را روی شیار مرکزی در E24 قرار دهید و تغذیه +۹ ولت را به Pin 7 (F25) و GND را به Pin 4 (E27) وصل کنید.',
      'مقسم مرجع (دو مقاومت $10\\,\\mathrm{k\\Omega}$) را به پایه معکوس‌کننده Pin 2 (E25) ببندید تا $V_{\\mathrm{ref}} = 4.5\\,\\mathrm{V}$ ایجاد شود.',
      'ترمیستور MF52-103 (دما ۵۵ درجه) را از +۹ ولت به Pin 3 (E26) و مقاومت $10\\,\\mathrm{k\\Omega}$ سوم را از Pin 3 به زمین وصل کنید.',
      'مقاومت $330\\,\\Omega$ و LED قرمز را از خروجی Pin 6 (F26) به زمین ببندید و روشن شدن هشدار دما را مشاهده کنید.',
    ],
    stepsEn: [
      'Straddle the center trench with LM741 at E24; wire Pin 7 (+9 V) and Pin 4 (GND).',
      'Build the mid-rail reference (two 10 kΩ resistors) feeding Pin 2 (IN− = 4.5 V).',
      'Wire MF52-103 NTC (55 °C) from +9 V to Pin 3 (IN+) and a 10 kΩ pulldown from Pin 3 to GND.',
      'Connect 330 Ω + Red LED from Pin 6 (OUT) to GND; sweep NTC temperature in Inspector to test the trip point!',
    ],
    expectedOutputFa: 'در دمای $55^\\circ\\mathrm{C}$، خروجی LM741 به حدود $+7.5\\,\\mathrm{V}$ اشباع شده و LED قرمز هشدار با جریان ~۱۳ میلی‌آمپر روشن می‌شود.',
    expectedOutputEn: 'At 55 °C, LM741 Pin 6 swings HIGH (~7.5 V) and illuminates the Red over-temp alert LED (~13 mA).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sensor-ntc-mf52', labelFa: 'ترمیستور دمایی NTC MF52-103', labelEn: 'MF52-103 10 kΩ NTC Thermistor', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت ۱۰ کیلواهم (۳ عدد)', labelEn: '10 kΩ Resistor (×3)', qty: 3 },
      { catalogId: 'ic-lm741', labelFa: 'آپ‌امپ LM741 (DIP-8)', labelEn: 'LM741 Op-Amp', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت محدودکننده ۳۳۰ اهم', labelEn: '330 Ω LED Resistor', qty: 1 },
      { catalogId: 'led-red', labelFa: 'ال‌ای‌دی قرمز هشدار دما', labelEn: '5mm Red Over-Temp LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 9.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'ic-lm741', designator: 'U1', anchorHole: 'E24' },
        // Reference divider on Pin 2 (E25): R1 (+9V -> E25), R2 (E25 -> GND)
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'D16', pin2Hole: 'D25' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'C25', pin2Hole: 'C20' },
        // NTC divider on Pin 3 (E26): TH1 (+9V -> E26), R3 (E26 -> GND)
        {
          catalogId: 'sensor-ntc-mf52',
          designator: 'TH1',
          pin1Hole: 'B32',
          pin2Hole: 'B26',
          iotConfig: iot({ ambientTempC: 55 }),
          params15Override: { ambientTempC: 55 },
        },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'D26', pin2Hole: 'D30' },
        // Output indicator from Pin 6 (F26) -> R4 -> D1 -> GND
        { catalogId: 'res-330', designator: 'R4', pin1Hole: 'G26', pin2Hole: 'G32' },
        { catalogId: 'led-red', designator: 'D1', pin1Hole: 'H32', pin2Hole: 'H35' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+20', toHole: 'J25', color: 'red' }, // LM741 Pin 7 V+
        { fromHole: 'B-22', toHole: 'A27', color: 'black' }, // LM741 Pin 4 V-
        { fromHole: 'T+13', toHole: 'A16', color: 'red' }, // R1 top (+9V)
        { fromHole: 'B-16', toHole: 'A20', color: 'black' }, // R2 bottom (GND)
        { fromHole: 'T+26', toHole: 'A32', color: 'red' }, // TH1 top (+9V)
        { fromHole: 'B-25', toHole: 'E30', color: 'black' }, // R3 bottom (GND) — row E clears TH1 body
        { fromHole: 'T-28', toHole: 'J35', color: 'black' }, // LED cathode to GND
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'lm741-trip',
          catalogId: 'ic-lm741',
          posPinId: '6',
          negPinId: '4',
          labelFa: 'خروجی HIGH مقایسه‌گر LM741 در دمای بالا',
          labelEn: 'LM741 Comparator Output HIGH (> 5 V)',
          minV: 5.0,
          targetText: '≥ 5.0 V',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'overtemp-led',
          catalogId: 'led-red',
          labelFa: 'روشن شدن LED قرمز هشدار داغی',
          labelEn: 'Red Over-Temp Alert LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-08-bridge-rectifier',
    number: 8,
    track: 'analog',
    difficulty: 'hard',
    schematicId: 'lab-08',
    titleFa: 'آزمایش ۸: یکسوساز تمام‌موج پل دیودی و فیلتر خازنی',
    titleEn: 'Lab 8: Full-Wave Bridge Rectifier & Smoothing Filter',
    subtitleFa: 'کاهش برق شهر $220\\,\\mathrm{V_{rms}}$ به $12\\,\\mathrm{V_{rms}}$ با ترانس E-I، پل ۴ دیودی 1N4007 و خازن $100\\,\\mu\\mathrm{F}$',
    subtitleEn: 'Step down $220\\,\\mathrm{V_{rms}}$ via XFMR-220-12CT into a 4× 1N4007 bridge rectifier & $100\\,\\mu\\mathrm{F}$ filter',
    theoryFa:
      'ترانسفورماتور کاهنده XFMR-220-12CT با نسبت تبدیل $18.33:1$ ولتاژ $220\\,\\mathrm{V_{rms}}$ ($50\\,\\mathrm{Hz}$) را به $12\\,\\mathrm{V_{rms}}$ ($V_p \\approx 17\\,\\mathrm{V}$) در ثانویه تبدیل می‌کند. پل گرتز چهار دیودی (4× 1N4007) هر دو نیم‌سیکل را یکسو کرده و خازن صافی $100\\,\\mu\\mathrm{F}$ ولتاژ DC همواری حدود $V_{\\mathrm{DC}} \\approx V_p - 2V_f \\approx 14.5\\,\\mathrm{V}$ با فرکانس ریپل $2f = 100\\,\\mathrm{Hz}$ روی بار $1\\,\\mathrm{k\\Omega}$ فراهم می‌کند.',
    theoryEn:
      'XFMR-220-12CT ($18.33:1$) steps $220\\,\\mathrm{V_{rms}}$ / $50\\,\\mathrm{Hz}$ AC down to $12\\,\\mathrm{V_{rms}}$ ($\\approx 17\\,\\mathrm{V_{pk}}$). A 4-diode 1N4007 Graetz bridge rectifies both half-cycles ($f_{\\mathrm{ripple}} = 100\\,\\mathrm{Hz}$), while the $100\\,\\mu\\mathrm{F}$ capacitor smooths the load voltage to $V_{\\mathrm{DC}} \\approx V_p - 2V_f \\approx 14.5\\,\\mathrm{V}$.',
    stepsFa: [
      'ترانس کاهنده XFMR-220-12CT را روی شیار مرکزی در E14 قرار داده و منبع متناوب $220\\,\\mathrm{V_{rms}}$ / $50\\,\\mathrm{Hz}$ را به اولیه (J13 و J15) ببندید.',
      'چهار دیود 1N4007 را به صورت پل تمام‌موج بین SEC1 (ستون ۲۲ پایین)، SEC2 (ستون ۲۲ بالا)، گره مثبت DC+ (ستون ۳۰) و زمین DC− (ستون ۱۸ / B−) نصب کنید.',
      'خازن الکترولیتی $100\\,\\mu\\mathrm{F}$ (با رعایت قطب + در E30) و مقاومت بار $1\\,\\mathrm{k\\Omega}$ را موازی با خروجی DC+ و زمین ببندید.',
      'پراب CH1 اسیلوسکوپ RIGOL را به گره J30 وصل کرده و ولتاژ DC صاف‌شده (~۱۴ ولت) و ریپل ۱۰۰ هرتز را مشاهده کنید.',
    ],
    stepsEn: [
      'Straddle the center trench with XFMR-220-12CT at E14 and connect 220 Vrms / 50 Hz AC to primary J13 & J15.',
      'Wire 4× 1N4007 diodes as a full-wave bridge from SEC1 (col 22 bottom) & SEC2 (col 22 top) into DC+ (col 30) and DC− (GND).',
      'Connect 100 µF electrolytic cap (+ at E30) and 1 kΩ load across DC+ and GND.',
      'Probe J30 with RIGOL CH1 (5 ms/div) to measure smoothed ~14 V DC with 100 Hz full-wave ripple.',
    ],
    expectedOutputFa: 'ولتاژ DC صاف‌شده بالای $11\\,\\mathrm{V}$ با حداقل ولتاژ بالای $9\\,\\mathrm{V}$ روی اسیلوسکوپ RIGOL CH1 بدون ریپل منفی.',
    expectedOutputEn: 'Smoothed positive DC output (Vavg ≥ 11 V, Vmin ≥ 9 V) with clean 100 Hz ripple on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع متناوب AC (APS-500X)', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'xfmr-220-12ct', labelFa: 'ترانس کاهنده ۲۲۰ به ۱۲ ولت', labelEn: '220V→12V CT Transformer', qty: 1 },
      { catalogId: 'diode-1n4007', labelFa: 'دیود یکسوساز 1N4007 (۴ عدد)', labelEn: '1N4007 Rectifier Diode (×4)', qty: 4 },
      { catalogId: 'cap-elec-100u', labelFa: 'خازن صافی ۱۰۰ میکروفاراد', labelEn: '100 µF Filter Capacitor', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت بار ۱ کیلواهم', labelEn: '1 kΩ Load Resistor', qty: 1 },
    ],
    buildPreset: () => ({
      useAc: { vrms: 220.0, freqHz: 50, waveform: 'sine', hotHole: 'J13', neutralHole: 'J15', outputEnabled: true },
      useRigol: {
        ch1Hole: 'J30',
        ch1VScale: 5,
        ch1OffsetDivs: -2,
        timeScaleUs: 5000,
        trigLevel: 12.0,
        selectedMeasurements: ['vavg', 'vmax', 'vmin', 'vpp', 'vrms'],
      },
      components: [
        { catalogId: 'xfmr-220-12ct', designator: 'T1', anchorHole: 'E14' },
        // Graetz full-wave bridge: D1 (SEC1->DC+), D2 (SEC2->DC+), D3 (GND->SEC1), D4 (GND->SEC2)
        { catalogId: 'diode-1n4007', designator: 'D1', pin1Hole: 'E22', pin2Hole: 'E30' },
        { catalogId: 'diode-1n4007', designator: 'D2', pin1Hole: 'F22', pin2Hole: 'F30' },
        { catalogId: 'diode-1n4007', designator: 'D3', pin1Hole: 'C18', pin2Hole: 'C22' },
        { catalogId: 'diode-1n4007', designator: 'D4', pin1Hole: 'H18', pin2Hole: 'H22' },
        { catalogId: 'cap-elec-100u', designator: 'C1', pin1Hole: 'D30', pin2Hole: 'D34' },
        { catalogId: 'res-1k', designator: 'R1', pin1Hole: 'I30', pin2Hole: 'I36' },
      ],
      wires: [
        { fromHole: 'I15', toHole: 'B-4', color: 'black' }, // Reference GND rail to neutral
        { fromHole: 'B13', toHole: 'B22', color: 'orange' }, // SEC1 -> col 22 bottom
        { fromHole: 'B15', toHole: 'G22', color: 'yellow' }, // SEC2 -> col 22 top
        { fromHole: 'G30', toHole: 'A30', color: 'red' }, // Bridge top DC+ to bottom DC+
        { fromHole: 'A18', toHole: 'B-15', color: 'black' }, // D3 anode -> DC- GND
        { fromHole: 'J18', toHole: 'B-17', color: 'black' }, // D4 anode -> DC- GND
        { fromHole: 'A34', toHole: 'B-28', color: 'black' }, // C1- -> GND
        { fromHole: 'J36', toHole: 'B-30', color: 'black' }, // R1 return -> GND
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'ac'),
        checkRigolCh1Criterion(ctx, {
          id: 'bridge-dc-smooth',
          labelFa: 'ولتاژ DC تمام‌موج صاف‌شده روی RIGOL CH1',
          labelEn: 'Full-Wave Filtered DC Output on RIGOL CH1',
          targetText: 'Vavg ≥ 10.5 V · Vmin ≥ 8.0 V · Vmax ≥ 12.0 V',
          minVavg: 10.5,
          minVmin: 8.0,
          minVmax: 12.0,
        }),
      ]);
    },
  },

  {
    id: 'lab-09-bjt-ce-amp',
    number: 9,
    track: 'analog',
    difficulty: 'hard',
    schematicId: 'lab-09',
    titleFa: 'آزمایش ۹: تقویت‌کننده سیگنال کوچک امیتر مشترک (CE)',
    titleEn: 'Lab 9: Common-Emitter BJT AC Amplifier',
    subtitleFa: 'بایاس تقسیم ولتاژ 2N2222A و تقویت سیگنال $0.2\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) با بهره $A_v \\approx -9\\times$',
    subtitleEn: 'Voltage-divider biased 2N2222A CE amplifier boosting $0.2\\,\\mathrm{V_{rms}}$ / $1\\,\\mathrm{kHz}$ AC on RIGOL',
    theoryFa:
      'با شبکه بایاس مقسم ولتاژ ($10\\,\\mathrm{k\\Omega}$ / $1\\,\\mathrm{k\\Omega}$)، مقاومت کلکتور $R_C = 1\\,\\mathrm{k\\Omega}$ و مقاومت امیتر $R_E = 100\\,\\Omega$، ترانزیستور 2N2222A در ناحیه فعال خطی قرار می‌گیرد. سیگنال AC ورودی از طریق خازن کوپلاژ $10\\,\\mu\\mathrm{F}$ به بیس تزریق شده و با بهره ولتاژ $A_v \\approx -\\frac{R_C}{R_E + r_e} \\approx -9\\times$ روی کلکتور تقویت می‌گردد.',
    theoryEn:
      'A $10\\,\\mathrm{k\\Omega} / 1\\,\\mathrm{k\\Omega}$ base divider with $R_C = 1\\,\\mathrm{k\\Omega}$ and $R_E = 100\\,\\Omega$ biases 2N2222A in its forward-active Q-point. AC-coupling $0.2\\,\\mathrm{V_{rms}}$ ($0.57\\,\\mathrm{V_{pp}}$) via a $10\\,\\mu\\mathrm{F}$ capacitor yields inverted voltage gain $A_v \\approx -\\frac{R_C}{R_E + r_e} \\approx -9\\times$ at the collector.',
    stepsFa: [
      'ترانزیستور 2N2222A را در E24 قرار داده و شبکه بایاس $R_{B1}=10\\,\\mathrm{k\\Omega}$، $R_{B2}=1\\,\\mathrm{k\\Omega}$، $R_C=1\\,\\mathrm{k\\Omega}$ و $R_E=100\\,\\Omega$ را ببندید.',
      'خازن کوپلاژ $10\\,\\mu\\mathrm{F}$ را با قطب (+) روی بیس (B24) و (−) روی ورودی AC (B14) نصب کنید.',
      'منبع DC ۱۲ ولت و سیگنال AC ($0.2\\,\\mathrm{V_{rms}}$ / $1\\,\\mathrm{kHz}$) را با زمین مشترک B− فعال کنید.',
      'با پراب CH1 اسیلوسکوپ RIGOL در حالت کوپلاژ AC روی کلکتور (A25)، موج تقویت‌شده را بررسی کنید.',
    ],
    stepsEn: [
      'Insert 2N2222A at E24 with divider bias: $R_{B1}=10\\,\\mathrm{k\\Omega}$, $R_{B2}=1\\,\\mathrm{k\\Omega}$, $R_C=1\\,\\mathrm{k\\Omega}$, $R_E=100\\,\\Omega$.',
      'Place 10 µF coupling cap with (+) at Base (B24) and (−) at AC input (B14).',
      'Energize PSU CH1 (12 V) and APS-500X (0.2 Vrms / 1 kHz) sharing common GND (B−).',
      'Probe Collector (A25) with RIGOL CH1 (AC coupling) to verify clear voltage gain.',
    ],
    expectedOutputFa: 'موج سینوسی تقویت‌شده $1\\,\\mathrm{kHz}$ روی کلکتور با دامنه پیک تا پیک بیشتر از $2.5\\,\\mathrm{V_{pp}}$.',
    expectedOutputEn: 'Amplified 1 kHz collector sine wave exceeding 2.5 Vpp (from 0.57 Vpp input) on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع سیگنال AC (APS-500X)', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'bjt-2n2222a', labelFa: 'ترانزیستور 2N2222A NPN', labelEn: '2N2222A NPN BJT', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت بایاس ۱۰ کیلواهم', labelEn: '10 kΩ Bias Resistor', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم (۲ عدد)', labelEn: '1 kΩ Resistor (×2)', qty: 2 },
      { catalogId: 'res-100', labelFa: 'مقاومت امیتر ۱۰۰ اهم', labelEn: '100 Ω Emitter Resistor', qty: 1 },
      { catalogId: 'cap-elec-10u', labelFa: 'خازن کوپلاژ ۱۰ میکروفاراد', labelEn: '10 µF Coupling Capacitor', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 12.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      useAc: { vrms: 0.2, freqHz: 1000, waveform: 'sine', hotHole: 'E14', neutralHole: 'B-5', outputEnabled: true },
      useRigol: {
        ch1Hole: 'A25',
        ch1VScale: 1,
        ch1Coupling: 'AC',
        timeScaleUs: 250,
        trigLevel: 0,
        selectedMeasurements: ['vpp', 'vrms', 'freq', 'vmax', 'vmin'],
      },
      components: [
        { catalogId: 'bjt-2n2222a', designator: 'Q1', anchorHole: 'E24' },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'D20', pin2Hole: 'D24' },
        { catalogId: 'res-1k', designator: 'R2', pin1Hole: 'C24', pin2Hole: 'C18' },
        { catalogId: 'res-1k', designator: 'R3', pin1Hole: 'D25', pin2Hole: 'D31' },
        { catalogId: 'res-100', designator: 'R4', pin1Hole: 'B23', pin2Hole: 'B-18' },
        { catalogId: 'cap-elec-10u', designator: 'C1', pin1Hole: 'B14', pin2Hole: 'B17' },
      ],
      wires: [
        { fromHole: 'E17', toHole: 'B24', color: 'yellow' },
        { fromHole: 'T+16', toHole: 'A20', color: 'red' },
        { fromHole: 'B-14', toHole: 'A18', color: 'black' },
        { fromHole: 'T+25', toHole: 'A31', color: 'red' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'both'),
        checkRigolCh1Criterion(ctx, {
          id: 'ce-amp-gain',
          labelFa: 'موج AC تقویت‌شده روی کلکتور (RIGOL CH1)',
          labelEn: 'Amplified AC Collector Signal on RIGOL CH1',
          targetText: 'Vpp ≥ 1.8 V · f ≈ 1 kHz',
          minVpp: 1.8,
          minFreqHz: 700,
          maxFreqHz: 1300,
        }),
      ]);
    },
  },

  {
    id: 'lab-10-mosfet-pwm-driver',
    number: 10,
    track: 'analog',
    difficulty: 'hard',
    schematicId: 'lab-10',
    titleFa: 'آزمایش ۱۰: درایور سوئیچینگ PWM ماسفت قدرت با NE555',
    titleEn: 'Lab 10: NE555 Astable + IRFZ44N Power MOSFET PWM Driver',
    subtitleFa: 'تولید پالس کلیدزنی $f \\approx 686\\,\\mathrm{Hz}$ با NE555 برای تحریک گیت IRFZ44N و بار LED آبی',
    subtitleEn: 'Generate a $\\approx 686\\,\\mathrm{Hz}$ NE555 PWM gate drive switching an IRFZ44N MOSFET & Blue LED load',
    theoryFa:
      'تایمر NE555 در مد آستابل با $R_A = 1\\,\\mathrm{k\\Omega}$، $R_B = 10\\,\\mathrm{k\\Omega}$ و $C = 100\\,\\mathrm{nF}$ موج مربعی با فرکانس $f = \\frac{1.44}{(R_A + 2R_B)C} \\approx 686\\,\\mathrm{Hz}$ تولید می‌کند. این پالس مستقیماً گیت ماسفت قدرت IRFZ44N ($V_{\\mathrm{th}} \\approx 3.0\\,\\mathrm{V}$) را سوئیچ کرده و بار سری $100\\,\\Omega$ و LED آبی را با تلفات بسیار ناچیز در کلید ماسفت ($R_{\\mathrm{DS(on)}} = 17.5\\,\\mathrm{m\\Omega}$) راه‌اندازی می‌نماید.',
    theoryEn:
      'An astable NE555 ($R_A = 1\\,\\mathrm{k\\Omega}, R_B = 10\\,\\mathrm{k\\Omega}, C = 100\\,\\mathrm{nF}$) oscillates at $f = \\frac{1.44}{(R_A + 2R_B)C} \\approx 686\\,\\mathrm{Hz}$, directly driving the gate of an IRFZ44N power MOSFET ($V_{\\mathrm{th}} \\approx 3.0\\,\\mathrm{V}, R_{\\mathrm{DS(on)}} = 17.5\\,\\mathrm{m\\Omega}$) to PWM-switch the $100\\,\\Omega$ + Blue LED load.',
    stepsFa: [
      'نوسان‌ساز آستابل NE555 را در E14 با $R_A=1\\,\\mathrm{k\\Omega}$، $R_B=10\\,\\mathrm{k\\Omega}$ و $C=100\\,\\mathrm{nF}$ روی تغذیه $5.0\\,\\mathrm{V}$ ببندید.',
      'ماسفت IRFZ44N (G-D-S) را در E28 نصب کرده، سورس (A29) را زمین و گیت (A27) را به خروجی NE555 (B16) وصل کنید.',
      'مقاومت $100\\,\\Omega$ و LED آبی را از +۵ ولت به درین ماسفت (D28) ببندید.',
      'با RIGOL CH1 روی خروجی NE555 (C16) و CH2 روی درین ماسفت (C28) سوئیچینگ معکوس PWM را مشاهده کنید.',
    ],
    stepsEn: [
      'Build the 5 V NE555 astable oscillator at E14 using $R_A=1\\,\\mathrm{k\\Omega}$, $R_B=10\\,\\mathrm{k\\Omega}$, and $C=100\\,\\mathrm{nF}$.',
      'Insert IRFZ44N (G-D-S) at E28; ground Source (A29) and route NE555 Pin 3 (B16) into Gate (A27).',
      'Wire 100 Ω resistor and Blue LED in series from +5 V into MOSFET Drain (C28).',
      'Probe NE555 OUT (C16) on RIGOL CH1 and Drain (A28) on CH2 to inspect ~686 Hz PWM switching.',
    ],
    expectedOutputFa: 'موج مربعی ~686 Hz روی RIGOL CH1 همراه با سوئیچینگ درین ماسفت و درخشش پایدار LED آبی.',
    expectedOutputEn: 'Crisp ~686 Hz PWM square wave on RIGOL CH1 driving IRFZ44N Drain switching & glowing Blue LED.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 Timer IC', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت زمان‌سنج ۱k', labelEn: '1 kΩ Timing Resistor', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت ۱۰k (زمان‌سنج و پول‌آپ درین — ۲ عدد)', labelEn: '10 kΩ Resistor (Timing & Drain Pull-Up ×2)', qty: 2 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن زمان‌سنج ۱۰۰nF', labelEn: '100 nF Timing Capacitor', qty: 1 },
      { catalogId: 'mosfet-irfz44n', labelFa: 'ماسفت قدرت IRFZ44N', labelEn: 'IRFZ44N Power MOSFET', qty: 1 },
      { catalogId: 'res-100', labelFa: 'مقاومت بار ۱۰۰ اهم', labelEn: '100 Ω Load Resistor', qty: 1 },
      { catalogId: 'led-blue', labelFa: 'ال‌ای‌دی آبی ۵ میلی‌متری', labelEn: '5mm Blue LED', qty: 1 },
    ],
    buildPreset: () => {
      const clk = buildNe555Clock({
        icCol: 14,
        rACatalog: 'res-1k',
        rBCatalog: 'res-10k',
        cCatalog: 'cap-cer-100n',
        railIdx: 10,
        icDesignator: 'U1',
        rADesignator: 'R1',
        rBDesignator: 'R2',
        cDesignator: 'C1',
      });
      return {
        usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
        useRigol: {
          ch1Hole: 'C16',
          ch1VScale: 2,
          ch1OffsetDivs: -1.5,
          ch2Hole: 'A28',
          ch2VScale: 2,
          timeScaleUs: 500,
          trigLevel: 2.0,
          selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
        },
        components: [
          ...clk.components,
          { catalogId: 'mosfet-irfz44n', designator: 'M1', anchorHole: 'E28' },
          { catalogId: 'res-100', designator: 'R3', pin1Hole: 'D38', pin2Hole: 'D33' },
          { catalogId: 'led-blue', designator: 'D1', pin1Hole: 'C33', pin2Hole: 'C28' },
          { catalogId: 'res-10k', designator: 'R4', pin1Hole: 'G35', pin2Hole: 'G28' }, // Drain pull-up for clean 0-5V scope swing
        ],
        wires: [
          ...clk.wires,
          { fromHole: 'B16', toHole: 'A27', color: 'yellow' }, // NE555 OUT -> MOSFET Gate
          { fromHole: 'A29', toHole: 'B-24', color: 'black' }, // MOSFET Source -> GND
          { fromHole: 'F28', toHole: 'B28', color: 'blue' }, // Drain -> R4 pull-up
          { fromHole: 'T+30', toHole: 'J35', color: 'red' }, // +5V -> R4 Drain pull-up
          { fromHole: 'T+32', toHole: 'A38', color: 'red' }, // +5V -> R3 -> LED -> Drain
        ],
      };
    },
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkRigolCh1Criterion(ctx, {
          id: 'ne555-pwm',
          labelFa: 'موج مربعی PWM تایمر NE555 روی RIGOL CH1',
          labelEn: 'NE555 PWM Drive Signal on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · Freq 250–1500 Hz',
          minVpp: 2.5,
          minFreqHz: 250,
          maxFreqHz: 1500,
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'pwm-led-blue',
          catalogId: 'led-blue',
          labelFa: 'روشن شدن LED آبی توسط کلیدزنی IRFZ44N',
          labelEn: 'Blue LED Driven by IRFZ44N MOSFET PWM',
          metric: 'ledBrightness',
          min: 0.18,
          unit: '%',
          targetText: '≥ 18% glow',
        }),
      ]);
    },
  },

  // =========================================================================
  // TRACK 2: EMBEDDED MCUs & SMART MODULES (LABS #11–#20)
  // =========================================================================
  {
    id: 'lab-11-arduino-blink',
    number: 11,
    track: 'modules',
    difficulty: 'easy',
    schematicId: 'lab-11',
    titleFa: 'آزمایش ۱۱: چشمک‌زن آردوینو Uno R3 (پایه D13) + RIGOL',
    titleEn: 'Lab 11: Arduino Uno R3 Blink D13 + LED + Scope',
    subtitleFa: 'راه‌اندازی LED قرمز خارجی از پایه D13 آردوینو و مشاهده موج مربعی $5\\,\\mathrm{V}$ روی RIGOL CH1',
    subtitleEn: 'Drive an external Red LED from Arduino Uno D13 and inspect the $5\\,\\mathrm{V}$ CMOS pulse on RIGOL CH1',
    theoryFa:
      'پایه دیجیتال D13 آردوینو Uno R3 با منطق $5.0\\,\\mathrm{V}$ CMOS کار می‌کند و حداکثر جریان مجاز هر پایه $40\\,\\mathrm{mA}$ است. در برنامه Blink، پایه D13 پیوسته بین $5\\,\\mathrm{V}$ (HIGH) و $0\\,\\mathrm{V}$ (LOW) تغییر وضعیت داده و از طریق مقاومت $330\\,\\Omega$، LED قرمز را با جریان ایمن $I \\approx \\frac{5 - 1.9}{330} \\approx 9.4\\,\\mathrm{mA}$ چشمک‌زن می‌کند.',
    theoryEn:
      'Arduino Uno R3 digital pin D13 drives $5.0\\,\\mathrm{V}$ CMOS logic. Running Blink firmware toggles D13 between $5\\,\\mathrm{V}$ and $0\\,\\mathrm{V}$, blinking an external Red LED safely at $I \\approx \\frac{5 - 1.9}{330} \\approx 9.4\\,\\mathrm{mA}$ while producing a crisp $5\\,\\mathrm{V_{pp}}$ pulse on RIGOL CH1.',
    stepsFa: [
      'برد Arduino Uno R3 را با تغذیه USB روشن و برنامه Blink سمت چپ بردبورد قرار دهید.',
      'مقاومت $330\\,\\Omega$ (E15–E20) و LED قرمز (آند D20، کاتد D23) را روی بردبورد نصب کنید.',
      'پایه D13 آردوینو را به A15 و GND1 آردوینو را به ریل B− و کاتد LED (A23) متصل کنید.',
      'پراب CH1 اسیلوسکوپ RIGOL را روی C15 گذاشته و پالس دیجیتال ۵ ولتی را بررسی نمایید.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (USB ON, Blink firmware) beside the MB-102 breadboard.',
      'Insert RES-330 (E15–E20) and Red LED (Anode D20, Cathode D23).',
      'Jumper Arduino D13 to A15 and GND1 to B− and A23.',
      'Probe C15 with RIGOL CH1 to verify the live 5 V digital square wave.',
    ],
    expectedOutputFa: 'چشمک‌زدن LED قرمز بردبورد و LED داخلی D13 همراه با موج مربعی $5\\,\\mathrm{V_{pp}}$ روی اسیلوسکوپ.',
    expectedOutputEn: 'Blinking Red LED & onboard D13 LED with a ~5 Vpp digital square wave on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Limiting Resistor', qty: 1 },
      { catalogId: 'led-red', labelFa: 'ال‌ای‌دی قرمز ۵ میلی‌متری', labelEn: '5mm Red LED', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
    ],
    buildPreset: () => ({
      useRigol: {
        ch1Hole: 'C15',
        ch1VScale: 2,
        ch1OffsetDivs: -1.5,
        timeScaleUs: 100_000,
        trigLevel: 2.5,
        selectedMeasurements: ['vpp', 'vmax', 'freq', 'duty', 'vmin'],
      },
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.145, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'blink' }),
        },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E15', pin2Hole: 'E20' },
        { catalogId: 'led-red', designator: 'D1', pin1Hole: 'D20', pin2Hole: 'D23' },
      ],
      wires: [
        { fromCompPin: ['MCU1', 'D13'], toHole: 'A15', color: 'yellow' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-8', color: 'black' },
        { fromHole: 'B-18', toHole: 'A23', color: 'black' },
      ],
    }),
    verify(ctx) {
      const uno = ctx.components.find((c) => c.catalogId === 'arduino-uno-r3');
      const unoTel = uno ? ctx.simResult.iotTelemetry?.[uno.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'uno-power',
          labelFa: 'روشن بودن آردوینو Uno R3',
          labelEn: 'Arduino Uno R3 Powered & Running',
          passed: Boolean(unoTel?.powered),
          measuredText: unoTel?.powered ? unoTel.statusTextEn : 'OFF',
          targetText: 'USB / 5V ON',
        },
        checkComponentMetricCriterion(ctx, {
          id: 'led-blink',
          catalogId: 'led-red',
          labelFa: 'روشن شدن LED قرمز توسط پایه D13',
          labelEn: 'Red LED Driven by Arduino D13',
          metric: 'ledBrightness',
          min: 0.2,
          unit: '%',
          targetText: '≥ 20% glow',
        }),
        checkRigolCh1Criterion(ctx, {
          id: 'd13-wave',
          labelFa: 'موج مربعی دیجیتال ۵V روی RIGOL CH1',
          labelEn: '5 V Digital Square Wave on RIGOL CH1',
          targetText: 'Vpp ≥ 3.5 V · Vmax ≥ 3.5 V',
          minVpp: 3.5,
          minVmax: 3.5,
        }),
      ]);
    },
  },

  {
    id: 'lab-12-arduino-rgb-mixer',
    number: 12,
    track: 'modules',
    difficulty: 'easy',
    schematicId: 'lab-12',
    titleFa: 'آزمایش ۱۲: ترکیب رنگ RGB PWM با آردوینو Uno',
    titleEn: 'Lab 12: Arduino Uno 3-Channel PWM RGB LED Mixer',
    subtitleFa: 'کنترل مستقل کانال‌های قرمز، سبز و آبی ال‌ای‌دی RGB کاتد مشترک با ۳ کانال PWM (D9, D10, D11)',
    subtitleEn: 'Blend Red, Green & Blue channels on a Common-Cathode 5mm RGB LED via 3× PWM pins (D9–D11)',
    theoryFa:
      'ال‌ای‌دی RGB پنج‌میلی‌متری کاتد مشترک شامل سه چیپ مجزا با ولتاژهای مستقیم متفاوت است ($V_{f,R} \\approx 2.0\\,\\mathrm{V}$، $V_{f,G} \\approx 3.1\\,\\mathrm{V}$، $V_{f,B} \\approx 3.2\\,\\mathrm{V}$). هر آند باید مقاومت محدودکننده جداگانه ($330\\,\\Omega$) داشته باشد تا جریان هر رنگ به‌طور مستقل با مدولاسیون پهنای پالس (analogWrite با تفکیک ۸ بیتی $0\\text{–}255$) ترکیب شود.',
    theoryEn:
      'A 5mm Common-Cathode RGB LED packages three independent junctions ($V_{f,R} \\approx 2.0\\,\\mathrm{V}$, $V_{f,G} \\approx 3.1\\,\\mathrm{V}$, $V_{f,B} \\approx 3.2\\,\\mathrm{V}$). Each anode requires its own $330\\,\\Omega$ resistor so 8-bit PWM channels on Arduino D9, D10 & D11 mix full-spectrum colors cleanly.',
    stepsFa: [
      'ال‌ای‌دی RGB کاتد مشترک (چیدمان R–GND–G–B) را در E30 قرار دهید و پایه GND (A31) را به ریل منفی B− وصل کنید.',
      'سه مقاومت $330\\,\\Omega$ را به صورت مستقل به آندهای R (ستون ۳۰)، G (ستون ۳۲) و B (ستون ۳۳) ببندید.',
      'پایه‌های PWM آردوینو (D9→قرمز، D10→سبز، D11→آبی) و GND1 را به مدار متصل کنید.',
      'کد C++ آردوینو را اجرا کرده و درخشش هم‌زمان سه کانال رنگ RGB را روی گنبد سه‌بعدی مشاهده کنید.',
    ],
    stepsEn: [
      'Insert the Common-Cathode RGB LED (R–GND–G–B) at E30 and ground cathode A31 to B−.',
      'Wire three separate 330 Ω resistors feeding R (col 30), G (col 32), and B (col 33).',
      'Connect Arduino PWM pins D9 (Red), D10 (Green), D11 (Blue), and GND1 to the breadboard.',
      'Run the Arduino C++ PWM sketch and inspect live 3-channel additive color blending on the LED dome!',
    ],
    expectedOutputFa: 'روشنایی هم‌زمان هر سه کانال R، G و B ال‌ای‌دی RGB بدون اضافه‌جریان و ترکیب رنگ زنده روی گنبد سه‌بعدی.',
    expectedOutputEn: 'All three R, G, and B channels illuminated cleanly via Arduino PWM with live mixed color glow.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'led-rgb-5mm', labelFa: 'ال‌ای‌دی RGB پنج‌میلی‌متری کاتد مشترک', labelEn: '5mm Common-Cathode RGB LED', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (۳ عدد)', labelEn: '330 Ω Resistor (×3)', qty: 3 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.15, 0.05],
          iotConfig: iot({
            usbPowered: true,
            program: 'custom-code',
            sketchRunning: true,
            sketchUploadNonce: 12,
            sketchCode: `// Lab 12: 3-Channel PWM RGB Color Mixer
void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
  analogWrite(9, 255);
  analogWrite(10, 245);
  analogWrite(11, 250);
}
void loop() {
  analogWrite(9, 255);
  analogWrite(10, 245);
  analogWrite(11, 250);
  delay(600);
  analogWrite(9, 225);
  analogWrite(10, 255);
  analogWrite(11, 235);
  delay(600);
}`,
          }),
        },
        { catalogId: 'led-rgb-5mm', designator: 'LED1', anchorHole: 'E30' },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'D20', pin2Hole: 'D30' },
        { catalogId: 'res-330', designator: 'R2', pin1Hole: 'C22', pin2Hole: 'C32' },
        { catalogId: 'res-330', designator: 'R3', pin1Hole: 'B24', pin2Hole: 'B33' },
      ],
      wires: [
        { fromCompPin: ['MCU1', 'D9'], toHole: 'A20', color: 'red' },
        { fromCompPin: ['MCU1', 'D10'], toHole: 'A22', color: 'green' },
        { fromCompPin: ['MCU1', 'D11'], toHole: 'A24', color: 'blue' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'A31', toHole: 'B-26', color: 'black' },
      ],
    }),
    verify(ctx) {
      const uno = ctx.components.find((c) => c.catalogId === 'arduino-uno-r3');
      const unoTel = uno ? ctx.simResult.iotTelemetry?.[uno.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'uno-rgb-on',
          labelFa: 'اجرای برنامه PWM روی آردوینو Uno',
          labelEn: 'Arduino Uno R3 Powered & Running RGB PWM',
          passed: Boolean(unoTel?.powered),
          measuredText: unoTel?.powered ? unoTel.statusTextEn : 'OFF',
          targetText: 'MCU ON',
        },
        checkRgbLedCriterion(ctx, {
          id: 'rgb-channels',
          labelFa: 'روشن شدن هم‌زمان سه کانال R، G و B',
          labelEn: 'All 3 RGB Channels (R, G, B) Illuminated',
          minR: 0.15,
          minG: 0.15,
          minB: 0.15,
          minLitChannels: 3,
          targetText: 'R/G/B ≥ 15% each',
        }),
      ]);
    },
  },

  {
    id: 'lab-13-arduino-servo',
    number: 13,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-13',
    titleFa: 'آزمایش ۱۳: کنترل زاویه سروو موتور SG90 با PWM آردوینو',
    titleEn: 'Lab 13: Arduino Uno + SG90 Servo 50 Hz PWM Control',
    subtitleFa: 'تولید پالس $50\\,\\mathrm{Hz}$ ($T = 20\\,\\mathrm{ms}$) روی D9 برای چرخش پیوسته بازوی سروو و نمایش روی RIGOL',
    subtitleEn: 'Generate a sweeping $50\\,\\mathrm{Hz}$ PWM pulse on D9 to drive the SG90 horn & inspect on RIGOL CH1',
    theoryFa:
      'سروو موتور موقعیتی SG90 زاویه بازوی خود ($0^\\circ$ تا $180^\\circ$) را از روی عرض پالس سیگنال $50\\,\\mathrm{Hz}$ ($T = 20\\,\\mathrm{ms}$) تنظیم می‌کند؛ پالس $1.0\\,\\mathrm{ms}$ معادل $0^\\circ$، $1.5\\,\\mathrm{ms}$ معادل $90^\\circ$ و $2.0\\,\\mathrm{ms}$ معادل $180^\\circ$ است. آردوینو روی پایه D9 این سیگنال را تولید کرده و روی RIGOL CH1 قابل مشاهده است.',
    theoryEn:
      'The SG90 micro servo decodes pulse widths inside a $50\\,\\mathrm{Hz}$ ($T = 20\\,\\mathrm{ms}$) frame to position its horn between $0^\\circ$ and $180^\\circ$. Arduino D9 sweeps this 5 V PWM train live while RIGOL CH1 captures the exact 50 Hz waveform.',
    stepsFa: [
      'آردوینو Uno R3 (برنامه PWM Servo Sweep) را سمت چپ و سروو موتور SG90 را سمت راست بردبورد بگذارید.',
      'تغذیه 5V و GND آردوینو را از طریق ریل‌های T+ و B− به پایه‌های VCC و GND سروو وصل کنید.',
      'پایه D9 آردوینو را از طریق ستون ۲۰ بردبورد به پایه PWM سروو سیم‌کشی کنید.',
      'پراب CH1 اسیلوسکوپ RIGOL را روی C20 قرار دهید تا چرخش زنده بازو و موج ۵۰ هرتز را هم‌زمان ببینید.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (PWM Servo Sweep) on the left and SG90 Micro Servo on the right.',
      'Route Arduino 5V & GND through rails T+ / B− to SG90 VCC and GND.',
      'Connect Arduino D9 through breadboard column 20 to SG90 PWM.',
      'Probe C20 with RIGOL CH1 (5 ms/div) to view the 50 Hz PWM pulse alongside the sweeping Servo_Horn.',
    ],
    expectedOutputFa: 'چرخش پیوسته بازوی سروو SG90 بین $18^\\circ$ تا $162^\\circ$ همراه با پالس $50\\,\\mathrm{Hz}$ روی RIGOL CH1.',
    expectedOutputEn: 'Smoothly sweeping 3D Servo_Horn (18°–162°) with a live 50 Hz ~5 Vpp PWM signal on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'actuator-servo-sg90', labelFa: 'سروو موتور میکرو SG90', labelEn: 'SG90 Micro Servo Motor', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
    ],
    buildPreset: () => ({
      useRigol: {
        ch1Hole: 'C20',
        ch1VScale: 2,
        ch1OffsetDivs: -1.5,
        timeScaleUs: 5000,
        trigLevel: 2.5,
        selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
      },
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.145, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'pwm-servo' }),
        },
        {
          catalogId: 'actuator-servo-sg90',
          designator: 'SRV1',
          benchPos: [0.135, 0.05],
          iotConfig: iot({ manualTest: false, manualAngleDeg: 90 }),
        },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'T+42', toCompPin: ['SRV1', 'VCC'], color: 'red' },
        { fromHole: 'B-42', toCompPin: ['SRV1', 'GND'], color: 'black' },
        { fromCompPin: ['MCU1', 'D9'], toHole: 'A20', color: 'orange' },
        { fromHole: 'E20', toCompPin: ['SRV1', 'PWM'], color: 'orange' },
      ],
    }),
    verify(ctx) {
      const uno = ctx.components.find((c) => c.catalogId === 'arduino-uno-r3');
      const srv = ctx.components.find((c) => c.catalogId === 'actuator-servo-sg90');
      const unoTel = uno ? ctx.simResult.iotTelemetry?.[uno.id] : undefined;
      const srvTel = srv ? ctx.simResult.iotTelemetry?.[srv.id] : undefined;
      const angle = srvTel?.servoAngleDeg ?? -1;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'uno-pwm',
          labelFa: 'تولید PWM روی آردوینو Uno R3',
          labelEn: 'Arduino Uno R3 PWM Active',
          passed: Boolean(unoTel?.powered),
          measuredText: unoTel?.powered ? unoTel.statusTextEn : 'OFF',
          targetText: 'PWM ON',
        },
        {
          id: 'servo-sweep',
          labelFa: 'تغذیه و چرخش زنده سروو SG90',
          labelEn: 'SG90 Servo Powered & Sweeping',
          passed: Boolean(srvTel?.powered && angle >= 0 && angle <= 180),
          measuredText: srvTel?.powered ? `${angle}°` : 'Unpowered',
          targetText: '0°–180° Live',
        },
        checkRigolCh1Criterion(ctx, {
          id: 'pwm-wave',
          labelFa: 'موج ۵۰ هرتز PWM روی RIGOL CH1',
          labelEn: '50 Hz PWM Pulse on RIGOL CH1',
          targetText: 'Vpp ≥ 3.5 V · f ≈ 50 Hz',
          minVpp: 3.5,
          minFreqHz: 30,
          maxFreqHz: 75,
        }),
      ]);
    },
  },

  {
    id: 'lab-14-esp32-weather-oled',
    number: 14,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-14',
    titleFa: 'آزمایش ۱۴: ایستگاه هواشناسی ESP32 + DHT22 + OLED',
    titleEn: 'Lab 14: ESP32 + DHT22 + I2C OLED 0.96" Weather Node',
    subtitleFa: 'خوانش دیجیتال دما و رطوبت DHT22 روی بردبورد و نمایش زنده روی نمایشگر شیشه‌ای I2C OLED',
    subtitleEn: 'Seat ESP32 across rows B & I to read DHT22 telemetry and render live graphs on 0.96" I2C OLED',
    theoryFa:
      'برد ESP32 DevKit V1 با منطق $3.3\\,\\mathrm{V}$ روی ردیف‌های B و I بردبورد نصب می‌شود تا ردیف‌های A و J برای سیم‌کشی آزاد باشند. پایه 3V3 تغذیه سنسور 1-Wire دما/رطوبت DHT22 (روی D4) و نمایشگر OLED با رابط I2C (آدرس 0x3C روی D21=SDA و D22=SCL) را تأمین می‌کند.',
    theoryEn:
      'ESP32 DevKit V1 spans breadboard rows B & I (0.9" pitch), leaving rows A & J free for jumpers. Its $3.3\\,\\mathrm{V}$ rail powers both the DHT22 digital sensor (DATA → D4) and the SSD1306 I2C OLED (SDA → D21, SCL → D22, addr 0x3C).',
    stepsFa: [
      'ESP32 DevKit V1 (برنامه Sensor → Display) را در B20 نصب کنید.',
      'سنسور DHT22 را در E37 و نمایشگر OLED 0.96" را در F47 قرار دهید.',
      'تغذیه 3V3 و GND را به ریل‌ها، DHT22 DATA را به D4 و SCL/SDA نمایشگر را از ردیف J به D22 و D21 متصل کنید.',
      'اسلایدر دما و رطوبت DHT22 را در Inspector تغییر داده و به‌روزرسانی زنده OLED را ببینید.',
    ],
    stepsEn: [
      'Mount ESP32 DevKit V1 (Sensor → Display firmware) at B20 across rows B & I.',
      'Place DHT22 at E37 and OLED 0.96" I2C at F47.',
      'Wire 3.3 V & GND rails, DHT22 DATA → D4, and OLED SCL/SDA (row J) → D22/D21.',
      'Adjust DHT22 sliders in Inspector to watch the 3D OLED update live!',
    ],
    expectedOutputFa: 'نمایش زنده دما (°C)، رطوبت (% RH) و نمودار اسپارک‌لاین روی صفحه OLED 0.96 اینچ.',
    expectedOutputEn: 'Live °C temperature, % RH humidity & sparkline rendered on the 3D OLED 0.96" glass.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'esp32-devkit-v1', labelFa: 'برد ESP32 DevKit V1', labelEn: 'ESP32 DevKit V1 MCU', qty: 1 },
      { catalogId: 'sensor-dht22', labelFa: 'سنسور دما و رطوبت DHT22', labelEn: 'DHT22 Temp/Humidity Sensor', qty: 1 },
      { catalogId: 'oled-096-i2c', labelFa: 'نمایشگر OLED 0.96" I2C', labelEn: '0.96" I2C OLED Display', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'esp32-devkit-v1',
          designator: 'ESP1',
          anchorHole: 'B20',
          iotConfig: iot({ usbPowered: true, program: 'sensor-display' }),
        },
        {
          catalogId: 'sensor-dht22',
          designator: 'SEN1',
          anchorHole: 'E37',
          iotConfig: iot({ temperatureC: 24.5, humidityPct: 48 }),
        },
        {
          catalogId: 'oled-096-i2c',
          designator: 'OLED1',
          anchorHole: 'F47',
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
      ],
      wires: [
        { fromHole: 'A13', toHole: 'T+10', color: 'red' },
        { fromHole: 'A14', toHole: 'B-10', color: 'black' },
        { fromHole: 'J26', toHole: 'T-26', color: 'black' },
        { fromHole: 'T+30', toHole: 'A36', color: 'red' },
        { fromHole: 'B-32', toHole: 'A38', color: 'black' },
        { fromHole: 'A17', toHole: 'A37', color: 'green' },
        { fromHole: 'T+47', toHole: 'I47', color: 'red' },
        { fromHole: 'T-46', toHole: 'I46', color: 'black' },
        { fromHole: 'A26', toHole: 'J48', color: 'yellow' },
        { fromHole: 'A23', toHole: 'J49', color: 'blue' },
      ],
    }),
    verify(ctx) {
      const esp = ctx.components.find((c) => c.catalogId === 'esp32-devkit-v1');
      const dht = ctx.components.find((c) => c.catalogId === 'sensor-dht22');
      const oled = ctx.components.find((c) => c.catalogId === 'oled-096-i2c');
      const espTel = esp ? ctx.simResult.iotTelemetry?.[esp.id] : undefined;
      const dhtTel = dht ? ctx.simResult.iotTelemetry?.[dht.id] : undefined;
      const oledTel = oled ? ctx.simResult.iotTelemetry?.[oled.id] : undefined;
      const oledText = oledTel?.oledData?.primaryText ?? '';
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'esp32-on',
          labelFa: 'روشن بودن ESP32 روی ردیف‌های B و I',
          labelEn: 'ESP32 DevKit V1 Powered on Rows B & I',
          passed: Boolean(espTel?.powered),
          measuredText: espTel?.powered ? '3.3 V Online' : 'OFF',
          targetText: '3.3 V ON',
        },
        {
          id: 'dht22-on',
          labelFa: 'تغذیه و خوانش زنده سنسور DHT22',
          labelEn: 'DHT22 Powered & Reading Live',
          passed: Boolean(dhtTel?.powered),
          measuredText: dhtTel?.powered ? dhtTel.statusTextEn : 'Unpowered',
          targetText: '3.3–5 V Active',
        },
        {
          id: 'oled-live',
          labelFa: 'نمایش زنده دما و رطوبت روی OLED 0.96"',
          labelEn: 'Live Temp/RH Rendered on 3D OLED',
          passed: Boolean(oledTel?.powered && oledText.includes('°C')),
          measuredText: oledTel?.powered ? oledText : 'OLED OFF',
          targetText: 'Live °C / % RH',
        },
      ]);
    },
  },

  {
    id: 'lab-15-arduino-motion-alarm',
    number: 15,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-15',
    titleFa: 'آزمایش ۱۵: دزدگیر هوشمند PIR + رله ۵ ولت + بازر',
    titleEn: 'Lab 15: Arduino PIR Motion Alarm + Relay + Buzzer',
    subtitleFa: 'تشخیص حرکت با HC-SR501 و فعال‌سازی هم‌زمان رله SPDT (COM↔NO) و بازر آلارم $2.4\\,\\mathrm{kHz}$',
    subtitleEn: 'Detect motion on HC-SR501 PIR so Arduino Uno energizes both a 5 V SPDT Relay & 2.4 kHz Buzzer',
    theoryFa:
      'سنسور مادون‌قرمز پسیو HC-SR501 با تشخیص جابه‌جایی حرارتی، پایه OUT را به $3.3\\,\\mathrm{V}$ (HIGH) می‌رساند. آردوینو Uno این سیگنال را روی پایه D2 قرائت کرده و هم‌زمان رله ۱ کاناله ۵ ولت (D7) و بازر پیزو فعال $2.4\\,\\mathrm{kHz}$ (D8) را تحریک می‌نماید.',
    theoryEn:
      'When HC-SR501 detects infrared motion, OUT asserts $3.3\\,\\mathrm{V}$ HIGH into Arduino D2. Motion Alarm firmware drives D7 (closing the 5 V Songle Relay COM↔NO contact) and D8 (sounding the $2.4\\,\\mathrm{kHz}$ Active Buzzer).',
    stepsFa: [
      'آردوینو Uno (برنامه Motion Alarm) را سمت چپ و ماژول رله ۵ ولت را سمت راست بردبورد بگذارید.',
      'سنسور PIR (E18) و بازر فعال ۵ ولت (E36) را روی بردبورد نصب و تغذیه 5V/GND را وصل کنید.',
      'خروجی PIR OUT را به D2، پایه D7 را به IN رله و پایه D8 را به IO بازر سیم‌کشی کنید.',
      'تشخیص حرکت را روی سنسور PIR فعال کرده و تحریک رله و صدای بازر را تأیید کنید.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (Motion Alarm) on the left and the 1-Ch 5 V Relay on the right.',
      'Insert PIR HC-SR501 (E18) and 5 V Buzzer (E36) and wire 5 V & GND rails.',
      'Connect PIR OUT → D2, D7 → Relay IN, and D8 → Buzzer IO.',
      'Toggle Motion Detected on PIR1 in Inspector to verify Relay & Buzzer activation.',
    ],
    expectedOutputFa: 'روشن شدن LED سبز رله (بسته‌شدن COM↔NO) و فعال‌شدن بازر $2.4\\,\\mathrm{kHz}$ هنگام تشخیص حرکت.',
    expectedOutputEn: 'PIR OUT HIGH → Relay energized (COM↔NO closed) & 2.4 kHz Active Buzzer sounding.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-pir-hcsr501', labelFa: 'سنسور حرکت PIR HC-SR501', labelEn: 'PIR HC-SR501 Motion Sensor', qty: 1 },
      { catalogId: 'module-relay-1ch', labelFa: 'ماژول رله ۱ کاناله ۵ ولت', labelEn: '1-Ch 5V Relay Module', qty: 1 },
      { catalogId: 'actuator-buzzer-5v', labelFa: 'ماژول بازر فعال ۵ ولت', labelEn: '5V Active Buzzer Module', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.145, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'motion-alarm' }),
        },
        {
          catalogId: 'sensor-pir-hcsr501',
          designator: 'PIR1',
          anchorHole: 'E18',
          iotConfig: iot({ motionDetected: true }),
        },
        {
          catalogId: 'actuator-buzzer-5v',
          designator: 'BZ1',
          anchorHole: 'E36',
          iotConfig: iot({ manualTest: false }),
        },
        {
          catalogId: 'module-relay-1ch',
          designator: 'K1',
          benchPos: [0.14, 0.05],
          iotConfig: iot({ manualTest: false }),
        },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'T+13', toHole: 'A17', color: 'red' },
        { fromHole: 'B-15', toHole: 'A19', color: 'black' },
        { fromHole: 'A18', toCompPin: ['MCU1', 'D2'], color: 'purple' },
        { fromHole: 'T+30', toHole: 'A35', color: 'red' },
        { fromHole: 'B-32', toHole: 'A37', color: 'black' },
        { fromCompPin: ['MCU1', 'D8'], toHole: 'C36', color: 'orange' },
        { fromHole: 'T+44', toCompPin: ['K1', 'VCC'], color: 'red' },
        { fromHole: 'B-44', toCompPin: ['K1', 'GND'], color: 'black' },
        { fromCompPin: ['MCU1', 'D7'], toCompPin: ['K1', 'IN'], color: 'green' },
      ],
    }),
    verify(ctx) {
      const pir = ctx.components.find((c) => c.catalogId === 'sensor-pir-hcsr501');
      const relay = ctx.components.find((c) => c.catalogId === 'module-relay-1ch');
      const buzzer = ctx.components.find((c) => c.catalogId === 'actuator-buzzer-5v');
      const pirTel = pir ? ctx.simResult.iotTelemetry?.[pir.id] : undefined;
      const relayTel = relay ? ctx.simResult.iotTelemetry?.[relay.id] : undefined;
      const buzzerTel = buzzer ? ctx.simResult.iotTelemetry?.[buzzer.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'pir-motion',
          labelFa: 'تشخیص حرکت توسط سنسور PIR (3.3V)',
          labelEn: 'PIR Motion Detected (OUT HIGH)',
          passed: Boolean(pirTel?.powered && pirTel?.gpioHighlights?.OUT),
          measuredText: pirTel?.powered ? pirTel.statusTextEn : 'OFF',
          targetText: 'MOTION HIGH',
        },
        {
          id: 'relay-closed',
          labelFa: 'تحریک رله ۵ ولت (COM↔NO)',
          labelEn: '5V Relay Energized (COM↔NO Closed)',
          passed: Boolean(relayTel?.relayClosed),
          measuredText: relayTel?.relayClosed ? 'CLOSED (NO)' : 'OPEN (NC)',
          targetText: 'Energized ON',
        },
        {
          id: 'buzzer-active',
          labelFa: 'فعال‌شدن بازر آلارم ۲.۴ کیلوهرتز',
          labelEn: '5V Active Buzzer Sounding (2.4 kHz)',
          passed: Boolean(buzzerTel?.buzzerActive),
          measuredText: buzzerTel?.buzzerActive ? '2.4 kHz ON' : 'OFF',
          targetText: 'Buzzer ON',
        },
      ]);
    },
  },

  {
    id: 'lab-16-hcsr04-radar-lcd',
    number: 16,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-16',
    titleFa: 'آزمایش ۱۶: رادار اولتراسونیک واقعی HC-SR04 + دیوار سه‌بعدی + LCD',
    titleEn: 'Lab 16: HC-SR04 3D Raycast Radar + Reflector Wall + LCD 16×4',
    subtitleFa: 'فاصله‌سنجی سه‌بعدی پرتو اولتراسونیک به صفحه بازتابنده فیزیکی ($d = \\frac{c \\cdot t}{2}$) و نمایش روی LCD و RIGOL',
    subtitleEn: 'Real 3D ultrasonic raycast to a movable reflector wall ($d = \\frac{c \\cdot t}{2}$) on LCD 16×4 & RIGOL CH1',
    theoryFa:
      'سنسور HC-SR04 پرتو آکوستیک $40\\,\\mathrm{kHz}$ را در امتداد محور $+Z$ ارسال کرده و با پرتو‌یابی سه‌بعدی واقعی فاصله تا نزدیک‌ترین جسم فیزیکی روی میز کار (صفحه بازتابنده TARGET1) را محاسبه می‌کند: $d = \\frac{v_s \\cdot t_{\\mathrm{echo}}}{2}$ که در آن $v_s \\approx 343\\,\\mathrm{m/s}$ ($58\\,\\mu\\mathrm{s/cm}$). با جابه‌جایی دیوار سه‌بعدی، عدد LCD 16×4 و عرض پالس ECHO روی RIGOL زنده تغییر می‌کنند.',
    theoryEn:
      'HC-SR04 casts a real $40\\,\\mathrm{kHz}$ forward $+Z$ acoustic beam against physical 3D scene objects on the workbench (TARGET1 reflector wall), returning an ECHO pulse of width $t_{\\mathrm{echo}} = \\frac{2d}{v_s} \\approx 58\\,\\mu\\mathrm{s/cm}$. Dragging or deleting the 3D wall updates LCD 16×4 & RIGOL CH1 in real time.',
    stepsFa: [
      'آردوینو Uno (برنامه Ultrasonic Radar) و نمایشگر LCD 16×4 سبز را در دو سوی بردبورد قرار دهید.',
      'سنسور HC-SR04 را در I30 نصب کرده و دیوار بازتابنده سه‌بعدی (obj-wall) را روبه‌روی آن در فاصله ~۱۵ سانتی‌متری قرار دهید.',
      'تغذیه 5V/GND، پایه‌های D9→TRIG، D10→ECHO، کنترل LCD (D12/D11) و پراب RIGOL CH1 (F31) را متصل کنید.',
      'دیوار سه‌بعدی را روی میز کار جلو و عقب بکشید تا تغییر لحظه‌ای فاصله روی LCD و موج ECHO را مشاهده کنید.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (Ultrasonic Radar) on the left and LCD 16×4 Green on the right.',
      'Seat HC-SR04 at I30 and position the 3D Reflector Wall (TARGET1) directly in front at ~15 cm.',
      'Wire 5 V/GND rails, D9→TRIG, D10→ECHO, LCD RS/E (D12/D11), and RIGOL CH1 to F31.',
      'Move the 3D wall in the viewport to watch real raycast distance & ECHO pulse width update live!',
    ],
    expectedOutputFa: 'قرائت واقعی فاصله دیوار سه‌بعدی (~۱۵.۸ سانتی‌متر) روی ماتریس ۵×۸ نمایشگر LCD 16×4 و پالس ECHO روی RIGOL.',
    expectedOutputEn: 'Live raycast distance (~15.8 cm) on 5×8 LCD 16×4 alongside the live ECHO pulse on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-hcsr04', labelFa: 'سنسور فاصله‌سنج HC-SR04', labelEn: 'HC-SR04 Ultrasonic Sensor', qty: 1 },
      { catalogId: 'obj-wall', labelFa: 'دیوار بازتابنده سه‌بعدی (هدف)', labelEn: '3D Reflector Wall Target', qty: 1 },
      { catalogId: 'lcd-16x4-green', labelFa: 'نمایشگر ماتریسی LCD 16×4 سبز', labelEn: '16×4 Backlit Green LCD', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
    ],
    buildPreset: () => ({
      sceneObjects: [{ catalogId: 'obj-wall', label: 'TARGET1', x: hcsr04WorldX(30), z: 0.21 }],
      useRigol: {
        ch1Hole: 'J31',
        ch1VScale: 2,
        ch1OffsetDivs: -1.5,
        timeScaleUs: 5000,
        trigLevel: 2.5,
        selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
      },
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.15, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'ultrasonic-lcd' }),
        },
        {
          catalogId: 'sensor-hcsr04',
          designator: 'SONAR1',
          anchorHole: 'G30',
          iotConfig: iot({ showBeam: true }),
        },
        {
          catalogId: 'lcd-16x4-green',
          designator: 'LCD1',
          benchPos: [0.155, 0.04],
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'T+25', toHole: 'I29', color: 'red' },
        { fromHole: 'B-28', toHole: 'I32', color: 'black' },
        { fromCompPin: ['MCU1', 'D9'], toHole: 'I30', color: 'yellow' },
        { fromCompPin: ['MCU1', 'D10'], toHole: 'I31', color: 'blue' },
        { fromHole: 'T+45', toCompPin: ['LCD1', 'VDD'], color: 'red' },
        { fromHole: 'B-45', toCompPin: ['LCD1', 'VSS'], color: 'black' },
        { fromHole: 'T+47', toCompPin: ['LCD1', 'A'], color: 'orange' },
        { fromHole: 'B-47', toCompPin: ['LCD1', 'K'], color: 'black' },
        { fromCompPin: ['MCU1', 'D12'], toCompPin: ['LCD1', 'RS'], color: 'green' },
        { fromCompPin: ['MCU1', 'D11'], toCompPin: ['LCD1', 'E'], color: 'purple' },
        { fromCompPin: ['MCU1', 'D5'], toCompPin: ['LCD1', 'D4'], color: 'yellow' },
        { fromCompPin: ['MCU1', 'D4'], toCompPin: ['LCD1', 'D5'], color: 'orange' },
        { fromCompPin: ['MCU1', 'D3'], toCompPin: ['LCD1', 'D6'], color: 'blue' },
        { fromCompPin: ['MCU1', 'D2'], toCompPin: ['LCD1', 'D7'], color: 'white' },
      ],
    }),
    verify(ctx) {
      const sonar = ctx.components.find((c) => c.catalogId === 'sensor-hcsr04');
      const lcd = ctx.components.find((c) => c.catalogId === 'lcd-16x4-green');
      const sonarTel = sonar ? ctx.simResult.iotTelemetry?.[sonar.id] : undefined;
      const lcdTel = lcd ? ctx.simResult.iotTelemetry?.[lcd.id] : undefined;
      const lcdText = (lcdTel?.lcdLines ?? []).join(' ');
      const dist = sonarTel?.distanceCm;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'sonar-raycast',
          labelFa: 'پرتو‌یابی زنده HC-SR04 روی دیوار سه‌بعدی (10–25 cm)',
          labelEn: 'HC-SR04 Live 3D Raycast Hit (10–25 cm)',
          passed: Boolean(sonarTel?.powered && typeof dist === 'number' && dist >= 8 && dist <= 30),
          measuredText: sonarTel?.powered
            ? typeof dist === 'number'
              ? `${dist.toFixed(1)} cm`
              : 'Out of Range'
            : 'Unpowered',
          targetText: '8–30 cm Hit',
        },
        {
          id: 'lcd-radar',
          labelFa: 'نمایش فاصله روی LCD 16×4 ماتریسی',
          labelEn: 'Live Distance Rendered on LCD 16×4',
          passed: Boolean(lcdTel?.powered && lcdTel.lcdBacklightOn && lcdText.includes('cm')),
          measuredText: lcdTel?.powered ? (lcdTel.lcdLines?.[1]?.trim() ?? 'ON') : 'LCD OFF',
          targetText: 'DIST: xx.x cm',
        },
        checkRigolCh1Criterion(ctx, {
          id: 'echo-wave',
          labelFa: 'پالس ECHO اولتراسونیک روی RIGOL CH1',
          labelEn: 'HC-SR04 ECHO Pulse on RIGOL CH1',
          targetText: 'Vpp ≥ 3.5 V · f ≈ 33 Hz',
          minVpp: 3.5,
          minFreqHz: 20,
          maxFreqHz: 55,
        }),
      ]);
    },
  },

  {
    id: 'lab-17-soil-auto-irrigation',
    number: 17,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-17',
    titleFa: 'آزمایش ۱۷: سیستم آبیاری هوشمند خاک + رله + پمپ موتور DC',
    titleEn: 'Lab 17: Soil Moisture Auto-Irrigation (Relay + FA-130 DC Pump Motor)',
    subtitleFa: 'تشخیص خشکی خاک (۲۲٪) با سنسور YL-69 و راه‌اندازی واقعی موتور پمپ FA-130 از طریق کنتاکت رله',
    subtitleEn: 'Detect dry soil (22%) with YL-69 so Arduino closes the 5 V Relay to spin the FA-130 DC pump motor',
    theoryFa:
      'در خاک خشک ($22\\% < 50\\%$)، مقایسه‌گر LM393 روی ماژول YL-69 پایه DO را به $5\\,\\mathrm{V}$ می‌رساند. آردوینو Uno این وضعیت را روی D2 خوانده و از طریق پایه D7 رله ۵ ولت را وصل می‌کند (کنتاکت COM↔NO در MNA به $50\\,\\mathrm{m\\Omega}$ می‌رسد) تا جریان مستقیم حدود $I = \\frac{5\\,\\mathrm{V}}{12\\,\\Omega} \\approx 410\\,\\mathrm{mA}$ از موتور براش‌دار FA-130 عبور کرده و شفت پمپ با سرعت بالا بچرخد.',
    theoryEn:
      'In dry soil ($22\\% < 50\\%$), the YL-69 LM393 comparator asserts DO HIGH into Arduino D2. Arduino energizes D7 to close the 5 V Relay contact (COM↔NO = $50\\,\\mathrm{m\\Omega}$), delivering $\\approx 410\\,\\mathrm{mA}$ to spin the FA-130 brushed DC pump motor.',
    stepsFa: [
      'آردوینو Uno (برنامه Soil Auto-Irrigation) را سمت چپ و ماژول رله و موتور DC FA-130 را سمت راست بردبورد بگذارید.',
      'سنسور رطوبت خاک YL-69 را در E16 نصب کرده و رطوبت را روی ۲۲٪ (خاک خشک) تنظیم کنید.',
      'DO را به D2، AO را به A0، D7 را به IN رله و مسیر قدرت 5V → COM → NO → MOT1(+) → MOT1(−) → GND را ببندید.',
      'چرخش زنده شفت موتور پمپ را مشاهده کرده و سپس رطوبت را بالای ۵۰٪ ببرید تا پمپ خودکار متوقف شود.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (Soil Auto-Irrigation) on the left and Relay + FA-130 DC Motor on the right.',
      'Insert Soil Moisture Sensor at E16 set to 22% moisture (dry soil).',
      'Wire DO→D2, AO→A0, D7→Relay IN, and power path 5 V → Relay COM → NO → MOT1(+) → MOT1(−) → GND.',
      'Watch the FA-130 motor shaft spin live; raise soil moisture above 50% in Inspector to stop the pump!',
    ],
    expectedOutputFa: 'تشخیص خاک خشک، وصل شدن رله ۵ ولت و چرخش زنده موتور پمپ FA-130 با سرعت بالای ۵۰۰۰ دور بر دقیقه.',
    expectedOutputEn: 'Dry soil triggers Relay COM↔NO closed, spinning the FA-130 pump motor cleanly (> 5,000 RPM).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-soil-moisture', labelFa: 'سنسور رطوبت خاک YL-69', labelEn: 'Soil Moisture Sensor', qty: 1 },
      { catalogId: 'module-relay-1ch', labelFa: 'ماژول رله ۱ کاناله ۵ ولت', labelEn: '1-Ch 5V Relay Module', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور DC پمپ FA-130', labelEn: 'FA-130 Brushed DC Pump Motor', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.15, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'soil-irrigation' }),
        },
        {
          catalogId: 'sensor-soil-moisture',
          designator: 'MOIST1',
          anchorHole: 'F16',
          iotConfig: iot({ moisturePct: 22, thresholdPct: 50 }),
        },
        {
          catalogId: 'module-relay-1ch',
          designator: 'K1',
          benchPos: [0.145, -0.02],
          iotConfig: iot({ manualTest: false }),
        },
        {
          catalogId: 'motor-dc-fa130',
          designator: 'MOT1',
          benchPos: [0.145, 0.1],
        },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'T+12', toHole: 'I15', color: 'red' },
        { fromHole: 'B-8', toHole: 'I16', color: 'black' },
        { fromHole: 'I17', toCompPin: ['MCU1', 'D2'], color: 'green' },
        { fromHole: 'I18', toCompPin: ['MCU1', 'A0'], color: 'yellow' },
        { fromHole: 'T+42', toCompPin: ['K1', 'VCC'], color: 'red' },
        { fromHole: 'B-42', toCompPin: ['K1', 'GND'], color: 'black' },
        { fromCompPin: ['MCU1', 'D7'], toCompPin: ['K1', 'IN'], color: 'purple' },
        { fromHole: 'T+46', toCompPin: ['K1', 'COM'], color: 'orange' },
        { fromCompPin: ['K1', 'NO'], toCompPin: ['MOT1', '+'], color: 'blue' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B-46', color: 'black' },
      ],
    }),
    verify(ctx) {
      const soil = ctx.components.find((c) => c.catalogId === 'sensor-soil-moisture');
      const relay = ctx.components.find((c) => c.catalogId === 'module-relay-1ch');
      const soilTel = soil ? ctx.simResult.iotTelemetry?.[soil.id] : undefined;
      const relayTel = relay ? ctx.simResult.iotTelemetry?.[relay.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'soil-dry',
          labelFa: 'تشخیص خاک خشک توسط سنسور YL-69',
          labelEn: 'Soil Moisture Sensor Powered & Dry Detected',
          passed: Boolean(soilTel?.powered && soilTel.statusTextEn.includes('Dry')),
          measuredText: soilTel?.powered ? soilTel.statusTextEn : 'Unpowered',
          targetText: 'Dry (< Threshold)',
        },
        {
          id: 'relay-pump',
          labelFa: 'وصل شدن رله پمپ آبیاری (COM↔NO)',
          labelEn: 'Irrigation Relay Energized (COM↔NO Closed)',
          passed: Boolean(relayTel?.relayClosed),
          measuredText: relayTel?.relayClosed ? 'CLOSED (NO)' : 'OPEN (NC)',
          targetText: 'Energized ON',
        },
        checkMotorCriterion(ctx, {
          id: 'pump-motor-spin',
          labelFa: 'چرخش زنده موتور پمپ DC FA-130',
          labelEn: 'FA-130 DC Pump Motor Spinning Live',
          minAbsRpm: 1500,
          minVoltageAbs: 2.0,
          targetText: '≥ 1500 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-18-rfid-door-lock',
    number: 18,
    track: 'modules',
    difficulty: 'hard',
    schematicId: 'lab-18',
    titleFa: 'آزمایش ۱۸: قفل درب هوشمند RFID RC522 + سروو SG90 + OLED',
    titleEn: 'Lab 18: RFID RC522 Smart Door Lock + Servo SG90 + OLED',
    subtitleFa: 'احراز هویت کارت $13.56\\,\\mathrm{MHz}$ روی تغذیه $3.3\\,\\mathrm{V}$، باز شدن زبانه قفل به $90^\\circ$ و پیام GRANTED',
    subtitleEn: 'Authenticate an authorized 13.56 MHz RFID card to unlock SG90 to $90^\\circ$ & display GRANTED on OLED',
    theoryFa:
      'ماژول کارت‌خوان MFRC522 منحصراً با تغذیه $3.3\\,\\mathrm{V}$ کار می‌کند و هنگام شناسایی تگ مجاز (A4:7F:12:9C) سیگنال SPI/MISO را به آردوینو ارسال می‌نماید. آردوینو قفل سروو SG90 روی D9 را به زاویه $90^\\circ$ چرخانده، LED سبز تأیید (D6) را روشن و پیام GRANTED را روی OLED پیکسلی نمایش می‌دهد.',
    theoryEn:
      'Powered strictly at $3.3\\,\\mathrm{V}$, the MFRC522 detects an authorized tag (A4:7F:12:9C) and notifies Arduino D12 (MISO). Arduino swings the SG90 deadbolt on D9 to $90^\\circ$ (unlocked), illuminates LED-GREEN on D6, and renders GRANTED on the SSD1306 OLED.',
    stepsFa: [
      'آردوینو Uno (برنامه RFID Smart Lock)، ماژول RFID-RC522 و سروو SG90 را در اطراف بردبورد بچینید.',
      'نمایشگر OLED 0.96" (F42)، مقاومت $330\\,\\Omega$ (E16–E22) و LED سبز (C22–C25) را روی بردبورد نصب کنید.',
      'ماژول RFID را منحصراً به 3V3 و GND2، و کامل باس SPI (SDA→D10، MOSI→D11، MISO→D12، SCK→D13، IRQ→D2)، D9→سروو، D6→LED سبز و SCL/SDA نمایشگر را متصل کنید.',
      'حالت کارت مجاز/غیرمجاز را در Inspector تغییر دهید تا باز و بسته شدن قفل را ببینید.',
    ],
    stepsEn: [
      'Place Arduino Uno (RFID Smart Lock), RFID-RC522, and SG90 Servo beside the breadboard.',
      'Mount OLED 0.96" (F42), 330 Ω resistor (E16–E22), and Green LED (C22–C25).',
      'Power RFID strictly from Arduino 3V3 & GND2; wire the full 4-line SPI bus (SDA→D10, MOSI→D11, MISO→D12, SCK→D13, IRQ→D2), D9→Servo, D6→Green LED, and I2C SCL/SDA.',
      'Toggle RFID tag state in Inspector to test Authorized vs Unknown access live!',
    ],
    expectedOutputFa: 'چرخش سروو SG90 به $90^\\circ$، روشن شدن LED سبز و نمایش پیام GRANTED روی صفحه OLED.',
    expectedOutputEn: 'SG90 unlocks to 90°, Green LED illuminates, and 1-bit OLED renders GRANTED.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'rfid-rc522', labelFa: 'کارت‌خوان RFID-RC522', labelEn: 'RFID-RC522 13.56MHz Reader', qty: 1 },
      { catalogId: 'actuator-servo-sg90', labelFa: 'سروو موتور SG90', labelEn: 'SG90 Micro Servo', qty: 1 },
      { catalogId: 'oled-096-i2c', labelFa: 'نمایشگر OLED 0.96" I2C', labelEn: '0.96" I2C OLED Display', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز تأیید', labelEn: '5mm Green Access LED', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.15, 0.055],
          iotConfig: iot({ usbPowered: true, program: 'rfid-lock' }),
        },
        {
          catalogId: 'rfid-rc522',
          designator: 'RF1',
          benchPos: [-0.15, -0.055],
          iotConfig: iot({ cardPresent: 'authorized' }),
        },
        {
          catalogId: 'actuator-servo-sg90',
          designator: 'SRV1',
          benchPos: [0.145, 0.05],
          iotConfig: iot({ manualTest: false, manualAngleDeg: 0 }),
        },
        {
          catalogId: 'oled-096-i2c',
          designator: 'OLED1',
          anchorHole: 'F42',
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E16', pin2Hole: 'E22' },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'C22', pin2Hole: 'C25' },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromCompPin: ['MCU1', 'GND_DIG'], toHole: 'T-4', color: 'black' },
        { fromCompPin: ['MCU1', '3V3'], toCompPin: ['RF1', '3V3'], color: 'orange' },
        { fromCompPin: ['MCU1', 'GND2'], toCompPin: ['RF1', 'GND'], color: 'black' },
        { fromCompPin: ['RF1', 'MISO'], toCompPin: ['MCU1', 'D12'], color: 'blue' },
        { fromCompPin: ['RF1', 'MOSI'], toCompPin: ['MCU1', 'D11'], color: 'orange' },
        { fromCompPin: ['RF1', 'SCK'], toCompPin: ['MCU1', 'D13'], color: 'green' },
        { fromCompPin: ['RF1', 'SDA'], toCompPin: ['MCU1', 'D10'], color: 'yellow' },
        { fromCompPin: ['RF1', 'IRQ'], toCompPin: ['MCU1', 'D2'], color: 'purple' },
        { fromHole: 'T+46', toCompPin: ['SRV1', 'VCC'], color: 'red' },
        { fromHole: 'B-46', toCompPin: ['SRV1', 'GND'], color: 'black' },
        { fromCompPin: ['MCU1', 'D9'], toCompPin: ['SRV1', 'PWM'], color: 'yellow' },
        { fromHole: 'T+42', toHole: 'I42', color: 'red' },
        { fromHole: 'T-41', toHole: 'I41', color: 'black' },
        { fromCompPin: ['MCU1', 'SCL'], toHole: 'J43', color: 'yellow' },
        { fromCompPin: ['MCU1', 'SDA'], toHole: 'J44', color: 'green' },
        { fromCompPin: ['MCU1', 'D6'], toHole: 'A16', color: 'green' },
        { fromHole: 'A25', toHole: 'B-25', color: 'black' },
      ],
    }),
    verify(ctx) {
      const rfid = ctx.components.find((c) => c.catalogId === 'rfid-rc522');
      const srv = ctx.components.find((c) => c.catalogId === 'actuator-servo-sg90');
      const oled = ctx.components.find((c) => c.catalogId === 'oled-096-i2c');
      const rfidTel = rfid ? ctx.simResult.iotTelemetry?.[rfid.id] : undefined;
      const srvTel = srv ? ctx.simResult.iotTelemetry?.[srv.id] : undefined;
      const oledTel = oled ? ctx.simResult.iotTelemetry?.[oled.id] : undefined;
      const angle = srvTel?.servoAngleDeg ?? -1;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'rfid-auth',
          labelFa: 'احراز هویت کارت مجاز روی RFID-RC522 (3.3V)',
          labelEn: 'RFID-RC522 Powered (3.3V) & Authorized Tag Read',
          passed: Boolean(rfidTel?.powered && rfidTel.statusTextEn.includes('Authorized')),
          measuredText: rfidTel?.powered ? rfidTel.statusTextEn : 'Unpowered',
          targetText: 'Authorized UID',
        },
        {
          id: 'servo-unlock',
          labelFa: 'باز شدن قفل سروو SG90 روی زاویه ۹۰°',
          labelEn: 'SG90 Door Lock Servo Unlocked at 90°',
          passed: Boolean(srvTel?.powered && angle >= 80 && angle <= 100),
          measuredText: srvTel?.powered ? `${angle}°` : 'Unpowered',
          targetText: '90° (Unlocked)',
        },
        {
          id: 'oled-granted',
          labelFa: 'نمایش پیام GRANTED روی OLED پیکسلی',
          labelEn: 'GRANTED Displayed on 1-Bit Binary OLED',
          passed: Boolean(oledTel?.powered && oledTel.oledData?.primaryText.includes('GRANTED')),
          measuredText: oledTel?.powered ? (oledTel.oledData?.primaryText ?? 'ON') : 'OLED OFF',
          targetText: 'GRANTED',
        },
        checkComponentMetricCriterion(ctx, {
          id: 'access-led-green',
          catalogId: 'led-green',
          metric: 'ledBrightness',
          min: 0.3,
          unit: '%',
          labelFa: 'روشن شدن LED سبز تأیید دسترسی',
          labelEn: 'Green Access Granted LED Lit',
          targetText: '≥ 30% Brightness',
        }),
      ]);
    },
  },

  {
    id: 'lab-19-esp32-ultrasonic-alarm',
    number: 19,
    track: 'modules',
    difficulty: 'hard',
    schematicId: 'lab-19',
    titleFa: 'آزمایش ۱۹: هشدار نزدیکی مانع سه‌بعدی ESP32 + HC-SR04 + بازر + OLED',
    titleEn: 'Lab 19: ESP32 3D Proximity Alarm (HC-SR04 + Cube + Buzzer + OLED)',
    subtitleFa: 'پرتو‌یابی سه‌بعدی مکعب فیزیکی زیر $25\\,\\mathrm{cm}$ با ESP32، فعال‌سازی بازر $2.4\\,\\mathrm{kHz}$ و هشدار OLED',
    subtitleEn: 'ESP32 raycasts a movable 3D cube < $25\\,\\mathrm{cm}$ via HC-SR04 to trigger Buzzer, Yellow LED & OLED',
    theoryFa:
      'برد ESP32 DevKit V1 از طریق USB تغذیه $5\\,\\mathrm{V}$ (VIN) را برای HC-SR04 و بازر و تغذیه $3.3\\,\\mathrm{V}$ را برای نمایشگر I2C OLED تأمین می‌کند. هنگامی که مکعب فیزیکی سه‌بعدی (OBJ1) در فاصله کمتر از $25\\,\\mathrm{cm}$ جلوی سنسور قرار گیرد (~۱۳.۶ cm)، ESP32 پایه‌های D4 (بازر) و D19 (LED هشدار زرد) را فعال کرده و پیام ALARM! را روی OLED نمایش می‌دهد.',
    theoryEn:
      'ESP32 supplies $5\\,\\mathrm{V}$ (VIN) to HC-SR04 & Active Buzzer and $3.3\\,\\mathrm{V}$ to the I2C OLED. When the physical 3D cube (OBJ1) sits within $25\\,\\mathrm{cm}$ (~13.6 cm), ESP32 fires D4 (2.4 kHz Buzzer), lights D19 (Yellow LED), and prints ALARM! on the OLED.',
    stepsFa: [
      'ESP32 DevKit V1 (برنامه Proximity Alarm) را در B9 نصب کنید.',
      'مقاومت $220\\,\\Omega$ و LED زرد، سنسور HC-SR04 در I36، بازر ۵ ولت در E48 و OLED در F56 را نصب کنید.',
      'مکعب سه‌بعدی (OBJ1) را دقیقاً جلوی سنسور HC-SR04 در فاصله کمتر از ۲۵ سانتی‌متر قرار دهید.',
      'مکعب را با موس دورتر از ۲۵ سانتی‌متر بکشید تا ببینید آلارم صوتی خاموش و وضعیت OLED به CLEAR تغییر می‌کند.',
    ],
    stepsEn: [
      'Mount ESP32 DevKit V1 (Proximity Alarm) at B9 across rows B & I.',
      'Place 220 Ω + Yellow LED (cols 19–26), HC-SR04 at I36, 5 V Buzzer at E48, and OLED at F56.',
      'Position the 3D Cube (OBJ1) in front of HC-SR04 (< 25 cm) so real raycasting triggers the alarm.',
      'Drag OBJ1 beyond 25 cm (or delete it) to see the Buzzer silence and OLED flip to CLEAR live!',
    ],
    expectedOutputFa: 'تشخیص واقعی مکعب زیر $25\\,\\mathrm{cm}$، صدای بازر ۲.۴ kHz، روشن شدن LED زرد و نمایش فاصله + ALARM! روی OLED.',
    expectedOutputEn: '3D cube detected at ~13.6 cm (< 25 cm) -> 2.4 kHz Buzzer ON, Yellow LED lit & OLED ALARM!.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'esp32-devkit-v1', labelFa: 'برد ESP32 DevKit V1', labelEn: 'ESP32 DevKit V1 MCU', qty: 1 },
      { catalogId: 'sensor-hcsr04', labelFa: 'سنسور فاصله‌سنج HC-SR04', labelEn: 'HC-SR04 Ultrasonic Sensor', qty: 1 },
      { catalogId: 'obj-cube', labelFa: 'مکعب سه‌بعدی مانع (OBJ1)', labelEn: '3D Obstacle Cube (OBJ1)', qty: 1 },
      { catalogId: 'actuator-buzzer-5v', labelFa: 'ماژول بازر فعال ۵ ولت', labelEn: '5V Active Buzzer Module', qty: 1 },
      { catalogId: 'res-220', labelFa: 'مقاومت ۲۲۰ اهم', labelEn: '220 Ω Resistor', qty: 1 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد هشدار', labelEn: '5mm Yellow Warn LED', qty: 1 },
      { catalogId: 'oled-096-i2c', labelFa: 'نمایشگر OLED 0.96" I2C', labelEn: '0.96" I2C OLED Display', qty: 1 },
    ],
    buildPreset: () => ({
      sceneObjects: [{ catalogId: 'obj-cube', label: 'OBJ1', x: hcsr04WorldX(36), z: 0.2 }],
      components: [
        {
          catalogId: 'esp32-devkit-v1',
          designator: 'ESP1',
          anchorHole: 'B9',
          iotConfig: iot({ usbPowered: true, program: 'ultrasonic-alarm' }),
        },
        { catalogId: 'res-220', designator: 'R1', pin1Hole: 'E19', pin2Hole: 'E23' },
        { catalogId: 'led-yellow', designator: 'D1', pin1Hole: 'C23', pin2Hole: 'C26' },
        {
          catalogId: 'sensor-hcsr04',
          designator: 'SONAR1',
          anchorHole: 'G36',
          iotConfig: iot({ showBeam: true }),
        },
        {
          catalogId: 'actuator-buzzer-5v',
          designator: 'BZ1',
          anchorHole: 'E49',
          iotConfig: iot({ manualTest: false }),
        },
        {
          catalogId: 'oled-096-i2c',
          designator: 'OLED1',
          anchorHole: 'F59',
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
      ],
      wires: [
        { fromHole: 'J16', toHole: 'T+13', color: 'red' },
        { fromHole: 'A3', toHole: 'B-3', color: 'black' },
        { fromHole: 'J15', toHole: 'T-12', color: 'black' },
        { fromHole: 'A11', toHole: 'A19', color: 'yellow' },
        { fromHole: 'A26', toHole: 'B-21', color: 'black' },
        { fromHole: 'T+29', toHole: 'I35', color: 'red' },
        { fromHole: 'T-31', toHole: 'I38', color: 'black' },
        { fromHole: 'A10', toHole: 'I36', color: 'yellow' },
        { fromHole: 'A9', toHole: 'I37', color: 'green' },
        { fromHole: 'T+38', toHole: 'A48', color: 'red' },
        { fromHole: 'B-40', toHole: 'A50', color: 'black' },
        { fromHole: 'A6', toHole: 'C49', color: 'orange' },
        { fromHole: 'T-47', toHole: 'I58', color: 'black' },
        { fromHole: 'A2', toHole: 'J59', color: 'orange' },
        { fromHole: 'A15', toHole: 'I60', color: 'yellow' },
        { fromHole: 'A12', toHole: 'J61', color: 'blue' },
      ],
    }),
    verify(ctx) {
      const sonar = ctx.components.find((c) => c.catalogId === 'sensor-hcsr04');
      const buzzer = ctx.components.find((c) => c.catalogId === 'actuator-buzzer-5v');
      const oled = ctx.components.find((c) => c.catalogId === 'oled-096-i2c');
      const sonarTel = sonar ? ctx.simResult.iotTelemetry?.[sonar.id] : undefined;
      const buzzerTel = buzzer ? ctx.simResult.iotTelemetry?.[buzzer.id] : undefined;
      const oledTel = oled ? ctx.simResult.iotTelemetry?.[oled.id] : undefined;
      const dist = sonarTel?.distanceCm;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'sonar-close',
          labelFa: 'تشخیص مکعب سه‌بعدی (<25 cm) روی HC-SR04',
          labelEn: 'HC-SR04 Raycasts Close 3D Cube (< 25 cm)',
          passed: Boolean(sonarTel?.powered && typeof dist === 'number' && dist < 25),
          measuredText: sonarTel?.powered
            ? typeof dist === 'number'
              ? `${dist.toFixed(1)} cm`
              : 'Out of Range'
            : 'Unpowered',
          targetText: '< 25 cm',
        },
        {
          id: 'proximity-buzzer',
          labelFa: 'فعال‌شدن بازر هشدار ۲.۴ کیلوهرتز',
          labelEn: 'Proximity Alarm Buzzer Sounding (2.4 kHz)',
          passed: Boolean(buzzerTel?.buzzerActive),
          measuredText: buzzerTel?.buzzerActive ? '2.4 kHz ON' : 'OFF',
          targetText: 'Buzzer ON',
        },
        checkComponentMetricCriterion(ctx, {
          id: 'warn-led-yellow',
          catalogId: 'led-yellow',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          labelFa: 'روشن‌شدن LED زرد هشدار از ESP32 D19',
          labelEn: 'Yellow Warning LED Lit From ESP32 D19',
          targetText: '≥ 25% Brightness',
        }),
        {
          id: 'oled-proximity',
          labelFa: 'نمایش فاصله و هشدار روی OLED پیکسلی',
          labelEn: 'Live Proximity Alert on 1-Bit Binary OLED',
          passed: Boolean(oledTel?.powered && oledTel.oledData?.primaryText.includes('cm')),
          measuredText: oledTel?.powered ? (oledTel.oledData?.primaryText ?? 'ON') : 'OLED OFF',
          targetText: 'xx.x cm (ALARM!)',
        },
      ]);
    },
  },

  {
    id: 'lab-20-arduino-lcd-weather-station',
    number: 20,
    track: 'modules',
    difficulty: 'medium',
    schematicId: 'lab-20',
    titleFa: 'آزمایش ۲۰: ایستگاه هواشناسی آردوینو + DHT22 + LCD 16×4 + بازر',
    titleEn: 'Lab 20: Arduino Weather Station (DHT22 + LCD 16×4 + Overheat Alarm)',
    subtitleFa: 'قرائت زنده دما و رطوبت DHT22 روی نمایشگر کاراکتری ۵×۸ LCD 16×4 با آلارم دمای بالای $35^\\circ\\mathrm{C}$',
    subtitleEn: 'Render live DHT22 temperature & humidity on 5×8 HD44780 LCD 16×4 with automatic > $35^\\circ\\mathrm{C}$ alarm',
    theoryFa:
      'ایستگاه هواشناسی آردوینو داده‌های دیجیتال دما و رطوبت سنسور DHT22 را روی پایه D4 دریافت کرده و در ۴ سطر مستقل نمایشگر کاراکتری ۱۶×۴ سبز (ماتریس ۵×۸ واقعی) نمایش می‌دهد. با عبور دما از $35^\\circ\\mathrm{C}$، پیام ALERT: OVERHEAT! روی LCD ظاهر شده و بازر ۵ ولت (D8) به صدا در می‌آید.',
    theoryEn:
      'Arduino Uno polls the DHT22 sensor on D4 and drives 4 crisp 5×8 dot-matrix rows on the backlit green HD44780 LCD 16×4. Exceeding $35^\\circ\\mathrm{C}$ triggers ALERT: OVERHEAT! and sounds the 5 V Active Buzzer on D8.',
    stepsFa: [
      'آردوینو Uno (برنامه Weather Station LCD) را سمت چپ و نمایشگر LCD 16×4 را سمت راست بردبورد قرار دهید.',
      'سنسور DHT22 را در E20 و بازر فعال ۵ ولت را در E38 نصب کنید.',
      'تغذیه 5V/GND، پایه‌های D4→DHT22 DATA، D8→BZ1 IO و کامل باس ۴ بیتی LCD (D12→RS، D11→E، D7/D6/D5/D3→D4..D7) را متصل کنید.',
      'دمای DHT22 را در Inspector بالای ۳۵ درجه ببرید تا هشدار داغی و بوق بازر را تست کنید.',
    ],
    stepsEn: [
      'Place Arduino Uno R3 (Weather Station LCD) on the left and LCD 16×4 Green on the right.',
      'Insert DHT22 at E20 and 5 V Active Buzzer at E38 on the breadboard.',
      'Wire 5 V/GND to all modules plus D4→DHT22 DATA, D8→Buzzer IO, and the full 6-pin HD44780 LCD bus (D12→RS, D11→E, D7/D6/D5/D3→D4–D7).',
      'Slide DHT22 temperature past 35 °C in Inspector to test the automatic overheat buzzer!',
    ],
    expectedOutputFa: 'نمایش زنده دما (°C) و رطوبت (% RH) با فونت ۵×۸ روی LCD 16×4 سبز همراه با بازر مسلح هشدار دما.',
    expectedOutputEn: 'Live 5×8 LCD readout of °C & % RH plus armed 5 V overheat alarm buzzer (> 35 °C).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-dht22', labelFa: 'سنسور دما و رطوبت DHT22', labelEn: 'DHT22 Temp/Humidity Sensor', qty: 1 },
      { catalogId: 'lcd-16x4-green', labelFa: 'نمایشگر ماتریسی LCD 16×4 سبز', labelEn: '16×4 Backlit Green LCD', qty: 1 },
      { catalogId: 'actuator-buzzer-5v', labelFa: 'ماژول بازر فعال ۵ ولت', labelEn: '5V Active Buzzer Module', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.15, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'weather-lcd' }),
        },
        {
          catalogId: 'sensor-dht22',
          designator: 'SEN1',
          anchorHole: 'E20',
          iotConfig: iot({ temperatureC: 26.5, humidityPct: 54 }),
        },
        {
          catalogId: 'actuator-buzzer-5v',
          designator: 'BZ1',
          anchorHole: 'E38',
          iotConfig: iot({ manualTest: false }),
        },
        {
          catalogId: 'lcd-16x4-green',
          designator: 'LCD1',
          benchPos: [0.155, 0.04],
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
      ],
      wires: [
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+4', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-4', color: 'black' },
        { fromHole: 'T+16', toHole: 'A19', color: 'red' },
        { fromHole: 'B-18', toHole: 'A21', color: 'black' },
        { fromCompPin: ['MCU1', 'D4'], toHole: 'A20', color: 'green' },
        { fromHole: 'T+34', toHole: 'A37', color: 'red' },
        { fromHole: 'B-36', toHole: 'A39', color: 'black' },
        { fromCompPin: ['MCU1', 'D8'], toHole: 'C38', color: 'orange' },
        { fromHole: 'T+46', toCompPin: ['LCD1', 'VDD'], color: 'red' },
        { fromHole: 'B-46', toCompPin: ['LCD1', 'VSS'], color: 'black' },
        { fromHole: 'T+48', toCompPin: ['LCD1', 'A'], color: 'orange' },
        { fromHole: 'B-48', toCompPin: ['LCD1', 'K'], color: 'black' },
        { fromCompPin: ['MCU1', 'D12'], toCompPin: ['LCD1', 'RS'], color: 'blue' },
        { fromCompPin: ['MCU1', 'D11'], toCompPin: ['LCD1', 'E'], color: 'purple' },
        { fromCompPin: ['MCU1', 'D7'], toCompPin: ['LCD1', 'D4'], color: 'yellow' },
        { fromCompPin: ['MCU1', 'D6'], toCompPin: ['LCD1', 'D5'], color: 'orange' },
        { fromCompPin: ['MCU1', 'D5'], toCompPin: ['LCD1', 'D6'], color: 'green' },
        { fromCompPin: ['MCU1', 'D3'], toCompPin: ['LCD1', 'D7'], color: 'white' },
      ],
    }),
    verify(ctx) {
      const dht = ctx.components.find((c) => c.catalogId === 'sensor-dht22');
      const lcd = ctx.components.find((c) => c.catalogId === 'lcd-16x4-green');
      const buzzer = ctx.components.find((c) => c.catalogId === 'actuator-buzzer-5v');
      const dhtTel = dht ? ctx.simResult.iotTelemetry?.[dht.id] : undefined;
      const lcdTel = lcd ? ctx.simResult.iotTelemetry?.[lcd.id] : undefined;
      const buzzerTel = buzzer ? ctx.simResult.iotTelemetry?.[buzzer.id] : undefined;
      const lcdText = (lcdTel?.lcdLines ?? []).join(' ');
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'dht-weather-on',
          labelFa: 'تغذیه و خوانش زنده سنسور DHT22',
          labelEn: 'DHT22 Powered & Streaming Temp/RH',
          passed: Boolean(dhtTel?.powered),
          measuredText: dhtTel?.powered ? dhtTel.statusTextEn : 'Unpowered',
          targetText: '5V Active',
        },
        {
          id: 'lcd-weather-live',
          labelFa: 'نمایش دما و رطوبت روی LCD 16×4',
          labelEn: 'Live Temp & Humidity on 5×8 LCD 16×4',
          passed: Boolean(lcdTel?.powered && lcdTel.lcdBacklightOn && lcdText.includes('°C') && lcdText.includes('%')),
          measuredText: lcdTel?.powered ? (lcdTel.lcdLines?.[1]?.trim() ?? 'ON') : 'LCD OFF',
          targetText: 'TEMP °C / HUM %',
        },
        {
          id: 'overheat-buzzer-armed',
          labelFa: 'آماده‌به‌کار بودن بازر آلارم دمای بحرانی',
          labelEn: '5V Overheat Buzzer Powered & Armed',
          passed: Boolean(buzzerTel?.powered),
          measuredText: buzzerTel?.powered ? buzzerTel.statusTextEn : 'Unpowered',
          targetText: 'Armed (5V)',
        },
      ]);
    },
  },

  // =========================================================================
  // TRACK 3: CMOS DIGITAL LOGIC & HARDWARE CLOCKS (LABS #21–#30)
  // =========================================================================
  {
    id: 'lab-21-cmos-not-and-gates',
    number: 21,
    track: 'logic',
    difficulty: 'easy',
    schematicId: 'lab-21',
    titleFa: 'آزمایش ۲۱: گیت‌های منطقی CMOS پایه (NOT 74HC04 + AND 74HC08)',
    titleEn: 'Lab 21: CMOS Basic Logic Gates (74HC04 NOT + 74HC08 AND)',
    subtitleFa: 'تحقق تابع بولی $Y = \\overline{A} \\cdot E$ با کلید کشویی SPDT، آی‌سی‌های DIP-14 و LED خروجی سبز',
    subtitleEn: 'Implement $Y = \\overline{A} \\cdot E$ using an SPDT slide switch, SN74HC04N, SN74HC08N & Green LED',
    theoryFa:
      'خانواده CMOS سری 74HC با تغذیه $V_{CC} = 5.0\\,\\mathrm{V}$ و آستانه کلیدزنی میانی $V_{\\mathrm{th}} = 0.5\\,V_{CC} = 2.5\\,\\mathrm{V}$ کار می‌کند. در این مدار، کلید کشویی SS12D00 ورودی $A$ را به $0\\,\\mathrm{V}$ (LOW) متصل می‌کند؛ گیت NOT در SN74HC04N آن را به $5\\,\\mathrm{V}$ ($\\overline{A} = 1$) معکوس کرده و در گیت AND آی‌سی SN74HC08N با سیگنال فعال‌ساز $E = 1$ ترکیب می‌شود تا خروجی $Y = \\overline{A} \\cdot E = 1$ LED سبز را روشن کند.',
    theoryEn:
      'High-speed 74HC CMOS logic operates at $V_{CC} = 5.0\\,\\mathrm{V}$ with a mid-rail switching threshold $V_{\\mathrm{th}} = 2.5\\,\\mathrm{V}$. With SPDT switch SW1 pulling input $A$ LOW ($0\\,\\mathrm{V}$), SN74HC04N outputs $\\overline{A} = 1$ ($5\\,\\mathrm{V}$), enabling SN74HC08N ($Y = \\overline{A} \\cdot E = 1$) to light the Green LED.',
    stepsFa: [
      'کلید کشویی SS12D00 را در E10 قرار داده، پایه ۱ (A9) را به زمین B− و پایه ۲ (A11) را به T+ (+۵ ولت) متصل کنید.',
      'آی‌سی‌های SN74HC04N (در E16) و SN74HC08N (در E26) را روی شیار مرکزی نصب کرده و پایه‌های VCC و GND هر دو را به تغذیه ۵ ولت ببندید.',
      'پایه COM کلید را به 1A گیت NOT، خروجی 1Y آن را به 1A گیت AND و پایه 1B گیت AND را به +۵ ولت وصل کنید.',
      'مقاومت $330\\,\\Omega$ و LED سبز را از خروجی 1Y گیت AND به زمین ببندید و با جابه‌جایی کلید کشویی جدول صحت را تست کنید.',
    ],
    stepsEn: [
      'Place SS12D00 SPDT switch at E10; wire Throw 1 (A9) to GND and Throw 2 (A11) to +5 V.',
      'Straddle the trench with SN74HC04N (E16) and SN74HC08N (E26) and connect both VCC & GND rails.',
      'Wire SW1 COM → 74HC04 1A, 74HC04 1Y → 74HC08 1A, and tie 74HC08 1B HIGH (+5 V).',
      'Connect 330 Ω + Green LED from 74HC08 1Y to GND; toggle SW1 in Inspector to invert the LED live!',
    ],
    expectedOutputFa: 'با کلید در وضعیت LOW ($A=0$)، خروجی 74HC04 و 74HC08 برابر HIGH ($5\\,\\mathrm{V}$) شده و LED سبز می‌درخشد.',
    expectedOutputEn: 'With $A = 0$, 74HC04 1Y = HIGH, 74HC08 1Y = HIGH, and the Green output LED glows brightly.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sw-slide-spdt', labelFa: 'کلید کشویی سه‌پایه SS12D00', labelEn: 'SS12D00 SPDT Slide Switch', qty: 1 },
      { catalogId: 'ic-74hc04', labelFa: 'آی‌سی گیت NOT مدل SN74HC04N', labelEn: 'SN74HC04N Hex Inverter', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی گیت AND مدل SN74HC08N', labelEn: 'SN74HC08N Quad AND Gate', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز خروجی', labelEn: '5mm Green Logic LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'sw-slide-spdt', designator: 'SW1', anchorHole: 'E10', switchClosed: false },
        { catalogId: 'ic-74hc04', designator: 'U1', anchorHole: 'E16' },
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E26' },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E35', pin2Hole: 'E40' },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'D40', pin2Hole: 'D43' },
      ],
      wires: [
        { fromHole: 'B-8', toHole: 'A9', color: 'black' }, // SW1 Throw 1 = LOW (0V)
        { fromHole: 'T+8', toHole: 'A11', color: 'red' }, // SW1 Throw 2 = HIGH (5V)
        { fromHole: 'B10', toHole: 'B16', color: 'yellow' }, // SW1 COM -> 74HC04 1A
        { fromHole: 'T+14', toHole: 'J16', color: 'red' }, // U1 VCC
        { fromHole: 'B-18', toHole: 'A22', color: 'black' }, // U1 GND
        { fromHole: 'B17', toHole: 'B26', color: 'green' }, // U1 1Y -> U2 1A
        { fromHole: 'T+22', toHole: 'B27', color: 'red' }, // U2 1B = HIGH (Enable)
        { fromHole: 'T+20', toHole: 'J26', color: 'red' }, // U2 VCC
        { fromHole: 'B-26', toHole: 'A32', color: 'black' }, // U2 GND
        { fromHole: 'B28', toHole: 'A35', color: 'orange' }, // U2 1Y -> R1 -> LED
        { fromHole: 'A43', toHole: 'B-35', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'not-gate-high',
          catalogId: 'ic-74hc04',
          labelFa: 'خروجی HIGH گیت معکوس‌کننده 74HC04 (1Y=H)',
          labelEn: 'SN74HC04N Inverter Output HIGH (1Y=H)',
          expectedPins: { '1A': 'L', '1Y': 'H' },
          targetText: '1A=L → 1Y=H',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'and-gate-high',
          catalogId: 'ic-74hc08',
          labelFa: 'خروجی HIGH گیت AND 74HC08 (1Y=H)',
          labelEn: 'SN74HC08N AND Gate Output HIGH (1Y=H)',
          expectedPins: { '1A': 'H', '1B': 'H', '1Y': 'H' },
          targetText: '1A=H, 1B=H → 1Y=H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'logic-led-green',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز خروجی منطقی',
          labelEn: 'Green Logic Output LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-22-universal-nand-nor',
    number: 22,
    track: 'logic',
    difficulty: 'easy',
    schematicId: 'lab-22',
    titleFa: 'آزمایش ۲۲: گیت‌های جهانی NAND و NOR (سنتز AND)',
    titleEn: 'Lab 22: Universal NAND (74HC00) & NOR (74HC02) Gate Synthesis',
    subtitleFa: 'ساخت گیت AND از ترکیب 74HC00 و معکوس‌کننده 74HC02: $Y = \\overline{\\overline{A \\cdot B}} = A \\cdot B$',
    subtitleEn: 'Synthesize AND via 74HC00 NAND + 74HC02 NOR inverter ($Y = \\overline{\\overline{A \\cdot B}}$) & DIP-4',
    theoryFa:
      'گیت‌های NAND (SN74HC00N) و NOR (SN74HC02N) گیت‌های کامل عملکردی (جهانی) هستند. با بستن هر دو ورودی گیت NOR به یکدیگر، یک معکوس‌کننده ($\\overline{X + X} = \\overline{X}$) تشکیل می‌شود. اتصال خروجی NAND ($\\overline{A \\cdot B}$) به ورودی این معکوس‌کننده NOR تابع $Y = \\overline{\\overline{A \\cdot B}} = A \\cdot B$ را پیاده‌سازی می‌کند (با دقت به چیدمان استاندارد پایه‌های 74HC02 که پایه ۱ خروجی 1Y است).',
    theoryEn:
      'NAND (SN74HC00N) and NOR (SN74HC02N) are functionally complete universal gates. Tying both inputs of a NOR gate forms an inverter ($\\overline{X + X} = \\overline{X}$). Cascading NAND into NOR realizes $Y = \\overline{\\overline{A \\cdot B}} = A \\cdot B$ (using the authentic TI 74HC02 pinout where Pin 1 is output 1Y).',
    stepsFa: [
      'دیپ‌سوئیچ DS-04 را در E10 قرار داده، پایه‌های 1A و 2A را به +۵V، و روی خروجی‌های 1B و 2B دو مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ به زمین ببندید.',
      'کلیدهای ۱ و ۲ دیپ‌سوئیچ را ON کنید ($A=1, B=1$).',
      'آی‌سی 74HC00 (در E18) و 74HC02 (در E28) را تغذیه کرده، 1B/2B دیپ‌سوئیچ را به 74HC00 (1A/1B) و خروجی 1Y آن را به هر دو ورودی 1A/1B آی‌سی 74HC02 وصل کنید.',
      'خروجی 1Y آی‌سی 74HC02 (ستون ۲۸) را از طریق $330\\,\\Omega$ به LED زرد وصل کرده و روشن شدن آن را مشاهده کنید.',
    ],
    stepsEn: [
      'Mount DS-04 DIP switch at E10 with 1A/2A tied to +5 V and 10 kΩ pulldown resistors on 1B/2B.',
      'Turn DIP switches 1 & 2 ON ($A = 1, B = 1$).',
      'Wire 1B/2B into SN74HC00N (E18) inputs 1A/1B, and route 74HC00 1Y into both 1A & 1B of SN74HC02N (E28).',
      'Drive Yellow LED through 330 Ω from 74HC02 1Y (col 28); flip DIP 1 or 2 OFF to verify AND truth table!',
    ],
    expectedOutputFa: 'برای $A=1, B=1$: خروجی 74HC00 برابر LOW، خروجی 74HC02 برابر HIGH و LED زرد روشن است.',
    expectedOutputEn: 'For $A=1, B=1$: 74HC00 1Y = LOW, 74HC02 1Y = HIGH, and the Yellow LED glows brightly.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit DIP Switch', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۲ عدد)', labelEn: '10 kΩ Pulldown Resistor (×2)', qty: 2 },
      { catalogId: 'ic-74hc00', labelFa: 'آی‌سی NAND مدل SN74HC00N', labelEn: 'SN74HC00N Quad NAND', qty: 1 },
      { catalogId: 'ic-74hc02', labelFa: 'آی‌سی NOR مدل SN74HC02N', labelEn: 'SN74HC02N Quad NOR', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد خروجی', labelEn: '5mm Yellow LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E10',
          iotConfig: iot({ dipStates: [true, true, false, false] }),
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'G10', pin2Hole: 'G4' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'H11', pin2Hole: 'H5' },
        { catalogId: 'ic-74hc00', designator: 'U1', anchorHole: 'E18' },
        { catalogId: 'ic-74hc02', designator: 'U2', anchorHole: 'E28' },
        { catalogId: 'res-330', designator: 'R3', pin1Hole: 'E38', pin2Hole: 'E43' },
        { catalogId: 'led-yellow', designator: 'D1', pin1Hole: 'D43', pin2Hole: 'D46' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+8', toHole: 'A10', color: 'red' },
        { fromHole: 'T+9', toHole: 'A11', color: 'red' },
        { fromHole: 'J4', toHole: 'T-4', color: 'black' },
        { fromHole: 'J5', toHole: 'T-5', color: 'black' },
        { fromHole: 'I10', toHole: 'B18', color: 'yellow' }, // DIP 1B -> 74HC00 1A
        { fromHole: 'I11', toHole: 'B19', color: 'green' }, // DIP 2B -> 74HC00 1B
        { fromHole: 'T+15', toHole: 'J18', color: 'red' }, // U1 VCC
        { fromHole: 'B-20', toHole: 'A24', color: 'black' }, // U1 GND
        { fromHole: 'B20', toHole: 'B29', color: 'blue' }, // U1 1Y -> U2 1A
        { fromHole: 'C29', toHole: 'B30', color: 'blue' }, // U2 1A -> U2 1B (NOR inverter)
        { fromHole: 'T+24', toHole: 'J28', color: 'red' }, // U2 VCC
        { fromHole: 'B-28', toHole: 'A34', color: 'black' }, // U2 GND
        { fromHole: 'B28', toHole: 'A38', color: 'orange' }, // U2 1Y -> R3 -> Yellow LED
        { fromHole: 'A46', toHole: 'B-38', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'nand-out',
          catalogId: 'ic-74hc00',
          labelFa: 'خروجی گیت NAND (1·1 → 0)',
          labelEn: 'SN74HC00N NAND Output LOW (1·1 → 0)',
          expectedPins: { '1A': 'H', '1B': 'H', '1Y': 'L' },
          targetText: '1Y=L',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'nor-inv-out',
          catalogId: 'ic-74hc02',
          labelFa: 'خروجی معکوس‌کننده NOR (0 → 1)',
          labelEn: 'SN74HC02N NOR Inverter Output HIGH (0 → 1)',
          expectedPins: { '1A': 'L', '1B': 'L', '1Y': 'H' },
          targetText: '1Y=H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'nand-nor-led',
          catalogId: 'led-yellow',
          labelFa: 'روشن شدن LED زرد خروجی AND سنتزشده',
          labelEn: 'Synthesized AND Yellow Output LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-23-half-adder-xor',
    number: 23,
    track: 'logic',
    difficulty: 'medium',
    schematicId: 'lab-23',
    titleFa: 'آزمایش ۲۳: نیم‌جمع‌کننده باینری (Half-Adder با XOR و AND)',
    titleEn: 'Lab 23: Binary Half-Adder (74HC86 XOR Sum + 74HC08 AND Carry)',
    subtitleFa: 'جمع دو بیت ورودی با معادلات $S = A \\oplus B$ و $C_{\\mathrm{out}} = A \\cdot B$ روی دو LED مجزا',
    subtitleEn: 'Add 2 binary bits via $S = A \\oplus B$ (74HC86) and $C_{\\mathrm{out}} = A \\cdot B$ (74HC08)',
    theoryFa:
      'نیم‌جمع‌کننده (Half-Adder) بلوک بنیادی واحد حساب و منطق (ALU) پردازنده‌هاست که دو بیت $A$ و $B$ را جمع می‌کند: بیت جمع $S = A \\oplus B$ توسط گیت XOR (SN74HC86N) و بیت نقلی $C_{\\mathrm{out}} = A \\cdot B$ توسط گیت AND (SN74HC08N) تولید می‌شود. برای ورودی $1+1 = (10)_2$، خروجی $S = 0$ (LED زرد خاموش) و $C_{\\mathrm{out}} = 1$ (LED سبز روشن) خواهد بود.',
    theoryEn:
      'The Binary Half-Adder is the core building block of every CPU ALU: Sum $S = A \\oplus B$ via SN74HC86N (XOR) and Carry $C_{\\mathrm{out}} = A \\cdot B$ via SN74HC08N (AND). For $1+1 = 10_2$, $S = 0$ (Yellow LED OFF) and $C_{\\mathrm{out}} = 1$ (Green LED ON).',
    stepsFa: [
      'دیپ‌سوئیچ DS-04 را در E10 (کلید ۱ و ۲ در حالت ON یعنی $A=1, B=1$) همراه با دو مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ نصب کنید.',
      'آی‌سی XOR (74HC86 در E18) و آی‌سی AND (74HC08 در E28) را تغذیه کرده و ورودی‌های $A, B$ را هم‌زمان به هر دو گیت وصل کنید.',
      'خروجی Sum (74HC86 1Y) را به LED زرد و خروجی Carry (74HC08 1Y) را به LED سبز (با مقاومت‌های $330\\,\\Omega$) وصل کنید.',
      'چهار حالت $0+0, 0+1, 1+0, 1+1$ را با دیپ‌سوئیچ آزمایش کرده و بیت‌های Sum و Carry را بررسی کنید.',
    ],
    stepsEn: [
      'Place DS-04 at E10 (DIP 1 & 2 ON: $A=1, B=1$) with two 10 kΩ pulldown resistors.',
      'Power SN74HC86N (E18) and SN74HC08N (E28), feeding $A$ & $B$ to Gate 1 of both ICs.',
      'Wire Sum (74HC86 1Y) to Yellow LED and Carry (74HC08 1Y) to Green LED via 330 Ω resistors.',
      'Flip DIP switches to verify $0+0=00_2$, $0+1=01_2$, $1+0=01_2$, and $1+1=10_2$!',
    ],
    expectedOutputFa: 'برای $A=1, B=1$: خروجی $S=0$ (LED زرد خاموش) و $C_{\\mathrm{out}}=1$ (LED سبز روشن).',
    expectedOutputEn: 'For $1+1 = 10_2$: Sum (74HC86) = LOW and Carry (74HC08) = HIGH lighting the Green Carry LED.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit DIP Switch', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۲ عدد)', labelEn: '10 kΩ Pulldown Resistor (×2)', qty: 2 },
      { catalogId: 'ic-74hc86', labelFa: 'آی‌سی XOR مدل SN74HC86N', labelEn: 'SN74HC86N Quad XOR', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مدل SN74HC08N', labelEn: 'SN74HC08N Quad AND', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (۲ عدد)', labelEn: '330 Ω Resistor (×2)', qty: 2 },
      { catalogId: 'led-yellow', labelFa: 'ال‌ای‌دی زرد (Sum)', labelEn: '5mm Yellow LED (Sum)', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز (Carry)', labelEn: '5mm Green LED (Carry)', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E10',
          iotConfig: iot({ dipStates: [true, true, false, false] }),
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'G10', pin2Hole: 'G4' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'H11', pin2Hole: 'H5' },
        { catalogId: 'ic-74hc86', designator: 'U1', anchorHole: 'E18' },
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E28' },
        { catalogId: 'res-330', designator: 'R3', pin1Hole: 'E38', pin2Hole: 'E43' },
        { catalogId: 'led-yellow', designator: 'D1', pin1Hole: 'D43', pin2Hole: 'D46' },
        { catalogId: 'res-330', designator: 'R4', pin1Hole: 'E49', pin2Hole: 'E54' },
        { catalogId: 'led-green', designator: 'D2', pin1Hole: 'D54', pin2Hole: 'D57' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+8', toHole: 'A10', color: 'red' },
        { fromHole: 'T+9', toHole: 'A11', color: 'red' },
        { fromHole: 'J4', toHole: 'T-4', color: 'black' },
        { fromHole: 'J5', toHole: 'T-5', color: 'black' },
        { fromHole: 'I10', toHole: 'B18', color: 'yellow' }, // A -> XOR 1A
        { fromHole: 'I11', toHole: 'B19', color: 'green' }, // B -> XOR 1B
        { fromHole: 'J10', toHole: 'B28', color: 'yellow' }, // A -> AND 1A
        { fromHole: 'J11', toHole: 'B29', color: 'green' }, // B -> AND 1B
        { fromHole: 'T+15', toHole: 'J18', color: 'red' }, // U1 VCC
        { fromHole: 'B-20', toHole: 'A24', color: 'black' }, // U1 GND
        { fromHole: 'T+24', toHole: 'J28', color: 'red' }, // U2 VCC
        { fromHole: 'B-28', toHole: 'A34', color: 'black' }, // U2 GND
        { fromHole: 'B20', toHole: 'A38', color: 'orange' }, // Sum -> Yellow LED
        { fromHole: 'A46', toHole: 'B-36', color: 'black' },
        { fromHole: 'B30', toHole: 'A49', color: 'blue' }, // Carry -> Green LED
        { fromHole: 'A57', toHole: 'B-44', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'xor-sum',
          catalogId: 'ic-74hc86',
          labelFa: 'بیت جمع XOR (1⊕1 = 0)',
          labelEn: 'SN74HC86N XOR Sum Output (1⊕1 = 0)',
          expectedPins: { '1A': 'H', '1B': 'H', '1Y': 'L' },
          targetText: 'Sum = L (0)',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'and-carry',
          catalogId: 'ic-74hc08',
          labelFa: 'بیت نقلی AND (1·1 = 1)',
          labelEn: 'SN74HC08N AND Carry Output (1·1 = 1)',
          expectedPins: { '1A': 'H', '1B': 'H', '1Y': 'H' },
          targetText: 'Carry = H (1)',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'carry-led-on',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز بیت نقلی (Carry)',
          labelEn: 'Green Carry Output LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-24-bcd-7seg-decoder',
    number: 24,
    track: 'logic',
    difficulty: 'medium',
    schematicId: 'lab-24',
    titleFa: 'آزمایش ۲۴: دیکدر BCD به سون‌سگمنت (DS-04 → CD4511 → 5161AS)',
    titleEn: 'Lab 24: BCD-to-7-Segment Decoder (DIP-4 → CD4511BE → 5161AS)',
    subtitleFa: 'کدگشایی ورودی ۴ بیتی $0101_2 = 5$ از دیپ‌سوئیچ و نمایش رقم «5» روی سون‌سگمنت کاتد مشترک',
    subtitleEn: 'Decode 4-bit BCD $0101_2 = 5$ from DS-04 via CD4511BE onto a live 5161AS 7-segment display',
    theoryFa:
      'آی‌سی CD4511BE یک کدگشای ۴ بیتی BCD به ۷-سگمنت با درایور خروجی جریان بالا (فعال-یک برای نمایشگرهای کاتد مشترک مانند 5161AS) است. وزن بیت‌های ورودی برابر $N = 8D + 4C + 2B + A$ است. با تنظیم دیپ‌سوئیچ روی $A=1, B=0, C=1, D=0$ (عدد ۵) و باز نگه داشتن پایه‌های LT=H، BL=H و LE=L، سگمنت‌های $a, c, d, f, g$ روشن شده و رقم «5» نمایش داده می‌شود.',
    theoryEn:
      'The CD4511BE decodes 4-bit Binary-Coded Decimal ($N = 8D + 4C + 2B + A$) directly into active-HIGH 7-segment drive outputs for the common-cathode 5161AS display. Setting DS-04 to 1010 LSB-first ($0101_2 = 5$) with LT=H, BL=H, LE=L lights segments $a, c, d, f, g$ to render digit 5.',
    stepsFa: [
      'دیپ‌سوئیچ DS-04 را در E10 با کلیدهای ۱ و ۳ در حالت ON ($0101_2 = 5$) و ۴ مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ به زمین نصب کنید.',
      'آی‌سی CD4511BE را در E22 قرار داده و پایه‌های A, B, C, D آن را به خروجی‌های 1B تا 4B دیپ‌سوئیچ ببندید.',
      'پایه‌های LT و BL و VCC را به +۵ ولت و LE و GND را به زمین وصل کنید.',
      'خروجی‌های سگمنت a تا g را به نمایشگر 5161AS (در E36) سیم‌کشی کرده و رقم «5» را ببینید؛ سپس کلیدهای DIP را تغییر دهید تا ارقام ۰ تا ۹ ظاهر شوند!',
    ],
    stepsEn: [
      'Seat DS-04 at E10 with switches 1 & 3 ON ($0101_2 = 5$) and four 10 kΩ pulldown resistors.',
      'Insert CD4511BE at E22 and wire BCD inputs A, B, C, D from DIP outputs 1B–4B.',
      'Tie LT, BL & VCC HIGH (+5 V) and LE & GND LOW (0 V).',
      'Wire segments a–g to 5161AS (E36) with COM1/COM2 grounded; toggle DIP levers in Inspector to dial digits 0–9!',
    ],
    expectedOutputFa: 'نمایش دقیق رقم «5» روی نمایشگر سون‌سگمنت سه‌بعدی 5161AS (سگمنت‌های a, c, d, f, g روشن).',
    expectedOutputEn: '5161AS 7-segment LED display cleanly illuminates segments a, c, d, f, g displaying digit 5.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit DIP Switch', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۴ عدد)', labelEn: '10 kΩ Pulldown Resistor (×4)', qty: 4 },
      { catalogId: 'ic-cd4511', labelFa: 'دیکدر سون‌سگمنت CD4511BE', labelEn: 'CD4511BE BCD→7-Seg Decoder', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E10',
          iotConfig: iot({ dipStates: [true, false, true, false] }), // A=1, B=0, C=1, D=0 -> BCD 5!
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'I10', pin2Hole: 'T-4' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'I11', pin2Hole: 'T-7' },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'I12', pin2Hole: 'T-10' },
        { catalogId: 'res-10k', designator: 'R4', pin1Hole: 'I13', pin2Hole: 'T-12' },
        { catalogId: 'ic-cd4511', designator: 'U1', anchorHole: 'E22' },
        { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E36' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+8', toHole: 'A10', color: 'red' },
        { fromHole: 'T+9', toHole: 'A11', color: 'red' },
        { fromHole: 'T+10', toHole: 'A12', color: 'red' },
        { fromHole: 'T+11', toHole: 'A13', color: 'red' },
        // BCD bus DIP -> CD4511 (A=E28, B=E22, C=E23, D=E27; row H clears DIP1 & R1..R4 completely!)
        { fromHole: 'H10', toHole: 'B28', color: 'yellow' },
        { fromHole: 'H11', toHole: 'B22', color: 'green' },
        { fromHole: 'H12', toHole: 'B23', color: 'blue' },
        { fromHole: 'H13', toHole: 'B27', color: 'purple' },
        ...wireCd4511ToDisp(22, 36, 20),
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'cd4511-digit5',
          catalogId: 'ic-cd4511',
          labelFa: 'کدگشایی دقیق عدد ۵ در آی‌سی CD4511BE',
          labelEn: 'CD4511BE Decodes BCD 0101₂ → Digit 5',
          expectedDecodedDigits: ['5'],
          targetText: "Decoded = '5'",
        }),
        checkSevenSegCriterion(ctx, {
          id: 'disp-digit5',
          labelFa: 'نمایش رقم «5» روی سون‌سگمنت 5161AS',
          labelEn: '5161AS 7-Segment Displaying Digit 5',
          expectedChars: ['5'],
          minLitSegments: 5,
          targetText: "Digit '5'",
        }),
      ]);
    },
  },

  {
    id: 'lab-25-xnor-2bit-comparator',
    number: 25,
    track: 'logic',
    difficulty: 'medium',
    schematicId: 'lab-25',
    titleFa: 'آزمایش ۲۵: مقایسه‌گر تساوی ۲ بیتی با گیت XNOR و AND',
    titleEn: 'Lab 25: 2-Bit Digital Equality Comparator (74HC266 XNOR + 74HC08)',
    subtitleFa: 'تشخیص برابری دو عدد ۲ بیتی $A_1 A_0 = B_1 B_0$ با معادله $EQ = (A_0 \\odot B_0) \\cdot (A_1 \\odot B_1)$',
    subtitleEn: 'Compare 2-bit words $A_1 A_0$ and $B_1 B_0$ via $EQ = \\overline{A_0 \\oplus B_0} \\cdot \\overline{A_1 \\oplus B_1}$',
    theoryFa:
      'گیت XNOR (CD74HC266E) تنها زمانی خروجی HIGH می‌دهد که هر دو ورودی آن برابر باشند ($0=0$ یا $1=1$). با مقایسه تک‌به‌تک بیت‌های $A_0$ با $B_0$ و $A_1$ با $B_1$ و اعمال حاصل آن‌ها به یک گیت AND (SN74HC08N)، خروجی $EQ = \\overline{A_0 \\oplus B_0} \\cdot \\overline{A_1 \\oplus B_1}$ تنها در صورت تساوی کامل دو عدد ۲ بیتی روشن می‌شود.',
    theoryEn:
      'An XNOR gate (CD74HC266E) outputs HIGH strictly when both inputs match. Combining bitwise XNOR outputs through SN74HC08N yields a 2-bit magnitude equality detector $EQ = \\overline{A_0 \\oplus B_0} \\cdot \\overline{A_1 \\oplus B_1}$ lighting the Green LED only when $A = B$.',
    stepsFa: [
      'دیپ‌سوئیچ DS-04 را در E10 قرار داده و روی حالت [ON, OFF, ON, OFF] تنظیم کنید ($A = 01_2$ و $B = 01_2$).',
      'چهار مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ را به خروجی‌های 1B تا 4B ببندید.',
      'در آی‌سی XNOR (74HC266 در E18)، بیت $A_0$ را با $B_0$ (گیت ۱) و $A_1$ را با $B_1$ (گیت ۲) مقایسه کنید.',
      'خروجی‌های 1Y و 2Y را به گیت AND (74HC08 در E28) و سپس به LED سبز وصل کنید تا تساوی دو عدد تأیید شود.',
    ],
    stepsEn: [
      'Mount DS-04 at E10 with [true, false, true, false] ($A = 01_2, B = 01_2$) and four 10 kΩ pulldowns.',
      'Wire $A_0, B_0$ to CD74HC266E Gate 1 and $A_1, B_1$ to Gate 2.',
      'AND both XNOR outputs inside SN74HC08N (E28) to drive the Green equality LED via 330 Ω.',
      'Flip any single DIP bit to break equality and watch the Green LED switch OFF!',
    ],
    expectedOutputFa: 'با تساوی $A = B = 01_2$، هر دو گیت XNOR و گیت AND خروجی HIGH داده و LED سبز روشن می‌شود.',
    expectedOutputEn: 'With $A = B = 01_2$, both XNOR gates and the AND gate assert HIGH, lighting the Green LED.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit DIP Switch', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۴ عدد)', labelEn: '10 kΩ Pulldown Resistor (×4)', qty: 4 },
      { catalogId: 'ic-74hc266', labelFa: 'آی‌سی XNOR مدل CD74HC266E', labelEn: 'CD74HC266E Quad XNOR', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مدل SN74HC08N', labelEn: 'SN74HC08N Quad AND', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز نشانگر تساوی', labelEn: '5mm Green Equality LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E10',
          iotConfig: iot({ dipStates: [true, false, true, false] }), // A0=1, A1=0; B0=1, B1=0 -> Equal!
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'I10', pin2Hole: 'T-4' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'I11', pin2Hole: 'T-7' },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'I12', pin2Hole: 'T-10' },
        { catalogId: 'res-10k', designator: 'R4', pin1Hole: 'I13', pin2Hole: 'T-12' },
        { catalogId: 'ic-74hc266', designator: 'U1', anchorHole: 'E18' },
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E28' },
        { catalogId: 'res-330', designator: 'R5', pin1Hole: 'E38', pin2Hole: 'E43' },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'D43', pin2Hole: 'D46' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+8', toHole: 'A10', color: 'red' },
        { fromHole: 'T+9', toHole: 'A11', color: 'red' },
        { fromHole: 'T+10', toHole: 'A12', color: 'red' },
        { fromHole: 'T+11', toHole: 'A13', color: 'red' },
        // XNOR comparisons: Gate 1 (A0 vs B0), Gate 2 (A1 vs B1); row H clears DIP1 & R1..R4 completely!
        { fromHole: 'H10', toHole: 'B18', color: 'yellow' },
        { fromHole: 'H12', toHole: 'B19', color: 'orange' },
        { fromHole: 'H11', toHole: 'B21', color: 'blue' },
        { fromHole: 'H13', toHole: 'B22', color: 'purple' },
        { fromHole: 'T+16', toHole: 'J18', color: 'red' },
        { fromHole: 'B-18', toHole: 'A24', color: 'black' },
        // AND gate combines both XNOR outputs
        { fromHole: 'B20', toHole: 'B28', color: 'green' },
        { fromHole: 'B23', toHole: 'B29', color: 'white' },
        { fromHole: 'T+24', toHole: 'J28', color: 'red' },
        { fromHole: 'B-28', toHole: 'A34', color: 'black' },
        { fromHole: 'B30', toHole: 'A38', color: 'green' },
        { fromHole: 'A46', toHole: 'B-38', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'xnor-match',
          catalogId: 'ic-74hc266',
          labelFa: 'تطابق هر دو بیت در گیت‌های XNOR (1Y=H, 2Y=H)',
          labelEn: 'CD74HC266E Bitwise XNOR Match (1Y=H, 2Y=H)',
          expectedPins: { '1Y': 'H', '2Y': 'H' },
          targetText: '1Y=H · 2Y=H',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'and-eq',
          catalogId: 'ic-74hc08',
          labelFa: 'خروجی نهایی تساوی EQ = HIGH',
          labelEn: 'SN74HC08N Equality Flag EQ = HIGH',
          expectedPins: { '1Y': 'H' },
          targetText: 'EQ = H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'eq-led-green',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز تساوی دو عدد',
          labelEn: 'Green Equality Indicator LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-26-dff-frequency-divider',
    number: 26,
    track: 'logic',
    difficulty: 'hard',
    schematicId: 'lab-26',
    titleFa: 'آزمایش ۲۶: تقسیم‌کننده فرکانس ÷۲ و ÷۴ با فلیپ‌فلاپ D (74HC74)',
    titleEn: 'Lab 26: Dual D-FF Frequency Divider (NE555 → SN74HC74N ÷2 / ÷4)',
    subtitleFa: 'اتصال فیدبک $\\overline{Q} \\to D$ در دو طبقه آبشاری 74HC74 برای تقسیم کلاک NE555 و مشاهده روی RIGOL',
    subtitleEn: 'Cascade two 74HC74 D flip-flops ($\\overline{Q} \\to D$) to divide an NE555 clock by 2 and 4',
    theoryFa:
      'با اتصال خروجی معکوس $\\overline{Q}$ هر فلیپ‌فلاپ نوع D به ورودی $D$ خودش، خروجی $Q$ در هر لبه بالارونده کلاک تغییر وضعیت (Toggle) می‌دهد و فرکانس کلاک دقیقاً نصف ($f_1 = \\frac{f_{\\mathrm{clk}}}{2}$) می‌شود. آبشاری کردن $1Q \\to 2\\mathrm{CLK}$ طبقه دوم را می‌سازد که فرکانس را به $\\frac{f_{\\mathrm{clk}}}{4}$ تقسیم کرده و LED آبی را با ریتم منظم چشمک‌زن می‌کند.',
    theoryEn:
      'Feeding $\\overline{Q}$ back to $D$ turns a rising-edge D flip-flop (SN74HC74N) into a divide-by-2 toggle stage ($f_1 = f_{\\mathrm{clk}}/2$). Cascading $1Q \\to 2\\mathrm{CLK}$ yields a divide-by-4 clock ($f_2 = f_{\\mathrm{clk}}/4$) blinking the Blue LED while RIGOL CH1 monitors the NE555 clock.',
    stepsFa: [
      'کلاک آستابل NE555 را در E8 با دو مقاومت $10\\,\\mathrm{k\\Omega}$ و خازن $10\\,\\mu\\mathrm{F}$ ($f \\approx 4.8\\,\\mathrm{Hz}$) روی ۵ ولت ببندید.',
      'آی‌سی SN74HC74N را در E22 نصب کرده و پایه‌های فعال-صفر 1CLR، 1PR، 2CLR، 2PR و VCC را به +۵ ولت و GND را به زمین وصل کنید.',
      'فیدبک‌های تقسیم فرکانس را ببندید: NE555.OUT → 1CLK، 1QN → 1D، 1Q → 2CLK و 2QN → 2D.',
      'خروجی 2Q (÷۴) را از طریق $330\\,\\Omega$ به LED آبی متصل کرده و کلاک ورودی را روی RIGOL CH1 بررسی کنید.',
    ],
    stepsEn: [
      'Build the 5 V NE555 clock at E8 with 2× 10 kΩ & 10 µF ($f \\approx 4.8\\,\\mathrm{Hz}$).',
      'Insert SN74HC74N at E22; tie VCC and active-low 1CLR, 1PR, 2CLR, 2PR HIGH (+5 V) and GND LOW.',
      'Wire the ÷2 / ÷4 cascade: NE555.OUT → 1CLK, 1QN → 1D, 1Q → 2CLK, and 2QN → 2D.',
      'Connect 330 Ω + Blue LED to 2Q (÷4 output) and probe NE555.OUT with RIGOL CH1.',
    ],
    expectedOutputFa: 'موج مربعی کلاک ~4.8 Hz روی RIGOL CH1، تقسیم زنده فرکانس در 74HC74 و روشن شدن/چشمک‌زدن LED آبی روی ÷۴.',
    expectedOutputEn: 'Live ~4.8 Hz NE555 clock on RIGOL CH1 driving SN74HC74N ÷2/÷4 stages & Blue LED output.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 Clock IC', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت ۱۰k (۲ عدد)', labelEn: '10 kΩ Resistor (×2)', qty: 2 },
      { catalogId: 'cap-elec-10u', labelFa: 'خازن ۱۰ میکروفاراد', labelEn: '10 µF Timing Capacitor', qty: 1 },
      { catalogId: 'ic-74hc74', labelFa: 'فلیپ‌فلاپ دوتایی SN74HC74N', labelEn: 'SN74HC74N Dual D Flip-Flop', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-blue', labelFa: 'ال‌ای‌دی آبی خروجی ÷۴', labelEn: '5mm Blue ÷4 Output LED', qty: 1 },
    ],
    buildPreset: () => {
      const clk = buildNe555Clock({
        icCol: 8,
        rACatalog: 'res-10k',
        rBCatalog: 'res-10k',
        cCatalog: 'cap-elec-10u',
        railIdx: 5,
        icDesignator: 'U1',
        rADesignator: 'R1',
        rBDesignator: 'R2',
        cDesignator: 'C1',
      });
      return {
        usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
        useRigol: {
          ch1Hole: 'C10',
          ch1VScale: 2,
          ch1OffsetDivs: -1.5,
          ch2Hole: 'D26',
          ch2VScale: 2,
          timeScaleUs: 50_000,
          trigLevel: 2.0,
          selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
        },
        components: [
          ...clk.components,
          { catalogId: 'ic-74hc74', designator: 'U2', anchorHole: 'E22' },
          { catalogId: 'res-330', designator: 'R3', pin1Hole: 'E34', pin2Hole: 'E39' },
          { catalogId: 'led-blue', designator: 'D1', pin1Hole: 'D39', pin2Hole: 'D42' },
        ],
        wires: [
          ...clk.wires,
          // 74HC74 power & inactive async CLR/PR tied HIGH
          { fromHole: 'T+18', toHole: 'J22', color: 'red' }, // VCC
          { fromHole: 'T+19', toHole: 'A22', color: 'red' }, // 1CLR
          { fromHole: 'T+20', toHole: 'A25', color: 'red' }, // 1PR
          { fromHole: 'T+21', toHole: 'J23', color: 'red' }, // 2CLR
          { fromHole: 'T+22', toHole: 'J26', color: 'red' }, // 2PR
          { fromHole: 'B-22', toHole: 'A28', color: 'black' }, // GND
          // ÷2 and ÷4 feedback & cascade
          { fromHole: 'B10', toHole: 'B24', color: 'yellow' }, // NE555 OUT -> 1CLK
          { fromHole: 'B27', toHole: 'B23', color: 'green' }, // 1QN -> 1D
          { fromHole: 'C26', toHole: 'G25', color: 'orange' }, // 1Q -> 2CLK
          { fromHole: 'H28', toHole: 'H24', color: 'purple' }, // 2QN -> 2D
          { fromHole: 'I27', toHole: 'A34', color: 'blue' }, // 2Q -> R3 -> Blue LED
          { fromHole: 'A42', toHole: 'B-34', color: 'black' },
        ],
      };
    },
    verify(ctx) {
      const dff = ctx.components.find((c) => c.catalogId === 'ic-74hc74');
      const dffSt = dff ? ctx.simResult.icLogicStates?.[dff.id] : undefined;
      const complementaryOk = Boolean(
        dffSt?.powered &&
          dffSt.pinStates['1Q'] !== dffSt.pinStates['1QN'] &&
          dffSt.pinStates['2Q'] !== dffSt.pinStates['2QN']
      );
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        {
          id: 'dff-active',
          labelFa: 'عملکرد صحیح دو فلیپ‌فلاپ 74HC74 (÷2 / ÷4)',
          labelEn: 'SN74HC74N Dual D-FF Powered & Dividing (÷2 / ÷4)',
          passed: complementaryOk,
          measuredText: dffSt?.powered
            ? `1Q=${dffSt.pinStates['1Q'] ?? '?'} 2Q=${dffSt.pinStates['2Q'] ?? '?'} (cnt=${dffSt.counterValue ?? 0})`
            : 'IC Unpowered',
          targetText: 'Powered · Q ≠ Q̅',
        },
        checkRigolCh1Criterion(ctx, {
          id: 'dff-clk-wave',
          labelFa: 'موج کلاک NE555 روی RIGOL CH1',
          labelEn: 'NE555 Clock Signal on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · Freq 1.5–12 Hz',
          minVpp: 2.5,
          minFreqHz: 1.5,
          maxFreqHz: 12.0,
        }),
      ]);
    },
  },

  {
    id: 'lab-27-decade-bcd-counter',
    number: 27,
    track: 'logic',
    difficulty: 'hard',
    schematicId: 'lab-27',
    titleFa: 'آزمایش ۲۷: شمارنده ده‌دهی BCD (NE555 → 74HC90 → CD4511 → 5161AS)',
    titleEn: 'Lab 27: BCD Decade Counter Pipeline (NE555 → 74HC90 → CD4511 → 7-Seg)',
    subtitleFa: 'شمارش ۰ تا ۹ با شمارنده نامتقارن ÷۲×÷۵ (74HC90)، دیکدر CD4511 و نمایشگر سون‌سگمنت',
    subtitleEn: 'Count 0–9 via 1 Hz NE555 → SN74HC90N (QA→CKB) → CD4511BE → 5161AS 7-segment display',
    theoryFa:
      'آی‌سی SN74HC90N شامل یک طبقه ÷۲ (CKA → QA) و یک طبقه ÷۵ (CKB → QB, QC, QD) است. با اتصال خارجی QA → CKB و زمین کردن پایه‌های ریست R01, R02, R91, R92، یک شمارنده ده‌دهی BCD کامل ($0000_2$ تا $1001_2$) به دست می‌آید که با کلاک $f \\approx 1.02\\,\\mathrm{Hz}$ ($R_A = R_B = 4.7\\,\\mathrm{k\\Omega}, C = 100\\,\\mu\\mathrm{F}$) ارقام ۰ تا ۹ را از طریق CD4511BE روی 5161AS نمایش می‌دهد.',
    theoryEn:
      'SN74HC90N splits into ÷2 (CKA → QA) and ÷5 (CKB → QB..QD) sections. Cascading QA → CKB with resets R01–R92 grounded creates a 4-bit BCD decade counter (0–9) clocked at $f \\approx 1.02\\,\\mathrm{Hz}$ by NE555 and decoded through CD4511BE onto 5161AS.',
    stepsFa: [
      'کلاک ۱ هرتز NE555 را در E6 با دو مقاومت $4.7\\,\\mathrm{k\\Omega}$ و خازن $100\\,\\mu\\mathrm{F}$ ببندید.',
      'شمارنده SN74HC90N را در E16 قرار دهید (توجه: VCC پایه ۵ = E20 و GND پایه ۱۰ = F20 است!)، ریست‌ها را زمین کنید و QA را به CKB و NE555.OUT را به CKA ببندید.',
      'باس ۴ بیتی QA..QD را به ورودی‌های A..D دیکدر CD4511BE (در E28) و خروجی‌های a..g آن را به نمایشگر 5161AS (در E42) متصل کنید.',
      'با RIGOL CH1 روی کلاک NE555 شمارش پیوسته ۰ تا ۹ را روی سون‌سگمنت مشاهده کنید.',
    ],
    stepsEn: [
      'Build the ~1 Hz NE555 clock at E6 using 2× 4.7 kΩ & 100 µF.',
      'Seat SN74HC90N at E16 (authentic Pin 5=VCC, Pin 10=GND), ground R01/R02/R91/R92, wire NE555→CKA and QA→CKB.',
      'Connect QA–QD into CD4511BE (E28) A–D and route segments a–g to 5161AS (E42).',
      'Probe NE555.OUT with RIGOL CH1 (200 ms/div) and watch 0–9 count live on the 7-segment display!',
    ],
    expectedOutputFa: 'موج کلاک ~1 Hz روی RIGOL CH1 و نمایش ارقام معتبر ده‌دهی ۰ تا ۹ روی نمایشگر سون‌سگمنت 5161AS.',
    expectedOutputEn: '~1 Hz clock on RIGOL CH1 advancing SN74HC90N → CD4511BE → 5161AS cleanly through digits 0–9.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 1 Hz Clock IC', qty: 1 },
      { catalogId: 'res-4k7', labelFa: 'مقاومت ۴.۷k (۲ عدد)', labelEn: '4.7 kΩ Resistor (×2)', qty: 2 },
      { catalogId: 'cap-elec-100u', labelFa: 'خازن ۱۰۰ میکروفاراد', labelEn: '100 µF Timing Capacitor', qty: 1 },
      { catalogId: 'ic-74hc90', labelFa: 'شمارنده BCD مدل SN74HC90N', labelEn: 'SN74HC90N BCD Counter', qty: 1 },
      { catalogId: 'ic-cd4511', labelFa: 'دیکدر سون‌سگمنت CD4511BE', labelEn: 'CD4511BE BCD→7-Seg Decoder', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
    ],
    buildPreset: () => {
      const clk = buildNe555Clock({
        icCol: 6,
        rACatalog: 'res-4k7',
        rBCatalog: 'res-4k7',
        cCatalog: 'cap-elec-100u',
        railIdx: 4,
        icDesignator: 'U1',
        rADesignator: 'R1',
        rBDesignator: 'R2',
        cDesignator: 'C1',
      });
      return {
        usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
        useRigol: {
          ch1Hole: 'C8',
          ch1VScale: 2,
          ch1OffsetDivs: -1.5,
          timeScaleUs: 200_000,
          trigLevel: 2.0,
          selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
        },
        components: [
          ...clk.components,
          { catalogId: 'ic-74hc90', designator: 'U2', anchorHole: 'E16' },
          { catalogId: 'ic-cd4511', designator: 'U3', anchorHole: 'E28' },
          { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E42' },
        ],
        wires: [
          { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
          ...clk.wires,
          // SN74HC90N power & grounded resets (E16: CKB=E16, R01=E17, R02=E18, VCC=E20, R91=E21, R92=E22; F16: CKA, F18: QA, F19: QD, F20: GND, F21: QB, F22: QC)
          { fromHole: 'T+14', toHole: 'A20', color: 'red' },
          { fromHole: 'T-14', toHole: 'J20', color: 'black' },
          { fromHole: 'B-14', toHole: 'A17', color: 'black' },
          { fromHole: 'B-15', toHole: 'A18', color: 'black' },
          { fromHole: 'B-17', toHole: 'A21', color: 'black' },
          { fromHole: 'B-18', toHole: 'A22', color: 'black' },
          { fromHole: 'B8', toHole: 'G16', color: 'yellow' }, // NE555 OUT -> CKA
          { fromHole: 'H18', toHole: 'B16', color: 'orange' }, // QA -> CKB
          // 4-bit BCD bus 74HC90 -> CD4511 (E28: B=E28, C=E29, D=E33, A=E34)
          { fromHole: 'I18', toHole: 'B34', color: 'yellow' }, // QA -> A
          { fromHole: 'G21', toHole: 'B28', color: 'green' }, // QB -> B
          { fromHole: 'G22', toHole: 'B29', color: 'blue' }, // QC -> C
          { fromHole: 'G19', toHole: 'B33', color: 'purple' }, // QD -> D
          ...wireCd4511ToDisp(28, 42, 24),
        ],
      };
    },
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'hc90-counter',
          catalogId: 'ic-74hc90',
          labelFa: 'عملکرد شمارنده BCD 74HC90',
          labelEn: 'SN74HC90N BCD Counter Powered & Valid',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          targetText: 'Digit 0–9',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'cd4511-dec',
          catalogId: 'ic-cd4511',
          labelFa: 'کدگشایی BCD در CD4511BE',
          labelEn: 'CD4511BE Decoding BCD Digit',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          targetText: 'Digit 0–9',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'disp-bcd',
          labelFa: 'نمایش رقم ده‌دهی روی سون‌سگمنت 5161AS',
          labelEn: '5161AS Displaying Active Decimal Digit',
          expectedChars: ALL_DECIMAL_DIGITS,
          minLitSegments: 2,
          targetText: '0–9 Active',
        }),
        checkRigolCh1Criterion(ctx, {
          id: 'clk-1hz',
          labelFa: 'پالس کلاک ۱ هرتز NE555 روی RIGOL CH1',
          labelEn: '1 Hz NE555 Clock on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · f ≈ 1 Hz',
          minVpp: 2.5,
          minFreqHz: 0.4,
          maxFreqHz: 2.5,
        }),
      ]);
    },
  },

  {
    id: 'lab-28-cd4026-decade-counter',
    number: 28,
    track: 'logic',
    difficulty: 'hard',
    schematicId: 'lab-28',
    titleFa: 'آزمایش ۲۸: شمارنده و درایور تک‌چیپ CD4026 + سون‌سگمنت',
    titleEn: 'Lab 28: Single-Chip CD4026BE Decade Counter + 7-Segment Driver',
    subtitleFa: 'درایو مستقیم نمایشگر 5161AS از طریق شمارنده جانسون CD4026BE با کلاک ۱ هرتز NE555',
    subtitleEn: 'Directly drive a 5161AS 7-segment display from a 1 Hz NE555 clock via CD4026BE',
    theoryFa:
      'آی‌سی CD4026BE یک شمارنده جانسون ده‌دهی و دیکدر ۷-سگمنت یکپارچه در یک پکیج DIP-16 است که مستقیماً نمایشگر کاتد مشترک 5161AS را بدون نیاز به دیکدر جداگانه راه‌اندازی می‌کند. همچنین دارای خروجی رقم نقلی CO (HIGH برای ۰ تا ۴ و LOW برای ۵ تا ۹؛ لبه بالارونده در گذار ۹→۰) برای آبشاری کردن چندرقم ساعت دیجیتال است.',
    theoryEn:
      'CD4026BE integrates a 5-stage Johnson decade counter and active-HIGH 7-segment driver in one DIP-16 package, directly driving 5161AS without an external decoder. Its Carry-Out (CO) emits a rising edge on every 9 → 0 rollover for multi-digit cascading.',
    stepsFa: [
      'کلاک ۱ هرتز NE555 را در E8 ($R_A = R_B = 4.7\\,\\mathrm{k\\Omega}, C = 100\\,\\mu\\mathrm{F}$) نصب کنید.',
      'آی‌سی CD4026BE را در E20 قرار دهید؛ VCC و DE را به +۵V و CKI، RST و GND را به زمین ببندید.',
      'خروجی کلاک NE555 (B10) را به پایه CLK (A20) و سگمنت‌های a تا g را به نمایشگر 5161AS (در E34) متصل کنید.',
      'شمارش زنده ثانیه‌ها و موج ۱ هرتز را روی RIGOL CH1 بررسی نمایید.',
    ],
    stepsEn: [
      'Build the ~1 Hz NE555 clock at E8 (2× 4.7 kΩ + 100 µF).',
      'Insert CD4026BE at E20; tie VCC & DE HIGH (+5 V) and CKI, RST & GND LOW (0 V).',
      'Wire NE555.OUT → CD4026 CLK and route segments a–g straight to 5161AS (E34).',
      'Observe the 1 Hz clock on RIGOL CH1 and live 0–9 counting on the 7-segment display!',
    ],
    expectedOutputFa: 'نمایش ارقام ۰ تا ۹ با نرخ ۱ هرتز روی نمایشگر 5161AS و موج مربعی ۱ هرتز روی RIGOL CH1.',
    expectedOutputEn: 'Live 0–9 counting at ~1 Hz on 5161AS with a ~1 Hz square-wave clock on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 1 Hz Clock IC', qty: 1 },
      { catalogId: 'res-4k7', labelFa: 'مقاومت ۴.۷k (۲ عدد)', labelEn: '4.7 kΩ Resistor (×2)', qty: 2 },
      { catalogId: 'cap-elec-100u', labelFa: 'خازن ۱۰۰ میکروفاراد', labelEn: '100 µF Timing Capacitor', qty: 1 },
      { catalogId: 'ic-cd4026', labelFa: 'شمارنده سون‌سگمنت CD4026BE', labelEn: 'CD4026BE Counter/Driver', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
    ],
    buildPreset: () => {
      const clk = buildNe555Clock({
        icCol: 8,
        rACatalog: 'res-4k7',
        rBCatalog: 'res-4k7',
        cCatalog: 'cap-elec-100u',
        railIdx: 5,
        icDesignator: 'U1',
        rADesignator: 'R1',
        rBDesignator: 'R2',
        cDesignator: 'C1',
      });
      return {
        usePsu: { ch1V: 5.0, ch1ILim: 0.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
        useRigol: {
          ch1Hole: 'C10',
          ch1VScale: 2,
          ch1OffsetDivs: -1.5,
          timeScaleUs: 200_000,
          trigLevel: 2.0,
          selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
        },
        components: [
          ...clk.components,
          { catalogId: 'ic-cd4026', designator: 'U2', anchorHole: 'E20' },
          { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E34' },
        ],
        wires: [
          { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
          ...clk.wires,
          { fromHole: 'B10', toHole: 'A20', color: 'yellow' }, // NE555 OUT -> CD4026 CLK
          { fromHole: 'J21', toHole: 'T-18', color: 'black' }, // CD4026 RST -> GND
          ...wireCd4026ToDisp(20, 34, 20),
        ],
      };
    },
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'cd4026-on',
          catalogId: 'ic-cd4026',
          labelFa: 'عملکرد شمارنده CD4026BE',
          labelEn: 'CD4026BE Decade Counter Active',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          targetText: 'Digit 0–9',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'disp-4026',
          labelFa: 'نمایش رقم زنده روی 5161AS',
          labelEn: '5161AS Displaying Count Digit (0–9)',
          expectedChars: ALL_DECIMAL_DIGITS,
          minLitSegments: 2,
          targetText: '0–9 Active',
        }),
        checkRigolCh1Criterion(ctx, {
          id: 'clk-4026',
          labelFa: 'کلاک ۱ هرتز NE555 روی RIGOL CH1',
          labelEn: '1 Hz NE555 Clock on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · f ≈ 1 Hz',
          minVpp: 2.5,
          minFreqHz: 0.4,
          maxFreqHz: 2.5,
        }),
      ]);
    },
  },

  {
    id: 'lab-29-mod60-stopwatch',
    number: 29,
    track: 'logic',
    difficulty: 'expert',
    schematicId: 'lab-29',
    titleFa: 'آزمایش ۲۹: کرنومتر سخت‌افزاری مد-۶۰ (00 تا 59 ثانیه)',
    titleEn: 'Lab 29: Hardware Mod-60 Stopwatch (2× CD4026 + 74HC08 Auto-Reset)',
    subtitleFa: 'کشف سخت‌افزاری عدد ۶ با گیت AND روی سگمنت‌های $e \\cdot f \\cdot g$ برای بازگشت خودکار $59\\to 00$',
    subtitleEn: 'Hardware Mod-60 rollover ($59\\to 00$) decoding tens digit 6 via $(e \\cdot f) \\cdot g \\to \\mathrm{RST}$',
    theoryFa:
      'در یک شمارنده مد-۶۰ (ثانیه‌شمار $00$ تا $59$)، رقم یکان (U_S1) از ۰ تا ۹ می‌شمارد و پایه نقلی CO آن به کلاک رقم دهگان (U_S10) متصل می‌شود. بین ارقام $0\\text{–}6$، عدد ۶ اولین و تنها رقمی است که هر سه سگمنت $e, f, g$ آن هم‌زمان HIGH هستند! بنابراین با دو گیت AND در SN74HC08N معادله $\\mathrm{RST}_{S10} = (e_{S10} \\cdot f_{S10}) \\cdot g_{S10}$ دقیقاً در لحظه رسیدن به 60 دهگان را به 00 ریست می‌کند.',
    theoryEn:
      'For a hardware 00–59 seconds counter, U_S1.CO cascades into U_S10.CLK. Among digits 0–6, digit 6 is the unique first digit where segments $e, f, g$ are simultaneously HIGH! Two AND gates in SN74HC08N compute $\\mathrm{RST}_{S10} = (e_{S10} \\cdot f_{S10}) \\cdot g_{S10}$, resetting 59 → 00 instantaneously.',
    stepsFa: [
      'کلاک ۱ هرتز NE555 را در E4 ببندید و خروجی آن را به کلاک شمارنده یکان U_S1 (در E12) وصل کنید.',
      'خروجی CO شمارنده U_S1 را به CLK شمارنده دهگان U_S10 (در E29) متصل کرده و هر دو را به نمایشگرهای DISP_S1 و DISP_S10 ببندید.',
      'آی‌سی گیت AND (U_MOD60 در E46) را طوری ببندید که 1Y = S10.e · S10.f و 2Y = 1Y · S10.g به پایه U_S10.RST متصل شود.',
      'تغذیه ۵ ولت را روشن کنید و شمارش سخت‌افزاری ۰ تا ۵۹ ثانیه را مشاهده نمایید.',
    ],
    stepsEn: [
      'Build the ~1 Hz NE555 clock at E4 driving U_S1.CLK (CD4026 at E12).',
      'Cascade U_S1.CO → U_S10.CLK (E29) and wire both CD4026 chips to DISP_S1 (E21) and DISP_S10 (E38).',
      'Wire U_MOD60 (74HC08 at E46): Gate 1 = S10.e & S10.f, Gate 2 = 1Y & S10.g → U_S10.RST.',
      'Enable 5 V PSU and verify the live 2-digit Mod-60 counter & 1 Hz RIGOL trace!',
    ],
    expectedOutputFa: 'هر دو شمارنده CD4026 و نمایشگر 5161AS فعال بوده و با رسیدن به ۶۰، مدار گیت AND به‌طور خودکار دهگان را به ۰۰ ریست می‌کند.',
    expectedOutputEn: 'Both CD4026 stages & 5161AS displays active, with SN74HC08N enforcing exact 59 → 00 Mod-60 rollover.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC (MATRIX)', labelEn: 'MATRIX DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 1 Hz Clock IC', qty: 1 },
      { catalogId: 'res-4k7', labelFa: 'مقاومت ۴.۷k (۲ عدد)', labelEn: '4.7 kΩ Resistor (×2)', qty: 2 },
      { catalogId: 'cap-elec-100u', labelFa: 'خازن ۱۰۰ میکروفاراد', labelEn: '100 µF Timing Capacitor', qty: 1 },
      { catalogId: 'ic-cd4026', labelFa: 'شمارنده CD4026BE (۲ عدد)', labelEn: 'CD4026BE Counter (×2)', qty: 2 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مدل SN74HC08N (مد-۶۰)', labelEn: 'SN74HC08N Mod-60 Reset IC', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر 5161AS (۲ عدد)', labelEn: '5161AS 7-Segment Display (×2)', qty: 2 },
    ],
    buildPreset: () => {
      const clk = buildNe555Clock({
        icCol: 4,
        rACatalog: 'res-4k7',
        rBCatalog: 'res-4k7',
        cCatalog: 'cap-elec-100u',
        railIdx: 4,
        icDesignator: 'U_CLK',
        rADesignator: 'RA',
        rBDesignator: 'RB',
        cDesignator: 'CT',
      });
      return {
        usePsu: { ch1V: 5.0, ch1ILim: 0.8, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
        useRigol: {
          ch1Hole: 'C6',
          ch1VScale: 2,
          ch1OffsetDivs: -1.5,
          timeScaleUs: 200_000,
          trigLevel: 2.0,
          selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
        },
        components: [
          ...clk.components,
          { catalogId: 'ic-cd4026', designator: 'U_S1', anchorHole: 'E12' },
          { catalogId: 'display-7seg-5161as', designator: 'DISP_S1', anchorHole: 'E21' },
          { catalogId: 'ic-cd4026', designator: 'U_S10', anchorHole: 'E29' },
          { catalogId: 'display-7seg-5161as', designator: 'DISP_S10', anchorHole: 'E38' },
          { catalogId: 'ic-74hc08', designator: 'U_MOD60', anchorHole: 'E46' },
        ],
        wires: [
          { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
          ...clk.wires,
          ...wireCd4026ToDisp(12, 21, 10),
          ...wireCd4026ToDisp(29, 38, 22),
          // Cascade & S1 reset grounded
          { fromHole: 'B6', toHole: 'A12', color: 'yellow' }, // NE555 OUT -> U_S1.CLK
          { fromHole: 'J13', toHole: 'T-10', color: 'black' }, // U_S1.RST -> GND
          { fromHole: 'B16', toHole: 'A29', color: 'orange' }, // U_S1.CO -> U_S10.CLK
          // U_MOD60 (74HC08 at E46): (S10.e & S10.f) & S10.g -> U_S10.RST
          { fromHole: 'T+38', toHole: 'J46', color: 'red' },
          { fromHole: 'B-42', toHole: 'A52', color: 'black' },
          { fromHole: 'H34', toHole: 'B46', color: 'purple' }, // U_S10.e (F34) -> 1A
          { fromHole: 'B34', toHole: 'B47', color: 'white' }, // U_S10.f (E34) -> 1B
          { fromHole: 'C48', toHole: 'B49', color: 'green' }, // 1Y -> 2A
          { fromHole: 'B35', toHole: 'B50', color: 'grey' }, // U_S10.g (E35) -> 2B
          { fromHole: 'C51', toHole: 'I30', color: 'red' }, // 2Y -> U_S10.RST (F30)
        ],
      };
    },
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'mod60-counters',
          catalogId: 'ic-cd4026',
          labelFa: 'عملکرد هر دو شمارنده CD4026BE (یکان و دهگان)',
          labelEn: 'Both CD4026BE Counters Active (Units & Tens)',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          minPassingCount: 2,
          targetText: '2/2 CD4026 Active',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'mod60-and-gate',
          catalogId: 'ic-74hc08',
          labelFa: 'فعال بودن مدار ریست مد-۶۰ (74HC08)',
          labelEn: 'SN74HC08N Mod-60 Reset Gate Powered',
          targetText: 'VCC = 5 V',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'mod60-displays',
          labelFa: 'نمایش دو رقم ثانیه روی دو نمایشگر 5161AS',
          labelEn: 'Both 5161AS Displays Showing Seconds (00–59)',
          expectedChars: ALL_DECIMAL_DIGITS,
          minLitSegments: 2,
          minPassingDisplays: 2,
          targetText: '2/2 Digits Lit',
        }),
      ]);
    },
  },

  {
    id: 'lab-30-digital-clock-hhmmss',
    number: 40,
    track: 'ultra',
    difficulty: 'expert',
    schematicId: 'lab-40',
    titleFa: 'پروژه الترا: ساعت دیجیتال سخت‌افزاری ۶ رقمی بن‌ایتر (۵ بردبورد HH:MM:SS)',
    titleEn: 'Ultra Project: Ben Eater 5-Breadboard 6-Digit Hardware Digital Clock (HH:MM:SS)',
    subtitleFa: 'ساعت ۲۴ ساعته تمام‌سخت‌افزاری با ۵ بردبورد پشته‌ای: منبع AC ۹Vrms، پل ۴ دیودی 1N4007، خازن صافی ۱۰۰۰ µF، رگولاتور LM7805، کلاک NE555 و ۶ طبقه 74HC90/CD4511/5161AS',
    subtitleEn: '5-board stacked Ben Eater flat-wire 24h clock: 9 Vrms AC → 4× 1N4007 Bridge → 1000 µF Cap → LM7805 +5V, NE555 1 Hz, 6× 74HC90, 6× CD4511 & 6× 5161AS',
    theoryFa:
      'این پروژه جامع دانشگاهی (با الهام از معماری ۵ بردبورد پشته‌ای بن‌ایتر و سیم‌کشی تخت متعامد ۲۲ AWG) یک ساعت دیجیتال ۲۴ ساعته واقعی ($\\mathrm{HH:MM:SS}$) را از ورودی برق متناوب تا نمایشگر بدون هیچ میکروکنترلری پیاده‌سازی می‌کند. روی بردبورد ۵، منبع متناوب APS-500X ($9\\,\\mathrm{V_{rms}},\\;60\\,\\mathrm{Hz}$) از طریق پل دیودی تمام‌موج ۴× 1N4007 یکسو شده و توسط خازن صافی $1000\\,\\mu\\mathrm{F}$ هموار می‌شود تا رگولاتور LM7805CT ولتاژ پایدار $+5.00\\,\\mathrm{V}$ تولید کند (در صورت حذف خازن صافی، افت ولتاژ ریپل ۱۲۰ هرتزی موجب افت تغذیه و توقف ساعت می‌شود). تایمر NE555 کلاک $f \\approx 1.02\\,\\mathrm{Hz}$ تولید کرده و شش شمارنده SN74HC90N به همراه گیت‌های مد-۶۰/مد-۲۴ و شش دیکدر CD4511BE ارقام ساعت را روی شش نمایشگر 5161AS نمایش می‌دهند.',
    theoryEn:
      'Inspired by Ben Eater’s iconic 5-breadboard flat-wire digital clock, this microcontroller-free 24-hour clock (HH:MM:SS) stacks five interlocked MB-102 boards with 100% flush orthogonal 22 AWG hookup wires from AC mains to display. On BB5, an APS-500X $9\\,\\mathrm{V_{rms}}$ / $60\\,\\mathrm{Hz}$ AC source feeds a 4× 1N4007 full-wave bridge rectifier and $1000\\,\\mu\\mathrm{F}$ bulk filter capacitor into LM7805CT to produce a clean $+5.00\\,\\mathrm{V}$ rail (removing the filter capacitor causes true 120 Hz brown-out dropout, halting the clock!). BB5 also runs the $1.02\\,\\mathrm{Hz}$ NE555 timebase and 74HC86 XOR Hour/Minute set buttons, driving 6× SN74HC90N counters on BB4, the BB3 bus highway, 6× CD4511BE decoders on BB2, and 6× 5161AS digits + 4 colon LEDs on BB1.',
    stepsFa: [
      'پنج بردبورد MB-102 (BB1 تا BB5) را به‌صورت عمودی پشت سر هم قفل کرده و ریل‌های تغذیه +۵V (قرمز) و GND (مشکی) را در چپ، راست و میانه هر بردبورد با سیم تخت متصل کنید.',
      'روی BB5: منبع متناوب APS-500X (۹ Vrms، ۶۰ Hz) را به پل تمام‌موج ۴× 1N4007، خازن صافی ۱۰۰۰ µF (C_IN) و رگولاتور LM7805CT ببندید و سپس کلاک ۱ هرتز NE555، گیت XOR مدل 74HC86 و کلیدهای BTN_MIN و BTN_HR را نصب کنید.',
      'روی BB4 و BB3: شش شمارنده SN74HC90N (با جامپر QA→CKB روی هر آی‌سی) و دو گیت 74HC08 مد-۶۰/مد-۲۴ را نصب کرده و ۲۴ خط سبز BCD را از طریق بزرگراه BB3 به BB2 هدایت کنید.',
      'روی BB2 و BB1: شش دیکدر CD4511BE، شش نمایشگر 5161AS با مقاومت‌های ۲۲۰ اهم کاتد مشترک و ۴ LED دونقطه را سیم‌کشی کرده و شمارش زنده ۲۴ ساعته و کلاک ۱ هرتز روی RIGOL را بررسی کنید!',
    ],
    stepsEn: [
      'Stack five MB-102 breadboards vertically (BB1..BB5) and link their +5 V (red) and GND (black) power rails at left, right, and center splits.',
      'On BB5: wire the APS-500X AC source (9 Vrms, 60 Hz) → 4× 1N4007 full-wave bridge → 1000 µF filter cap (C_IN) → LM7805CT +5 V rail, plus the 1 Hz NE555 timebase, 74HC86 XOR gate, and BTN_MIN / BTN_HR pushbuttons.',
      'On BB4 & BB3: mount 6× SN74HC90N counters (explicit QA→CKB on every chip) + 2× 74HC08 Mod-60/24 gates, routing the 24 green BCD lines cleanly across the BB3 highway.',
      'On BB2 & BB1: wire 6× CD4511BE decoders to 6× 5161AS displays (with 220 Ω common-cathode resistors) & 4 red colon LEDs, then observe live HH:MM:SS ticking & 1 Hz RIGOL trace!',
    ],
    expectedOutputFa: 'یکسوسازی تمام‌موج AC و تثبیت +۵ ولت از LM7805، روشن شدن هر ۶ رقم HH:MM:SS و ۴ LED دونقطه، عملکرد ۶× 74HC90 و ۶× CD4511 و گیت‌های مد-۶۰/مد-۲۴/XOR و پالس ۱ هرتز روی RIGOL CH1.',
    expectedOutputEn: 'Full-wave AC rectification + regulated +5.00 V from LM7805, all 6× 74HC90 counters, 6× CD4511 decoders, 2× 74HC08 Mod-60/24 resets, 74HC86 XOR set-time logic, 6× 5161AS digits, colon LEDs & 1 Hz RIGOL clock active.',
    bom: BEN_EATER_CLOCK_BOM,
    buildPreset: buildBenEaterDigitalClockPreset,
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'ac'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'clock-lm7805-5v',
          catalogId: 'reg-lm7805',
          designator: 'VR1',
          posPinId: 'OUT',
          negPinId: 'GND',
          labelFa: 'تثبیت ولتاژ +۵ ولت رگولاتور LM7805CT',
          labelEn: 'LM7805CT +5.00 V Regulated Bus Voltage',
          minV: 4.8,
          maxV: 5.2,
          targetText: '4.80–5.20 V',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'clock-6-74hc90',
          catalogId: 'ic-74hc90',
          labelFa: 'فعال بودن هر ۶ شمارنده BCD 74HC90 (HH:MM:SS)',
          labelEn: 'All 6 SN74HC90N BCD Counter Stages Active',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          minPassingCount: 6,
          targetText: '6/6 74HC90 Active',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'clock-6-cd4511',
          catalogId: 'ic-cd4511',
          labelFa: 'فعال بودن هر ۶ دیکدر CD4511BE (HH:MM:SS)',
          labelEn: 'All 6 CD4511BE 7-Segment Decoders Active',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          minPassingCount: 6,
          targetText: '6/6 CD4511 Active',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'clock-mod-gates',
          catalogId: 'ic-74hc08',
          labelFa: 'فعال بودن گیت‌های ریست مد-۶۰ و مد-۲۴ (2× 74HC08)',
          labelEn: 'Both Mod-60 & Mod-24 Reset Gates (74HC08) Active',
          minPassingCount: 2,
          targetText: '2/2 Reset ICs ON',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'clock-xor-gate',
          catalogId: 'ic-74hc86',
          labelFa: 'فعال بودن گیت XOR تنظیم ساعت/دقیقه (74HC86)',
          labelEn: 'Set-Time XOR Gate (SN74HC86N) Active',
          minPassingCount: 1,
          targetText: '74HC86 ON',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'clock-6-displays',
          labelFa: 'نمایش کامل ۶ رقم ساعت روی 5161AS (HH:MM:SS)',
          labelEn: 'All 6 5161AS 7-Segment Displays Lit (HH:MM:SS)',
          expectedChars: ALL_DECIMAL_DIGITS,
          minLitSegments: 2,
          minPassingDisplays: 6,
          targetText: '6/6 Digits Active',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'clock-colon-led',
          catalogId: 'led-red',
          labelFa: 'روشن بودن ۴ LED دونقطه جداکننده ساعت',
          labelEn: 'Clock Colon Indicator LEDs Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
        checkRigolCh1Criterion(ctx, {
          id: 'clock-1hz-rigol',
          labelFa: 'پالس کلاک ۱ هرتز NE555 روی RIGOL CH1',
          labelEn: '1 Hz Master Clock Trace on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · f ≈ 1 Hz',
          minVpp: 2.5,
          minFreqHz: 0.4,
          maxFreqHz: 2.5,
        }),
      ]);
    },
  },


  // =========================================================================
  // TRACK 4: HYBRID & MULTI-DOMAIN SYSTEMS (#31–#40)
  // =========================================================================

  {
    id: 'lab-31-battery-7805-logic',
    number: 31,
    track: 'hybrid',
    difficulty: 'medium',
    schematicId: 'lab-31',
    titleFa: 'آزمایش ۳۱: تغذیه باتری ۹V + رگولاتور LM7805 → مدار منطقی 74HC08',
    titleEn: 'Lab 31: 9V Battery + LM7805 Regulated 5V Logic Supply → 74HC08 AND Gate',
    subtitleFa: 'تأمین تغذیه مستقل $+5.0\\,\\mathrm{V}$ از باتری کتابی 6F22 برای راه‌اندازی دیپ‌سوئیچ و گیت CMOS 74HC08',
    subtitleEn: 'Power a standalone DS-04 DIP + SN74HC08N CMOS logic circuit at $+5.0\\,\\mathrm{V}$ from a 9 V 6F22 battery',
    theoryFa:
      'آی‌سی‌های منطقی خانواده 74HC حداکثر تا $6\\,\\mathrm{V}$ را تحمل می‌کنند و اتصال مستقیم آن‌ها به باتری ۹ ولت باعث سوختگی (Overvoltage) می‌شود. رگولاتور خطی LM7805CT ولتاژ باتری کتابی 6F22 ($9\\,\\mathrm{V}$) را به ریل پایدار $+5.0\\,\\mathrm{V}$ (با خازن دکوپلاژ $100\\,\\mathrm{nF}$) کاهش داده و بدون نیاز به منبع تغذیه رومیزی، مدار منطقی AND با ورودی DIP1 = [1, 1] و LED سبز را ایمن راه‌اندازی می‌کند.',
    theoryEn:
      '74HC CMOS logic ICs tolerate at most $6\\,\\mathrm{V}$ and suffer burnout on raw $9\\,\\mathrm{V}$ battery rails. An LM7805CT linear regulator with a $100\\,\\mathrm{nF}$ decoupling cap steps the 6F22 battery down to a clean $+5.0\\,\\mathrm{V}$ logic rail, safely driving DS-04 DIP inputs ([1, 1]) through SN74HC08N into the Green LED.',
    stepsFa: [
      'باتری ۹ ولت کتابی 6F22 را کنار بردبورد قرار داده و پایانه + آن را به پایه IN (E9) رگولاتور LM7805CT (در E10) و پایانه − را به زمین B− ببندید.',
      'خروجی رگولاتور (E11) را با خازن صافی $100\\,\\mathrm{nF}$ به ریل تغذیه ۵ ولت T+ وصل کنید.',
      'دیپ‌سوئیچ DS-04 (در E18، کلیدهای ۱ و ۲ در حالت ON) و دو مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ را به ورودی‌های 1A و 1B آی‌سی 74HC08 (در E28) ببندید.',
      'خروجی 1Y (E30) را از طریق مقاومت $330\\,\\Omega$ به LED سبز وصل کرده و بدون روشن کردن منبع PSU، عملکرد مستقل مدار باتری‌خور را بررسی نمایید.',
    ],
    stepsEn: [
      'Place the 9 V 6F22 battery beside the board and wire + → LM7805CT IN (E9) and − → GND (B−).',
      'Decouple LM7805CT OUT (E11) with 100 nF and feed the regulated +5 V rail onto T+.',
      'Wire DS-04 DIP switches 1 & 2 ON (with 10 kΩ pulldowns) into SN74HC08N (E28) inputs 1A & 1B.',
      'Drive the Green LED from 1Y via 330 Ω and verify standalone battery-powered CMOS operation!',
    ],
    expectedOutputFa: 'تثبیت ولتاژ ریل ۵ ولت ($\\approx 5.0\\,\\mathrm{V}$) از باتری ۹V، خروجی 1Y = HIGH روی 74HC08 و روشن شدن LED سبز.',
    expectedOutputEn: 'Clean +5.0 V rail from the 9 V 6F22 battery, SN74HC08N asserting 1Y = HIGH, and Green LED lit.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'battery-9v-6f22', labelFa: 'باتری کتابی ۹ ولت 6F22', labelEn: '9V 6F22 Alkaline Battery', qty: 1 },
      { catalogId: 'reg-lm7805', labelFa: 'رگولاتور +۵V مدل LM7805CT', labelEn: 'LM7805CT +5V Regulator', qty: 1 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن دکوپلاژ ۱۰۰ نانوفاراد', labelEn: '100 nF Decoupling Cap', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit DIP Switch', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۲ عدد)', labelEn: '10 kΩ Pulldown Resistor (×2)', qty: 2 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مدل SN74HC08N', labelEn: 'SN74HC08N Quad AND IC', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز خروجی', labelEn: '5mm Green Logic LED', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        { catalogId: 'battery-9v-6f22', designator: 'BAT1', benchPos: [-0.145, 0.05] },
        { catalogId: 'reg-lm7805', designator: 'VR1', anchorHole: 'E10' },
        { catalogId: 'cap-cer-100n', designator: 'C1', pin1Hole: 'C11', pin2Hole: 'C13' },
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E18',
          iotConfig: iot({ dipStates: [true, true, false, false] }),
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'G18', pin2Hole: 'G14' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'H19', pin2Hole: 'H15' },
        { catalogId: 'ic-74hc08', designator: 'U1', anchorHole: 'E28' },
        { catalogId: 'res-330', designator: 'R3', pin1Hole: 'E38', pin2Hole: 'E43' },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'D43', pin2Hole: 'D46' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromCompPin: ['BAT1', '+'], toHole: 'A9', color: 'red' },
        { fromCompPin: ['BAT1', '-'], toHole: 'B-2', color: 'black' },
        { fromHole: 'A10', toHole: 'B-8', color: 'black' },
        { fromHole: 'A13', toHole: 'B-10', color: 'black' },
        { fromHole: 'A11', toHole: 'T+10', color: 'red' }, // +5V regulated onto T+
        { fromHole: 'T+16', toHole: 'A18', color: 'red' },
        { fromHole: 'T+17', toHole: 'A19', color: 'red' },
        { fromHole: 'J14', toHole: 'T-14', color: 'black' },
        { fromHole: 'J15', toHole: 'T-15', color: 'black' },
        { fromHole: 'I18', toHole: 'B28', color: 'yellow' },
        { fromHole: 'I19', toHole: 'B29', color: 'blue' },
        { fromHole: 'T+25', toHole: 'J28', color: 'red' },
        { fromHole: 'B-28', toHole: 'A34', color: 'black' },
        { fromHole: 'B30', toHole: 'A38', color: 'green' },
        { fromHole: 'A46', toHole: 'B-38', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'battery'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'lm7805-5v-rail',
          catalogId: 'reg-lm7805',
          posPinId: 'OUT',
          negPinId: 'GND',
          labelFa: 'تثبیت ولتاژ رگولاتور LM7805 روی +۵.۰ ولت',
          labelEn: 'LM7805 Regulated Output (+4.6 to +5.4 V)',
          minV: 4.6,
          maxV: 5.4,
          targetText: '5.0 V ± 0.4 V',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'and-gate-high',
          catalogId: 'ic-74hc08',
          labelFa: 'خروجی HIGH گیت AND (74HC08)',
          labelEn: 'SN74HC08N Powered & 1Y = HIGH',
          expectedPins: { '1Y': 'H' },
          targetText: '1Y = H',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'logic-led-green',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز مدار منطقی',
          labelEn: 'Green Logic Output LED Illuminated',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-32-ldr-opamp-motor',
    number: 32,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-32',
    titleFa: 'آزمایش ۳۲: کنترل موتور DC با فتوسل LDR + مقایسه‌گر LM741 + ماسفت',
    titleEn: 'Lab 32: Light-Activated DC Motor (LDR + LM741 Comparator → IRFZ44N MOSFET)',
    subtitleFa: 'مقایسه سطح نور ($500\\,\\mathrm{lux}$) در LM741 و راه‌اندازی موتور FA-130 با ماسفت IRFZ44N و دیود هرزگرد شاتکی',
    subtitleEn: 'Compare LDR brightness ($500\\,\\mathrm{lux}$) with LM741 to switch a flyback-protected FA-130 motor via IRFZ44N',
    theoryFa:
      'در نور روشن ($500\\,\\mathrm{lux}$)، مقاومت فتوسل GL5528 به حدود $R_{\\mathrm{LDR}} \\approx 4.3\\,\\mathrm{k\\Omega}$ کاهش یافته و ولتاژ ورودی غیرمعکوس $V_+ \\approx 4.2\\,\\mathrm{V}$ از آستانه مرجع $V_- = 3.0\\,\\mathrm{V}$ فراتر می‌رود. خروجی LM741 ($\\approx 4.5\\,\\mathrm{V} > V_{\\mathrm{th}}$) گیت ماسفت قدرت IRFZ44N را تحریک کرده و جریان حدود $0.48\\,\\mathrm{A}$ را از موتور براش‌دار FA-130 عبور می‌دهد. دیود شاتکی 1N5819 به‌صورت موازی معکوس (Flyback) از ماسفت در برابر پالس القایی موتور محافظت می‌کند.',
    theoryEn:
      'Under bright light ($500\\,\\mathrm{lux}$), the GL5528 resistance drops to $\\approx 4.3\\,\\mathrm{k\\Omega}$, driving LM741 $V_+ \\approx 4.2\\,\\mathrm{V} > V_- = 3.0\\,\\mathrm{V}$. The comparator output ($\\approx 4.5\\,\\mathrm{V} > V_{\\mathrm{th}}$) switches IRFZ44N hard ON to spin the FA-130 DC motor, while the reverse-biased 1N5819 Schottky flyback diode suppresses inductive kickback.',
    stepsFa: [
      'منبع تغذیه MATRIX را روی $6.0\\,\\mathrm{V}$ (محدوده جریان $1.5\\,\\mathrm{A}$) تنظیم کرده و به ریل‌های T+ و B− وصل کنید.',
      'مقایسه‌گر LM741 (در E24) را با مقسم مرجع $V_- = 3.0\\,\\mathrm{V}$ (دو مقاومت $10\\,\\mathrm{k\\Omega}$) و مقسم نوری LDR (روی $500\\,\\mathrm{lux}$) + $10\\,\\mathrm{k\\Omega}$ روی IN+ ببندید.',
      'خروجی پایه ۶ (F26) را به گیت ماسفت IRFZ44N (در E38) متصل کرده و سورس آن را زمین کنید.',
      'موتور FA-130 را بین +۶V و درین ماسفت (E38) همراه با دیود هرزگرد شاتکی 1N5819 ببندید و با کم‌کردن نور LDR توقف موتور را آزمایش کنید.',
    ],
    stepsEn: [
      'Set MATRIX PSU to 6.0 V / 1.5 A on T+ and B−.',
      'Build the LM741 (E24) comparator with a 3.0 V reference divider (2× 10 kΩ) on IN− and GL5528 (500 lux) + 10 kΩ on IN+.',
      'Wire LM741 OUT (Pin 6) to IRFZ44N Gate (E37) with Source (E39) grounded.',
      'Connect FA-130 DC Motor (+6 V → Drain E38) with parallel reverse 1N5819 flyback diode; lower lux in Inspector to stop the motor!',
    ],
    expectedOutputFa: 'خروجی HIGH مقایسه‌گر LM741 ($\\ge 3.5\\,\\mathrm{V}$)، هدایت کامل ماسفت IRFZ44N و چرخش سریع موتور FA-130.',
    expectedOutputEn: 'LM741 asserts HIGH ($\\ge 3.5\\,\\mathrm{V}$), turning IRFZ44N ON to spin the FA-130 motor smoothly (> 2,000 RPM).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۶V (MATRIX)', labelEn: 'MATRIX 6V DC PSU', qty: 1 },
      { catalogId: 'ic-lm741', labelFa: 'آپ‌امپ مقایسه‌گر LM741', labelEn: 'LM741 Op-Amp Comparator', qty: 1 },
      { catalogId: 'sensor-ldr-gl5528', labelFa: 'سنسور نور LDR GL5528', labelEn: 'GL5528 LDR Photoresistor', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت ۱۰ کیلواهم (۳ عدد)', labelEn: '10 kΩ Resistor (×3)', qty: 3 },
      { catalogId: 'mosfet-irfz44n', labelFa: 'ماسفت قدرت IRFZ44N', labelEn: 'IRFZ44N N-Ch MOSFET', qty: 1 },
      { catalogId: 'diode-1n5819', labelFa: 'دیود شاتکی هرزگرد 1N5819', labelEn: '1N5819 Schottky Flyback Diode', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور DC براش‌دار FA-130', labelEn: 'FA-130 Brushed DC Motor', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 6.0, ch1ILim: 1.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'ic-lm741', designator: 'U1', anchorHole: 'E24' },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'C16', pin2Hole: 'C25' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'B25', pin2Hole: 'B20' },
        {
          catalogId: 'sensor-ldr-gl5528',
          designator: 'LDR1',
          pin1Hole: 'B32',
          pin2Hole: 'B26',
          iotConfig: iot({ lightLux: 500 }),
          params15Override: { lightLux: 500 },
        },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'D26', pin2Hole: 'D30' },
        { catalogId: 'mosfet-irfz44n', designator: 'Q1', anchorHole: 'E38' },
        { catalogId: 'diode-1n5819', designator: 'D1', pin1Hole: 'C38', pin2Hole: 'C42' }, // Flyback A=Drain, K=+6V
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.145, 0.05] },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+20', toHole: 'J25', color: 'red' }, // LM741 V+
        { fromHole: 'B-22', toHole: 'A27', color: 'black' }, // LM741 V-
        { fromHole: 'T+13', toHole: 'A16', color: 'red' }, // R1 top +6V
        { fromHole: 'B-16', toHole: 'A20', color: 'black' }, // R2 bottom GND
        { fromHole: 'T+26', toHole: 'A32', color: 'red' }, // LDR1 top +6V
        { fromHole: 'B-25', toHole: 'E30', color: 'black' }, // R3 bottom GND
        { fromHole: 'G26', toHole: 'B37', color: 'yellow' }, // LM741 Pin 6 OUT -> MOSFET Gate
        { fromHole: 'A39', toHole: 'B-32', color: 'black' }, // MOSFET Source -> GND
        { fromHole: 'A42', toHole: 'T+36', color: 'red' }, // Flyback Cathode -> +6V
        { fromHole: 'T+44', toCompPin: ['MOT1', '+'], color: 'red' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B38', color: 'blue' }, // Motor - -> MOSFET Drain
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'ldr-cmp-high',
          catalogId: 'ic-lm741',
          posPinId: '6',
          negPinId: '4',
          labelFa: 'خروجی HIGH مقایسه‌گر LM741 در نور روشن',
          labelEn: 'LM741 Comparator Output HIGH (≥ 3.5 V)',
          minV: 3.5,
          targetText: '≥ 3.5 V',
        }),
        checkMotorCriterion(ctx, {
          id: 'ldr-motor-spin',
          labelFa: 'چرخش موتور FA-130 با فرمان ماسفت IRFZ44N',
          labelEn: 'FA-130 Motor Spinning via IRFZ44N MOSFET',
          minAbsRpm: 2000,
          minVoltageAbs: 2.5,
          targetText: '≥ 2000 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-33-ntc-thermal-fan',
    number: 33,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-33',
    titleFa: 'آزمایش ۳۳: فن خنک‌کننده هوشمند دمایی (NTC + LM741 + BJT + رله + موتور)',
    titleEn: 'Lab 33: Automatic Thermal Cooling Fan (NTC + LM741 + 2N2222A → Relay → Motor)',
    subtitleFa: 'کنترلر تمام‌آنالوگ دما ($65^\\circ\\mathrm{C}$): بافر امیتر-پیرو 2N2222A برای قطع‌و‌وصل مطمئن رله و فن FA-130',
    subtitleEn: 'All-analog $65^\\circ\\mathrm{C}$ thermostat: LM741 comparator + 2N2222A emitter-follower driving a 5 V Relay & FA-130 cooling fan',
    theoryFa:
      'در تغذیه تک‌ریل $5\\,\\mathrm{V}$، خروجی LM741 بین حدود $1.5\\,\\mathrm{V}$ (سرد) تا $3.5\\,\\mathrm{V}$ (داغ) نوسان می‌کند. طبقه بافر امیتر-پیرو با ترانزیستور 2N2222A و مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ با کسر افت $V_{BE} \\approx 0.7\\,\\mathrm{V}$، در دمای بالا ($65^\\circ\\mathrm{C}$) ولتاژ $V_E \\approx 2.8\\,\\mathrm{V} \\ge 2.0\\,\\mathrm{V}$ را به ورودی K1.IN تحویل داده (رله وصل → چرخش فن) و در دمای اتاق ($20^\\circ\\mathrm{C}$) با $V_E \\approx 0.8\\,\\mathrm{V}$ فن را به‌طور کامل خاموش می‌کند.',
    theoryEn:
      'On a single $5\\,\\mathrm{V}$ rail, LM741 swings between $\\approx 1.5\\,\\mathrm{V}$ (cool) and $\\approx 3.5\\,\\mathrm{V}$ (hot). A 2N2222A emitter-follower stage ($V_E = V_{\\mathrm{out}} - 0.7\\,\\mathrm{V}$) shifts that range cleanly across the $2.0\\,\\mathrm{V}$ relay trigger threshold ($\\approx 2.8\\,\\mathrm{V}$ ON at $65^\\circ\\mathrm{C}$ vs $\\approx 0.8\\,\\mathrm{V}$ OFF at $20^\\circ\\mathrm{C}$) to automate the FA-130 cooling fan.',
    stepsFa: [
      'مقایسه‌گر دمایی LM741 (در E24) را روی ۵ ولت با مقسم مرجع $V_- = 2.5\\,\\mathrm{V}$ و ترمیستور NTC (65°C) + $10\\,\\mathrm{k\\Omega}$ روی IN+ ببندید.',
      'خروجی LM741 (F26) را از طریق مقاومت $1\\,\\mathrm{k\\Omega}$ به بیس ترانزیستور 2N2222A (در E38، کلکتور به +۵V و امیتر با پول‌دان $10\\,\\mathrm{k\\Omega}$ به زمین) وصل کنید.',
      'امیتر ترانزیستور (E37) را به ورودی IN ماژول رله ۵ ولت (K1) و کنتاکت قدرت COM → NO را به موتور فن FA-130 ببندید.',
      'دمای ترمیستور NTC را در Inspector بین ۲۰ تا ۶۵ درجه جابه‌جا کرده و روشن/خاموش شدن خودکار فن را مشاهده کنید!',
    ],
    stepsEn: [
      'Wire LM741 (E24) on 5 V with a 2.5 V reference divider on IN− and MF52 NTC (65 °C) + 10 kΩ on IN+.',
      'Buffer LM741 OUT through 1 kΩ into 2N2222A Base (E38), tying Collector to +5 V and Emitter via 10 kΩ pulldown to GND.',
      'Route Emitter (E37) to 5 V Relay IN, and switch +5 V through COM → NO into the FA-130 cooling fan.',
      'Sweep NTC temperature from 65 °C down to 20 °C in Inspector to watch the thermostat fan auto-stop!',
    ],
    expectedOutputFa: 'در دمای ۶۵ درجه، وصل شدن کنتاکت رله ۵ ولت (COM↔NO) و چرخش زنده موتور فن FA-130.',
    expectedOutputEn: 'At 65 °C, the 5 V Relay closes (COM↔NO) and spins the FA-130 cooling fan (> 1,500 RPM).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۵V (MATRIX)', labelEn: 'MATRIX 5V DC PSU', qty: 1 },
      { catalogId: 'ic-lm741', labelFa: 'آپ‌امپ مقایسه‌گر LM741', labelEn: 'LM741 Comparator IC', qty: 1 },
      { catalogId: 'sensor-ntc-mf52', labelFa: 'ترمیستور دمایی NTC ۱۰k', labelEn: 'MF52-103 10 kΩ NTC', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت ۱۰ کیلواهم (۴ عدد)', labelEn: '10 kΩ Resistor (×4)', qty: 4 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم بیس', labelEn: '1 kΩ Base Resistor', qty: 1 },
      { catalogId: 'bjt-2n2222a', labelFa: 'ترانزیستور 2N2222A', labelEn: '2N2222A NPN Transistor', qty: 1 },
      { catalogId: 'module-relay-1ch', labelFa: 'ماژول رله ۱ کاناله ۵ ولت', labelEn: '1-Ch 5V Relay Module', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور فن DC FA-130', labelEn: 'FA-130 DC Fan Motor', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 1.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        { catalogId: 'ic-lm741', designator: 'U1', anchorHole: 'E24' },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'C16', pin2Hole: 'C25' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'B25', pin2Hole: 'B20' },
        {
          catalogId: 'sensor-ntc-mf52',
          designator: 'TH1',
          pin1Hole: 'B32',
          pin2Hole: 'B26',
          iotConfig: iot({ ambientTempC: 65 }),
          params15Override: { ambientTempC: 65 },
        },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'D26', pin2Hole: 'D30' },
        { catalogId: 'res-1k', designator: 'R4', pin1Hole: 'G26', pin2Hole: 'G34' },
        { catalogId: 'bjt-2n2222a', designator: 'Q1', anchorHole: 'E38' },
        { catalogId: 'res-10k', designator: 'R5', pin1Hole: 'C37', pin2Hole: 'C42' },
        { catalogId: 'module-relay-1ch', designator: 'K1', benchPos: [0.145, -0.02], iotConfig: iot({ manualTest: false }) },
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.145, 0.1] },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+20', toHole: 'J25', color: 'red' },
        { fromHole: 'B-22', toHole: 'A27', color: 'black' },
        { fromHole: 'T+13', toHole: 'A16', color: 'red' },
        { fromHole: 'B-16', toHole: 'A20', color: 'black' },
        { fromHole: 'T+26', toHole: 'A32', color: 'red' },
        { fromHole: 'B-25', toHole: 'E30', color: 'black' },
        { fromHole: 'I34', toHole: 'B38', color: 'yellow' }, // R4 -> Q1 Base
        { fromHole: 'T+35', toHole: 'A39', color: 'red' }, // Q1 Collector -> +5V
        { fromHole: 'A42', toHole: 'B-36', color: 'black' }, // R5 pulldown -> GND
        { fromHole: 'T+44', toCompPin: ['K1', 'VCC'], color: 'red' },
        { fromHole: 'B-44', toCompPin: ['K1', 'GND'], color: 'black' },
        { fromHole: 'B37', toCompPin: ['K1', 'IN'], color: 'green' }, // Q1 Emitter -> Relay IN
        { fromHole: 'T+46', toCompPin: ['K1', 'COM'], color: 'orange' },
        { fromCompPin: ['K1', 'NO'], toCompPin: ['MOT1', '+'], color: 'blue' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B-46', color: 'black' },
      ],
    }),
    verify(ctx) {
      const relay = ctx.components.find((c) => c.catalogId === 'module-relay-1ch');
      const relayTel = relay ? ctx.simResult.iotTelemetry?.[relay.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        {
          id: 'thermal-relay-closed',
          labelFa: 'وصل شدن رله خنک‌کننده در دمای ۶۵ درجه',
          labelEn: 'Thermal Fan Relay Energized at 65 °C (COM↔NO)',
          passed: Boolean(relayTel?.relayClosed),
          measuredText: relayTel?.relayClosed ? 'CLOSED (NO)' : 'OPEN (NC)',
          targetText: 'Energized ON',
        },
        checkMotorCriterion(ctx, {
          id: 'thermal-fan-spin',
          labelFa: 'چرخش زنده موتور فن DC FA-130',
          labelEn: 'FA-130 Cooling Fan Spinning Live',
          minAbsRpm: 1500,
          minVoltageAbs: 2.0,
          targetText: '≥ 1500 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-34-ne555-pwm-dc-motor',
    number: 34,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-34',
    titleFa: 'آزمایش ۳۴: کنترلر سرعت PWM موتور DC با NE555 + پتانسیومتر + ماسفت',
    titleEn: 'Lab 34: NE555 Variable-Speed PWM DC Motor Controller + IRFZ44N',
    subtitleFa: 'تنظیم فرکانس و عرض پالس با پتانسیومتر $10\\,\\mathrm{k\\Omega}$ برای درایو کم‌تلفات موتور FA-130 و نمایش روی RIGOL',
    subtitleEn: 'Generate variable PWM with NE555 + 10 kΩ pot to drive an FA-130 DC motor via IRFZ44N & 1N5819 flyback',
    theoryFa:
      'کنترل سرعت موتورهای DC با روش مدولاسیون عرض پالس (PWM) به‌جای مقاومت سری، تلفات گرمایی را به حداقل می‌رساند. تایمر NE555 با مقاومت $R_A = 1\\,\\mathrm{k\\Omega}$، پتانسیومتر $10\\,\\mathrm{k\\Omega}$ ($R_B \\approx 7.5\\,\\mathrm{k\\Omega}$) و خازن $100\\,\\mathrm{nF}$ موج مربعی با فرکانس $f \\approx \\frac{1.44}{(R_A + 2R_B)C} \\approx 900\\,\\mathrm{Hz}$ تولید کرده و گیت IRFZ44N را سوئیچ می‌کند؛ دیود شاتکی 1N5819 جریان هرزگرد آرمیچر موتور را در زمان خاموشی ماسفت عبور می‌دهد.',
    theoryEn:
      'PWM motor control eliminates linear resistor heat loss by rapidly switching power through an IRFZ44N MOSFET. NE555 with $R_A = 1\\,\\mathrm{k\\Omega}$, a $10\\,\\mathrm{k\\Omega}$ pot ($R_B \\approx 7.5\\,\\mathrm{k\\Omega}$), and $100\\,\\mathrm{nF}$ oscillates near $f \\approx 900\\,\\mathrm{Hz}$, driving the FA-130 motor while 1N5819 clamps inductive flyback.',
    stepsFa: [
      'نوسان‌ساز آستابل NE555 را در E14 روی ۶ ولت با مقاومت $R_A = 1\\,\\mathrm{k\\Omega}$، پتانسیومتر $10\\,\\mathrm{k\\Omega}$ (در E24، لغزنده روی ۷۵٪) و خازن $100\\,\\mathrm{nF}$ ببندید.',
      'خروجی NE555 (پایه ۳ = E16) را به گیت ماسفت IRFZ44N (در E34) و پراب RIGOL CH1 (در C16) متصل کنید.',
      'موتور FA-130 را بین +۶V و درین ماسفت همراه با دیود شاتکی هرزگرد 1N5819 ببندید.',
      'با چرخاندن پتانسیومتر در Inspector، تغییر زنده فرکانس موج روی RIGOL و سرعت موتور را مشاهده نمایید.',
    ],
    stepsEn: [
      'Build the 6 V NE555 PWM oscillator at E14 using R_A = 1 kΩ, 10 kΩ pot (E24, 75% wiper), and 100 nF cap.',
      'Wire NE555 OUT (Pin 3) to IRFZ44N Gate (E33) and probe C16 with RIGOL CH1.',
      'Connect FA-130 DC Motor (+6 V → Drain E34) with reverse 1N5819 Schottky flyback diode.',
      'Rotate the 10 kΩ pot in Inspector to observe live PWM changes on RIGOL CH1!',
    ],
    expectedOutputFa: 'موج PWM با فرکانس حدود ۹۰۰ هرتز روی RIGOL CH1 و چرخش روان موتور DC FA-130.',
    expectedOutputEn: 'Clean ~900 Hz PWM waveform on RIGOL CH1 driving the FA-130 brushed DC motor.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۶V (MATRIX)', labelEn: 'MATRIX 6V DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'ic-ne555', labelFa: 'آی‌سی تایمر NE555', labelEn: 'NE555 PWM Timer IC', qty: 1 },
      { catalogId: 'res-1k', labelFa: 'مقاومت ۱ کیلواهم', labelEn: '1 kΩ Charge Resistor', qty: 1 },
      { catalogId: 'pot-10k', labelFa: 'پتانسیومتر ۱۰k کنترل سرعت', labelEn: '10 kΩ Speed Control Pot', qty: 1 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن ۱۰۰ نانوفاراد', labelEn: '100 nF Timing Capacitor', qty: 1 },
      { catalogId: 'mosfet-irfz44n', labelFa: 'ماسفت قدرت IRFZ44N', labelEn: 'IRFZ44N Power MOSFET', qty: 1 },
      { catalogId: 'diode-1n5819', labelFa: 'دیود شاتکی هرزگرد 1N5819', labelEn: '1N5819 Flyback Diode', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور DC براش‌دار FA-130', labelEn: 'FA-130 Brushed DC Motor', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 6.0, ch1ILim: 1.5, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      useRigol: {
        ch1Hole: 'C16',
        ch1VScale: 2,
        ch1OffsetDivs: -1.5,
        timeScaleUs: 500,
        trigLevel: 2.5,
        selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
      },
      components: [
        { catalogId: 'ic-ne555', designator: 'U1', anchorHole: 'E14' },
        { catalogId: 'res-1k', designator: 'R1', pin1Hole: 'G10', pin2Hole: 'G15' },
        { catalogId: 'pot-10k', designator: 'RV1', anchorHole: 'E24', wiperPosition: 0.75 },
        { catalogId: 'cap-cer-100n', designator: 'C1', pin1Hole: 'D15', pin2Hole: 'D11' },
        { catalogId: 'mosfet-irfz44n', designator: 'Q1', anchorHole: 'E34' },
        { catalogId: 'diode-1n5819', designator: 'D1', pin1Hole: 'C34', pin2Hole: 'C38' },
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.145, 0.05] },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'T+8', toHole: 'J10', color: 'red' },
        { fromHole: 'T+12', toHole: 'J14', color: 'red' },
        { fromHole: 'T+14', toHole: 'A17', color: 'red' },
        { fromHole: 'B-11', toHole: 'A14', color: 'black' },
        { fromHole: 'B-9', toHole: 'A11', color: 'black' },
        { fromHole: 'H16', toHole: 'B15', color: 'yellow' }, // THR <-> TRG
        { fromHole: 'H15', toHole: 'B23', color: 'orange' }, // DIS -> RV1.1
        { fromHole: 'B24', toHole: 'A15', color: 'green' }, // RV1.W -> TRG (row A clears C1 body)
        { fromHole: 'B16', toHole: 'B33', color: 'blue' }, // NE555 OUT -> MOSFET Gate
        { fromHole: 'A35', toHole: 'B-30', color: 'black' }, // MOSFET Source -> GND
        { fromHole: 'A38', toHole: 'T+34', color: 'red' }, // Flyback K -> +6V
        { fromHole: 'T+44', toCompPin: ['MOT1', '+'], color: 'red' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B34', color: 'blue' }, // Motor - -> MOSFET Drain
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkRigolCh1Criterion(ctx, {
          id: 'pwm-motor-wave',
          labelFa: 'موج PWM تایمر NE555 روی RIGOL CH1',
          labelEn: 'NE555 PWM Drive Waveform on RIGOL CH1',
          targetText: 'Vpp ≥ 2.5 V · 300–2500 Hz',
          minVpp: 2.5,
          minFreqHz: 300,
          maxFreqHz: 2500,
        }),
        checkMotorCriterion(ctx, {
          id: 'pwm-motor-spin',
          labelFa: 'چرخش زنده موتور DC FA-130 با درایو PWM',
          labelEn: 'FA-130 Motor Spinning Under PWM Drive',
          minAbsRpm: 1000,
          minVoltageAbs: 1.5,
          targetText: '≥ 1000 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-35-hcsr04-logic-alarm',
    number: 35,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-35',
    titleFa: 'آزمایش ۳۵: دزدگیر اولتراسونیک با اینترلاک سخت‌افزاری AND + کلید مسلح‌سازی + RGB',
    titleEn: 'Lab 35: HC-SR04 Proximity Alarm + Hardware 74HC08 Arming Interlock + RGB',
    subtitleFa: 'ترکیب میکروکنترلر آردوینو، جسم مکعب مستطیل سه‌بعدی و گیت سخت‌افزاری $Y = \\mathrm{ALARM} \\cdot \\mathrm{ARMED}$',
    subtitleEn: 'Combine Arduino HC-SR04 3D raycast (obj-cuboid) with a hardware 74HC08 SPDT arming interlock ($Y = \\mathrm{ALARM} \\cdot \\mathrm{ARMED}$)',
    theoryFa:
      'در سیستم‌های ایمنی صنعتی، فعال‌سازی آژیر علاوه بر نرم‌افزار میکروکنترلر توسط یک گیت سخت‌افزاری (SN74HC08N) قفل (Interlock) می‌شود: $Y = \\mathrm{ALARM}_{\\mathrm{MCU}} \\cdot \\mathrm{ARM}_{\\mathrm{SW}}$. هنگامی که جسم مکعب مستطیل سه‌بعدی (obj-cuboid) در فاصله کمتر از $25\\,\\mathrm{cm}$ جلوی HC-SR04 باشد و کلید کشویی SW1 در حالت مسلح (+5V) قرار گیرد، خروجی 1Y بازر $2.4\\,\\mathrm{kHz}$ و کانال قرمز LED سه‌رنگ RGB1 را هم‌زمان روشن می‌کند.',
    theoryEn:
      'Safety-critical alarms add a physical CMOS hardware interlock (SN74HC08N): $Y = \\mathrm{ALARM}_{\\mathrm{MCU}} \\cdot \\mathrm{ARM}_{\\mathrm{SW}}$. When the 3D rectangular target (obj-cuboid) lies within $25\\,\\mathrm{cm}$ of HC-SR04 and slide switch SW1 asserts ARMED ($+5\\,\\mathrm{V}$), gate output 1Y sounds the $2.4\\,\\mathrm{kHz}$ buzzer and turns the RGB LED Red+Green (amber alert).',
    stepsFa: [
      'آردوینو Uno (برنامه Proximity Alarm) را سمت چپ و سنسور HC-SR04 را در I16 همراه با مکعب مستطیل سه‌بعدی (obj-cuboid) در فاصله ~۱۴ سانتی‌متری قرار دهید.',
      'کلید کشویی مسلح‌سازی SPDT (در E23) را بین +۵V و زمین ببندید (حالت پیش‌فرض ARMED = +5V).',
      'پایه آلارم آردوینو (D8) و خروجی SW1.COM را به گیت 74HC08 (در E28) وصل کرده و خروجی 1Y را به بازر (E40) و کانال قرمز RGB1 (در E53) ببندید.',
      'کلید SW1 را در Inspector خاموش کنید یا مکعب مستطیل سه‌بعدی را دور ببرید تا خاموش‌شدن آنی آژیر را ببینید!',
    ],
    stepsEn: [
      'Place Arduino Uno (Proximity Alarm), HC-SR04 at I16, and the 3D Rectangular Block (TARGET1) ~14 cm in front.',
      'Wire the SS12D00 slide switch (E23) between +5 V (ARMED) and GND (DISARMED).',
      'Feed Arduino D8 and SW1.COM into SN74HC08N (E28); route 1Y to Buzzer IO (E40) and RGB1 Red (via 330 Ω), and SW1.COM to RGB1 Green.',
      'Toggle SW1 to DISARMED or drag the 3D cuboid away to silence the hardware interlock live!',
    ],
    expectedOutputFa: 'شناسایی مکعب مستطیل سه‌بعدی ($<25\\,\\mathrm{cm}$)، خروجی 1Y = HIGH روی 74HC08، فعال شدن بازر و روشن شدن LED سه‌رنگ RGB.',
    expectedOutputEn: '3D cuboid detected (< 25 cm), SN74HC08N 1Y = HIGH, Buzzer sounding, and RGB status LED illuminated.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-hcsr04', labelFa: 'سنسور فاصله‌سنج HC-SR04', labelEn: 'HC-SR04 Ultrasonic Sensor', qty: 1 },
      { catalogId: 'obj-cuboid', labelFa: 'مکعب مستطیل سه‌بعدی (مانع)', labelEn: '3D Rectangular Block Target', qty: 1 },
      { catalogId: 'sw-slide-spdt', labelFa: 'کلید کشویی مسلح‌سازی SPDT', labelEn: 'SS12D00 SPDT Arm Switch', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND اینترلاک 74HC08', labelEn: 'SN74HC08N Interlock AND IC', qty: 1 },
      { catalogId: 'actuator-buzzer-5v', labelFa: 'ماژول بازر فعال ۵ ولت', labelEn: '5V Active Buzzer', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (۲ عدد)', labelEn: '330 Ω Resistor (×2)', qty: 2 },
      { catalogId: 'led-rgb-5mm', labelFa: 'ال‌ای‌دی RGB نشانگر وضعیت', labelEn: '5mm Common-Cathode RGB LED', qty: 1 },
    ],
    buildPreset: () => ({
      sceneObjects: [{ catalogId: 'obj-cuboid', label: 'TARGET1', x: hcsr04WorldX(10), z: 0.2 }],
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.155, 0.05],
          iotConfig: iot({ usbPowered: true, program: 'ultrasonic-alarm' }),
        },
        {
          catalogId: 'sensor-hcsr04',
          designator: 'SONAR1',
          anchorHole: 'G10',
          iotConfig: iot({ showBeam: true }),
        },
        { catalogId: 'sw-slide-spdt', designator: 'SW1', anchorHole: 'E23', switchClosed: false },
        { catalogId: 'ic-74hc08', designator: 'U1', anchorHole: 'E28' },
        { catalogId: 'actuator-buzzer-5v', designator: 'BZ1', anchorHole: 'E40', iotConfig: iot({ manualTest: false }) },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E45', pin2Hole: 'E49' },
        { catalogId: 'res-330', designator: 'R2', pin1Hole: 'G45', pin2Hole: 'G49' },
        { catalogId: 'led-rgb-5mm', designator: 'RGB1', anchorHole: 'E53' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+2', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-2', color: 'black' },
        { fromHole: 'T+8', toHole: 'I9', color: 'red' },
        { fromHole: 'T-11', toHole: 'I12', color: 'black' },
        { fromCompPin: ['MCU1', 'D9'], toHole: 'I10', color: 'yellow' },
        { fromCompPin: ['MCU1', 'D10'], toHole: 'I11', color: 'blue' },
        { fromHole: 'T+19', toHole: 'A22', color: 'red' }, // SW1.1 = +5V (ARMED)
        { fromHole: 'B-21', toHole: 'A24', color: 'black' }, // SW1.2 = GND (DISARMED)
        { fromCompPin: ['MCU1', 'D8'], toHole: 'B28', color: 'orange' }, // ALARM -> 74HC08 1A
        { fromHole: 'B23', toHole: 'B29', color: 'green' }, // SW1.COM -> 74HC08 1B
        { fromHole: 'T+25', toHole: 'J28', color: 'red' },
        { fromHole: 'B-30', toHole: 'A34', color: 'black' },
        { fromHole: 'T+35', toHole: 'A39', color: 'red' },
        { fromHole: 'B-36', toHole: 'A41', color: 'black' },
        { fromHole: 'B30', toHole: 'A40', color: 'purple' }, // 1Y -> Buzzer IO
        { fromHole: 'C30', toHole: 'A45', color: 'red' }, // 1Y -> R1 -> RGB.R
        { fromHole: 'C49', toHole: 'B53', color: 'red' },
        { fromHole: 'C23', toHole: 'J45', color: 'green' }, // SW1.COM -> R2 -> RGB.G
        { fromHole: 'J49', toHole: 'B55', color: 'green' },
        { fromHole: 'A54', toHole: 'B-46', color: 'black' }, // RGB GND
      ],
    }),
    verify(ctx) {
      const sonar = ctx.components.find((c) => c.catalogId === 'sensor-hcsr04');
      const bz = ctx.components.find((c) => c.catalogId === 'actuator-buzzer-5v');
      const sonarTel = sonar ? ctx.simResult.iotTelemetry?.[sonar.id] : undefined;
      const bzTel = bz ? ctx.simResult.iotTelemetry?.[bz.id] : undefined;
      const dist = sonarTel?.distanceCm;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'cuboid-hit',
          labelFa: 'شناسایی مکعب مستطیل سه‌بعدی در فاصله < 25 cm',
          labelEn: 'HC-SR04 Detects 3D Cuboid Target (< 25 cm)',
          passed: Boolean(sonarTel?.powered && typeof dist === 'number' && dist > 2 && dist < 25),
          measuredText: typeof dist === 'number' ? `${dist.toFixed(1)} cm` : 'Out of Range',
          targetText: '< 25 cm',
        },
        checkIcLogicCriterion(ctx, {
          id: 'interlock-and',
          catalogId: 'ic-74hc08',
          labelFa: 'خروجی HIGH گیت اینترلاک 74HC08 (مسلح + مانع)',
          labelEn: 'SN74HC08N Hardware Interlock 1Y = HIGH',
          expectedPins: { '1Y': 'H' },
          targetText: '1Y = H',
        }),
        {
          id: 'alarm-buzzer-on',
          labelFa: 'فعال شدن بازر آلارم ۵ ولت',
          labelEn: '5V Active Buzzer Sounding Alarm',
          passed: Boolean(bzTel?.buzzerActive),
          measuredText: bzTel?.buzzerActive ? '2.4 kHz ON' : 'OFF',
          targetText: 'Alarm ON',
        },
        checkRgbLedCriterion(ctx, {
          id: 'alarm-rgb',
          labelFa: 'روشن شدن نشانگر RGB (قرمز هشدار + سبز مسلح)',
          labelEn: 'RGB Status LED Lit (Red Alarm + Green Armed)',
          minR: 0.15,
          minAnyChannel: 0.2,
          targetText: 'R ≥ 15%',
        }),
      ]);
    },
  },

  {
    id: 'lab-36-dip-security-lock',
    number: 36,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-36',
    titleFa: 'آزمایش ۳۶: قفل رمز ۴ بیتی سخت‌افزاری (DIP → 74HC266 → 74HC08 → CD4511)',
    titleEn: 'Lab 36: 4-Bit Hardware Passcode Lock (DIP → XNOR → AND → CD4511 Blanking)',
    subtitleFa: 'مقایسه بیت‌به‌بیت با رمز سخت‌افزاری $0101_2 = 5$ و کنترل پایه BL نمایشگر سون‌سگمنت و قفل سبز',
    subtitleEn: 'Match 4-bit DIP code against hardcoded key 0101₂ (5) to unblank CD4511 (BL) and unlock the Green LED',
    theoryFa:
      'این قفل دیجیتال تمام‌سخت‌افزاری هر چهار بیت دیپ‌سوئیچ DS-04 را با کلید ثابت $K = 0101_2$ (رقم ۵) در چهار گیت XNOR (CD74HC266E) مقایسه کرده و خروجی آن‌ها را در درخت سه-گیتی AND (SN74HC08N) ترکیب می‌کند: $\\mathrm{UNLOCK} = \\prod_{i=0}^{3} (D_i \\odot K_i)$. سیگنال $\\mathrm{UNLOCK}$ مستقیماً پایه خاموش‌سازی BL دیکدر CD4511BE را کنترل می‌کند؛ بنابراین با وارد کردن هر رمز اشتباهی نمایشگر کاملاً خاموش و قفل بسته می‌شود!',
    theoryEn:
      'This pure-logic electronic safe compares all four DS-04 bits against hardwired passcode $K = 0101_2$ (5) across four CD74HC266E XNOR gates, AND-ing all four matches inside SN74HC08N ($\\mathrm{UNLOCK} = \\prod (D_i \\odot K_i)$). UNLOCK drives CD4511BE active-low Blanking (BL) and the Green unlock LED—any wrong bit blanks the 7-segment display immediately!',
    stepsFa: [
      'دیپ‌سوئیچ DS-04 (در E6، رمز صحیح [ON, OFF, ON, OFF] = ۵) را با ۴ مقاومت پول‌دان $10\\,\\mathrm{k\\Omega}$ به چهار گیت XNOR (در E14) ببندید.',
      'ورودی مرجع دوم گیت‌های XNOR را به کلید سخت‌افزاری 1B=+5V, 2B=GND, 3B=+5V, 4B=GND متصل کنید.',
      'چهار خروجی XNOR را با درخت ۳-گیتی AND در 74HC08 (در E23) ترکیب کرده و خروجی 3Y (UNLOCK) را به پایه BL (E36) دیکدر CD4511 (در E33) و LED سبز وصل کنید.',
      'در Inspector یکی از کلیدهای DIP را تغییر دهید تا خاموش‌شدن فوری رقم ۵ روی سون‌سگمنت و قفل‌شدن مدار را تجربه کنید!',
    ],
    stepsEn: [
      'Mount DS-04 at E6 ([true, false, true, false] = 5) with four 10 kΩ pulldowns feeding CD74HC266E (E14).',
      'Tie the reference pins of the four XNOR gates to the hardcoded key 1010 (K0=1, K1=0, K2=1, K3=0).',
      'AND all four XNOR outputs inside SN74HC08N (E23) and drive both CD4511 BL (E36) and the Green unlock LED from 3Y.',
      'Flip any DIP switch in Inspector to test wrong-passcode blanking & lockout live!',
    ],
    expectedOutputFa: 'تطابق کامل هر ۴ بیت رمز (1Y..4Y = H)، فعال شدن UNLOCK = H، نمایش رقم «5» روی 5161AS و روشن شدن LED سبز.',
    expectedOutputEn: 'All 4 XNOR gates & AND tree assert HIGH (UNLOCK), unblanking digit 5 on 5161AS and lighting the Green LED.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۵V (MATRIX)', labelEn: 'MATRIX 5V DC PSU', qty: 1 },
      { catalogId: 'sw-dip-4', labelFa: 'دیپ‌سوئیچ رمز ۴ بیتی DS-04', labelEn: 'DS-04 4-Bit Passcode DIP', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت پول‌دان ۱۰k (۴ عدد)', labelEn: '10 kΩ Pulldown Resistor (×4)', qty: 4 },
      { catalogId: 'ic-74hc266', labelFa: 'آی‌سی XNOR مدل CD74HC266E', labelEn: 'CD74HC266E Quad XNOR', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND مدل SN74HC08N', labelEn: 'SN74HC08N Quad AND', qty: 1 },
      { catalogId: 'ic-cd4511', labelFa: 'دیکدر سون‌سگمنت CD4511BE', labelEn: 'CD4511BE BCD Decoder', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم', labelEn: '330 Ω Resistor', qty: 1 },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز باز شدن قفل', labelEn: '5mm Green Unlock LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 5.0, ch1ILim: 0.6, ch1PosHole: 'T+2', ch1NegHole: 'B-2', outputEnabled: true },
      components: [
        {
          catalogId: 'sw-dip-4',
          designator: 'DIP1',
          anchorHole: 'E6',
          iotConfig: iot({ dipStates: [true, false, true, false] }), // Passcode = 0101_2 = 5
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'I6', pin2Hole: 'T-2' },
        { catalogId: 'res-10k', designator: 'R2', pin1Hole: 'I7', pin2Hole: 'T-5' },
        { catalogId: 'res-10k', designator: 'R3', pin1Hole: 'I8', pin2Hole: 'T-6' },
        { catalogId: 'res-10k', designator: 'R4', pin1Hole: 'I9', pin2Hole: 'T-11' },
        { catalogId: 'ic-74hc266', designator: 'U1', anchorHole: 'E14' },
        { catalogId: 'ic-74hc08', designator: 'U2', anchorHole: 'E23' },
        { catalogId: 'ic-cd4511', designator: 'U3', anchorHole: 'E33' },
        { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E43' },
        { catalogId: 'res-330', designator: 'R5', pin1Hole: 'E51', pin2Hole: 'E55' },
        { catalogId: 'led-green', designator: 'D1', pin1Hole: 'D55', pin2Hole: 'D58' },
      ],
      wires: [
        { fromHole: 'B-1', toHole: 'T-1', color: 'black' },
        // DIP power & pulldowns (R1..R4 directly tie F6..F9 to T-4..T-7 above row I, leaving G & H open!)
        { fromHole: 'T+4', toHole: 'A6', color: 'red' },
        { fromHole: 'T+5', toHole: 'A7', color: 'red' },
        { fromHole: 'T+6', toHole: 'A8', color: 'red' },
        { fromHole: 'T+7', toHole: 'A9', color: 'red' },
        // 4-bit XNOR passcode check against K = [1, 0, 1, 0]
        { fromHole: 'T+11', toHole: 'J14', color: 'red' }, // U1 VCC
        { fromHole: 'B-16', toHole: 'A20', color: 'black' }, // U1 GND
        { fromHole: 'G6', toHole: 'B14', color: 'yellow' }, // D0 -> 1A
        { fromHole: 'T+10', toHole: 'A15', color: 'red' }, // K0=1 -> 1B
        { fromHole: 'G7', toHole: 'B17', color: 'green' }, // D1 -> 2A
        { fromHole: 'B-14', toHole: 'A18', color: 'black' }, // K1=0 -> 2B
        { fromHole: 'G8', toHole: 'G19', color: 'blue' }, // D2 -> 3A (F19)
        { fromHole: 'T+12', toHole: 'J18', color: 'red' }, // K2=1 -> 3B (F18)
        { fromHole: 'G9', toHole: 'G16', color: 'purple' }, // D3 -> 4A (F16)
        { fromHole: 'T-13', toHole: 'J15', color: 'black' }, // K3=0 -> 4B (F15)
        // 4-input AND tree on U2 (74HC08 at E23) -> 3Y (F29) = UNLOCK
        { fromHole: 'T+18', toHole: 'J23', color: 'red' },
        { fromHole: 'B-22', toHole: 'A29', color: 'black' },
        { fromHole: 'C16', toHole: 'B23', color: 'yellow' }, // U1.1Y -> U2.1A
        { fromHole: 'C19', toHole: 'B24', color: 'green' }, // U1.2Y -> U2.1B
        { fromHole: 'H20', toHole: 'B26', color: 'blue' }, // U1.3Y -> U2.2A
        { fromHole: 'H17', toHole: 'B27', color: 'purple' }, // U1.4Y -> U2.2B
        { fromHole: 'C25', toHole: 'H28', color: 'orange' }, // U2.1Y -> U2.3A (F28)
        { fromHole: 'C28', toHole: 'H27', color: 'white' }, // U2.2Y -> U2.3B (F27)
        // CD4511 BCD inputs from DIP + BL gated by UNLOCK (U2.3Y = F29)
        { fromHole: 'H6', toHole: 'B39', color: 'yellow' }, // D0 -> A
        { fromHole: 'H7', toHole: 'B33', color: 'green' }, // D1 -> B
        { fromHole: 'H8', toHole: 'B34', color: 'blue' }, // D2 -> C
        { fromHole: 'H9', toHole: 'B38', color: 'purple' }, // D3 -> D
        { fromHole: 'I29', toHole: 'B36', color: 'orange' }, // UNLOCK -> CD4511 BL (active-low blanking!)
        ...wireCd4511ToDisp(33, 43, 28, { tieBlToVcc: false }),
        // Green unlock LED
        { fromHole: 'J29', toHole: 'A51', color: 'green' },
        { fromHole: 'A58', toHole: 'B-46', color: 'black' },
      ],
    }),
    verify(ctx) {
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkIcLogicCriterion(ctx, {
          id: 'lock-xnor-4bit',
          catalogId: 'ic-74hc266',
          labelFa: 'تطابق هر ۴ بیت رمز در CD74HC266E (1Y..4Y = H)',
          labelEn: 'CD74HC266E All 4 Passcode Bits Matched (1Y..4Y=H)',
          expectedPins: { '1Y': 'H', '2Y': 'H', '3Y': 'H', '4Y': 'H' },
          targetText: '4/4 Match',
        }),
        checkIcLogicCriterion(ctx, {
          id: 'lock-and-unlock',
          catalogId: 'ic-74hc08',
          labelFa: 'فعال شدن خروجی قفل‌گشا UNLOCK (3Y = H)',
          labelEn: 'SN74HC08N Master UNLOCK Signal (3Y = H)',
          expectedPins: { '3Y': 'H' },
          targetText: 'UNLOCK = H',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'lock-disp-5',
          labelFa: 'نمایش رقم رمز «5» روی 5161AS (غیرخاموش)',
          labelEn: '5161AS Unblanked Displaying Code Digit 5',
          expectedChars: ['5'],
          minLitSegments: 5,
          targetText: "Digit '5'",
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'lock-green-led',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز بازشدن قفل',
          labelEn: 'Green Unlocked Indicator LED Lit',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% glow',
        }),
      ]);
    },
  },

  {
    id: 'lab-37-arduino-7seg-rgb',
    number: 37,
    track: 'hybrid',
    difficulty: 'hard',
    schematicId: 'lab-37',
    titleFa: 'آزمایش ۳۷: درایور ترکیبی آردوینو C++ → دیکدر CD4511 سون‌سگمنت + RGB PWM',
    titleEn: 'Lab 37: Arduino C++ Sketch → CD4511 7-Segment + PWM RGB Color Controller',
    subtitleFa: 'تولید باس BCD رقم ۷ ($0111_2$) روی D2..D5 و ترکیب رنگی سه کانال PWM روی D9..D11 با کد C++ واقعی',
    subtitleEn: 'Run a real Arduino C++ sketch outputting BCD 7 (0111₂) to CD4511/5161AS alongside 3-channel RGB PWM',
    theoryFa:
      'به جای اشغال ۷ پایه میکروکنترلر برای درایو مستقیم سون‌سگمنت، با استفاده از دیکدر سخت‌افزاری CD4511BE تنها ۴ پایه دیجیتال (D2..D5) برای ارسال کد BCD ($0111_2 = 7$) کافی است و پایه‌های PWM آردوینو (D9, D10, D11) آزاد می‌مانند تا هم‌زمان رنگ دلخواه را با analogWrite() روی LED-RGB-5MM ترکیب نمایند.',
    theoryEn:
      'Offloading 7-segment decoding to a hardware CD4511BE reduces Arduino pin count from 7 pins down to 4 BCD bits (D2–D5 driving 0111₂ = 7), freeing hardware PWM pins D9, D10, D11 for simultaneous full-color analogWrite() mixing on a common-cathode RGB LED.',
    stepsFa: [
      'آردوینو Uno (با کد C++ سفارشی BCD-7 + RGB PWM) را سمت چپ بردبورد قرار داده و ریل‌های ۵V/GND را وصل کنید.',
      'دیکدر CD4511BE (در E14) و نمایشگر 5161AS (در E25) را سیم‌کشی کرده و پایه‌های D2..D5 را به ورودی‌های A, B, C, D دیکدر ببندید.',
      'سه کانال PWM (D9, D10, D11) را از طریق سه مقاومت $330\\,\\Omega$ به پایه‌های R, G, B ال‌ای‌دی RGB (در E47) متصل نمایید.',
      'در ویرایشگر کد آردوینو می‌توانید بیت‌های BCD یا مقادیر analogWrite را تغییر داده و روی برد سه‌بعدی آپلود کنید!',
    ],
    stepsEn: [
      'Place Arduino Uno (Custom C++ BCD-7 + RGB sketch) beside the board and wire 5 V & GND rails.',
      'Wire CD4511BE (E14) → 5161AS (E25) and connect Arduino D2–D5 to BCD pins A, B, C, D.',
      'Connect PWM pins D9, D10, D11 through three 330 Ω resistors to RGB1 R, G, B anodes (E47).',
      'Edit the C++ sketch in the Code Editor to change the displayed digit (0–9) or RGB color mix live!',
    ],
    expectedOutputFa: 'نمایش دقیق رقم «7» روی سون‌سگمنت 5161AS و روشن شدن هم‌زمان هر سه کانال R, G, B ال‌ای‌دی سه‌رنگ.',
    expectedOutputEn: '5161AS displays digit 7 decoded by CD4511BE while all 3 RGB LED channels illuminate together.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'ic-cd4511', labelFa: 'دیکدر سون‌سگمنت CD4511BE', labelEn: 'CD4511BE BCD→7-Seg IC', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (۳ عدد)', labelEn: '330 Ω Resistor (×3)', qty: 3 },
      { catalogId: 'led-rgb-5mm', labelFa: 'ال‌ای‌دی RGB کاتد مشترک', labelEn: '5mm Common-Cathode RGB LED', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.155, 0.05],
          iotConfig: iot({
            usbPowered: true,
            program: 'custom-code',
            sketchRunning: true,
            sketchCode: `// Lab 37: Arduino BCD 7 (D2..D5 -> CD4511) + Full-Color RGB PWM (D9..D11)
void setup() {
  pinMode(2, OUTPUT);
  pinMode(3, OUTPUT);
  pinMode(4, OUTPUT);
  pinMode(5, OUTPUT);
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
  Serial.begin(9600);
  Serial.println("LAB 37: BCD 7 + RGB ONLINE");
}

void loop() {
  // BCD 0111 = 7 (A=D2=1, B=D3=1, C=D4=1, D=D5=0)
  digitalWrite(2, HIGH);
  digitalWrite(3, HIGH);
  digitalWrite(4, HIGH);
  digitalWrite(5, LOW);

  // Full bright tri-color RGB mix
  analogWrite(9, 255);
  analogWrite(10, 245);
  analogWrite(11, 250);
  delay(400);
}
`,
          }),
        },
        { catalogId: 'ic-cd4511', designator: 'U1', anchorHole: 'E14' },
        { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E25' },
        { catalogId: 'res-330', designator: 'R1', pin1Hole: 'E34', pin2Hole: 'E38' },
        { catalogId: 'res-330', designator: 'R2', pin1Hole: 'G34', pin2Hole: 'G38' },
        { catalogId: 'res-330', designator: 'R3', pin1Hole: 'E40', pin2Hole: 'E44' },
        { catalogId: 'led-rgb-5mm', designator: 'RGB1', anchorHole: 'E47' },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+2', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-2', color: 'black' },
        // BCD bus Arduino -> CD4511 (E14: B=E14, C=E15, D=E19, A=E20)
        { fromCompPin: ['MCU1', 'D2'], toHole: 'B20', color: 'yellow' },
        { fromCompPin: ['MCU1', 'D3'], toHole: 'B14', color: 'green' },
        { fromCompPin: ['MCU1', 'D4'], toHole: 'B15', color: 'blue' },
        { fromCompPin: ['MCU1', 'D5'], toHole: 'B19', color: 'purple' },
        ...wireCd4511ToDisp(14, 25, 14),
        // RGB PWM bus Arduino -> 3x 330R -> RGB1 (E47: R=E47, GND=E48, G=E49, B=E50)
        { fromCompPin: ['MCU1', 'D9'], toHole: 'A34', color: 'red' },
        { fromHole: 'C38', toHole: 'B47', color: 'red' },
        { fromCompPin: ['MCU1', 'D10'], toHole: 'J34', color: 'green' },
        { fromHole: 'J38', toHole: 'B49', color: 'green' },
        { fromCompPin: ['MCU1', 'D11'], toHole: 'A40', color: 'blue' },
        { fromHole: 'C44', toHole: 'B50', color: 'blue' },
        { fromHole: 'A48', toHole: 'B-44', color: 'black' },
      ],
    }),
    verify(ctx) {
      const uno = ctx.components.find((c) => c.catalogId === 'arduino-uno-r3');
      const unoTel = uno ? ctx.simResult.iotTelemetry?.[uno.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'uno-sketch-on',
          labelFa: 'اجرای زنده کد C++ روی آردوینو Uno',
          labelEn: 'Arduino Uno R3 Powered & Executing C++ Sketch',
          passed: Boolean(unoTel?.powered),
          measuredText: unoTel?.powered ? 'C++ Running' : 'OFF',
          targetText: '5 V Active',
        },
        checkIcLogicCriterion(ctx, {
          id: 'cd4511-digit7',
          catalogId: 'ic-cd4511',
          labelFa: 'کدگشایی رقم ۷ توسط CD4511BE',
          labelEn: 'CD4511BE Decodes BCD 0111₂ → Digit 7',
          expectedDecodedDigits: ['7'],
          targetText: "Decoded = '7'",
        }),
        checkSevenSegCriterion(ctx, {
          id: 'disp-digit7',
          labelFa: 'نمایش رقم «7» روی سون‌سگمنت 5161AS',
          labelEn: '5161AS 7-Segment Displaying Digit 7',
          expectedChars: ['7'],
          minLitSegments: 3,
          targetText: "Digit '7'",
        }),
        checkRgbLedCriterion(ctx, {
          id: 'rgb-tricolor',
          labelFa: 'روشن شدن هم‌زمان هر سه کانال R, G, B',
          labelEn: 'All 3 RGB Channels Illuminated (R + G + B)',
          minR: 0.15,
          minG: 0.15,
          minB: 0.15,
          targetText: 'R,G,B ≥ 15%',
        }),
      ]);
    },
  },

  {
    id: 'lab-38-esp32-smart-greenhouse',
    number: 38,
    track: 'hybrid',
    difficulty: 'expert',
    schematicId: 'lab-38',
    titleFa: 'آزمایش ۳۸: گلخانه هوشمند اینترنت اشیاء (ESP32 + DHT22 + خاک + LDR + OLED + پمپ)',
    titleEn: 'Lab 38: ESP32 IoT Smart Greenhouse (DHT22 + Soil + LDR + OLED + Relay Pump)',
    subtitleFa: 'پایش هم‌زمان دما، رطوبت هوا، نور محیط ($250\\,\\mathrm{lux}$) و خشکی خاک ($20\\%$) با آبیاری خودکار پمپ FA-130',
    subtitleEn: 'Multi-sensor ESP32 greenhouse: DHT22 climate, LDR lux divider, YL-69 soil sensor (20% dry), OLED telemetry & Relay pump',
    theoryFa:
      'این سامانه گلخانه هوشمند از تغذیه دوگانه ESP32 بهره می‌برد: ریل بالایی T+ ($3.3\\,\\mathrm{V}$) سنسورهای DHT22، رطوبت خاک YL-69، مقسم نوری فتوسل GL5528 (متصل به ADC پایه D34) و نمایشگر OLED I2C را تغذیه می‌کند، در حالی که ریل پایینی B+ ($5.0\\,\\mathrm{V}$ از VIN) انرژی ماژول رله و موتور پمپ FA-130 را تأمین می‌نماید. با خشک‌بودن خاک ($20\\% < 50\\%$)، ESP32 روی پایه D5 رله را وصل کرده و هم‌زمان داده‌های زنده را روی OLED نمایش می‌دهد.',
    theoryEn:
      'This IoT greenhouse separates dual rails from ESP32: top T+ ($3.3\\,\\mathrm{V}$) feeds DHT22, YL-69 soil sensor, the GL5528 LDR ADC divider (D34), and I2C OLED, while bottom B+ ($5.0\\,\\mathrm{V}$ from VIN) powers the 5 V Relay and FA-130 water pump. Dry soil ($20\\% < 50\\%$) asserts D13 HIGH so ESP32 energizes D5, spinning the irrigation pump while streaming live climate telemetry to OLED.',
    stepsFa: [
      'برد ESP32 DevKit V1 (در B9، برنامه Soil Auto-Irrigation) را نصب کرده و ریل T+ را به 3V3 و ریل B+ را به 5V VIN متصل کنید.',
      'مقسم نوری LDR + $10\\,\\mathrm{k\\Omega}$ (به D34)، سنسور DHT22 (به D4)، سنسور خاک YL-69 (رطوبت ۲۰٪، DO به D13) و OLED I2C (به D22/D21) را روی ریل $3.3\\,\\mathrm{V}$ ببندید.',
      'ماژول رله ۵ ولت (IN ← D5) و موتور پمپ FA-130 را روی ریل ۵ ولت B+ سیم‌کشی نمایید.',
      'نمایش زنده دما و وضعیت خاک روی OLED و چرخش موتور پمپ را بررسی کرده و با افزایش رطوبت خاک پمپ را متوقف کنید!',
    ],
    stepsEn: [
      'Seat ESP32 DevKit V1 at B9 (Soil Auto-Irrigation), routing 3V3 to T+ and 5 V VIN to B+.',
      'Wire LDR + 10 kΩ divider → D34, DHT22 → D4, YL-69 Soil (20% dry) DO → D13, and OLED SCL/SDA → D22/D21 on 3.3 V.',
      'Connect 5 V Relay (IN ← D5) and FA-130 pump motor onto the 5 V B+ rail.',
      'Verify live °C telemetry on OLED and spinning pump motor; raise moisture > 50% in Inspector to stop irrigation!',
    ],
    expectedOutputFa: 'نمایش زنده دما و رطوبت روی OLED، تشخیص خاک خشک (۲۰٪)، وصل شدن رله و چرخش زنده موتور پمپ FA-130.',
    expectedOutputEn: 'OLED renders live °C/RH & soil telemetry while ESP32 closes the Relay to spin the FA-130 irrigation pump.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'esp32-devkit-v1', labelFa: 'برد ESP32 DevKit V1', labelEn: 'ESP32 DevKit V1 MCU', qty: 1 },
      { catalogId: 'sensor-ldr-gl5528', labelFa: 'سنسور نور LDR GL5528', labelEn: 'GL5528 LDR Sensor', qty: 1 },
      { catalogId: 'res-10k', labelFa: 'مقاومت مقسم ۱۰k', labelEn: '10 kΩ LDR Divider Resistor', qty: 1 },
      { catalogId: 'sensor-dht22', labelFa: 'سنسور دما و رطوبت DHT22', labelEn: 'DHT22 Temp/RH Sensor', qty: 1 },
      { catalogId: 'sensor-soil-moisture', labelFa: 'سنسور رطوبت خاک YL-69', labelEn: 'YL-69 Soil Moisture Sensor', qty: 1 },
      { catalogId: 'oled-096-i2c', labelFa: 'نمایشگر OLED 0.96" I2C', labelEn: '0.96" I2C OLED Display', qty: 1 },
      { catalogId: 'module-relay-1ch', labelFa: 'ماژول رله ۱ کاناله ۵ ولت', labelEn: '1-Ch 5V Relay Module', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور پمپ DC FA-130', labelEn: 'FA-130 DC Pump Motor', qty: 1 },
    ],
    buildPreset: () => ({
      components: [
        {
          catalogId: 'esp32-devkit-v1',
          designator: 'ESP1',
          anchorHole: 'B9',
          iotConfig: iot({ usbPowered: true, program: 'soil-irrigation' }),
        },
        {
          catalogId: 'sensor-ldr-gl5528',
          designator: 'LDR1',
          pin1Hole: 'E20',
          pin2Hole: 'E24',
          iotConfig: iot({ lightLux: 250 }),
          params15Override: { lightLux: 250 },
        },
        { catalogId: 'res-10k', designator: 'R1', pin1Hole: 'D24', pin2Hole: 'D28' },
        {
          catalogId: 'sensor-dht22',
          designator: 'DHT1',
          anchorHole: 'E32',
          iotConfig: iot({ temperatureC: 27.5, humidityPct: 58 }),
        },
        {
          catalogId: 'sensor-soil-moisture',
          designator: 'MOIST1',
          anchorHole: 'F40',
          iotConfig: iot({ moisturePct: 20, thresholdPct: 50 }),
        },
        {
          catalogId: 'oled-096-i2c',
          designator: 'OLED1',
          anchorHole: 'F52',
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
        { catalogId: 'module-relay-1ch', designator: 'K1', benchPos: [0.145, -0.02], iotConfig: iot({ manualTest: false }) },
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.145, 0.1] },
      ],
      wires: [
        // Dual rails: T+ = 3.3V (sensors & OLED), B+ = 5.0V (Relay & Motor), T-/B- = GND
        { fromHole: 'A2', toHole: 'T+2', color: 'orange' }, // ESP32 3V3 -> T+
        { fromHole: 'A3', toHole: 'B-2', color: 'black' }, // ESP32 GND_B -> B-
        { fromHole: 'J15', toHole: 'T-15', color: 'black' }, // ESP32 GND_T -> T-
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromHole: 'J16', toHole: 'B+16', color: 'red' }, // ESP32 5V VIN -> B+
        // LDR divider -> D34 (I5)
        { fromHole: 'T+18', toHole: 'A20', color: 'orange' },
        { fromHole: 'A28', toHole: 'B-26', color: 'black' },
        { fromHole: 'C24', toHole: 'J5', color: 'yellow' },
        // DHT22 (E32) -> D4 (B6)
        { fromHole: 'T+26', toHole: 'A31', color: 'orange' },
        { fromHole: 'B-28', toHole: 'A33', color: 'black' },
        { fromHole: 'A32', toHole: 'A6', color: 'green' },
        // Soil Moisture (F40) -> D13 (I14)
        { fromHole: 'T+34', toHole: 'I39', color: 'orange' },
        { fromHole: 'T-36', toHole: 'I40', color: 'black' },
        { fromHole: 'I41', toHole: 'J14', color: 'purple' },
        // OLED (F52) -> D22 SCL (B15) & D21 SDA (B12)
        { fromHole: 'T+44', toHole: 'I52', color: 'orange' },
        { fromHole: 'T-44', toHole: 'I51', color: 'black' },
        { fromHole: 'A15', toHole: 'J53', color: 'yellow' },
        { fromHole: 'A12', toHole: 'J54', color: 'blue' },
        // 5V Relay & Pump Motor (B+ 5V, IN <- D5 at B9; rail taps left of OLED1 body)
        { fromHole: 'B+28', toCompPin: ['K1', 'VCC'], color: 'red' },
        { fromHole: 'B-48', toCompPin: ['K1', 'GND'], color: 'black' },
        { fromHole: 'A9', toCompPin: ['K1', 'IN'], color: 'green' },
        { fromHole: 'B+26', toCompPin: ['K1', 'COM'], color: 'red' },
        { fromCompPin: ['K1', 'NO'], toCompPin: ['MOT1', '+'], color: 'blue' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B-49', color: 'black' },
      ],
    }),
    verify(ctx) {
      const esp = ctx.components.find((c) => c.catalogId === 'esp32-devkit-v1');
      const dht = ctx.components.find((c) => c.catalogId === 'sensor-dht22');
      const soil = ctx.components.find((c) => c.catalogId === 'sensor-soil-moisture');
      const oled = ctx.components.find((c) => c.catalogId === 'oled-096-i2c');
      const relay = ctx.components.find((c) => c.catalogId === 'module-relay-1ch');
      const espTel = esp ? ctx.simResult.iotTelemetry?.[esp.id] : undefined;
      const dhtTel = dht ? ctx.simResult.iotTelemetry?.[dht.id] : undefined;
      const soilTel = soil ? ctx.simResult.iotTelemetry?.[soil.id] : undefined;
      const oledTel = oled ? ctx.simResult.iotTelemetry?.[oled.id] : undefined;
      const relayTel = relay ? ctx.simResult.iotTelemetry?.[relay.id] : undefined;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'gh-esp32',
          labelFa: 'روشن بودن ESP32 گلخانه هوشمند',
          labelEn: 'ESP32 DevKit V1 Online (3.3 V + 5 V Dual Rail)',
          passed: Boolean(espTel?.powered),
          measuredText: espTel?.powered ? 'Online' : 'OFF',
          targetText: 'Online',
        },
        {
          id: 'gh-dht-oled',
          labelFa: 'پایش DHT22 و نمایش زنده روی OLED',
          labelEn: 'DHT22 Live Telemetry Rendered on OLED',
          passed: Boolean(dhtTel?.powered && oledTel?.powered && (oledTel.oledData?.primaryText ?? '').includes('°C')),
          measuredText: oledTel?.powered ? (oledTel.oledData?.primaryText ?? 'ON') : 'OLED OFF',
          targetText: 'Live °C / % RH',
        },
        {
          id: 'gh-soil-relay',
          labelFa: 'تشخیص خاک خشک و وصل شدن رله پمپ',
          labelEn: 'Dry Soil Detected → Irrigation Relay Closed',
          passed: Boolean(soilTel?.powered && soilTel.statusTextEn.includes('Dry') && relayTel?.relayClosed),
          measuredText: relayTel?.relayClosed ? 'Dry → Relay ON' : 'Relay OFF',
          targetText: 'Dry + Relay ON',
        },
        checkMotorCriterion(ctx, {
          id: 'gh-pump-spin',
          labelFa: 'چرخش زنده موتور پمپ آبیاری FA-130',
          labelEn: 'FA-130 Irrigation Pump Spinning Live',
          minAbsRpm: 1500,
          minVoltageAbs: 2.0,
          targetText: '≥ 1500 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-39-ultrasonic-conveyor-counter',
    number: 39,
    track: 'hybrid',
    difficulty: 'expert',
    schematicId: 'lab-39',
    titleFa: 'آزمایش ۳۹: خط نوار نقاله صنعتی و شمارنده اقلام (HC-SR04 + استوانه + CD4026 + موتور)',
    titleEn: 'Lab 39: Ultrasonic Industrial Conveyor Item Counter (HC-SR04 + CD4026 + Motor)',
    subtitleFa: 'شمارش خودکار بسته‌های استوانه‌ای (obj-cylinder) در مقابل HC-SR04 روی سون‌سگمنت CD4026 هم‌زمان با حرکت نوار نقاله',
    subtitleEn: 'Detect 3D cylinder items (obj-cylinder) passing HC-SR04 to clock a CD4026 7-segment counter while FA-130 drives the belt',
    theoryFa:
      'در خطوط بسته‌بندی کارخانه، سنسور فاصله‌سنج اولتراسونیک HC-SR04 عبور هر محصول استوانه‌ای (obj-cylinder) را در فاصله کمتر از $25\\,\\mathrm{cm}$ تشخیص می‌دهد. کد C++ آردوینو با هر تشخیص، یک پالس لبه بالارونده روی پایه D7 به شمارنده سخت‌افزاری CD4026BE ارسال کرده تا تعداد قطعات را روی نمایشگر سون‌سگمنت 5161AS ثبت کند، در حالی که موتور FA-130 نوار نقاله را پیوسته به حرکت درمی‌آورد.',
    theoryEn:
      'On an automated packaging conveyor, HC-SR04 detects each passing 3D cylinder (obj-cylinder, $<25\\,\\mathrm{cm}$). An Arduino C++ sketch sends rising clock pulses on D7 into the hardware CD4026BE counter/driver to increment the 5161AS production tally while the FA-130 motor continuously drives the conveyor belt.',
    stepsFa: [
      'آردوینو Uno (با کد C++ شمارنده نوار نقاله) را سمت چپ و موتور نوار نقاله FA-130 را سمت راست بردبورد قرار دهید.',
      'سنسور HC-SR04 را در I14 نصب کرده و استوانه سه‌بعدی (BOX1) را در فاصله ~۱۴ سانتی‌متری مقابل آن بگذارید.',
      'شمارنده CD4026BE (در E26) و نمایشگر 5161AS (در E38) را سیم‌کشی کرده و پایه پالس آردوینو D7 را به CD4026.CLK (A26) متصل کنید.',
      'اجرای شمارش زنده اقلام روی سون‌سگمنت و چرخش موتور نقاله را ببینید؛ با دور کردن استوانه شمارش متوقف می‌شود!',
    ],
    stepsEn: [
      'Place Arduino Uno (Custom C++ Conveyor Counter) on the left and the FA-130 conveyor motor on the right.',
      'Seat HC-SR04 at I14 with the 3D Cylinder item (BOX1) positioned ~14 cm in front of the beam.',
      'Wire CD4026BE (E26) → 5161AS (E38) and route Arduino D7 clock pulses into CD4026.CLK (A26).',
      'Watch live item counting on the 7-segment display alongside the running conveyor motor!',
    ],
    expectedOutputFa: 'شناسایی استوانه سه‌بعدی ($<25\\,\\mathrm{cm}$)، فعال بودن شمارنده CD4026 و نمایشگر 5161AS و چرخش پیوسته موتور نقاله.',
    expectedOutputEn: '3D cylinder detected (< 25 cm), CD4026 + 5161AS actively tallying items, and FA-130 conveyor motor spinning.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'arduino-uno-r3', labelFa: 'برد آردوینو Uno R3', labelEn: 'Arduino Uno R3 MCU', qty: 1 },
      { catalogId: 'sensor-hcsr04', labelFa: 'سنسور فاصله‌سنج HC-SR04', labelEn: 'HC-SR04 Ultrasonic Sensor', qty: 1 },
      { catalogId: 'obj-cylinder', labelFa: 'استوانه سه‌بعدی (بسته محصول)', labelEn: '3D Cylinder Conveyor Item', qty: 1 },
      { catalogId: 'ic-cd4026', labelFa: 'شمارنده سون‌سگمنت CD4026BE', labelEn: 'CD4026BE Decade Counter', qty: 1 },
      { catalogId: 'display-7seg-5161as', labelFa: 'نمایشگر سون‌سگمنت 5161AS', labelEn: '5161AS 7-Segment Display', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور نوار نقاله FA-130', labelEn: 'FA-130 Conveyor DC Motor', qty: 1 },
    ],
    buildPreset: () => ({
      sceneObjects: [{ catalogId: 'obj-cylinder', label: 'BOX1', x: hcsr04WorldX(14), z: 0.2 }],
      components: [
        {
          catalogId: 'arduino-uno-r3',
          designator: 'MCU1',
          benchPos: [-0.155, 0.05],
          iotConfig: iot({
            usbPowered: true,
            program: 'custom-code',
            sketchRunning: true,
            sketchCode: `// Lab 39: Ultrasonic Conveyor Item Counter -> CD4026 CLK (D7)
void setup() {
  pinMode(9, OUTPUT);
  pinMode(7, OUTPUT);
  pinMode(13, OUTPUT);
  Serial.begin(9600);
  Serial.println("CONVEYOR COUNTER STARTED");
}

void loop() {
  digitalWrite(9, HIGH);
  float dist = readUltrasonicCm();
  if (dist > 0 && dist < 25) {
    digitalWrite(7, LOW);
    digitalWrite(13, HIGH);
    delay(60);
    digitalWrite(7, HIGH);
    Serial.print("ITEM COUNT PULSE (cm): ");
    Serial.println(dist);
    delay(140);
  } else {
    digitalWrite(7, LOW);
    digitalWrite(13, LOW);
    delay(150);
  }
}
`,
          }),
        },
        { catalogId: 'sensor-hcsr04', designator: 'SONAR1', anchorHole: 'G14', iotConfig: iot({ showBeam: true }) },
        { catalogId: 'ic-cd4026', designator: 'U1', anchorHole: 'E26' },
        { catalogId: 'display-7seg-5161as', designator: 'DISP1', anchorHole: 'E38' },
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.145, 0.05] },
      ],
      wires: [
        { fromHole: 'B-3', toHole: 'T-3', color: 'black' },
        { fromCompPin: ['MCU1', '5V'], toHole: 'T+2', color: 'red' },
        { fromCompPin: ['MCU1', 'GND1'], toHole: 'B-2', color: 'black' },
        { fromHole: 'T+10', toHole: 'I13', color: 'red' },
        { fromHole: 'T-13', toHole: 'I16', color: 'black' },
        { fromCompPin: ['MCU1', 'D9'], toHole: 'I14', color: 'yellow' },
        { fromCompPin: ['MCU1', 'D10'], toHole: 'I15', color: 'blue' },
        { fromCompPin: ['MCU1', 'D7'], toHole: 'A26', color: 'green' }, // Pulse -> CD4026 CLK
        { fromHole: 'J27', toHole: 'T-20', color: 'black' }, // CD4026 RST -> GND
        ...wireCd4026ToDisp(26, 38, 22),
        { fromHole: 'T+46', toCompPin: ['MOT1', '+'], color: 'red' },
        { fromCompPin: ['MOT1', '-'], toHole: 'B-46', color: 'black' },
      ],
    }),
    verify(ctx) {
      const uno = ctx.components.find((c) => c.catalogId === 'arduino-uno-r3');
      const sonar = ctx.components.find((c) => c.catalogId === 'sensor-hcsr04');
      const unoTel = uno ? ctx.simResult.iotTelemetry?.[uno.id] : undefined;
      const sonarTel = sonar ? ctx.simResult.iotTelemetry?.[sonar.id] : undefined;
      const dist = sonarTel?.distanceCm;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        {
          id: 'conv-uno-on',
          labelFa: 'اجرای کد شمارشگر روی آردوینو Uno',
          labelEn: 'Arduino Uno R3 Running Conveyor Counter Sketch',
          passed: Boolean(unoTel?.powered),
          measuredText: unoTel?.powered ? 'Running' : 'OFF',
          targetText: '5 V Running',
        },
        {
          id: 'conv-cyl-hit',
          labelFa: 'تشخیص استوانه سه‌بعدی روی نوار نقاله (< 25 cm)',
          labelEn: 'HC-SR04 Detecting 3D Cylinder Item (< 25 cm)',
          passed: Boolean(sonarTel?.powered && typeof dist === 'number' && dist > 2 && dist < 25),
          measuredText: typeof dist === 'number' ? `${dist.toFixed(1)} cm` : 'No Target',
          targetText: '< 25 cm',
        },
        checkIcLogicCriterion(ctx, {
          id: 'conv-cd4026',
          catalogId: 'ic-cd4026',
          labelFa: 'عملکرد شمارنده CD4026BE',
          labelEn: 'CD4026BE Item Counter Active (0–9)',
          expectedDecodedDigits: ALL_DECIMAL_DIGITS,
          targetText: '0–9 Active',
        }),
        checkSevenSegCriterion(ctx, {
          id: 'conv-7seg',
          labelFa: 'نمایش شمارش اقلام روی سون‌سگمنت 5161AS',
          labelEn: '5161AS Displaying Active Production Count',
          expectedChars: ALL_DECIMAL_DIGITS,
          minLitSegments: 2,
          targetText: 'Digit 0–9',
        }),
        checkMotorCriterion(ctx, {
          id: 'conv-motor',
          labelFa: 'چرخش پیوسته موتور نوار نقاله FA-130',
          labelEn: 'FA-130 Conveyor Belt Motor Spinning',
          minAbsRpm: 1500,
          minVoltageAbs: 2.0,
          targetText: '≥ 1500 RPM',
        }),
      ]);
    },
  },

  {
    id: 'lab-40-autonomous-smart-lab-capstone',
    number: 40,
    track: 'hybrid',
    difficulty: 'expert',
    schematicId: 'lab-40',
    titleFa: 'آزمایش ۴۰: پروژه جامع آزمایشگاه هوشمند خودکار (Capstone چندحوزه‌ای)',
    titleEn: 'Lab 40: Autonomous Smart-Lab Multi-Domain Capstone (Power + ESP32 + Logic + Actuator)',
    subtitleFa: 'یکپارچه‌سازی کامل ۴ شاخه: رگولاتور LM7805 + ESP32 + دیوار سه‌بعدی HC-SR04 + DHT22 + OLED + اینترلاک 74HC08 + رله + موتور + RGB + RIGOL',
    subtitleEn: 'Full 4-track integration: 9V→LM7805 5V + ESP32 + 3D Wall HC-SR04 + DHT22 + OLED + 74HC08 Interlock + Relay + Motor + RGB + RIGOL',
    theoryFa:
      'پروژه نهایی آزمایشگاه ۴۰ تمامی ۴ محور مهندسی برق را در یک سیستم خودکار متحد می‌کند: (۱) تغذیه آنالوگ: منبع $9\\,\\mathrm{V}$ از طریق LM7805CT ریل پایدار $+5.0\\,\\mathrm{V}$ را می‌سازد و برد ESP32 بدون USB از طریق پایه VIN روشن شده و ریل $3.3\\,\\mathrm{V}$ خود را برای DHT22 و OLED تولید می‌کند؛ (۲) حسگری سه‌بعدی: HC-SR04 فاصله دیوار بازتابنده (BARRIER1) را می‌سنجد و روی OLED و اسیلوسکوپ RIGOL نمایش می‌دهد؛ (۳) اینترلاک منطقی: گیت SN74HC08N دو سیگنال هشدار ESP32 (D4 و D19) را AND کرده و به سطح $5\\,\\mathrm{V}$ تبدیل می‌کند؛ (۴) عملگر قدرت: رله ۵ ولت وصل شده، موتور فن/گیت FA-130 را به چرخش درمی‌آورد و وضعیت را با RGB1 نشان می‌دهد.',
    theoryEn:
      'Capstone Lab 40 unifies all four tracks into one autonomous cyber-physical bench: (1) Analog Power: 9 V PSU → LM7805CT regulated $+5.0\\,\\mathrm{V}$ powering ESP32 via VIN (USB unplugged) whose internal $3.3\\,\\mathrm{V}$ rail feeds DHT22 & OLED; (2) 3D Sensing: HC-SR04 raycasts the movable 3D BARRIER1 wall onto OLED & RIGOL CH1; (3) Digital Interlock: SN74HC08N ANDs dual ESP32 alarm outputs (D4 & D19) into a 5 V safety trigger; (4) Power Actuation: 5 V Relay closes to spin the FA-130 motor while lighting the RGB alarm indicator.',
    stepsFa: [
      'بردبورد ۱ (عقب — تغذیه و پردازنده): ریل قدرت ۹ ولت (B+) را به LM7805CT (در E5) + خازن $100\\,\\mathrm{nF}$ وصل کرده و خروجی ۵ ولت (T+) را به VIN برد ESP32 (در B26 بدون USB) و همچنین به بردبورد ۲ منتقل کنید؛ سنسور DHT22 را با فاصله آزاد در A50 (تغذیه 3V3) ببندید.',
      'بردبورد ۲ (جلو — حسگری، اینترلاک و نمایشگر): سنسور فاصله‌سنج HC-SR04 را در H16 روبه‌روی دیوار بازتابنده سه‌بعدی (BARRIER1) و نمایشگر OLED را در F58 نصب کنید.',
      'سیگنال‌های هشدار ESP32 (پایه‌های D4 و D19 روی بردبورد ۱) را به گیت اینترلاک 74HC08 (در E42 بردبورد ۲) وصل کرده و خروجی 1Y (۵V) را به رله K1 و کانال قرمز RGB1 (در D34) بدهید.',
      'موتور FA-130 را به کنتاکت NO رله و پراب RIGOL CH1 را روی گره تست آزاد H3 بردبورد ۲ (ECHO) قرار داده و یکپارچگی کل سامانه ۲-بردبورده را تأیید کنید!',
    ],
    stepsEn: [
      'Breadboard 1 (Rear — Power & MCU): Feed 9 V PSU (B+) through LM7805CT (E5) + 100 nF onto regulated +5 V (T+), powering ESP32 (B26 via VIN, USB OFF) and bridging +5 V / GND to BB2; seat DHT22 cleanly at A50 on 3V3.',
      'Breadboard 2 (Front — Sensors, Interlock & Display): Seat HC-SR04 (H16 facing 3D BARRIER1 unobstructed) and 0.96" I2C OLED (F58 on 3V3).',
      'Route ESP32 alarm outputs D4 & D19 from BB1 into SN74HC08N (E42 on BB2) to drive Relay K1.IN and RGB1 Red (D34 via 330 Ω R1).',
      'Connect FA-130 motor through Relay COM → NO and probe the isolated ECHO test tap (H3 on BB2) with RIGOL CH1 to validate the full dual-breadboard capstone!',
    ],
    expectedOutputFa: 'تثبیت ۵ ولت LM7805، روشن‌شدن ESP32 از VIN، پرتویابی دیوار سه‌بعدی روی OLED و RIGOL، خروجی 1Y=H روی 74HC08، وصل رله، چرخش موتور و روشنایی RGB.',
    expectedOutputEn: 'LM7805 +5 V rail → VIN-powered ESP32 → 3D wall detected on OLED & RIGOL CH1 → 74HC08 1Y=H → Relay closed → FA-130 spinning & RGB lit!',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه MB-102 (۲ عدد)', labelEn: 'MB-102 830 Breadboard (×2)', qty: 2 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۹V (MATRIX)', labelEn: 'MATRIX 9V DC PSU', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL DS1054Z', labelEn: 'RIGOL DS1054Z Scope', qty: 1 },
      { catalogId: 'reg-lm7805', labelFa: 'رگولاتور +۵V مدل LM7805CT', labelEn: 'LM7805CT +5V Regulator', qty: 1 },
      { catalogId: 'cap-cer-100n', labelFa: 'خازن دکوپلاژ ۱۰۰ نانوفاراد', labelEn: '100 nF Decoupling Cap', qty: 1 },
      { catalogId: 'esp32-devkit-v1', labelFa: 'برد ESP32 DevKit V1', labelEn: 'ESP32 DevKit V1 MCU', qty: 1 },
      { catalogId: 'sensor-dht22', labelFa: 'سنسور دما و رطوبت DHT22', labelEn: 'DHT22 Temp/RH Sensor', qty: 1 },
      { catalogId: 'sensor-hcsr04', labelFa: 'سنسور فاصله‌سنج HC-SR04', labelEn: 'HC-SR04 Ultrasonic Sensor', qty: 1 },
      { catalogId: 'obj-wall', labelFa: 'دیوار بازتابنده سه‌بعدی (مانع)', labelEn: '3D Reflector Wall Barrier', qty: 1 },
      { catalogId: 'oled-096-i2c', labelFa: 'نمایشگر OLED 0.96" I2C', labelEn: '0.96" I2C OLED Display', qty: 1 },
      { catalogId: 'ic-74hc08', labelFa: 'آی‌سی AND اینترلاک 74HC08', labelEn: 'SN74HC08N Safety Interlock', qty: 1 },
      { catalogId: 'res-330', labelFa: 'مقاومت ۳۳۰ اهم (۲ عدد)', labelEn: '330 Ω Resistor (×2)', qty: 2 },
      { catalogId: 'led-rgb-5mm', labelFa: 'ال‌ای‌دی RGB وضعیت سامانه', labelEn: '5mm RGB Status LED', qty: 1 },
      { catalogId: 'module-relay-1ch', labelFa: 'ماژول رله ۱ کاناله ۵ ولت', labelEn: '1-Ch 5V Relay Module', qty: 1 },
      { catalogId: 'motor-dc-fa130', labelFa: 'موتور DC عملگر FA-130', labelEn: 'FA-130 DC Actuator Motor', qty: 1 },
    ],
    buildPreset: () => ({
      // Spacious Dual-Breadboard Capstone Layout (BB1 Rear: Power + ESP32 + DHT22 | BB2 Front: Sonar + RGB + 74HC08 + OLED)
      primaryBoardPos: [0, 0.0],
      extraModules: [{ kind: 'bb-830', label: 'BB2', x: 0, z: 0.072 }],
      sceneObjects: [{ catalogId: 'obj-wall', label: 'BARRIER1', x: hcsr04WorldX(16, 0), z: 0.22 }],
      usePsu: { ch1V: 9.0, ch1ILim: 2.0, ch1PosHole: 'B+2', ch1PosBoardIdx: 0, ch1NegHole: 'B-2', ch1NegBoardIdx: 0, outputEnabled: true },
      useRigol: {
        ch1BoardIdx: 1,
        ch1Hole: 'H3',
        ch1VScale: 2,
        ch1OffsetDivs: -1.5,
        timeScaleUs: 5000,
        trigLevel: 2.5,
        selectedMeasurements: ['freq', 'vpp', 'duty', 'vmax', 'period'],
      },
      components: [
        // ---- BB1 (boardIdx 0): Power Regulation + ESP32 Brain + DHT22 ----
        { catalogId: 'reg-lm7805', designator: 'VR1', boardIdx: 0, anchorHole: 'E5' },
        { catalogId: 'cap-cer-100n', designator: 'C1', boardIdx: 0, pin1Hole: 'T+10', pin2Hole: 'T-10' },
        {
          catalogId: 'esp32-devkit-v1',
          designator: 'ESP1',
          boardIdx: 0,
          anchorHole: 'B26',
          iotConfig: iot({ usbPowered: false, program: 'ultrasonic-alarm' }),
        },
        {
          catalogId: 'sensor-dht22',
          designator: 'DHT1',
          boardIdx: 0,
          anchorHole: 'A50',
          iotConfig: iot({ temperatureC: 26.0, humidityPct: 50 }),
        },
        // ---- BB2 (boardIdx 1): Ultrasonic Sonar + RGB Status + 74HC08 Interlock + OLED ----
        {
          catalogId: 'sensor-hcsr04',
          designator: 'SONAR1',
          boardIdx: 1,
          anchorHole: 'H16',
          iotConfig: iot({ showBeam: true }),
        },
        { catalogId: 'res-330', designator: 'R1', boardIdx: 1, pin1Hole: 'C26', pin2Hole: 'C30' },
        { catalogId: 'res-330', designator: 'R2', boardIdx: 1, pin1Hole: 'A26', pin2Hole: 'A30' },
        { catalogId: 'led-rgb-5mm', designator: 'RGB1', boardIdx: 1, anchorHole: 'D34' },
        { catalogId: 'ic-74hc08', designator: 'U1', boardIdx: 1, anchorHole: 'E42' },
        {
          catalogId: 'oled-096-i2c',
          designator: 'OLED1',
          boardIdx: 1,
          anchorHole: 'F58',
          iotConfig: iot({ backlightOn: true, autoDisplayConnected: true }),
        },
        // ---- Bench Power Actuators (clear on right side of dual boards) ----
        { catalogId: 'module-relay-1ch', designator: 'K1', benchPos: [0.165, 0.01], iotConfig: iot({ manualTest: false }) },
        { catalogId: 'motor-dc-fa130', designator: 'MOT1', benchPos: [0.165, 0.11] },
      ],
      wires: [
        // ---- BB1 Power & Ground: 9V PSU (B+) -> LM7805 (E4=IN, E5=GND, E6=OUT) -> +5V (T+) -> ESP32 VIN (I33) ----
        { fromBoardIdx: 0, fromHole: 'B-3', toBoardIdx: 0, toHole: 'T-3', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'B+3', toBoardIdx: 0, toHole: 'A4', color: 'red' },
        { fromBoardIdx: 0, fromHole: 'A5', toBoardIdx: 0, toHole: 'B-4', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'A6', toBoardIdx: 0, toHole: 'T+5', color: 'red' },
        { fromBoardIdx: 0, fromHole: 'T+26', toBoardIdx: 0, toHole: 'J33', color: 'red' }, // +5V -> ESP32 VIN
        { fromBoardIdx: 0, fromHole: 'A20', toBoardIdx: 0, toHole: 'B-16', color: 'black' }, // ESP32 GND_B
        { fromBoardIdx: 0, fromHole: 'J32', toBoardIdx: 0, toHole: 'T-26', color: 'black' }, // ESP32 GND_T
        // ---- Inter-Board +5V & GND Bus (BB1 -> BB2) ----
        { fromBoardIdx: 0, fromHole: 'T+4', toBoardIdx: 1, toHole: 'T+4', color: 'red' },
        { fromBoardIdx: 0, fromHole: 'B-5', toBoardIdx: 1, toHole: 'B-5', color: 'black' },
        { fromBoardIdx: 1, fromHole: 'B-3', toBoardIdx: 1, toHole: 'T-3', color: 'black' },
        // ---- 3.3V from ESP32 (BB1 A19) -> OLED VCC (BB2 I58/J58) -> DHT22 (BB1 E49..E51, row E completely clear!) ----
        { fromBoardIdx: 0, fromHole: 'A19', toBoardIdx: 1, toHole: 'I58', color: 'orange' },
        { fromBoardIdx: 1, fromHole: 'J58', toBoardIdx: 0, toHole: 'E49', color: 'orange' },
        { fromBoardIdx: 0, fromHole: 'E51', toBoardIdx: 0, toHole: 'B-40', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'E50', toBoardIdx: 0, toHole: 'J29', color: 'green' }, // DHT22 DATA -> ESP32 D14
        // ---- HC-SR04 on BB2 (H16: VCC=15, TRIG=16, ECHO=17, GND=18) ----
        { fromBoardIdx: 1, fromHole: 'T+12', toBoardIdx: 1, toHole: 'J15', color: 'red' },
        { fromBoardIdx: 1, fromHole: 'T-14', toBoardIdx: 1, toHole: 'J18', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'A27', toBoardIdx: 1, toHole: 'J16', color: 'yellow' }, // ESP32 D18 -> TRIG
        // ECHO -> isolated wide-open test strip BB2 col 3 (J3 -> F3 -> ESP32 D5; RIGOL CH1 probes BB2:H3, 34mm clear of SONAR1!)
        { fromBoardIdx: 1, fromHole: 'J17', toBoardIdx: 1, toHole: 'J3', color: 'blue' },
        { fromBoardIdx: 1, fromHole: 'F3', toBoardIdx: 0, toHole: 'A26', color: 'blue' },
        // ---- 74HC08 Interlock on BB2 (E42: 1A=42, 1B=43, 1Y=44, GND=48, VCC=F42): 1A <- D4 (BB1 A23), 1B <- D19 (BB1 A28) ----
        { fromBoardIdx: 1, fromHole: 'T+34', toBoardIdx: 1, toHole: 'J42', color: 'red' },
        { fromBoardIdx: 1, fromHole: 'B-38', toBoardIdx: 1, toHole: 'A48', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'A23', toBoardIdx: 1, toHole: 'B42', color: 'orange' },
        { fromBoardIdx: 0, fromHole: 'A28', toBoardIdx: 1, toHole: 'B43', color: 'purple' },
        { fromBoardIdx: 1, fromHole: 'B44', toCompPin: ['K1', 'IN'], color: 'red' },
        // ---- RGB Status LED on BB2 (D34: R=34, GND=35, G=36, B=37): R <- 1Y via R1 (C26..C30), G <- +5V via R2 (A26..A30) ----
        { fromBoardIdx: 1, fromHole: 'C44', toBoardIdx: 1, toHole: 'D26', color: 'red' },
        { fromBoardIdx: 1, fromHole: 'D30', toBoardIdx: 1, toHole: 'A34', color: 'red' },
        { fromBoardIdx: 1, fromHole: 'T+22', toBoardIdx: 1, toHole: 'B26', color: 'green' },
        { fromBoardIdx: 1, fromHole: 'B30', toBoardIdx: 1, toHole: 'A36', color: 'green' },
        { fromBoardIdx: 1, fromHole: 'A35', toBoardIdx: 1, toHole: 'B-28', color: 'black' },
        // ---- OLED I2C on BB2 (F58: GND=57, VCC=58, SCL=59, SDA=60): SCL <- D22 (BB1 A32), SDA <- D21 (BB1 A29) ----
        { fromBoardIdx: 1, fromHole: 'T-46', toBoardIdx: 1, toHole: 'I57', color: 'black' },
        { fromBoardIdx: 0, fromHole: 'A32', toBoardIdx: 1, toHole: 'J59', color: 'yellow' },
        { fromBoardIdx: 0, fromHole: 'A29', toBoardIdx: 1, toHole: 'J60', color: 'blue' },
        // ---- Relay & Actuator Motor ----
        { fromBoardIdx: 1, fromHole: 'T+42', toCompPin: ['K1', 'VCC'], color: 'red' },
        { fromBoardIdx: 1, fromHole: 'B-44', toCompPin: ['K1', 'GND'], color: 'black' },
        { fromBoardIdx: 1, fromHole: 'T+44', toCompPin: ['K1', 'COM'], color: 'orange' },
        { fromCompPin: ['K1', 'NO'], toCompPin: ['MOT1', '+'], color: 'blue' },
        { fromCompPin: ['MOT1', '-'], toBoardIdx: 1, toHole: 'B-46', color: 'black' },
      ],
    }),
    verify(ctx) {
      const esp = ctx.components.find((c) => c.catalogId === 'esp32-devkit-v1');
      const sonar = ctx.components.find((c) => c.catalogId === 'sensor-hcsr04');
      const oled = ctx.components.find((c) => c.catalogId === 'oled-096-i2c');
      const relay = ctx.components.find((c) => c.catalogId === 'module-relay-1ch');
      const espTel = esp ? ctx.simResult.iotTelemetry?.[esp.id] : undefined;
      const sonarTel = sonar ? ctx.simResult.iotTelemetry?.[sonar.id] : undefined;
      const oledTel = oled ? ctx.simResult.iotTelemetry?.[oled.id] : undefined;
      const relayTel = relay ? ctx.simResult.iotTelemetry?.[relay.id] : undefined;
      const dist = sonarTel?.distanceCm;
      return buildLabEvaluationResult(this.id, [
        checkBomCriterion(ctx, this.bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkPinVoltageDiffCriterion(ctx, {
          id: 'cap-lm7805',
          catalogId: 'reg-lm7805',
          posPinId: 'OUT',
          negPinId: 'GND',
          labelFa: 'تثبیت تغذیه ۵ ولت توسط رگولاتور LM7805CT',
          labelEn: 'LM7805CT Regulated +5.0 V Rail',
          minV: 4.6,
          maxV: 5.4,
          targetText: '5.0 V ± 0.4 V',
        }),
        {
          id: 'cap-esp-sonar-oled',
          labelFa: 'تغذیه VIN برد ESP32 + پرتویابی دیوار سه‌بعدی روی OLED',
          labelEn: 'VIN-Powered ESP32 + 3D Wall Distance (< 25 cm) on OLED',
          passed: Boolean(
            espTel?.powered &&
              sonarTel?.powered &&
              typeof dist === 'number' &&
              dist > 2 &&
              dist < 25 &&
              oledTel?.powered &&
              (oledTel.oledData?.primaryText ?? '').includes('cm')
          ),
          measuredText:
            typeof dist === 'number'
              ? `${dist.toFixed(1)} cm · ${oledTel?.oledData?.statusBadge ?? 'OLED'}`
              : 'No Target / OFF',
          targetText: '< 25 cm + OLED ALARM',
        },
        checkIcLogicCriterion(ctx, {
          id: 'cap-74hc08',
          catalogId: 'ic-74hc08',
          labelFa: 'خروجی HIGH گیت اینترلاک ایمنی 74HC08',
          labelEn: 'SN74HC08N Safety Interlock 1Y = HIGH',
          expectedPins: { '1Y': 'H' },
          targetText: '1Y = H',
        }),
        {
          id: 'cap-relay-closed',
          labelFa: 'وصل شدن رله عملگر ۵ ولت (COM↔NO)',
          labelEn: '5V Actuator Relay Energized (COM↔NO)',
          passed: Boolean(relayTel?.relayClosed),
          measuredText: relayTel?.relayClosed ? 'CLOSED (NO)' : 'OPEN (NC)',
          targetText: 'Energized ON',
        },
        checkMotorCriterion(ctx, {
          id: 'cap-motor',
          labelFa: 'چرخش زنده موتور عملگر FA-130',
          labelEn: 'FA-130 Actuator Motor Spinning',
          minAbsRpm: 1500,
          minVoltageAbs: 2.0,
          targetText: '≥ 1500 RPM',
        }),
        checkRgbLedCriterion(ctx, {
          id: 'cap-rgb',
          labelFa: 'روشن شدن نشانگر RGB هشدار و تغذیه',
          labelEn: 'RGB Status LED Illuminated (Red Alert)',
          minR: 0.15,
          minAnyChannel: 0.2,
          targetText: 'R ≥ 15%',
        }),
        checkRigolCh1Criterion(ctx, {
          id: 'cap-rigol-echo',
          labelFa: 'پالس ECHO اولتراسونیک روی RIGOL CH1',
          labelEn: 'HC-SR04 ECHO Pulse on RIGOL CH1',
          targetText: 'Vpp ≥ 3.5 V · f ≈ 33 Hz',
          minVpp: 3.5,
          minFreqHz: 20,
          maxFreqHz: 55,
        }),
      ]);
    },
  },
];

const ANALOG_HYBRID_LAB_IDS = new Set<string>([
  'lab-31-battery-7805-logic',
  'lab-32-ldr-opamp-motor',
  'lab-33-ntc-thermal-fan',
  'lab-34-ne555-pwm-dc-motor',
]);

const DIGITAL_HYBRID_LAB_IDS = new Set<string>(['lab-36-dip-security-lock']);

/** Core labs whose electrical nature belongs strictly to Power Electronics (`subTrack: 'power'`) */
const POWER_CORE_LAB_IDS = new Set<string>([
  'lab-05-lm7805-regulator',
  'lab-08-bridge-rectifier',
  'lab-10-mosfet-pwm-driver',
  'lab-34-ne555-pwm-dc-motor',
]);

const DIGITAL_BLACKBOX_CORE_IDS = new Set<string>([
  'lab-21-cmos-not-and-gates',
  'lab-22-universal-nand-nor',
  'lab-23-half-adder-xor',
  'lab-24-bcd-7seg-decoder',
  'lab-25-xnor-2bit-comparator',
]);

function resolveLabDiscipline(lab: RawLabDefinition): EngineeringDiscipline {
  if (lab.discipline) return lab.discipline;
  if (lab.track === 'analog') return 'electronics';
  if (lab.track === 'logic' || lab.track === 'ultra') return 'digital';
  if (lab.track === 'modules') return 'embedded';
  if (ANALOG_HYBRID_LAB_IDS.has(lab.id)) return 'electronics';
  if (DIGITAL_HYBRID_LAB_IDS.has(lab.id)) return 'digital';
  return 'embedded';
}

function resolveLabSubTrack(lab: RawLabDefinition): ElectronicsSubTrackId {
  if (lab.subTrack) return lab.subTrack;
  if (POWER_CORE_LAB_IDS.has(lab.id)) return 'power';
  if (lab.track === 'logic' || lab.track === 'ultra' || DIGITAL_HYBRID_LAB_IDS.has(lab.id)) {
    return 'digital';
  }
  if (lab.track === 'modules') return 'embedded';
  if (lab.track === 'analog' || ANALOG_HYBRID_LAB_IDS.has(lab.id)) return 'analog';
  return 'embedded';
}

function resolveCoreTargetBlackBoxStudio(
  lab: RawLabDefinition,
  subTrack: ElectronicsSubTrackId
): TargetStudioId | undefined {
  if (lab.targetBlackBoxStudio) return lab.targetBlackBoxStudio;
  if (subTrack === 'digital' && DIGITAL_BLACKBOX_CORE_IDS.has(lab.id)) return 'digital';
  if (lab.id === 'lab-10-mosfet-pwm-driver' || lab.id === 'lab-08-bridge-rectifier') return 'power';
  return undefined;
}

function toPersianDigits(num: number): string {
  const digits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

const ORDERED_LABS: RawLabDefinition[] = [
  ...RAW_UNIVERSITY_LABS.filter((l) => l.track === 'analog'),
  ...RAW_UNIVERSITY_LABS.filter((l) => l.track === 'modules'),
  ...RAW_UNIVERSITY_LABS.filter((l) => l.track === 'logic'),
  ...RAW_UNIVERSITY_LABS.filter((l) => l.track === 'hybrid'),
  ...RAW_UNIVERSITY_LABS.filter((l) => l.track === 'ultra'),
];

/** Curated 40-Lab Core Catalog (preserved 100% intact for backward compatibility & 40-lab stress tests) */
export const LAB_CATALOG: LabDefinition[] = ORDERED_LABS.map((lab, idx) => {
  const num = idx + 1;
  const subTrack = resolveLabSubTrack(lab);
  const titleFa =
    lab.track === 'hybrid'
      ? lab.titleFa.replace(/^آزمایش\s+[۰-۹0-9]+:/, `آزمایش ${toPersianDigits(num)}:`)
      : lab.titleFa;
  const titleEn =
    lab.track === 'hybrid' ? lab.titleEn.replace(/^Lab\s+\d+:/, `Lab ${num}:`) : lab.titleEn;
  return {
    ...lab,
    number: num,
    discipline: resolveLabDiscipline(lab),
    subTrack,
    targetBlackBoxStudio: resolveCoreTargetBlackBoxStudio(lab, subTrack),
    pcbFocused: lab.pcbFocused ?? subTrack === 'digital',
    titleFa,
    titleEn,
    schematicId: `lab-${String(num).padStart(2, '0')}`,
  };
});

/** Strict Zero-Cross-Contamination Per-Sub-Track Lab Catalogs (6 Isolated Electronics Sub-Workspaces) */
export const LABS_BY_SUBTRACK: Readonly<Record<ElectronicsSubTrackId, readonly LabDefinition[]>> = {
  analog: buildAnalogTrackLabs(LAB_CATALOG),
  telecom: TELECOM_LABS,
  power: [...LAB_CATALOG.filter((l) => l.subTrack === 'power'), ...POWER_EXTRA_LABS],
  digital: [...LAB_CATALOG.filter((l) => l.subTrack === 'digital'), ...DIGITAL_EXTRA_LABS],
  embedded: buildEmbeddedTrackLabs(LAB_CATALOG),
  bioelectronics: buildBioTrackLabs(LAB_CATALOG),
};

/** Unified master array across all 6 sub-tracks (40 core + 10 Analog + 20 Telecom + 14 Power + 4 Digital = 88 labs) */
export const ALL_SUBTRACK_LABS: readonly LabDefinition[] = [
  ...LAB_CATALOG,
  ...ANALOG_EXTRA_LABS,
  ...TELECOM_LABS,
  ...POWER_EXTRA_LABS,
  ...DIGITAL_EXTRA_LABS,
];

/** Backward-compatible aliases mapping legacy 29-lab IDs to the curated 40-lab catalog */
export const LEGACY_LAB_ID_ALIASES: Readonly<Record<string, string>> = {
  'lab-06-rc-lowpass': 'lab-04-rc-lowpass',
  'lab-08-halfwave-rectifier': 'lab-08-bridge-rectifier',
  'lab-11-bjt-ce-amp': 'lab-09-bjt-ce-amp',
  'lab-17-transformer-bridge': 'lab-08-bridge-rectifier',
  'lab-18-ne555-astable': 'lab-10-mosfet-pwm-driver',
  'lab-21-arduino-blink': 'lab-11-arduino-blink',
  'lab-22-arduino-servo': 'lab-13-arduino-servo',
  'lab-23-esp32-weather-oled': 'lab-14-esp32-weather-oled',
  'lab-24-arduino-motion-alarm': 'lab-15-arduino-motion-alarm',
  'lab-25-hcsr04-radar-lcd': 'lab-16-hcsr04-radar-lcd',
  'lab-26-soil-auto-irrigation': 'lab-17-soil-auto-irrigation',
  'lab-27-rfid-door-lock': 'lab-18-rfid-door-lock',
  'lab-28-esp32-ultrasonic-alarm': 'lab-19-esp32-ultrasonic-alarm',
  'lab-29-arduino-lcd-weather-station': 'lab-20-arduino-lcd-weather-station',
};

export const LAB_BY_ID: ReadonlyMap<string, LabDefinition> = new Map(
  ALL_SUBTRACK_LABS.map((lab) => [lab.id, lab])
);

export function getLabById(id: string | null | undefined): LabDefinition | undefined {
  if (!id) return undefined;
  const canonicalId = LEGACY_LAB_ID_ALIASES[id] ?? id;
  return LAB_BY_ID.get(canonicalId);
}

export function getLabsByTrack(track: LabTrack | 'all'): readonly LabDefinition[] {
  if (track === 'all') return LAB_CATALOG;
  return LAB_CATALOG.filter((lab) => lab.track === track);
}

export function getLabsByDiscipline(
  discipline: EngineeringDiscipline | 'all'
): readonly LabDefinition[] {
  if (discipline === 'all') return LAB_CATALOG;
  return LAB_CATALOG.filter((lab) => lab.discipline === discipline);
}

/** Return ONLY the labs belonging to the active isolated Electronics sub-track (Zero Cross-Contamination) */
export function getLabsBySubTrack(subTrack: ElectronicsSubTrackId): readonly LabDefinition[] {
  return LABS_BY_SUBTRACK[subTrack] ?? [];
}
