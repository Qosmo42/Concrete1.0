/**
 * CircuitLoft — Clean Disjoint 8-Domain Component Picker Tree
 *
 * Every library-visible part belongs to EXACTLY ONE top-level discipline based on its primary
 * engineering application — zero mixing across Electronics (Analog), Power Electronics,
 * Telecom & RF, Digital Systems, MCU/IoT Modules, Bench Equipment, 3D Physical Objects & Black Boxes.
 */

import { isBlackBoxCatalogId } from './blackbox';
import type { CatalogDevice } from './catalog';

export type PickTreeDomainId =
  | 'electronics'
  | 'power'
  | 'telecom'
  | 'logic'
  | 'iot'
  | 'bench'
  | 'scene-objects'
  | 'blackbox';

export type PickTreeFilterId =
  | 'all'
  | `domain:${PickTreeDomainId}`
  // Electronics (Analog & Core)
  | 'sub:elec-resistors'
  | 'sub:elec-caps-inds'
  | 'sub:elec-diodes-leds'
  | 'sub:elec-transistors'
  | 'sub:elec-opamp-ics'
  | 'sub:elec-sensors-audio'
  // Power Electronics
  | 'sub:power-semi'
  | 'sub:power-reg-drive'
  | 'sub:power-passives'
  | 'sub:power-protect-energy'
  | 'sub:power-cooling'
  // Telecom & RF
  | 'sub:telecom-antennas'
  | 'sub:telecom-active'
  | 'sub:telecom-rf'
  // Digital Systems & Logic
  | 'sub:logic-gates'
  | 'sub:logic-msi'
  | 'sub:logic-io'
  // MCU & IoT Modules
  | 'sub:mcu'
  | 'sub:sensors'
  | 'sub:displays'
  | 'sub:actuators'
  // Bench & Breadboards
  | 'sub:structure'
  | 'sub:instruments';

export interface PickTreeSubNode {
  id: PickTreeFilterId;
  labelFa: string;
  labelEn: string;
  testId: string;
  match: (d: CatalogDevice) => boolean;
}

export interface PickTreeDomainBranch {
  id: PickTreeDomainId;
  filterId: PickTreeFilterId;
  labelFa: string;
  labelEn: string;
  accent: string;
  testId: string;
  icon: 'electronics' | 'power' | 'telecom' | 'logic' | 'iot' | 'bench' | 'scene' | 'blackbox';
  match: (d: CatalogDevice) => boolean;
  children: PickTreeSubNode[];
}

export function canonicalCatalogId(d: CatalogDevice): string {
  return d.userSavedBaseCatalogId ?? d.id;
}

// ==================== 1. ELECTRONICS (ANALOG & GENERAL) ====================
const ELEC_RESISTORS_IDS = new Set([
  'res-family-carbon-025w',
  'res-family-metal-025w',
  'res-custom-blank',
  'pot-10k',
  'pot-100k',
  'pot-trimpot-3296',
]);

const ELEC_CAPS_INDS_IDS = new Set([
  'cap-family-ceramic-50v',
  'cap-family-film-250v',
  'cap-family-tantalum-16v',
  'cap-custom-blank',
  'ind-custom-blank',
  'xfmr-audio-10k',
  'xfmr-custom-blank',
]);

const ELEC_DIODES_LEDS_IDS = new Set([
  'diode-1n4148',
  'diode-zener-5v1',
  'diode-custom-blank',
  'led-red',
  'led-green',
  'led-blue',
  'led-yellow',
  'led-white',
  'led-rgb-5mm',
]);

const ELEC_TRANSISTORS_IDS = new Set([
  'bjt-2n2222a',
  'bjt-bc547b',
  'bjt-bc557b',
  'bjt-custom-blank',
  'jfet-2n5457',
  'mosfet-2n7000',
  'mosfet-bs250',
  'mosfet-custom-blank',
]);

const ELEC_OPAMP_ICS_IDS = new Set([
  'ic-lm741',
  'ic-lm358',
  'ic-tl072',
  'ic-op07',
  'ic-mcp6002',
  'ic-opa2134',
  'opamp-custom-blank',
  'ic-lm393',
  'ic-ina128',
  'ic-ne555',
  'diode-tl431',
  'ic-lm3914',
  'display-led-bargraph-10',
]);

