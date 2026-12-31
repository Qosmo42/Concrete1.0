/**
 * CircuitLoft — Phase 53 Top Track Tabs & Structural Sub-Model Catalog
 *
 * Powers:
 * 1. The 6 clean Top Navigation Tabs in the redesigned 3D Learning Studio
 *    (Analog, Digital, Power, Telecom, Modules & MCU | Lab Instruments).
 * 2. The Top Structural Sub-Model Selector Bar inside lessons whose family spans
 *    multiple structurally/functionally distinct commercial parts (e.g., 9 Resistor types,
 *    8 Capacitor technologies, 5 Motors & Drivers, 10 MOSFET/Power Semiconductors, etc.).
 * 3. Live commercial datasheet comparison columns for Page 3 (synced 1:1 with DEVICE_CATALOG).
 */

import { getCatalogDevice, type CatalogDevice } from '../catalog';
import { PHASE48_FAMILY_CATALOG_IDS } from '../electronicsLibrary';
import type { ElectronicsSubTrackId } from '../subtracks';
import type {
  LearningComponentId,
  LearningSubModelItem,
  LearningTrackTabId,
} from './types';

export interface LearningTrackTabSpec {
  id: LearningTrackTabId;
  labelFa: string;
  labelEn: string;
  shortLabelFa: string;
  shortLabelEn: string;
  accentHex: string;
  descFa: string;
  descEn: string;
  separatorBefore?: boolean;
}

/** Exact ordered Top Tabs for the 3D Learning Studio (default on entry: `analog`) */
export const LEARNING_TRACK_TABS: readonly LearningTrackTabSpec[] = [
  {
    id: 'analog',
    labelFa: 'الکترونیک عادی',
    labelEn: 'Analog & Core',
    shortLabelFa: 'الکترونیک عادی',
    shortLabelEn: 'Analog',
    accentHex: '#38bdf8',
    descFa: 'قطعات بنیادین، نیمه‌هادی‌ها، آپ‌امپ و حسگرهای آنالوگ',
    descEn: 'Fundamental passives, semiconductors, Op-Amps & analog sensors',
  },
  {
    id: 'digital',
    labelFa: 'سیستم دیجیتال',
    labelEn: 'Digital Systems',
    shortLabelFa: 'سیستم دیجیتال',
    shortLabelEn: 'Digital',
    accentHex: '#a78bfa',
    descFa: 'گیت‌های منطقی، فلیپ‌فلاپ، شمارنده، شیفت‌رجیستر و نمایشگر',
    descEn: 'Logic gates, flip-flops, counters, shift registers & displays',
  },
  {
    id: 'power',
    labelFa: 'الکترونیک قدرت',
    labelEn: 'Power Electronics',
    shortLabelFa: 'الکترونیک قدرت',
    shortLabelEn: 'Power',
    accentHex: '#f59e0b',
    descFa: 'ماسفت، IGBT، تریستور، ترایاک، رگولاتور، ترانس و موتورها',
    descEn: 'MOSFETs, IGBT, SCR, TRIAC, regulators, transformers & motors',
  },
  {
    id: 'telecom',
    labelFa: 'الکترونیک مخابرات',
    labelEn: 'Telecom & RF',
    shortLabelFa: 'مخابرات و RF',
    shortLabelEn: 'Telecom / RF',
    accentHex: '#22d3ee',
    descFa: 'فیلتر RLC، کریستال کوارتز، واراکتور، تریمر RF و میکسر SA612',
    descEn: 'RLC filters, quartz crystal, varactor, RF trimmer & SA612 mixer',
  },
  {
    id: 'embedded',
    labelFa: 'الکترونیک ماژولی و میکروکنترلر',
    labelEn: 'Modules & MCU',
    shortLabelFa: 'ماژولی و MCU',
    shortLabelEn: 'Modules & MCU',
    accentHex: '#34d399',
    descFa: 'آردوینو، ESP32، نمایشگر OLED/LCD، RFID، حسگرها و عملگرها',
    descEn: 'Arduino, ESP32, OLED/LCD displays, RFID, sensors & actuators',
  },
  {
    id: 'instruments',
    labelFa: 'تجهیزات آزمایشگاهی',
    labelEn: 'Lab Instruments',
    shortLabelFa: 'تجهیزات',
    shortLabelEn: 'Instruments',
    accentHex: '#fbbf24',
    descFa: 'تور زوم سینمایی اسیلوسکوپ RIGOL، منبع تغذیه، ژنراتور AC و مولتی‌متر',
    descEn: 'Guided 3D zoom walkthroughs for RIGOL scope, PSU, AC source & DMM',
    separatorBefore: true,
  },
] as const;

