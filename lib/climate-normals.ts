import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, inflateSync } from "node:zlib";
import { cacheLife } from "next/cache";
import { LOCAL_CELL, rainAt, SEASON_MONTHS, type LocalNormals } from "./climate";

// CHELSA 2.1: rata-rata 1981–2010 di grid 1 km. Suhu disimpan dalam 0,1 K dan angin dalam 0,001 m/s.
const CHELSA_URL = "https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010";
// Berkasnya lebih dari 100 MB, tetapi tiap baris lintang dimampatkan sendiri, jadi cukup satu baris yang diunduh.
// Daftar letak dan panjang barisnya ada di posisi yang sama di semua berkas.
const ROW_OFFSETS = 83_762;
const ROW_LENGTHS = 242;
const NO_DATA = 0xffff;
const TIMEOUT_MS = 20_000;
/** Satu sel memerlukan 39 permintaan, jadi sel baru dibatasi untuk semua pengunjung agar CHELSA tidak memblokir server ini. */
const MAX_CELLS_PER_MINUTE = 30;
let recent = { since: 0, cells: 0 };

function countCell() {
  if (Date.now() - recent.since >= 60_000) recent = { since: Date.now(), cells: 0 };
  if (++recent.cells > MAX_CELLS_PER_MINUTE) throw new Error("Too many new climate cells in one minute");
}

async function bytes(url: string, start: number, length: number) {
  const res = await fetch(url, {
    headers: { Range: `bytes=${start}-${start + length - 1}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Tanpa 206 yang dikirim adalah seluruh berkasnya.
  if (res.status !== 206) {
    await res.body?.cancel();
    throw new Error(`CHELSA error ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function chelsa(name: string, row: number, column: number) {
  const url = `${CHELSA_URL}/${name}_1981-2010_V.2.1.tif`;
  const [offset, length] = await Promise.all([ROW_OFFSETS, ROW_LENGTHS].map((list) => bytes(url, list + row * 4, 4)));
  const pixels = inflateSync(await bytes(url, offset.readUInt32LE(), length.readUInt32LE()));
  // Nilai 16 bit, masing-masing disimpan sebagai selisih dari piksel di kirinya.
  let value = 0;
  for (let i = 0; i <= column; i++) value = (value + pixels.readUInt16LE(i * 2)) & 0xffff;
  return value;
}

const readRain = async () => gunzipSync(await readFile(join(process.cwd(), "lib", "rain-normals.bin.gz")));

/** Rata-rata jangka panjang di satu sel grid 1 km. Sumbernya tidak pernah berubah. */
export async function localNormals(row: number, column: number): Promise<LocalNormals> {
  "use cache";
  cacheLife("max");
  countCell();
  const temperature = async (name: string) => {
    const months = SEASON_MONTHS.map((month) => chelsa(`${name}/CHELSA_${name}_${String(month).padStart(2, "0")}`, row, column));
    return (await Promise.all(months)).reduce((total, value) => total + value, 0) / months.length / 10 - 273.15;
  };
  const center = { lat: LOCAL_CELL.north - (row + 0.5) * LOCAL_CELL.step, lng: LOCAL_CELL.west + (column + 0.5) * LOCAL_CELL.step };
  const [mean, max, min, wind, rain] = await Promise.all([
    temperature("tas"),
    temperature("tasmax"),
    temperature("tasmin"),
    chelsa("bio/CHELSA_sfcWind_mean", row, column),
    readRain(),
  ]);
  return {
    temperature: mean,
    temperatureMax: max,
    temperatureMin: min,
    windSpeed: wind === NO_DATA ? null : wind / 1000,
    rain: rainAt(rain, center),
  };
}
