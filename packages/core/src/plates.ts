export interface PlateSpec {
  weightKg: number;
  label: string;
  colorHex: string;
  textColorHex: string;
  diameterRatio: number; // Relative to 450mm standard 25kg/20kg plate
  thicknessPx: number;
}

export const IPF_CALIBRATED_PLATES: PlateSpec[] = [
  { weightKg: 25, label: '25', colorHex: '#DC2626', textColorHex: '#FFFFFF', diameterRatio: 1.0, thicknessPx: 20 },
  { weightKg: 20, label: '20', colorHex: '#2563EB', textColorHex: '#FFFFFF', diameterRatio: 1.0, thicknessPx: 18 },
  { weightKg: 15, label: '15', colorHex: '#EAB308', textColorHex: '#111827', diameterRatio: 0.89, thicknessPx: 16 },
  { weightKg: 10, label: '10', colorHex: '#16A34A', textColorHex: '#FFFFFF', diameterRatio: 0.72, thicknessPx: 15 },
  { weightKg: 5, label: '5', colorHex: '#F3F4F6', textColorHex: '#111827', diameterRatio: 0.54, thicknessPx: 13 },
  { weightKg: 2.5, label: '2.5', colorHex: '#1F2937', textColorHex: '#F9FAFB', diameterRatio: 0.44, thicknessPx: 11 },
  { weightKg: 1.25, label: '1.25', colorHex: '#9CA3AF', textColorHex: '#111827', diameterRatio: 0.36, thicknessPx: 9 },
  { weightKg: 0.5, label: '0.5', colorHex: '#D1D5DB', textColorHex: '#111827', diameterRatio: 0.3, thicknessPx: 7 },
  { weightKg: 0.25, label: '0.25', colorHex: '#E5E7EB', textColorHex: '#111827', diameterRatio: 0.26, thicknessPx: 6 },
];

export interface PlateLoadOptions {
  barWeightKg?: number;
  includeCompetitionCollars?: boolean; // 2.5 kg per collar = 5 kg total
  allowFractional?: boolean; // 0.5 kg and 0.25 kg micro plates
}

export interface PlateLoadResult {
  targetWeightKg: number;
  achievedWeightKg: number;
  remainderKg: number;
  barWeightKg: number;
  collarsWeightKg: number;
  perSide: Array<{ plate: PlateSpec; count: number }>;
  perSideFlat: PlateSpec[];
}

export function calculatePlateLoad(
  targetWeightKg: number,
  options: PlateLoadOptions = {},
): PlateLoadResult {
  const barWeightKg = options.barWeightKg ?? 20;
  const collarsWeightKg = options.includeCompetitionCollars ? 5 : 0;
  const allowFractional = options.allowFractional ?? false;
  const baseWeightKg = barWeightKg + collarsWeightKg;

  if (!Number.isFinite(targetWeightKg) || targetWeightKg <= baseWeightKg) {
    return {
      targetWeightKg: Math.max(0, targetWeightKg || 0),
      achievedWeightKg: baseWeightKg,
      remainderKg: Number((targetWeightKg - baseWeightKg).toFixed(2)),
      barWeightKg,
      collarsWeightKg,
      perSide: [],
      perSideFlat: [],
    };
  }

  const availablePlates = allowFractional
    ? IPF_CALIBRATED_PLATES
    : IPF_CALIBRATED_PLATES.filter((p) => p.weightKg >= 1.25);

  // Work in integer units of 0.25kg to avoid floating point drift
  let remainingPerSideQuarterKg = Math.round(((targetWeightKg - baseWeightKg) / 2) * 4);
  const perSide: Array<{ plate: PlateSpec; count: number }> = [];
  const perSideFlat: PlateSpec[] = [];

  for (const plate of availablePlates) {
    const plateQuarterKg = Math.round(plate.weightKg * 4);
    if (remainingPerSideQuarterKg >= plateQuarterKg) {
      const count = Math.floor(remainingPerSideQuarterKg / plateQuarterKg);
      remainingPerSideQuarterKg -= count * plateQuarterKg;
      perSide.push({ plate, count });
      for (let i = 0; i < count; i++) {
        perSideFlat.push(plate);
      }
    }
  }

  const loadedPlatesTotalKg = perSide.reduce((acc, item) => acc + item.plate.weightKg * item.count * 2, 0);
  const achievedWeightKg = Number((baseWeightKg + loadedPlatesTotalKg).toFixed(2));
  const remainderKg = Number((targetWeightKg - achievedWeightKg).toFixed(2));

  return {
    targetWeightKg,
    achievedWeightKg,
    remainderKg,
    barWeightKg,
    collarsWeightKg,
    perSide,
    perSideFlat,
  };
}
