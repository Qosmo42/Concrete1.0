/**
 * CircuitLoft — IEC 60062 Resistor Color Code Math & Engineering Value Utilities
 *
 * Supports:
 * - 4-band and 5-band resistor value <-> color band conversion
 * - Human input parsing ('4.7k', '4k7', '10kΩ', '220', '1M', '470R', '2R2', Persian numerals)
 * - Clean LTR SI formatting for Ohms, Farads, Henries, Volts, Seconds, Hz
 */

export type ColorBandName =
  | 'black'
  | 'brown'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'violet'
  | 'grey'
  | 'white'
  | 'gold'
  | 'silver';

export interface ColorBandMeta {
  name: ColorBandName;
  hex: string;
  labelEn: string;
  labelFa: string;
  digit?: number;
  multiplier?: number;
  tolerancePercent?: number;
  metallic?: boolean;
}

export const RESISTOR_COLOR_META: Record<ColorBandName, ColorBandMeta> = {
  black: {
    name: 'black',
    hex: '#1a1b1e',
    labelEn: 'Black',
    labelFa: 'مشکی',
    digit: 0,
    multiplier: 1,
  },
  brown: {
    name: 'brown',
    hex: '#7a4420',
    labelEn: 'Brown',
    labelFa: 'قهوه‌ای',
    digit: 1,
    multiplier: 10,
    tolerancePercent: 1,
  },
  red: {
    name: 'red',
    hex: '#c92a2a',
    labelEn: 'Red',
    labelFa: 'قرمز',
    digit: 2,
    multiplier: 100,
    tolerancePercent: 2,
  },
  orange: {
    name: 'orange',
    hex: '#e8590c',
    labelEn: 'Orange',
    labelFa: 'نارنجی',
    digit: 3,
    multiplier: 1_000,
  },
  yellow: {
    name: 'yellow',
    hex: '#f5c400',
    labelEn: 'Yellow',
    labelFa: 'زرد',
    digit: 4,
    multiplier: 10_000,
  },
  green: {
    name: 'green',
    hex: '#2b8a3e',
    labelEn: 'Green',
    labelFa: 'سبز',
    digit: 5,
    multiplier: 100_000,
    tolerancePercent: 0.5,
  },
  blue: {
    name: 'blue',
    hex: '#1971c2',
    labelEn: 'Blue',
    labelFa: 'آبی',
    digit: 6,
    multiplier: 1_000_000,
    tolerancePercent: 0.25,
  },
  violet: {
    name: 'violet',
    hex: '#7048e8',
    labelEn: 'Violet',
    labelFa: 'بنفش',
    digit: 7,
    multiplier: 10_000_000,
    tolerancePercent: 0.1,
  },
  grey: {
    name: 'grey',
    hex: '#868e96',
    labelEn: 'Grey',
    labelFa: 'خاکستری',
    digit: 8,
    multiplier: 100_000_000,
    tolerancePercent: 0.05,
  },
  white: {
    name: 'white',
    hex: '#f1f3f5',
    labelEn: 'White',
    labelFa: 'سفید',
    digit: 9,
    multiplier: 1_000_000_000,
  },
  gold: {
    name: 'gold',
    hex: '#d4af37',
    labelEn: 'Gold',
    labelFa: 'طلایی',
    multiplier: 0.1,
    tolerancePercent: 5,
    metallic: true,
  },
  silver: {
    name: 'silver',
    hex: '#c0c6cc',
    labelEn: 'Silver',
    labelFa: 'نقره‌ای',
    multiplier: 0.01,
    tolerancePercent: 10,
    metallic: true,
  },
};

const DIGIT_COLORS: ColorBandName[] = [
  'black',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'violet',
  'grey',
  'white',
];

const MULTIPLIER_BY_EXP: Record<number, ColorBandName> = {
  [-2]: 'silver',
  [-1]: 'gold',
  0: 'black',
  1: 'brown',
  2: 'red',
  3: 'orange',
  4: 'yellow',
  5: 'green',
  6: 'blue',
  7: 'violet',
  8: 'grey',
  9: 'white',
};

const TOLERANCE_TABLE: Array<{ percent: number; color: ColorBandName }> = [
  { percent: 0.05, color: 'grey' },
  { percent: 0.1, color: 'violet' },
  { percent: 0.25, color: 'blue' },
  { percent: 0.5, color: 'green' },
  { percent: 1, color: 'brown' },
  { percent: 2, color: 'red' },
  { percent: 5, color: 'gold' },
  { percent: 10, color: 'silver' },
];