export function getLearningTrackTabSpec(tab: LearningTrackTabId): LearningTrackTabSpec {
  return LEARNING_TRACK_TABS.find((t) => t.id === tab) ?? LEARNING_TRACK_TABS[0];
}

/** Curated commercial structural sub-models per component family (real parts only, zero ideal/blank) */
const LESSON_SUBMODEL_CATALOG_IDS: Readonly<Record<LearningComponentId, readonly string[]>> = {
  resistor: [
    ...PHASE48_FAMILY_CATALOG_IDS.resistors.slice(0, 7),
    'res-rf-50ohm-term',
    'res-array-sip8-10k',
  ],
  capacitor: [
    ...PHASE48_FAMILY_CATALOG_IDS.capacitors.slice(0, 7),
    'cap-trimmer-rf',
  ],
  inductor: [
    ...PHASE48_FAMILY_CATALOG_IDS.inductors.slice(0, 7),
    'xtal-16mhz',
  ],
  transformer: [...PHASE48_FAMILY_CATALOG_IDS.transformers.slice(0, 7)],
  diode: [
    ...PHASE48_FAMILY_CATALOG_IDS.diodes.slice(0, 7),
    'diode-varactor-bb139',
    'diode-tl431',
  ],
  led: ['led-red', 'led-green', 'led-blue', 'led-yellow', 'led-white', 'led-rgb-5mm'],
  bjt: [...PHASE48_FAMILY_CATALOG_IDS.bjt.slice(0, 7)],
  mosfet: [
    ...PHASE48_FAMILY_CATALOG_IDS.mosfet.slice(0, 7),
    'igbt-irg4bc20u',
    'scr-bt151',
    'triac-bta16',
  ],
  'ic-dip8': [
    ...PHASE48_FAMILY_CATALOG_IDS.opamp.slice(0, 7),
    'ic-ne555',
    'ic-sa612',
  ],
  potentiometer: ['pot-10k', 'pot-trimpot-3296'],
  fuse: ['fuse-250ma'],
  switch: ['sw-tactile'],
  'logic-gates': [
    'ic-74hc08',
    'ic-74hc00',
    'ic-74hc32',
    'ic-74hc04',
    'ic-74hc86',
    'ic-74hc595',
    'ic-74hc151',
    'ic-74hc244',
  ],
  'flipflop-74hc74': ['ic-74hc74'],
  'counter-74hc90': ['ic-74hc90'],
  'decoder-cd4511': ['ic-cd4511'],
  'counter-cd4026': ['ic-cd4026'],
  'seven-seg-5161as': ['display-7seg-5161as', 'display-7seg-bcd4'],
  'rgb-led': ['led-rgb-5mm'],
  'ldr-gl5528': ['sensor-ldr-gl5528'],
  'ntc-mf52': ['sensor-ntc-mf52'],
  'reg-lm7805': ['reg-lm7805', 'reg-lm7812', 'reg-lm317t', 'diode-tl431'],
  'battery-9v': ['battery-9v-6f22'],
  'switches-spdt-dip': ['sw-slide-spdt', 'sw-dip-4'],
  'motor-dc': [
    'motor-dc-fa130',
    'motor-dc-tt-gearbox',
    'motor-stepper-28byj48',
    'motor-bldc-fan-12v',
    'fan-mini-3010-5v',
    'fan-mini-2010-5v',
    'ic-l293d',
  ],
  'arduino-uno': ['arduino-uno-r3'],
  'esp32-devkit': ['esp32-devkit-v1'],
  hcsr04: ['sensor-hcsr04'],
  'dht22-soil-pir': ['sensor-dht22', 'sensor-pir-hcsr501', 'sensor-soil-moisture'],
  'rfid-rc522': ['rfid-rc522'],
  'lcd-oled-displays': ['oled-096-i2c', 'lcd-16x4-green'],
  'actuators-servo-relay-buzzer': ['actuator-servo-sg90', 'module-relay-1ch', 'actuator-buzzer-5v'],
};

