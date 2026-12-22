import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { ScanResult, Symbology } from '../types';
import { isValidEan13, validateCode } from './barcode';

export type ScanOutcome =
  | { status: 'ok'; result: ScanResult }
  | { status: 'unsupported'; format: string; value: string }
  | { status: 'none' };

/** Формат из zxing-wasm (EAN13, UPCA, QRCode…) в нижнем регистре без разделителей. */
export function normalizeScanFormat(format: string): string {
  return format.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const FORMAT_MAP: Record<string, Symbology> = {
  ean13: 'ean13',
  ean8: 'ean8',
  upca: 'ean13',
  code128: 'code128',
  code39: 'code39',
  code39std: 'code39',
  code39ext: 'code39',
  itf: 'itf',
  itf14: 'itf',
  qrcode: 'qr'
};

const FORMAT_LABELS: Record<string, string> = {
  ean13: 'EAN-13',
  ean8: 'EAN-8',
  upca: 'UPC-A',
  code128: 'Code 128',
  code39: 'Code 39',
  code39std: 'Code 39',
  code39ext: 'Code 39',
  code93: 'Code 93',
  itf: 'ITF',
  itf14: 'ITF-14',
  qrcode: 'QR',
  datamatrix: 'Data Matrix',
  pdf417: 'PDF417',
  aztec: 'Aztec',
  codabar: 'Codabar'
};

/**
 * Читает только поддерживаемые форматы и проверяет контрольные цифры.
 * 1D-коды (EAN-13, Code 128 и др.) разбираются тем же движком zxing-wasm,
 * что и QR, — без зависимости от нативного BarcodeDetector браузера.
 */
export function outcomeFromReadResult(raw: { format: string; text: string }): ScanOutcome {
  const value = (raw.text ?? '').trim();
  if (!value) return { status: 'none' };
  const key = normalizeScanFormat(raw.format);
  const label = FORMAT_LABELS[key] ?? raw.format;

  if (key === 'upca') {
    if (/^\d{12}$/.test(value)) {
      const ean = `0${value}`;
      if (isValidEan13(ean)) return { status: 'ok', result: { value: ean, sym: 'ean13', format: 'upca' } };
    }
    if (validateCode('code128', value) === null) {
      return { status: 'ok', result: { value, sym: 'code128', format: 'upca' } };
    }
    return { status: 'unsupported', format: 'UPC-A', value };
  }

  const sym = FORMAT_MAP[key];
  if (!sym) return { status: 'unsupported', format: label, value };

  const normalized =
    sym === 'ean13' && key === 'ean13' ? value.replace(/\s+/g, '') : value;
  if (validateCode(sym, normalized) === null) {
    return { status: 'ok', result: { value: normalized, sym, format: key } };
  }
  // Некоторые сканеры путают EAN/ITF/Code 39 — пробуем Code 128.
  if (validateCode('code128', normalized) === null) {
    return { status: 'ok', result: { value: normalized, sym: 'code128', format: key } };
  }
  return { status: 'unsupported', format: label, value };
}

const BASE_FORMATS: NonNullable<ReaderOptions['formats']> = [
  'EAN13',
  'EAN8',
  'UPCA',
  'Code128',
  'Code39',
  'ITF',
  'QRCode'
];

/**
 * Без внутреннего уменьшения: снимки экрана и крупные фото иначе ужимаются в 3 раза,
 * и тонкие штрихи линейного кода пропадают. Масштабируем сами — только нужные фрагменты.
 */
const BASE_OPTIONS: ReaderOptions = {
  formats: BASE_FORMATS,
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: false,
  minLineCount: 1,
  eanAddOnSymbol: 'Ignore',
  textMode: 'Plain',
  characterSet: 'UTF8'
};

/** Проходы для кадра камеры и полного изображения. */
const FULL_PASSES: ReaderOptions[] = [
  { ...BASE_OPTIONS, binarizer: 'LocalAverage' },
  { ...BASE_OPTIONS, binarizer: 'GlobalHistogram' },
  { ...BASE_OPTIONS, binarizer: 'FixedThreshold', returnErrors: true }
];

/** Облегчённые проходы для вырезанных фрагментов и предобработанных копий. */
const TILE_PASSES: ReaderOptions[] = [
  { ...BASE_OPTIONS, binarizer: 'LocalAverage' },
  { ...BASE_OPTIONS, binarizer: 'GlobalHistogram' }
];

let zxingReady: Promise<void> | null = null;

function ensureZxing(): Promise<void> {
  if (!zxingReady) {
    zxingReady = Promise.resolve(
      prepareZXingModule({
        overrides: {
          locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : `${prefix}${path}`)
        },
        fireImmediately: true
      })
    )
      .then(() => undefined)
      .catch((e) => {
        zxingReady = null;
        throw e;
      });
  }
  return zxingReady;
}

