import { GAIN_STUDY_YEARS, type YearRange } from "./forest.ts";

export type AnnualArea = { year: number; ha: number };
export type Composition = { landHa: number; waterHa: number; treeHa: number; treePct: number };

const sum = (series: AnnualArea[]) => series.reduce((total, { ha }) => total + ha, 0);

/** Total, rata-rata, puncak, dan garis tren (kuadrat terkecil) sebuah deret tahunan. */
export function seriesStats(series: AnnualArea[]) {
  const total = sum(series);
  const mean = total / series.length;
  const middle = (series[0].year + series[series.length - 1].year) / 2;
  const spread = series.reduce((all, { year }) => all + (year - middle) ** 2, 0);
  const slope = series.reduce((all, { year, ha }) => all + (year - middle) * (ha - mean), 0) / spread;
  return {
    total,
    mean,
    max: series.reduce((best, item) => (item.ha > best.ha ? item : best)),
    min: series.reduce((best, item) => (item.ha < best.ha ? item : best)),
    slope,
    trendAt: (year: number) => mean + slope * (year - middle),
  };
}

/** Kehilangan dan pertumbuhan hanya pada tahun yang dimiliki keduanya. */
export function compareSeries(loss: AnnualArea[], gain: AnnualArea[], { from, to }: YearRange = GAIN_STUDY_YEARS) {
  const within = ({ year }: AnnualArea) => year >= from && year <= to;
  const lossHa = sum(loss.filter(within));
  const gainHa = sum(gain.filter(within));
  return { lossHa, gainHa, netHa: gainHa - lossHa };
}

/** Berapa hektare hilang untuk setiap hektare yang tumbuh; null bila tidak ada yang tumbuh. */
export const lossRatio = (lossHa: number, gainHa: number) => (gainHa > 0 ? lossHa / gainHa : null);

/** Batas atas sumbu grafik: angka bulat terdekat yang mudah dibagi dua. */
export function niceCeiling(value: number) {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 6, 8, 10].find((step) => step * unit >= value)! * unit;
}