export interface ResistorColorBands {
  bandCount: 4 | 5;
  bands: ColorBandName[];
  hexColors: string[];
  ohms: number;
  effectiveOhms: number;
  tolerancePercent: number;
  formattedValue: string;
}

/** Convert Persian/Arabic numerals to ASCII digits */
export function normalizeDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.');
}

function toleranceToColor(tolerancePercent: number): ColorBandName {
  let best = TOLERANCE_TABLE[TOLERANCE_TABLE.length - 2]; // gold (5%)
  let minDiff = Infinity;
  for (const entry of TOLERANCE_TABLE) {
    const diff = Math.abs(entry.percent - tolerancePercent);
    if (diff < minDiff) {
      minDiff = diff;
      best = entry;
    }
  }
  return best.color;
}

/**
 * Convert resistance in Ohms to IEC 60062 4-band or 5-band color code.
 */
export function resistanceToColorBands(
  ohms: number,
  bandCount: 4 | 5 = 4,
  tolerancePercent?: number
): ResistorColorBands {
  const tol = tolerancePercent ?? (bandCount === 5 ? 1 : 5);
  const tolColor = toleranceToColor(tol);

  if (!Number.isFinite(ohms) || ohms <= 0) {
    const fallbackBands: ColorBandName[] =
      bandCount === 5
        ? ['black', 'black', 'black', 'black', tolColor]
        : ['black', 'black', 'black', tolColor];
    return {
      bandCount,
      bands: fallbackBands,
      hexColors: fallbackBands.map((b) => RESISTOR_COLOR_META[b].hex),
      ohms: 0,
      effectiveOhms: 0,
      tolerancePercent: tol,
      formattedValue: '0 Ω',
    };
  }

  const sigDigits = bandCount === 5 ? 3 : 2;
  const minSig = bandCount === 5 ? 100 : 10;
  const maxSig = bandCount === 5 ? 999 : 99;

  // Clamp ohms to representable IEC 60062 range
  const minOhms = minSig * 0.01;
  const maxOhms = maxSig * 1e9;
  const clamped = Math.min(Math.max(ohms, minOhms), maxOhms);

  const expBase = Math.floor(Math.log10(clamped));
  let multExp = expBase - (sigDigits - 1);
  let mantissa = Math.round(clamped / Math.pow(10, multExp));

  if (mantissa > maxSig) {
    mantissa = Math.round(mantissa / 10);
    multExp += 1;
  } else if (mantissa < minSig && multExp > -2) {
    mantissa *= 10;
    multExp -= 1;
  }

  // Clamp multiplier exponent to [-2, 9]
  if (multExp < -2) {
    mantissa = Math.round(clamped / Math.pow(10, -2));
    multExp = -2;
  } else if (multExp > 9) {
    mantissa = Math.min(maxSig, Math.round(clamped / Math.pow(10, 9)));
    multExp = 9;
  }

  const digitsStr = String(Math.max(0, Math.min(maxSig, mantissa))).padStart(sigDigits, '0');
  const digitBands: ColorBandName[] = digitsStr
    .split('')
    .map((d) => DIGIT_COLORS[Number(d)] ?? 'black');

  const multColor = MULTIPLIER_BY_EXP[multExp] ?? 'black';
  const bands: ColorBandName[] = [...digitBands, multColor, tolColor];
  const effectiveOhms = Number((mantissa * Math.pow(10, multExp)).toPrecision(sigDigits));

  return {
    bandCount,
    bands,
    hexColors: bands.map((b) => RESISTOR_COLOR_META[b].hex),
    ohms,
    effectiveOhms,
    tolerancePercent: RESISTOR_COLOR_META[tolColor].tolerancePercent ?? tol,
    formattedValue: formatResistance(effectiveOhms),
  };
}

/**
 * Decode 4-band or 5-band resistor colors back into Ohms + tolerance.
 */
export function colorBandsToResistance(
  bands: ColorBandName[],
  bandCount?: 4 | 5
): { ohms: number; tolerancePercent: number } | null {
  const count = bandCount ?? (bands.length >= 5 ? 5 : 4);
  if (bands.length < count) return null;

  const sigCount = count === 5 ? 3 : 2;
  let significant = 0;
  for (let i = 0; i < sigCount; i++) {
    const digit = RESISTOR_COLOR_META[bands[i]]?.digit;
    if (digit === undefined) return null;
    significant = significant * 10 + digit;
  }

  const multiplier = RESISTOR_COLOR_META[bands[sigCount]]?.multiplier;
  if (multiplier === undefined) return null;

  const tol = RESISTOR_COLOR_META[bands[sigCount + 1]]?.tolerancePercent ?? 5;
  const ohms = Number((significant * multiplier).toPrecision(sigCount + 1));

  return { ohms, tolerancePercent: tol };
}

