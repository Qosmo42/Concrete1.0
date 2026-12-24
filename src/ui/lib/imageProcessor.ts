import type { SurfaceFilterConfig } from '../../shared/types.js';
import { utf8ByteLength } from '../../shared/validators.js';

export interface ProcessedImageResult {
  dataUri: string;
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg';
  /** UTF-8 bytes of dataUri for hybrid-svg mode, or decoded binary bytes for raster mode */
  bytes: number;
  width: number;
  height: number;
  dominantColors: string[];
}

const VALID_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_EXT_RE = /\.(png|jpe?g|webp)$/i;

const HYBRID_MAX_BYTES = 465 * 1024; // Strict headroom under 512 KiB
const RASTER_MAX_BYTES = Math.floor(3.8 * 1024 * 1024); // Strict headroom under 4 MiB

const HYBRID_RESOLUTIONS: ReadonlyArray<[number, number]> = [
  [1920, 1080],
  [1600, 900],
  [1440, 810],
  [1280, 720],
  [1024, 576],
  [896, 504],
  [768, 432],
];

const HYBRID_QUALITIES: readonly number[] = [0.88, 0.80, 0.72, 0.64, 0.56, 0.48];

const RASTER_RESOLUTIONS: ReadonlyArray<[number, number]> = [
  [2560, 1440],
  [1920, 1080],
  [1600, 900],
  [1280, 720],
];

const RASTER_QUALITIES: readonly number[] = [0.92, 0.86, 0.78, 0.70, 0.60];

export function estimateDataUriBinaryBytes(dataUri: string): number {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx < 0) return utf8ByteLength(dataUri);
  const header = dataUri.slice(0, commaIdx);
  const body = dataUri.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    let padding = 0;
    if (body.endsWith('==')) padding = 2;
    else if (body.endsWith('=')) padding = 1;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  return utf8ByteLength(decodeURIComponent(body));
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  if (!VALID_MIME_TYPES.has(file.type) && !VALID_EXT_RE.test(file.name)) {
    return Promise.reject(new Error('Unsupported image format. Please use PNG, JPG, or WebP.'));
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        reject(new Error('Image has invalid zero dimensions.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image file.'));
    };
    img.src = url;
  });
}

export function loadImageFromDataUri(dataUri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image data URI.'));
    img.src = dataUri;
  });
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  if (srcW <= maxW && srcH <= maxH) {
    return { width: Math.max(1, Math.round(srcW)), height: Math.max(1, Math.round(srcH)) };
  }
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

function drawFilteredToCanvas(
  img: HTMLImageElement,
  width: number,
  height: number,
  filters: SurfaceFilterConfig,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  const filterStr = `brightness(${filters.brightness}) contrast(${filters.contrast}) saturate(${filters.saturation})`;
  const hasNativeFilter = typeof (ctx as unknown as { filter?: string }).filter === 'string';

  if (hasNativeFilter) {
    ctx.filter = filterStr;
    ctx.drawImage(img, 0, 0, width, height);
    ctx.filter = 'none';
  } else {
    ctx.drawImage(img, 0, 0, width, height);
    const isIdentity =
      Math.abs(filters.brightness - 1) < 0.001 &&
      Math.abs(filters.contrast - 1) < 0.001 &&
      Math.abs(filters.saturation - 1) < 0.001;
    if (!isIdentity) {
      applyPixelFilters(ctx, width, height, filters);
    }
  }

  return canvas;
}

function applyPixelFilters(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filters: SurfaceFilterConfig,
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const d = imageData.data;
  const b = filters.brightness;
  const c = filters.contrast;
  const s = filters.saturation;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * b;
    let g = d[i + 1] * b;
    let bl = d[i + 2] * b;

    r = (r - 128) * c + 128;
    g = (g - 128) * c + 128;
    bl = (bl - 128) * c + 128;

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    r = luma + (r - luma) * s;
    g = luma + (g - luma) * s;
    bl = luma + (bl - luma) * s;

    d[i] = Math.max(0, Math.min(255, Math.round(r)));
    d[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    d[i + 2] = Math.max(0, Math.min(255, Math.round(bl)));
  }

  ctx.putImageData(imageData, 0, 0);
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  preferredMime: 'image/webp' | 'image/jpeg' | 'image/png',
  quality: number,
): { dataUri: string; mimeType: 'image/webp' | 'image/png' | 'image/jpeg' } {
  const dataUri =
    preferredMime === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL(preferredMime, quality);

  if (preferredMime === 'image/webp' && !dataUri.startsWith('data:image/webp')) {
    // Fallback if browser runtime does not support WebP encoding
    const jpegUri = canvas.toDataURL('image/jpeg', quality);
    return { dataUri: jpegUri, mimeType: 'image/jpeg' };
  }

  if (dataUri.startsWith('data:image/webp')) {
    return { dataUri, mimeType: 'image/webp' };
  }
  if (dataUri.startsWith('data:image/jpeg')) {
    return { dataUri, mimeType: 'image/jpeg' };
  }
  return { dataUri, mimeType: 'image/png' };
}

