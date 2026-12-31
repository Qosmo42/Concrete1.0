/**
 * CircuitLoft — Core Contracts (Phase 1 + Phase 2 Physics & 15-Factor Standard)
 *
 * Supports:
 * - 3-Level Fidelity ('ideal' | 'semi-ideal' | 'realistic')
 * - 15 Standard Engineering Parameters on every component (Electrical, HF Parasitics, Thermal, Noise)
 * - Live MNA DC + Transient Simulation Engine with Real Short-Circuit & Burnout
 * - Live SignalSourceProvider driving RIGOL DS1054Z from real simulated waveforms
 * - Future Black-Box Subcircuit Co-Simulation (Telecom, Power, Digital, Control)
 */

export type AppMode = 'workbench' | 'learning' | 'schematic' | 'pcb';

export type PortDomain =
  | 'analog'
  | 'digital'
  | 'rf'
  | 'signal'
  | 'mechanical'
  | 'thermal';

export type PortDirection =
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'power'
  | 'passive';

export interface PortSpec {
  /** Stable port identifier inside the device or subcircuit (e.g. '1', '2', 'E', 'B', 'C', 'G', 'D', 'S', 'CH1') */
  id: string;
  /** Human-readable name (e.g. 'Emitter', 'Gate', 'Anode', 'Lead 1') */
  name: string;
  /** Compact engineering label for 2D/3D pin tags (always rendered LTR) */
  shortLabel: string;
  domain: PortDomain;
  direction: PortDirection;
  /** Characteristic or input impedance in Ohms (e.g. 50 for RF, 1e6 for scope CH) */
  impedanceOhms?: number;
  polarity?: 'positive' | 'negative' | 'neutral';
  /** Rigid multi-pin offset in standard 2.54 mm breadboard pitch units (default 0) */
  pinOffsetCols?: number;
  pinOffsetRows?: number;
}

export type FidelityMode = 'ideal' | 'semi-ideal' | 'realistic';

/** Defines whether a catalog part is a theoretical Ideal part or a Real 15-factor Datasheet part */
export type DatasheetKind = 'ideal' | 'real';

export type SimulationDomain = 'dc' | 'ac' | 'transient' | 'fft';

export type RigolChannelId = 1 | 2 | 3 | 4;

export type RigolMeasurementId =
  | 'vpp'
  | 'vmax'
  | 'vmin'
  | 'vamp'
  | 'vtop'
  | 'vbase'
  | 'vavg'
  | 'vrms'
  | 'freq'
  | 'period'
  | 'duty'
  | 'negDuty'
  | 'posWidth'
  | 'rise'
  | 'fall';

export interface RigolMeasurementSpec {
  id: RigolMeasurementId;
  shortLabel: string;
  labelEn: string;
  labelFa: string;
  unit: string;
}

export const RIGOL_MEASUREMENT_CATALOG: readonly RigolMeasurementSpec[] = [
  { id: 'vpp', shortLabel: 'Vpp', labelEn: 'Peak-to-Peak', labelFa: 'پیک تا پیک', unit: 'V' },
  { id: 'vmax', shortLabel: 'Vmax', labelEn: 'Maximum', labelFa: 'حداکثر ولتاژ', unit: 'V' },
  { id: 'vmin', shortLabel: 'Vmin', labelEn: 'Minimum', labelFa: 'حداقل ولتاژ', unit: 'V' },
  { id: 'vamp', shortLabel: 'Vamp', labelEn: 'Amplitude', labelFa: 'دامنه', unit: 'V' },
  { id: 'vtop', shortLabel: 'Vtop', labelEn: 'Top Voltage', labelFa: 'سطح بالا (Top)', unit: 'V' },
  { id: 'vbase', shortLabel: 'Vbase', labelEn: 'Base Voltage', labelFa: 'سطح پایین (Base)', unit: 'V' },
  { id: 'vavg', shortLabel: 'Vavg', labelEn: 'Average (DC)', labelFa: 'میانگین (DC)', unit: 'V' },
  { id: 'vrms', shortLabel: 'Vrms', labelEn: 'True RMS', labelFa: 'مؤثر (RMS)', unit: 'V' },
  { id: 'freq', shortLabel: 'Freq', labelEn: 'Frequency', labelFa: 'فرکانس', unit: 'Hz' },
  { id: 'period', shortLabel: 'Period', labelEn: 'Period', labelFa: 'دوره تناوب', unit: 's' },
  { id: 'duty', shortLabel: 'Duty+', labelEn: 'Positive Duty', labelFa: 'دیوتی سایکل (+)', unit: '%' },
  { id: 'negDuty', shortLabel: 'Duty-', labelEn: 'Negative Duty', labelFa: 'دیوتی سایکل (−)', unit: '%' },
  { id: 'posWidth', shortLabel: '+Width', labelEn: 'Positive Width', labelFa: 'عرض پالس مثبت', unit: 's' },
  { id: 'rise', shortLabel: 'Rise', labelEn: 'Rise Time', labelFa: 'زمان صعود', unit: 's' },
  { id: 'fall', shortLabel: 'Fall', labelEn: 'Fall Time', labelFa: 'زمان نزول', unit: 's' },
];

export const DEFAULT_RIGOL_MEASUREMENTS: RigolMeasurementId[] = ['vpp', 'freq', 'vavg', 'vrms'];
export const MAX_RIGOL_MEASUREMENTS = 6;

export type LedColorId = 'red' | 'green' | 'blue' | 'yellow' | 'white';

/** Phase 16: Multi-color emissive segment palette for 5161AS & BCD4 7-segment LED displays */
export type SevenSegColorId = 'red' | 'green' | 'blue' | 'amber' | 'cyan' | 'white';

export const SEVEN_SEG_COLOR_HEX: Record<SevenSegColorId, string> = {
  red: '#ff2b2b',
  green: '#22ff66',
  blue: '#3b82f6',
  amber: '#ffaa00',
  cyan: '#22d3ee',
  white: '#f8fafc',
};

export const SEVEN_SEG_COLORS: readonly SevenSegColorId[] = [
  'red',
  'green',
  'blue',
  'amber',
  'cyan',
  'white',
];

export function resolveSevenSegColor(
  segmentColor?: unknown,
  ledColor?: unknown
): SevenSegColorId {
  const raw = typeof segmentColor === 'string' ? segmentColor : typeof ledColor === 'string' ? ledColor : 'red';
  if (raw === 'yellow') return 'amber';
  if (
    raw === 'red' ||
    raw === 'green' ||
    raw === 'blue' ||
    raw === 'amber' ||
    raw === 'cyan' ||
    raw === 'white'
  ) {
    return raw;
  }
  return 'red';
}

export type BurnReason =
  | 'overtemp'
  | 'overcurrent'
  | 'overvoltage'
  | 'reverse_polarity'
  | 'fuse_blown'
  | 'short_circuit';

/**
 * 15 Standard Engineering Parameters on EVERY electronic component,
 * grouped into 4 engineering domains: Electrical, HF/Maxwell Parasitics,
 * Thermal/Burnout, and Physical Noise, plus optional device-specific parameters.
 */
export interface ComponentParameters15 {
  // ---- Electrical (5 groups: Nominal, Tolerance, Rs, R_leak, V_max & I_max) ----
  nominalValue: number;
  tolerancePercent: number;
  seriesResistanceRs: number;
  parallelLeakageR: number;
  maxVoltageV: number;
  maxCurrentA: number;

  // ---- HF / Maxwell Parasitics (3) ----
  parasiticCapF: number;
  leadInductanceH: number;
  hfCouplingFactor: number;

  // ---- Thermal & Burnout (4 groups: Rated Power, R_th, C_th, T_max & Temp Coeff) ----
  ratedPowerW: number;
  thermalResistanceCPerW: number;
  thermalCapacitanceJPerC: number;
  maxTempC: number;
  tempCoeffPpm: number;

  // ---- Physical Noise (3) ----
  thermalNoiseFactor: number;
  shotNoiseFactor: number;
  flickerNoiseFactor: number;