/**
 * Parse human resistor input strings into Ohms.
 * Examples: '4.7k', '4k7', '10kΩ', '220', '1M', '470R', '2R2', '100 ohm', '۰.۴۷k', '4.7 kΩ'
 */
export function parseResistanceInput(input: string): number | null {
  const cleaned = normalizeDigits(input)
    .trim()
    .replace(/ohms?|Ω|ω|اهم/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!cleaned) return null;

  // European / RKM notation: 4k7 -> 4.7k, 2R2 -> 2.2, 1M5 -> 1.5M, 10m5 -> 10.5mΩ
  const rkmMatch = /^(\d+)([rRkKmMgG])(\d+)$/.exec(cleaned);
  if (rkmMatch) {
    const whole = rkmMatch[1];
    const rawPrefix = rkmMatch[2];
    const prefix = rawPrefix === 'm' ? 'm' : rawPrefix.toUpperCase();
    const frac = rkmMatch[3];
    const base = parseFloat(`${whole}.${frac}`);
    const scale =
      prefix === 'm'
        ? 1e-3
        : prefix === 'R'
          ? 1
          : prefix === 'K'
            ? 1e3
            : prefix === 'M'
              ? 1e6
              : prefix === 'G'
                ? 1e9
                : 1;
    return Number.isFinite(base) && base >= 0 ? base * scale : null;
  }

  // Standard number + optional suffix: 100m, 4.7k, 220, 470R, 1M, 0.5k
  const stdMatch = /^(\d+(?:\.\d+)?|\.\d+)([rRkKmMgG])?$/.exec(cleaned);
  if (!stdMatch) return null;

  const num = parseFloat(stdMatch[1]);
  if (!Number.isFinite(num) || num < 0) return null;

  const rawSuffix = stdMatch[2] ?? '';
  const suffix = rawSuffix === 'm' ? 'm' : rawSuffix.toUpperCase();
  const scale =
    suffix === 'm'
      ? 1e-3
      : suffix === '' || suffix === 'R'
        ? 1
        : suffix === 'K'
          ? 1e3
          : suffix === 'M'
            ? 1e6
            : suffix === 'G'
              ? 1e9
              : 1;

  return num * scale;
}

function trimTrailingZeros(val: string): string {
  if (!val.includes('.')) return val;
  return val.replace(/\.?0+$/, '');
}

/** Normalize near-zero & IEEE-754 `-0` values to positive `+0` before string formatting */
export function normalizeZero(val: number, eps = 1e-15): number {
  if (!Number.isFinite(val)) return val;
  return Math.abs(val) < eps ? 0 : val === 0 ? 0 : val;
}

