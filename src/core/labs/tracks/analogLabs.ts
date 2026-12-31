/**
 * CircuitLoft — Electronics (Analog & Core) Sub-Track Expansion (`subTrack: 'analog'`)
 *
 * Brings the `analog` sub-track to an exact 4 × 5 = 20-task progressive curriculum:
 *  - Easy   (5 total): 3 Core + 2 New (Series/Parallel Network, Potentiometer Dimmer & Switch)
 *  - Medium (5 total): 4 Core + 1 New (Sedra & Smith Zener/Diode Signal Clipper)
 *  - Hard   (5 total): 3 Core + 2 New (TL072 Precision Inverting Amp -5x, Matched BC547B Current Mirror)
 *  - Ultra  (5 total): 5 Flagship Analog Masterpieces:
 *      1. 2nd-Order Sallen-Key Butterworth Active Low-Pass Filter (-40 dB/dec, TL072)
 *      2. Precision Wheatstone Bridge + INA128 Instrumentation Amplifier (51x CMRR)
 *      3. Active Precision Rectifier / Super-Diode (Zero 0.7V Drop, TL072 + 1N4148)
 *      4. LM393 Dual-Threshold Analog Window Comparator & Safe-Zone Monitor
 *      5. Complementary Class-AB Push-Pull Audio Stage (BC547B/BC557B + 2x 1N4148 + TL072)
 */

import {
  buildLabEvaluationResult,
  checkBomCriterion,
  checkComponentMetricCriterion,
  checkDmmCriterion,
  checkRigolCh1Criterion,
  checkSafetyCriterion,
  checkSourceCriterion,
} from '../labVerifier';
import type { LabDefinition } from '../types';