  // ---- Optional Component-Specific Physics Extras ----
  ledColor?: LedColorId;
  /** Phase 16: Multi-color tint for 7-segment displays (red/green/blue/amber/cyan/white) */
  sevenSegColor?: SevenSegColorId;
  forwardVoltageV?: number;
  zenerVoltageV?: number;
  beta?: number;
  vthV?: number;
  kn?: number;
  turnsRatio?: number;
  wiperPosition?: number;
  switchClosed?: boolean;
  fuseCurrentA?: number;
  opampGain?: number;
  vSatMarginV?: number;
  /** Phase 14: GL5528 LDR illuminance in lux (1..1000) */
  lightLux?: number;
  /** Phase 14: MF52-103 NTC thermistor ambient temperature in °C (-10..100) */
  ambientTempC?: number;
  /** Phase 48: 10-Parameter Family Datasheet specialized engineering fields */
  rippleCurrentA?: number;
  saturationCurrentA?: number;
  coreFreqMaxHz?: number;
  reverseRecoveryNs?: number;
  breakdownVoltageV?: number;
  fTransitionHz?: number;
  rdsOnOhms?: number;
  gbwHz?: number;
  slewRateVUs?: number;
  inputOffsetMv?: number;
  bjtPolarity?: 'npn' | 'pnp';
  mosfetChannel?: 'nch' | 'pch';
  tvsBidirectional?: boolean;
  /** Phase 52: Specialty sub-track engineering parameters (SCR/TRIAC, Varactor, Trimmer, Crystal BVD, TL431) */
  gateTriggerCurrentA?: number;
  holdingCurrentA?: number;
  varactorGradingM?: number;
  varactorVjV?: number;
  trimmerMinCapF?: number;
  trimmerMaxCapF?: number;
  crystalMotionalLH?: number;
  crystalMotionalCF?: number;
  crystalShuntC0F?: number;
  crystalEsrOhms?: number;
  vRefV?: number;
  /** Phase 53 & 54: Optocouplers, JFET, Audio, Sensors, Relays & RF Antennas */
  resonantFreqHz?: number;
  antennaGainDbi?: number;
  antennaQ?: number;
  radiationResistanceOhm?: number;
  jfetIdssA?: number;
  jfetVpV?: number;
  ctrPercent?: number;
  micSignalMv?: number;
  magneticFieldActive?: boolean;
}

export type NumericParam15Key =
  | 'nominalValue'
  | 'tolerancePercent'
  | 'seriesResistanceRs'
  | 'parallelLeakageR'
  | 'maxVoltageV'
  | 'maxCurrentA'
  | 'parasiticCapF'
  | 'leadInductanceH'
  | 'hfCouplingFactor'
  | 'ratedPowerW'
  | 'thermalResistanceCPerW'
  | 'thermalCapacitanceJPerC'
  | 'maxTempC'
  | 'tempCoeffPpm'
  | 'thermalNoiseFactor'
  | 'shotNoiseFactor'
  | 'flickerNoiseFactor'
  | 'forwardVoltageV'
  | 'zenerVoltageV'
  | 'beta'
  | 'vthV'
  | 'kn'
  | 'turnsRatio'
  | 'wiperPosition'
  | 'fuseCurrentA'
  | 'opampGain'
  | 'vSatMarginV'
  | 'lightLux'
  | 'ambientTempC'
  | 'rippleCurrentA'
  | 'saturationCurrentA'
  | 'coreFreqMaxHz'
  | 'reverseRecoveryNs'
  | 'breakdownVoltageV'
  | 'fTransitionHz'
  | 'rdsOnOhms'
  | 'gbwHz'
  | 'slewRateVUs'
  | 'inputOffsetMv'
  | 'gateTriggerCurrentA'
  | 'holdingCurrentA'
  | 'varactorGradingM'
  | 'varactorVjV'
  | 'trimmerMinCapF'
  | 'trimmerMaxCapF'
  | 'crystalMotionalLH'
  | 'crystalMotionalCF'
  | 'crystalShuntC0F'
  | 'crystalEsrOhms'
  | 'vRefV'
  | 'resonantFreqHz'
  | 'antennaGainDbi'
  | 'antennaQ'
  | 'radiationResistanceOhm'
  | 'jfetIdssA'
  | 'jfetVpV'
  | 'ctrPercent'
  | 'micSignalMv';

export type ElectronicsFamilyId =
  | 'resistors'
  | 'capacitors'
  | 'inductors'
  | 'transformers'
  | 'diodes'
  | 'bjt'
  | 'mosfet'
  | 'opamp';

export const ELECTRONICS_FAMILY_IDS: readonly ElectronicsFamilyId[] = Object.freeze([
  'resistors',
  'capacitors',
  'inductors',
  'transformers',
  'diodes',
  'bjt',
  'mosfet',
  'opamp',
]);

export type Param15GroupId = 'electrical' | 'parasitics' | 'thermal' | 'noise';

export interface Param15FieldSpec {
  key: NumericParam15Key;
  group: Param15GroupId;
  labelEn: string;
  labelFa: string;
  symbol: string;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
}