/** Fixed-decimal formatter guaranteed never to emit "-0", "-0.0", "-0.00", etc. */
export function formatNoNegZero(val: number, digits: number): string {
  const clean = normalizeZero(val);
  const s = clean.toFixed(digits);
  return /^-0(?:\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Format waveform/measurement engineering values without ever displaying "-0.0 nV" / "-0.0 mA" / "-0.0 V" */
export function formatWaveformUnit(rawVal: number, unit: string): string {
  if (!Number.isFinite(rawVal)) return '—';
  const val = normalizeZero(rawVal, 1e-15);
  if (unit === 'dB') return `${formatNoNegZero(val, 1)} dB`;
  if (unit === 'deg') return `${formatNoNegZero(val, 1)}°`;
  const abs = Math.abs(val);
  if (abs === 0) return unit ? `0 ${unit}` : '0';
  if (unit === 'Hz') {
    if (abs >= 1e6) return `${formatNoNegZero(val / 1e6, 2)} MHz`;
    if (abs >= 1e3) return `${formatNoNegZero(val / 1e3, 2)} kHz`;
    return `${formatNoNegZero(val, abs >= 10 ? 1 : 2)} Hz`;
  }
  if (unit === 's') {
    if (abs < 1e-6) return `${formatNoNegZero(val * 1e9, 1)} ns`;
    if (abs < 1e-3) return `${formatNoNegZero(val * 1e6, 1)} µs`;
    if (abs < 1) return `${formatNoNegZero(val * 1e3, 2)} ms`;
    return `${formatNoNegZero(val, 3)} s`;
  }
  if (unit === '') {
    if (abs >= 1e6) return `${formatNoNegZero(val / 1e6, 2)}M`;
    if (abs >= 1e3) return `${formatNoNegZero(val / 1e3, 2)}k`;
    if (abs < 1e-3) return `${formatNoNegZero(val * 1e6, 2)}µ`;
    if (abs < 1) return formatNoNegZero(val, 4);
    return formatNoNegZero(val, abs >= 100 ? 1 : 3);
  }
  if (abs >= 1e6) return `${formatNoNegZero(val / 1e6, 2)} M${unit}`;
  if (abs >= 1e3) return `${formatNoNegZero(val / 1e3, 2)} k${unit}`;
  if (abs < 1e-6) return `${formatNoNegZero(val * 1e9, 1)} n${unit}`;
  if (abs < 1e-3) return `${formatNoNegZero(val * 1e6, 1)} µ${unit}`;
  if (abs < 1) return `${formatNoNegZero(val * 1e3, 2)} m${unit}`;
  return `${formatNoNegZero(val, abs >= 10 ? 2 : 3)} ${unit}`;
}

/**
 * Format Ohms into clean LTR engineering notation (e.g., '220 Ω', '1 kΩ', '4.7 kΩ', '1 MΩ').
 */
export function formatResistance(ohms: number): string {
  const clean = normalizeZero(ohms);
  if (!Number.isFinite(clean) || clean < 0) return '—';
  if (clean === 0) return '0 Ω';
  if (clean >= 1e9) return `${trimTrailingZeros(formatNoNegZero(clean / 1e9, 3))} GΩ`;
  if (clean >= 1e6) return `${trimTrailingZeros(formatNoNegZero(clean / 1e6, 3))} MΩ`;
  if (clean >= 1e3) return `${trimTrailingZeros(formatNoNegZero(clean / 1e3, 3))} kΩ`;
  if (clean >= 1) return `${trimTrailingZeros(formatNoNegZero(clean, 2))} Ω`;
  return `${trimTrailingZeros(formatNoNegZero(clean * 1e3, 1))} mΩ`;
}

const SI_PREFIXES: Array<{ exp: number; symbol: string }> = [
  { exp: 9, symbol: 'G' },
  { exp: 6, symbol: 'M' },
  { exp: 3, symbol: 'k' },
  { exp: 0, symbol: '' },
  { exp: -3, symbol: 'm' },
  { exp: -6, symbol: 'µ' },
  { exp: -9, symbol: 'n' },
  { exp: -12, symbol: 'p' },
];

export function formatEngineeringValue(rawValue: number, unit: string): string {
  if (!Number.isFinite(rawValue)) return `— ${unit}`.trim();
  const value = normalizeZero(rawValue, 1e-15);
  if (value === 0) return `0 ${unit}`.trim();

  const abs = Math.abs(value);
  for (const p of SI_PREFIXES) {
    const threshold = Math.pow(10, p.exp);
    if (abs >= threshold * 0.999999) {
      const scaled = value / threshold;
      const digits = Math.abs(scaled) >= 100 ? 1 : Math.abs(scaled) >= 10 ? 2 : 3;
      return `${trimTrailingZeros(formatNoNegZero(scaled, digits))} ${p.symbol}${unit}`.trim();
    }
  }
  return `${trimTrailingZeros(formatNoNegZero(value * 1e12, 2))} p${unit}`.trim();
}

const PREFIX_SCALE: Record<string, number> = {
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  'µ': 1e-6,
  μ: 1e-6,
  m: 1e-3,
  '': 1,
  r: 1,
  R: 1,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  G: 1e9,
};

/**
 * Generic engineering value parser for Capacitors ('100nF', '470µF', '22p'),
 * Inductors ('100uH', '47µH'), Resistors ('4.7k'), Voltage ('3.3V'), Time ('500us').
 */
export function parseEngineeringValue(input: string, expectedUnit?: string): number | null {
  if (expectedUnit === 'Ω' || expectedUnit?.toLowerCase() === 'ohm') {
    return parseResistanceInput(input);
  }
  const normalized = normalizeDigits(input).trim().replace(/,/g, '').replace(/\s+/g, '');
  if (!normalized) return null;

  // Strip trailing unit letters (F, H, V, s, Hz, A, Ω)
  const stripped = normalized.replace(/(?:Hz|Ω|ohm|F|H|V|s|A)$/i, '');
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))([pnuµμmkKMG])?$/.exec(stripped);
  if (!match) return null;

  const num = parseFloat(match[1]);
  if (!Number.isFinite(num)) return null;

  const scale = PREFIX_SCALE[match[2] ?? ''];
  if (scale === undefined) return null;

  return num * scale;
}
