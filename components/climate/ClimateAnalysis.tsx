"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import type L from "leaflet";
import {
  annualRain,
  CALM_SPEED,
  climatology,
  climatologyCsv,
  csvSource,
  fetchClimate,
  fetchRoses,
  mean,
  mergeRoses,
  MONTH_NAMES,
  monthlyCsv,
  placeKey,
  resultantWind,
  roseCsv,
  rosePeriod,
  SECTORS,
  sectorOf,
  type Climate,
  type ClimateMonth,
  type ClimateValues,
  type LocalNormals,
  type Period,
} from "@/lib/climate";
import { formatNumber, type LatLng } from "@/lib/geo";
import AnalysisCard, { Stat } from "../map-sidebar/AnalysisCard";
import { DownloadIcon } from "../map-sidebar/icons";
import { ChoiceGroup, downloadFile } from "../map-sidebar/shared";
import { ClimateChart, WindRoseChart } from "./ClimateCharts";

// Menunggu sebentar, agar titik atau tahun yang diganti berturut-turut diunduh sekali saja.
const SETTLE_MS = 400;

/** Mengunduh ulang setiap kali `key` berubah. Data lama tetap ada sampai yang baru siap. */
function useRemote<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<{ id: string; data: T | null } | null>(null);
  const id = `${key}#${attempt}`;
  const start = useEffectEvent(load);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      let data: T | null = null;
      try {
        data = await start(controller.signal);
      } catch (err) {
        if (!controller.signal.aborted) console.error(err);
      }
      if (!controller.signal.aborted) setOutcome({ id, data });
    };
    const timer = setTimeout(run, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id]);

  return {
    data: outcome?.data ?? null,
    loading: outcome?.id !== id,
    failed: outcome?.id === id && outcome.data === null,
    retry: () => setAttempt(attempt + 1),
  };
}

type StatusProps = { loading: boolean; failed: boolean; retry: () => void; children: ReactNode };

function Status({ loading, failed, retry, children }: StatusProps) {
  if (loading) return <p className="analysis-status loading" role="status">{children}</p>;
  if (!failed) return null;
  return (
    <p className="analysis-status" role="alert">
      Climate data failed to load. Check your internet connection, then <button type="button" onClick={retry}>try again</button>.
    </p>
  );
}

const DownloadCsv = ({ name, csv }: { name: string; csv: () => string }) => (
  <button type="button" className="climate-csv" onClick={() => downloadFile(new Blob([csv()], { type: "text/csv" }), name)}>
    <DownloadIcon />
    <span>Download CSV</span>
  </button>
);

type Parameter = "temperature" | "rain" | "wind" | "humidity";
type View = "series" | "normals";

const PARAMETERS: { id: Parameter; label: string }[] = [
  { id: "temperature", label: "Temperature" },
  { id: "rain", label: "Precipitation" },
  { id: "wind", label: "Wind" },
  { id: "humidity", label: "Humidity" },
];

const VIEWS: { id: View; label: string }[] = [
  { id: "series", label: "Time series" },
  { id: "normals", label: "Monthly climatology" },
];

const DIRECTION_SCALE = [
  { value: 0, label: "N" },
  { value: 90, label: "E" },
  { value: 180, label: "S" },
  { value: 270, label: "W" },
  { value: 360, label: "N" },
];

const unitOf = (unit: string, digits: number) => (value: number) => `${formatNumber(value, digits)} ${unit}`;
const celsius = unitOf("°C", 1);
const millimeters = unitOf("mm", 0);
const metersPerSecond = unitOf("m/s", 1);
const percent = (value: number) => `${formatNumber(value)}%`;
const bearing = (degrees: number) => `${formatNumber(degrees)}° (${SECTORS[sectorOf(degrees)]})`;

const orDash = (value: number | null, format: (value: number) => string) => (value === null ? "—" : format(value));
const periodText = ({ from, to }: Period) => (from === to ? String(from) : `${from}–${to}`);

/** Keterangan sumbu waktu: per triwulan untuk periode pendek, selebihnya per beberapa tahun. */
function timeMarks(months: ClimateMonth[]) {
  const years = Math.ceil(months.length / 12);
  const every = Math.ceil(years / 6);
  const marks = new Map<number, string>();
  months.forEach(({ year, month }, index) => {
    if (years <= 2) {
      if (month % 3 === 1) marks.set(index, `${MONTH_NAMES[month - 1]} ${String(year).slice(2)}`);
    } else if (month === 1 && year % every === 0) marks.set(index, String(year));
  });
  return marks;
}

type WindRoseSectionProps = { point: LatLng; period: Period; windRatio: number };