/** Canonical metadata for the 4 Inspector 15-Factor tabs */
export const PARAM15_FIELDS: readonly Param15FieldSpec[] = [
  // Electrical
  { key: 'nominalValue', group: 'electrical', labelEn: 'Nominal Value', labelFa: 'مقدار نامی', symbol: 'Val', unit: '', min: 0 },
  { key: 'tolerancePercent', group: 'electrical', labelEn: 'Tolerance', labelFa: 'تلرانس ساخت', symbol: '±%', unit: '%', min: 0, max: 50, step: 0.5 },
  { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'Series Resistance / ESR', labelFa: 'مقاومت سری (Rs/ESR)', symbol: 'Rs', unit: 'Ω', min: 0 },
  { key: 'parallelLeakageR', group: 'electrical', labelEn: 'Leakage Resistance', labelFa: 'مقاومت نشتی موازی', symbol: 'R_leak', unit: 'Ω', min: 1 },
  { key: 'maxVoltageV', group: 'electrical', labelEn: 'Max Rated Voltage', labelFa: 'حداکثر ولتاژ مجاز', symbol: 'V_max', unit: 'V', min: 0.1 },
  { key: 'maxCurrentA', group: 'electrical', labelEn: 'Max Rated Current', labelFa: 'حداکثر جریان مجاز', symbol: 'I_max', unit: 'A', min: 0.0001 },

  // HF / Maxwell Parasitics
  { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Parasitic Capacitance', labelFa: 'خازن پارازیتیک پایه', symbol: 'C_p', unit: 'F', min: 0 },
  { key: 'leadInductanceH', group: 'parasitics', labelEn: 'Lead Inductance', labelFa: 'اندوکتانس پایه‌ها', symbol: 'L_p', unit: 'H', min: 0 },
  { key: 'hfCouplingFactor', group: 'parasitics', labelEn: 'HF Coupling Factor', labelFa: 'ضریب کوپلاژ فرکانس بالا', symbol: 'k_HF', unit: '', min: 0, max: 1, step: 0.05 },

  // Thermal & Burnout
  { key: 'ratedPowerW', group: 'thermal', labelEn: 'Rated Power', labelFa: 'توان نامی مجاز', symbol: 'P_max', unit: 'W', min: 0.001 },
  { key: 'thermalResistanceCPerW', group: 'thermal', labelEn: 'Thermal Resistance', labelFa: 'مقاومت حرارتی', symbol: 'R_th', unit: '°C/W', min: 0.1 },
  { key: 'thermalCapacitanceJPerC', group: 'thermal', labelEn: 'Thermal Capacitance', labelFa: 'ظرفیت حرارتی', symbol: 'C_th', unit: 'J/°C', min: 0.001 },
  { key: 'maxTempC', group: 'thermal', labelEn: 'Max Junction Temp', labelFa: 'حداکثر دمای مجاز', symbol: 'T_max', unit: '°C', min: 40, max: 400 },
  { key: 'tempCoeffPpm', group: 'thermal', labelEn: 'Temp Coefficient', labelFa: 'ضریب دمایی', symbol: 'TC', unit: 'ppm/°C' },

  // Physical Noise
  { key: 'thermalNoiseFactor', group: 'noise', labelEn: 'Thermal Noise (Johnson)', labelFa: 'نویز حرارتی (جانسون)', symbol: 'N_th', unit: '×', min: 0, max: 10, step: 0.1 },
  { key: 'shotNoiseFactor', group: 'noise', labelEn: 'Shot Noise', labelFa: 'نویز شات (Shot)', symbol: 'N_sh', unit: '×', min: 0, max: 10, step: 0.1 },
  { key: 'flickerNoiseFactor', group: 'noise', labelEn: '1/f Flicker Noise', labelFa: 'نویز فلیکر 1/f', symbol: 'N_1/f', unit: '×', min: 0, max: 10, step: 0.1 },
];

/**
 * Phase 48: Canonical 10-Parameter Family Datasheet Definitions for all 8 Core Electronics Families.
 * Each family exposes EXACTLY 10 domain-authentic engineering parameters wired directly to MNA/PSpice.
 */
export const ELECTRONICS_FAMILY_DATASHEET_FIELDS: Readonly<
  Record<ElectronicsFamilyId, readonly Param15FieldSpec[]>
> = Object.freeze({
  resistors: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'nominalValue', group: 'electrical', labelEn: 'Nominal Resistance', labelFa: 'مقاومت نامی', symbol: 'R', unit: 'Ω', min: 0.0001 },
    { key: 'tolerancePercent', group: 'electrical', labelEn: 'Tolerance', labelFa: 'تلورانس ساخت', symbol: '±%', unit: '%', min: 0.01, max: 50, step: 0.5 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Power Rating', labelFa: 'توان نامی', symbol: 'P_max', unit: 'W', min: 0.01 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Max Working Voltage', labelFa: 'حداکثر ولتاژ کاری', symbol: 'V_max', unit: 'V', min: 1 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Max Current / Fuse Limit', labelFa: 'حداکثر جریان / فیوز', symbol: 'I_max', unit: 'A', min: 0.001 },
    { key: 'tempCoeffPpm', group: 'thermal', labelEn: 'Temp Coefficient (TCR)', labelFa: 'ضریب دمایی (TCR)', symbol: 'TCR', unit: 'ppm/°C' },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Operating Temp', labelFa: 'حداکثر دمای مجاز', symbol: 'T_max', unit: '°C', min: 50, max: 400 },
    { key: 'thermalResistanceCPerW', group: 'thermal', labelEn: 'Thermal Resistance', labelFa: 'مقاومت حرارتی', symbol: 'R_th', unit: '°C/W', min: 1 },
    { key: 'leadInductanceH', group: 'parasitics', labelEn: 'Parasitic Inductance', labelFa: 'اندوکتانس پارازیتی', symbol: 'L_p', unit: 'H', min: 0 },
    { key: 'thermalNoiseFactor', group: 'noise', labelEn: 'Excess / Thermal Noise', labelFa: 'ضریب نویز حرارتی', symbol: 'N_th', unit: '×', min: 0, max: 10, step: 0.1 },
  ]),
  capacitors: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'nominalValue', group: 'electrical', labelEn: 'Capacitance', labelFa: 'ظرفیت خازن', symbol: 'C', unit: 'F', min: 1e-13 },
    { key: 'tolerancePercent', group: 'electrical', labelEn: 'Tolerance', labelFa: 'تلورانس', symbol: '±%', unit: '%', min: 0.1, max: 80, step: 1 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Rated Working Voltage', labelFa: 'ولتاژ کاری مجاز', symbol: 'V_DC', unit: 'V', min: 1 },
    { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'Equivalent Series Resistance', labelFa: 'مقاومت سری معادل (ESR)', symbol: 'ESR', unit: 'Ω', min: 0.0001 },
    { key: 'parallelLeakageR', group: 'electrical', labelEn: 'Leakage / Insulation R', labelFa: 'مقاومت نشتی / عایقی', symbol: 'R_leak', unit: 'Ω', min: 100 },
    { key: 'leadInductanceH', group: 'parasitics', labelEn: 'Equivalent Series Inductance', labelFa: 'اندوکتانس سری (ESL)', symbol: 'ESL', unit: 'H', min: 0 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Operating Temp', labelFa: 'حداکثر دمای کاری', symbol: 'T_max', unit: '°C', min: 55, max: 200 },
    { key: 'tempCoeffPpm', group: 'thermal', labelEn: 'Temp Coefficient', labelFa: 'ضریب دمایی', symbol: 'TC', unit: 'ppm/°C' },
    { key: 'rippleCurrentA', group: 'electrical', labelEn: 'Max Ripple Current', labelFa: 'حداکثر جریان ریپل', symbol: 'I_rip', unit: 'A', min: 0.001 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Endurance / Max Dissipation', labelFa: 'توان تلفاتی / عمر مجاز', symbol: 'P_max', unit: 'W', min: 0.01 },
  ]),
  inductors: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'nominalValue', group: 'electrical', labelEn: 'Inductance', labelFa: 'اندوکتانس نامی', symbol: 'L', unit: 'H', min: 1e-10 },
    { key: 'tolerancePercent', group: 'electrical', labelEn: 'Tolerance', labelFa: 'تلورانس', symbol: '±%', unit: '%', min: 0.5, max: 50, step: 1 },
    { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'DC Winding Resistance (DCR)', labelFa: 'مقاومت سیم‌پیچ (DCR)', symbol: 'DCR', unit: 'Ω', min: 0.0001 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Rated RMS Current', labelFa: 'حداکثر جریان مؤثر (I_rms)', symbol: 'I_rms', unit: 'A', min: 0.005 },
    { key: 'saturationCurrentA', group: 'electrical', labelEn: 'Saturation Current (I_sat)', labelFa: 'جریان اشباع هسته (I_sat)', symbol: 'I_sat', unit: 'A', min: 0.01 },
    { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Inter-Winding Cap (SRF)', labelFa: 'خازن پارازیتی (SRF)', symbol: 'C_p', unit: 'F', min: 0 },
    { key: 'hfCouplingFactor', group: 'parasitics', labelEn: 'Magnetic Coupling / EMI', labelFa: 'ضریب کوپلاژ مغناطیسی', symbol: 'k_m', unit: '', min: 0, max: 1, step: 0.02 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Core + Copper Power Limit', labelFa: 'حداکثر توان تلفاتی', symbol: 'P_max', unit: 'W', min: 0.02 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Operating Temp', labelFa: 'حداکثر دمای مجاز', symbol: 'T_max', unit: '°C', min: 60, max: 250 },
    { key: 'tempCoeffPpm', group: 'thermal', labelEn: 'Inductance Temp Drift', labelFa: 'ضریب دمایی هسته', symbol: 'TC_L', unit: 'ppm/°C' },
  ]),
  transformers: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'turnsRatio', group: 'electrical', labelEn: 'Turns Ratio (N1/N2)', labelFa: 'نسبت دور (N1/N2)', symbol: 'n', unit: '', min: 0.001, max: 1000, step: 0.05 },
    { key: 'nominalValue', group: 'electrical', labelEn: 'Primary Magnetizing L', labelFa: 'اندوکتانس اولیه (L_pri)', symbol: 'L_p', unit: 'H', min: 1e-7 },
    { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'Winding Resistance', labelFa: 'مقاومت سیم‌پیچ‌ها', symbol: 'R_w', unit: 'Ω', min: 0.001 },
    { key: 'hfCouplingFactor', group: 'parasitics', labelEn: 'Coupling Coefficient (k)', labelFa: 'ضریب کوپلاژ (k)', symbol: 'k', unit: '', min: 0.1, max: 0.9999, step: 0.01 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Isolation / Primary Voltage', labelFa: 'ولتاژ ایزولاسیون / اولیه', symbol: 'V_iso', unit: 'V', min: 1 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Rated Secondary Current', labelFa: 'حداکثر جریان مجاز', symbol: 'I_max', unit: 'A', min: 0.005 },
    { key: 'coreFreqMaxHz', group: 'parasitics', labelEn: 'Max Core Frequency', labelFa: 'حداکثر فرکانس کاری هسته', symbol: 'f_max', unit: 'Hz', min: 20 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Rated Power (VA)', labelFa: 'توان نامی (VA)', symbol: 'VA', unit: 'W', min: 0.05 },
    { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Inter-Winding Capacitance', labelFa: 'خازن بین سیم‌پیچ‌ها', symbol: 'C_ww', unit: 'F', min: 0 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Winding Temp', labelFa: 'حداکثر دمای سیم‌پیچ', symbol: 'T_max', unit: '°C', min: 60, max: 220 },
  ]),
  diodes: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'forwardVoltageV', group: 'electrical', labelEn: 'Forward Voltage (V_F)', labelFa: 'ولتاژ آستانه مستقیم (V_F)', symbol: 'V_F', unit: 'V', min: 0.05, max: 5, step: 0.05 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Peak Reverse Voltage (V_RRM)', labelFa: 'حداکثر ولتاژ معکوس (V_RRM)', symbol: 'V_RRM', unit: 'V', min: 1 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Avg Forward Current (I_F)', labelFa: 'حداکثر جریان مستقیم (I_F)', symbol: 'I_F', unit: 'A', min: 0.001 },
    { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'Dynamic Bulk Resistance', labelFa: 'مقاومت دینامیک سری (R_d)', symbol: 'R_d', unit: 'Ω', min: 0.001 },
    { key: 'zenerVoltageV', group: 'electrical', labelEn: 'Zener / TVS Breakdown (V_z)', labelFa: 'ولتاژ شکست زنر / TVS', symbol: 'V_z', unit: 'V', min: 0, max: 500, step: 0.1 },
    { key: 'reverseRecoveryNs', group: 'parasitics', labelEn: 'Reverse Recovery (t_rr)', labelFa: 'زمان بازیابی معکوس (t_rr)', symbol: 't_rr', unit: 'ns', min: 0.1 },
    { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Junction Capacitance (C_j)', labelFa: 'ظرفیت پیوند (C_j)', symbol: 'C_j', unit: 'F', min: 0 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Max Power Dissipation', labelFa: 'حداکثر توان تلفاتی', symbol: 'P_tot', unit: 'W', min: 0.05 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Junction Temp', labelFa: 'حداکثر دمای پیوند', symbol: 'T_j', unit: '°C', min: 80, max: 250 },
    { key: 'thermalResistanceCPerW', group: 'thermal', labelEn: 'Thermal Resistance', labelFa: 'مقاومت حرارتی', symbol: 'R_th', unit: '°C/W', min: 1 },
  ]),
  bjt: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'beta', group: 'electrical', labelEn: 'DC Current Gain (h_FE / β)', labelFa: 'بهره جریان DC (β / h_FE)', symbol: 'β', unit: '', min: 5, max: 5000, step: 5 },
    { key: 'forwardVoltageV', group: 'electrical', labelEn: 'Base-Emitter V_BE(on)', labelFa: 'ولتاژ بیس-امیتر (V_BE)', symbol: 'V_BE', unit: 'V', min: 0.2, max: 2.5, step: 0.05 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Collector-Emitter V_CEO', labelFa: 'حداکثر ولتاژ کلکتور-امیتر', symbol: 'V_CEO', unit: 'V', min: 5 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Max Collector Current (I_C)', labelFa: 'حداکثر جریان کلکتور (I_C)', symbol: 'I_C', unit: 'A', min: 0.01 },
    { key: 'fTransitionHz', group: 'parasitics', labelEn: 'Transition Frequency (f_T)', labelFa: 'فرکانس گذار (f_T)', symbol: 'f_T', unit: 'Hz', min: 1e5 },
    { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Collector-Base Cap (C_cb)', labelFa: 'ظرفیت کلکتور-بیس (C_cb)', symbol: 'C_cb', unit: 'F', min: 0 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Max Power Dissipation', labelFa: 'حداکثر توان تلفاتی (P_tot)', symbol: 'P_tot', unit: 'W', min: 0.05 },
    { key: 'thermalResistanceCPerW', group: 'thermal', labelEn: 'Thermal Resistance', labelFa: 'مقاومت حرارتی', symbol: 'R_th', unit: '°C/W', min: 1 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Junction Temp', labelFa: 'حداکثر دمای پیوند', symbol: 'T_j', unit: '°C', min: 80, max: 220 },
    { key: 'shotNoiseFactor', group: 'noise', labelEn: 'Noise Figure Factor', labelFa: 'ضریب نویز شات', symbol: 'NF', unit: '×', min: 0, max: 10, step: 0.1 },
  ]),
  mosfet: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'vthV', group: 'electrical', labelEn: 'Gate Threshold (V_GS(th))', labelFa: 'ولتاژ آستانه گیت (V_th)', symbol: 'V_th', unit: 'V', min: 0.2, max: 12, step: 0.1 },
    { key: 'kn', group: 'electrical', labelEn: 'Transconductance (k_n)', labelFa: 'هدایت انتقالی (k_n)', symbol: 'k_n', unit: 'A/V²', min: 0.001, step: 0.05 },
    { key: 'rdsOnOhms', group: 'electrical', labelEn: 'On-State Resistance R_DS(on)', labelFa: 'مقاومت کانال روشن R_DS(on)', symbol: 'R_DS', unit: 'Ω', min: 0.001 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Drain-Source V_DSS', labelFa: 'حداکثر ولتاژ درین-سورس', symbol: 'V_DSS', unit: 'V', min: 5 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Continuous Drain Current (I_D)', labelFa: 'حداکثر جریان درین (I_D)', symbol: 'I_D', unit: 'A', min: 0.01 },
    { key: 'parasiticCapF', group: 'parasitics', labelEn: 'Input Gate Cap (C_iss)', labelFa: 'خازن ورودی گیت (C_iss)', symbol: 'C_iss', unit: 'F', min: 0 },
    { key: 'ratedPowerW', group: 'thermal', labelEn: 'Max Power Dissipation', labelFa: 'حداکثر توان تلفاتی (P_D)', symbol: 'P_D', unit: 'W', min: 0.05 },
    { key: 'thermalResistanceCPerW', group: 'thermal', labelEn: 'Thermal Resistance', labelFa: 'مقاومت حرارتی', symbol: 'R_th', unit: '°C/W', min: 0.5 },
    { key: 'maxTempC', group: 'thermal', labelEn: 'Max Junction Temp', labelFa: 'حداکثر دمای پیوند', symbol: 'T_j', unit: '°C', min: 80, max: 220 },
    { key: 'tempCoeffPpm', group: 'thermal', labelEn: 'R_DS(on) Temp Coeff', labelFa: 'ضریب دمایی کانال', symbol: 'TC', unit: 'ppm/°C' },
  ]),
  opamp: Object.freeze<readonly Param15FieldSpec[]>([
    { key: 'opampGain', group: 'electrical', labelEn: 'Open-Loop Gain (A_OL)', labelFa: 'بهره حلقه باز (A_OL)', symbol: 'A_OL', unit: 'V/V', min: 10 },
    { key: 'gbwHz', group: 'parasitics', labelEn: 'Gain-Bandwidth (GBW)', labelFa: 'پهنای باند بهره (GBW)', symbol: 'GBW', unit: 'Hz', min: 1e3 },
    { key: 'slewRateVUs', group: 'parasitics', labelEn: 'Slew Rate (SR)', labelFa: 'نرخ تغییر خروجی (Slew Rate)', symbol: 'SR', unit: 'V/µs', min: 0.01 },
    { key: 'inputOffsetMv', group: 'electrical', labelEn: 'Input Offset Voltage (V_os)', labelFa: 'آفست ورودی (V_os)', symbol: 'V_os', unit: 'mV', min: 0, step: 0.05 },
    { key: 'vSatMarginV', group: 'electrical', labelEn: 'Output Rail Headroom', labelFa: 'حاشیه اشباع خروجی', symbol: 'V_sat', unit: 'V', min: 0.005, max: 5, step: 0.05 },
    { key: 'maxVoltageV', group: 'electrical', labelEn: 'Max Supply Voltage', labelFa: 'حداکثر ولتاژ تغذیه', symbol: 'V_cc', unit: 'V', min: 1.5 },
    { key: 'maxCurrentA', group: 'electrical', labelEn: 'Max Output Current', labelFa: 'حداکثر جریان خروجی', symbol: 'I_out', unit: 'A', min: 0.001 },
    { key: 'parallelLeakageR', group: 'electrical', labelEn: 'Input Impedance (R_in)', labelFa: 'امپدانس ورودی (R_in)', symbol: 'R_in', unit: 'Ω', min: 1e3 },
    { key: 'seriesResistanceRs', group: 'electrical', labelEn: 'Output Impedance (R_out)', labelFa: 'امپدانس خروجی (R_out)', symbol: 'R_out', unit: 'Ω', min: 0.1 },
    { key: 'thermalNoiseFactor', group: 'noise', labelEn: 'Input Voltage Noise Factor', labelFa: 'ضریب نویز ورودی', symbol: 'e_n', unit: '×', min: 0, max: 10, step: 0.1 },
  ]),
});