const ELEC_SENSORS_AUDIO_IDS = new Set([
  'sensor-ldr-gl5528',
  'sensor-ntc-mf52',
  'sensor-lm35-dz',
  'sensor-photodiode-bpw34',
  'sensor-phototransistor-5mm',
  'sensor-mic-electret',
  'audio-speaker-8ohm',
  'audio-piezo-disc',
  'sw-tactile',
  'sw-slide-spdt',
  'sw-toggle-spdt',
  'sw-reed-glass',
  'battery-9v-6f22',
  'battery-box-dc',
]);

const ALL_ELECTRONICS_IDS = new Set([
  ...ELEC_RESISTORS_IDS,
  ...ELEC_CAPS_INDS_IDS,
  ...ELEC_DIODES_LEDS_IDS,
  ...ELEC_TRANSISTORS_IDS,
  ...ELEC_OPAMP_ICS_IDS,
  ...ELEC_SENSORS_AUDIO_IDS,
]);

// ==================== 2. POWER ELECTRONICS ====================
const POWER_SEMI_IDS = new Set([
  'mosfet-irf540n',
  'mosfet-irlz44n',
  'mosfet-irf9540n',
  'mosfet-irf640n',
  'bjt-bd139',
  'bjt-bd140',
  'bjt-tip120',
  'scr-bt151',
  'triac-bta16',
  'igbt-irg4bc20u',
  'diode-diac-db3',
]);

const POWER_REG_DRIVE_IDS = new Set([
  'reg-lm7805',
  'reg-lm7812',
  'reg-lm7912',
  'reg-lm317t',
  'reg-ams1117-3v3',
  'reg-lm2596-adj',
  'ic-l293d',
  'opto-pc817',
  'opto-moc3021',
  'relay-spdt-5v',
  'relay-ssr-dip4',
]);

const POWER_PASSIVES_IDS = new Set([
  'diode-1n4007',
  'diode-1n5819',
  'diode-uf4007',
  'diode-tvs-smbj',
  'diode-bridge-db107',
  'xfmr-220-12ct',
  'xfmr-12-12',
  'xfmr-smps-flyback',
  'xfmr-pulse-gate',
  'xfmr-current-sense',
  'res-family-oxide-2w',
  'res-family-cement-5w',
  'res-family-shunt-kelvin',
  'res-family-fusible-1w',
  'cap-family-electrolytic-50v',
  'cap-family-low-esr-smps',
  'cap-family-supercap-5v5',
  'ind-family-drum-power',
  'ind-family-toroid-ferrite',
  'ind-family-shielded-power',
  'ind-family-common-mode',
]);

const POWER_PROTECT_ENERGY_IDS = new Set([
  'fuse-500ma',
  'fuse-1a',
  'fuse-2a',
  'fuse-ptc-rxef050',
  'prot-mov-14d471k',
  'conn-terminal-kf301',
  'energy-solar-cell-5v',
  'motor-dc-fa130',
  'motor-dc-tt-gearbox',
]);

const POWER_COOLING_IDS = new Set([
  'cool-pad-to220',
  'cool-pad-board',
  'fan-mini-2010-5v',
  'fan-mini-3010-5v',
  'motor-bldc-fan-12v',
  'thermal-peltier-tec1',
]);

const ALL_POWER_IDS = new Set([
  ...POWER_SEMI_IDS,
  ...POWER_REG_DRIVE_IDS,
  ...POWER_PASSIVES_IDS,
  ...POWER_PROTECT_ENERGY_IDS,
  ...POWER_COOLING_IDS,
]);

// ==================== 3. TELECOM & RF ====================
const TELECOM_ANTENNA_IDS = new Set([
  'ant-helical-433',
  'ant-whip-telescopic',
  'ant-rubber-duck-sma',
  'ant-ferrite-loopstick',
  'ant-dipole-mini',
  'ant-patch-24g',
]);

const TELECOM_ACTIVE_IDS = new Set([
  'ic-sa612',
  'bjt-bf199',
  'ic-ad8051',
  'diode-varactor-bb139',
  'xfmr-rf-balun',
  'conn-sma-rf',
]);

