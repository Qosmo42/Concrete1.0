import type { LatLng } from "./geo.ts";

// NASA POWER (MERRA-2): gratis tanpa API key. Satu titik diunduh sekaligus untuk semua tahun, sekitar 70 KB.
const POWER_URL = "https://power.larc.nasa.gov/api/temporal";
const TIMEOUT_MS = 45_000;
/** Biasanya di bawah 2 detik. Lebih lama dari ini, hasilnya ditampilkan tanpa data rinci. */
const LOCAL_TIMEOUT_MS = 15_000;
const NO_DATA = -999;

const FIRST_YEAR = 1981;
const FIRST_HOURLY_YEAR = 2001;
/** Data per jam jauh lebih besar, jadi wind rose dibatasi pada tahun-tahun terakhir. */
const MAX_ROSE_YEARS = 5;

export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const PARAMETERS = {
  temperature: "T2M",
  temperatureMax: "T2M_MAX",
  temperatureMin: "T2M_MIN",
  rain: "PRECTOTCORR_SUM",
  humidity: "RH2M",
  windSpeed: "WS10M",
  windU: "U10M",
  windV: "V10M",
} as const;

const KEYS = Object.keys(PARAMETERS) as (keyof typeof PARAMETERS)[];

export type ClimateValues = Record<keyof typeof PARAMETERS, number | null>;
export type ClimateMonth = { year: number; month: number; values: ClimateValues };
/** Rata-rata satu bulan kalender di semua tahun yang dipilih. */
type ClimateNormal = { month: number; years: number; values: ClimateValues };
export type Period = { from: number; to: number };

/** Balasan POWER: untuk tiap parameter, nilai per kode waktu, misalnya "202401". */
type PowerValues = Record<string, Record<string, number>>;

/** Pusat kotak grid MERRA-2 (0,5° × 0,625°) yang memuat sebuah titik. Semua titik di dalamnya bernilai sama. */
export const gridCenter = ({ lat, lng }: LatLng) => ({ lat: Math.round(lat / 0.5) * 0.5, lng: Math.round(lng / 0.625) * 0.625 });

/** Grid CHELSA: 1/120° atau sekitar 1 km, dari tepi utara dan barat datanya. */
export const LOCAL_CELL = { step: 1 / 120, north: 83.99986, west: -180.00014, rows: 20_880, columns: 43_200 };

/** Sel 1 km yang memuat sebuah titik, atau null di luar jangkauan datanya (dekat Kutub Utara). */
export function localCell({ lat, lng }: LatLng) {
  const { step, north, west, rows, columns } = LOCAL_CELL;
  const row = Math.floor((north - lat) / step);
  const column = Math.floor((lng - west) / step) % columns;
  if (!(row >= 0 && row < rows && column >= 0)) return null;
  const northWest = { lat: north - row * step, lng: west + column * step };
  return { row, column, northWest, southEast: { lat: northWest.lat - step, lng: northWest.lng + step } };
}

/** Suhu dan angin 1981–2010 di sel 1 km, dan hujan per bulan 1991–2020. Angin dan hujan null di tempat tanpa data, misalnya laut. */
export type LocalNormals = {
  temperature: number;
  temperatureMax: number;
  temperatureMin: number;
  windSpeed: number | null;
  rain: number[] | null;
};

/**
 * CHPclim 2: hujan per bulan 1991–2020 di sekitar Indonesia, grid 0,05°, dari penakar hujan dan satelit.
 * Isi berkasnya 12 nilai 16 bit (mm) untuk tiap sel, dari barat laut.
 */
export const RAIN_GRID = { step: 0.05, north: 8, west: 94, rows: 400, columns: 960 };
const NO_RAIN_DATA = 0xffff;

export function rainAt(data: Uint8Array, { lat, lng }: LatLng) {
  const { step, north, west, rows, columns } = RAIN_GRID;
  const row = Math.floor((north - lat) / step);
  const column = Math.floor((lng - west) / step);
  if (row < 0 || row >= rows || column < 0 || column >= columns) return null;
  const view = new DataView(data.buffer, data.byteOffset + (row * columns + column) * 24, 24);
  const months = MONTH_NAMES.map((_, index) => view.getUint16(index * 2, true));
  return months.includes(NO_RAIN_DATA) ? null : months;
}

/** Suhu lokal dirata-ratakan dari empat bulan yang mewakili musimnya. */
export const SEASON_MONTHS = [1, 4, 7, 10];
/** Di bulan yang hampir tanpa hujan, perbandingannya bisa tak masuk akal. */
const MAX_RAIN_RATIO = 5;

/** Tekanan uap jenuh (rumus Tetens), kPa. */
const saturation = (celsius: number) => 0.6108 * Math.exp((17.27 * celsius) / (celsius + 237.3));