export type ProbeTarget =
  | { kind: 'hole'; boardId: string; holeId: string }
  | { kind: 'cal-lug'; instrumentId: string }
  | { kind: 'disconnected' };

export interface ShortCircuitDiagnostic {
  id: string;
  severity: 'error' | 'warning';
  kind: 'same-strip-component' | 'shorted-pins' | 'floating-pin' | 'rail-short';
  componentId?: string;
  designator?: string;
  netId: string;
  holeIds: string[];
  messageEn: string;
  messageFa: string;
}

/** Active electrical power short alert emitted by the live MNA physics solver */
export interface PowerShortAlert {
  id: string;
  sourceKind: 'psu-ch1' | 'psu-ch2' | 'ac-source';
  sourceLabel: string;
  currentA: number;
  voltageV: number;
  equivalentResistanceOhms: number;
  netIds: string[];
  messageEn: string;
  messageFa: string;
}

/** Per-component live electrical & thermal telemetry returned by MNA simulation */
export interface ComponentSimTelemetry {
  componentId: string;
  voltageV: number;
  currentA: number;
  powerW: number;
  tempC: number;
  burnedOut: boolean;
  burnReason: BurnReason | null;
  /** Normalized 0..1 glow intensity for LEDs */
  ledBrightness: number;
  /** Normalized 0..1 thermal stress ratio (0 at 25°C, 1 at maxTempC) */
  thermalStress: number;
  /** Per-pin currents in Amps (positive = entering pin) */
  pinCurrentsA?: Record<string, number>;
  /** Phase 16: True when a linear regulator (LM7805) is fed by unsmoothed AC rectifier ripple and drops out */
  acBrownout?: boolean;
  /** Phase 54: Live optical illuminance (lux) received by GL5528 LDR from 3D workbench light sources */
  effectiveLightLux?: number;
}

