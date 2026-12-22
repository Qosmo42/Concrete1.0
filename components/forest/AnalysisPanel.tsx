"use client";

import { useEffect, useState, type ReactNode } from "react";
import type L from "leaflet";
import { DEFAULT_DENSITY, DENSITIES, GAIN_STUDY_YEARS, LOSS_YEARS, type YearRange } from "@/lib/forest";
import { analyzeForest, analyzeProvince, type ForestAnalysis, type Reference } from "@/lib/forest-analysis";
import { compareSeries, lossRatio, seriesStats, type AnnualArea } from "@/lib/forest-stats";
import { formatNumber } from "@/lib/geo";
import type { Region } from "@/lib/regions";
import AnalysisCard, { Stat } from "../map-sidebar/AnalysisCard";
import { ChoiceGroup } from "../map-sidebar/shared";
import { AnnualChart, Donut, inUnit, percent, type AreaUnit } from "./ForestCharts";

const UNITS: { id: AreaUnit; label: string }[] = [
  { id: "ha", label: "ha" },
  { id: "km2", label: "km²" },
];

// Menunggu sebentar, agar titik yang ditambahkan berturut-turut dihitung sekali saja.
const SETTLE_MS = 500;

const period = ({ from, to }: YearRange) => `${from}–${to}`;

type Outcome = { region: Region; density: number; attempt: number; failed: boolean };
type Province = { analysis: ForestAnalysis; reference: Reference | null; failed: boolean };