async function decodeImageData(image: ImageData, passes: ReaderOptions[]): Promise<ScanOutcome> {
  await ensureZxing();
  let doubtful: ScanOutcome | null = null;
  for (const options of passes) {
    let codes;
    try {
      codes = await readBarcodes(image, options);
    } catch (e) {
      console.warn('Ошибка распознавания кода', e);
      continue;
    }
    for (const code of codes) {
      if (!code.text || !code.text.trim()) continue;
      const outcome = outcomeFromReadResult({ format: code.format, text: code.text });
      if (outcome.status === 'none') continue;
      if (outcome.status === 'ok' && code.isValid) return outcome;
      if (!doubtful) doubtful = outcome;
    }
  }
  return doubtful ?? { status: 'none' };
}

function canvasToImageData(canvas: HTMLCanvasElement): ImageData | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
}

/** Сканирует готовый кадр (canvas) с камеры. */
export async function scanCanvas(canvas: HTMLCanvasElement): Promise<ScanOutcome> {
  const image = canvasToImageData(canvas);
  if (!image) return { status: 'none' };
  return decodeImageData(image, FULL_PASSES);
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSide = 2400
): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export function drawVideoFrame(video: HTMLVideoElement, maxSide = 1600): HTMLCanvasElement | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  return drawToCanvas(video, video.videoWidth, video.videoHeight, maxSide);
}

/** Область исходного изображения и коэффициент её увеличения при вырезании. */
export interface ScanRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

/**
 * Горизонтальные полосы с перекрытием: в высоком скриншоте код занимает малую долю кадра,
 * и сканер «проскакивает» строки штрих-кода. Полоса с увеличением возвращает плотность строк.
 */
export function scanRegions(width: number, height: number): ScanRegion[] {
  if (width < 32 || height < 32) return [];
  const upscale = width < 1400 ? Math.min(2, 1400 / Math.max(1, width)) : 1;
  const bandHeight = Math.max(
    200,
    Math.min(1000, Math.round(Math.min(width * 0.75, height * 0.6)))
  );
  if (height <= bandHeight * 1.15) {
    // Невысокое изображение: одна центральная область с увеличением.
    const cropW = Math.round(width * 0.86);
    const cropH = Math.round(height * 0.86);
    const scale = Math.min(2, Math.max(1, 1600 / Math.max(cropW, cropH)));
    return [
      {
        x: Math.round((width - cropW) / 2),
        y: Math.round((height - cropH) / 2),
        width: cropW,
        height: cropH,
        scale
      }
    ];
  }
  const step = Math.max(100, Math.round(bandHeight * 0.55));
  const regions: ScanRegion[] = [];
  let y = 0;
  while (y + bandHeight < height) {
    regions.push({ x: 0, y, width, height: bandHeight, scale: upscale });
    y += step;
  }
  regions.push({ x: 0, y: height - bandHeight, width, height: bandHeight, scale: upscale });
  return regions;
}