/** Time-domain waveform buffer per electrical net for live RIGOL oscilloscope display */
export interface NetTransientWaveform {
  netId: string;
  timesS: number[];
  voltagesV: number[];
  sampleRateHz: number;
  /** Fundamental period in seconds when periodic (AC source / 555 / IoT PWM), or null for DC/aperiodic */
  periodS: number | null;
}

/** Phase 6 interactive 3D ultrasonic obstacle shapes for HC-SR04 */
export type ObstacleType = 'block' | 'cylinder' | 'sphere' | 'wall';

/** Phase 7 physical MCU power source provenance */
export type McuPowerSource = 'usb' | 'vin' | '5v' | '3v3' | 'none';

/** Phase 7 compile-time diagnostic for user Arduino C++ sketches */
export interface ArduinoCompileError {
  line: number;
  messageEn: string;
  messageFa: string;
}

/** Phase 41 live pin debug state for Arduino C++ IDE Pinout & Live Watch */
export interface SketchPinDebugState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  digitalHigh?: boolean;
  pwmDuty?: number;
  pwmFreqHz?: number;
  servoAngleDeg?: number;
  adcValue?: number;
}

/** Phase 41 live execution & variable watch snapshot emitted by ArduinoSketchRuntime */
export interface SketchDebugSnapshot {
  currentLine: number | null;
  globals: Record<string, string | number | boolean>;
  usedPins: string[];
  virtualTimeMs: number;
  serialRxBufferedBytes: number;
  pins: Record<string, SketchPinDebugState>;
}

/** Phase 5 live visual, mechanical, acoustic & display telemetry for Embedded & IoT modules */
export interface IotLedVisualState {
  nodeName: string;
  on: boolean;
  brightness: number; // 0..1
  colorHex: string;
}

export interface IotTelemetryState {
  powered: boolean;
  /** Physical power supply source for MCUs (USB cable, external VIN/5V/3V3, or unpowered) */
  powerSource?: McuPowerSource;
  /** Measured supply voltage (V) powering this module */
  supplyVoltageV?: number;
  leds: IotLedVisualState[];
  rotationsRad?: Record<string, number>;
  lcdLines?: [string, string, string, string];
  lcdBacklightOn?: boolean;
  oledData?: {
    header: string;
    statusBadge: string;
    primaryText: string;
    footerText: string;
    sparkline: number[];
  };
  servoAngleDeg?: number;
  relayClosed?: boolean;
  buzzerActive?: boolean;
  buzzerFreqHz?: number;
  /** Live HC-SR04 distance (cm, or null when Out of Range / No Target) & echo pulse (µs) */
  distanceCm?: number | null;
  echoPulseUs?: number;
  /** Live Serial Monitor output lines from custom Arduino C++ sketch execution */
  serialLines?: string[];
  /** Whether a custom user sketch is actively running on this MCU */
  sketchRunning?: boolean;
  /** Phase 41 live Arduino IDE debugger & pin watch snapshot */
  sketchDebug?: SketchDebugSnapshot;
  gpioHighlights?: Record<string, boolean>;
  statusTextFa: string;
  statusTextEn: string;
  faults: string[];
}

/** Phase 14/16: Live 5161AS & BCD4 7-Segment LED Display state */
export interface SevenSegVisualState {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  g: number;
  dp: number;
  /** Decoded displayed character ('0'..'9', 'A'..'F', '-', ' ', etc.) */
  digitChar: string;
  /** Phase 16: Active segment LED color tint ('red' | 'green' | 'blue' | 'amber' | 'cyan' | 'white') */
  ledColor?: SevenSegColorId;
}

/** Phase 14: Live RGB 5mm Common-Cathode LED state */
export interface RgbLedVisualState {
  r: number;
  g: number;
  b: number;
  hexColor: string;
}

/** Phase 14 / Phase 51: Live DC / Gearbox / Stepper / BLDC Fan electromechanical state */
export interface MotorVisualState {
  voltageV: number;
  currentA: number;
  /** Signed rotational speed in RPM (+CW, -CCW) */
  rpm: number;
  /** Nominal rated RPM for smooth non-linear visual angular velocity scaling */
  nominalRpm?: number;
  direction: -1 | 0 | 1;
  /** Integrated shaft angle in radians for smooth 3D rotation */
  shaftAngleRad: number;
  /** Target discrete shaft angle in radians (used by 28BYJ-48 stepper motor) */
  targetAngleRad?: number;
  /** Motor physics/drive class for UI telemetry & 3D animation */
  motorKind?: 'dc-brushed' | 'dc-gearbox' | 'stepper-unipolar' | 'bldc-fan';
  /** Active energized coil bitmask (bit0=IN1..bit3=IN4) for 4-phase stepper */
  stepperPhaseMask?: number;
  /** Cumulative signed step count for stepper motor */
  stepperStepCount?: number;
  /** Cumulative mechanical shaft angle in degrees for stepper motor */
  stepperAngleDeg?: number;
  /** True when voltage is present but below startup/breakaway threshold */
  stalled?: boolean;
}

/** Phase 14: Live CMOS Digital Logic / MSI IC state (74HCxx, 74HC74, 74HC90, CD4511, CD4026) */
export interface IcLogicVisualState {
  powered: boolean;
  vccV: number;
  /** Per-pin logic levels ('H' | 'L' | 'Z') */
  pinStates: Record<string, 'H' | 'L' | 'Z'>;
  /** Internal counter or latch state (e.g. 0..9 on CD4026 / 74HC90) */
  counterValue?: number;
  /** Optional decoded 7-segment digit ('0'..'9') on CD4511 / CD4026 */
  decodedDigit?: string;
}

export interface ReactiveSimState {
  /** Persisted capacitor internal voltages V(pin1) - V(pin2) keyed by componentId */
  capVoltagesV: Record<string, number>;
  /** Persisted inductor branch currents I(pin1 -> pin2) keyed by componentId */
  indCurrentsA: Record<string, number>;
  /** Persisted prior-step capacitor voltages V^{n-2} for L-stable 2nd-order BDF2 integration */
  capVoltagesPrev2V?: Record<string, number>;
  /** Persisted prior-step inductor currents I^{n-2} for L-stable 2nd-order BDF2 integration */
  indCurrentsPrev2A?: Record<string, number>;
  /** Step size (s) between n-2 and n-1 for variable-step BDF2 */
  prevStepDtS?: number;
  /** Persisted non-astable NE555 internal SR flip-flop latch state keyed by componentId */
  timer555High?: Record<string, boolean>;
  /** Phase 52: Persisted SCR/TRIAC latch state (0 = OFF, 1 = latched +, -1 = TRIAC latched -) */
  thyristorLatched?: Record<string, -1 | 0 | 1>;
  /** Phase 53: Persisted DIAC breakover latch state */
  diacLatched?: Record<string, -1 | 0 | 1>;
  /** Phase 53: Persisted resettable PTC polyfuse tripped state */
  ptcTripped?: Record<string, boolean>;
  /** Phase 53: Persisted SPDT relay coil hysteresis energized state */
  relayEnergized?: Record<string, boolean>;
  /** True while reactive states are actively charging/discharging (keeps live 60 FPS stepping active) */
  activeTransient?: boolean;
}

