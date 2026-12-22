// Lapisan hutan dari tile publik Global Forest Watch (tanpa API key).
// Alamat servernya harus terdaftar di next.config.ts.
const TILES = "https://tiles.globalforestwatch.org";
const HANSEN = '<a href="https://glad.earthengine.app/view/global-forest-change">Hansen/UMD/Google/USGS/NASA</a>';
const LICENSE = 'Global Forest Watch (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)';

export const FOREST_ATTRIBUTION = `Forest: ${HANSEN}, Potapov et al. 2022, ${LICENSE}`;

/** Pilihan kerapatan tajuk dalam persen; yang dihitung adalah di atas angka itu. Hanya ini yang tersedia di server. */
export const DENSITIES = [10, 15, 20, 25, 30, 50, 75];
export const DEFAULT_DENSITY = 30;

export const LOSS_YEARS = { from: 2001, to: 2025 };
export const GAIN_YEARS = { from: 2000, to: 2020, step: 5 };

export const lossUrl = (density: number) =>
  `${TILES}/umd_tree_cover_loss/v1.13/dynamic/{z}/{x}/{y}.png?tree_cover_density_threshold=${density}`;
export const GAIN_URL = `${TILES}/umd_tree_cover_gain_from_height/v20240126/default/{z}/{x}/{y}.png`;
export const COVER_URLS = {
  2000: (density: number) => `${TILES}/umd_tree_cover_density_2000/v1.8/tcd_${density}/{z}/{x}/{y}.png`,
  2010: (density: number) => `https://storage.googleapis.com/wri-public/treecover/2010/${density}/{z}/{x}/{y}.png`,
};

// Tutupan lahan tahunan Sentinel-2 (10 m) dari Esri dan Impact Observatory, juga tanpa API key.
const LAND_COVER_URL = "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage";
export const LAND_COVER_YEARS = { from: 2017, to: 2025 };
/** Pertumbuhan dibandingkan dengan tahun sebelumnya, jadi mulai setahun lebih lambat. */
export const GAIN_STUDY_YEARS = { from: LAND_COVER_YEARS.from + 1, to: LAND_COVER_YEARS.to };
export const LAND_COVER = { water: 1, trees: 2, clouds: 10, rangeland: 11 };

/** Gambar yang nilai pikselnya adalah kode kelas lahan. `bounds` dalam meter Web Mercator: barat, selatan, timur, utara. */
export const landCoverUrl = (year: number, bounds: number[], width: number, height: number) =>
  `${LAND_COVER_URL}?${new URLSearchParams({
    bbox: bounds.join(),
    bboxSR: "3857",
    imageSR: "3857",
    size: `${width},${height}`,
    time: String(Date.UTC(year, 6, 1)),
    interpolation: "RSP_NearestNeighbor",
    renderingRule: '{"rasterFunction":"None"}',
    format: "png",
    f: "image",
  })}`;

const TIMEOUT_MS = 20_000;

/** Mengunduh satu tile, atau null bila areanya memang tanpa data, misalnya laut. Gangguan sesaat dicoba sekali lagi. */
export async function fetchTile(url: string, signal?: AbortSignal, retry = true): Promise<Blob | null> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Forest data error ${response.status}`);
    return await response.blob();
  } catch (error) {
    if (!retry || signal?.aborted) throw error;
    return fetchTile(url, signal, false);
  }
}

export type YearRange = { from: number; to: number };
export type Rgb = [number, number, number];

/** Warna untuk kode di sebuah piksel, atau undefined bila piksel itu tidak ditampilkan. */
export type ColorOf = (code: number) => Rgb | undefined;

export const COVER_COLOR: Rgb = [152, 189, 61];
export const GAIN_COLOR: Rgb = [40, 90, 235];

// Kuning untuk tahun terlama, ungu tua untuk yang terbaru.
const LOSS_RAMP: Rgb[] = [[255, 200, 40], [235, 70, 50], [110, 10, 110]];
export const LOSS_GRADIENT = `linear-gradient(90deg, ${LOSS_RAMP.map((color) => `rgb(${color})`).join(", ")})`;

function lossYearColor(year: number): Rgb {
  const position = ((year - LOSS_YEARS.from) / (LOSS_YEARS.to - LOSS_YEARS.from)) * (LOSS_RAMP.length - 1);
  const start = Math.min(Math.floor(position), LOSS_RAMP.length - 2);
  return LOSS_RAMP[start].map((value, i) => Math.round(value + (LOSS_RAMP[start + 1][i] - value) * (position - start))) as Rgb;
}

/** Kode kehilangan adalah tahunnya sejak 2000. */
export const lossColor = ({ from, to }: YearRange): ColorOf => (code) =>
  2000 + code >= from && 2000 + code <= to ? lossYearColor(2000 + code) : undefined;

/** Kode penambahan 1–4 adalah periode lima tahunan: 2000–2005 sampai 2015–2020. */
export const gainColor = (from: number): ColorOf => (code) =>
  GAIN_YEARS.from + (code - 1) * GAIN_YEARS.step >= from ? GAIN_COLOR : undefined;

export const coverColor: ColorOf = (code) => (code > 0 ? COVER_COLOR : undefined);

/** Mewarnai tile: kepadatannya di kanal merah (kecuali `solid`), kodenya di kanal biru. */
export function paintTile(source: Uint8ClampedArray, zoom: number, colorOf: ColorOf, solid = false) {
  // Saat peta diperkecil, satu piksel mewakili area luas sehingga kepadatannya rendah; ditebalkan agar terlihat.
  const exponent = zoom < 11 ? 0.3 + zoom / 20 : 1;
  // Dihitung sekali per nilai, bukan per piksel, agar menggeser tahun tetap lancar.
  const alphas = Uint8ClampedArray.from({ length: 256 }, (_, density) => (solid ? 255 : (density / 255) ** exponent * 255));
  // Satu warna menjadi satu angka (biru, hijau, merah), agar satu piksel cukup ditulis sekali. Nol berarti tidak tampil.
  const colors = Uint32Array.from({ length: 256 }, (_, code) => {
    const [red, green, blue] = colorOf(code) ?? [0, 0, 0];
    return (blue << 16) | (green << 8) | red;
  });

  const painted = new Uint32Array(source.length / 4);
  for (let pixel = 0, i = 0; pixel < painted.length; pixel++, i += 4) {
    const color = colors[source[i + 2]];
    if (color) painted[pixel] = color | (alphas[source[i]] << 24);
  }
  return new Uint8ClampedArray(painted.buffer);
}
