import type { Position } from "geojson";
import { LAND_COVER_YEARS } from "./forest";
import type { AnnualArea, Composition } from "./forest-stats";
import type { Job, JobReply, JobResult, LandChange, TreeCover } from "./forest-worker";
import { findProvince, type Region } from "./regions";

// Semua luas dihitung di browser dari piksel data aslinya (lib/forest-worker.ts), jadi tidak perlu server atau API key.

export type ForestAnalysis = {
  composition: Composition;
  /** Kehilangan tahunan menurut Hansen. */
  loss: AnnualArea[];
  /** Pertumbuhan dan kehilangan tahunan menurut Sentinel-2, dengan cara hitung yang sama. */
  gain: AnnualArea[];
  landCoverLoss: AnnualArea[];
  pixelMeters: number;
  estimated: boolean;
};

/** Satu worker per hitungan: membatalkannya benar-benar menghentikan kerjanya, dan memorinya langsung dilepas. */
function runJob<T extends JobResult>(job: Job, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./forest-worker.ts", import.meta.url), { type: "module" });
    const stop = () => {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(signal.reason);
    };
    signal.addEventListener("abort", cancel);
    worker.onmessage = ({ data }: MessageEvent<JobReply>) => {
      stop();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.result as T);
    };
    worker.onerror = (event) => {
      stop();
      reject(new Error(event.message));
    };
    worker.postMessage(job);
  });
}

// Hasilnya diingat selama daerahnya masih dipakai, jadi berpindah filter tidak menghitung ulang.
const remembered = new WeakMap<Region, Map<string, unknown>>();

async function remember<T>(region: Region, key: string, compute: () => Promise<T>): Promise<T> {
  const results = remembered.get(region) ?? new Map<string, unknown>();
  remembered.set(region, results);
  if (!results.has(key)) results.set(key, await compute());
  return results.get(key) as T;
}

const lossOf = (region: Region, density: number, signal: AbortSignal) =>
  remember(region, `loss-${density}`, () => runJob<AnnualArea[]>({ kind: "loss", region, density }, signal));

const coverOf = (region: Region, density: number, signal: AbortSignal) =>
  remember(region, `cover-${density}`, () => runJob<TreeCover>({ kind: "cover", region, density }, signal));

const landOf = (region: Region, years: number[], signal: AbortSignal) =>
  remember(region, `land-${years.join()}`, () => runJob<LandChange>({ kind: "land", region, years }, signal));

function compositionOf(loss: AnnualArea[], { trees2000Ha }: TreeCover, { totalHa, waterHa }: LandChange): Composition {
  // Batas provinsi di OpenStreetMap memuat laut, jadi persentasenya dihitung dari daratan.
  const landHa = Math.max(0, totalHa - waterHa);
  const lostHa = loss.reduce((total, { ha }) => total + ha, 0);
  const treeHa = Math.min(landHa, Math.max(0, trees2000Ha - lostHa));
  return { landHa, waterHa, treeHa, treePct: landHa && (treeHa / landHa) * 100 };
}

const ALL_YEARS = Array.from(
  { length: LAND_COVER_YEARS.to - LAND_COVER_YEARS.from + 1 },
  (_, i) => LAND_COVER_YEARS.from + i,
);

export async function analyzeForest(region: Region, density: number, signal: AbortSignal): Promise<ForestAnalysis> {
  const [loss, cover, land] = await Promise.all([
    lossOf(region, density, signal),
    coverOf(region, density, signal),
    landOf(region, ALL_YEARS, signal),
  ]);
  return {
    composition: compositionOf(loss, cover, land),
    loss,
    gain: land.gain,
    landCoverLoss: land.loss,
    pixelMeters: land.pixelMeters,
    estimated: cover.estimated,
  };
}

export type Reference = { name: string; composition: Composition };

/** Provinsi yang pernah dihitung, agar menggeser poligon di provinsi yang sama tidak menghitung ulang. */
const provinces = new Map<string, Region>();

/** Tutupan provinsi tempat daerah itu berada, atau null bila daerahnya sendiri sudah seluas provinsi. */
export async function analyzeProvince(region: Region, own: Composition, density: number, signal: AbortSignal): Promise<Reference | null> {
  const found = await remember(region, "province", () => findProvince(centerOf(region), signal));
  if (!found) return null;
  const province = provinces.get(found.name) ?? found;
  provinces.set(found.name, province);
  const [loss, cover, land] = await Promise.all([
    lossOf(province, density, signal),
    coverOf(province, density, signal),
    // Hanya perairannya yang diperlukan, jadi cukup tahun terakhir.
    landOf(province, [LAND_COVER_YEARS.to], signal),
  ]);
  const composition = compositionOf(loss, cover, land);
  return own.landHa > composition.landHa * 0.9 ? null : { name: province.name, composition };
}

/** Tengah bagian daerah yang garis batasnya paling panjang. */
function centerOf(region: Region): Position {
  const ring = region.rings.reduce((longest, item) => (item.length > longest.length ? item : longest));
  const total = ring.reduce(([x, y], [lng, lat]) => [x + lng, y + lat], [0, 0]);
  return [total[0] / ring.length, total[1] / ring.length];
}