export interface BarGraphVisualState {
  /** Normalized brightness (0..1) for LED segments 0..9 */
  segments: number[];
}

export interface PeltierVisualState {
  coldTempC: number;
  hotTempC: number;
  deltaC: number;
  currentA: number;
  reversed: boolean;
}

export interface SpeakerVisualState {
  rmsCurrentA: number;
  peakCurrentA: number;
  freqHz: number;
  excursionNorm: number;
}

export interface RelayVisualState {
  energized: boolean;
  coilCurrentA: number;
}

export interface AntennaRfTelemetry {
  freqHz: number;
  resonantFreqHz: number;
  vswr: number;
  returnLossDb: number;
  radiatedPowerDbm: number;
  eFieldVPerM: number;
  receivedVoltageV: number;
  isTransmitting: boolean;
  coupledFromId?: string;
}

/** RF Wave Camera channel selection: combined EM, electric E-field, or magnetic H-field */
export type RfWaveChannel = 'em' | 'e' | 'h';

/** RF Wave Camera radiation target scope: clicked/selected component only (default) or all active emitters */
export type RfWaveScope = 'selected' | 'all';

/** Physical electromagnetic source classification for workbench EM field physics & visualization */
export type EmEmitterKind =
  | 'antenna-monopole'
  | 'antenna-dipole'
  | 'antenna-patch'
  | 'antenna-loopstick'
  | 'coil-inductor'
  | 'coil-transformer'
  | 'coil-relay'
  | 'wireless-wifi'
  | 'wireless-nfc';

export interface EmFieldEmitterTelemetry {
  componentId: string;
  catalogId: string;
  designator: string;
  kind: EmEmitterKind;
  worldPosM: [number, number, number];
  axisDir: [number, number, number];
  isOscillating: boolean;
  freqHz: number;
  eFieldVPerM: number;
  hFieldAPerM: number;
  radiatedPowerDbm: number;
  vswr: number;
  eStrength01: number;
  hStrength01: number;
}

export interface EmCouplingLinkTelemetry {
  txId: string;
  rxId: string;
  txPosM: [number, number, number];
  rxPosM: [number, number, number];
  freqHz: number;
  receivedVoltageV: number;
  polarizationFactor: number;
  strength01: number;
}

/** Phase 55/56: Live telemetry for RIGOL DSA815-TG Benchtop RF Spectrum Analyzer */
export interface SpectrumAnalyzerTelemetry {
  centerFreqHz: number;
  spanHz: number;
  /** Normalized 96-bin power spectrum across [center - span/2, center + span/2] in dBm */
  binsDbm: number[];
  /** Optional Max-Hold envelope trace overlay in dBm */
  maxHoldBinsDbm?: number[];
  /** Top detected spectral peaks sorted descending by dBm (supports PEAK / NEXT PEAK) */
  topPeaks?: Array<{ freqHz: number; dbm: number }>;
  activePeakRank?: number;
  markerFreqHz: number;
  markerDbm: number;
  /** Optional Delta Marker offset relative to stored reference */
  deltaFreqHz?: number | null;
  deltaDb?: number | null;
  noiseFloorDbm: number;
  rbwHz?: number;
  vbwHz?: number;
  sweepTimeMs?: number;
  preampOn?: boolean;
  attenDb?: number;
  sourceMode: 'wired' | 'air-sense' | 'idle';
  signalLocked: boolean;
}

/** Phase 55/56: Live 3-axis isotropic selective EM analyzer telemetry for CIRCUITLOFT SRM-6G */
export interface RfFieldMeterTelemetry {
  eFieldVPerM: number;
  hFieldMaPerM: number;
  poyntingMwPerM2: number;
  /** Orthogonal 3-axis E-field vector decomposition (V/m) */
  exVPerM: number;
  eyVPerM: number;
  ezVPerM: number;
  /** Orthogonal 3-axis H-field vector decomposition (mA/m) */
  hxMaPerM: number;
  hyMaPerM: number;
  hzMaPerM: number;
  /** Engineering unit conversions: dBµV/m, µW/cm², equivalent isotropic dBm */
  eDbUvPerM: number;
  powerUwPerCm2: number;
  powerDbm: number;
  /** Frequency-dependent ICNIRP public exposure limit (V/m) and exposure percentage */
  icnirpLimitVPerM: number;
  icnirpPercent: number;
  alarmTriggered: boolean;
  /** 32-bin selective mini-spectrum (dBm equivalent) across active band filter */
  miniSpectrumDbm: number[];
  miniSpectrumStartHz: number;
  miniSpectrumStopHz: number;
  /** Top detected RF spectral peaks sorted by E-field strength */
  peakFrequencies: Array<{ freqHz: number; eVPerM: number; dbm: number; designator: string }>;
  dominantFreqHz: number;
  signalLocked: boolean;
  probeWorldPosM: [number, number, number];
}

export interface LiveSimulationResult {
  simTimeS: number;
  converged: boolean;
  iterations: number;
  fidelity: FidelityMode;
  nodeVoltagesV: Record<string, number>;
  components: Record<string, ComponentSimTelemetry>;
  activePowerShorts: PowerShortAlert[];
  /** Newly burned component IDs during the latest simulation step (for toast/spark/foley triggers) */
  newlyBurnedIds: string[];
  transientWaveforms: Record<string, NetTransientWaveform>;
  /** Phase 10: true when transient solver reused cached waveforms in O(1) */
  transientCacheHit?: boolean;
  /** Phase 25: Persisted reactive state (capacitor voltages & inductor currents) for real-time live DC RC/RL transient */
  reactiveState?: ReactiveSimState;
  /** Phase 5 live per-instance telemetry for Embedded & IoT modules */
  iotTelemetry?: Record<string, IotTelemetryState>;
  /** Phase 14: Live 5161AS 7-Segment LED states keyed by componentId */
  sevenSegStates?: Record<string, SevenSegVisualState>;
  /** Phase 14: Live 5mm RGB LED states keyed by componentId */
  rgbLedStates?: Record<string, RgbLedVisualState>;
  /** Phase 14: Live FA-130 DC Motor states keyed by componentId */
  motorStates?: Record<string, MotorVisualState>;
  /** Phase 14: Live CMOS Logic & MSI IC states keyed by componentId */
  icLogicStates?: Record<string, IcLogicVisualState>;
  /** Phase 18: Live Universal Black-Box DIP IC states keyed by componentId */
  blackboxStates?: Record<string, import('../blackbox/types').BlackBoxRuntimeSnapshot>;
  /** Phase 53: Live 10-segment LED bar graph brightness states keyed by componentId */
  barGraphStates?: Record<string, BarGraphVisualState>;
  /** Phase 53: Live TEC1-12706 Peltier cold/hot plate temperatures keyed by componentId */
  peltierStates?: Record<string, PeltierVisualState>;
  /** Phase 53: Live miniature speaker cone excursion telemetry keyed by componentId */
  speakerStates?: Record<string, SpeakerVisualState>;
  /** Phase 53: Live relay energized states keyed by componentId */
  relayStates?: Record<string, RelayVisualState>;
  /** Phase 54: Live RF antenna radiation, VSWR, return loss & Friis over-the-air coupling telemetry */
  rfAntennaTelemetry?: Record<string, AntennaRfTelemetry>;
  /** Live scientific Electromagnetic (EM / E / H) field emitters for RF Wave Camera & RF Field Meter */
  emFieldEmitters?: EmFieldEmitterTelemetry[];
  /** Live over-the-air TX -> RX Friis electromagnetic coupling links */
  emCouplingLinks?: EmCouplingLinkTelemetry[];
  /** Phase 55: Live FFT & Air-Sense spectrum trace for RIGOL DSA815-TG */
  spectrumTelemetry?: SpectrumAnalyzerTelemetry;
  /** Phase 55: Live 3-axis isotropic E/H/S readings for Handheld RF Field Meter */
  rfFieldMeterTelemetry?: RfFieldMeterTelemetry;
  psuTelemetry: {
    ch1ActualV: number;
    ch1ActualA: number;
    ch1Mode: 'OFF' | 'CV' | 'CC' | 'SHORT';
    ch2ActualV: number;
    ch2ActualA: number;
    ch2Mode: 'OFF' | 'CV' | 'CC' | 'SHORT';
    shortActive: boolean;
  };
  acTelemetry: {
    actualVrms: number;
    actualIrms: number;
    ocpShort: boolean;
    active: boolean;
  };
  dmmTelemetry: {
    value: number | null;
    /** Un-offset raw live SI reading prior to REL / MIN-MAX transforms */
    rawValue?: number | null;
    unit: string;
    formatted: string;
    overload: boolean;
    continuityBeep: boolean;
  };
}

