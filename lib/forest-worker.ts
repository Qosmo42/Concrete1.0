import { COVER_URLS, fetchTile, LAND_COVER, landCoverUrl, LOSS_YEARS, lossUrl } from "./forest";
import type { AnnualArea } from "./forest-stats";
import { pixelHectares } from "./geo";
import { toWorld, type Region } from "./regions";

// Berjalan di Web Worker, karena membaca jutaan piksel di halaman akan membekukan petanya.

export type TreeCover = {
  trees2000Ha: number;
  /** Daerahnya terlalu luas untuk dibaca penuh, jadi sebagian ditaksir. */
  estimated: boolean;
};

export type LandChange = {
  totalHa: number;
  waterHa: number;
  gain: AnnualArea[];
  loss: AnnualArea[];
  /** Ukuran piksel Sentinel-2 yang dipakai, dalam meter. */
  pixelMeters: number;
};

export type Job =
  | { kind: "loss"; region: Region; density: number }
  | { kind: "cover"; region: Region; density: number }
  | { kind: "land"; region: Region; years: number[] };
export type JobResult = AnnualArea[] | TreeCover | LandChange;
export type JobReply = { result: JobResult } | { error: string };

const WORLD_METERS = 40_075_016.68;
/** Batas tile sekali baca, agar unduhannya tetap wajar. Tile kehilangan jauh lebih ringan daripada tile tutupan. */
const MAX_LOSS_TILES = 400;
const MAX_COVER_TILES = 100;
const MAX_IMAGE_SIZE = 2048;
/** Tile yang diunduh dan dibuka bersamaan; dibatasi agar memori HP cukup. */
const PARALLEL_TILES = 24;

type Shape = { path: Path2D; left: number; top: number; right: number; bottom: number };

/** Batas daerah di peta 0–1, disimpan relatif ke pojoknya agar tetap teliti. */
function shapeOf(region: Region): Shape {
  const rings = region.rings.map((ring) => ring.map(toWorld));
  const bounds = { left: 1, top: 1, right: 0, bottom: 0 };
  for (const [u, v] of rings.flat()) {
    bounds.left = Math.min(bounds.left, u);
    bounds.top = Math.min(bounds.top, v);
    bounds.right = Math.max(bounds.right, u);
    bounds.bottom = Math.max(bounds.bottom, v);
  }
  const path = new Path2D();
  for (const ring of rings) {
    for (const [u, v] of ring) path.lineTo((u - bounds.left) * WORLD_METERS, (v - bounds.top) * WORLD_METERS);
    path.closePath();
  }
  return { path, ...bounds };
}

const newContext = (width: number, height: number) =>
  new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;

/** Batas daerah pada kisi piksel selebar `size` per piksel. */
function pathOnGrid(shape: Shape, left: number, top: number, size: number) {
  const scale = 1 / (size * WORLD_METERS);
  const path = new Path2D();
  path.addPath(shape.path, new DOMMatrix([scale, 0, 0, scale, (shape.left - left) / size, (shape.top - top) / size]));
  return path;
}

/** Kanal alfa hasilnya adalah bagian piksel yang tercakup daerah itu. */
function fillMask(path: Path2D, width: number, height: number) {
  const context = newContext(width, height);
  context.fill(path, "evenodd");
  return context.getImageData(0, 0, width, height).data;
}

/** `whole` berarti seluruh tilenya berada di dalam daerah. */
type Tile = { x: number; y: number; whole: boolean };

/** Tile yang menyentuh daerah itu, termasuk yang hanya kena tepinya. */
function tilesOver(shape: Shape, zoom: number): Tile[] {
  const count = 2 ** zoom;
  const x0 = Math.floor(shape.left * count);
  const y0 = Math.floor(shape.top * count);
  const width = Math.floor(shape.right * count) - x0 + 1;
  const height = Math.floor(shape.bottom * count) - y0 + 1;
  const path = pathOnGrid(shape, x0 / count, y0 / count, 1 / count);
  const inside = fillMask(path, width, height);
  const context = newContext(width, height);
  context.lineWidth = 2;
  context.stroke(path);
  const border = context.getImageData(0, 0, width, height).data;

  const tiles: Tile[] = [];
  for (let i = 0; i < width * height; i++) {
    const onBorder = border[i * 4 + 3] > 0;
    if (onBorder || inside[i * 4 + 3]) tiles.push({ x: x0 + (i % width), y: y0 + Math.floor(i / width), whole: !onBorder });
  }
  return tiles;
}

async function readPixels(blob: Blob) {
  const image = await createImageBitmap(blob, { colorSpaceConversion: "none" });
  const context = newContext(image.width, image.height);
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  image.close();
  return data;
}