export async function processWallpaperImage(
  img: HTMLImageElement,
  filters: SurfaceFilterConfig,
  targetMode: 'hybrid-svg' | 'raster',
  svgOverheadBytes = 20 * 1024,
): Promise<ProcessedImageResult> {
  const srcW = img.naturalWidth || img.width || 1600;
  const srcH = img.naturalHeight || img.height || 900;

  if (targetMode === 'hybrid-svg') {
    const budgetForUri = Math.max(32 * 1024, HYBRID_MAX_BYTES - svgOverheadBytes);
    let lastCandidate: ProcessedImageResult | null = null;
    let dominantColors: string[] | null = null;

    for (const [maxW, maxH] of HYBRID_RESOLUTIONS) {
      const { width, height } = fitDimensions(srcW, srcH, maxW, maxH);
      const canvas = drawFilteredToCanvas(img, width, height, filters);
      if (!dominantColors) {
        dominantColors = extractDominantColors(canvas, 5);
      }

      for (const quality of HYBRID_QUALITIES) {
        const { dataUri, mimeType } = encodeCanvas(canvas, 'image/webp', quality);
        const uriBytes = utf8ByteLength(dataUri);
        lastCandidate = {
          dataUri,
          mimeType,
          bytes: uriBytes,
          width,
          height,
          dominantColors,
        };
        if (uriBytes <= budgetForUri) {
          return lastCandidate;
        }
      }
    }

    if (!lastCandidate) {
      throw new Error('Failed to encode hybrid-svg wallpaper image.');
    }
    return lastCandidate;
  }

  // Raster mode: high-quality WebP, step down only if > 3.8 MiB
  let lastCandidate: ProcessedImageResult | null = null;
  let dominantColors: string[] | null = null;

  for (const [maxW, maxH] of RASTER_RESOLUTIONS) {
    const { width, height } = fitDimensions(srcW, srcH, maxW, maxH);
    const canvas = drawFilteredToCanvas(img, width, height, filters);
    if (!dominantColors) {
      dominantColors = extractDominantColors(canvas, 5);
    }

    for (const quality of RASTER_QUALITIES) {
      const { dataUri, mimeType } = encodeCanvas(canvas, 'image/webp', quality);
      const binaryBytes = estimateDataUriBinaryBytes(dataUri);
      lastCandidate = {
        dataUri,
        mimeType,
        bytes: binaryBytes,
        width,
        height,
        dominantColors,
      };
      if (binaryBytes <= RASTER_MAX_BYTES) {
        return lastCandidate;
      }
    }
  }

  if (!lastCandidate) {
    throw new Error('Failed to encode raster wallpaper image.');
  }
  return lastCandidate;
}

interface ColorPixel {
  r: number;
  g: number;
  b: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  );
}

function channelRange(bucket: ColorPixel[]): { channel: 'r' | 'g' | 'b'; range: number } {
  let minR = 255;
  let maxR = 0;
  let minG = 255;
  let maxG = 0;
  let minB = 255;
  let maxB = 0;

  for (let i = 0; i < bucket.length; i++) {
    const p = bucket[i];
    if (p.r < minR) minR = p.r;
    if (p.r > maxR) maxR = p.r;
    if (p.g < minG) minG = p.g;
    if (p.g > maxG) maxG = p.g;
    if (p.b < minB) minB = p.b;
    if (p.b > maxB) maxB = p.b;
  }

  const rangeR = maxR - minR;
  const rangeG = maxG - minG;
  const rangeB = maxB - minB;

  if (rangeR >= rangeG && rangeR >= rangeB) return { channel: 'r', range: rangeR };
  if (rangeG >= rangeR && rangeG >= rangeB) return { channel: 'g', range: rangeG };
  return { channel: 'b', range: rangeB };
}

/**
 * Fast downsampled Median-Cut quantizer returning dominant hex colors sorted by pixel coverage.
 */
export function extractDominantColors(canvas: HTMLCanvasElement, count = 5): string[] {
  const sampleSize = 72;
  const scale = Math.min(1, sampleSize / Math.max(1, canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = w;
  sampleCanvas.height = h;
  const ctx = sampleCanvas.getContext('2d');
  if (!ctx) return ['#2b3a4a'];

  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const pixels: ColorPixel[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }

  if (pixels.length === 0) {
    return ['#2b3a4a'];
  }

  const buckets: ColorPixel[][] = [pixels];
  const targetCount = Math.max(1, Math.min(count, 16));

  while (buckets.length < targetCount) {
    let bestIdx = -1;
    let bestScore = -1;
    let bestChannel: 'r' | 'g' | 'b' = 'r';

    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      if (b.length < 4) continue;
      const { channel, range } = channelRange(b);
      const score = range * Math.sqrt(b.length);
      if (range > 6 && score > bestScore) {
        bestScore = score;
        bestIdx = i;
        bestChannel = channel;
      }
    }

    if (bestIdx === -1) break;

    const target = buckets.splice(bestIdx, 1)[0];
    target.sort((a, b) => a[bestChannel] - b[bestChannel]);
    const mid = Math.floor(target.length / 2);
    buckets.push(target.slice(0, mid), target.slice(mid));
  }

  buckets.sort((a, b) => b.length - a.length);

  const result: string[] = [];
  for (const bucket of buckets) {
    if (bucket.length === 0) continue;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let i = 0; i < bucket.length; i++) {
      sumR += bucket[i].r;
      sumG += bucket[i].g;
      sumB += bucket[i].b;
    }
    const hex = rgbToHex(sumR / bucket.length, sumG / bucket.length, sumB / bucket.length);
    if (!result.includes(hex)) {
      result.push(hex);
    }
  }

  return result.length > 0 ? result : ['#2b3a4a'];
}

export function extractDominantColorsFromImage(
  img: HTMLImageElement,
  filters: SurfaceFilterConfig,
  count = 5,
): string[] {
  const { width, height } = fitDimensions(
    img.naturalWidth || img.width || 160,
    img.naturalHeight || img.height || 90,
    160,
    160,
  );
  const canvas = drawFilteredToCanvas(img, width, height, filters);
  return extractDominantColors(canvas, count);
}