/**
 * Menyesuaikan data grid 55 × 69 km dengan rata-rata jangka panjang di titiknya: suhu digeser, angin dan hujan dikalikan.
 *
 * Kelembapan turun bila titiknya lebih hangat, tetapi hanya sebagian, karena uap airnya ikut berbeda. Titik yang jauh lebih
 * dingin berada lebih tinggi, dan di sana kelembapan relatifnya hampir sama. Angkanya dicocokkan dengan 20 stasiun BMKG.
 */
export function localize(values: PowerValues, local: LocalNormals) {
  const baseline = (name: string, from: number, months?: number[]) =>
    mean(
      Object.entries(values[name])
        .filter(([code]) => {
          const year = Number(code.slice(0, 4));
          const month = Number(code.slice(4));
          return year >= from && year < from + 30 && month <= 12 && (!months || months.includes(month));
        })
        .map(([, value]) => valueOf(value)),
    )!;
  const adjust = (name: string, change: (value: number, code: string) => number) =>
    Object.fromEntries(
      Object.entries(values[name]).map(([code, value]) => [code, value === NO_DATA ? NO_DATA : change(value, code)]),
    );

  const shift = local.temperature - baseline("T2M", 1981, SEASON_MONTHS);
  const humidityShift = 0.75 * Math.min(3, Math.max(-1, shift));
  const shiftMax = local.temperatureMax - baseline("T2M_MAX_AVG", 1981, SEASON_MONTHS);
  const shiftMin = local.temperatureMin - baseline("T2M_MIN_AVG", 1981, SEASON_MONTHS);
  const windRatio = local.windSpeed === null ? 1 : local.windSpeed / baseline("WS10M", 1981);
  const rainRatios = local.rain?.map((rain, index) => Math.min(MAX_RAIN_RATIO, rain / (baseline("PRECTOTCORR_SUM", 1991, [index + 1]) || rain || 1)));

  const adjusted: PowerValues = {
    ...values,
    T2M: adjust("T2M", (value) => value + shift),
    T2M_MAX: adjust("T2M_MAX", (value) => value + shiftMax),
    T2M_MIN: adjust("T2M_MIN", (value) => value + shiftMin),
    RH2M: adjust("RH2M", (value, code) => {
      const before = values.T2M[code];
      return Math.min(100, (value * saturation(before)) / saturation(before + humidityShift));
    }),
    ...Object.fromEntries(["WS10M", "U10M", "V10M"].map((name) => [name, adjust(name, (value) => value * windRatio)])),
  };
  if (rainRatios) adjusted.PRECTOTCORR_SUM = adjust("PRECTOTCORR_SUM", (value, code) => value * (rainRatios[Number(code.slice(4)) - 1] ?? 1));
  return { values: adjusted, windRatio };
}

const valueOf = (value: number | undefined) => (value === undefined || value === NO_DATA ? null : value);

/** Data bulanan berurutan, tanpa bulan-bulan terakhir yang belum terbit. */
export function parseMonths(values: PowerValues): ClimateMonth[] {
  const months = Object.keys(values[PARAMETERS.temperature])
    // Bulan ke-13 adalah rata-rata tahunannya.
    .filter((code) => !code.endsWith("13"))
    .sort()
    .map((code) => ({
      year: Number(code.slice(0, 4)),
      month: Number(code.slice(4)),
      values: Object.fromEntries(KEYS.map((key) => [key, valueOf(values[PARAMETERS[key]][code])])) as ClimateValues,
    }));
  return months.slice(0, months.findLastIndex((item) => KEYS.some((key) => item.values[key] !== null)) + 1);
}

export function mean(values: (number | null)[]) {
  const known = values.filter((value) => value !== null);
  return known.length ? known.reduce((total, value) => total + value, 0) / known.length : null;
}

export function climatology(months: ClimateMonth[]): ClimateNormal[] {
  return MONTH_NAMES.map((_, index) => {
    const same = months.filter(({ month }) => month === index + 1);
    const values = Object.fromEntries(KEYS.map((key) => [key, mean(same.map((item) => item.values[key]))]));
    return { month: index + 1, years: same.length, values: values as ClimateValues };
  });
}

/** Rata-rata hujan setahun, atau null bila ada bulan kalender yang tidak punya data. */
export function annualRain(normals: ClimateNormal[]) {
  const rain = normals.map(({ values }) => values.rain);
  return rain.includes(null) ? null : rain.reduce<number>((total, value) => total + value!, 0);
}

