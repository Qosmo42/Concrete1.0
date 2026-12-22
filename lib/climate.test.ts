import assert from "node:assert/strict";
import { test } from "node:test";
import {
  annualRain,
  climatology,
  csvSource,
  fetchClimate,
  gridCenter,
  localCell,
  localize,
  mergeRoses,
  monthlyCsv,
  monthlyRoses,
  niceTicks,
  parseMonths,
  RAIN_GRID,
  rainAt,
  resultantWind,
  roseCsv,
  rosePeriod,
  sectorOf,
  type ClimateValues,
} from "./climate.ts";

const NAMES = ["T2M", "T2M_MAX", "T2M_MIN", "PRECTOTCORR_SUM", "RH2M", "WS10M", "U10M", "V10M"];

/** Balasan POWER yang semua parameternya bernilai sama. */
const reply = (values: Record<string, number>) => Object.fromEntries(NAMES.map((name) => [name, values]));
const wind = (windU: number, windV: number) => resultantWind({ windU, windV } as ClimateValues);

test("parseMonths membuang rata-rata tahunan dan bulan yang belum terbit", () => {
  const months = parseMonths(reply({ "202501": 10, "202502": -999, "202503": 30, "202504": -999, "202513": 20 }));
  assert.deepEqual(months.map(({ year, month, values }) => [year, month, values.rain]), [
    [2025, 1, 10],
    [2025, 2, null],
    [2025, 3, 30],
  ]);
});

test("climatology merata-ratakan bulan yang sama dan melewati data kosong", () => {
  const normals = climatology(parseMonths(reply({ "202401": 10, "202402": -999, "202501": 30, "202502": 5 })));
  assert.deepEqual(normals.slice(0, 3).map(({ years, values }) => [years, values.rain]), [[2, 20], [2, 5], [0, null]]);
  assert.equal(annualRain(normals), null);
});