type Grid = { top: number; size: number; width: number; height: number };

/** Menjalankan `visit` untuk setiap piksel di dalam daerah, dengan luasnya dalam hektare. Tanpa `mask`, semuanya di dalam. */
function eachPixel(mask: Uint8ClampedArray | null, { top, size, width, height }: Grid, visit: (index: number, ha: number) => void) {
  for (let row = 0, index = 0; row < height; row++) {
    const ha = pixelHectares(top + (row + 0.5) * size, size);
    for (const end = index + width; index < end; index++) {
      const covered = mask ? mask[index * 4 + 3] / 255 : 1;
      if (covered) visit(index, ha * covered);
    }
  }
}

/** Menjalankan `visit` untuk setiap piksel daerah itu. Tile tanpa data, misalnya laut, dilewati. */
async function eachTile(
  shape: Shape,
  tiles: Tile[],
  zoom: number,
  pixels: number,
  url: string,
  visit: (data: Uint8ClampedArray, index: number, ha: number, tile: Tile) => void,
) {
  const tileSize = 2 ** -zoom;
  const size = tileSize / pixels;
  const queue = tiles.values();
  const work = async () => {
    for (const tile of queue) {
      const { x, y, whole } = tile;
      const blob = await fetchTile(url.replace("{z}", String(zoom)).replace("{x}", String(x)).replace("{y}", String(y)));
      if (!blob) continue;
      const data = await readPixels(blob);
      const mask = whole ? null : fillMask(pathOnGrid(shape, x * tileSize, y * tileSize, size), pixels, pixels);
      eachPixel(mask, { top: y * tileSize, size, width: pixels, height: pixels }, (index, ha) => visit(data, index, ha, tile));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_TILES }, work));
}

async function treeLoss(shape: Shape, density: number) {
  // Kanal merah adalah bagian piksel yang hilang, kanal biru tahunnya.
  let zoom = 11;
  let tiles = tilesOver(shape, zoom);
  while (tiles.length > MAX_LOSS_TILES) tiles = tilesOver(shape, --zoom);

  const byYear = new Float64Array(256);
  await eachTile(shape, tiles, zoom, 512, lossUrl(density), (data, index, ha) => {
    byYear[data[index * 4 + 2]] += (ha * data[index * 4]) / 255;
  });
  // Di zoom kecil sebagian piksel kehilangan catatan tahunnya (tahun 0), jadi luasnya dibagikan ke semua tahun.
  const known = byYear.subarray(1).reduce((total, ha) => total + ha, 0);
  const share = known && 1 + byYear[0] / known;
  const loss: AnnualArea[] = [];
  for (let year = LOSS_YEARS.from; year <= LOSS_YEARS.to; year++) loss.push({ year, ha: byYear[year - 2000] * share });
  return loss;
}

const COVER_ZOOM = 12;
const COVER_PIXELS = 256;

/**
 * Luas pohon tahun 2000. Di zoom kecil server menebalkan tepi hutan sampai luasnya bertambah 21%, jadi daerah luas dibaca
 * seluruhnya pada zoom kecil, lalu dikurangi menurut panjang tepinya. Tebal tepinya diukur dari sebagian tile zoom penuh.
 */
