export type Gender = 'male' | 'female';
export type Equipment = 'classic' | 'equipped';
export type EventType = 'sbd' | 'bench';
export type WeightUnit = 'kg' | 'lb';

export const KG_TO_LB = 2.20462262185;

export function kgToLb(kg: number): number {
  return kg * KG_TO_LB;
}

export function lbToKg(lb: number): number {
  return lb / KG_TO_LB;
}

export function roundToNearest(value: number, increment: number): number {
  if (increment <= 0) return value;
  return Math.round(value / increment) * increment;
}

interface GLParams {
  a: number;
  b: number;
  c: number;
}

const IPF_GL_COEFFICIENTS: Record<Gender, Record<Equipment, Record<EventType, GLParams>>> = {
  male: {
    classic: {
      sbd: { a: 1199.72839, b: 1025.18162, c: 0.00921 },
      bench: { a: 320.98041, b: 281.40258, c: 0.01008 },
    },
    equipped: {
      sbd: { a: 1236.25115, b: 1449.21864, c: 0.01644 },
      bench: { a: 381.22073, b: 733.79378, c: 0.02398 },
    },
  },
  female: {
    classic: {
      sbd: { a: 610.32796, b: 1045.59282, c: 0.03048 },
      bench: { a: 142.40398, b: 442.52671, c: 0.04724 },
    },
    equipped: {
      sbd: { a: 758.63878, b: 949.31382, c: 0.02435 },
      bench: { a: 221.82209, b: 357.00377, c: 0.02937 },
    },
  },
};

/**
 * Official IPF Goodlift (GL) Points calculation.
 * Returns 0 if bodyweight < 35 kg or total <= 0.
 */
export function calculateIpfGlPoints(
  bodyweightKg: number,
  totalKg: number,
  gender: Gender,
  equipment: Equipment = 'classic',
  eventType: EventType = 'sbd',
): number {
  if (bodyweightKg < 35 || totalKg <= 0 || !Number.isFinite(bodyweightKg) || !Number.isFinite(totalKg)) {
    return 0;
  }
  const { a, b, c } = IPF_GL_COEFFICIENTS[gender][equipment][eventType];
  const denom = a - b * Math.exp(-c * bodyweightKg);
  if (denom <= 0) return 0;
  const coeff = 100 / denom;
  return Number((coeff * totalKg).toFixed(2));
}

const DOTS_COEFFICIENTS: Record<Gender, { a: number; b: number; c: number; d: number; e: number; minBw: number; maxBw: number }> = {
  male: {
    a: -0.000001093,
    b: 0.0007391293,
    c: -0.1918759221,
    d: 24.0900756,
    e: -307.75076,
    minBw: 40,
    maxBw: 210,
  },
  female: {
    a: -0.0000010706,
    b: 0.0005158568,
    c: -0.1126655495,
    d: 13.6175032,
    e: -57.96288,
    minBw: 40,
    maxBw: 150,
  },
};

/**
 * Official DOTS score calculation.
 */
export function calculateDots(bodyweightKg: number, totalKg: number, gender: Gender): number {
  if (bodyweightKg <= 0 || totalKg <= 0 || !Number.isFinite(bodyweightKg) || !Number.isFinite(totalKg)) {
    return 0;
  }
  const cfg = DOTS_COEFFICIENTS[gender];
  const bw = Math.min(Math.max(bodyweightKg, cfg.minBw), cfg.maxBw);
  const denom =
    cfg.a * Math.pow(bw, 4) +
    cfg.b * Math.pow(bw, 3) +
    cfg.c * Math.pow(bw, 2) +
    cfg.d * bw +
    cfg.e;
  if (denom <= 0) return 0;
  return Number(((500 / denom) * totalKg).toFixed(2));
}

export const IPF_WEIGHT_CLASSES: Record<Gender, string[]> = {
  male: ['59', '66', '74', '83', '93', '105', '120', '120+'],
  female: ['47', '52', '57', '63', '69', '76', '84', '84+'],
};

export function getIpfWeightClass(bodyweightKg: number, gender: Gender): string {
  const limits = gender === 'male' ? [59, 66, 74, 83, 93, 105, 120] : [47, 52, 57, 63, 69, 76, 84];
  for (const limit of limits) {
    if (bodyweightKg <= limit) return String(limit);
  }
  return gender === 'male' ? '120+' : '84+';
}
