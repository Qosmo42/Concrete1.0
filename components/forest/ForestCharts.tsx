import type { CSSProperties } from "react";
import { niceCeiling, seriesStats, type AnnualArea, type Composition } from "@/lib/forest-stats";
import { formatNumber } from "@/lib/geo";

export type AreaUnit = "ha" | "km2";

export const inUnit = (ha: number, unit: AreaUnit) =>
  unit === "ha" ? `${formatNumber(ha, Math.abs(ha) < 1000 ? 1 : 0)} ha` : `${formatNumber(ha / 100, 2)} km²`;

export const percent = (value: number) => `${value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export function Donut({ title, composition, unit }: { title: string; composition: Composition; unit: AreaUnit }) {
  const { treeHa, landHa, treePct } = composition;
  return (
    <figure className="donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={`${title}: ${percent(treePct)} tree cover`}>
        <circle cx="60" cy="60" r="48">
          <title>{`Other land cover: ${inUnit(landHa - treeHa, unit)} (${percent(100 - treePct)})`}</title>
        </circle>
        <circle className="donut-tree" cx="60" cy="60" r="48" pathLength={100} strokeDasharray={`${treePct} 100`}>
          <title>{`Tree cover: ${inUnit(treeHa, unit)} (${percent(treePct)})`}</title>
        </circle>
        <text x="60" y="60">{percent(treePct)}</text>
      </svg>
      <figcaption>{title}</figcaption>
    </figure>
  );
}

type AnnualChartProps = {
  label: string;
  tone: "loss" | "gain";
  series: AnnualArea[];
  unit: AreaUnit;
  selectedYear: number;
  onSelect: (year: number) => void;
};

/** Grafik batang tahunan dengan garis tren. Setiap batang adalah tombol untuk memilih tahunnya. */
export function AnnualChart({ label, tone, series, unit, selectedYear, onSelect }: AnnualChartProps) {
  const { max, trendAt } = seriesStats(series);
  const perUnit = unit === "ha" ? 1 : 100;
  const top = niceCeiling(max.ha / perUnit);
  const heightOf = (ha: number) => Math.min(100, Math.max(0, (ha / perUnit / top) * 100));
  const tickEvery = Math.ceil(series.length / 7);
  const last = series.length - 1;
  const half = 50 / series.length;

  return (
    <div className={`annual-chart ${tone}`} role="group" aria-label={label}>
      <div className="annual-axis" aria-hidden="true">
        {[top, top / 2, 0].map((tick) => <span key={tick}>{formatNumber(tick, 3)}</span>)}
      </div>
      <div className="annual-plot">
        {series.map(({ year, ha }, index) => (
          <button
            key={year}
            type="button"
            aria-pressed={year === selectedYear}
            aria-label={`${year}: ${inUnit(ha, unit)}`}
            style={{ "--height": `${heightOf(ha)}%`, "--shift": `${(-100 * index) / last}%` } as CSSProperties}
            onClick={() => onSelect(year)}
          >
            <span className="annual-tip"><strong>{year}</strong> {inUnit(ha, unit)}</span>
          </button>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line
            x1={half}
            x2={100 - half}
            y1={100 - heightOf(trendAt(series[0].year))}
            y2={100 - heightOf(trendAt(series[last].year))}
          />
        </svg>
      </div>
      <div className="annual-years" aria-hidden="true">
        {series.map(({ year }, index) => <span key={year}>{(last - index) % tickEvery === 0 && year}</span>)}
      </div>
    </div>
  );
}
