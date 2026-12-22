import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { niceTicks, SECTORS, SPEED_CLASSES, speedClassLabel, type WindRose } from "@/lib/climate";
import { formatNumber } from "@/lib/geo";

type Line = {
  name: string;
  tone: "max" | "mean" | "min" | "rain" | "humidity" | "wind" | "vector";
  values: (number | null)[];
};

type ClimateChartProps = {
  label: string;
  kind: "line" | "bar" | "dot";
  lines: Line[];
  /** Nama setiap titik waktu, misalnya "Oct 2025". */
  points: string[];
  /** Keterangan sumbu mendatar, menurut urutan titik waktunya. */
  marks: Map<number, string>;
  format: (value: number) => string;
  /** Garis bantu tetap; tanpa ini dihitung dari nilainya. */
  scale?: { value: number; label: string }[];
};

/** Grafik menurut waktu. Geser penunjuk, jari, atau tombol panah untuk membaca nilai tiap titiknya. */
export function ClimateChart({ label, kind, lines, points, marks, format, scale }: ClimateChartProps) {
  const [chosen, setChosen] = useState<number | null>(null);
  const last = points.length - 1;
  const selected = Math.min(chosen ?? last, last);

  const known = lines.flatMap(({ values }) => values.filter((value) => value !== null));
  const least = kind === "bar" ? 0 : Math.min(...known);
  const ticks = scale ?? niceTicks(least, Math.max(...known)).map((value) => ({ value, label: formatNumber(value, 2) }));
  const bottom = ticks[0].value;
  const range = ticks[ticks.length - 1].value - bottom;
  const xOf = (index: number) => ((index + 0.5) / points.length) * 100;
  const yOf = (value: number) => 100 - ((value - bottom) / range) * 100;

  const pathOf = (values: Line["values"]) =>
    values
      .map((value, index) => {
        if (value === null) return "";
        const x = xOf(index);
        const y = yOf(value);
        if (kind === "bar") return `M${x - 40 / points.length} 100V${y}h${80 / points.length}V100z`;
        if (kind === "dot") return `M${x} ${y}h0`;
        return `${index && values[index - 1] !== null ? "L" : "M"}${x} ${y}`;
      })
      .join("");

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setChosen(Math.max(0, Math.min(last, Math.floor(((event.clientX - left) / width) * points.length))));
  };
  const step = (event: KeyboardEvent) => {
    const to = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setChosen(Math.max(0, Math.min(last, to)));
  };

  const read = ({ values }: Line) => {
    const value = values[selected];
    return value === null ? "no data" : format(value);
  };

  return (
    <div className="climate-chart">
      <p className="climate-readout">
        <strong>{points[selected]}</strong>
        {lines.map((line) => (
          <span key={line.name}>
            <i className={line.tone} />
            {line.name} <b>{read(line)}</b>
          </span>
        ))}
      </p>
      <div className="climate-axis" aria-hidden="true">
        {ticks.map(({ value, label: text }) => <span key={value} style={{ top: `${yOf(value)}%` }}>{text}</span>)}
      </div>
      <div
        className="climate-plot"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={selected}
        aria-valuetext={`${points[selected]}: ${lines.map((line) => `${line.name} ${read(line)}`).join(", ")}`}
        onPointerDown={point}
        onPointerMove={point}
        onKeyDown={step}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="grid" d={ticks.map(({ value }) => `M0 ${yOf(value)}h100`).join("")} />
          <path className="cursor" d={`M${xOf(selected)} 0v100`} />
          {lines.map(({ name, tone, values }) => <path key={name} className={`${kind} ${tone}`} d={pathOf(values)} />)}
        </svg>
      </div>
      <div className="climate-marks" aria-hidden="true">
        {[...marks].map(([index, text]) => <span key={index} style={{ left: `${xOf(index)}%` }}>{text}</span>)}
      </div>
    </div>
  );
}

const RADIUS = 100;
const SECTOR_ANGLE = (2 * Math.PI) / SECTORS.length;

const at = (radius: number, angle: number) => `${radius * Math.sin(angle)} ${-radius * Math.cos(angle)}`;

/** Potongan cincin di satu arah mata angin. */
function wedge(sector: number, inner: number, outer: number) {
  const from = (sector - 0.43) * SECTOR_ANGLE;
  const to = (sector + 0.43) * SECTOR_ANGLE;
  return `M${at(inner, from)}L${at(outer, from)}A${outer} ${outer} 0 0 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 0 0 ${at(inner, from)}z`;
}

/** Frekuensi arah asal angin: makin panjang makin sering, warnanya kelas kecepatan. */
export function WindRoseChart({ label, rose }: { label: string; rose: WindRose }) {
  const shares = rose.counts.map((classes) => classes.map((count) => (count / rose.total) * 100));
  const totals = shares.map((classes) => classes.reduce((total, share) => total + share, 0));
  const rings = niceTicks(0, Math.max(...totals));
  const radiusOf = (share: number) => (share / rings[rings.length - 1]) * RADIUS;

  return (
    <figure className="wind-rose">
      <svg viewBox="-125 -120 250 240" role="img" aria-label={label}>
        {rings.slice(1).map((ring) => <circle key={ring} r={radiusOf(ring)} />)}
        {shares.map((classes, sector) => (
          <g key={sector}>
            <title>{`From ${SECTORS[sector]}: ${formatNumber(totals[sector], 1)}% of the time`}</title>
            {classes.map((share, index) => {
              const inner = radiusOf(classes.slice(0, index).reduce((total, value) => total + value, 0));
              return share > 0 && <path key={index} className={`speed-${index}`} d={wedge(sector, inner, inner + radiusOf(share))} />;
            })}
          </g>
        ))}
        {rings.slice(1).map((ring) => (
          <text key={ring} className="ring" x={radiusOf(ring) * Math.sin(SECTOR_ANGLE / 2)} y={-radiusOf(ring) * Math.cos(SECTOR_ANGLE / 2)}>
            {formatNumber(ring, 1)}%
          </text>
        ))}
        {SECTORS.map((name, sector) => {
          if (sector % 2) return null;
          const angle = sector * SECTOR_ANGLE;
          return <text key={name} x={112 * Math.sin(angle)} y={-110 * Math.cos(angle)}>{name}</text>;
        })}
      </svg>
      <figcaption>
        <span>Speed, m/s</span>
        {SPEED_CLASSES.map((least, index) => <span key={least}><i className={`speed-${index}`} />{speedClassLabel(index)}</span>)}
      </figcaption>
    </figure>
  );
}