test("annualRain menjumlahkan rata-rata kedua belas bulan", () => {
  const year = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2025${String(i + 1).padStart(2, "0")}`, i + 1]));
  assert.equal(annualRain(climatology(parseMonths(reply(year)))), 78);
});

test("resultantWind memakai arah asal angin", () => {
  assert.equal(wind(0, -1).direction, 0); // bertiup ke selatan, dari utara
  assert.equal(wind(-1, 0).direction, 90); // bertiup ke barat, dari timur
  assert.equal(wind(0, 1).direction, 180);
  assert.equal(wind(1, 0).direction, 270);
  assert.equal(wind(3, 4).speed, 5);
  assert.deepEqual(wind(0, 0), { speed: 0, direction: null });
});

test("sectorOf berpusat di tiap arah mata angin", () => {
  assert.deepEqual([0, 11.2, 11.3, 90, 348.7, 348.8, 360].map(sectorOf), [0, 0, 1, 4, 15, 0, 0]);
});

test("monthlyRoses memisahkan bulan, kelas kecepatan, angin tenang, dan data kosong", () => {
  const roses = monthlyRoses({
    WS10M: { "2025010100": 2, "2025010101": 0.4, "2025010102": 9, "2025020100": 1.9, "2025020101": -999 },
    WD10M: { "2025010100": 90, "2025010101": 10, "2025010102": 359, "2025020100": 91, "2025020101": -999 },
  }, 1);
  assert.deepEqual([roses[0].total, roses[0].calm, roses[0].counts[4][1], roses[0].counts[0][5]], [3, 1, 1, 1]);
  assert.deepEqual([roses[1].total, roses[1].counts[4][0]], [1, 1]);
  const all = mergeRoses(roses);
  assert.deepEqual([all.total, all.calm, all.counts[4].slice(0, 2)], [4, 1, [1, 1]]);
  assert.equal(all.calm + all.counts.flat().reduce((total, count) => total + count, 0), all.total);
  const rows = roseCsv("uji", { lat: -3, lng: 104 }, { from: 2025, to: 2025 }, all).split("\n");
  assert.deepEqual([rows.length, rows[4]], [3 + 1 + 1 + 16 * 6, "calm,0,0.5,1,25.00"]);
});

test("rosePeriod membatasi tahunnya", () => {
  assert.deepEqual(rosePeriod({ from: 1981, to: 2025 }), { from: 2021, to: 2025 });
  assert.deepEqual(rosePeriod({ from: 1990, to: 2002 }), { from: 2001, to: 2002 });
  assert.deepEqual(rosePeriod({ from: 2024, to: 2025 }), { from: 2024, to: 2025 });
  assert.equal(rosePeriod({ from: 1981, to: 2000 }), null);
});

test("monthlyRoses menyesuaikan kecepatannya dengan titiknya", () => {
  const [january] = monthlyRoses({ WS10M: { "2025010100": 4, "2025010101": 0.8 }, WD10M: { "2025010100": 90, "2025010101": 90 } }, 0.5);
  assert.deepEqual([january.total, january.calm, january.counts[4][1]], [2, 1, 1]);
});

test("gridCenter mengikuti grid MERRA-2", () => {
  assert.deepEqual(gridCenter({ lat: -3.01, lng: 104.12 }), { lat: -3, lng: 104.375 });
  assert.deepEqual(gridCenter({ lat: -3.24, lng: 104.06 }), { lat: -3, lng: 103.75 });
  assert.deepEqual(gridCenter({ lat: -3.26, lng: 104.06 }), { lat: -3.5, lng: 103.75 });
});

test("localCell memberi petak 1 km yang memuat titiknya", () => {
  for (const point of [{ lat: -7.257, lng: 112.752 }, { lat: 60, lng: -180 }, { lat: -89.9, lng: 180 }]) {
    const { northWest, southEast, column } = localCell(point)!;
    assert(northWest.lat >= point.lat && southEast.lat < point.lat && column >= 0 && column < 43_200);
    assert(Math.abs(northWest.lat - southEast.lat - 1 / 120) < 1e-9);
  }
  assert.equal(localCell({ lat: 85, lng: 0 }), null);
  assert.equal(localCell({ lat: NaN, lng: 0 }), null);
});

test("rainAt membaca kedua belas bulan di sel yang memuat titiknya", () => {
  const { rows, columns } = RAIN_GRID;
  const cells = new Uint16Array(rows * columns * 12).fill(0xffff);
  const cell = 305 * columns + 375; // 7,25–7,30° LS, 112,75–112,80° BT
  for (let month = 0; month < 12; month++) cells[cell * 12 + month] = month * 100;
  const data = new Uint8Array(cells.buffer);
  assert.deepEqual(rainAt(data, { lat: -7.257, lng: 112.752 }), Array.from({ length: 12 }, (_, month) => month * 100));
  assert.equal(rainAt(data, { lat: -7.257, lng: 112.82 }), null);
  assert.equal(rainAt(data, { lat: 50, lng: 10 }), null);
});

test("localize memindahkan rata-rata 30 tahun ke nilai titiknya", () => {
  const codes = Array.from({ length: 40 }, (_, y) => Array.from({ length: 12 }, (_, m) => `${1981 + y}${String(m + 1).padStart(2, "0")}`)).flat();
  const all = (value: number) => Object.fromEntries(codes.map((code) => [code, value]));
  const grid = {
    T2M: { ...all(26), "202012": -999 }, T2M_MAX: all(34), T2M_MIN: all(20), T2M_MAX_AVG: all(30), T2M_MIN_AVG: all(23),
    PRECTOTCORR_SUM: all(100), RH2M: all(80), WS10M: all(3), U10M: all(-2), V10M: all(1),
  };
  const local = { temperature: 23, temperatureMax: 28, temperatureMin: 19, windSpeed: 1.5, rain: Array.from({ length: 12 }, (_, i) => (i ? 150 : 900)) };
  const { values, windRatio } = localize(grid, local);
  assert.equal(windRatio, 0.5);
  assert.deepEqual(["T2M", "T2M_MAX", "T2M_MIN", "WS10M", "U10M", "V10M"].map((name) => values[name]["202002"]), [23, 32, 16, 1.5, -1, 0.5]);
  // Hujan Januari dibatasi lima kali lipat, dan data yang kosong tetap kosong.
  assert.deepEqual([values.PRECTOTCORR_SUM["202001"], values.PRECTOTCORR_SUM["202002"], values.T2M["202012"]], [500, 150, -999]);
  // Lebih dingin menjadi sedikit lebih lembap, tetapi gunung yang jauh lebih dingin tidak selalu 100%.
  const humidityAt = (temperature: number) => localize(grid, { ...local, temperature }).values.RH2M["202002"];
  assert(Math.abs(humidityAt(25) - 83.63) < 0.05); // 80% × es(26) / es(25,25)
  assert.equal(humidityAt(10), humidityAt(25));
  assert(Math.abs(humidityAt(28) - 73.22) < 0.05); // 80% × es(26) / es(27,5)
  assert.equal(localize(grid, { ...local, windSpeed: null }).windRatio, 1);
  assert.equal(localize(grid, { ...local, rain: null }).values.PRECTOTCORR_SUM, grid.PRECTOTCORR_SUM);
});

test("csvSource hanya menyebut sumber yang dipakai", () => {
  assert.equal(csvSource(false), "NASA POWER (MERRA-2)");
  assert.equal(csvSource(true), "NASA POWER (MERRA-2), adjusted with CHELSA 2.1 (1 km)");
  assert.match(csvSource(true, true), /CHELSA 2\.1 \(1 km\) and CHPclim 2/);
});

test("fetchClimate memakai data NASA saja bila data rinci gagal, dan mencobanya lagi berikutnya", async (t) => {
  const grid = { ...reply({ "198101": 10, "199101": 10 }), T2M_MAX_AVG: { "198101": 12 }, T2M_MIN_AVG: { "198101": 8 } };
  const local = { temperature: 13, temperatureMax: 14, temperatureMin: 9, windSpeed: null, rain: null };
  let localStatus = 503;
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.startsWith("/api/climate")
      ? Response.json(local, { status: localStatus })
      : Response.json({ properties: { parameter: grid } }),
  );
  const load = (signal = new AbortController().signal) => fetchClimate({ lat: -3, lng: 104 }, signal);
  const coarse = await load();
  assert.deepEqual([coarse.localFailed, coarse.local, coarse.windRatio, coarse.months[0].values.temperature], [true, null, 1, 10]);
  await assert.rejects(load(AbortSignal.abort()), { name: "AbortError" });
  localStatus = 200;
  const fine = await load();
  assert.deepEqual([fine.localFailed, fine.local, fine.months[0].values.temperature], [false, local, 13]);
});

test("niceTicks mencakup semua nilai dengan langkah bulat", () => {
  assert.deepEqual(niceTicks(0, 430), [0, 200, 400, 600]);
  assert.deepEqual(niceTicks(21.2, 37.6), [20, 25, 30, 35, 40]);
  assert.deepEqual(niceTicks(0, 0), [0, 0.5]);
});

test("monthlyCsv mengosongkan data yang tidak ada", () => {
  const csv = monthlyCsv("uji", { lat: -3, lng: 104 }, { from: 2025, to: 2025 }, parseMonths(reply({ "202501": -999, "202502": 1 })));
  const [header, january, february] = csv.split("\n").slice(3);
  assert.equal(header.split(",").length, 15);
  assert.equal(january, "2025,1,2025-01,-3,104,,,,,,,,,,");
  assert.equal(february, "2025,2,2025-02,-3,104,1,1,1,1,1,1,1,1,1.41,225");
});