export interface CanonicalNetNode {
  netId: string;
  label?: string;
  /** Canonical electrical member IDs: hole keys (`boardId:holeId`), pin refs (`compId.pinId`), probe refs (`instId.CH1`) */
  members: string[];
  holeKeys: string[];
  wireIds: string[];
  pinRefs: Array<{ componentId: string; designator: string; pinId: string; holeKey: string }>;
  probeRefs: Array<{ instrumentId: string; channel: RigolChannelId; holeKey?: string }>;
}

export interface CanonicalNetlistComponent {
  instanceId: string;
  designator: string;
  catalogId: string;
  partNumber: string;
  spicePrefix: string;
  spiceModel?: string;
  value: string;
  numericValue?: number;
  unit?: string;
  /** Map of port id -> electrical netId */
  pinNets: Record<string, string>;
  /** Exact SPICE pin ordering (e.g. ['C', 'B', 'E'] for BJT, ['D', 'G', 'S'] for MOSFET) */
  spicePinOrder: string[];
  parameters?: Record<string, number | string>;
  params15?: ComponentParameters15;
  fidelityOverride?: FidelityMode | null;
  burnedOut?: boolean;
  iotConfig?: Record<string, string | number | boolean | boolean[] | number[]>;
}

export interface CanonicalNetlist {
  schemaVersion: string;
  generatedAt: string;
  nodes: CanonicalNetNode[];
  components: CanonicalNetlistComponent[];
  probes: Array<{
    instrumentId: string;
    channel: RigolChannelId;
    netId: string | null;
    target: ProbeTarget | null;
  }>;
  shortCircuits: ShortCircuitDiagnostic[];
}

/**
 * Hierarchical black-box wrapper allowing any electronic circuit to be reused
 * as a block inside future Telecom, Power Electronics, Digital, or Control modules.
 */
export interface SubcircuitBlock {
  id: string;
  name: string;
  description?: string;
  version: string;
  externalPorts: PortSpec[];
  internalNetlist: CanonicalNetlist;
  behavioralModelId?: string;
  parameters?: Record<string, number | string>;
}

export interface SimulationOptions {
  fidelity: FidelityMode;
  temperatureC?: number;
  maxIterations?: number;
  tolerance?: number;
  /** Optional external DC/AC sources for direct ISimulationEngine calls */
  voltageSources?: Array<{
    id: string;
    posNet: string;
    negNet: string;
    dcV?: number;
    acVrms?: number;
    freqHz?: number;
    waveform?: 'sine' | 'square' | 'triangle';
    currentLimitA?: number;
    seriesResistanceOhms?: number;
  }>;
  /** Transient options */
  tStartS?: number;
  tStopS?: number;
  dtS?: number;
  /** AC sweep options */
  fStartHz?: number;
  fStopHz?: number;
  pointsPerDecade?: number;
}

export interface SimulationStepState {
  timeS: number;
  nodeVoltagesV: Record<string, number>;
  branchCurrentsA: Record<string, number>;
  componentPowerW?: Record<string, number>;
  componentTempC?: Record<string, number>;
}

export interface DCSolution {
  converged: boolean;
  iterations: number;
  nodeVoltagesV: Record<string, number>;
  branchCurrentsA: Record<string, number>;
  componentPowerW?: Record<string, number>;
  diagnostics?: string[];
}

export interface ACSolution {
  frequenciesHz: number[];
  /** Magnitude (linear) and phase (degrees) per netId */
  nodeResponses: Record<string, { magnitude: number[]; phaseDeg: number[] }>;
}

export interface TransientSolution {
  timesS: number[];
  nodeVoltagesV: Record<string, number[]>;
  branchCurrentsA: Record<string, number[]>;
  componentTempC?: Record<string, number[]>;
}

export interface CoSimHooks {
  beforeStep?: (timeS: number, dtS: number, state: SimulationStepState) => void | Promise<void>;
  afterStep?: (timeS: number, dtS: number, state: SimulationStepState) => void | Promise<void>;
}

/**
 * Unified simulation engine interface supporting Phase 2 hybrid engines:
 * live TypeScript MNA + optional ngspice-wasm backend + external co-sim hooks.
 */
export interface ISimulationEngine {
  readonly engineId: 'ts-mna' | 'ngspice-wasm' | 'custom';
  readonly supportedDomains: SimulationDomain[];
  readonly supportedFidelities: FidelityMode[];
  solveDC(netlist: CanonicalNetlist, options: SimulationOptions): Promise<DCSolution>;
  solveAC(netlist: CanonicalNetlist, options: SimulationOptions): Promise<ACSolution>;
  solveTransient(
    netlist: CanonicalNetlist,
    options: SimulationOptions,
    hooks?: CoSimHooks
  ): Promise<TransientSolution>;
}

/** Visual/material shader hooks for Phase 2 FLIR thermal camera & real component burnout */
export interface ComponentShaderHooks {
  thermalFlirUniform?: string;
  burnoutMixUniform?: string;
  burnedGlbPath?: string;
  smokeAnchorNode?: string;
  ledDomeNode?: string;
  fuseFilamentNode?: string;
  potShaftNode?: string;
  switchCapNode?: string;
}

/** Plug-and-play Blender GLB asset contract (1 unit = 1 SI meter, Y-Up) */
export interface ComponentAssetContract {
  glbPath: string;
  /** Model scale multiplier (1.0 = native SI meters) */
  scale: number;
  /** Mesh/node names forming the component body */
  bodyNodes: string[];
  /** Static GLB lead mesh/node names hidden & replaced by dynamic bent leads for 2-pin parts */
  leadNodes: string[];
  shaderHooks?: ComponentShaderHooks;
  spiceModel?: string;
  spicePrefix: string;
  spicePinOrder: string[];
  packageName: string;
  /** Optional body mesh/material name for dynamic 4/5-band resistor color texture updates */
  colorBandMeshName?: string;
  colorBandMaterialName?: string;
}

export interface WaveformSampleFrame {
  channel: RigolChannelId;
  connected: boolean;
  sourceLabel: string;
  samplesV: Float32Array;
  sampleRateHz: number;
  vpp: number;
  vavg: number;
  vmax: number;
  vmin: number;
  frequencyHz: number | null;
}

export interface SignalSourceProvider {
  sampleChannel(
    channel: RigolChannelId,
    probeTarget: ProbeTarget | null,
    timeSpanS: number,
    sampleCount: number,
    nowS: number,
    netId?: string | null
  ): WaveformSampleFrame;
}

export interface BenchInstrumentControlSpec {
  id: string;
  nodeName: string;
  kind: 'knob' | 'button' | 'led' | 'bnc' | 'cal-lug' | 'screen' | 'terminal';
  label: string;
  channel?: RigolChannelId;
}

export interface BenchInstrumentContract {
  id: string;
  modelName: string;
  glbPath: string;
  screenMeshName: string;
  screenMaterialName?: string;
  screenResolution: [number, number];
  channelCount: number;
  bncJackNodes: Record<RigolChannelId, string>;
  calLugNode: string;
  calSignal: {
    frequencyHz: number;
    vpp: number;
    dutyCycle: number;
  };
  controls: BenchInstrumentControlSpec[];
}

/** Metadata structure generated by assets-pipeline into public/models/asset-manifest.json */
export interface AssetBoundingBox {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
  center?: [number, number, number];
}