async function treeCover(shape: Shape, density: number): Promise<TreeCover> {
  const url = COVER_URLS[2000](density);
  const fine = tilesOver(shape, COVER_ZOOM);

  const countTrees = async (tiles: Tile[]) => {
    let trees = 0;
    await eachTile(shape, tiles, COVER_ZOOM, COVER_PIXELS, url, (data, index, ha) => {
      if (data[index * 4 + 3]) trees += ha;
    });
    return trees;
  };
  if (fine.length <= MAX_COVER_TILES) return { trees2000Ha: await countTrees(fine), estimated: false };

  let zoom = COVER_ZOOM - 1;
  let tiles = tilesOver(shape, zoom);
  while (tiles.length > MAX_COVER_TILES) tiles = tilesOver(shape, --zoom);
  const split = 2 ** (COVER_ZOOM - zoom);
  const cell = COVER_PIXELS / split;
  const keyOf = (x: number, y: number) => y * 2 ** COVER_ZOOM + x;

  /** Luas pohon dan piksel tepi hutan menurut zoom kecil, untuk setiap tile zoom penuh. */
  const coarse = new Map<number, { trees: number; edge: number }>();
  await eachTile(shape, tiles, zoom, COVER_PIXELS, url, (data, index, ha, tile) => {
    const isTree = (at: number) => data[at * 4 + 3] > 0;
    const x = index % COVER_PIXELS;
    const y = Math.floor(index / COVER_PIXELS);
    const tree = isTree(index);
    const edges = Number(x > 0 && isTree(index - 1) !== tree) + Number(y > 0 && isTree(index - COVER_PIXELS) !== tree);
    if (!tree && !edges) return;
    const key = keyOf(tile.x * split + Math.floor(x / cell), tile.y * split + Math.floor(y / cell));
    const sums = coarse.get(key) ?? { trees: 0, edge: 0 };
    if (tree) sums.trees += ha;
    sums.edge += edges * ha;
    coarse.set(key, sums);
  });

  const sumOf = (cells: Tile[]) => {
    const sums = { trees: 0, edge: 0 };
    for (const { x, y } of cells) {
      const { trees, edge } = coarse.get(keyOf(x, y))!;
      sums.trees += trees;
      sums.edge += edge;
    }
    return sums;
  };
  const wooded = fine.filter(({ x, y }) => coarse.get(keyOf(x, y))?.trees);
  const step = Math.ceil(wooded.length / MAX_COVER_TILES);
  const sample = wooded.filter((_, i) => i % step === 0);
  const all = sumOf(wooded);
  const sampled = sumOf(sample);
  const excess = sampled.edge && (sampled.trees - (await countTrees(sample))) / sampled.edge;
  return { trees2000Ha: all.trees - all.edge * excess, estimated: true };
}

const hasClass = (code: number) => code > 0 && code <= LAND_COVER.rangeland;
const isKnown = (code: number) => hasClass(code) && code !== LAND_COVER.clouds;

/** Kelas lahan tahunan, dibaca sebagai satu gambar per tahun yang menutup seluruh daerah. */
async function landChange(shape: Shape, years: number[]): Promise<LandChange> {
  const { left, top } = shape;
  const extent = Math.max(shape.right - left, shape.bottom - top);
  const groundScale = Math.sqrt(pixelHectares((top + shape.bottom) / 2, 1) * 1e4);
  const size = extent / Math.min(MAX_IMAGE_SIZE, Math.max(64, Math.ceil((extent * groundScale) / 10)));
  const width = Math.ceil((shape.right - left) / size);
  const height = Math.ceil((shape.bottom - top) / size);
  const grid = { top, size, width, height };
  const toMeters = (value: number) => (value - 0.5) * WORLD_METERS;
  const bounds = [toMeters(left), -toMeters(top + height * size), toMeters(left + width * size), -toMeters(top)];

  // Diunduh bersamaan, tetapi dibuka satu per satu: setiap gambar yang terbuka memakan belasan MB.
  const blobs = await Promise.all(years.map((year) => fetchTile(landCoverUrl(year, bounds, width, height))));
  const mask = fillMask(pathOnGrid(shape, left, top, size), width, height);

  const gain: AnnualArea[] = [];
  const loss: AnnualArea[] = [];
  let before: Uint8Array | undefined;
  for (const [i, year] of years.entries()) {
    const blob = blobs[i];
    if (!blob) throw new Error(`No land cover data for ${year}`);
    const pixels = await readPixels(blob);
    const after = new Uint8Array(width * height);
    for (let index = 0; index < after.length; index++) after[index] = pixels[index * 4];

    if (before) {
      const previous = before;
      let gained = 0;
      let lost = 0;
      eachPixel(mask, grid, (index, ha) => {
        const [from, to] = [previous[index], after[index]];
        if (from === to || !isKnown(from) || !isKnown(to)) return;
        if (to === LAND_COVER.trees) gained += ha;
        else if (from === LAND_COVER.trees) lost += ha;
      });
      gain.push({ year, ha: gained });
      loss.push({ year, ha: lost });
    }
    before = after;
  }

  let totalHa = 0;
  let waterHa = 0;
  const latest = before!;
  eachPixel(mask, grid, (index, ha) => {
    totalHa += ha;
    // Laut yang jauh dari pantai tidak punya kelas sama sekali.
    if (latest[index] === LAND_COVER.water || !hasClass(latest[index])) waterHa += ha;
  });
  return { totalHa, waterHa, gain, loss, pixelMeters: size * groundScale };
}

async function run(job: Job): Promise<JobResult> {
  const shape = shapeOf(job.region);
  if (job.kind === "land") return landChange(shape, job.years);
  return job.kind === "loss" ? treeLoss(shape, job.density) : treeCover(shape, job.density);
}

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const reply = (message: JobReply) => self.postMessage(message);
  run(data).then(
    (result) => reply({ result }),
    (error) => reply({ error: String(error) }),
  );
};