const TELECOM_RF_PASSIVE_IDS = new Set([
  'res-rf-50ohm-term',
  'res-family-smd-thinfilm',
  'cap-trimmer-rf',
  'cap-family-c0g-precision',
  'ind-family-axial-rf',
  'ind-family-aircore-rf',
  'ind-family-ferrite-bead',
]);

const ALL_TELECOM_IDS = new Set([
  ...TELECOM_ANTENNA_IDS,
  ...TELECOM_ACTIVE_IDS,
  ...TELECOM_RF_PASSIVE_IDS,
]);

// ==================== 4. DIGITAL SYSTEMS & LOGIC ====================
const LOGIC_GATE_IDS = new Set([
  'ic-74hc04',
  'ic-74hc08',
  'ic-74hc32',
  'ic-74hc00',
  'ic-74hc02',
  'ic-74hc86',
  'ic-74hc266',
]);

const LOGIC_MSI_IDS = new Set([
  'ic-74hc74',
  'ic-74hc90',
  'ic-cd4511',
  'ic-cd4026',
  'ic-74hc595',
  'ic-74hc151',
  'ic-74hc244',
]);

const LOGIC_IO_IDS = new Set([
  'display-7seg-5161as',
  'display-7seg-bcd4',
  'sw-dip-4',
  'res-array-sip8-10k',
  'xtal-16mhz',
  'sw-rotary-ec11',
  'sensor-hall-a3144',
  'mosfet-ao3400',
]);

const ALL_LOGIC_IDS = new Set([
  ...LOGIC_GATE_IDS,
  ...LOGIC_MSI_IDS,
  ...LOGIC_IO_IDS,
]);

// ==================== 5. MCU & IOT MODULES ====================
const IOT_MCU_IDS = new Set(['arduino-uno-r3', 'esp32-devkit-v1']);
const IOT_SENSOR_MODULE_IDS = new Set([
  'rfid-rc522',
  'sensor-dht22',
  'sensor-soil-moisture',
  'sensor-hcsr04',
  'sensor-pir-hcsr501',
]);
const IOT_DISPLAY_MODULE_IDS = new Set(['lcd-16x4-green', 'oled-096-i2c']);
const IOT_ACTUATOR_MODULE_IDS = new Set([
  'actuator-servo-sg90',
  'module-relay-1ch',
  'actuator-buzzer-5v',
  'motor-stepper-28byj48',
]);

const ALL_IOT_IDS = new Set([
  ...IOT_MCU_IDS,
  ...IOT_SENSOR_MODULE_IDS,
  ...IOT_DISPLAY_MODULE_IDS,
  ...IOT_ACTUATOR_MODULE_IDS,
]);