/** Kecepatan dan arah asal angin (0° = utara, 90° = timur) dari komponen ke timur (U) dan ke utara (V). */
export function resultantWind({ windU, windV }: ClimateValues) {
  if (windU === null || windV === null) return { speed: null, direction: null };
  const speed = Math.hypot(windU, windV);
  return { speed, direction: speed ? ((Math.atan2(-windU, -windV) * 180) / Math.PI + 360) % 360 : null };
}

export const SECTORS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const sectorOf = (direction: number) => Math.round(direction / (360 / SECTORS.length)) % SECTORS.length;

/** Di bawah kecepatan ini angin dianggap tenang, dan arahnya tidak dihitung. */
export const CALM_SPEED = 0.5;
/** Batas bawah kelas kecepatan angin dalam m/s; kelas terakhir tanpa batas atas. */
export const SPEED_CLASSES = [CALM_SPEED, 2, 3, 4, 6, 8];
export const speedClassLabel = (index: number) =>
  index + 1 < SPEED_CLASSES.length
    ? `${SPEED_CLASSES[index]}–${SPEED_CLASSES[index + 1]}`
    : `≥ ${SPEED_CLASSES[index]}`;

/** Jumlah jam menurut arah lalu kelas kecepatan. */
export type WindRose = { counts: number[][]; calm: number; total: number };

const emptyRose = (): WindRose => ({ counts: SECTORS.map(() => SPEED_CLASSES.map(() => 0)), calm: 0, total: 0 });

/** Satu wind rose untuk setiap bulan kalender, dari data angin per jam yang kecepatannya disesuaikan dengan titiknya. */
export function monthlyRoses(values: PowerValues, windRatio: number): WindRose[] {
  const roses = MONTH_NAMES.map(emptyRose);
  for (const [code, gridSpeed] of Object.entries(values.WS10M)) {
    const direction = values.WD10M[code];
    if (gridSpeed === NO_DATA || direction === NO_DATA) continue;
    const speed = gridSpeed * windRatio;
    const rose = roses[Number(code.slice(4, 6)) - 1];
    rose.total++;
    if (speed < CALM_SPEED) rose.calm++;
    else rose.counts[sectorOf(direction)][SPEED_CLASSES.findLastIndex((least) => speed >= least)]++;
  }
  return roses;
}

export function mergeRoses(roses: WindRose[]): WindRose {
  const merged = emptyRose();
  for (const { counts, calm, total } of roses) {
    merged.calm += calm;
    merged.total += total;
    counts.forEach((classes, sector) => classes.forEach((count, index) => (merged.counts[sector][index] += count)));
  }
  return merged;
}

/** Tahun-tahun wind rose untuk sebuah periode, atau null bila seluruhnya sebelum ada data per jam. */
export function rosePeriod({ from, to }: Period): Period | null {
  if (to < FIRST_HOURLY_YEAR) return null;
  return { from: Math.max(from, to - MAX_ROSE_YEARS + 1, FIRST_HOURLY_YEAR), to };
}