function fmtVal(n: number | undefined, unit: string, fallback = '—'): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  const abs = Math.abs(n);
  if (unit === 'Hz') {
    if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 10e6 ? 0 : 1)} MHz`;
    if (abs >= 1e3) return `${(n / 1e3).toFixed(1)} kHz`;
    return `${n.toFixed(0)} Hz`;
  }
  if (unit === 'H') {
    if (abs >= 1) return `${n.toFixed(2)} H`;
    if (abs >= 1e-3) return `${(n * 1e3).toFixed(1)} mH`;
    if (abs >= 1e-6) return `${(n * 1e6).toFixed(1)} µH`;
    return `${(n * 1e9).toFixed(1)} nH`;
  }
  if (unit === 'F') {
    if (abs >= 1) return `${n.toFixed(2)} F`;
    if (abs >= 1e-3) return `${(n * 1e3).toFixed(0)} mF`;
    if (abs >= 1e-6) return `${(n * 1e6).toFixed(1)} µF`;
    if (abs >= 1e-9) return `${(n * 1e9).toFixed(1)} nF`;
    return `${(n * 1e12).toFixed(0)} pF`;
  }
  if (unit === 'Ω') {
    if (abs >= 1e6) return `${(n / 1e6).toFixed(1)} MΩ`;
    if (abs >= 1e3) return `${(n / 1e3).toFixed(1)} kΩ`;
    if (abs < 1) return `${(n * 1e3).toFixed(0)} mΩ`;
    return `${n.toFixed(abs < 10 ? 2 : 0)} Ω`;
  }
  if (unit === 'A') {
    if (abs < 1e-3) return `${(n * 1e6).toFixed(0)} µA`;
    if (abs < 1) return `${(n * 1e3).toFixed(0)} mA`;
    return `${n.toFixed(abs >= 10 ? 0 : 1)} A`;
  }
  if (unit === 'W') {
    if (abs < 1) return `${n.toFixed(2)} W`;
    return `${n.toFixed(abs >= 10 ? 0 : 1)} W`;
  }
  return `${n.toFixed(abs < 10 ? 2 : 0)} ${unit}`;
}

function buildSpecCols(lessonId: LearningComponentId, dev: CatalogDevice): Record<string, string> {
  const p = dev.defaultParams15;
  switch (lessonId) {
    case 'resistor':
      return {
        power: fmtVal(p.ratedPowerW, 'W'),
        tol: `±${p.tolerancePercent}%`,
        tcr: `±${Math.round(p.tempCoeffPpm)} ppm/°C`,
        ind: fmtVal(p.leadInductanceH, 'H'),
      };
    case 'capacitor':
      return {
        vmax: `${p.maxVoltageV} V`,
        esr: fmtVal(p.seriesResistanceRs, 'Ω'),
        esl: fmtVal(p.leadInductanceH, 'H'),
        temp: `${p.maxTempC} °C`,
      };
    case 'inductor':
      return {
        rdc: fmtVal(p.seriesResistanceRs, 'Ω'),
        imax: fmtVal(p.maxCurrentA, 'A'),
        cpar: fmtVal(p.parasiticCapF, 'F'),
        temp: `${p.maxTempC} °C`,
      };
    case 'transformer':
      return {
        ratio: dev.defaultValue,
        vmax: `${p.maxVoltageV} V`,
        power: fmtVal(p.ratedPowerW, 'W'),
        rs: fmtVal(p.seriesResistanceRs, 'Ω'),
      };
    case 'diode':
      return {
        vf: p.vRefV ? `${p.vRefV} V ref` : `${(p.forwardVoltageV ?? 0.7).toFixed(2)} V`,
        vmax: `${p.maxVoltageV} V`,
        imax: fmtVal(p.maxCurrentA, 'A'),
        cj: fmtVal(p.parasiticCapF, 'F'),
      };
    case 'bjt':
      return {
        pol: (p.bjtPolarity ?? 'npn').toUpperCase(),
        beta: `${Math.round(p.beta ?? 150)}`,
        vceo: `${p.maxVoltageV} V`,
        ic: fmtVal(p.maxCurrentA, 'A'),
      };
    case 'mosfet':
      return {
        vth: `${(p.vthV ?? p.forwardVoltageV ?? 1.5).toFixed(1)} V`,
        rds: fmtVal(p.rdsOnOhms ?? p.seriesResistanceRs, 'Ω'),
        vmax: `${p.maxVoltageV} V`,
        imax: fmtVal(p.maxCurrentA, 'A'),
      };
    case 'ic-dip8':
      return {
        gbw: p.gbwHz ? fmtVal(p.gbwHz, 'Hz') : dev.defaultValue,
        sr: p.slewRateVUs ? `${p.slewRateVUs} V/µs` : '—',
        vsup: `±${Math.round(p.maxVoltageV / 2)} V`,
        pkg: dev.packageName,
      };
    case 'motor-dc':
      return {
        vnom: `${p.maxVoltageV} V`,
        imax: fmtVal(p.maxCurrentA, 'A'),
        power: fmtVal(p.ratedPowerW, 'W'),
        pkg: dev.packageName,
      };
    case 'reg-lm7805':
      return {
        vout: dev.defaultValue,
        vinMax: `${p.maxVoltageV} V`,
        imax: fmtVal(p.maxCurrentA, 'A'),
        pkg: dev.packageName,
      };
    case 'logic-gates':
      return {
        vcc: `${p.maxVoltageV} V max`,
        iout: fmtVal(p.maxCurrentA, 'A'),
        fmax: dev.defaultValue,
        pkg: dev.packageName,
      };
    default:
      return {
        rating: dev.defaultValue,
        vmax: `${p.maxVoltageV} V`,
        imax: fmtVal(p.maxCurrentA, 'A'),
        pkg: dev.packageName,
      };
  }
}

/**
 * Build a clean, word-boundary-safe sub-model subtitle.
 * Strips parenthetical suffixes and redundant part-number echoes (e.g. "مدل BD139" / "TIP120")
 * because `partNumber` is already rendered prominently next to the subtitle.
 */
export function buildCleanSubModelShortLabel(
  rawName: string,
  partNumber: string,
  maxLen: number
): string {
  let clean = rawName.split('(')[0].trim();

  if (partNumber) {
    const escapedPart = partNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean
      .replace(new RegExp(`(?:\\s*مدل)?\\s*${escapedPart}\\b`, 'gi'), '')
      .trim();
  }
  clean = clean.replace(/\s+مدل\s*$/u, '').replace(/[·•\-–—:،,]+\s*$/u, '').trim();

  if (clean.length <= maxLen) return clean || partNumber;

  const sliced = clean.slice(0, maxLen + 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const bounded = (
    lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : clean.slice(0, maxLen)
  )
    .replace(/\s+مدل\s*$/u, '')
    .replace(/[·•\-–—:،,]+\s*$/u, '')
    .trim();
  return bounded ? `${bounded}…` : partNumber;
}

function makeSubModelItem(lessonId: LearningComponentId, dev: CatalogDevice): LearningSubModelItem {
  const shortFa = buildCleanSubModelShortLabel(dev.nameFa, dev.partNumber, 38);
  const shortEn = buildCleanSubModelShortLabel(dev.nameEn, dev.partNumber, 34);
  return {
    catalogId: dev.id,
    partNumber: dev.partNumber,
    glbPath: dev.glbPath,
    shortLabelFa: shortFa || dev.partNumber,
    shortLabelEn: shortEn || dev.partNumber,
    pointFa: dev.engineeringPointFa ?? dev.applicationTagFa ?? dev.descriptionFa,
    pointEn: dev.engineeringPointEn ?? dev.applicationTagEn ?? dev.descriptionEn,
    packageName: dev.packageName,
    primarySubTracks: dev.primarySubTracks ?? ['analog'],
    datasheetSummaryFa: dev.datasheetSummaryFa,
    datasheetSummaryEn: dev.datasheetSummaryEn,
    specCols: buildSpecCols(lessonId, dev),
  };
}

const subModelCache = new Map<string, LearningSubModelItem[]>();

/**
 * Resolve all structurally distinct commercial sub-models for a given lesson family.
 * When `preferredTrack` is provided (e.g. `'power'` or `'telecom'`), parts tagged for that
 * track are prioritized to the front while keeping all family sub-models selectable.
 */
export function getSubModelsForLesson(
  lessonId: LearningComponentId,
  preferredTrack?: LearningTrackTabId
): LearningSubModelItem[] {
  const cacheKey = `${lessonId}::${preferredTrack ?? 'default'}`;
  const cached = subModelCache.get(cacheKey);
  if (cached) return cached;

  const ids = LESSON_SUBMODEL_CATALOG_IDS[lessonId] ?? [];
  const items: LearningSubModelItem[] = [];
  for (const cid of ids) {
    const dev = getCatalogDevice(cid);
    if (!dev) continue;
    items.push(makeSubModelItem(lessonId, dev));
  }

  if (preferredTrack && preferredTrack !== 'instruments' && items.length > 1) {
    const tr = preferredTrack as ElectronicsSubTrackId;
    items.sort((a, b) => {
      const aMatch = a.primarySubTracks.includes(tr) ? 0 : 1;
      const bMatch = b.primarySubTracks.includes(tr) ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  subModelCache.set(cacheKey, items);
  return items;
}