export const PICK_DOMAIN_TREE: readonly PickTreeDomainBranch[] = [
  {
    id: 'electronics',
    filterId: 'domain:electronics',
    labelFa: 'الکترونیک',
    labelEn: 'Electronics',
    accent: 'var(--accent)',
    testId: 'pick-domain-electronics',
    icon: 'electronics',
    match: (d) => ALL_ELECTRONICS_IDS.has(canonicalCatalogId(d)),
    children: [
      {
        id: 'sub:elec-resistors',
        labelFa: 'مقاومت و پتانسیومتر',
        labelEn: 'Resistors & Pots',
        testId: 'pick-cat-resistors',
        match: (d) => ELEC_RESISTORS_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:elec-caps-inds',
        labelFa: 'خازن، سلف و ترانس',
        labelEn: 'Caps, Inductors & Xfmr',
        testId: 'pick-cat-capacitors',
        match: (d) => ELEC_CAPS_INDS_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:elec-diodes-leds',
        labelFa: 'دیود و ال‌ای‌دی (LED)',
        labelEn: 'Diodes & LEDs',
        testId: 'pick-cat-diodes',
        match: (d) => ELEC_DIODES_LEDS_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:elec-transistors',
        labelFa: 'ترانزیستور (BJT / JFET)',
        labelEn: 'Signal BJT / JFET / FET',
        testId: 'pick-cat-bjt',
        match: (d) => ELEC_TRANSISTORS_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:elec-opamp-ics',
        labelFa: 'آپ‌امپ، تایمر و درایور',
        labelEn: 'Op-Amps, Timers & ICs',
        testId: 'pick-cat-opamp',
        match: (d) => ELEC_OPAMP_ICS_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:elec-sensors-audio',
        labelFa: 'سنسور، صوت و کلید',
        labelEn: 'Sensors, Audio & Switches',
        testId: 'pick-cat-elec-sensors',
        match: (d) => ELEC_SENSORS_AUDIO_IDS.has(canonicalCatalogId(d)),
      },
    ],
  },
  {
    id: 'power',
    filterId: 'domain:power',
    labelFa: 'الکترونیک قدرت',
    labelEn: 'Power Electronics',
    accent: '#f97316',
    testId: 'pick-domain-power',
    icon: 'power',
    match: (d) => ALL_POWER_IDS.has(canonicalCatalogId(d)),
    children: [
      {
        id: 'sub:power-semi',
        labelFa: 'سوئیچ قدرت و تریستور',
        labelEn: 'Power MOSFET / IGBT / SCR',
        testId: 'pick-cat-power-semi',
        match: (d) => POWER_SEMI_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:power-reg-drive',
        labelFa: 'رگولاتور، باک و رله',
        labelEn: 'Regs, Buck, Opto & Relays',
        testId: 'pick-cat-power-reg',
        match: (d) => POWER_REG_DRIVE_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:power-passives',
        labelFa: 'ترانس، دیود و پسیو قدرت',
        labelEn: 'Power Xfmr & Passives',
        testId: 'pick-cat-power-passives',
        match: (d) => POWER_PASSIVES_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:power-protect-energy',
        labelFa: 'حفاظت، موتور و خورشیدی',
        labelEn: 'Fuses, MOV, Motors & Solar',
        testId: 'pick-cat-power-protect',
        match: (d) => POWER_PROTECT_ENERGY_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:power-cooling',
        labelFa: 'خنک‌کاری، فن و پلتیه',
        labelEn: 'Cooling Pads, Fans & Peltier',
        testId: 'pick-cat-power-cooling',
        match: (d) => POWER_COOLING_IDS.has(canonicalCatalogId(d)),
      },
    ],
  },
  {
    id: 'telecom',
    filterId: 'domain:telecom',
    labelFa: 'مخابرات و RF',
    labelEn: 'Telecom & RF',
    accent: '#ec4899',
    testId: 'pick-domain-telecom',
    icon: 'telecom',
    match: (d) => ALL_TELECOM_IDS.has(canonicalCatalogId(d)),
    children: [
      {
        id: 'sub:telecom-antennas',
        labelFa: 'آنتن‌های مخابراتی RF',
        labelEn: 'RF & Telecom Antennas',
        testId: 'pick-cat-telecom-antennas',
        match: (d) => TELECOM_ANTENNA_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:telecom-active',
        labelFa: 'میکسر، بالون و RF فعال',
        labelEn: 'RF Mixer, BJT, Balun & SMA',
        testId: 'pick-cat-telecom-active',
        match: (d) => TELECOM_ACTIVE_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:telecom-rf',
        labelFa: 'پسیو RF و تطبیق ۵۰Ω',
        labelEn: 'RF 50Ω Passives & Trimmers',
        testId: 'pick-cat-telecom-rf',
        match: (d) => TELECOM_RF_PASSIVE_IDS.has(canonicalCatalogId(d)),
      },
    ],
  },
  {
    id: 'logic',
    filterId: 'domain:logic',
    labelFa: 'سیستم دیجیتال',
    labelEn: 'Digital Systems',
    accent: '#a78bfa',
    testId: 'pick-cat-logic',
    icon: 'logic',
    match: (d) => ALL_LOGIC_IDS.has(canonicalCatalogId(d)),
    children: [
      {
        id: 'sub:logic-gates',
        labelFa: 'گیت‌های منطقی (74HCxx)',
        labelEn: '74HCxx Logic Gates',
        testId: 'pick-cat-logic-gates',
        match: (d) => LOGIC_GATE_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:logic-msi',
        labelFa: 'رجیستر، MUX و شمارنده',
        labelEn: 'Shift Reg, MUX & Counters',
        testId: 'pick-cat-logic-msi',
        match: (d) => LOGIC_MSI_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:logic-io',
        labelFa: 'کلاک، سون‌سگمنت و انکودر',
        labelEn: 'Clock, 7-Seg, Encoder & I/O',
        testId: 'pick-cat-logic-io',
        match: (d) => LOGIC_IO_IDS.has(canonicalCatalogId(d)),
      },
    ],
  },
  {
    id: 'iot',
    filterId: 'domain:iot',
    labelFa: 'میکروکنترلر و ماژول‌ها',
    labelEn: 'MCU & IoT Modules',
    accent: 'var(--emerald)',
    testId: 'pick-domain-iot',
    icon: 'iot',
    match: (d) => ALL_IOT_IDS.has(canonicalCatalogId(d)),
    children: [
      {
        id: 'sub:mcu',
        labelFa: 'میکروکنترلرها (Uno / ESP32)',
        labelEn: 'Microcontrollers (MCU)',
        testId: 'pick-cat-mcu',
        match: (d) => IOT_MCU_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:sensors',
        labelFa: 'ماژول‌های سنسور هوشمند',
        labelEn: 'Smart Sensor Modules',
        testId: 'pick-cat-sensors',
        match: (d) => IOT_SENSOR_MODULE_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:displays',
        labelFa: 'نمایشگرهای LCD و OLED',
        labelEn: 'LCD & OLED Displays',
        testId: 'pick-cat-displays',
        match: (d) => IOT_DISPLAY_MODULE_IDS.has(canonicalCatalogId(d)),
      },
      {
        id: 'sub:actuators',
        labelFa: 'عملگرها (سروو / استپر)',
        labelEn: 'Servo, Relay & Stepper',
        testId: 'pick-cat-actuators',
        match: (d) => IOT_ACTUATOR_MODULE_IDS.has(canonicalCatalogId(d)),
      },
    ],
  },
  {
    id: 'bench',
    filterId: 'domain:bench',
    labelFa: 'تجهیزات و بردبورد',
    labelEn: 'Bench & Breadboards',
    accent: '#f59e0b',
    testId: 'pick-domain-bench',
    icon: 'bench',
    match: (d) => d.category === 'structure' || d.category === 'instruments',
    children: [
      {
        id: 'sub:structure',
        labelFa: 'بردبورد و ریل تغذیه',
        labelEn: 'Breadboards & Power Rails',
        testId: 'pick-cat-structure',
        match: (d) => d.category === 'structure',
      },
      {
        id: 'sub:instruments',
        labelFa: 'منابع، اسیلوسکوپ، RF و DMM',
        labelEn: 'PSU, Scope, RF & DMM',
        testId: 'pick-cat-instruments',
        match: (d) => d.category === 'instruments',
      },
    ],
  },
  {
    id: 'scene-objects',
    filterId: 'domain:scene-objects',
    labelFa: 'اجسام فیزیکی سه‌بعدی',
    labelEn: 'Physical 3D Objects',
    accent: '#06b6d4',
    testId: 'pick-cat-scene-objects',
    icon: 'scene',
    match: (d) => d.category === 'scene-objects',
    children: [],
  },
  {
    id: 'blackbox',
    filterId: 'domain:blackbox',
    labelFa: 'بلک‌باکس و PCB من',
    labelEn: 'Black Boxes & PCBs',
    accent: '#8b5cf6',
    testId: 'pick-cat-blackbox',
    icon: 'blackbox',
    match: (d) => d.category === 'blackbox' || isBlackBoxCatalogId(d.id),
    children: [],
  },
];

export function matchPickTreeFilter(device: CatalogDevice, filterId: PickTreeFilterId): boolean {
  if (filterId === 'all') return true;
  for (const branch of PICK_DOMAIN_TREE) {
    if (branch.filterId === filterId) return branch.match(device);
    for (const child of branch.children) {
      if (child.id === filterId) return child.match(device);
    }
  }
  return true;
}