export interface BreadboardGridManifest {
  pitch: number;
  topSurfaceY: number;
  socketDepth: number;
  pinPlungeY: number;
  colCount: number;
  colIndexRange: [number, number];
  colSpacing: number;
  colXCoords: number[];
  rowZ: Record<string, number>;
  bottomStripRows: string[];
  topStripRows: string[];
  dipTrenchZ: [number, number];
  powerRails: {
    inBreadboard830: {
      topPosZ: number;
      topNegZ: number;
      botPosZ: number;
      botNegZ: number;
    };
    inStandaloneRail: {
      posZ: number;
      negZ: number;
    };
    railColOffsets: number[];
    railXCoords: number[];
    railSplitStructure: {
      groupsPerRail: number;
      holesPerGroup: number;
      totalHolesPerRail: number;
      gapPitchIndices: number[];
      continuousBus: boolean;
      splitOptionIndex: number;
    };
  };
  moduleDimensions: {
    breadboard_830: { widthX: number; heightY: number; depthZ: number };
    breadboard_core_630: { widthX: number; heightY: number; depthZ: number };
    breadboard_power_rail: { widthX: number; heightY: number; depthZ: number };
  };
  dovetailSnapOffsets: {
    coreToTopRail: [number, number, number];
    coreToBottomRail: [number, number, number];
    railToCoreTop: [number, number, number];
    railToCoreBottom: [number, number, number];
    board830SideBySideX: number;
    board830StackZ: number;
    core630SideBySideX: number;
    core630StackZ: number;
    powerRailSideBySideX: number;
    powerRailStackZ: number;
    tabBackXOffsets?: number[];
    tabProtrusion?: number;
    tabHeightRangeY?: [number, number];
  };
}

export interface RigolBncManifestEntry {
  channel: RigolChannelId;
  nodeName: string;
  barrelNodeName: string;
  centerPos: [number, number, number];
  plugTipPos: [number, number, number];
  normal: [number, number, number];
}

export interface RigolKnobManifestEntry {
  id: string;
  pivotNodeName: string;
  meshNodeNames: string[];
  localPos: [number, number, number];
  rotationAxis: string;
  pressAxis: string;
  pressDistance: number;
  stepped: boolean;
  pushAction: string;
}

export interface RigolButtonManifestEntry {
  id: string;
  pivotNodeName: string;
  meshNodeNames: string[];
  materialName: string;
  localPos: [number, number, number];
  pressAxis: string;
  pressDistance: number;
}

export interface RigolLedManifestEntry {
  id: string;
  meshNodeNames: string[];
  materialName: string;
  emissiveStrategy: string;
  defaultHex?: string;
  standbyHex?: string;
  runHex?: string;
  stopHex?: string;
}

export interface RigolInteractiveManifest {
  screenMeshName: string;
  screenMaterialName: string;
  screenBounds?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
    center: [number, number, number];
    normal: [number, number, number];
    uvFlipY: boolean;
    recommendedCanvasSize: [number, number];
  };
  bncJackNodes?: RigolBncManifestEntry[];
  calLug?: {
    signalNodeName: string;
    signalPos: [number, number, number];
    groundNodeName: string;
    groundPos: [number, number, number];
    frequencyHz: number;
    vpp: number;
    dutyCycle: number;
  };
  calLugPos?: [number, number, number];
  knobs?: RigolKnobManifestEntry[];
  buttons?: RigolButtonManifestEntry[];
  leds?: RigolLedManifestEntry[];
  /** Flexible terminal / dial metadata for PSU, AC Source, Multimeter */
  terminals?: Record<string, { nodeName?: string; localPos: [number, number, number]; color?: string }>;
  [key: string]: unknown;
}

export interface ResistorUVManifest {
  bodyNodeName: string;
  bodyMaterialName: string;
  axis: 'X' | 'Y' | 'Z';
  bodyXRange: [number, number];
  sideURange: [number, number];
  endCapUMargins: [number, number];
  waistURange: [number, number];
  capLeftURange: [number, number];
  capRightURange: [number, number];
  uvFormula: string;
  canvasFlipY: boolean;
  band4URanges: Array<[number, number]>;
  band5URanges: Array<[number, number]>;
}

export interface ManifestPinEntry {
  id: string;
  name: string;
  leadNode: string;
  leadExitPos?: [number, number, number];
  localTipPos: [number, number, number];
  colOffset?: number;
  rowOffset?: number;
  row?: string;
}

export interface AssetManifestEntry {
  id: string;
  filename: string;
  path: string;
  category: string;
  fileSizeBytes?: number;
  rootNodeName?: string;
  boundingBox: AssetBoundingBox;
  bodyBoundingBox?: AssetBoundingBox;
  bodyNodeNames: string[];
  leadNodeNames: string[];
  materialNames?: string[];
  totalNodeCount?: number;
  leadRadius?: number;
  recommendedSeatHeightY?: number;
  defaultPitchHoles?: number;
  frontFaceDirection?: [number, number, number];
  pins?: ManifestPinEntry[];
  resistorUV?: ResistorUVManifest;
  interactiveNodes?: RigolInteractiveManifest;
  interactiveParts?: Record<string, unknown>;
}

export interface AssetManifest {
  version: string;
  units: 'meters';
  upAxis?: '+Y';
  pitch: number;
  generatedBy?: string;
  breadboardGrid: BreadboardGridManifest;
  assets: Record<string, AssetManifestEntry>;
}

/**
 * Default fallback Phase 1 SignalSourceProvider (preserved for backwards compatibility;
 * Phase 2 live waveforms use `createSimulationSignalProvider` from `src/core/simulation/mnaEngine.ts`).
 */
export const defaultPhase1SignalProvider: SignalSourceProvider = {
  sampleChannel(channel, probeTarget, timeSpanS, sampleCount, nowS, netId) {
    const count = Math.max(16, sampleCount);
    const samplesV = new Float32Array(count);
    const dt = timeSpanS / count;
    const sampleRateHz = count / Math.max(timeSpanS, 1e-12);

    let seed = (channel * 1337 + Math.floor(nowS * 60) * 7919) | 0;
    const nextNoise = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 16) / 65536 - 0.5) * 2;
    };

    if (!probeTarget || probeTarget.kind === 'disconnected') {
      let vmin = Infinity;
      let vmax = -Infinity;
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const v = nextNoise() * 0.0008;
        samplesV[i] = v;
        if (v < vmin) vmin = v;
        if (v > vmax) vmax = v;
        sum += v;
      }
      return {
        channel,
        connected: false,
        sourceLabel: 'OPEN (0 V)',
        samplesV,
        sampleRateHz,
        vpp: vmax - vmin,
        vavg: sum / count,
        vmax,
        vmin,
        frequencyHz: null,
      };
    }

    if (probeTarget.kind === 'cal-lug') {
      const freq = 1000;
      const period = 1 / freq;
      const vLow = 0.0;
      const vHigh = 3.0;
      const riseTime = 1.5e-6;
      let vmin = Infinity;
      let vmax = -Infinity;
      let sum = 0;

      for (let i = 0; i < count; i++) {
        const t = i * dt;
        const phase = ((t % period) + period) % period;
        let v: number;
        if (phase < riseTime) {
          v = vLow + (vHigh - vLow) * (phase / riseTime);
        } else if (phase < period * 0.5) {
          const edgeDecay = Math.exp(-(phase - riseTime) / 4e-6) * 0.04;
          v = vHigh + edgeDecay;
        } else if (phase < period * 0.5 + riseTime) {
          v = vHigh - (vHigh - vLow) * ((phase - period * 0.5) / riseTime);
        } else {
          const edgeDecay = Math.exp(-(phase - period * 0.5 - riseTime) / 4e-6) * 0.04;
          v = vLow - edgeDecay;
        }
        v += nextNoise() * 0.006;
        samplesV[i] = v;
        if (v < vmin) vmin = v;
        if (v > vmax) vmax = v;
        sum += v;
      }

      return {
        channel,
        connected: true,
        sourceLabel: 'CAL 1 kHz 3Vpp',
        samplesV,
        sampleRateHz,
        vpp: vmax - vmin,
        vavg: sum / count,
        vmax,
        vmin,
        frequencyHz: freq,
      };
    }

    let vmin = Infinity;
    let vmax = -Infinity;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const t = i * dt + nowS;
      const v = Math.sin(2 * Math.PI * 50 * t) * 0.0015 + nextNoise() * 0.0012;
      samplesV[i] = v;
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
      sum += v;
    }

    const holeLabel = `${probeTarget.holeId}${netId ? ` (${netId})` : ''}`;
    return {
      channel,
      connected: true,
      sourceLabel: holeLabel,
      samplesV,
      sampleRateHz,
      vpp: vmax - vmin,
      vavg: sum / count,
      vmax,
      vmin,
      frequencyHz: null,
    };
  },
};