function WindRoseSection({ point, period, windRatio }: WindRoseSectionProps) {
  const [month, setMonth] = useState(0);
  const { data, ...status } = useRemote(`${placeKey(point)},${windRatio},${period.from}-${period.to}`, (signal) =>
    fetchRoses(point, period, windRatio, signal),
  );
  const rose = data && mergeRoses(month ? [data[month - 1]] : data);

  return (
    <section>
      <h3>Wind rose</h3>
      <p className="analysis-source">How often the wind blows from each direction. Hourly data, {periodText(period)}.</p>
      <label className="layer-choice">
        <span>Month</span>
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          <option value={0}>All</option>
          {MONTH_NAMES.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
        </select>
      </label>
      <Status {...status}>Downloading hourly wind data…</Status>
      {rose?.total === 0 && <p className="analysis-note">No data for that month yet.</p>}
      {rose !== null && rose.total > 0 && (
        <div className={`climate-rose ${status.loading ? "stale" : ""}`}>
          <WindRoseChart label={`Wind rose ${periodText(period)}`} rose={rose} />
          <p className="analysis-note">
            Calm (below {formatNumber(CALM_SPEED, 1)} m/s): {formatNumber((rose.calm / rose.total) * 100, 1)}% of{" "}
            {formatNumber(rose.total)} hours. Bar length is the share of time.
          </p>
          <DownloadCsv name="wind-rose.csv" csv={() => roseCsv(csvSource(windRatio !== 1), point, period, rose)} />
        </div>
      )}
    </section>
  );
}

function Results({ point, climate: { months, windRatio, local } }: { point: LatLng; climate: Climate }) {
  const source = csvSource(local !== null, Boolean(local?.rain));
  const first = months[0];
  const last = months[months.length - 1];
  const lastFullYear = last.month === 12 ? last.year : last.year - 1;
  const years = Array.from({ length: last.year - first.year + 1 }, (_, i) => first.year + i);
  const [period, setPeriod] = useState<Period>({ from: first.year, to: lastFullYear });
  const [parameter, setParameter] = useState<Parameter>("temperature");
  const [view, setView] = useState<View>("series");
  const [tableOpen, setTableOpen] = useState(false);

  const chosen = months.filter(({ year }) => year >= period.from && year <= period.to);
  const normals = climatology(chosen);
  const meanOf = (key: keyof ClimateValues) => mean(chosen.map(({ values }) => values[key]));
  const roseYears = rosePeriod(period);

  const isSeries = view === "series";
  const rows = (isSeries ? chosen : normals).map(({ values }) => values);
  const winds = rows.map(resultantWind);
  const pick = (key: keyof ClimateValues) => rows.map((values) => values[key]);
  const points = isSeries ? chosen.map(({ year, month }) => `${MONTH_NAMES[month - 1]} ${year}`) : MONTH_NAMES;
  const time = { points, marks: isSeries ? timeMarks(chosen) : new Map(MONTH_NAMES.entries()) };

  return (
    <>
      <section>
        <div className="climate-period">
          <label>
            <span>From year</span>
            <select value={period.from} onChange={(e) => setPeriod({ ...period, from: Number(e.target.value) })}>
              {years.filter((year) => year <= period.to).map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
          <label>
            <span>To year</span>
            <select value={period.to} onChange={(e) => setPeriod({ ...period, to: Number(e.target.value) })}>
              {years.filter((year) => year >= period.from).map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
        </div>
        <dl className="analysis-stats cards">
          <Stat label="Mean temperature">{orDash(meanOf("temperature"), celsius)}</Stat>
          <Stat label="Annual precipitation">{orDash(annualRain(normals), millimeters)}</Stat>
          <Stat label="Wind speed">{orDash(meanOf("windSpeed"), metersPerSecond)}</Stat>
          <Stat label="Relative humidity">{orDash(meanOf("humidity"), percent)}</Stat>
        </dl>
        <p className="analysis-note">
          Data available through {MONTH_NAMES[last.month - 1]} {last.year}.
          {period.to > lastFullYear && ` ${period.to} is incomplete, so its averages do not cover a full year.`}
        </p>
      </section>

      <div className="climate-tabs">
        <ChoiceGroup options={PARAMETERS} value={parameter} onChange={setParameter} />
        <ChoiceGroup options={VIEWS} value={view} onChange={setView} />
      </div>

      {parameter === "temperature" && (
        <section>
          <h3>Air temperature</h3>
          <p className="analysis-source">Maximum and minimum are the extremes within each month, 2 m above ground.</p>
          <ClimateChart
            {...time}
            label="Air temperature"
            kind="line"
            format={celsius}
            lines={[
              { name: "Maximum", tone: "max", values: pick("temperatureMax") },
              { name: "Mean", tone: "mean", values: pick("temperature") },
              { name: "Minimum", tone: "min", values: pick("temperatureMin") },
            ]}
          />
        </section>
      )}
      {parameter === "rain" && (
        <section>
          <h3>Precipitation</h3>
          <p className="analysis-source">Monthly total, mm.</p>
          <ClimateChart
            {...time}
            label="Precipitation"
            kind="bar"
            format={millimeters}
            lines={[{ name: "Precipitation", tone: "rain", values: pick("rain") }]}
          />
        </section>
      )}
      {parameter === "humidity" && (
        <section>
          <h3>Relative humidity</h3>
          <p className="analysis-source">Monthly mean, 2 m above ground.</p>
          <ClimateChart
            {...time}
            label="Relative humidity"
            kind="line"
            format={percent}
            lines={[{ name: "Humidity", tone: "humidity", values: pick("humidity") }]}
          />
        </section>
      )}
      {parameter === "wind" && (
        <>
          <section>
            <h3>Wind speed</h3>
            <p className="analysis-source">10 m above ground. The resultant is lower than the mean when the wind changes direction.</p>
            <ClimateChart
              {...time}
              label="Wind speed"
              kind="line"
              format={metersPerSecond}
              lines={[
                { name: "Resultant", tone: "vector", values: winds.map(({ speed }) => speed) },
                { name: "Mean", tone: "wind", values: pick("windSpeed") },
              ]}
            />
          </section>
          <section>
            <h3>Resultant direction</h3>
            <p className="analysis-source">Where the wind came from overall in each month.</p>
            <ClimateChart
              {...time}
              label="Resultant wind direction"
              kind="dot"
              format={bearing}
              scale={DIRECTION_SCALE}
              lines={[{ name: "From", tone: "vector", values: winds.map(({ direction }) => direction) }]}
            />
          </section>
          {roseYears ? (
            <WindRoseSection point={point} period={roseYears} windRatio={windRatio} />
          ) : (
            <section>
              <h3>Wind rose</h3>
              <p className="analysis-note">Hourly wind data starts in 2001. Choose a later period.</p>
            </section>
          )}
        </>
      )}

      <section>
        <details onToggle={(e) => setTableOpen(e.currentTarget.open)}>
          <summary>Data table</summary>
          {tableOpen && (
            <table>
              <thead>
                <tr><th>Month</th><th>°C</th><th>mm</th><th>m/s</th><th>Dir.</th><th>RH</th></tr>
              </thead>
              <tbody>
                {rows.map((values, index) => (
                  <tr key={points[index]}>
                    <th>{points[index]}</th>
                    <td>{orDash(values.temperature, (value) => formatNumber(value, 1))}</td>
                    <td>{orDash(values.rain, (value) => formatNumber(value))}</td>
                    <td>{orDash(values.windSpeed, (value) => formatNumber(value, 1))}</td>
                    <td>{orDash(winds[index].direction, (value) => SECTORS[sectorOf(value)])}</td>
                    <td>{orDash(values.humidity, percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
        {isSeries ? (
          <DownloadCsv name="climate-monthly.csv" csv={() => monthlyCsv(source, point, period, chosen)} />
        ) : (
          <DownloadCsv name="climate-climatology.csv" csv={() => climatologyCsv(source, point, period, normals)} />
        )}
      </section>
    </>
  );
}

/** Menyebut luas wilayah yang diwakili tiap datanya. */
function scopeText({ local, localFailed }: Climate) {
  if (!local) return `Detailed data ${localFailed ? "failed to load" : "is not available for this area"}, so values are averages for a 55 × 69 km cell.`;
  const coarse = [local.windSpeed === null && "wind", !local.rain && "precipitation"].filter(Boolean).join(" and ");
  return [
    `Temperature${local.windSpeed === null ? "" : ", wind,"} and humidity are for the 1 km cell drawn on the map`,
    local.rain && ", and precipitation is for a 5.5 km cell",
    coarse && `. There is no detailed ${coarse} data at this point, so a 55 × 69 km average is used`,
    ".",
  ].filter(Boolean).join("");
}

type ClimateAnalysisProps = { map: L.Map; point: LatLng; onClose: () => void };

/** Kartu analisis iklim untuk satu titik. */
export default function ClimateAnalysis({ map, point, onClose }: ClimateAnalysisProps) {
  const { data: climate, ...status } = useRemote(placeKey(point), (signal) => fetchClimate(point, signal));

  return (
    <AnalysisCard
      map={map}
      title="Climate analysis"
      subtitle={`${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`}
      busy={status.loading}
      onClose={onClose}
    >
      <Status {...status}>Downloading climate data since 1981…</Status>
      {climate && (
        <div className={`analysis-body ${status.loading ? "stale" : ""}`}>
          {climate.localFailed && !status.loading && (
            <p className="analysis-status" role="status">
              Detailed 1 km data is unavailable right now. The values below are NASA POWER averages for a 55 × 69 km cell.{" "}
              <button type="button" onClick={status.retry}>Try again</button>
            </p>
          )}
          <Results point={point} climate={climate} />
          <footer>
            <p>{scopeText(climate)} These are estimates, not weather station measurements.</p>
            <p>
              Data: <a href="https://power.larc.nasa.gov/" target="_blank" rel="noreferrer">NASA POWER</a>
              {climate.local && <>, adjusted with <a href="https://chelsa-climate.org/" target="_blank" rel="noreferrer">CHELSA</a></>}
              {climate.local?.rain && <> and <a href="https://www.chc.ucsb.edu/data" target="_blank" rel="noreferrer">CHPclim</a></>}.
            </p>
          </footer>
        </div>
      )}
    </AnalysisCard>
  );
}
