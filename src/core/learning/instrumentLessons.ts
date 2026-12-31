/**
 * CircuitLoft — 4 Interactive Bench Instrument 3D Walkthrough Tutorials
 *
 * Every single `spotlightNodes` name is verified verbatim against
 * `public/models/asset-manifest.json` (v2.0.0) so @engine3d can cast glowing
 * 3D spotlight rings onto exact knobs, buttons, BNC jacks, terminals & screens.
 */

import type { ElectronicsSubTrackId } from '../subtracks';
import type { InstrumentTutorial, InstrumentTutorialId } from './types';

export const INSTRUMENT_TUTORIAL_SUBTRACKS: Readonly<
  Record<InstrumentTutorialId, readonly ElectronicsSubTrackId[]>
> = {
  rigol: ['analog', 'telecom', 'power', 'digital', 'embedded', 'bioelectronics'],
  psu: ['analog', 'telecom', 'power', 'digital', 'embedded', 'bioelectronics'],
  'ac-source': ['analog', 'telecom', 'power'],
  multimeter: ['analog', 'telecom', 'power', 'digital', 'embedded', 'bioelectronics'],
};

type RawInstrumentTutorial = Omit<InstrumentTutorial, 'subTracks'>;

const RAW_INSTRUMENT_TUTORIALS: RawInstrumentTutorial[] = [
  // =========================================================================
  // 1. RIGOL DS1054Z 4CH DIGITAL OSCILLOSCOPE (6 STEPS)
  // =========================================================================
  {
    id: 'rigol',
    catalogId: 'inst-rigol-ds1054z',
    glbPath: '/models/rigol_ds1054z.glb',
    accentHex: '#facc15',
    titleFa: 'اسیلوسکوپ دیجیتال RIGOL DS1054Z',
    titleEn: 'RIGOL DS1054Z 4CH Oscilloscope',
    subtitleFa: 'آموزش ۶ مرحله‌ای پراب کالیبراسیون، محورهای عمودی/افقی، تریگر و اندازه‌گیری خودکار',
    subtitleEn: '6-step guided tour: CAL probe, vertical/horizontal scales, trigger, MEASURE & screen zoom',
    steps: [
      {
        id: 'rigol-power-cal',
        titleFa: 'روشن کردن و تست پراب با خروجی کالیبراسیون 1 kHz',
        titleEn: 'Power On & 1 kHz CAL Lug Probe Check',
        bodyFa:
          'ابتدا با کلید پاور (پایین سمت چپ) اسیلوسکوپ را روشن کنید. پیش از اندازه‌گیری مدار، پراب BNC کانال ۱ را به قلاب کالیبراسیون 1 kHz / 3 Vpp وصل می‌کنیم تا از سلامت پراب و نمایش موج مربعی دقیق مطمئن شویم.',
        bodyEn:
          'Start by turning on the scope with the lower-left Power button. Before probing a live circuit, clip the CH1 BNC probe onto the front 1 kHz / 3 Vpp CAL lug to verify crisp square-wave compensation.',
        tipFa: 'روی میز کار با کلیک روی دکمه CAL در پنل RIGOL می‌توانید در ۱ ثانیه موج مرجع ۳ ولت ۱ کیلوهرتز را ببینید.',
        tipEn: 'On the workbench, click the CAL button in the RIGOL HUD to attach CH1 to the 1 kHz / 3 Vpp reference lug instantly.',
        spotlightNodes: ['Btn_Power', 'BNC_CH1', 'Scope_CAL_Hook_0'],
        cameraLocalPos: [0.02, 0.11, 0.36],
        cameraLocalTarget: [0.0, 0.085, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 1.0,
            offsetDivs: 0,
            timeScaleUs: 500,
            trigLevel: 1.5,
            trigMode: 'AUTO',
            showMeasure: false,
            showCursor: false,
            calLugActive: true,
            signalKind: 'cal-1khz',
            selectedMeasurements: ['vpp', 'freq', 'duty'],
          },
        },
      },
      {
        id: 'rigol-vertical',
        titleFa: 'تنظیم محور عمودی (V/div) و موقعیت کانال',
        titleEn: 'Vertical Scale (V/div) & Channel Position',
        bodyFa:
          'ولوم Vertical Scale میزان ولتاژ هر خانه عمودی (مثلاً ۱ ولت بر خانه در پله‌های ۱-۲-۵) را تنظیم می‌کند تا ارتفاع موج حدود ۴ تا ۶ خانه صفحه را پر کند. ولوم Vertical Position موج را بالا و پایین می‌برد.',
        bodyEn:
          'Vertical Scale adjusts volts per vertical grid division in 1-2-5 steps so your waveform fills ~4–6 vertical divisions cleanly. Vertical Position shifts the trace baseline up or down.',
        tipFa: 'اسکرول موس روی هر ولوم RIGOL آن را با پله مهندسی ۱-۲-۵ می‌چرخاند و دابل‌کلیک عدد دقیق می‌گیرد!',
        tipEn: 'Scroll your mouse wheel over any RIGOL knob for 1-2-5 detents, or double-click to type an exact value!',
        spotlightNodes: ['Btn_CH1', 'Knob_Vertical_Scale', 'Knob_Vertical_Position'],
        cameraLocalPos: [0.075, 0.115, 0.25],
        cameraLocalTarget: [0.055, 0.095, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 0.5,
            offsetDivs: -1.5,
            timeScaleUs: 500,
            trigLevel: 1.5,
            trigMode: 'AUTO',
            showMeasure: false,
            showCursor: false,
            calLugActive: true,
            signalKind: 'cal-1khz',
            selectedMeasurements: ['vpp', 'vmax', 'vmin'],
          },
        },
      },
      {
        id: 'rigol-horizontal',
        titleFa: 'تنظیم محور افقی زمان (Time/div)',
        titleEn: 'Horizontal Timebase (Time/div)',
        bodyFa:
          'ولوم Horizontal Scale مدت‌زمان هر خانه افقی (از نانوثانیه تا ثانیه) را کنترل می‌کند. برای موج ۱ کیلوهرتز (دوره تناوب ۱ میلی‌ثانیه)، انتخاب 200 µs/div حدود ۲.۴ سیکل کامل و خوانا نمایش می‌دهد.',
        bodyEn:
          'Horizontal Scale sets the time per division across the 12 horizontal columns. For a 1 kHz signal (1 ms period), 200 µs/div cleanly frames ~2.4 full cycles across the screen.',
        tipFa: 'اگر موج بیش از حد فشرده شد Time/div را کوچک‌تر کنید؛ اگر فقط یک خط صاف دیدید Time/div را بزرگ‌تر کنید.',
        tipEn: 'If the trace looks packed solid, zoom Time/div faster; if you only see a slow slope, slow Time/div down.',
        spotlightNodes: ['Knob_Horizontal_Scale', 'Knob_Horizontal_Position'],
        cameraLocalPos: [0.105, 0.11, 0.24],
        cameraLocalTarget: [0.095, 0.09, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 1.0,
            offsetDivs: -1.0,
            timeScaleUs: 200,
            trigLevel: 1.5,
            trigMode: 'AUTO',
            showMeasure: false,
            showCursor: false,
            calLugActive: true,
            signalKind: 'cal-1khz',
            selectedMeasurements: ['freq', 'period'],
          },
        },
      },
      {
        id: 'rigol-trigger',
        titleFa: 'پایدارسازی موج با تریگر و کلیدهای AUTO / RUN / SINGLE',
        titleEn: 'Stabilizing Waves: Trigger Level & AUTO/RUN/SINGLE',
        bodyFa:
          'تریگر (Trigger) نقطه شروع رسم موج را روی یک سطح ولتاژ ثابت قفل می‌کند تا موج روی صفحه نلغزد! دکمه AUTO سریع‌ترین تنظیم خودکار است، RUN/STOP تصویر را فریز می‌کند و SINGLE یک رویداد گذرا را شکار می‌کند.',
        bodyEn:
          'The Trigger locks every sweep to the exact same voltage crossing so your waveform stands rock-steady. AUTO auto-scales immediately, RUN/STOP freezes the trace, and SINGLE arms a one-shot capture.',
        tipFa: 'همیشه سطح Trigger Level را وسط دامنه موج قرار دهید تا قفل پایدار و بدون پرش داشته باشید.',
        tipEn: 'Keep Trigger Level right near the midpoint of your waveform amplitude for rock-solid edge lock.',
        spotlightNodes: ['Knob_Trigger_Level', 'Btn_Auto', 'Btn_RunStop', 'Btn_Single'],
        cameraLocalPos: [0.11, 0.14, 0.26],
        cameraLocalTarget: [0.095, 0.125, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 1.0,
            offsetDivs: 0,
            timeScaleUs: 250,
            trigLevel: 1.5,
            trigMode: 'NORMAL',
            showMeasure: false,
            showCursor: false,
            calLugActive: true,
            signalKind: 'sine-1khz',
            selectedMeasurements: ['vpp', 'freq'],
          },
        },
      },
      {
        id: 'rigol-measure',
        titleFa: 'نوار اندازه‌گیری خودکار (MEASURE) با ۱۰ کمیت مهندسی',
        titleEn: 'Configurable Auto-MEASURE Readout Bar',
        bodyFa:
          'با فعال‌سازی دکمه Measure، اسیلوسکوپ به صورت زنده تا ۵ کمیت هم‌زمان (از بین Vpp، Vmax، Vmin، Vavg، Vrms، Vamp، Freq، Period، Duty+ و Rise Time) را روی نمایشگر محاسبه و نمایش می‌دهد.',
        bodyEn:
          'Pressing Measure enables live digital readouts directly on screen—pick up to 5 simultaneous metrics from Vpp, Vmax, Vmin, Vavg, Vrms, Vamp, Freq, Period, Duty+, and Rise Time.',
        tipFa: 'در آزمایش‌های یکسوساز و فیلتر، فعال کردن هم‌زمان Vmax، Vmin و Vavg تحلیل ریپل را بسیار آسان می‌کند.',
        tipEn: 'In rectifier & filter labs, display Vmax, Vmin, and Vavg together to read DC level and ripple at a glance.',
        spotlightNodes: ['Btn_Measure', 'Btn_Cursor', 'Screen_Display'],
        cameraLocalPos: [0.0, 0.115, 0.3],
        cameraLocalTarget: [-0.02, 0.105, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 1.0,
            offsetDivs: -1.0,
            timeScaleUs: 250,
            trigLevel: 1.5,
            trigMode: 'AUTO',
            showMeasure: true,
            showCursor: true,
            calLugActive: true,
            signalKind: 'cal-1khz',
            selectedMeasurements: ['vpp', 'vmax', 'freq', 'duty', 'rise'],
          },
        },
      },
      {
        id: 'rigol-screen-zoom',
        titleFa: 'زوم تمام‌صفحه نمایشگر و تمرین آزاد روی میز کار',
        titleEn: 'Dedicated Screen Zoom & Live Bench Practice',
        bodyFa:
          'روی میز کار، هنگام فوکوس روی RIGOL می‌توانید بین «نمای پنل جلو» و «نمای صفحه‌نمایش» سوئیچ کنید تا شبکه موج و اعداد اندازه‌گیری با حداکثر وضوح تمام صفحه را پر کنند.',
        bodyEn:
          'Back on the workbench, toggle between Front Panel and Screen View while focused on the RIGOL to fill your viewport with ultra-crisp waveform grids and live telemetry.',
        tipFa: 'آماده‌اید؟ دکمه «تمرین آزاد روی میز کار» را بزنید و موج مدار واقعی خودتان را بسنجید!',
        tipEn: 'Ready? Click Practice on Workbench to probe your real breadboard circuits live!',
        spotlightNodes: ['Screen_Display'],
        cameraLocalPos: [-0.06, 0.105, 0.22],
        cameraLocalTarget: [-0.06, 0.101, 0.0],
        demoPreset: {
          rigol: {
            power: true,
            running: true,
            vScale: 1.0,
            offsetDivs: 0,
            timeScaleUs: 250,
            trigLevel: 0,
            trigMode: 'AUTO',
            showMeasure: true,
            showCursor: false,
            calLugActive: false,
            signalKind: 'sine-1khz',
            selectedMeasurements: ['vpp', 'vrms', 'freq', 'vmax', 'vmin'],
          },
        },
      },
    ],
  },

  // =========================================================================
  // 2. MATRIX MPS-3005H-3 TRIPLE DC POWER SUPPLY (5 STEPS)
  // =========================================================================
  {
    id: 'psu',
    catalogId: 'inst-matrix-psu',
    glbPath: '/models/matrix_mps3005h3.glb',
    accentHex: '#ef4444',
    titleFa: 'منبع تغذیه DC — MATRIX MPS-3005H-3',
    titleEn: 'MATRIX MPS-3005H-3 Triple DC PSU',
    subtitleFa: 'تنظیم ولتاژ و سقف جریان، حالت‌های CV / CC، شبیه‌سازی زنده اتصال کوتاه و تغذیه دوگانه ±12V',
    subtitleEn: '5-step guide: V_set & I_lim, CH1/CH2 banana posts, CV mode, live CC/SHORT collapse & lab safety',
    steps: [
      {
        id: 'psu-set-vi',
        titleFa: 'تنظیم ولتاژ (V_set) و محدودیت جریان (I_lim)',
        titleEn: 'Setting Target Voltage (V_set) & Current Limit (I_lim)',
        bodyFa:
          'همیشه پیش از وصل خروجی، با ولوم Voltage ولتاژ مطلوب (مثلاً ۵.۰ ولت) و با ولوم Current سقف ایمن جریان (مثلاً ۰.۵۰ آمپر) را تنظیم کنید تا در صورت اشتباه در سیم‌کشی، مدار نسوزد.',
        bodyEn:
          'Before enabling output, dial in your target Voltage (e.g., 5.0 V) and a protective Current Limit (e.g., 0.50 A) with the CH1 knobs so accidental wiring mistakes cannot destroy your components.',
        tipFa: 'برای مدارهای LED و آی‌سی‌های پایه، سقف جریان 0.2 A تا 0.5 A بهترین حاشیه ایمنی را ایجاد می‌کند.',
        tipEn: 'For LEDs and DIP-8 ICs, a 0.2–0.5 A current limit provides ideal short-circuit safety.',
        spotlightNodes: ['Knob_CH1_Voltage', 'Knob_CH1_Voltage_Fine', 'Knob_CH1_Current', 'LED_Display'],
        cameraLocalPos: [-0.04, 0.11, 0.3],
        cameraLocalTarget: [-0.04, 0.095, 0.0],
        demoPreset: {
          psu: {
            power: true,
            outputEnabled: false,
            ch1V: 5.0,
            ch1ILim: 0.5,
            ch1ActualV: 0,
            ch1ActualA: 0,
            ch1Mode: 'OFF',
            ch2V: 12.0,
            ch2ActualV: 0,
            ch2ActualA: 0,
            ch2Mode: 'OFF',
            shortActive: false,
          },
        },
      },
      {
        id: 'psu-posts-output',
        titleFa: 'ترمینال‌های CH1 / CH2 و کلید خروجی Output',
        titleEn: 'CH1 / CH2 Banana Posts & Output Enable',
        bodyFa:
          'ترمینال قرمز (+) ولتاژ مثبت و ترمینال مشکی (−) مرجع زمین است. با اتصال CH1− به CH2+ می‌توانید تغذیه دوگانه متقارن +12 V / GND / −12 V برای آپ‌امپ‌های LM741 و TL081 بسازید.',
        bodyEn:
          'Red (+) supplies positive voltage and Black (−) is the return. Linking CH1− to CH2+ creates a true split dual rail (+12 V / GND / −12 V) required by LM741 and TL081 op-amps.',
        tipFa: 'کلید Output هر دو کانال را هم‌زمان و ایمن بدون جرقه وصل یا قطع می‌کند.',
        tipEn: 'Use the Output button to energize or de-energize the bench cleanly before rearranging breadboard wires.',
        spotlightNodes: ['Post_CH1_Pos_Shroud', 'Post_CH1_Neg_Shroud', 'Post_CH2_Pos_Shroud', 'Post_CH2_Neg_Shroud', 'Btn_Output1'],
        cameraLocalPos: [0.0, 0.075, 0.32],
        cameraLocalTarget: [0.0, 0.05, 0.0],
        demoPreset: {
          psu: {
            power: true,
            outputEnabled: true,
            ch1V: 12.0,
            ch1ILim: 0.5,
            ch1ActualV: 12.0,
            ch1ActualA: 0.012,
            ch1Mode: 'CV',
            ch2V: 12.0,
            ch2ActualV: 12.0,
            ch2ActualA: 0.012,
            ch2Mode: 'CV',
            shortActive: false,
          },
        },
      },
      {
        id: 'psu-cv-mode',
        titleFa: 'عملکرد عادی در حالت ولتاژ ثابت (CV — Constant Voltage)',
        titleEn: 'Normal Operation in Constant Voltage (CV) Mode',
        bodyFa:
          'تا زمانی که جریان مصرفی بار از I_lim کمتر باشد، چراغ سبز CV روشن است و منبع ولتاژ دقیق تنظیم‌شده (مثلاً 5.00 V) را ثابت نگه می‌دارد و جریان واقعی بار (مثلاً 0.015 A) را نشان می‌دهد.',
        bodyEn:
          'As long as load demand stays below I_lim, the green CV indicator glows, holding output voltage steady at your setpoint (5.00 V) while displaying real-time load current (0.015 A).',
        tipFa: 'عدد جریان روی نمایشگر منبع تغذیه مانند یک آمپرمتر زنده عمل می‌کند و فوراً سلامت مدار را لو می‌دهد.',
        tipEn: 'Watch the live current readout as a built-in ammeter—unexpected current spikes reveal wiring faults immediately.',
        spotlightNodes: ['LED_CH1_CV', 'LED_Display'],
        cameraLocalPos: [0.0, 0.13, 0.35],
        cameraLocalTarget: [-0.01, 0.12, 0.0],
        demoPreset: {
          psu: {
            power: true,
            outputEnabled: true,
            ch1V: 5.0,
            ch1ILim: 0.5,
            ch1ActualV: 5.0,
            ch1ActualA: 0.015,
            ch1Mode: 'CV',
            ch2V: 12.0,
            ch2ActualV: 12.0,
            ch2ActualA: 0.0,
            ch2Mode: 'CV',
            shortActive: false,
          },
        },
      },
      {
        id: 'psu-cc-short',
        titleFa: 'حفاظت اتصال کوتاه (CC / SHORT! Collapse)',
        titleEn: 'Live Short-Circuit Protection (CC / SHORT! Collapse)',
        bodyFa:
          'اگر سیم قرمز و مشکی مستقیماً به هم متصل شوند، منبع فوراً وارد حالت جریان ثابت (CC / SHORT!) شده، چراغ قرمز روشن می‌شود، جریان در I_lim (مثلاً 1.00 A) قفل شده و ولتاژ برای حفاظت به ≈ 0.02 V سقوط می‌کند!',
        bodyEn:
          'If + and − are shorted together, the PSU instantly enters red CC / SHORT! protection: current clamps at I_lim (1.00 A) while voltage collapses down to ~0.02 V to prevent catastrophic damage!',
        tipFa: 'در صورت دیدن هشدار SHORT!، فوراً خروجی را OFF کنید و مسیر اتصال کوتاه روی بردبورد را برطرف نمایید.',
        tipEn: 'Whenever SHORT! flashes, turn Output OFF immediately and inspect your breadboard rails before re-enabling.',
        spotlightNodes: ['LED_CH1_CC', 'LED_Display'],
        cameraLocalPos: [0.0, 0.13, 0.36],
        cameraLocalTarget: [-0.01, 0.12, 0.0],
        demoPreset: {
          psu: {
            power: true,
            outputEnabled: true,
            ch1V: 12.0,
            ch1ILim: 1.0,
            ch1ActualV: 0.02,
            ch1ActualA: 1.0,
            ch1Mode: 'SHORT',
            ch2V: 12.0,
            ch2ActualV: 12.0,
            ch2ActualA: 0.0,
            ch2Mode: 'CV',
            shortActive: true,
          },
        },
      },
      {
        id: 'psu-safety',
        titleFa: 'قوانین طلایی روشن کردن مدار روی میز آزمایشگاه',
        titleEn: 'Golden Lab Power-Up Rules',
        bodyFa:
          '۱) سیم‌کشی را همیشه در حالت Output OFF انجام دهید. ۲) قطبیت خازن الکترولیتی و LED را چک کنید. ۳) ابتدا با I_lim پایین روشن کنید و دما را با دوربین حرارتی FLIR بررسی نمایید.',
        bodyEn:
          '1) Wire your breadboard with Output OFF. 2) Double-check electrolytic cap and LED polarity. 3) Power up with conservative I_lim and inspect component temperatures with FLIR view.',
        tipFa: 'آماده آزمایش هستید؟ به میز کار برگردید و مدار خودتان را ایمن تغذیه کنید!',
        tipEn: 'Ready to power up safely? Jump back to the Workbench and test your live circuit!',
        spotlightNodes: ['Btn_Power', 'Btn_Output1', 'Post_GND_Shroud'],
        cameraLocalPos: [0.0, 0.1, 0.34],
        cameraLocalTarget: [0.0, 0.085, 0.0],
        demoPreset: {
          psu: {
            power: true,
            outputEnabled: true,
            ch1V: 9.0,
            ch1ILim: 0.3,
            ch1ActualV: 9.0,
            ch1ActualA: 0.024,
            ch1Mode: 'CV',
            ch2V: 9.0,
            ch2ActualV: 9.0,
            ch2ActualA: 0.0,
            ch2Mode: 'CV',
            shortActive: false,
          },
        },
      },
    ],
  },

  // =========================================================================
  // 3. APS-500X PROGRAMMABLE AC POWER SOURCE (4 STEPS)
  // =========================================================================
  {
    id: 'ac-source',
    catalogId: 'inst-aps-500x',
    glbPath: '/models/aps_500x.glb',
    accentHex: '#38bdf8',
    titleFa: 'منبع توان متناوب — APS-500X AC Source',
    titleEn: 'APS-500X Programmable AC Source',
    subtitleFa: 'درک ولتاژ مؤثر Vrms و پیک Vpp، انتخاب فرکانس و شکل‌موج، ترمینال L/N و حفاظت OCP',
    subtitleEn: '4-step guide: Vrms vs Vpp math, frequency & waveforms, L/N terminals & OCP protection',
    steps: [
      {
        id: 'ac-vrms-vpp',
        titleFa: 'تفاوت ولتاژ مؤثر (Vrms) و ولتاژ پیک تا پیک (Vpp)',
        titleEn: 'Understanding Vrms vs Peak-to-Peak (Vpp)',
        bodyFa:
          'منبع APS-500X ولتاژ را بر حسب Vrms (مؤثر) نمایش می‌دهد. برای موج سینوسی: V_peak = Vrms × √2 و Vpp = 2√2 × Vrms ≈ 2.83 × Vrms. مثلاً 5.0 Vrms روی اسیلوسکوپ حدود 14.14 Vpp دیده می‌شود!',
        bodyEn:
          'The APS-500X sets amplitude in True RMS (Vrms). For a sine wave, V_peak = √2·Vrms and Vpp = 2√2·Vrms ≈ 2.83·Vrms—so setting 5.0 Vrms appears as ~14.14 Vpp on your RIGOL oscilloscope!',
        tipFa: 'هنگام آزمایش فیلترها و یکسوسازها، همیشه ضرب √2 را برای محاسبه قله ولتاژ دیود و خازن در نظر بگیرید.',
        tipEn: 'Always multiply Vrms by 1.414 when sizing rectifier capacitor voltage ratings!',
        spotlightNodes: ['Screen_Display', 'Knob_AC_Vrms', 'Btn_Fine'],
        cameraLocalPos: [0.0, 0.13, 0.3],
        cameraLocalTarget: [-0.01, 0.125, 0.0],
        demoPreset: {
          ac: {
            power: true,
            outputEnabled: true,
            vrms: 5.0,
            freqHz: 1000,
            waveform: 'sine',
            actualVrms: 5.0,
            actualIrms: 0.005,
            ocpShort: false,
          },
        },
      },
      {
        id: 'ac-freq-wave',
        titleFa: 'تنظیم فرکانس (Hz) و شکل موج (Sine / Square / Triangle)',
        titleEn: 'Frequency (Hz) & Waveform Selection',
        bodyFa:
          'با ولوم اختصاصی FREQ، دکمه‌های تغییر دهه (÷10 و ×10) و کلید FINE می‌توانید فرکانس را از ۱۰ هرتز تا ۱۰ مگاهرتز تنظیم کنید و با بانک ۳ دکمه شکل موج، خروجی سینوسی، مربعی یا مثلثی را مستقیماً انتخاب نمایید.',
        bodyEn:
          'Use the dedicated FREQ knob, ÷10 / ×10 decade range buttons, and FINE toggle to sweep smoothly from 10 Hz to 10 MHz, and select Sine, Square, or Triangle excitation directly on the 3-button waveform bank.',
        tipFa: 'برای مشاهده رفتار فرکانس قطع فیلتر RC، فرکانس را از 200 Hz تا 5000 Hz تغییر دهید و افت دامنه را روی RIGOL ببینید.',
        tipEn: 'Sweep frequency across f_c on an RC filter while watching RIGOL Vpp drop by −3 dB at cutoff!',
        spotlightNodes: ['Knob_AC_Freq', 'Btn_Range_Down', 'Btn_Range_Up', 'Btn_Wave_Sine', 'Btn_Wave_Square', 'Btn_Wave_Triangle'],
        cameraLocalPos: [0.06, 0.125, 0.27],
        cameraLocalTarget: [0.045, 0.115, 0.0],
        demoPreset: {
          ac: {
            power: true,
            outputEnabled: true,
            vrms: 6.0,
            freqHz: 2000,
            waveform: 'triangle',
            actualVrms: 6.0,
            actualIrms: 0.006,
            ocpShort: false,
          },
        },
      },
      {
        id: 'ac-terminals-ocp',
        titleFa: 'ترمینال‌های فاز (L)، نول (N) و حفاظت اضافه‌جریان OCP',
        titleEn: 'Line (L), Neutral (N) Terminals & OCP Protection',
        bodyFa:
          'خروجی AC از ترمینال قرمز فاز (L) و آبی نول (N) به بردبورد متصل می‌شود. اگر اتصال کوتاه رخ دهد، چراغ قرمز OCP روشن شده و سیستم حفاظتی بلافاصله خروجی را محدود می‌کند.',
        bodyEn:
          'Connect Red Line (L) and Blue Neutral (N) leads to your breadboard input. Under an accidental short circuit, the red OCP fault LED trips and clamps output current immediately.',
        tipFa: 'در مدارهایی که هم‌زمان منبع DC و AC دارند (مثل تقویت‌کننده)، نول AC را به زمین مشترک (GND) متصل کنید.',
        tipEn: 'In dual DC+AC amplifier circuits, tie AC Neutral (N) to your breadboard common GND rail.',
        spotlightNodes: ['Post_L_Red_Shroud', 'Post_N_Blue_Shroud', 'LED_OCP'],
        cameraLocalPos: [-0.03, 0.065, 0.29],
        cameraLocalTarget: [-0.03, 0.045, 0.0],
        demoPreset: {
          ac: {
            power: true,
            outputEnabled: true,
            vrms: 12.0,
            freqHz: 50,
            waveform: 'sine',
            actualVrms: 0.05,
            actualIrms: 2.0,
            ocpShort: true,
          },
        },
      },
      {
        id: 'ac-practice',
        titleFa: 'روشن کردن خروجی AC و تست مدارهای متناوب',
        titleEn: 'Enabling AC Output for Live Experiments',
        bodyFa:
          'پس از اطمینان از سیم‌کشی و تنظیم Vrms مناسب، دکمه سبز AC Output را بزنید تا موج متناوب زنده به مدار تزریق شود و هم‌زمان پاسخ آن را روی اسیلوسکوپ RIGOL تحلیل کنید.',
        bodyEn:
          'Once your voltage and frequency are verified, press AC Output to energize the circuit and observe real-time phase shift, rectification, or resonance on the RIGOL scope.',
        tipFa: 'برای آزمایش‌های یکسوساز و ترانسفورماتور، ۱۰۰ هرتز یا ۱ کیلوهرتز را انتخاب کنید تا چند سیکل کامل به نرمی نمایش داده شوند.',
        tipEn: 'Try Lab #06 (RC Low-Pass) or Lab #08 (Half-Wave Rectifier) on the workbench next!',
        spotlightNodes: ['Btn_AC_Output', 'Screen_Display'],
        cameraLocalPos: [0.0, 0.115, 0.34],
        cameraLocalTarget: [0.0, 0.105, 0.0],
        demoPreset: {
          ac: {
            power: true,
            outputEnabled: true,
            vrms: 12.0,
            freqHz: 100,
            waveform: 'sine',
            actualVrms: 12.0,
            actualIrms: 0.018,
            ocpShort: false,
          },
        },
      },
    ],
  },

  // =========================================================================
  // 4. ROLLS MU118 TRUE-RMS DIGITAL MULTIMETER (4 STEPS)
  // =========================================================================
  {
    id: 'multimeter',
    catalogId: 'inst-rolls-mu118',
    glbPath: '/models/rolls_mu118.glb',
    accentHex: '#22c55e',
    titleFa: 'مولتی‌متر دیجیتال — ROLLS MU118 DMM',
    titleEn: 'ROLLS MU118 True-RMS Multimeter',
    subtitleFa: 'سلکتور چرخشی DCV / ACV / Ω / بوق اتصال، جک‌های VΩ و COM و قواعد اندازه‌گیری دقیق',
    subtitleEn: '4-step guide: rotary selector dial, Red/COM jacks, parallel voltage vs unpowered Ω rules & HOLD',
    steps: [
      {
        id: 'dmm-dial',
        titleFa: 'سلکتور چرخشی انتخاب حالت (DCV / ACV / Ω / CONT)',
        titleEn: 'Rotary Function Dial (DCV / ACV / Ω / CONT)',
        bodyFa:
          'با چرخش سلکتور مرکزی می‌توانید یکی از ۴ مد اصلی را انتخاب کنید: DCV برای ولتاژ مستقیم، ACV برای ولتاژ مؤثر متناوب، OHM برای اندازه‌گیری مقاومت، و CONT برای تست بوق پیوستگی سیم‌ها و بردبورد.',
        bodyEn:
          'Turn the central rotary dial to select DC Voltage (DCV), True-RMS AC Voltage (ACV), Resistance (Ω), or Continuity Beep (CONT) for checking breadboard strips and wires.',
        tipFa: 'روی میز کار می‌توانید مستقیماً روی سلکتور سه‌بعدی یا دکمه‌های کارت MU118 کلیک کنید تا مد تغییر کند.',
        tipEn: 'On the workbench, switch modes directly via the DMM mini-HUD or 3D rotary selector.',
        spotlightNodes: ['Dial_Rotor_Disc', 'LCD_Display'],
        cameraLocalPos: [0.0, 0.075, 0.22],
        cameraLocalTarget: [0.0, 0.07, 0.0],
        demoPreset: {
          dmm: {
            power: true,
            mode: 'DCV',
            hold: false,
            liveFormatted: '5.002 V',
            overload: false,
            continuityBeep: false,
          },
        },
      },
      {
        id: 'dmm-jacks',
        titleFa: 'جک‌های ورودی پراب قرمز (VΩ) و مشکی مشترک (COM)',
        titleEn: 'Red (VΩ) & Black Common (COM) Probe Jacks',
        bodyFa:
          'پراب مشکی همیشه به جک COM (مرجع منفی / زمین) و پراب قرمز برای اندازه‌گیری ولتاژ، مقاومت و پیوستگی به جک VΩ متصل می‌شود. امپدانس ورودی 10 MΩ مانع بارگذاری روی مدار می‌شود.',
        bodyEn:
          'Black always plugs into COM (reference/ground) and Red plugs into VΩ for voltage, resistance, and continuity checks. Its 10 MΩ input impedance avoids loading delicate circuits.',
        tipFa: 'اگر پراب قرمز و مشکی را برعکس روی باتری بگذارید، عدد منفی (−5.00 V) نمایش داده می‌شود و هیچ خطری ندارد!',
        tipEn: 'Reversing Red and Black leads on a DC source simply shows a minus sign (−5.00 V)—completely harmless.',
        spotlightNodes: ['Jack_VOhm_MetalSleeve', 'Jack_COM_MetalSleeve'],
        cameraLocalPos: [0.01, 0.035, 0.16],
        cameraLocalTarget: [0.01, 0.02, 0.0],
        demoPreset: {
          dmm: {
            power: true,
            mode: 'ACV',
            hold: false,
            liveFormatted: '12.00 V~',
            overload: false,
            continuityBeep: false,
          },
        },
      },
      {
        id: 'dmm-rules',
        titleFa: 'قانون طلایی: ولتاژ موازی با برق روشن / اهم با برق خاموش!',
        titleEn: 'Parallel Voltage (Powered) vs Resistance (Unpowered!)',
        bodyFa:
          'ولتاژ همیشه به صورت موازی دو سر قطعه و هنگام روشن بودن منبع تغذیه اندازه گرفته می‌شود. اما برای اندازه‌گیری مقاومت (Ω) و بوق پیوستگی (CONT)، منبع تغذیه باید خاموش باشد تا جریان مدار عدد اهم را خراب نکند!',
        bodyEn:
          'Always measure Voltage in PARALLEL while the circuit is energized. Always turn power OFF before measuring Resistance (Ω) or Continuity so external voltage does not corrupt the ohmmeter!',
        tipFa: 'در حالت CONT اگر مقاومت دو نقطه کمتر از ۵۰ اهم باشد، بوق ممتد پیوستگی به صدا درمی‌آید.',
        tipEn: 'In CONT mode, any path below ~50 Ω triggers an audible continuity beep—ideal for tracing breadboard rails!',
        spotlightNodes: ['LCD_Display', 'Dial_Rotor_Disc'],
        cameraLocalPos: [0.0, 0.095, 0.19],
        cameraLocalTarget: [0.0, 0.09, 0.0],
        demoPreset: {
          dmm: {
            power: true,
            mode: 'OHM',
            hold: false,
            liveFormatted: '1.002 kΩ',
            overload: false,
            continuityBeep: false,
          },
        },
      },
      {
        id: 'dmm-hold-backlight',
        titleFa: 'دکمه تثبیت عدد (HOLD) و نور پس‌زمینه LCD',
        titleEn: 'Data HOLD & LCD Backlight Controls',
        bodyFa:
          'هنگامی که هر دو دست شما درگیر نگه داشتن پراب‌ها روی نقاط حساس بردبورد است، دکمه زرد HOLD عدد لحظه‌ای را روی صفحه قفل می‌کند تا بعداً با خیال راحت آن را یادداشت کنید.',
        bodyEn:
          'When probing tight breadboard nodes, press the yellow HOLD button to freeze the live reading on the backlit LCD so you can record measurements comfortably.',
        tipFa: 'بسیار عالی! حالا به میز کار برگردید و ولتاژ مقسم ولتاژ آزمایش ۳ را با MU118 اندازه بگیرید.',
        tipEn: 'Awesome! Return to the Workbench and test your voltage divider or Zener regulator with the MU118.',
        spotlightNodes: ['Btn_HoldSel', 'Btn_Backlight', 'LCD_Display'],
        cameraLocalPos: [0.0, 0.1, 0.18],
        cameraLocalTarget: [0.0, 0.095, 0.0],
        demoPreset: {
          dmm: {
            power: true,
            mode: 'CONT',
            hold: true,
            backlight: true,
            liveFormatted: '0.12 Ω  ♪',
            overload: false,
            continuityBeep: true,
          },
        },
      },
    ],
  },
];

export const INSTRUMENT_TUTORIALS: InstrumentTutorial[] = RAW_INSTRUMENT_TUTORIALS.map((tut) => ({
  ...tut,
  subTracks: [...(INSTRUMENT_TUTORIAL_SUBTRACKS[tut.id] ?? ['analog'])],
}));

export const INSTRUMENT_TUTORIAL_BY_ID: Record<InstrumentTutorialId, InstrumentTutorial> =
  Object.fromEntries(INSTRUMENT_TUTORIALS.map((t) => [t.id, t])) as Record<
    InstrumentTutorialId,
    InstrumentTutorial
  >;

export function getInstrumentTutorial(
  id: InstrumentTutorialId | string | null | undefined
): InstrumentTutorial | undefined {
  if (!id) return undefined;
  return INSTRUMENT_TUTORIAL_BY_ID[id as InstrumentTutorialId];
}

export function getInstrumentTutorialsBySubTrack(
  subTrack: ElectronicsSubTrackId
): InstrumentTutorial[] {
  return INSTRUMENT_TUTORIALS.filter((tut) => tut.subTracks.includes(subTrack));
}