/** Garis bantu sumbu: kelipatan bulat yang mencakup semua nilainya. */
export function niceTicks(least: number, most: number) {
  const rough = (most - least || 1) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((size) => size * unit >= rough)! * unit;
  const first = Math.floor(least / step);
  const last = Math.max(first + 1, Math.ceil(most / step));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

const CSV_COLUMNS = [
  "temperature_mean_c",
  "temperature_max_c",
  "temperature_min_c",
  "precipitation_mm",
  "relative_humidity_pct",
  "wind_speed_mean_ms",
  "wind_u_ms",
  "wind_v_ms",
  "wind_speed_resultant_ms",
  "wind_direction_from_deg",
];

function csvValues(values: ClimateValues) {
  const { speed, direction } = resultantWind(values);
  return [...KEYS.map((key) => values[key]), speed, direction].map((value) => (value === null ? "" : Number(value.toFixed(2))));
}

/** Sumber yang benar-benar dipakai untuk nilai di sebuah titik. */
export function csvSource(chelsa: boolean, chpclim = false) {
  const local = [chelsa && "CHELSA 2.1 (1 km)", chpclim && "CHPclim 2 (0.05 degrees)"].filter(Boolean).join(" and ");
  return `NASA POWER (MERRA-2)${local && `, adjusted with ${local}`}`;
}

const toCsv = (source: string, point: LatLng, { from, to }: Period, rows: (string | number)[][]) =>
  [
    `# Source: ${source}`,
    `# Point: ${point.lat}, ${point.lng}; estimates, not station measurements`,
    `# Period: ${from}-${to}; downloaded ${new Date().toISOString()}`,
    ...rows.map((row) => row.join(",")),
  ].join("\n");

export const monthlyCsv = (source: string, point: LatLng, period: Period, months: ClimateMonth[]) =>
  toCsv(source, point, period, [
    ["year", "month", "date", "latitude", "longitude", ...CSV_COLUMNS],
    ...months.map(({ year, month, values }) => [
      year,
      month,
      `${year}-${String(month).padStart(2, "0")}`,
      point.lat,
      point.lng,
      ...csvValues(values),
    ]),
  ]);

export const climatologyCsv = (source: string, point: LatLng, period: Period, normals: ClimateNormal[]) =>
  toCsv(source, point, period, [
    ["month", "n_years", "latitude", "longitude", ...CSV_COLUMNS],
    ...normals.map(({ month, years, values }) => [month, years, point.lat, point.lng, ...csvValues(values)]),
  ]);

export const roseCsv = (source: string, point: LatLng, period: Period, { counts, calm, total }: WindRose) =>
  toCsv(source, point, period, [
    ["direction_from_deg", "speed_from_ms", "speed_to_ms", "hours", "frequency_pct"],
    ["calm", 0, CALM_SPEED, calm, ((calm / total) * 100).toFixed(2)],
    ...counts.flatMap((classes, sector) =>
      classes.map((hours, index) => [
        sector * (360 / SECTORS.length),
        SPEED_CLASSES[index],
        SPEED_CLASSES[index + 1] ?? "",
        hours,
        ((hours / total) * 100).toFixed(2),
      ]),
    ),
  ]);

async function power(step: "monthly" | "hourly", parameters: string, { lat, lng }: LatLng, start: string, end: string, signal: AbortSignal) {
  const query = new URLSearchParams({
    parameters,
    latitude: String(lat),
    longitude: String(lng),
    community: "RE",
    format: "JSON",
    start,
    end,
  });
  const res = await fetch(`${POWER_URL}/${step}/point?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!res.ok) throw new Error(`NASA POWER error ${res.status}`);
  const body: { properties: { parameter: PowerValues } } = await res.json();
  return body.properties.parameter;
}

// Yang sudah diunduh diingat per sel grid, jadi mengganti periode atau menggeser titik sedikit tidak mengunduh ulang.
const remembered = new Map<string, unknown>();

async function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!remembered.has(key)) remembered.set(key, await load());
  return remembered.get(key) as T;
}

function fetchGridMonths(point: LatLng, signal: AbortSignal) {
  const center = gridCenter(point);
  return remember(`grid ${center.lat},${center.lng}`, () => {
    // Tahun baru belum dikenal servernya sampai data bulan pertamanya terbit.
    const latest = new Date(Date.now() - 45 * 86_400_000).getFullYear();
    const parameters = [...Object.values(PARAMETERS), "T2M_MAX_AVG", "T2M_MIN_AVG"].join();
    return power("monthly", parameters, center, String(FIRST_YEAR), String(latest), signal);
  });
}

function fetchLocalNormals({ lat, lng }: LatLng, signal: AbortSignal) {
  return remember(`lokal ${placeKey({ lat, lng })}`, async () => {
    const res = await fetch(`/api/climate?lat=${lat}&lng=${lng}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(LOCAL_TIMEOUT_MS)]),
    });
    if (!res.ok) throw new Error(`Rata-rata lokal error ${res.status}`);
    return (await res.json()) as LocalNormals;
  });
}

/** Titik-titik dengan kunci yang sama memiliki data iklim yang sama. */
export function placeKey(point: LatLng) {
  const cell = localCell(point);
  return cell ? `${cell.row},${cell.column}` : Object.values(gridCenter(point)).join();
}

/** `local` null bila seluruh nilainya masih rata-rata kotak grid yang besar; `localFailed` bila itu karena gagal dimuat. */
export type Climate = { months: ClimateMonth[]; windRatio: number; local: LocalNormals | null; localFailed: boolean };

export async function fetchClimate(point: LatLng, signal: AbortSignal): Promise<Climate> {
  let localFailed = false;
  const loadLocal = async () => {
    if (!localCell(point)) return null;
    try {
      return await fetchLocalNormals(point, signal);
    } catch (err) {
      signal.throwIfAborted();
      console.error(err);
      localFailed = true;
      return null;
    }
  };
  const [grid, local] = await Promise.all([fetchGridMonths(point, signal), loadLocal()]);
  if (!local) return { months: parseMonths(grid), windRatio: 1, local, localFailed };
  const { values, windRatio } = localize(grid, local);
  return { months: parseMonths(values), windRatio, local, localFailed };
}

export async function fetchRoses(point: LatLng, { from, to }: Period, windRatio: number, signal: AbortSignal) {
  const center = gridCenter(point);
  const hours = await remember(`jam ${center.lat},${center.lng},${from}-${to}`, () =>
    power("hourly", "WS10M,WD10M", center, `${from}0101`, `${to}1231`, signal),
  );
  return monthlyRoses(hours, windRatio);
}