/** Menghitung ulang setiap kali daerah atau ambang pohonnya berubah. Hasil lama tetap ada sampai yang baru siap. */
function useForestAnalysis(region: Region | null, density: number) {
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [analysis, setAnalysis] = useState<ForestAnalysis | null>(null);
  const [province, setProvince] = useState<Province | null>(null);

  useEffect(() => {
    if (!region) return;
    const controller = new AbortController();
    const { signal } = controller;

    const run = async () => {
      let found: ForestAnalysis;
      try {
        found = await analyzeForest(region, density, signal);
        signal.throwIfAborted();
      } catch (err) {
        if (signal.aborted) return;
        console.error(err);
        setOutcome({ region, density, attempt, failed: true });
        return;
      }
      setAnalysis(found);
      setOutcome({ region, density, attempt, failed: false });
      try {
        const reference = await analyzeProvince(region, found.composition, density, signal);
        if (!signal.aborted) setProvince({ analysis: found, reference, failed: false });
      } catch (err) {
        if (signal.aborted) return;
        console.error(err);
        setProvince({ analysis: found, reference: null, failed: true });
      }
    };

    const timer = setTimeout(run, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [region, density, attempt]);

  const done = outcome?.region === region && outcome?.density === density && outcome?.attempt === attempt;
  return {
    analysis,
    loading: !done,
    failed: done && outcome!.failed,
    province: province?.analysis === analysis ? province : null,
    retry: () => setAttempt(attempt + 1),
  };
}

function Comparison({ own, province }: { own: number; province: Province | null }) {
  if (!province) return <p role="status">Calculating the province for comparison…</p>;
  if (province.failed) return <p>The province for comparison failed to load.</p>;
  if (!province.reference) {
    return <p>No comparison, because this region is as large as a province or outside any province.</p>;
  }
  const { name, composition } = province.reference;
  const difference = own - composition.treePct;
  return (
    <p>
      Tree cover here is {percent(own)}, or {formatNumber(Math.abs(difference), 1)} percentage points{" "}
      {difference < 0 ? "below" : "above"} {name} ({percent(composition.treePct)}).
    </p>
  );
}

type AnnualSectionProps = {
  title: string;
  source: string;
  tone: "loss" | "gain";
  series: AnnualArea[];
  unit: AreaUnit;
  selectedYear: number;
  onSelect: (year: number) => void;
  children: ReactNode;
};

function AnnualSection({ title, source, tone, series, unit, selectedYear, onSelect, children }: AnnualSectionProps) {
  const { total, mean, max, min, slope } = seriesStats(series);
  const selected = series.find(({ year }) => year === selectedYear);
  return (
    <section>
      <h3>{title}</h3>
      <p className="analysis-source">{source}. The dashed line is the trend.</p>
      <AnnualChart label={title} tone={tone} series={series} unit={unit} selectedYear={selectedYear} onSelect={onSelect} />
      <dl className="analysis-stats">
        <Stat label={`In ${selectedYear}`}>{selected ? inUnit(selected.ha, unit) : "No data"}</Stat>
        <Stat label="Total">{inUnit(total, unit)}</Stat>
        <Stat label="Annual mean">{inUnit(mean, unit)}</Stat>
        <Stat label={`Highest, ${max.year}`}>{inUnit(max.ha, unit)}</Stat>
        <Stat label={`Lowest, ${min.year}`}>{inUnit(min.ha, unit)}</Stat>
        <Stat label={slope < 0 ? "Downward trend/year" : "Upward trend/year"}>{inUnit(Math.abs(slope), unit)}</Stat>
      </dl>
      <p className="analysis-note">{children}</p>
    </section>
  );
}

const ratioText = (lossHa: number, gainHa: number) => {
  const ratio = lossRatio(lossHa, gainHa);
  return ratio === null ? "—" : `${formatNumber(ratio, 2)} : 1`;
};

function Summary({ analysis, unit }: { analysis: ForestAnalysis; unit: AreaUnit }) {
  const [comparable, setComparable] = useState(false);
  const loss = comparable ? analysis.landCoverLoss : analysis.loss;
  const { lossHa, gainHa, netHa } = compareSeries(loss, analysis.gain);
  const gainOf = new Map(analysis.gain.map(({ year, ha }) => [year, ha]));

  return (
    <section>
      <h3>Change summary</h3>
      <p className="analysis-source">{period(GAIN_STUDY_YEARS)}, the years both datasets cover.</p>
      <label className="analysis-switch">
        <span>
          Like-for-like comparison
          <small>Loss is also calculated from Sentinel-2</small>
        </span>
        <input type="checkbox" role="switch" checked={comparable} onChange={(e) => setComparable(e.target.checked)} />
      </label>
      <dl className="analysis-stats">
        <Stat label="Loss">{inUnit(lossHa, unit)}</Stat>
        <Stat label="Gain">{inUnit(gainHa, unit)}</Stat>
        <Stat label="Loss : gain">{ratioText(lossHa, gainHa)}</Stat>
      </dl>
      <div className={`analysis-net ${comparable ? "" : "indicative"}`}>
        <span>Net change{!comparable && <em>⚠ Indicative</em>}</span>
        <strong>{netHa > 0 && "+"}{inUnit(netHa, unit)}</strong>
        <small>Gain − loss</small>
      </div>
      {!comparable && (
        <p className="analysis-note">
          Loss (Hansen, 30 m) and gain (Sentinel-2, 10 m) use different definitions and methods, so the difference is not an
          official forest area balance.
        </p>
      )}
      <details>
        <summary>Annual data</summary>
        <table>
          <thead>
            <tr><th>Year</th><th>Loss</th><th>Gain</th><th>Ratio</th></tr>
          </thead>
          <tbody>
            {loss.map(({ year, ha }) => {
              const gained = gainOf.get(year);
              return (
                <tr key={year}>
                  <th>{year}</th>
                  <td>{inUnit(ha, unit)}</td>
                  <td>{gained === undefined ? "—" : inUnit(gained, unit)}</td>
                  <td>{gained === undefined ? "—" : ratioText(ha, gained)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}

type AnalysisPanelProps = { map: L.Map; region: Region | null; onClose: () => void };

/** Kartu analisis tutupan dan perubahan hutan untuk daerah yang sedang dipilih. */
export default function AnalysisPanel({ map, region, onClose }: AnalysisPanelProps) {
  const [unit, setUnit] = useState<AreaUnit>("ha");
  const [density, setDensity] = useState(DEFAULT_DENSITY);
  const [selectedYear, setSelectedYear] = useState(LOSS_YEARS.to);
  const { analysis, loading, failed, province, retry } = useForestAnalysis(region, density);

  return (
    <AnalysisCard
      map={map}
      title="Forest change analysis"
      subtitle={region?.name ?? "No region yet"}
      busy={region !== null && loading}
      controls={<ChoiceGroup options={UNITS} value={unit} onChange={setUnit} />}
      onClose={onClose}
    >
      {!region && <p className="analysis-status">Choose a Region, or draw a Polygon with at least 3 points.</p>}
      {region && loading && <p className="analysis-status loading" role="status">Calculating {region.name}…</p>}
      {region && failed && (
        <p className="analysis-status" role="alert">
          Data failed to load. Check your internet connection, then <button type="button" onClick={retry}>try again</button>.
        </p>
      )}

      {region && analysis && !failed && (
        <div className={`analysis-body ${loading ? "stale" : ""}`}>
          <section>
            <h3>Tree cover composition</h3>
            <dl className="analysis-stats cards">
              <Stat label="Land area">{inUnit(analysis.composition.landHa, unit)}</Stat>
              <Stat label="Tree cover extent">{percent(analysis.composition.treePct)}</Stat>
              <Stat label="Tree cover area">{inUnit(analysis.composition.treeHa, unit)}</Stat>
              <Stat label="Other land cover">{inUnit(analysis.composition.landHa - analysis.composition.treeHa, unit)}</Stat>
            </dl>
            <div className="donuts">
              <Donut title="This region" composition={analysis.composition} unit={unit} />
              {province?.reference && <Donut title={province.reference.name} composition={province.reference.composition} unit={unit} />}
            </div>
            <p className="donut-legend"><span className="tree" />Tree cover <span />Other land cover</p>
            <Comparison own={analysis.composition.treePct} province={province} />
            <label className="layer-choice">
              <span>Canopy density</span>
              <select value={density} onChange={(e) => setDensity(Number(e.target.value))}>
                {DENSITIES.map((value) => <option key={value} value={value}>&gt;{value}%</option>)}
              </select>
            </label>
            <p className="analysis-note">
              Trees present in 2000 with no recorded loss through {LOSS_YEARS.to}. Trees that grew after 2000 are not included.
              {analysis.composition.waterHa >= 1 && ` ${inUnit(analysis.composition.waterHa, unit)} of water is excluded.`}
            </p>
          </section>

          <AnnualSection
            title="Annual tree cover loss"
            source={`Hansen GFC v1.13, ${period(LOSS_YEARS)}`}
            tone="loss"
            series={analysis.loss}
            unit={unit}
            selectedYear={selectedYear}
            onSelect={setSelectedYear}
          >
            Includes plantation harvests and fires, so it is not the same as deforestation by official definitions.
          </AnnualSection>

          <AnnualSection
            title="Annual tree cover gain"
            source={`Sentinel-2 Land Cover, ${period(GAIN_STUDY_YEARS)}`}
            tone="gain"
            series={analysis.gain}
            unit={unit}
            selectedYear={selectedYear}
            onSelect={setSelectedYear}
          >
            Areas that were not trees one year and became trees the next. They may be farms, plantations, or classification
            errors, so not necessarily natural forest recovering.
          </AnnualSection>

          <Summary analysis={analysis} unit={unit} />

          <footer>
            <p>
              {analysis.estimated && "This region is large, so its tree area is an estimate, off by about 1%. "}
              Sentinel-2 is calculated at {formatNumber(analysis.pixelMeters)} m per pixel. All figures come from remote sensing and
              are not official statistics.
            </p>
            <p>
              Data: <a href="https://www.science.org/doi/10.1126/science.1244693" target="_blank" rel="noreferrer">Hansen et al. 2013</a>,
              UMD/Google/USGS/NASA via Global Forest Watch;{" "}
              <a href="https://livingatlas.arcgis.com/landcover/" target="_blank" rel="noreferrer">Sentinel-2 Land Cover</a>, Impact
              Observatory, Microsoft, and Esri (CC BY 4.0); boundaries © OpenStreetMap contributors.
            </p>
          </footer>
        </div>
      )}
    </AnalysisCard>
  );
}