export const ANALOG_EXTRA_LABS: readonly LabDefinition[] = [
  // ==================== EASY #4 (11) — Series & Parallel Resistor Network ====================
  {
    id: 'ana-01-series-parallel-resistors',
    number: 11,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'easy',
    schematicId: 'ana-01',
    titleFa: 'آزمایش ۱۱: شبکه مقاومتی سری و موازی (مقاومت معادل)',
    titleEn: 'Lab 11: Series & Parallel Resistor Network (Equivalent Resistance)',
    subtitleFa: 'ترکیب مقاومت سری $1\\,\\mathrm{k\\Omega}$ با دو مقاومت موازی $2\\,\\mathrm{k\\Omega}$ در تغذیه $12\\,\\mathrm{V}$ ($V_{\\mathrm{mid}} = 6.0\\,\\mathrm{V}$)',
    subtitleEn: 'Combine a $1\\,\\mathrm{k\\Omega}$ series resistor with two parallel $2\\,\\mathrm{k\\Omega}$ branches on $12\\,\\mathrm{V}$ ($V_{\\mathrm{mid}} = 6.0\\,\\mathrm{V}$)',
    theoryFa: 'دو مقاومت هم‌اندازه موازی $R_2 \\parallel R_3 = \\frac{2\\,\\mathrm{k\\Omega}}{2} = 1\\,\\mathrm{k\\Omega}$ معادل یک مقاومت $1\\,\\mathrm{k\\Omega}$ هستند. با سری شدن $R_1 = 1\\,\\mathrm{k\\Omega}$ مقاومت کل مدار برابر $R_{\\mathrm{eq}} = 2\\,\\mathrm{k\\Omega}$، جریان کل $I = 6.0\\,\\mathrm{mA}$ و ولتاژ گره میانی دقیقاً نصف منبع ($6.00\\,\\mathrm{V}$) می‌شود.',
    theoryEn: 'Two equal parallel resistors give $R_2 \\parallel R_3 = 1\\,\\mathrm{k\\Omega}$. In series with $R_1 = 1\\,\\mathrm{k\\Omega}$, total equivalent resistance is $R_{\\mathrm{eq}} = 2\\,\\mathrm{k\\Omega}$, drawing $I = 6.0\\,\\mathrm{mA}$ and splitting the $12\\,\\mathrm{V}$ supply to exactly $6.00\\,\\mathrm{V}$ at the midpoint.',
    stepsFa: [
      'مقاومت $R_1 = 1\\,\\mathrm{k\\Omega}$ را از ریل تغذیه $+12\\,\\mathrm{V}$ به گره میانی (ستون ۱۸) وصل کنید.',
      'دو مقاومت $R_2 = 2\\,\\mathrm{k\\Omega}$ و $R_3 = 2\\,\\mathrm{k\\Omega}$ را به‌صورت موازی از گره میانی (ستون ۲۲) به زمین (ستون ۲۸) ببندید.',
      'منبع تغذیه DC را روی $12.0\\,\\mathrm{V}$ روشن کرده و ولتاژ گره میانی ($6.00\\,\\mathrm{V}$) را با DMM بسنجید.',
    ],
    stepsEn: [
      'Connect $R_1 = 1\\,\\mathrm{k\\Omega}$ from $+12\\,\\mathrm{V}$ into the midpoint node (col 18).',
      'Wire $R_2 = 2\\,\\mathrm{k\\Omega}$ and $R_3 = 2\\,\\mathrm{k\\Omega}$ in parallel from the midpoint (col 22) to GND (col 28).',
      'Enable the $12.0\\,\\mathrm{V}$ DC supply and measure $6.00\\,\\mathrm{V}$ on the midpoint node using the DMM.',
    ],
    expectedOutputFa: 'ولتاژ گره میانی روی DMM برابر $6.0\\,\\mathrm{V} \\pm 0.3\\,\\mathrm{V}$ و جریان عبوری از $R_1$ برابر $6.0\\,\\mathrm{mA}$.',
    expectedOutputEn: 'DMM reads $6.0\\,\\mathrm{V} \\pm 0.3\\,\\mathrm{V}$ at the midpoint with $6.0\\,\\mathrm{mA}$ through $R_1$.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۱۲ ولت', labelEn: 'MATRIX DC PSU (12 V)', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال DMM', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۱ و ۲ کیلواهم (۳ عدد)', labelEn: '1 kΩ & 2 kΩ Resistors (×3)', qty: 3, requiredValueHint: '1 kΩ, 2 kΩ, 2 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 12.0, ch1ILim: 0.5, ch1PosHole: 'T+10', ch1NegHole: 'B-10', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'A22', blackHole: 'B-22' },
      components: [
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'E12', pin2Hole: 'E18', params15Override: { nominalValue: 1000 } },
        { catalogId: 'res-family-metal-025w', designator: 'R2', pin1Hole: 'C22', pin2Hole: 'C28', params15Override: { nominalValue: 2000 } },
        { catalogId: 'res-family-metal-025w', designator: 'R3', pin1Hole: 'H22', pin2Hole: 'H28', params15Override: { nominalValue: 2000 } },
      ],
      wires: [
        { fromHole: 'T+12', toHole: 'A12', color: 'red' },
        { fromHole: 'D18', toHole: 'D22', color: 'orange' },
        { fromHole: 'E22', toHole: 'F22', color: 'orange' },
        { fromHole: 'F28', toHole: 'E28', color: 'black' },
        { fromHole: 'A28', toHole: 'B-28', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-01-series-parallel-resistors', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[0].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkDmmCriterion(ctx, {
          id: 'ana01-dmm',
          labelFa: 'ولتاژ گره میانی شبکه سری-موازی روی DMM',
          labelEn: 'Series-Parallel Midpoint Voltage on DMM',
          minAbs: 5.6,
          maxAbs: 6.4,
          targetText: '6.0 V ± 0.4 V',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'ana01-ir1',
          labelFa: 'جریان کل مدار از مقاومت سری R1',
          labelEn: 'Total Circuit Current through R1',
          catalogId: 'res-family-metal-025w',
          designator: 'R1',
          metric: 'currentAbs',
          min: 0.0052,
          max: 0.0068,
          unit: 'A',
          targetText: '6.0 mA ± 0.8 mA',
        }),
      ]),
  },

  // ==================== EASY #5 (12) — Potentiometer Voltage Dial & Switch LED ====================
  {
    id: 'ana-02-potentiometer-dimmer',
    number: 12,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'easy',
    schematicId: 'ana-02',
    titleFa: 'آزمایش ۱۲: تنظیم پیوسته ولتاژ با پتانسیومتر و کلید فشاری LED',
    titleEn: 'Lab 12: Potentiometer Variable Reference & Tactile LED Switch',
    subtitleFa: 'ساخت ولتاژ مرجع قابل‌تنظیم $0\\text{–}10\\,\\mathrm{V}$ با پتانسیومتر $10\\,\\mathrm{k\\Omega}$ (روی $60\\%$) و کنترل LED سبز با کلید فشاری',
    subtitleEn: 'Dial a continuous $0\\text{–}10\\,\\mathrm{V}$ reference with a $10\\,\\mathrm{k\\Omega}$ potentiometer (at $60\\%$) plus tactile-switched green LED',
    theoryFa: 'پتانسیومتر سه‌پایه مانند یک مقسم ولتاژ پیوسته عمل می‌کند که با چرخش محور آن، ولتاژ پایه وسط (Wiper) به‌صورت خطی برابر $V_W = \\alpha \\cdot V_{CC}$ تغییر می‌کند. در کنار آن، کلید فشاری لمسی مسیر جریان شاخه LED و مقاومت $470\\,\\Omega$ را قطع و وصل می‌کند.',
    theoryEn: 'A 3-terminal potentiometer forms a continuously adjustable voltage divider where wiper voltage scales linearly as $V_W = \\alpha \\cdot V_{CC}$. Alongside it, a tactile switch gates current through the $470\\,\\Omega$ resistor and green LED.',
    stepsFa: [
      'پتانسیومتر $10\\,\\mathrm{k\\Omega}$ را روی بردبورد (ستون ۲۰) قرار داده و دو سر آن را به $+10\\,\\mathrm{V}$ و زمین وصل کنید.',
      'ولوم پتانسیومتر را روی $60\\%$ قرار داده و ولتاژ پایه وسط ($W$) را با DMM بررسی کنید.',
      'کلید فشاری، مقاومت $470\\,\\Omega$ و LED سبز را به‌صورت سری از $+10\\,\\mathrm{V}$ به زمین ببندید و کلید را فعال کنید.',
    ],
    stepsEn: [
      'Seat the $10\\,\\mathrm{k\\Omega}$ potentiometer at col 20 with ends tied to $+10\\,\\mathrm{V}$ and GND.',
      'Set the wiper to $60\\%$ and verify $V_W$ on the DMM.',
      'Wire the tactile switch, $470\\,\\Omega$ resistor, and green LED in series from $+10\\,\\mathrm{V}$ to GND and engage the switch.',
    ],
    expectedOutputFa: 'ولتاژ خروجی وایپر روی DMM در بازه $3.5\\text{–}6.5\\,\\mathrm{V}$ (حدود $6.0\\,\\mathrm{V}$ در $60\\%$) و روشن شدن ایمن LED سبز.',
    expectedOutputEn: 'DMM reads wiper voltage cleanly ($\\approx 6.0\\,\\mathrm{V}$ at $60\\%$) while the green LED glows safely.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۱۰ ولت', labelEn: 'MATRIX DC PSU (10 V)', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال DMM', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'pot-10k', labelFa: 'پتانسیومتر ۱۰ کیلواهم', labelEn: '10 kΩ Potentiometer', qty: 1 },
      { catalogId: 'sw-tactile', labelFa: 'کلید فشاری لمسی', labelEn: 'Tactile Push Switch', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۴۷۰ اهم', labelEn: '470 Ω Resistor', qty: 1, requiredValueHint: '470 Ω' },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز ۵ میلی‌متری', labelEn: '5 mm Green LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 10.0, ch1ILim: 0.5, ch1PosHole: 'T+8', ch1NegHole: 'B-8', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'A20', blackHole: 'B-20' },
      components: [
        { catalogId: 'pot-10k', designator: 'RV1', anchorHole: 'E20', wiperPosition: 0.6 }, // 1=E19, W=E20, 3=E21
        { catalogId: 'sw-tactile', designator: 'SW1', anchorHole: 'E34', switchClosed: true }, // 1A=E33, 2A=E35
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'D35', pin2Hole: 'D41', params15Override: { nominalValue: 470 } },
        { catalogId: 'led-green', designator: 'LED1', pin1Hole: 'E41', pin2Hole: 'E45' },
      ],
      wires: [
        { fromHole: 'T+21', toHole: 'A21', color: 'red' },
        { fromHole: 'A19', toHole: 'B-19', color: 'black' },
        { fromHole: 'T+33', toHole: 'A33', color: 'red' },
        { fromHole: 'A45', toHole: 'B-45', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-02-potentiometer-dimmer', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[1].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkDmmCriterion(ctx, {
          id: 'ana02-wiper',
          labelFa: 'ولتاژ خروجی وایپر پتانسیومتر روی DMM',
          labelEn: 'Potentiometer Wiper Voltage on DMM',
          minAbs: 3.5,
          maxAbs: 6.5,
          targetText: '4.0–6.0 V DC',
        }),
        checkComponentMetricCriterion(ctx, {
          id: 'ana02-led',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز از طریق کلید فشاری',
          labelEn: 'Green LED Illuminated via Tactile Switch',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% lit',
        }),
      ]),
  },

  // ==================== MEDIUM #5 (13) — Asymmetric Zener + Diode Signal Clipper ====================
  {
    id: 'ana-03-diode-clipper-limiter',
    number: 13,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'medium',
    schematicId: 'ana-03',
    titleFa: 'آزمایش ۱۳: محدودکننده ولتاژ و کلیپر سیگنال با دیود زنر 5.1V',
    titleEn: 'Lab 13: Asymmetric Zener Signal Clipper & Overvoltage Limiter',
    subtitleFa: 'برش دقیق قله مثبت موج سینوسی $14.1\\,\\mathrm{V_{pp}}$ در $+5.1\\,\\mathrm{V}$ و قله منفی در $-0.7\\,\\mathrm{V}$ روی اسیلوسکوپ RIGOL',
    subtitleEn: 'Clamp a $14.1\\,\\mathrm{V_{pp}}$ sine wave cleanly at $+5.1\\,\\mathrm{V}$ and $-0.7\\,\\mathrm{V}$ using a 1N4733A Zener clipper on RIGOL',
    theoryFa: 'مدار کلیپر موازی با دیود زنر $5.1\\,\\mathrm{V}$ و مقاومت سری $1\\,\\mathrm{k\\Omega}$ یکی از کاربردی‌ترین مدارهای محافظ ورودی ADC و شکل‌دهی موج است. در نیم‌سیکل مثبت، شکست زنر ولتاژ خروجی را روی $+V_Z \\approx +5.1\\,\\mathrm{V}$ قفل می‌کند و در نیم‌سیکل منفی بایاس مستقیم دیود آن را در $-V_f \\approx -0.7\\,\\mathrm{V}$ محدود می‌سازد؛ بنابراین دامنه کل از $14.1\\,\\mathrm{V_{pp}}$ به حدود $5.8\\,\\mathrm{V_{pp}}$ کاهش می‌یابد.',
    theoryEn: 'A shunt Zener clipper with a $1\\,\\mathrm{k\\Omega}$ series resistor protects sensitive ADC inputs and shapes AC waveforms. Positive peaks clamp at reverse breakdown $+V_Z \\approx +5.1\\,\\mathrm{V}$, while negative peaks clamp in forward conduction near $-V_f \\approx -0.7\\,\\mathrm{V}$, limiting a $14.1\\,\\mathrm{V_{pp}}$ sine to $\\approx 5.8\\,\\mathrm{V_{pp}}$.',
    stepsFa: [
      'مقاومت سری $R_1 = 1\\,\\mathrm{k\\Omega}$ را از ورودی AC (ستون ۱۲) به گره خروجی (ستون ۲۲) وصل کنید.',
      'دیود زنر $5.1\\,\\mathrm{V}$ را با آند روی زمین (ستون ۲۸) و کاتد روی گره خروجی (ستون ۲۲) ببندید و بار $10\\,\\mathrm{k\\Omega}$ را موازی آن قرار دهید.',
      'منبع AC را روی $5.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) فعال کرده و موج ورودی (CH2) و خروجی کلیپ‌شده (CH1) را روی RIGOL مقایسه کنید.',
    ],
    stepsEn: [
      'Place $R_1 = 1\\,\\mathrm{k\\Omega}$ from AC input (col 12) to the clipped output node (col 22).',
      'Connect the $5.1\\,\\mathrm{V}$ Zener diode with Anode at GND (col 28) and Cathode at output (col 22), in parallel with a $10\\,\\mathrm{k\\Omega}$ load.',
      'Enable $5.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) AC and compare the full input (CH2) against the clamped output (CH1) on RIGOL.',
    ],
    expectedOutputFa: 'موج کلیپ‌شده روی RIGOL CH1 با دامنه $5.2\\text{–}6.5\\,\\mathrm{V_{pp}}$ (برش در $+5.1\\,\\mathrm{V}$ و $-0.7\\,\\mathrm{V}$) در برابر ورودی $14.1\\,\\mathrm{V_{pp}}$.',
    expectedOutputEn: 'RIGOL CH1 displays a cleanly clipped $5.2\\text{–}6.5\\,\\mathrm{V_{pp}}$ waveform ($+5.1\\,\\mathrm{V}$ / $-0.7\\,\\mathrm{V}$) from the $14.1\\,\\mathrm{V_{pp}}$ input.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع AC ۱ کیلوهرتز', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL', labelEn: 'RIGOL DS1054Z', qty: 1 },
      { catalogId: 'diode-zener-5v1', labelFa: 'دیود زنر ۵٫۱ ولت', labelEn: '5.1 V Zener Diode', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۱ و ۱۰ کیلواهم (۲ عدد)', labelEn: '1 kΩ & 10 kΩ Resistors (×2)', qty: 2, requiredValueHint: '1 kΩ, 10 kΩ' },
    ],
    buildPreset: () => ({
      useAc: { vrms: 5.0, freqHz: 1000, waveform: 'sine', hotHole: 'A12', neutralHole: 'B-12' },
      useRigol: { ch1Hole: 'B22', ch1VScale: 2.0, ch2Hole: 'B12', ch2VScale: 5.0, timeScaleUs: 500, trigLevel: 1.0 },
      components: [
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'E12', pin2Hole: 'E22', params15Override: { nominalValue: 1000 } },
        { catalogId: 'diode-zener-5v1', designator: 'DZ1', pin1Hole: 'D28', pin2Hole: 'D22' }, // A=GND(28), K=OUT(22)
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'H22', pin2Hole: 'H28', params15Override: { nominalValue: 10000 } },
      ],
      wires: [
        { fromHole: 'F22', toHole: 'C22', color: 'orange' },
        { fromHole: 'F28', toHole: 'E28', color: 'black' },
        { fromHole: 'A28', toHole: 'B-28', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-03-diode-clipper-limiter', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[2].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'ac'),
        checkRigolCh1Criterion(ctx, {
          id: 'ana03-clip',
          labelFa: 'دامنه قله‌به‌قله موج کلیپ‌شده روی RIGOL CH1',
          labelEn: 'Clipped Waveform Vpp on RIGOL CH1',
          minVpp: 5.0,
          maxVpp: 6.8,
          minFreqHz: 850,
          maxFreqHz: 1150,
          targetText: '5.5–6.2 Vpp @ 1 kHz',
        }),
      ]),
  },

  // ==================== HARD #4 (14) — TL072 Precision Inverting Amplifier (-5x) ====================
  {
    id: 'ana-04-opamp-inverting-amp',
    number: 14,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'hard',
    schematicId: 'ana-04',
    titleFa: 'آزمایش ۱۴: تقویت‌کننده معکوس‌کننده دقیق با آپ‌امپ TL072 (بهره ۵-)',
    titleEn: 'Lab 14: TL072 JFET Inverting Op-Amp Amplifier (Gain = -5x)',
    subtitleFa: 'تغذیه دوقطبی $\\pm 12\\,\\mathrm{V}$، زمین مجازی و تقویت $5\\times$ موج سینوسی $2.83\\,\\mathrm{V_{pp}}$ به $14.1\\,\\mathrm{V_{pp}}$ با وارونگی فاز $180^\\circ$',
    subtitleEn: 'Split $\\pm 12\\,\\mathrm{V}$ TL072 virtual-ground amplifier boosting a $2.83\\,\\mathrm{V_{pp}}$ sine to $14.1\\,\\mathrm{V_{pp}}$ with $180^\\circ$ phase inversion',
    theoryFa: 'در آرایش معکوس‌کننده با فیدبک منفی، پایه ورودی معکوس‌کننده ($IN-$) در پتانسیل «زمین مجازی» ($0\\,\\mathrm{V}$) نگه داشته می‌شود؛ بنابراین بهره ولتاژ دقیقاً تنها به نسبت دو مقاومت وابسته است: $A_v = -\\frac{R_f}{R_{\\mathrm{in}}} = -\\frac{10\\,\\mathrm{k\\Omega}}{2\\,\\mathrm{k\\Omega}} = -5$. با ورودی $1.0\\,\\mathrm{V_{rms}}$ ($2.83\\,\\mathrm{V_{pp}}$)، خروجی برابر $14.1\\,\\mathrm{V_{pp}}$ و کاملاً وارونه خواهد بود.',
    theoryEn: 'Negative feedback pins the inverting input ($IN-$) to virtual ground ($0\\,\\mathrm{V}$), fixing closed-loop gain strictly by the resistor ratio $A_v = -\\frac{R_f}{R_{\\mathrm{in}}} = -\\frac{10\\,\\mathrm{k\\Omega}}{2\\,\\mathrm{k\\Omega}} = -5$. A $1.0\\,\\mathrm{V_{rms}}$ ($2.83\\,\\mathrm{V_{pp}}$) input produces a clean inverted $14.1\\,\\mathrm{V_{pp}}$ sine wave.',
    stepsFa: [
      'آپ‌امپ TL072 را روی شکاف وسط (ستون ۲۰) قرار داده و ریل‌های $+12\\,\\mathrm{V}$ (پایه ۸) و $-12\\,\\mathrm{V}$ (پایه ۴) را وصل کنید.',
      'پایه ۳ ($1IN+$) را به زمین، مقاومت $R_{\\mathrm{in}} = 2\\,\\mathrm{k\\Omega}$ را از منبع AC به پایه ۲ ($1IN-$) و مقاومت فیدبک $R_f = 10\\,\\mathrm{k\\Omega}$ را از پایه ۱ ($1OUT$) به پایه ۲ ببندید.',
      'موج $1.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) را اعمال کرده و بهره ۵ برابر ($14.1\\,\\mathrm{V_{pp}}$) را روی RIGOL CH1 تأیید کنید.',
    ],
    stepsEn: [
      'Mount TL072 straddling the center trench at E20 and wire split $\\pm 12\\,\\mathrm{V}$ supplies to pins 8 ($V+$) and 4 ($V-$).',
      'Ground pin 3 ($1IN+$), wire $R_{\\mathrm{in}} = 2\\,\\mathrm{k\\Omega}$ from AC input to pin 2 ($1IN-$), and connect $R_f = 10\\,\\mathrm{k\\Omega}$ from pin 1 ($1OUT$) back to pin 2.',
      'Apply $1.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) AC and verify clean $14.1\\,\\mathrm{V_{pp}}$ ($-5\\times$) amplification on RIGOL CH1.',
    ],
    expectedOutputFa: 'خروجی سینوسی تمیز با دامنه $13.2\\text{–}15.0\\,\\mathrm{V_{pp}}$ در فرکانس $1\\,\\mathrm{kHz}$ روی RIGOL CH1 (وارونگی فاز $180^\\circ$ نسبت به CH2).',
    expectedOutputEn: 'Clean inverted $13.2\\text{–}15.0\\,\\mathrm{V_{pp}}$ sine output at $1\\,\\mathrm{kHz}$ on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه دوقطبی ۱۲± ولت', labelEn: 'MATRIX Dual PSU (±12 V)', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع سیگنال AC ۱ کیلوهرتز', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL', labelEn: 'RIGOL DS1054Z', qty: 1 },
      { catalogId: 'ic-tl072', labelFa: 'آپ‌امپ JFET دوقلو TL072', labelEn: 'TL072 Dual JFET Op-Amp', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۲ و ۱۰ کیلواهم (۳ عدد)', labelEn: '2 kΩ & 10 kΩ Resistors (×3)', qty: 3, requiredValueHint: '2 kΩ, 10 kΩ, 10 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: {
        ch1V: 12.0,
        ch1ILim: 0.5,
        ch1PosHole: 'T+8',
        ch1NegHole: 'B-8',
        ch2V: 12.0,
        ch2ILim: 0.5,
        ch2PosHole: 'B-10',
        ch2NegHole: 'T-10',
        outputEnabled: true,
      },
      useAc: { vrms: 1.0, freqHz: 1000, waveform: 'sine', hotHole: 'A12', neutralHole: 'B-12' },
      useRigol: { ch1Hole: 'A20', ch1VScale: 5.0, ch2Hole: 'B12', ch2VScale: 1.0, timeScaleUs: 500, trigLevel: 0 },
      components: [
        { catalogId: 'ic-tl072', designator: 'U1', anchorHole: 'E20' }, // 1OUT=E20, 1IN-=E21, 1IN+=E22, V-=E23, 2IN+=F23, 2IN-=F22, 2OUT=F21, V+=F20
        { catalogId: 'res-family-metal-025w', designator: 'Rin', pin1Hole: 'D12', pin2Hole: 'D21', params15Override: { nominalValue: 2000 } },
        { catalogId: 'res-family-metal-025w', designator: 'Rf', pin1Hole: 'C20', pin2Hole: 'C27', params15Override: { nominalValue: 10000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'H31', pin2Hole: 'H37', params15Override: { nominalValue: 10000 } },
      ],
      wires: [
        { fromHole: 'B27', toHole: 'B21', color: 'green' }, // Rf -> 1IN-
        { fromHole: 'B20', toHole: 'F31', color: 'yellow' }, // 1OUT -> RL
        { fromHole: 'J37', toHole: 'B-37', color: 'black' }, // RL -> GND
        { fromHole: 'J20', toHole: 'T+20', color: 'red' }, // V+ (+12V)
        { fromHole: 'A23', toHole: 'T-23', color: 'blue' }, // V- (-12V)
        { fromHole: 'A22', toHole: 'B-22', color: 'black' }, // 1IN+ -> GND
        { fromHole: 'J23', toHole: 'B-25', color: 'black' }, // Unused 2IN+ -> GND
        { fromHole: 'G22', toHole: 'G21', color: 'grey' }, // Unused OpAmp B unity buffer
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-04-opamp-inverting-amp', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[3].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'both'),
        checkRigolCh1Criterion(ctx, {
          id: 'ana04-gain',
          labelFa: 'دامنه خروجی تقویت‌شده ۵ برابر روی RIGOL CH1',
          labelEn: 'Amplified 5× Output Swing on RIGOL CH1',
          minVpp: 12.8,
          maxVpp: 15.6,
          minFreqHz: 850,
          maxFreqHz: 1150,
          targetText: '14.1 Vpp ± 1.3 V @ 1 kHz',
        }),
      ]),
  },

  // ==================== HARD #5 (15) — Matched BJT Current Mirror (BC547B) ====================
  {
    id: 'ana-05-bjt-current-mirror',
    number: 15,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'hard',
    schematicId: 'ana-05',
    titleFa: 'آزمایش ۱۵: آینه جریان دقیق BJT (Current Mirror) با جفت BC547B',
    titleEn: 'Lab 15: Matched BJT Current Mirror (BC547B Precision Current Source)',
    subtitleFa: 'کپی دقیق جریان مرجع $I_{\\mathrm{ref}} \\approx 5.1\\,\\mathrm{mA}$ در شاخه بار مستقل از مقاومت بار ($V_{C2} \\approx 4.9\\,\\mathrm{V}$)',
    subtitleEn: 'Mirror a $5.1\\,\\mathrm{mA}$ reference current cleanly into a $1\\,\\mathrm{k\\Omega}$ load branch ($V_{C2} \\approx 4.9\\,\\mathrm{V}$) using matched BC547B NPNs',
    theoryFa: 'آینه جریان بنیادی‌ترین بلوک بایاس در طراحی آی‌سی‌های آنالوگ (مانند آپ‌امپ‌ها) است. ترانزیستور $Q_1$ در حالت دیودی ($C_1$ متصل به $B_1$) جریان مرجع $I_{\\mathrm{ref}} = \\frac{V_{CC} - V_{BE}}{R_{\\mathrm{ref}}} \\approx 5.17\\,\\mathrm{mA}$ را تنظیم کرده و همان $V_{BE}$ را به $Q_2$ اعمال می‌کند؛ در نتیجه $I_{C2} \\approx I_{\\mathrm{ref}}$ از بار $R_L = 1\\,\\mathrm{k\\Omega}$ عبور کرده و $V_{C2} = 10 - I_{C2} R_L \\approx 4.9\\,\\mathrm{V}$ می‌سازد.',
    theoryEn: 'The BJT current mirror is the fundamental biasing block of analog IC design. Diode-connected $Q_1$ sets $I_{\\mathrm{ref}} = \\frac{V_{CC} - V_{BE}}{R_{\\mathrm{ref}}} \\approx 5.17\\,\\mathrm{mA}$ and imposes the identical $V_{BE}$ onto matched $Q_2$, forcing $I_{C2} \\approx 5.1\\,\\mathrm{mA}$ through $R_L = 1\\,\\mathrm{k\\Omega}$ so $V_{C2} \\approx 4.9\\,\\mathrm{V}$.',
    stepsFa: [
      'دو ترانزیستور همسان BC547B ($Q_1$ و $Q_2$) را در ستون‌های ۲۰ و ۳۰ قرار داده و امیتر هر دو را به زمین ببندید.',
      'کلکتور $Q_1$ را به بیس $Q_1$ و بیس $Q_2$ متصل کرده و از طریق $R_{\\mathrm{ref}} = 1.8\\,\\mathrm{k\\Omega}$ به $+10\\,\\mathrm{V}$ وصل کنید.',
      'مقاومت بار $R_L = 1\\,\\mathrm{k\\Omega}$ را بین $+10\\,\\mathrm{V}$ و کلکتور $Q_2$ ببندید و ولتاژ $V_{C2} \\approx 4.9\\,\\mathrm{V}$ را با DMM بررسی کنید.',
    ],
    stepsEn: [
      'Place two matched BC547B transistors ($Q_1$ at E20, $Q_2$ at E30) with both emitters tied to GND.',
      'Short $Q_1$ Collector to both Bases ($B_1, B_2$) and feed it from $+10\\,\\mathrm{V}$ via $R_{\\mathrm{ref}} = 1.8\\,\\mathrm{k\\Omega}$.',
      'Wire load $R_L = 1\\,\\mathrm{k\\Omega}$ from $+10\\,\\mathrm{V}$ to $Q_2$ Collector and verify $V_{C2} \\approx 4.9\\,\\mathrm{V}$ on DMM.',
    ],
    expectedOutputFa: 'ولتاژ کلکتور $Q_2$ روی DMM در بازه $4.4\\text{–}5.5\\,\\mathrm{V}$ (معادل جریان آینه‌شده $I_{C2} \\approx 5.1\\,\\mathrm{mA}$).',
    expectedOutputEn: 'DMM reads $V_{C2} = 4.4\\text{–}5.5\\,\\mathrm{V}$ confirming mirrored collector current $I_{C2} \\approx 5.1\\,\\mathrm{mA}$.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۱۰ ولت', labelEn: 'MATRIX DC PSU (10 V)', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال DMM', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'bjt-bc547b', labelFa: 'جفت ترانزیستور NPN مدل BC547B', labelEn: 'Matched BC547B NPN Pair (×2)', qty: 2 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۱٫۸ و ۱ کیلواهم (۲ عدد)', labelEn: '1.8 kΩ & 1 kΩ Resistors (×2)', qty: 2, requiredValueHint: '1.8 kΩ, 1 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 10.0, ch1ILim: 0.5, ch1PosHole: 'T+8', ch1NegHole: 'B-8', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'A31', blackHole: 'B-31' },
      components: [
        { catalogId: 'bjt-bc547b', designator: 'Q1', anchorHole: 'E20' }, // E=E19, B=E20, C=E21
        { catalogId: 'bjt-bc547b', designator: 'Q2', anchorHole: 'E30' }, // E=E29, B=E30, C=E31
        { catalogId: 'res-family-metal-025w', designator: 'Rref', pin1Hole: 'H15', pin2Hole: 'H21', params15Override: { nominalValue: 1800 } },
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'H31', pin2Hole: 'H37', params15Override: { nominalValue: 1000 } },
      ],
      wires: [
        { fromHole: 'T+15', toHole: 'J15', color: 'red' },
        { fromHole: 'F21', toHole: 'D21', color: 'orange' },
        { fromHole: 'C21', toHole: 'C20', color: 'yellow' },
        { fromHole: 'B20', toHole: 'B30', color: 'yellow' },
        { fromHole: 'A19', toHole: 'B-19', color: 'black' },
        { fromHole: 'A29', toHole: 'B-29', color: 'black' },
        { fromHole: 'T+37', toHole: 'J37', color: 'red' },
        { fromHole: 'F31', toHole: 'D31', color: 'green' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-05-bjt-current-mirror', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[4].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkDmmCriterion(ctx, {
          id: 'ana05-vc2',
          labelFa: 'ولتاژ کلکتور Q2 (اثبات کپی دقیق جریان ۵٫۱ میلی‌آمپر)',
          labelEn: 'Q2 Collector Voltage (5.1 mA Mirrored Current)',
          minAbs: 4.3,
          maxAbs: 5.7,
          targetText: '4.8–5.1 V DC',
        }),
      ]),
  },

  // ==================== ULTRA #1 (16) — 2nd-Order Sallen-Key Butterworth Active LPF ====================
  {
    id: 'ana-06-ultra-sallen-key-butterworth',
    number: 16,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'expert',
    schematicId: 'ana-06',
    titleFa: 'پروژه اولترا ۱: فیلتر فعال باترورث مرتبه دوم Sallen-Key (-40 dB/dec)',
    titleEn: 'Ultra Lab 16: 2nd-Order Sallen-Key Butterworth Active Low-Pass Filter',
    subtitleFa: 'طراحی فیلتر فعال بدون سلف با TL072، فرکانس قطع $f_c \\approx 1.07\\,\\mathrm{kHz}$ و شیب تضعیف تند $-40\\,\\mathrm{dB/dec}$ در $2.5\\,\\mathrm{kHz}$',
    subtitleEn: 'Inductor-free TL072 Sallen-Key active filter ($f_c \\approx 1.07\\,\\mathrm{kHz}$, $Q \\approx 0.74$) delivering steep $-40\\,\\mathrm{dB/dec}$ stopband roll-off',
    theoryFa: 'توپولوژی Sallen-Key یکی از پرکاربردترین فیلترهای فعال مرتبه دوم در سیستم‌های صوتی و ضدیالیاسینگ ADC است. با $R_1 = R_2 = 10\\,\\mathrm{k\\Omega}$، خازن بوت‌استرپ $C_1 = 22\\,\\mathrm{nF}$ و خازن زمین $C_2 = 10\\,\\mathrm{nF}$، فرکانس قطع $f_c = \\frac{1}{2\\pi R\\sqrt{C_1 C_2}} \\approx 1.07\\,\\mathrm{kHz}$ و ضریب کیفیت باترورث $Q = \\frac{1}{2}\\sqrt{\\frac{C_1}{C_2}} \\approx 0.74$ حاصل می‌شود. در فرکانس $2.5\\,\\mathrm{kHz}$ تضعیف بیش از $-14\\,\\mathrm{dB}$ (کاهش دامنه $5.66\\,\\mathrm{V_{pp}}$ به حدود $1.0\\,\\mathrm{V_{pp}}$) است.',
    theoryEn: 'The unity-gain Sallen-Key topology creates a flat Butterworth 2nd-order low-pass response without bulky inductors. With $R_1 = R_2 = 10\\,\\mathrm{k\\Omega}$, $C_1 = 22\\,\\mathrm{nF}$ (feedback), and $C_2 = 10\\,\\mathrm{nF}$ (shunt), $f_c = \\frac{1}{2\\pi R\\sqrt{C_1 C_2}} \\approx 1.07\\,\\mathrm{kHz}$ and $Q \\approx 0.74$, attenuating a $2.5\\,\\mathrm{kHz}$ $5.66\\,\\mathrm{V_{pp}}$ sine by over $-14\\,\\mathrm{dB}$ down to $\\approx 1.0\\,\\mathrm{V_{pp}}$.',
    stepsFa: [
      'آپ‌امپ TL072 را با تغذیه دوقطبی $\\pm 12\\,\\mathrm{V}$ در آرایش بافر وحدت (پایه ۱ متصل به پایه ۲) ببندید.',
      'شبکه RC دوطبقه ($R_1 = 10\\,\\mathrm{k\\Omega}$ و $R_2 = 10\\,\\mathrm{k\\Omega}$) را از ورودی AC به پایه ۳ ($1IN+$) متصل کنید.',
      'خازن فیدبک $C_1 = 22\\,\\mathrm{nF}$ را بین خروجی ($1OUT$) و گره میانی ($R_1, R_2$) و خازن $C_2 = 10\\,\\mathrm{nF}$ را از $1IN+$ به زمین ببندید.',
      'موج سینوسی $2.0\\,\\mathrm{V_{rms}}$ در فرکانس $2.5\\,\\mathrm{kHz}$ را اعمال کرده و تضعیف شدید $-40\\,\\mathrm{dB/dec}$ را روی RIGOL مشاهده کنید.',
    ],
    stepsEn: [
      'Configure TL072 on $\\pm 12\\,\\mathrm{V}$ as a unity-gain voltage follower (pin 1 shorted to pin 2).',
      'Cascade $R_1 = 10\\,\\mathrm{k\\Omega}$ and $R_2 = 10\\,\\mathrm{k\\Omega}$ from AC input to pin 3 ($1IN+$).',
      'Wire bootstrap capacitor $C_1 = 22\\,\\mathrm{nF}$ from $1OUT$ to the $R_1/R_2$ midpoint and $C_2 = 10\\,\\mathrm{nF}$ from $1IN+$ to GND.',
      'Drive $2.0\\,\\mathrm{V_{rms}}$ at $2.5\\,\\mathrm{kHz}$ and confirm strong 2nd-order attenuation ($0.7\\text{–}1.6\\,\\mathrm{V_{pp}}$) on RIGOL CH1.',
    ],
    expectedOutputFa: 'تضعیف مرتبه دوم در $2.5\\,\\mathrm{kHz}$: دامنه خروجی روی RIGOL CH1 بین $0.7\\text{–}1.6\\,\\mathrm{V_{pp}}$ در برابر ورودی $5.66\\,\\mathrm{V_{pp}}$ روی CH2.',
    expectedOutputEn: '2nd-order stopband attenuation at $2.5\\,\\mathrm{kHz}$: RIGOL CH1 reads $0.7\\text{–}1.6\\,\\mathrm{V_{pp}}$ vs $5.66\\,\\mathrm{V_{pp}}$ input.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه دوقطبی ۱۲± ولت', labelEn: 'MATRIX Dual PSU (±12 V)', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع سیگنال AC ۲٫۵ کیلوهرتز', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL', labelEn: 'RIGOL DS1054Z', qty: 1 },
      { catalogId: 'ic-tl072', labelFa: 'آپ‌امپ JFET دوقلو TL072', labelEn: 'TL072 Dual Op-Amp', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۱۰ کیلواهم (۲ عدد)', labelEn: '10 kΩ Resistors (×2)', qty: 2, requiredValueHint: '10 kΩ' },
      { catalogId: 'cap-family-ceramic-50v', labelFa: 'خازن ۲۲ و ۱۰ نانوفاراد (۲ عدد)', labelEn: '22 nF & 10 nF Ceramic Caps (×2)', qty: 2, requiredValueHint: '22 nF, 10 nF' },
    ],
    buildPreset: () => ({
      usePsu: {
        ch1V: 12.0,
        ch1ILim: 0.5,
        ch1PosHole: 'T+6',
        ch1NegHole: 'B-6',
        ch2V: 12.0,
        ch2ILim: 0.5,
        ch2PosHole: 'B-8',
        ch2NegHole: 'T-8',
        outputEnabled: true,
      },
      useAc: { vrms: 2.0, freqHz: 2500, waveform: 'sine', hotHole: 'A10', neutralHole: 'B-10' },
      useRigol: { ch1Hole: 'A26', ch1VScale: 0.5, ch2Hole: 'B10', ch2VScale: 2.0, timeScaleUs: 200, trigLevel: 0 },
      components: [
        { catalogId: 'ic-tl072', designator: 'U1', anchorHole: 'E26' }, // 1OUT=E26, 1IN-=E27, 1IN+=E28, V-=E29, 2IN+=F29, 2IN-=F28, 2OUT=F27, V+=F26
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'D10', pin2Hole: 'D16', params15Override: { nominalValue: 10000 } },
        { catalogId: 'res-family-metal-025w', designator: 'R2', pin1Hole: 'C16', pin2Hole: 'C22', params15Override: { nominalValue: 10000 } },
        { catalogId: 'cap-family-ceramic-50v', designator: 'C1', pin1Hole: 'H16', pin2Hole: 'H21', params15Override: { nominalValue: 22e-9 } },
        { catalogId: 'cap-family-ceramic-50v', designator: 'C2', pin1Hole: 'C33', pin2Hole: 'C39', params15Override: { nominalValue: 10e-9 } },
      ],
      wires: [
        { fromHole: 'B22', toHole: 'B28', color: 'orange' }, // R2 -> 1IN+
        { fromHole: 'F16', toHole: 'E16', color: 'green' }, // N1 -> C1
        { fromHole: 'G21', toHole: 'D26', color: 'green' }, // C1 -> 1OUT
        { fromHole: 'C26', toHole: 'C27', color: 'yellow' }, // Unity feedback 1OUT -> 1IN-
        { fromHole: 'A28', toHole: 'A33', color: 'purple' }, // 1IN+ -> C2
        { fromHole: 'A39', toHole: 'B-39', color: 'black' }, // C2 -> GND
        { fromHole: 'J26', toHole: 'T+26', color: 'red' }, // V+ (+12V)
        { fromHole: 'A29', toHole: 'T-29', color: 'blue' }, // V- (-12V)
        { fromHole: 'J29', toHole: 'B-42', color: 'black' }, // Unused 2IN+ -> GND
        { fromHole: 'G28', toHole: 'G27', color: 'grey' }, // Unused OpAmp B follower
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-06-ultra-sallen-key-butterworth', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[5].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'both'),
        checkRigolCh1Criterion(ctx, {
          id: 'ana06-att',
          labelFa: 'تضعیف مرتبه دوم باترورث در ۲٫۵ کیلوهرتز روی RIGOL CH1',
          labelEn: '2nd-Order Butterworth Attenuation at 2.5 kHz on RIGOL CH1',
          minVpp: 0.55,
          maxVpp: 1.7,
          minFreqHz: 2100,
          maxFreqHz: 2900,
          targetText: '0.8–1.5 Vpp @ 2.5 kHz (-14 dB)',
        }),
      ]),
  },

  // ==================== ULTRA #2 (17) — Wheatstone Bridge + INA128 Instrumentation Amplifier ====================
  {
    id: 'ana-07-ultra-ina128-wheatstone-bridge',
    number: 17,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'expert',
    schematicId: 'ana-07',
    titleFa: 'پروژه اولترا ۲: پل وتستون دقیق + تقویت‌کننده ابزاردقیق INA128 (بهره ۵۱)',
    titleEn: 'Ultra Lab 17: Precision Wheatstone Bridge + INA128 Instrumentation Amp (51x)',
    subtitleFa: 'حذف ولتاژ مد مشترک $6.0\\,\\mathrm{V}$ و استخراج اختلاف ریز $118\\,\\mathrm{mV}$ پل سنسور با بهره $G = 1 + \\frac{50\\,\\mathrm{k\\Omega}}{R_G} = 51$',
    subtitleEn: 'Reject $6.0\\,\\mathrm{V}$ common-mode voltage (CMRR) and amplify a tiny $118\\,\\mathrm{mV}$ Wheatstone bridge imbalance by $51\\times$ to $+6.0\\,\\mathrm{V}$',
    theoryFa: 'در سنسورهای صنعتی (استرین‌گیج، پل RTD و لودسل)، سیگنال تفاضلی بسیار کوچک ($\\Delta V \\approx 118\\,\\mathrm{mV}$) روی یک ولتاژ مد مشترک بزرگ ($V_{CM} = 6.0\\,\\mathrm{V}$) سوار است. تقویت‌کننده ابزاردقیق INA128 با مقاومت تنظیم بهره $R_G = 1\\,\\mathrm{k\\Omega}$ بهره تفاضلی $G = 1 + \\frac{50\\,\\mathrm{k\\Omega}}{R_G} = 51$ ایجاد کرده، مد مشترک $6\\,\\mathrm{V}$ را کاملاً حذف می‌کند و خروجی تمیز $V_{\\mathrm{out}} = 51 \\times 0.1176 \\approx +6.00\\,\\mathrm{V}$ می‌سازد.',
    theoryEn: 'Industrial bridge sensors (strain gauges, RTDs, load cells) produce millivolt differential signals riding on large common-mode voltages ($V_{CM} = 6.0\\,\\mathrm{V}$). With $R_G = 1\\,\\mathrm{k\\Omega}$, the INA128 sets exact gain $G = 1 + \\frac{50\\,\\mathrm{k\\Omega}}{R_G} = 51$, rejecting the $6.0\\,\\mathrm{V}$ common mode and delivering $V_{\\mathrm{out}} = 51 \\times 0.1176 \\approx +6.00\\,\\mathrm{V}$.',
    stepsFa: [
      'پل وتستون را روی $+12\\,\\mathrm{V}$ با شاخه مرجع ($10\\,\\mathrm{k\\Omega} / 10\\,\\mathrm{k\\Omega} \\rightarrow 6.00\\,\\mathrm{V}$) و شاخه سنسور ($10\\,\\mathrm{k\\Omega} / 10.4\\,\\mathrm{k\\Omega} \\rightarrow 6.12\\,\\mathrm{V}$) ببندید.',
      'آی‌سی INA128 را با تغذیه $\\pm 12\\,\\mathrm{V}$ قرار دهید، پایه ۵ ($REF$) را به زمین وصل کرده و مقاومت بهره $R_G = 1\\,\\mathrm{k\\Omega}$ را بین پایه‌های ۱ و ۸ ببندید.',
      'خروجی پل مرجع را به پایه ۲ ($IN-$) و شاخه سنسور را به پایه ۳ ($IN+$) وصل کرده و خروجی $+6.00\\,\\mathrm{V}$ را روی DMM تأیید کنید.',
    ],
    stepsEn: [
      'Build the $+12\\,\\mathrm{V}$ Wheatstone bridge with reference leg ($10\\,\\mathrm{k\\Omega}/10\\,\\mathrm{k\\Omega} = 6.00\\,\\mathrm{V}$) and sensor leg ($10\\,\\mathrm{k\\Omega}/10.4\\,\\mathrm{k\\Omega} = 6.12\\,\\mathrm{V}$).',
      'Power INA128 from $\\pm 12\\,\\mathrm{V}$, ground pin 5 ($REF$), and wire gain resistor $R_G = 1\\,\\mathrm{k\\Omega}$ between pins 1 and 8.',
      'Connect $V_{\\mathrm{ref}}$ to $IN-$ (pin 2) and $V_{\\mathrm{sig}}$ to $IN+$ (pin 3), then read $+6.00\\,\\mathrm{V}$ DC on DMM.',
    ],
    expectedOutputFa: 'ولتاژ خروجی INA128 روی DMM برابر $+6.0\\,\\mathrm{V} \\pm 0.5\\,\\mathrm{V}$ با حذف کامل ولتاژ مد مشترک $6.0\\,\\mathrm{V}$.',
    expectedOutputEn: 'DMM reads INA128 output at $+6.0\\,\\mathrm{V} \\pm 0.5\\,\\mathrm{V}$ with complete $6.0\\,\\mathrm{V}$ common-mode rejection.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه دوقطبی ۱۲± ولت', labelEn: 'MATRIX Dual PSU (±12 V)', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال DMM', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'ic-ina128', labelFa: 'تقویت‌کننده ابزاردقیق INA128', labelEn: 'INA128 Instrumentation Amp', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت‌های پل (۱۰k، ۱۰٫۴k) و RG (۱k)', labelEn: 'Bridge & RG Precision Resistors (×6)', qty: 6, requiredValueHint: '10 kΩ ×4, 10.4 kΩ, 1 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: {
        ch1V: 12.0,
        ch1ILim: 0.5,
        ch1PosHole: 'T+6',
        ch1NegHole: 'B-6',
        ch2V: 12.0,
        ch2ILim: 0.5,
        ch2PosHole: 'B-8',
        ch2NegHole: 'T-8',
        outputEnabled: true,
      },
      useDmm: { mode: 'DCV', redHole: 'J46', blackHole: 'B-46' },
      components: [
        // Wheatstone Bridge Reference Leg: +12V (col 10) -> R1(10k) -> Vref(col 15) -> R2(10k) -> GND(col 20)
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'H10', pin2Hole: 'H15', params15Override: { nominalValue: 10000 } },
        { catalogId: 'res-family-metal-025w', designator: 'R2', pin1Hole: 'D15', pin2Hole: 'D20', params15Override: { nominalValue: 10000 } },
        // Wheatstone Bridge Sensor Leg: +12V (col 23) -> R3(10k) -> Vsig(col 28) -> R4(10.4k) -> GND(col 22)
        { catalogId: 'res-family-metal-025w', designator: 'R3', pin1Hole: 'H23', pin2Hole: 'H28', params15Override: { nominalValue: 10000 } },
        { catalogId: 'res-family-metal-025w', designator: 'R4', pin1Hole: 'D28', pin2Hole: 'D22', params15Override: { nominalValue: 10400 } },
        // INA128 Instrumentation Amplifier: 1(RG1)=E32, 2(IN-)=E33, 3(IN+)=E34, 4(V-)=E35, 5(REF)=F35, 6(OUT)=F34, 7(V+)=F33, 8(RG2)=F32
        { catalogId: 'ic-ina128', designator: 'U1', anchorHole: 'E32' },
        { catalogId: 'res-family-metal-025w', designator: 'RG', pin1Hole: 'D40', pin2Hole: 'G40', params15Override: { nominalValue: 1000 } },
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'H46', pin2Hole: 'H52', params15Override: { nominalValue: 10000 } },
      ],
      wires: [
        { fromHole: 'T+10', toHole: 'J10', color: 'red' },
        { fromHole: 'F15', toHole: 'E15', color: 'blue' },
        { fromHole: 'A20', toHole: 'B-20', color: 'black' },
        { fromHole: 'T+23', toHole: 'J23', color: 'red' },
        { fromHole: 'F28', toHole: 'E28', color: 'orange' },
        { fromHole: 'A22', toHole: 'B-22', color: 'black' },
        { fromHole: 'C15', toHole: 'C33', color: 'blue' }, // Vref -> IN-
        { fromHole: 'B28', toHole: 'B34', color: 'orange' }, // Vsig -> IN+
        { fromHole: 'C32', toHole: 'C40', color: 'yellow' }, // RG1 -> RG
        { fromHole: 'H32', toHole: 'H40', color: 'yellow' }, // RG2 -> RG
        { fromHole: 'J33', toHole: 'T+33', color: 'red' }, // V+ (+12V)
        { fromHole: 'A35', toHole: 'T-35', color: 'blue' }, // V- (-12V)
        { fromHole: 'J35', toHole: 'B-35', color: 'black' }, // REF -> GND
        { fromHole: 'G34', toHole: 'G46', color: 'green' }, // OUT -> RL & DMM
        { fromHole: 'J52', toHole: 'B-48', color: 'black' }, // RL -> GND
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-07-ultra-ina128-wheatstone-bridge', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[6].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkDmmCriterion(ctx, {
          id: 'ana07-vout',
          labelFa: 'ولتاژ خروجی تقویت‌شده پل وتستون (بهره ۵۱ برابر) روی DMM',
          labelEn: 'INA128 51× Amplified Bridge Output on DMM',
          minAbs: 5.4,
          maxAbs: 6.6,
          targetText: '6.0 V ± 0.6 V DC',
        }),
      ]),
  },

  // ==================== ULTRA #3 (18) — Active Precision Rectifier ("Super-Diode") ====================
  {
    id: 'ana-08-ultra-precision-super-diode',
    number: 18,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'expert',
    schematicId: 'ana-08',
    titleFa: 'پروژه اولترا ۳: یکسوساز دقیق فعال («ابر‌دیود / Super-Diode») بدون افت ۰٫۷ ولت',
    titleEn: 'Ultra Lab 18: Active Precision Rectifier ("Super-Diode", Zero 0.7V Drop)',
    subtitleFa: 'یکسوسازی سیگنال ریز $0.5\\,\\mathrm{V_{rms}}$ ($0.71\\,\\mathrm{V_{pk}}$) با حذف کامل افت دیود 1N4148 درون حلقه فیدبک آپ‌امپ TL072',
    subtitleEn: 'Rectify a tiny $0.5\\,\\mathrm{V_{rms}}$ ($0.71\\,\\mathrm{V_{pk}}$) AC signal with virtually zero diode threshold drop using TL072 negative feedback',
    theoryFa: 'یک دیود سیلیکونی عادی روی سیگنال $0.5\\,\\mathrm{V_{rms}}$ (پیک $0.71\\,\\mathrm{V}$) تقریباً هیچ خروجی نمی‌دهد چون افت مستقیم آن $0.7\\,\\mathrm{V}$ است. با قرار دادن دیود 1N4148 داخل حلقه فیدبک منفی آپ‌امپ TL072، افت مؤثر دیود بر بهره حلقه باز تقسیم شده ($V_{f,\\mathrm{eff}} \\approx \\frac{0.7\\,\\mathrm{V}}{10^5} \\approx 7\\,\\mu\\mathrm{V}$) و نیم‌سیکل مثبت با دقت میلی‌ولتی تا قله کامل $+0.70\\,\\mathrm{V}$ و نیم‌سیکل منفی دقیقاً در $0.00\\,\\mathrm{V}$ خروجی داده می‌شود.',
    theoryEn: 'A bare silicon diode fails on a $0.5\\,\\mathrm{V_{rms}}$ ($0.71\\,\\mathrm{V_{pk}}$) signal because of its $0.7\\,\\mathrm{V}$ forward threshold. Enclosing 1N4148 inside the TL072 negative feedback loop divides its effective threshold by open-loop gain ($V_{f,\\mathrm{eff}} \\approx 7\\,\\mu\\mathrm{V}$), yielding a razor-sharp precision half-wave output peaking at $+0.70\\,\\mathrm{V}$ with zero floor at $0.00\\,\\mathrm{V}$.',
    stepsFa: [
      'آپ‌امپ TL072 را با تغذیه $\\pm 12\\,\\mathrm{V}$ روی بردبورد نصب کرده و سیگنال $0.5\\,\\mathrm{V_{rms}}$ ($500\\,\\mathrm{Hz}$) را به پایه ۳ ($1IN+$) بدهید.',
      'دیود سریع 1N4148 را از پایه ۱ ($1OUT$) به گره خروجی (ستون ۳۰) وصل کنید و مقاومت بار $4.7\\,\\mathrm{k\\Omega}$ را از خروجی به زمین ببندید.',
      'فیدبک منفی را از کاتد دیود (ستون ۳۰) به پایه ۲ ($1IN-$) برگردانید و موج یکسوشده بدون افت ولتاژ را روی RIGOL CH1 بررسی کنید.',
    ],
    stepsEn: [
      'Power TL072 from $\\pm 12\\,\\mathrm{V}$ and feed the $0.5\\,\\mathrm{V_{rms}}$ ($500\\,\\mathrm{Hz}$) sine wave to pin 3 ($1IN+$).',
      'Connect 1N4148 from pin 1 ($1OUT$) to output col 30, with $R_L = 4.7\\,\\mathrm{k\\Omega}$ to GND.',
      'Close negative feedback from the diode cathode (col 30) back to pin 2 ($1IN-$) and inspect the zero-drop rectified wave on RIGOL CH1.',
    ],
    expectedOutputFa: 'موج نیم‌موج دقیق روی RIGOL CH1 با قله کامل $0.60\\text{–}0.80\\,\\mathrm{V_{pp}}$ و بدون تلفات آستانه $0.7\\,\\mathrm{V}$.',
    expectedOutputEn: 'RIGOL CH1 captures a clean precision half-wave output of $0.60\\text{–}0.80\\,\\mathrm{V_{pp}}$ at $500\\,\\mathrm{Hz}$ with zero $0.7\\,\\mathrm{V}$ threshold loss.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه دوقطبی ۱۲± ولت', labelEn: 'MATRIX Dual PSU (±12 V)', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع AC ۰٫۵ ولت / ۵۰۰ هرتز', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL', labelEn: 'RIGOL DS1054Z', qty: 1 },
      { catalogId: 'ic-tl072', labelFa: 'آپ‌امپ JFET سریع TL072', labelEn: 'TL072 Dual Op-Amp', qty: 1 },
      { catalogId: 'diode-1n4148', labelFa: 'دیود سیگنال سریع 1N4148', labelEn: '1N4148 Fast Signal Diode', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت بار ۴٫۷ کیلواهم', labelEn: '4.7 kΩ Load Resistor', qty: 1, requiredValueHint: '4.7 kΩ' },
    ],
    buildPreset: () => ({
      usePsu: {
        ch1V: 12.0,
        ch1ILim: 0.5,
        ch1PosHole: 'T+6',
        ch1NegHole: 'B-6',
        ch2V: 12.0,
        ch2ILim: 0.5,
        ch2PosHole: 'B-8',
        ch2NegHole: 'T-8',
        outputEnabled: true,
      },
      useAc: { vrms: 0.5, freqHz: 500, waveform: 'sine', hotHole: 'A14', neutralHole: 'B-14' },
      useRigol: { ch1Hole: 'A30', ch1VScale: 0.5, ch2Hole: 'B14', ch2VScale: 0.5, timeScaleUs: 500, trigLevel: 0.25 },
      components: [
        { catalogId: 'ic-tl072', designator: 'U1', anchorHole: 'E20' }, // 1OUT=E20, 1IN-=E21, 1IN+=E22, V-=E23, 2IN+=F23, 2IN-=F22, 2OUT=F21, V+=F20
        { catalogId: 'diode-1n4148', designator: 'D1', pin1Hole: 'C20', pin2Hole: 'C30' },
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'D30', pin2Hole: 'D36', params15Override: { nominalValue: 4700 } },
      ],
      wires: [
        { fromHole: 'D14', toHole: 'D22', color: 'yellow' }, // AC -> 1IN+
        { fromHole: 'B30', toHole: 'B21', color: 'green' }, // Cathode -> 1IN- feedback
        { fromHole: 'A36', toHole: 'B-36', color: 'black' }, // RL -> GND
        { fromHole: 'J20', toHole: 'T+20', color: 'red' }, // V+ (+12V)
        { fromHole: 'A23', toHole: 'T-23', color: 'blue' }, // V- (-12V)
        { fromHole: 'J23', toHole: 'B-25', color: 'black' }, // Unused 2IN+ -> GND
        { fromHole: 'G22', toHole: 'G21', color: 'grey' }, // Unused OpAmp B follower
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-08-ultra-precision-super-diode', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[7].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'both'),
        checkRigolCh1Criterion(ctx, {
          id: 'ana08-super',
          labelFa: 'موج نیم‌موج دقیق بدون افت ۰٫۷ ولت روی RIGOL CH1',
          labelEn: 'Zero-Drop Precision Half-Wave on RIGOL CH1',
          minVpp: 0.52,
          maxVpp: 0.88,
          minFreqHz: 400,
          maxFreqHz: 600,
          targetText: '0.70 Vpp (0 -> +0.70 V) @ 500 Hz',
        }),
      ]),
  },

  // ==================== ULTRA #4 (19) — LM393 Dual-Threshold Analog Window Comparator ====================
  {
    id: 'ana-09-ultra-window-comparator-lm393',
    number: 19,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'expert',
    schematicId: 'ana-09',
    titleFa: 'پروژه اولترا ۴: مقایسه‌گر پنجره‌ای دوقلو (Window Comparator) با LM393',
    titleEn: 'Ultra Lab 19: Dual-Threshold Analog Window Comparator (LM393 Supervisor)',
    subtitleFa: 'پایش هم‌زمان حد بالا ($6.67\\,\\mathrm{V}$) و حد پایین ($3.33\\,\\mathrm{V}$) با خروجی Wired-AND و نشانگر LED سبز ایمنی',
    subtitleEn: 'Simultaneous upper ($6.67\\,\\mathrm{V}$) and lower ($3.33\\,\\mathrm{V}$) voltage window supervision with LM393 open-collector wired-AND LED output',
    theoryFa: 'مقایسه‌گر پنجره‌ای (Window Comparator) در سیستم‌های پایش باتری و منابع تغذیه صنعتی بررسی می‌کند که ولتاژ سیگنال دقیقاً درون بازه مجاز $V_L < V_{\\mathrm{in}} < V_H$ قرار داشته باشد. نردبان مقاومتی سهگانه $3.3\\,\\mathrm{k\\Omega}$ آستانه‌های $V_H = 6.67\\,\\mathrm{V}$ و $V_L = 3.33\\,\\mathrm{V}$ را می‌سازد. از آنجا که خروجی‌های LM393 از نوع کلکتور باز (Open-Collector) هستند، با اتصال مشترک آن‌ها به یک مقاومت پول‌آپ و LED سبز (Wired-AND)، فقط وقتی سیگنال داخل پنجره باشد ($5.0\\,\\mathrm{V}$) هر دو خروجی باز مانده و LED ایمنی روشن می‌شود.',
    theoryEn: 'A window comparator verifies that a monitored voltage stays strictly inside a safe band $V_L < V_{\\mathrm{in}} < V_H$. A 3-resistor ladder sets $V_H = 6.67\\,\\mathrm{V}$ and $V_L = 3.33\\,\\mathrm{V}$. Because LM393 outputs are open-collector, tying both outputs together with a shared pull-up forms a wired-AND bus: only when $V_{\\mathrm{in}}$ ($5.0\\,\\mathrm{V}$) sits inside the window do both outputs remain Hi-Z, lighting the green SAFE LED.',
    stepsFa: [
      'نردبان مقاومتی سهگانه ($3 \\times 3.3\\,\\mathrm{k\\Omega}$) را از $+10\\,\\mathrm{V}$ به زمین ببندید تا گره‌های $V_H = 6.67\\,\\mathrm{V}$ و $V_L = 3.33\\,\\mathrm{V}$ ایجاد شوند.',
      'ولتاژ ورودی $V_{\\mathrm{in}} = 5.0\\,\\mathrm{V}$ (از پتانسیومتر $10\\,\\mathrm{k\\Omega}$ روی $50\\%$) را هم‌زمان به $1IN-$ و $2IN+$ آی‌سی LM393 بدهید و $V_H$ را به $1IN+$ و $V_L$ را به $2IN-$ وصل کنید.',
      'خروجی‌های کلکتور باز $1OUT$ و $2OUT$ را به هم بسته (Wired-AND)، مقاومت پول‌آپ $1\\,\\mathrm{k\\Omega}$ و LED سبز ایمنی را متصل کرده و روشن شدن LED را تأیید کنید.',
    ],
    stepsEn: [
      'Build the 3-resistor ladder ($3 \\times 3.3\\,\\mathrm{k\\Omega}$) across $+10\\,\\mathrm{V}$ to generate $V_H = 6.67\\,\\mathrm{V}$ and $V_L = 3.33\\,\\mathrm{V}$.',
      'Feed $V_{\\mathrm{in}} = 5.0\\,\\mathrm{V}$ (potentiometer at $50\\%$) into LM393 $1IN-$ and $2IN+$, with $V_H \\rightarrow 1IN+$ and $V_L \\rightarrow 2IN-$.',
      'Tie open-collector outputs $1OUT$ & $2OUT$ together into the $1\\,\\mathrm{k\\Omega}$ pull-up and green SAFE LED; confirm SAFE lights inside the window.',
    ],
    expectedOutputFa: 'در ولتاژ $V_{\\mathrm{in}} = 5.0\\,\\mathrm{V}$ (داخل پنجره $3.33\\text{–}6.67\\,\\mathrm{V}$)، LED سبز ایمنی روشن و ولتاژ گره Wired-AND روی DMM حدود $2.1\\,\\mathrm{V}$ است.',
    expectedOutputEn: 'With $V_{\\mathrm{in}} = 5.0\\,\\mathrm{V}$ inside $[3.33, 6.67]\\,\\mathrm{V}$, the green SAFE LED glows brightly and DMM reads HIGH ($\\approx 2.1\\,\\mathrm{V}$ clamped by LED).',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه DC ۱۰ ولت', labelEn: 'MATRIX DC PSU (10 V)', qty: 1 },
      { catalogId: 'inst-rolls-mu118', labelFa: 'مولتی‌متر دیجیتال DMM', labelEn: 'ROLLS MU118 DMM', qty: 1 },
      { catalogId: 'ic-lm393', labelFa: 'مقایسه‌گر دوقلو کلکتور باز LM393', labelEn: 'LM393 Dual Comparator', qty: 1 },
      { catalogId: 'pot-10k', labelFa: 'پتانسیومتر ۱۰ کیلواهم (تست سیگنال)', labelEn: '10 kΩ Signal Potentiometer', qty: 1 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت ۳٫۳ کیلواهم (۳ عدد) و پول‌آپ ۱ کیلواهم', labelEn: '3.3 kΩ Ladder (×3) & 1 kΩ Pull-Up', qty: 4, requiredValueHint: '3.3 kΩ ×3, 1 kΩ' },
      { catalogId: 'led-green', labelFa: 'ال‌ای‌دی سبز نشانگر ایمنی SAFE', labelEn: 'Green SAFE Window LED', qty: 1 },
    ],
    buildPreset: () => ({
      usePsu: { ch1V: 10.0, ch1ILim: 0.5, ch1PosHole: 'T+6', ch1NegHole: 'B-6', outputEnabled: true },
      useDmm: { mode: 'DCV', redHole: 'A42', blackHole: 'B-42' },
      components: [
        // Reference ladder: +10V(col 10) -> R1(3.3k) -> VH(col 15) -> R2(3.3k) -> VL(col 21) -> R3(3.3k) -> GND(col 26)
        { catalogId: 'res-family-metal-025w', designator: 'R1', pin1Hole: 'H10', pin2Hole: 'H15', params15Override: { nominalValue: 3300 } },
        { catalogId: 'res-family-metal-025w', designator: 'R2', pin1Hole: 'G15', pin2Hole: 'G21', params15Override: { nominalValue: 3300 } },
        { catalogId: 'res-family-metal-025w', designator: 'R3', pin1Hole: 'H21', pin2Hole: 'H26', params15Override: { nominalValue: 3300 } },
        // Monitored input pot: 1=E11(GND), W=E12(5.0V), 3=E13(+10V)
        { catalogId: 'pot-10k', designator: 'RV1', anchorHole: 'E12', wiperPosition: 0.5 },
        // LM393: 1OUT=E32, 1IN-=E33, 1IN+=E34, V-=E35, 2IN+=F35, 2IN-=F34, 2OUT=F33, V+=F32
        { catalogId: 'ic-lm393', designator: 'U1', anchorHole: 'E32' },
        { catalogId: 'res-family-metal-025w', designator: 'Rpu', pin1Hole: 'H42', pin2Hole: 'H47', params15Override: { nominalValue: 1000 } },
        { catalogId: 'led-green', designator: 'LED1', pin1Hole: 'D42', pin2Hole: 'D47' },
      ],
      wires: [
        { fromHole: 'T+10', toHole: 'J10', color: 'red' },
        { fromHole: 'J26', toHole: 'B-26', color: 'black' },
        { fromHole: 'T+13', toHole: 'A13', color: 'red' },
        { fromHole: 'A11', toHole: 'B-11', color: 'black' },
        // Vin (col 12) -> 1IN- (col 33) & 2IN+ (F35)
        { fromHole: 'A12', toHole: 'C33', color: 'yellow' },
        { fromHole: 'B33', toHole: 'G35', color: 'yellow' },
        // VH (col 15) -> 1IN+ (E34)
        { fromHole: 'F15', toHole: 'D34', color: 'orange' },
        // VL (col 21) -> 2IN- (F34)
        { fromHole: 'F21', toHole: 'G34', color: 'purple' },
        // LM393 supply: V+ (F32) -> +10V, V- (E35) -> GND
        { fromHole: 'J32', toHole: 'T+32', color: 'red' },
        { fromHole: 'A35', toHole: 'B-35', color: 'black' },
        // Wired-AND: 1OUT (E32) + 2OUT (F33) -> col 42 -> Rpu & Green LED
        { fromHole: 'D32', toHole: 'C42', color: 'green' },
        { fromHole: 'G33', toHole: 'G42', color: 'green' },
        { fromHole: 'F42', toHole: 'E42', color: 'green' },
        { fromHole: 'T+47', toHole: 'J47', color: 'red' },
        { fromHole: 'A47', toHole: 'B-47', color: 'black' },
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-09-ultra-window-comparator-lm393', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[8].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'psu'),
        checkComponentMetricCriterion(ctx, {
          id: 'ana09-safe-led',
          catalogId: 'led-green',
          labelFa: 'روشن شدن LED سبز ایمنی در بازه مجاز ۳٫۳۳ تا ۶٫۶۷ ولت',
          labelEn: 'Green SAFE LED Lit Inside [3.33 V, 6.67 V] Window',
          metric: 'ledBrightness',
          min: 0.25,
          unit: '%',
          targetText: '≥ 25% lit',
        }),
        checkDmmCriterion(ctx, {
          id: 'ana09-bus',
          labelFa: 'سطح HIGH گره خروجی Wired-AND روی DMM',
          labelEn: 'Wired-AND Output Bus HIGH on DMM',
          minAbs: 1.7,
          maxAbs: 3.5,
          targetText: '1.9–2.6 V (LED Clamped HIGH)',
        }),
      ]),
  },

  // ==================== ULTRA #5 (20) — Complementary Class-AB Push-Pull Audio Stage ====================
  {
    id: 'ana-10-ultra-class-ab-push-pull-amp',
    number: 20,
    track: 'analog',
    discipline: 'electronics',
    subTrack: 'analog',
    difficulty: 'expert',
    schematicId: 'ana-10',
    titleFa: 'پروژه اولترا ۵: تقویت‌کننده صوتی پوش‌پول کلاس AB (BC547B / BC557B + TL072)',
    titleEn: 'Ultra Lab 20: Complementary Class-AB Push-Pull Audio Amplifier (Diode-Biased)',
    subtitleFa: 'طبقه خروجی جریان بالا با جفت مکمل NPN/PNP، بایاس دو دیود 1N4148 ضداعوجاج متقاطع و فیدبک کلی ($A_v = +2\\times$) روی بار $220\\,\\Omega$',
    subtitleEn: 'Complementary BC547B/BC557B push-pull stage with 2×1N4148 anti-crossover bias inside global TL072 negative feedback ($A_v = +2\\times$ into $220\\,\\Omega$)',
    theoryFa: 'تقویت‌کننده پوش‌پول کلاس AB قلب طبقات خروجی صوتی Hi-Fi است. ترانزیستور NPN ($Q_1$) نیم‌سیکل مثبت و ترانزیستور PNP ($Q_2$) نیم‌سیکل منفی جریان بار $220\\,\\Omega$ را تأمین می‌کنند. دو دیود سری 1N4148 ولتاژ بایاس $2 V_f \\approx 1.35\\,\\mathrm{V}$ بین بیس‌های $Q_1$ و $Q_2$ نگه می‌دارند تا اعوجاج متقاطع (Crossover Notch) در عبور از صفر حذف شود، و حلقه فیدبک کلی TL072 با بهره $A_v = 1 + \\frac{10\\,\\mathrm{k\\Omega}}{10\\,\\mathrm{k\\Omega}} = +2$ موج سینوسی $11.3\\,\\mathrm{V_{pp}}$ کاملاً تمیز تولید می‌کند.',
    theoryEn: 'The diode-biased Class-AB push-pull amplifier is the cornerstone of discrete audio power stages. Complementary BC547B (NPN) and BC557B (PNP) transistors source and sink load current into $220\\,\\Omega$, while two series 1N4148 diodes maintain $\\approx 1.35\\,\\mathrm{V}$ base-to-base bias to eliminate crossover notch distortion inside the global TL072 $A_v = +2\\times$ feedback loop.',
    stepsFa: [
      'آپ‌امپ TL072 را با تغذیه دوقطبی $\\pm 12\\,\\mathrm{V}$ و سیگنال $2.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) روی $1IN+$ نصب کنید.',
      'زنجیره بایاس دو دیود 1N4148 را بین دو مقاومت $1\\,\\mathrm{k\\Omega}$ (متصل به $+12\\,\\mathrm{V}$ و $-12\\,\\mathrm{V}$) ببندید و خروجی $1OUT$ را به نقطه وسط دیودها وصل کنید.',
      'جفت مکمل BC547B (کلکتور به $+12\\,\\mathrm{V}$) و BC557B (کلکتور به $-12\\,\\mathrm{V}$) را به دو سر دیودها متصل کرده، امیتر مشترک را به بار $220\\,\\Omega$ وصل کنید و فیدبک کلی ($10\\,\\mathrm{k\\Omega} / 10\\,\\mathrm{k\\Omega}$) را ببندید.',
      'موج خروجی پرقدرت $11.3\\,\\mathrm{V_{pp}}$ بدون اعوجاج متقاطع را روی RIGOL CH1 بررسی کنید.',
    ],
    stepsEn: [
      'Mount TL072 on $\\pm 12\\,\\mathrm{V}$ and drive $1IN+$ with a $2.0\\,\\mathrm{V_{rms}}$ ($1\\,\\mathrm{kHz}$) sine wave.',
      'Build the 2×1N4148 bias stack between two $1\\,\\mathrm{k\\Omega}$ bias resistors ($+12\\,\\mathrm{V}$ / $-12\\,\\mathrm{V}$) driven at the midpoint by TL072 $1OUT$.',
      'Connect complementary BC547B (NPN) and BC557B (PNP) bases to the diode stack, tie both emitters to the $220\\,\\Omega$ load, and close the $10\\,\\mathrm{k\\Omega}/10\\,\\mathrm{k\\Omega}$ global feedback loop.',
      'Verify a clean, crossover-free $11.3\\,\\mathrm{V_{pp}}$ high-current output across $220\\,\\Omega$ on RIGOL CH1.',
    ],
    expectedOutputFa: 'موج سینوسی پرقدرت بدون اعوجاج متقاطع روی بار $220\\,\\Omega$ با دامنه $10.0\\text{–}12.4\\,\\mathrm{V_{pp}}$ در فرکانس $1\\,\\mathrm{kHz}$ روی RIGOL CH1.',
    expectedOutputEn: 'Distortion-free $10.0\\text{–}12.4\\,\\mathrm{V_{pp}}$ high-current output across the $220\\,\\Omega$ speaker load at $1\\,\\mathrm{kHz}$ on RIGOL CH1.',
    bom: [
      { catalogId: 'bb-830', labelFa: 'بردبورد ۸۳۰ نقطه', labelEn: 'MB-102 830 Breadboard', qty: 1 },
      { catalogId: 'inst-matrix-psu', labelFa: 'منبع تغذیه دوقطبی ۱۲± ولت', labelEn: 'MATRIX Dual PSU (±12 V)', qty: 1 },
      { catalogId: 'inst-aps-500x', labelFa: 'منبع سیگنال AC ۱ کیلوهرتز', labelEn: 'APS-500X AC Source', qty: 1 },
      { catalogId: 'inst-rigol-ds1054z', labelFa: 'اسیلوسکوپ RIGOL', labelEn: 'RIGOL DS1054Z', qty: 1 },
      { catalogId: 'ic-tl072', labelFa: 'آپ‌امپ درایور TL072', labelEn: 'TL072 Driver Op-Amp', qty: 1 },
      { catalogId: 'bjt-bc547b', labelFa: 'ترانزیستور NPN خروجی BC547B', labelEn: 'BC547B NPN Output BJT', qty: 1 },
      { catalogId: 'bjt-bc557b', labelFa: 'ترانزیستور PNP مکمل BC557B', labelEn: 'BC557B PNP Complementary BJT', qty: 1 },
      { catalogId: 'diode-1n4148', labelFa: 'جفت دیود بایاس کلاس AB (1N4148)', labelEn: '1N4148 Class-AB Bias Diodes (×2)', qty: 2 },
      { catalogId: 'res-family-metal-025w', labelFa: 'مقاومت‌های فیدبک (۱۰k)، بایاس (۱k) و بار ۲۲۰ اهم', labelEn: '10 kΩ (×2), 1 kΩ (×2) & 220 Ω Load', qty: 5, requiredValueHint: '10 kΩ ×2, 1 kΩ ×2, 220 Ω' },
    ],
    buildPreset: () => ({
      usePsu: {
        ch1V: 12.0,
        ch1ILim: 0.5,
        ch1PosHole: 'T+6',
        ch1NegHole: 'B-6',
        ch2V: 12.0,
        ch2ILim: 0.5,
        ch2PosHole: 'B-8',
        ch2NegHole: 'T-8',
        outputEnabled: true,
      },
      useAc: { vrms: 2.0, freqHz: 1000, waveform: 'sine', hotHole: 'A10', neutralHole: 'B-10' },
      useRigol: { ch1Hole: 'A58', ch1VScale: 2.0, ch2Hole: 'B10', ch2VScale: 2.0, timeScaleUs: 500, trigLevel: 0 },
      components: [
        // TL072 driver: 1OUT=E18, 1IN-=E19, 1IN+=E20, V-=E21, 2IN+=F21, 2IN-=F20, 2OUT=F19, V+=F18
        { catalogId: 'ic-tl072', designator: 'U1', anchorHole: 'E18' },
        // Global feedback gain +2x: Rg(10k) GND->1IN-, Rf(10k) 1IN-->OUT
        { catalogId: 'res-family-metal-025w', designator: 'Rg', pin1Hole: 'D13', pin2Hole: 'D19', params15Override: { nominalValue: 10000 } },
        { catalogId: 'res-family-metal-025w', designator: 'Rf', pin1Hole: 'H23', pin2Hole: 'H29', params15Override: { nominalValue: 10000 } },
        // Class-AB 2-diode bias stack: +12V(col 31)->Rb1(1k)->BN(col 35)->D1->Vdrv(col 39)->D2->BP(col 43)->Rb2(1k)->-12V(col 47)
        { catalogId: 'res-family-metal-025w', designator: 'Rb1', pin1Hole: 'H31', pin2Hole: 'H35', params15Override: { nominalValue: 1000 } },
        { catalogId: 'diode-1n4148', designator: 'D1', pin1Hole: 'D35', pin2Hole: 'D39' },
        { catalogId: 'diode-1n4148', designator: 'D2', pin1Hole: 'C39', pin2Hole: 'C43' },
        { catalogId: 'res-family-metal-025w', designator: 'Rb2', pin1Hole: 'H43', pin2Hole: 'H47', params15Override: { nominalValue: 1000 } },
        // Complementary Push-Pull Output Pair: Q1 NPN (E=E49, B=E50, C=E51), Q2 PNP (E=E54, B=E55, C=E56)
        { catalogId: 'bjt-bc547b', designator: 'Q1', anchorHole: 'E50' },
        { catalogId: 'bjt-bc557b', designator: 'Q2', anchorHole: 'E55' },
        // 220 Ohm Speaker-Equivalent Load: OUT(col 58) -> GND(col 62)
        { catalogId: 'res-family-metal-025w', designator: 'RL', pin1Hole: 'H58', pin2Hole: 'H62', params15Override: { nominalValue: 220 } },
      ],
      wires: [
        // AC -> 1IN+
        { fromHole: 'C10', toHole: 'C20', color: 'yellow' },
        // Rg GND & Rf global feedback
        { fromHole: 'A13', toHole: 'B-13', color: 'black' },
        { fromHole: 'C19', toHole: 'G23', color: 'green' },
        { fromHole: 'G29', toHole: 'G58', color: 'green' },
        // TL072 rails & unused B buffer
        { fromHole: 'J18', toHole: 'T+18', color: 'red' },
        { fromHole: 'A21', toHole: 'T-21', color: 'blue' },
        { fromHole: 'J21', toHole: 'B-23', color: 'black' },
        { fromHole: 'G20', toHole: 'G19', color: 'grey' },
        // TL072 1OUT -> Vdrv (col 39)
        { fromHole: 'B18', toHole: 'B39', color: 'orange' },
        // Bias stack rails & base bridges
        { fromHole: 'T+31', toHole: 'J31', color: 'red' },
        { fromHole: 'F35', toHole: 'E35', color: 'purple' },
        { fromHole: 'B35', toHole: 'B50', color: 'purple' }, // BN -> Q1 Base
        { fromHole: 'F43', toHole: 'E43', color: 'blue' },
        { fromHole: 'A43', toHole: 'A55', color: 'blue' }, // BP -> Q2 Base
        { fromHole: 'J47', toHole: 'T-47', color: 'blue' }, // Rb2 -> -12V
        // Q1/Q2 collectors & shared emitter output node (col 58)
        { fromHole: 'A51', toHole: 'T+44', color: 'red' }, // Q1 Collector -> +12V
        { fromHole: 'A56', toHole: 'T-49', color: 'blue' }, // Q2 Collector -> -12V
        { fromHole: 'C49', toHole: 'C54', color: 'green' }, // Q1 E -> Q2 E
        { fromHole: 'D54', toHole: 'D58', color: 'green' }, // Emitters -> OUT col 58
        { fromHole: 'E58', toHole: 'F58', color: 'green' }, // OUT across trench to RL
        { fromHole: 'J62', toHole: 'B-50', color: 'black' }, // RL -> GND
      ],
    }),
    verify: (ctx) =>
      buildLabEvaluationResult('ana-10-ultra-class-ab-push-pull-amp', [
        checkBomCriterion(ctx, ANALOG_EXTRA_LABS[9].bom),
        checkSafetyCriterion(ctx),
        checkSourceCriterion(ctx, 'both'),
        checkRigolCh1Criterion(ctx, {
          id: 'ana10-classab',
          labelFa: 'موج خروجی پرقدرت کلاس AB روی بار ۲۲۰ اهم (RIGOL CH1)',
          labelEn: 'Class-AB Push-Pull Output into 220 Ω on RIGOL CH1',
          minVpp: 9.8,
          maxVpp: 12.6,
          minFreqHz: 850,
          maxFreqHz: 1150,
          targetText: '11.3 Vpp @ 1 kHz (Gain +2×, 220 Ω load)',
        }),
      ]),
  },
];

export function buildAnalogTrackLabs(coreLabs: readonly LabDefinition[]): readonly LabDefinition[] {
  return [...coreLabs.filter((l) => l.subTrack === 'analog'), ...ANALOG_EXTRA_LABS];
}
