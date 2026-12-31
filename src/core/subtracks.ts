/**
 * CircuitLoft — 6-Sub-Track Electronics Architecture & URL Deep-Link Contracts
 *
 * Partitions CircuitLoft (Electronics) into 6 cleanly isolated sub-workspaces:
 *  1. `analog`         — Core & Analog Electronics (active)
 *  2. `telecom`        — Telecom & RF Electronics (active -> WaveCraft / Telecom Studio)
 *  3. `power`          — Power Electronics (active -> Power Studio)
 *  4. `digital`        — Digital Systems & PCB Design (active, PCB-emphasized -> Digital Studio)
 *  5. `embedded`       — Embedded Systems & MCU / IoT (secondary isolated track for Arduino/ESP32)
 *  6. `bioelectronics` — Bioelectronics & Medical (prepared comingSoon space)
 */

import type { StudioLang, StudioTheme } from './types';

export type ElectronicsSubTrackId =
  | 'analog'
  | 'telecom'
  | 'power'
  | 'digital'
  | 'embedded'
  | 'bioelectronics';

export type TargetStudioId = 'telecom' | 'power' | 'digital';

export type SubTrackStatus = 'active' | 'secondary' | 'comingSoon';

export interface SubTrackSpec {
  id: ElectronicsSubTrackId;
  titleFa: string;
  titleEn: string;
  shortTitleFa: string;
  shortTitleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  accentHex: string;
  status: SubTrackStatus;
  iconKind: 'analog' | 'telecom' | 'power' | 'digital' | 'embedded' | 'bioelectronics';
  /** When true (Digital Systems), PCB Studio is visually highlighted as a core workflow stage */
  emphasizePcb: boolean;
  /** Optional sibling studio receiving packaged Black-Box modules from this sub-track */
  targetStudio?: TargetStudioId;
  comingSoonNoteFa?: string;
  comingSoonNoteEn?: string;
}

export const DEFAULT_SUBTRACK_ID: ElectronicsSubTrackId = 'analog';