function cutRegion(source: HTMLCanvasElement, region: ScanRegion): HTMLCanvasElement | null {
  const maxSide = 2600;
  const scale = Math.min(region.scale, maxSide / Math.max(1, region.width), maxSide / Math.max(1, region.height));
  const canvas = makeCanvas(region.width * scale, region.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    source,
    region.x,
    region.y,
    region.width,
    region.height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  return canvas;
}

/**
 * Повышает контраст серого изображения и (по желанию) переводит в чёрно-белый вид:
 * помогает на скриншотах с полупрозрачной подложкой, бликами и низким контрастом.
 */
function enhanceContrast(source: HTMLCanvasElement, binary: boolean): HTMLCanvasElement | null {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  let image: ImageData;
  try {
    image = ctx.getImageData(0, 0, source.width, source.height);
  } catch {
    return null;
  }
  const { data } = image;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
    histogram[lum]++;
  }
  const total = data.length / 4;
  if (!total) return null;

  if (binary) {
    // Метод Оцу: порог между фоном и штрихами.
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * histogram[i];
    let sumB = 0;
    let weightB = 0;
    let best = -1;
    let threshold = 127;
    for (let i = 0; i < 256; i++) {
      weightB += histogram[i];
      if (!weightB) continue;
      const weightF = total - weightB;
      if (!weightF) break;
      sumB += i * histogram[i];
      const meanB = sumB / weightB;
      const meanF = (sum - sumB) / weightF;
      const between = weightB * weightF * (meanB - meanF) * (meanB - meanF);
      if (between > best) {
        best = between;
        threshold = i;
      }
    }
    for (let i = 0; i < data.length; i += 4) {
      const value = data[i] > threshold ? 255 : 0;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
    }
  } else {
    // Растяжение диапазона по 2–98 процентилям.
    const lowTarget = total * 0.02;
    const highTarget = total * 0.98;
    let acc = 0;
    let low = 0;
    let high = 255;
    for (let i = 0; i < 256; i++) {
      acc += histogram[i];
      if (acc >= lowTarget) {
        low = i;
        break;
      }
    }
    acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += histogram[i];
      if (acc >= highTarget) {
        high = i;
        break;
      }
    }
    if (high - low < 8) return null;
    const span = high - low;
    for (let i = 0; i < data.length; i += 4) {
      let value = Math.round(((data[i] - low) * 255) / span);
      if (value < 0) value = 0;
      else if (value > 255) value = 255;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
    }
  }
  const out = makeCanvas(source.width, source.height);
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return null;
  outCtx.putImageData(image, 0, 0);
  return out;
}

async function loadImageCanvas(file: File): Promise<HTMLCanvasElement | null> {
  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        try {
          bitmap = await createImageBitmap(file);
        } catch {
          bitmap = null;
        }
      }
    }
    if (bitmap) {
      return drawToCanvas(bitmap, bitmap.width, bitmap.height, 9000);
    }
  } finally {
    if (bitmap) bitmap.close();
  }
  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Не удалось открыть изображение'));
      image.src = url as string;
    });
    return drawToCanvas(img, img.naturalWidth, img.naturalHeight, 9000);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/** Ищет штрих-код на фото или скриншоте: полный кадр, контраст, затем полосы с увеличением. */
export async function scanImageFile(file: File): Promise<ScanOutcome> {
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = await loadImageCanvas(file);
  } catch (e) {
    console.warn('Не удалось прочитать изображение', e);
    return { status: 'none' };
  }
  if (!canvas) return { status: 'none' };

  const full = canvasToImageData(canvas);
  if (!full) return { status: 'none' };

  let unsupported: ScanOutcome | null = null;
  const remember = (outcome: ScanOutcome): ScanOutcome | null => {
    if (outcome.status === 'ok') return outcome;
    if (outcome.status === 'unsupported' && !unsupported) unsupported = outcome;
    return null;
  };

  // 1. Полный кадр без уменьшения.
  const fullOutcome = await decodeImageData(full, FULL_PASSES);
  if (fullOutcome.status === 'ok') return fullOutcome;
  remember(fullOutcome);

  // 2. Контраст и ч/б: помогают на тусклых и засвеченных скриншотах.
  for (const binary of [false, true]) {
    const enhanced = enhanceContrast(canvas, binary);
    if (!enhanced) continue;
    const data = canvasToImageData(enhanced);
    if (!data) continue;
    const outcome = await decodeImageData(data, TILE_PASSES);
    if (remember(outcome)) return outcome;
  }

  // 3. Полосы: код в высоком скриншоте становится крупнее, строки сканируются плотнее.
  const regions = scanRegions(canvas.width, canvas.height);
  for (const region of regions) {
    const tile = cutRegion(canvas, region);
    if (!tile) continue;
    const data = canvasToImageData(tile);
    if (!data) continue;
    const outcome = await decodeImageData(data, TILE_PASSES);
    if (remember(outcome)) return outcome;
  }

  // 4. Те же полосы в ч/б — на случай цветной подложки или блика.
  const half = Math.max(1, Math.floor(regions.length / 2));
  for (const region of regions.slice(0, half)) {
    const tile = cutRegion(canvas, region);
    if (!tile) continue;
    const binary = enhanceContrast(tile, true);
    if (!binary) continue;
    const data = canvasToImageData(binary);
    if (!data) continue;
    const outcome = await decodeImageData(data, [TILE_PASSES[0]]);
    if (remember(outcome)) return outcome;
  }

  return unsupported ?? { status: 'none' };
}
