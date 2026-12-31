/**
 * CircuitLoft — Concise Short Display Names for Catalog & PCB Library Pickers
 *
 * Keeps component names in the Pick Devices / PCB Library lists crisp, scannable,
 * and free of redundant ratings, wattages, tolerances, or parenthetical specs
 * (all detailed specs stay in the Description column and Full Datasheet).
 */

import type { StudioLang } from './types';

export interface CatalogShortNameEntry {
  readonly fa: string;
  readonly en: string;
}

const SHORT_NAME_TABLE: Record<string, CatalogShortNameEntry> = {
  // Structure & Breadboards
  'bb-830': { fa: 'بردبورد کامل', en: 'Full Breadboard' },
  'bb-core-630': { fa: 'هسته بردبورد', en: 'Breadboard Core' },
  'bb-power-rail': { fa: 'ریل تغذیه', en: 'Power Rail Strip' },

  // Resistors (Core 8 + RF Terminator)
  'res-family-carbon-025w': { fa: 'مقاومت کربنی', en: 'Carbon Film Resistor' },
  'res-family-metal-025w': { fa: 'مقاومت فیلم فلزی', en: 'Metal Film Resistor' },
  'res-family-oxide-2w': { fa: 'مقاومت اکسید فلزی', en: 'Metal Oxide Resistor' },
  'res-family-cement-5w': { fa: 'مقاومت سرامیکی', en: 'Ceramic Cement Resistor' },
  'res-family-shunt-kelvin': { fa: 'مقاومت شنت کلوین', en: 'Kelvin Shunt Resistor' },
  'res-family-smd-thinfilm': { fa: 'مقاومت فیلم نازک SMD', en: 'SMD Thin-Film Resistor' },
  'res-family-fusible-1w': { fa: 'مقاومت فیوزی', en: 'Fusible Resistor' },
  'res-custom-blank': { fa: 'مقاومت سفارشی', en: 'Custom Resistor' },
  'res-rf-50ohm-term': { fa: 'مقاومت ترمیناتور RF', en: 'RF Terminator Resistor' },

  // Capacitors (Core 8 + RF Trimmer)
  'cap-family-ceramic-50v': { fa: 'خازن سرامیکی', en: 'Ceramic Disc Capacitor' },
  'cap-family-film-250v': { fa: 'خازن فیلم پلی‌پروپیلن', en: 'MKP Film Capacitor' },
  'cap-family-electrolytic-50v': { fa: 'خازن الکترولیتی', en: 'Electrolytic Capacitor' },
  'cap-family-low-esr-smps': { fa: 'خازن الکترولیتی Low-ESR', en: 'Low-ESR Electrolytic' },
  'cap-family-tantalum-16v': { fa: 'خازن تانتالیوم', en: 'Tantalum Capacitor' },
  'cap-family-c0g-precision': { fa: 'خازن سرامیکی C0G', en: 'C0G Precision MLCC' },
  'cap-family-supercap-5v5': { fa: 'ابرخازن', en: 'Supercapacitor' },
  'cap-custom-blank': { fa: 'خازن سفارشی', en: 'Custom Capacitor' },
  'cap-trimmer-rf': { fa: 'خازن تریمر RF', en: 'RF Trimmer Capacitor' },

  // Inductors (Core 8)
  'ind-family-axial-rf': { fa: 'سلف محوری RF', en: 'Axial RF Inductor' },
  'ind-family-drum-power': { fa: 'سلف قدرت درام', en: 'Power Drum Inductor' },
  'ind-family-toroid-ferrite': { fa: 'سلف حلقوی تروئید', en: 'Toroid Inductor' },
  'ind-family-aircore-rf': { fa: 'سلف هسته‌هوایی', en: 'Air-Core Inductor' },
  'ind-family-shielded-power': { fa: 'سلف قدرت شیلددار', en: 'Shielded Power Inductor' },
  'ind-family-ferrite-bead': { fa: 'فریت بید', en: 'Ferrite Bead' },
  'ind-family-common-mode': { fa: 'چوک مد مشترک', en: 'Common-Mode Choke' },
  'ind-custom-blank': { fa: 'سلف سفارشی', en: 'Custom Inductor' },

  // Transformers (Core 8)
  'xfmr-220-12ct': { fa: 'ترانسفورماتور کاهنده', en: 'Step-Down Transformer' },
  'xfmr-12-12': { fa: 'ترانسفورماتور ایزوله', en: 'Isolation Transformer' },
  'xfmr-audio-10k': { fa: 'ترانسفورماتور صوتی', en: 'Audio Transformer' },
  'xfmr-smps-flyback': { fa: 'ترانس فریت سوییچینگ', en: 'SMPS Flyback Transformer' },
  'xfmr-pulse-gate': { fa: 'ترانس پالس', en: 'Pulse Transformer' },
  'xfmr-current-sense': { fa: 'ترانس جریان', en: 'Current Transformer' },
  'xfmr-rf-balun': { fa: 'ترانس بالون RF', en: 'RF Balun Transformer' },
  'xfmr-custom-blank': { fa: 'ترانس سفارشی', en: 'Custom Transformer' },

  // Diodes & LEDs
  'diode-1n4007': { fa: 'دیود یکسوساز 1N4007', en: '1N4007 Rectifier Diode' },
  'diode-1n4148': { fa: 'دیود سیگنال 1N4148', en: '1N4148 Signal Diode' },
  'diode-1n5819': { fa: 'دیود شاتکی 1N5819', en: '1N5819 Schottky Diode' },
  'diode-zener-5v1': { fa: 'دیود زنر', en: 'Zener Diode' },
  'diode-uf4007': { fa: 'دیود فوق‌سریع UF4007', en: 'UF4007 Ultrafast Diode' },
  'diode-tvs-smbj': { fa: 'دیود محافظ TVS', en: 'TVS Protection Diode' },
  'diode-bridge-db107': { fa: 'پل دیودی DB107', en: 'DB107 Bridge Rectifier' },
  'diode-custom-blank': { fa: 'دیود سفارشی', en: 'Custom Diode' },
  'diode-varactor-bb139': { fa: 'دیود واراکتور BB139', en: 'BB139 Varactor Diode' },
  'led-red': { fa: 'ال‌ای‌دی قرمز', en: 'Red LED' },
  'led-green': { fa: 'ال‌ای‌دی سبز', en: 'Green LED' },
  'led-blue': { fa: 'ال‌ای‌دی آبی', en: 'Blue LED' },
  'led-yellow': { fa: 'ال‌ای‌دی زرد', en: 'Yellow LED' },
  'led-white': { fa: 'ال‌ای‌دی سفید', en: 'White LED' },
  'led-rgb-5mm': { fa: 'ال‌ای‌دی RGB', en: 'RGB LED' },

  // BJT Transistors (Core 8)
  'bjt-2n2222a': { fa: 'ترانزیستور 2N2222A', en: '2N2222A NPN BJT' },
  'bjt-bc547b': { fa: 'ترانزیستور BC547B', en: 'BC547B NPN BJT' },
  'bjt-bc557b': { fa: 'ترانزیستور BC557B', en: 'BC557B PNP BJT' },
  'bjt-bd139': { fa: 'ترانزیستور BD139', en: 'BD139 NPN BJT' },
  'bjt-bd140': { fa: 'ترانزیستور BD140', en: 'BD140 PNP BJT' },
  'bjt-tip120': { fa: 'ترانزیستور دارلینگتون TIP120', en: 'TIP120 Darlington BJT' },
  'bjt-bf199': { fa: 'ترانزیستور RF مدل BF199', en: 'BF199 RF BJT' },
  'bjt-custom-blank': { fa: 'ترانزیستور BJT سفارشی', en: 'Custom BJT' },

  // MOSFETs (Core 8) & Power Semiconductors
  'mosfet-2n7000': { fa: 'ماسفت 2N7000', en: '2N7000 N-Ch MOSFET' },
  'mosfet-bs250': { fa: 'ماسفت BS250P', en: 'BS250P P-Ch MOSFET' },
  'mosfet-irf540n': { fa: 'ماسفت IRF540N', en: 'IRF540N N-Ch MOSFET' },
  'mosfet-irlz44n': { fa: 'ماسفت IRLZ44N', en: 'IRLZ44N N-Ch MOSFET' },
  'mosfet-irf9540n': { fa: 'ماسفت IRF9540N', en: 'IRF9540N P-Ch MOSFET' },
  'mosfet-irf640n': { fa: 'ماسفت IRF640N', en: 'IRF640N N-Ch MOSFET' },
  'mosfet-ao3400': { fa: 'ماسفت AO3400', en: 'AO3400 N-Ch MOSFET' },
  'mosfet-custom-blank': { fa: 'ماسفت سفارشی', en: 'Custom MOSFET' },
  'scr-bt151': { fa: 'تریستور BT151', en: 'BT151 SCR Thyristor' },
  'triac-bta16': { fa: 'ترایاک BTA16', en: 'BTA16 TRIAC' },
  'igbt-irg4bc20u': { fa: 'ترانزیستور IGBT مدل IRG4BC20U', en: 'IRG4BC20U IGBT' },

  // Op-Amps (Core 8) & Analog / Regulator / Driver ICs
  'ic-lm741': { fa: 'آپ‌امپ LM741', en: 'LM741 Op-Amp' },
  'ic-lm358': { fa: 'آپ‌امپ LM358N', en: 'LM358N Op-Amp' },
  'ic-tl072': { fa: 'آپ‌امپ TL072CP', en: 'TL072CP Op-Amp' },
  'ic-op07': { fa: 'آپ‌امپ OP07CP', en: 'OP07CP Op-Amp' },
  'ic-mcp6002': { fa: 'آپ‌امپ MCP6002', en: 'MCP6002 Op-Amp' },
  'ic-ad8051': { fa: 'آپ‌امپ AD8051AN', en: 'AD8051AN Op-Amp' },
  'ic-opa2134': { fa: 'آپ‌امپ OPA2134PA', en: 'OPA2134PA Op-Amp' },
  'opamp-custom-blank': { fa: 'آپ‌امپ سفارشی', en: 'Custom Op-Amp' },
  'ic-ne555': { fa: 'تایمر NE555', en: 'NE555 Timer IC' },
  'ic-lm393': { fa: 'مقایسه‌گر LM393P', en: 'LM393P Comparator' },
  'ic-ina128': { fa: 'تقویت‌کننده ابزاردقیق INA128P', en: 'INA128P Instrumentation Amp' },
  'reg-lm7805': { fa: 'رگولاتور LM7805', en: 'LM7805 Regulator' },
  'reg-lm7812': { fa: 'رگولاتور LM7812', en: 'LM7812 Regulator' },
  'reg-lm317t': { fa: 'رگولاتور LM317T', en: 'LM317T Regulator' },
  'diode-tl431': { fa: 'مرجع ولتاژ TL431', en: 'TL431 Voltage Reference' },
  'ic-l293d': { fa: 'درایور موتور L293D', en: 'L293D Motor Driver' },
  'ic-sa612': { fa: 'میکسر RF مدل SA612', en: 'SA612 RF Mixer' },

  // Logic & Digital
  'ic-74hc04': { fa: 'گیت NOT (74HC04)', en: '74HC04 NOT Gate' },
  'ic-74hc08': { fa: 'گیت AND (74HC08)', en: '74HC08 AND Gate' },
  'ic-74hc32': { fa: 'گیت OR (74HC32)', en: '74HC32 OR Gate' },
  'ic-74hc00': { fa: 'گیت NAND (74HC00)', en: '74HC00 NAND Gate' },
  'ic-74hc02': { fa: 'گیت NOR (74HC02)', en: '74HC02 NOR Gate' },
  'ic-74hc86': { fa: 'گیت XOR (74HC86)', en: '74HC86 XOR Gate' },
  'ic-74hc266': { fa: 'گیت XNOR (74HC266)', en: '74HC266 XNOR Gate' },
  'ic-74hc74': { fa: 'فلیپ‌فلاپ D (74HC74)', en: '74HC74 D Flip-Flop' },
  'ic-74hc90': { fa: 'شمارنده BCD (74HC90)', en: '74HC90 BCD Counter' },
  'ic-cd4511': { fa: 'دیکدر سون‌سگمنت CD4511', en: 'CD4511 7-Seg Decoder' },
  'ic-cd4026': { fa: 'شمارنده سون‌سگمنت CD4026', en: 'CD4026 Counter Driver' },
  'res-array-sip8-10k': { fa: 'آرایه مقاومت Pull-Up', en: 'Pull-Up Resistor Array' },
  'ic-74hc595': { fa: 'شیفت‌رجیستر 74HC595', en: '74HC595 Shift Register' },
  'ic-74hc151': { fa: 'مالتیپلکسر 74HC151', en: '74HC151 Multiplexer' },
  'ic-74hc244': { fa: 'بافر سه‌حالته 74HC244', en: '74HC244 Tri-State Buffer' },
  'xtal-16mhz': { fa: 'کریستال کوارتز', en: 'Quartz Crystal' },

  // Electromechanical
  'pot-10k': { fa: 'پتانسیومتر چرخشی 10k', en: 'Rotary Potentiometer 10k' },
  'pot-100k': { fa: 'پتانسیومتر چرخشی 100k', en: 'Rotary Potentiometer 100k' },
  'pot-trimpot-3296': { fa: 'تریمر چنددور', en: 'Multiturn Trimpot' },
  'fuse-500ma': { fa: 'فیوز شیشه‌ای 500mA', en: 'Glass Fuse 500mA' },
  'fuse-1a': { fa: 'فیوز شیشه‌ای 1A', en: 'Glass Fuse 1A' },
  'fuse-2a': { fa: 'فیوز شیشه‌ای 2A', en: 'Glass Fuse 2A' },
  'sw-tactile': { fa: 'کلید فشاری', en: 'Tactile Switch' },
  'sw-slide-spdt': { fa: 'کلید کشویی', en: 'Slide Switch' },
  'sw-dip-4': { fa: 'دیپ‌سوئیچ', en: 'DIP Switch' },
  'battery-9v-6f22': { fa: 'باتری کتابی', en: '9V Battery' },
  'battery-box-dc': { fa: 'منبع ولتاژ V DC', en: 'V DC Source' },

  // Bench Instruments
  'inst-rigol-ds1054z': { fa: 'اسیلوسکوپ RIGOL DS1054Z', en: 'RIGOL DS1054Z Oscilloscope' },
  'inst-matrix-psu': { fa: 'منبع تغذیه DC', en: 'MATRIX DC Power Supply' },
  'inst-aps-500x': { fa: 'منبع تغذیه AC', en: 'APS-500X AC Power Source' },
  'inst-rolls-mu118': { fa: 'مولتی‌متر دیجیتال', en: 'ROLLS MU118 Multimeter' },
  'inst-rigol-dg1022z': { fa: 'فانکشن ژنراتور DG1022Z', en: 'RIGOL DG1022Z Function Gen' },
  'inst-rigol-dsa815': { fa: 'اسپکتروم آنالایزر DSA815', en: 'RIGOL DSA815 Spectrum Analyzer' },
  'inst-rf-field-meter': { fa: 'میدان‌سنج RF سه‌محوره', en: '3-Axis RF Field Meter' },

  // MCU, Sensors, Displays, Actuators
  'arduino-uno-r3': { fa: 'آردوینو Uno R3', en: 'Arduino Uno R3' },
  'esp32-devkit-v1': { fa: 'برد ESP32 DevKit', en: 'ESP32 DevKit V1' },
  'rfid-rc522': { fa: 'کارت‌خوان RFID', en: 'RFID-RC522 Reader' },
  'sensor-dht22': { fa: 'سنسور دما و رطوبت DHT22', en: 'DHT22 Temp/Humidity Sensor' },
  'sensor-soil-moisture': { fa: 'سنسور رطوبت خاک', en: 'Soil Moisture Sensor' },
  'sensor-hcsr04': { fa: 'سنسور فاصله‌سنج HC-SR04', en: 'HC-SR04 Ultrasonic Sensor' },
  'sensor-pir-hcsr501': { fa: 'سنسور حرکت PIR', en: 'HC-SR501 PIR Sensor' },
  'sensor-ldr-gl5528': { fa: 'سنسور نور LDR', en: 'GL5528 LDR Sensor' },
  'sensor-ntc-mf52': { fa: 'ترمیستور NTC', en: 'MF52 NTC Thermistor' },
  'lcd-16x4-green': { fa: 'نمایشگر LCD 16×4', en: '16×4 Character LCD' },
  'oled-096-i2c': { fa: 'نمایشگر OLED', en: 'I2C OLED Display' },
  'display-7seg-5161as': { fa: 'نمایشگر سون‌سگمنت', en: '7-Segment Display' },
  'display-7seg-bcd4': { fa: 'سون‌سگمنت BCD', en: 'BCD 7-Segment Display' },
  'actuator-servo-sg90': { fa: 'سروو موتور SG90', en: 'SG90 Servo Motor' },
  'module-relay-1ch': { fa: 'ماژول رله', en: 'Relay Module' },
  'actuator-buzzer-5v': { fa: 'ماژول بازر', en: 'Active Buzzer' },
  'motor-dc-fa130': { fa: 'موتور DC', en: 'FA-130 DC Motor' },
  'motor-dc-tt-gearbox': { fa: 'موتور گیربکس‌دار TT', en: 'TT Geared Motor' },
  'motor-stepper-28byj48': { fa: 'استپر موتور 28BYJ-48', en: '28BYJ-48 Stepper Motor' },
  'motor-bldc-fan-12v': { fa: 'فن براشلس ۴۰×۴۰mm', en: '40mm BLDC Cooling Fan' },
  'fan-mini-2010-5v': { fa: 'فن مینی ۲۰×۲۰mm', en: '20mm Micro Cooling Fan' },
  'fan-mini-3010-5v': { fa: 'فن کوچک ۳۰×۳۰mm', en: '30mm Mini Cooling Fan' },
  'cool-pad-to220': { fa: 'کولینگ‌پد ترانزیستوری', en: 'TO-220 Cooling Pad' },
  'cool-pad-board': { fa: 'کولینگ‌پد بردی', en: 'Board Cooling Pad' },

  // Phase 53 Electronics Expansion (27 Parts)
  'opto-pc817': { fa: 'اپتوکوپلر PC817', en: 'PC817 Optocoupler' },
  'opto-moc3021': { fa: 'اپتو-ترایاک MOC3021', en: 'MOC3021 Opto-TRIAC' },
  'diode-diac-db3': { fa: 'دایاک DB3', en: 'DB3 Trigger DIAC' },
  'sensor-photodiode-bpw34': { fa: 'فوتودیود BPW34', en: 'BPW34 Photodiode' },
  'sensor-phototransistor-5mm': { fa: 'فوتوترانزیستور ۵mm', en: 'IR Phototransistor' },
  'jfet-2n5457': { fa: 'ترانزیستور JFET 2N5457', en: '2N5457 N-JFET' },
  'reg-lm7912': { fa: 'رگولاتور منفی LM7912', en: 'LM7912 -12V Reg' },
  'reg-ams1117-3v3': { fa: 'رگولاتور ۳.۳V LDO', en: 'AMS1117-3.3 LDO' },
  'reg-lm2596-adj': { fa: 'رگولاتور باک LM2596', en: 'LM2596 Buck Reg' },
  'prot-mov-14d471k': { fa: 'واریستور MOV 470V', en: 'MOV 14D471K Varistor' },
  'fuse-ptc-rxef050': { fa: 'پلی‌فیوز خودکار PTC', en: 'RXEF050 PTC Polyfuse' },
  'ic-lm3914': { fa: 'درایور ۱۰-LED LM3914', en: 'LM3914N Bar Driver' },
  'audio-speaker-8ohm': { fa: 'بلندگوی ۸ اهم', en: '8Ω Mini Speaker' },
  'audio-piezo-disc': { fa: 'دیسک پیزوالکتریک', en: 'Brass Piezo Disc' },
  'sensor-mic-electret': { fa: 'میکروفون الکترت', en: 'Electret Mic' },
  'sw-toggle-spdt': { fa: 'کلید اهرمی SPDT', en: 'SPDT Toggle Switch' },
  'sw-reed-glass': { fa: 'کلید مغناطیسی شیشه‌ای', en: 'Glass Reed Switch' },
  'sw-rotary-ec11': { fa: 'انکودر چرخشی EC11', en: 'EC11 Rotary Encoder' },
  'display-led-bargraph-10': { fa: 'بارگراف ۱۰ سگمنتی LED', en: '10-Seg LED Bar Graph' },
  'relay-ssr-dip4': { fa: 'رله حالت جامد SSR', en: 'Solid-State Relay SSR' },
  'conn-sma-rf': { fa: 'کانکتور کواکسیال SMA', en: 'SMA 50Ω RF Connector' },
  'sensor-lm35-dz': { fa: 'سنسور دمای LM35', en: 'LM35DZ Temp Sensor' },
  'sensor-hall-a3144': { fa: 'سنسور اثر هال A3144', en: 'A3144 Hall Sensor' },
  'thermal-peltier-tec1': { fa: 'خنک‌کننده پلتیه TEC1', en: 'TEC1-12706 Peltier' },
  'energy-solar-cell-5v': { fa: 'سلول خورشیدی ۵ ولت', en: '5V Mini Solar Cell' },
  'relay-spdt-5v': { fa: 'رله ۵پایه SPDT ۵V', en: '5V SPDT Power Relay' },
  'conn-terminal-kf301': { fa: 'ترمینال پیچی KF301', en: 'KF301 Screw Terminal' },

  // Phase 54 RF / Telecom Mini Antenna Pack (6 Parts)
  'ant-helical-433': { fa: 'آنتن هلیکال ۴۳۳MHz', en: '433MHz Helical Antenna' },
  'ant-whip-telescopic': { fa: 'آنتن تلسکوپی کروم', en: 'Telescopic Whip Antenna' },
  'ant-rubber-duck-sma': { fa: 'آنتن لولادار SMA رابرداک', en: 'Hinged SMA Rubber Duck' },
  'ant-ferrite-loopstick': { fa: 'آنتن میله‌فریت رادیو AM', en: 'AM Ferrite Loopstick' },
  'ant-dipole-mini': { fa: 'آنتن دوقطبی ۷۳Ω', en: '73Ω Half-Wave Dipole' },
  'ant-patch-24g': { fa: 'آنتن پچ ۲.۴GHz', en: '2.4GHz Ceramic Patch' },

  // Physical 3D Scene Objects
  'obj-cube': { fa: 'مکعب مربع', en: 'Cube' },
  'obj-cuboid': { fa: 'مکعب مستطیل', en: 'Rectangular Block' },
  'obj-sphere': { fa: 'کره', en: 'Sphere' },
  'obj-cylinder': { fa: 'استوانه', en: 'Cylinder' },
  'obj-wall': { fa: 'دیوار بازتابنده', en: 'Reflector Wall' },
  'obj-light-candle': { fa: 'منبع نور شمع', en: 'Candle Light Source' },
  'obj-light-cursor': { fa: 'چراغ‌قوه دنبال‌کننده ماوس', en: 'Cursor Flashlight' },
};

for (const entry of Object.values(SHORT_NAME_TABLE)) {
  Object.freeze(entry);
}

export const CATALOG_SHORT_NAMES: Readonly<Record<string, CatalogShortNameEntry>> =
  Object.freeze(SHORT_NAME_TABLE);

/**
 * Return the clean, concise picker display name for a catalog device or PCB library part.
 * Falls back cleanly to the raw name (stripped of trailing parenthetical notes) for user Black Boxes.
 */
export function getCatalogShortName(
  item: { id?: string; catalogId?: string; nameFa: string; nameEn: string },
  lang: StudioLang
): string {
  const key = item.id ?? item.catalogId;
  if (key && CATALOG_SHORT_NAMES[key]) {
    return lang === 'fa' ? CATALOG_SHORT_NAMES[key].fa : CATALOG_SHORT_NAMES[key].en;
  }
  const raw = lang === 'fa' ? item.nameFa : item.nameEn;
  const cleaned = raw.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  return cleaned || raw;
}