export const ELECTRONICS_SUBTRACKS: readonly SubTrackSpec[] = [
  {
    id: 'analog',
    titleFa: 'الکترونیک (آنالوگ و پایه)',
    titleEn: 'Electronics (Analog & Core)',
    shortTitleFa: 'آنالوگ',
    shortTitleEn: 'Analog',
    subtitleFa: 'مبانی مدار، مقاومت، فیلتر RC/فعال، دیود، ترانزیستور BJT، آپ‌امپ، پل وتستون و کلاس AB',
    subtitleEn: 'Circuit fundamentals, RC & active filters, diodes, BJT stages, Op-Amps, Wheatstone bridge & Class-AB',
    accentHex: '#38bdf8',
    status: 'active',
    iconKind: 'analog',
    emphasizePcb: false,
  },
  {
    id: 'telecom',
    titleFa: 'الکترونیک مخابرات و RF',
    titleEn: 'Telecom & RF Electronics',
    shortTitleFa: 'مخابرات',
    shortTitleEn: 'Telecom',
    subtitleFa: 'فیلترهای RLC، تشدید، تضعیف‌کننده ۵۰ اهم، آشکارساز AM، تقویت‌کننده RF و بلک‌باکس مخابراتی',
    subtitleEn: 'RLC filters, resonance, 50Ω pads, AM detectors, wideband amps & RF Black-Boxes',
    accentHex: '#a855f7',
    status: 'active',
    iconKind: 'telecom',
    emphasizePcb: false,
    targetStudio: 'telecom',
  },
  {
    id: 'power',
    titleFa: 'الکترونیک قدرت',
    titleEn: 'Power Electronics',
    shortTitleFa: 'قدرت',
    shortTitleEn: 'Power',
    subtitleFa: 'یکسوساز پل DB107، رگولاتورهای LM7805/LM317، ماسفت قدرت، شنت کلوین و آنالیز حرارتی FLIR',
    subtitleEn: 'Bridge rectifiers, LM7805/LM317 supplies, power MOSFETs, Kelvin shunts & FLIR thermal',
    accentHex: '#f97316',
    status: 'active',
    iconKind: 'power',
    emphasizePcb: false,
    targetStudio: 'power',
  },
  {
    id: 'digital',
    titleFa: 'سیستم دیجیتال و طراحی PCB',
    titleEn: 'Digital Systems & PCB',
    shortTitleFa: 'دیجیتال',
    shortTitleEn: 'Digital',
    subtitleFa: 'مدار منطقی 74HCxx، فلیپ‌فلاپ، شمارنده، دیکدر سون‌سگمنت، ساعت دیجیتال و طراحی PCB',
    subtitleEn: '74HCxx CMOS logic, flip-flops, counters, 7-seg decoders, digital clock & PCB layout',
    accentHex: '#34d399',
    status: 'active',
    iconKind: 'digital',
    emphasizePcb: true,
    targetStudio: 'digital',
  },
  {
    id: 'embedded',
    titleFa: 'سیستم‌های نهفته و میکروکنترلر (IoT)',
    titleEn: 'Embedded & MCU (IoT)',
    shortTitleFa: 'نهفته / IoT',
    shortTitleEn: 'Embedded',
    subtitleFa: 'آردوینو Uno، ESP32، کدنویسی C++، رادار اولتراسونیک سه‌بعدی، نمایشگر OLED/LCD و RFID',
    subtitleEn: 'Arduino Uno & ESP32 C++ firmware, 3D raycast sonar, OLED/LCD, RFID & smart automation',
    accentHex: '#f59e0b',
    status: 'secondary',
    iconKind: 'embedded',
    emphasizePcb: false,
  },
  {
    id: 'bioelectronics',
    titleFa: 'بیوالکترونیک و پزشکی',
    titleEn: 'Bioelectronics & Medical',
    shortTitleFa: 'بیوالکترونیک',
    shortTitleEn: 'Bio',
    subtitleFa: 'تقویت‌کننده ابزاردقیق ECG/EMG، فیلتر ناچ ۵۰ هرتز و پالس‌اکسیمتر نوری',
    subtitleEn: 'ECG/EMG instrumentation amplifiers, 50/60 Hz notch filters & optical pulse oximetry',
    accentHex: '#f43f5e',
    status: 'comingSoon',
    iconKind: 'bioelectronics',
    emphasizePcb: false,
    comingSoonNoteFa:
      'بخش بیوالکترونیک و مهندسی پزشکی در ساختار ۶تایی CircuitLoft آماده است و بسته آزمایشگاه‌های ECG/EMG و پالس‌اکسیمتر به‌زودی در این زیرمجموعه منتشر می‌شود.',
    comingSoonNoteEn:
      'The Bioelectronics & Medical sub-workspace is provisioned and its ECG/EMG, notch filter, and optical pulse-oximetry lab pack is coming soon.',
  },
];

export const PRIMARY_SUBTRACKS: readonly SubTrackSpec[] = ELECTRONICS_SUBTRACKS.filter(
  (t) => t.status === 'active'
);

export const SUPPLEMENTAL_SUBTRACKS: readonly SubTrackSpec[] = ELECTRONICS_SUBTRACKS.filter(
  (t) => t.status !== 'active'
);

const SUBTRACK_MAP: ReadonlyMap<ElectronicsSubTrackId, SubTrackSpec> = new Map(
  ELECTRONICS_SUBTRACKS.map((spec) => [spec.id, spec])
);

const VALID_SUBTRACK_IDS = new Set<string>(ELECTRONICS_SUBTRACKS.map((s) => s.id));
const VALID_TARGET_STUDIOS = new Set<string>(['telecom', 'power', 'digital']);

export function isElectronicsSubTrackId(value: string | null | undefined): value is ElectronicsSubTrackId {
  return Boolean(value && VALID_SUBTRACK_IDS.has(value));
}

export function isTargetStudioId(value: string | null | undefined): value is TargetStudioId {
  return Boolean(value && VALID_TARGET_STUDIOS.has(value));
}

export function getSubTrackSpec(id: ElectronicsSubTrackId): SubTrackSpec {
  return SUBTRACK_MAP.get(id) ?? ELECTRONICS_SUBTRACKS[0];
}

/** Isolated per-sub-track auto-save key in localStorage */
export function getAutoSaveKeyForSubTrack(track: ElectronicsSubTrackId): string {
  return `voltcraft_autosave_v2_${track}`;
}

export interface TargetStudioMeta {
  id: TargetStudioId;
  titleFa: string;
  titleEn: string;
  shortFa: string;
  shortEn: string;
  accentHex: string;
}

export const TARGET_STUDIO_META: Readonly<Record<TargetStudioId, TargetStudioMeta>> = {
  telecom: {
    id: 'telecom',
    titleFa: 'استودیو مخابرات (WaveCraft)',
    titleEn: 'Telecom Studio (WaveCraft)',
    shortFa: 'مخابرات',
    shortEn: 'Telecom',
    accentHex: '#a855f7',
  },
  power: {
    id: 'power',
    titleFa: 'استودیو قدرت',
    titleEn: 'Power Studio',
    shortFa: 'قدرت',
    shortEn: 'Power',
    accentHex: '#f97316',
  },
  digital: {
    id: 'digital',
    titleFa: 'استودیو سیستم دیجیتال',
    titleEn: 'Digital Systems Studio',
    shortFa: 'سیستم دیجیتال',
    shortEn: 'Digital Studio',
    accentHex: '#34d399',
  },
};

export interface ParsedStudioUrlParams {
  track: ElectronicsSubTrackId | null;
  initialViewMode: 'workbench' | 'schematic' | 'pcb' | 'learning' | null;
  labId: string | null;
  lang: StudioLang | null;
  theme: StudioTheme | null;
  returnStudio: TargetStudioId | null;
}

/**
 * Parse CircuitLoft URL query parameters cleanly for portal / cross-studio deep links:
 * - `?track=analog|telecom|power|digital|embedded|bioelectronics` (also accepts `?subtrack=...`)
 * - `?mode=analog|digital|embedded|pcb|schematic|pspice|learning` (backward-compatible portal alias)
 * - `?lab=<labId>`
 * - `?lang=fa|en` & `?theme=dark|light`
 * - `?returnStudio=telecom|power|digital` (also accepts `?from=telecom|power|digital`)
 */
export function parseStudioUrlQuery(search: string): ParsedStudioUrlParams {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  const rawTrack = (params.get('track') ?? params.get('subtrack') ?? '').trim().toLowerCase();
  const rawMode = (params.get('mode') ?? '').trim().toLowerCase();
  const rawLab = (params.get('lab') ?? '').trim();
  const rawLang = (params.get('lang') ?? '').trim().toLowerCase();
  const rawTheme = (params.get('theme') ?? '').trim().toLowerCase();
  const rawReturn = (params.get('returnStudio') ?? params.get('from') ?? '').trim().toLowerCase();

  let track: ElectronicsSubTrackId | null = isElectronicsSubTrackId(rawTrack) ? rawTrack : null;
  let initialViewMode: 'workbench' | 'schematic' | 'pcb' | 'learning' | null = null;

  if (rawMode === 'pcb') {
    initialViewMode = 'pcb';
  } else if (rawMode === 'schematic' || rawMode === 'pspice') {
    initialViewMode = 'schematic';
  } else if (rawMode === 'learning') {
    initialViewMode = 'learning';
  } else if (!track && isElectronicsSubTrackId(rawMode)) {
    track = rawMode;
  }

  const lang: StudioLang | null = rawLang === 'fa' || rawLang === 'en' ? rawLang : null;
  const theme: StudioTheme | null = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : null;
  const returnStudio: TargetStudioId | null = isTargetStudioId(rawReturn) ? rawReturn : null;

  return {
    track,
    initialViewMode,
    labId: rawLab || null,
    lang,
    theme,
    returnStudio,
  };
}
