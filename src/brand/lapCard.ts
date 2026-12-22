/**
 * Pure, React-independent HTML5 Canvas 2D generator for shareable
 * "Die-Cast Studio Grand Prix" lap-time poster cards.
 * Zero WebGL screenshot hacks, zero external images/CDNs.
 */
import { awaitFontsReady } from './assets';
import { LOGO_BADGE_SVG } from './logo';
import { getLiveryById } from '../game/liveries';
import { formatDelta, formatTime } from '../game/storage';
import { getTrack, toMinimapPoint } from '../game/tracks';
import { TOKENS, TRACK_SWATCHES } from '../theme/tokens';
import type { HudSnapshot, TrackId } from '../game/types';

export type LapCardFormat = 'card' | 'story';

export interface LapCardLivery {
  body: string;
  stripe: string;
  accent: string;
  number: string;
  name?: string;
}

export interface LapCardPalette {
  bandPrimary: string;
  bandSecondary: string;
  skyTint: string;
  accent: string;
}

export interface LapCardData {
  mode: 'race' | 'time-trial';
  trackId: TrackId;
  trackName: string;
  trackCode: string;
  trackLengthLabel: string;
  trackPalette: LapCardPalette;
  position?: number;
  totalRacers?: number;
  totalTimeMs: number;
  bestLapMs: number;
  isNewRecord: boolean;
  previousDeltaMs?: number | null;
  sectorDeltas: Array<{ label: string; value: number; isDelta: boolean }>;
  topSpeedKmh?: number | null;
  driftBoostCount?: number | null;
  carLivery: LapCardLivery;
  driverTag?: string;
  dateLabel: string;
  shareHost: string;
}

const DRIVER_TAG_KEY = 'apex_drop_driver_tag_v1';
let memoryDriverTag = '';
let cachedLogoImg: HTMLImageElement | null = null;
let cachedPaperPattern: HTMLCanvasElement | null = null;
let sharedExportCanvas: HTMLCanvasElement | null = null;

const TRACK_BAND_PALETTES: Record<TrackId, LapCardPalette> = {
  sunburst: {
    bandPrimary: '#2FB5C4',
    bandSecondary: '#EFE6D5',
    skyTint: TRACK_SWATCHES.sunburst.skyHorizon,
    accent: TOKENS.vermilion,
  },
  tangerine: {
    bandPrimary: '#DE7A4A',
    bandSecondary: '#F0C08B',
    skyTint: TRACK_SWATCHES.tangerine.skyHorizon,
    accent: TOKENS.gold,
  },
  alpine: {
    bandPrimary: '#2C5A52',
    bandSecondary: '#CBD2DA',
    skyTint: TRACK_SWATCHES.alpine.skyHorizon,
    accent: TOKENS.cobalt,
  },
};

const TRACK_CODES: Record<TrackId, string> = {
  sunburst: 'SC-01',
  tangerine: 'TH-02',
  alpine: 'AS-03',
};

const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function getLapCardDimensions(format: LapCardFormat): { width: number; height: number } {
  return format === 'story' ? { width: 1080, height: 1920 } : { width: 1200, height: 630 };
}

export function sanitizeDriverTag(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 _.-]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 12);
}

export function loadDriverTag(): string {
  try {
    const val = window.localStorage.getItem(DRIVER_TAG_KEY);
    if (typeof val === 'string') {
      memoryDriverTag = sanitizeDriverTag(val);
    }
  } catch {
    // Restricted storage fallback
  }
  return memoryDriverTag;
}

export function saveDriverTag(raw: string): string {
  const clean = sanitizeDriverTag(raw);
  memoryDriverTag = clean;
  try {
    window.localStorage.setItem(DRIVER_TAG_KEY, clean);
  } catch {
    // Restricted storage fallback
  }
  return clean;
}

export function formatPosterDate(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const mon = MONTHS_SHORT[date.getMonth()] ?? 'JAN';
  const year = date.getFullYear();
  return `${day} ${mon} ${year}`;
}

export function resolveShareHost(): string {
  const envUrl = (import.meta.env?.VITE_SITE_URL || '').trim();
  if (envUrl) {
    try {
      const host = new URL(envUrl).hostname;
      if (host && !/localhost|127\.0\.0\.1/i.test(host)) {
        return host.toUpperCase();
      }
    } catch {
      // Ignore invalid env URL
    }
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && !/localhost|127\.0\.0\.1|^$/i.test(host)) {
      return host.toUpperCase();
    }
  }
  return 'APEX DROP 3D';
}

function formatMsAsFileToken(ms: number): string {
  const totalSeconds = Math.max(0, ms) / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const hundredths = Math.floor((totalSeconds * 100) % 100);
  return `${mins}m${String(secs).padStart(2, '0')}s${String(hundredths).padStart(2, '0')}`;
}

export function buildLapCardFilename(data: LapCardData, format: LapCardFormat): string {
  const slug = data.trackName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || data.trackId;
  const heroMs = data.mode === 'time-trial' ? data.bestLapMs : data.totalTimeMs;
  const suffix = format === 'story' ? '-story' : '';
  return `apex-drop-${slug}-${formatMsAsFileToken(heroMs)}${suffix}.png`;
}

export function buildLapCardDataFromHud(hud: HudSnapshot, driverTag = ''): LapCardData {
  const track = getTrack(hud.trackId);
  const playerRow = hud.standings.find((r) => r.isPlayer);
  const livery = playerRow?.livery ?? getLiveryById(hud.selectedLiveryId);
  const isTimeTrial = hud.mode === 'timetrial';
  const totalTimeSec = playerRow?.finishTime ?? hud.raceTime;
  const bestLapSec = hud.bestLapTime ?? totalTimeSec;

  const isNewRecord = hud.newRaceRecord || hud.newLapRecord;

  // Previous best comparison delta (only when a valid prior baseline exists)
  let previousDeltaMs: number | null = null;
  if (isTimeTrial && hud.previousBestLapTime !== null && bestLapSec > 0) {
    previousDeltaMs = Math.round((bestLapSec - hud.previousBestLapTime) * 1000);
  } else if (!isTimeTrial && hud.previousBestRaceTime !== null && totalTimeSec > 0) {
    previousDeltaMs = Math.round((totalTimeSec - hud.previousBestRaceTime) * 1000);
  }

  // Sector splits: show real delta vs prior baseline when available, else raw split times
  const curSplits = hud.playerLapSectorSplits;
  const prevSplits = hud.previousBestSectorSplits;
  const savedSplits = hud.bestSectorSplits;
  const sectorDeltas: Array<{ label: string; value: number; isDelta: boolean }> = [];
  for (let i = 0; i < 4; i++) {
    const cur = curSplits[i] ?? savedSplits[i];
    const prev = prevSplits[i];
    if (typeof cur === 'number' && Number.isFinite(cur) && cur > 0) {
      if (typeof prev === 'number' && Number.isFinite(prev) && prev > 0 && curSplits[i]) {
        sectorDeltas.push({ label: `S${i + 1}`, value: cur - prev, isDelta: true });
      } else {
        sectorDeltas.push({ label: `S${i + 1}`, value: cur, isDelta: false });
      }
    }
  }

  const lengthKm = (track.totalLength / 1000).toFixed(2);

  return {
    mode: isTimeTrial ? 'time-trial' : 'race',
    trackId: hud.trackId,
    trackName: hud.trackName,
    trackCode: TRACK_CODES[hud.trackId],
    trackLengthLabel: `${lengthKm} KM`,
    trackPalette: TRACK_BAND_PALETTES[hud.trackId],
    position: isTimeTrial ? undefined : hud.position,
    totalRacers: isTimeTrial ? undefined : hud.totalCars,
    totalTimeMs: Math.max(0, Math.round(totalTimeSec * 1000)),
    bestLapMs: Math.max(0, Math.round(bestLapSec * 1000)),
    isNewRecord,
    previousDeltaMs,
    sectorDeltas,
    topSpeedKmh: hud.topSpeedKmh > 0 ? Math.round(hud.topSpeedKmh) : null,
    driftBoostCount: hud.driftBoostCount > 0 ? hud.driftBoostCount : null,
    carLivery: {
      body: livery.body,
      stripe: livery.stripe,
      accent: livery.accent,
      number: livery.number,
      name: livery.name,
    },
    driverTag: sanitizeDriverTag(driverTag).trim() || undefined,
    dateLabel: formatPosterDate(),
    shareHost: resolveShareHost(),
  };
}

async function loadLogoImage(): Promise<HTMLImageElement | null> {
  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    return cachedLogoImg;
  }
  const blob = new Blob([LOGO_BADGE_SVG], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Logo image decode failed'));
      el.src = url;
    });
    cachedLogoImg = img;
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function getPaperGrainCanvas(): HTMLCanvasElement {
  if (cachedPaperPattern) return cachedPaperPattern;
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext('2d');
  if (tctx) {
    // Deterministic seeded PRNG for consistent lithograph paper stipple
    let s = 19670521;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const img = tctx.createImageData(tile.width, tile.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = Math.floor(rand() * 255);
      const dark = n < 128;
      img.data[i] = dark ? 23 : 255;
      img.data[i + 1] = dark ? 26 : 252;
      img.data[i + 2] = dark ? 33 : 244;
      img.data[i + 3] = dark ? Math.floor(rand() * 14) : Math.floor(rand() * 10);
    }
    tctx.putImageData(img, 0, 0);
  }
  cachedPaperPattern = tile;
  return tile;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCropTicks(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  margin: number,
  tickLen = 14
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.25)';
  ctx.lineWidth = 1;
  const corners: Array<[number, number, number, number]> = [
    [margin, margin, 1, 1],
    [width - margin, margin, -1, 1],
    [margin, height - margin, 1, -1],
    [width - margin, height - margin, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * tickLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * tickLen, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCheckeredStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  cellSize: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();

  const cols = Math.ceil(width / cellSize) + 2;
  const skew = Math.round(height * 0.36);
  for (let c = -1; c < cols; c++) {
    const sx = x + c * cellSize;
    ctx.fillStyle = c % 2 === 0 ? 'rgba(23, 26, 33, 0.88)' : 'rgba(250, 246, 238, 0.94)';
    ctx.beginPath();
    ctx.moveTo(sx + skew, y);
    ctx.lineTo(sx + cellSize + skew, y);
    ctx.lineTo(sx + cellSize, y + height);
    ctx.lineTo(sx, y + height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPaperAndBands(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: LapCardPalette,
  format: LapCardFormat
): void {
  // Base warm ivory archival stock
  ctx.fillStyle = TOKENS.ivory;
  ctx.fillRect(0, 0, width, height);

  // Track-matched sunlit diagonal geometric color bands
  ctx.save();
  if (format === 'card') {
    // Upper-right secondary limestone/ochre/granite sweep
    ctx.fillStyle = palette.bandSecondary;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(width * 0.62, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height * 0.72);
    ctx.lineTo(width * 0.48, height);
    ctx.lineTo(width * 0.42, height);
    ctx.closePath();
    ctx.fill();

    // Primary Riviera/Canyon/Alpine accent slash
    ctx.fillStyle = palette.bandPrimary;
    ctx.globalAlpha = 0.20;
    ctx.beginPath();
    ctx.moveTo(width * 0.74, 0);
    ctx.lineTo(width * 0.87, 0);
    ctx.lineTo(width * 0.65, height);
    ctx.lineTo(width * 0.52, height);
    ctx.closePath();
    ctx.fill();

    // Crisp hairline edge framing accent band
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = TOKENS.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.62, 0);
    ctx.lineTo(width * 0.42, height);
    ctx.stroke();
  } else {
    // Story portrait vertical diagonal bands behind centerpiece
    ctx.fillStyle = palette.bandSecondary;
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.27);
    ctx.lineTo(width, height * 0.19);
    ctx.lineTo(width, height * 0.56);
    ctx.lineTo(0, height * 0.64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.bandPrimary;
    ctx.globalAlpha = 0.20;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.48);
    ctx.lineTo(width, height * 0.39);
    ctx.lineTo(width, height * 0.46);
    ctx.lineTo(0, height * 0.55);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Subtle top accent hairline across full edge
  ctx.fillStyle = TOKENS.vermilion;
  ctx.fillRect(0, 0, width * 0.72, format === 'story' ? 10 : 7);
  ctx.fillStyle = TOKENS.gold;
  ctx.fillRect(width * 0.72, 0, width * 0.16, format === 'story' ? 10 : 7);
  ctx.fillStyle = palette.bandPrimary;
  ctx.fillRect(width * 0.88, 0, width * 0.12, format === 'story' ? 10 : 7);

  // Subtle matte paper grain stipple pattern (low opacity ~0.04)
  const grain = ctx.createPattern(getPaperGrainCanvas(), 'repeat');
  if (grain) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawBrandHeader(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  scale: number,
  rightText?: string,
  rightX?: number
): void {
  const badgeSize = Math.round(48 * scale);
  if (logoImg) {
    ctx.drawImage(logoImg, x, y, badgeSize, badgeSize);
  } else {
    // Fallback solid Vermilion enamel square badge
    roundedRectPath(ctx, x, y, badgeSize, badgeSize, 10 * scale);
    ctx.fillStyle = TOKENS.vermilion;
    ctx.fill();
  }

  const textX = x + badgeSize + Math.round(14 * scale);
  ctx.save();
  ctx.fillStyle = TOKENS.ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const titleFontSize = Math.round(28 * scale);
  ctx.font = `800 ${titleFontSize}px "Space Grotesk", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText('APEX DROP', textX, y + badgeSize / 2 + 1);
  const titleWidth = ctx.measureText('APEX DROP').width;

  // Compact solid Vermilion 3D enamel block badge (rx=5, NOT a pill)
  const bX = textX + titleWidth + Math.round(9 * scale);
  const bW = Math.round(46 * scale);
  const bH = Math.round(28 * scale);
  const bY = y + (badgeSize - bH) / 2;
  roundedRectPath(ctx, bX, bY, bW, bH, 5 * scale);
  ctx.fillStyle = TOKENS.vermilion;
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(bX + 4 * scale, bY + 1, bW - 8 * scale, 1.5);

  ctx.fillStyle = TOKENS.ivory;
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(17 * scale)}px "Space Grotesk", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText('3D', bX + bW / 2, bY + bH / 2 + 1);

  if (rightText && typeof rightX === 'number') {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(23, 26, 33, 0.62)';
    ctx.font = `700 ${Math.round(12 * scale)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillText(rightText, rightX, y + badgeSize / 2 + 1);
  }
  ctx.restore();
}

function drawCircuitPlate(
  ctx: CanvasRenderingContext2D,
  data: LapCardData,
  x: number,
  y: number,
  w: number,
  h: number,
  carScale = 1.0
): void {
  const track = getTrack(data.trackId);

  ctx.save();
  // Recessed sand plate container
  roundedRectPath(ctx, x, y, w, h, 20);
  ctx.fillStyle = TOKENS.sand;
  ctx.fill();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner subtle grid lines (technical blueprint drafting feel)
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 20);
  ctx.clip();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.05)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let gx = x + step; gx < x + w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + step; gy < y + h; gy += step) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Real spline bounds projection
  const pts = track.samples.map((sp) => toMinimapPoint(sp.x, sp.z));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const padX = w * 0.12;
  const padTop = h * 0.18;
  const padBot = h * 0.24;
  const availW = Math.max(40, w - padX * 2);
  const availH = Math.max(40, h - padTop - padBot);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min(availW / spanX, availH / spanY);
  const offX = x + (w - spanX * scale) / 2 - minX * scale;
  const offY = y + padTop + (availH - spanY * scale) / 2 - minY * scale;

  const project = (p: { x: number; y: number }) => ({
    x: p.x * scale + offX,
    y: p.y * scale + offY,
  });

  // Soft elevation shadow beneath circuit ribbon
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => {
    const pp = project(p);
    if (i === 0) ctx.moveTo(pp.x + 2, pp.y + 4);
    else ctx.lineTo(pp.x + 2, pp.y + 4);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.10)';
  ctx.lineWidth = Math.max(10, Math.min(18, w * 0.032));
  ctx.stroke();

  // Outer ivory shoulder outline
  ctx.beginPath();
  pts.forEach((p, i) => {
    const pp = project(p);
    if (i === 0) ctx.moveTo(pp.x, pp.y);
    else ctx.lineTo(pp.x, pp.y);
  });
  ctx.closePath();
  ctx.strokeStyle = TOKENS.ivory;
  ctx.lineWidth = Math.max(11, Math.min(19, w * 0.034));
  ctx.stroke();

  // Core Deep Graphite circuit path
  ctx.strokeStyle = TOKENS.ink;
  ctx.lineWidth = Math.max(7, Math.min(13, w * 0.023));
  ctx.stroke();

  // Crisp subtle centerline dash
  ctx.strokeStyle = 'rgba(250, 246, 238, 0.50)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 7]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start / Finish checkered gate tick perpendicular to spline[0]
  if (pts.length > 2) {
    const p0 = project(pts[0]);
    const p1 = project(pts[1]);
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    ctx.save();
    ctx.translate(p0.x, p0.y);
    ctx.rotate(angle + Math.PI / 2);
    const gateW = Math.max(20, w * 0.048);
    const gateH = 8;
    ctx.fillStyle = TOKENS.vermilion;
    ctx.fillRect(-gateW / 2 - 2, -gateH / 2 - 2, gateW + 4, gateH + 4);
    const sq = 4;
    for (let c = 0; c < Math.floor(gateW / sq); c++) {
      for (let r = 0; r < 2; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? TOKENS.ivory : TOKENS.ink;
        ctx.fillRect(-gateW / 2 + c * sq, -gateH / 2 + r * sq, sq, sq);
      }
    }
    ctx.restore();
  }
  ctx.restore();

  // Top-left circuit code label (bare text, zero pill)
  const labelScale = carScale > 1.2 ? 1.38 : 1.0;
  ctx.fillStyle = 'rgba(23, 26, 33, 0.62)';
  ctx.font = `700 ${Math.round(12 * labelScale)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${data.trackCode}  /  ${data.trackLengthLabel}`, x + Math.round(18 * labelScale), y + Math.round(16 * labelScale));

  // Top-right region label
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(23, 26, 33, 0.50)';
  ctx.font = `700 ${Math.round(11 * labelScale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(track.region, x + w - Math.round(18 * labelScale), y + Math.round(17 * labelScale));

  // Miniature Die-Cast Rally Car Illustration resting in lower-right foreground corner of plate
  const carCenterX = x + w - 92 * carScale;
  const carCenterY = y + h - 46 * carScale;
  drawDieCastCar(ctx, data.carLivery, carCenterX, carCenterY, 0.92 * carScale, -0.22);

  // Livery name & number caption bottom-left
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = TOKENS.ink;
  ctx.font = `800 ${Math.round(13 * labelScale)}px "Space Grotesk", "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(
    `#${data.carLivery.number}  ${(data.carLivery.name || 'ENAMEL EDITION').toUpperCase()}`,
    x + Math.round(18 * labelScale),
    y + h - Math.round(16 * labelScale)
  );

  ctx.restore();
}

function drawDieCastCar(
  ctx: CanvasRenderingContext2D,
  livery: LapCardLivery,
  cx: number,
  cy: number,
  scale: number,
  angleRad: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  // Muted asphalt skid accents trailing behind rear tires
  ctx.save();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.22)';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-54, -22);
  ctx.quadraticCurveTo(-86, -24, -108, -18);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-54, 22);
  ctx.quadraticCurveTo(-86, 20, -108, 26);
  ctx.stroke();
  ctx.restore();

  // Directional soft studio contact shadow
  ctx.save();
  ctx.translate(5, 8);
  roundedRectPath(ctx, -56, -28, 112, 56, 14);
  ctx.fillStyle = 'rgba(23, 26, 33, 0.24)';
  ctx.fill();
  ctx.restore();

  // Four matte-rubber tires (front slightly turned)
  ctx.fillStyle = '#1E222B';
  roundedRectPath(ctx, -40, -32, 24, 9, 3);
  ctx.fill();
  roundedRectPath(ctx, -40, 23, 24, 9, 3);
  ctx.fill();

  for (const ty of [-27.5, 27.5]) {
    ctx.save();
    ctx.translate(30, ty);
    ctx.rotate(0.18);
    roundedRectPath(ctx, -12, -4.5, 24, 9, 3);
    ctx.fill();
    ctx.restore();
  }

  // Enamel chassis body
  roundedRectPath(ctx, -56, -28, 112, 56, 14);
  ctx.fillStyle = livery.body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Twin racing stripes clipped neatly inside body
  ctx.save();
  roundedRectPath(ctx, -56, -28, 112, 56, 14);
  ctx.clip();
  ctx.fillStyle = livery.stripe;
  ctx.fillRect(-56, -7.5, 112, 5.5);
  ctx.fillRect(-56, 2, 112, 5.5);

  // Subtle side highlight bevel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(-56, -28, 112, 7);
  ctx.restore();

  // White circular hood racing number roundel
  ctx.save();
  ctx.beginPath();
  ctx.arc(30, 0, 11.5, 0, Math.PI * 2);
  ctx.fillStyle = TOKENS.ivory;
  ctx.fill();
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.20)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.translate(30, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = TOKENS.ink;
  ctx.font = '800 10.5px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(livery.number.slice(0, 2), 0, 0.5);
  ctx.restore();

  // Panoramic greenhouse windshield
  roundedRectPath(ctx, -31, -21, 47, 42, 9);
  ctx.fillStyle = '#1C2434';
  ctx.fill();

  // Glossy diagonal windshield reflection
  ctx.save();
  roundedRectPath(ctx, -31, -21, 47, 42, 9);
  ctx.clip();
  ctx.fillStyle = 'rgba(130, 206, 248, 0.42)';
  ctx.beginPath();
  ctx.moveTo(4, -22);
  ctx.lineTo(16, -22);
  ctx.lineTo(0, 22);
  ctx.lineTo(-10, 22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Painted roof cap
  roundedRectPath(ctx, -23, -17, 29, 34, 6);
  ctx.fillStyle = livery.body;
  ctx.fill();
  ctx.fillStyle = livery.stripe;
  ctx.fillRect(-23, -3.5, 29, 3);
  ctx.fillRect(-23, 0.8, 29, 3);

  // Rear LED tail bar
  ctx.fillStyle = TOKENS.ink;
  ctx.fillRect(-56, -21, 4.5, 42);
  ctx.fillStyle = '#FF3B30';
  ctx.fillRect(-55.5, -17, 2.5, 34);

  // Low-poly GT rear wing
  roundedRectPath(ctx, -58, -28, 9, 56, 3);
  ctx.fillStyle = TOKENS.ink;
  ctx.fill();
  ctx.fillStyle = livery.accent;
  ctx.fillRect(-56.5, -25, 2.5, 50);

  // Crisp LED headlights
  ctx.fillStyle = '#FFFBEB';
  ctx.fillRect(52, -20, 4, 10);
  ctx.fillRect(52, 10, 4, 10);

  // Glossy clearcoat diagonal sheen across chassis
  ctx.save();
  roundedRectPath(ctx, -56, -28, 112, 56, 14);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.moveTo(-10, -28);
  ctx.lineTo(14, -28);
  ctx.lineTo(-14, 28);
  ctx.lineTo(-34, 28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawNewRecordSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-6 * Math.PI) / 180);

  // Subtle shadow offset
  ctx.beginPath();
  ctx.arc(2, 4, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(23, 26, 33, 0.18)';
  ctx.fill();

  // Outer scalloped-feel octagonal enamel rim
  const sides = 16;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : radius * 0.94;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = TOKENS.gold;
  ctx.fill();
  ctx.strokeStyle = TOKENS.vermilion;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Double concentric inner ink rings
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = TOKENS.vermilion;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.69, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Crisp stacked stamp typography
  ctx.fillStyle = TOKENS.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(radius * 0.24)}px "Space Grotesk", sans-serif`;
  ctx.fillText('OFFICIAL', 0, -radius * 0.30);

  ctx.fillStyle = TOKENS.vermilion;
  ctx.font = `800 ${Math.round(radius * 0.30)}px "Space Grotesk", sans-serif`;
  ctx.fillText('NEW', 0, -radius * 0.03);
  ctx.fillText('RECORD', 0, radius * 0.24);

  ctx.restore();
}

function drawTimingRow(
  ctx: CanvasRenderingContext2D,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
  options?: { valueColor?: string; fontSize?: number; labelSize?: number }
): void {
  const fontSize = options?.fontSize ?? 14;
  const labelSize = options?.labelSize ?? 11;
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = 'rgba(23, 26, 33, 0.62)';
  ctx.textAlign = 'left';
  ctx.font = `700 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(label.toUpperCase(), x, y);
  const labelW = ctx.measureText(label.toUpperCase()).width;

  ctx.fillStyle = options?.valueColor ?? TOKENS.ink;
  ctx.textAlign = 'right';
  ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(value, x + width, y);
  const valW = ctx.measureText(value).width;

  // Dotted leader line between label and right-aligned value
  const startX = x + labelW + 10;
  const endX = x + width - valW - 10;
  if (endX > startX + 12) {
    ctx.strokeStyle = 'rgba(23, 26, 33, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    ctx.moveTo(startX, y - 3);
    ctx.lineTo(endX, y - 3);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function renderCardLayout(
  ctx: CanvasRenderingContext2D,
  data: LapCardData,
  logoImg: HTMLImageElement | null
): void {
  const W = 1200;
  const H = 630;
  const M = 48;

  drawPaperAndBands(ctx, W, H, data.trackPalette, 'card');
  drawCropTicks(ctx, W, H, 22, 14);

  // Header
  drawBrandHeader(
    ctx,
    logoImg,
    M,
    M,
    1.0,
    `${data.mode === 'time-trial' ? 'TIME TRIAL' : 'QUICK RACE'}  /  ${data.trackCode}`,
    W - M
  );

  // Thin header rule
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, M + 66);
  ctx.lineTo(W - M, M + 66);
  ctx.stroke();

  // LEFT COLUMN: Hero telemetry + Official Timing Slip grid
  const leftX = M;
  const leftW = 548;

  const isTT = data.mode === 'time-trial';
  const heroLabel = isTT ? 'TIME TRIAL  ·  BEST LAP' : `GRAND PRIX  ·  ${data.trackName}`;
  ctx.fillStyle = 'rgba(23, 26, 33, 0.64)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(heroLabel, leftX, M + 86);

  if (!isTT && data.position && data.totalRacers) {
    // Bold position stamp block
    const posText = `P${data.position}`;
    const posBlockW = 104;
    const posBlockH = 52;
    roundedRectPath(ctx, leftX, M + 114, posBlockW, posBlockH, 6);
    ctx.fillStyle = data.position === 1 ? TOKENS.vermilion : TOKENS.ink;
    ctx.fill();
    ctx.fillStyle = TOKENS.ivory;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px "Space Grotesk", sans-serif';
    ctx.fillText(posText, leftX + posBlockW / 2, M + 141);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(23, 26, 33, 0.56)';
    ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`/ ${data.totalRacers}`, leftX + posBlockW + 12, M + 152);
  }

  // Hero Tabular Time
  const heroTimeY = isTT ? M + 114 : M + 178;
  const heroTimeStr = formatTime((isTT ? data.bestLapMs : data.totalTimeMs) / 1000);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = TOKENS.ink;
  ctx.font = `800 ${isTT ? 86 : 78}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(heroTimeStr, leftX - 2, heroTimeY);

  // Secondary readout row (Best Lap for Race, or PB delta for Time Trial)
  const subY = heroTimeY + (isTT ? 94 : 84);
  ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
  if (isTT) {
    if (typeof data.previousDeltaMs === 'number' && Number.isFinite(data.previousDeltaMs)) {
      const deltaSec = data.previousDeltaMs / 1000;
      ctx.fillStyle = deltaSec <= 0 ? TOKENS.mint : TOKENS.vermilion;
      ctx.fillText(`VS PREV PB  ${formatDelta(deltaSec)}`, leftX, subY);
    } else {
      ctx.fillStyle = 'rgba(23, 26, 33, 0.62)';
      ctx.fillText(`TRACK  ${data.trackName}`, leftX, subY);
    }
  } else {
    ctx.fillStyle = TOKENS.vermilion;
    ctx.fillText(`BEST LAP  ${formatTime(data.bestLapMs / 1000)}`, leftX, subY);
    if (typeof data.previousDeltaMs === 'number' && Number.isFinite(data.previousDeltaMs)) {
      const deltaSec = data.previousDeltaMs / 1000;
      const bw = ctx.measureText(`BEST LAP  ${formatTime(data.bestLapMs / 1000)}`).width;
      ctx.fillStyle = deltaSec <= 0 ? TOKENS.mint : TOKENS.vermilion;
      ctx.fillText(`(${formatDelta(deltaSec)})`, leftX + bw + 14, subY);
    }
  }

  // Enamel NEW RECORD Seal (only when isNewRecord === true)
  if (data.isNewRecord) {
    drawNewRecordSeal(ctx, leftX + leftW - 58, M + 150, 50);
  }

  // Official Timing Slip Grid
  const slipTop = M + 306;
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftX, slipTop);
  ctx.lineTo(leftX + leftW, slipTop);
  ctx.stroke();

  let rowY = slipTop + 28;
  const rowGap = 28;
  drawTimingRow(ctx, 'Circuit', data.trackName, leftX, rowY, leftW);
  rowY += rowGap;

  if (data.sectorDeltas.length > 0) {
    const sectorStr = data.sectorDeltas
      .slice(0, 4)
      .map((s) => `${s.label} ${s.isDelta ? formatDelta(s.value) : `${s.value.toFixed(2)}s`}`)
      .join('   ');
    const firstIsDelta = data.sectorDeltas.some((s) => s.isDelta);
    const netDelta = data.sectorDeltas[data.sectorDeltas.length - 1]?.value ?? 0;
    drawTimingRow(ctx, 'Sectors', sectorStr, leftX, rowY, leftW, {
      fontSize: 12,
      valueColor: firstIsDelta ? (netDelta <= 0 ? TOKENS.mint : TOKENS.vermilion) : TOKENS.ink,
    });
    rowY += rowGap;
  }

  if (data.topSpeedKmh && data.topSpeedKmh > 0) {
    drawTimingRow(ctx, 'Top Speed', `${data.topSpeedKmh} KM/H`, leftX, rowY, leftW);
    rowY += rowGap;
  }

  if (data.driftBoostCount && data.driftBoostCount > 0) {
    drawTimingRow(ctx, 'Drift Boosts', `${data.driftBoostCount}`, leftX, rowY, leftW);
    rowY += rowGap;
  }

  if (data.driverTag) {
    drawTimingRow(ctx, 'Driver', data.driverTag, leftX, rowY, leftW, {
      valueColor: TOKENS.cobalt,
    });
  }

  // RIGHT COLUMN: Real Circuit Silhouette + Miniature Die-Cast Car Plate
  const plateX = 636;
  const plateY = M + 86;
  const plateW = W - M - plateX;
  const plateH = 382;
  drawCircuitPlate(ctx, data, plateX, plateY, plateW, plateH, 1.0);

  // Subtle checkered divider strip above footer
  drawCheckeredStrip(ctx, M, H - M - 48, W - M * 2, 10, 10);

  // Clean hairline Footer
  ctx.fillStyle = 'rgba(23, 26, 33, 0.72)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(data.shareHost, M, H - M - 6);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(23, 26, 33, 0.56)';
  ctx.fillText(data.dateLabel, W - M, H - M - 6);
}

function renderStoryLayout(
  ctx: CanvasRenderingContext2D,
  data: LapCardData,
  logoImg: HTMLImageElement | null
): void {
  const W = 1080;
  const H = 1920;
  const M = 64;
  const CW = W - M * 2;

  drawPaperAndBands(ctx, W, H, data.trackPalette, 'story');
  drawCropTicks(ctx, W, H, 30, 20);

  // Header
  drawBrandHeader(
    ctx,
    logoImg,
    M,
    M + 10,
    1.32,
    `${data.mode === 'time-trial' ? 'TIME TRIAL' : 'QUICK RACE'}  /  ${data.trackCode}`,
    W - M
  );

  // Thin header rule
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(M, M + 104);
  ctx.lineTo(W - M, M + 104);
  ctx.stroke();

  // Circuit + Die-Cast Car Visual Centerpiece (generous portrait hero plate)
  const plateY = M + 148;
  const plateH = 560;
  drawCircuitPlate(ctx, data, M, plateY, CW, plateH, 1.48);

  // Hero Telemetry Block
  const isTT = data.mode === 'time-trial';
  const heroTop = plateY + plateH + 74;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(23, 26, 33, 0.62)';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    isTT ? `TIME TRIAL  ·  ${data.trackName}` : `GRAND PRIX  ·  ${data.trackName}`,
    M,
    heroTop
  );

  if (!isTT && data.position && data.totalRacers) {
    const posText = `P${data.position}`;
    const posW = 160;
    const posH = 82;
    roundedRectPath(ctx, M, heroTop + 44, posW, posH, 10);
    ctx.fillStyle = data.position === 1 ? TOKENS.vermilion : TOKENS.ink;
    ctx.fill();
    ctx.fillStyle = TOKENS.ivory;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 50px "Space Grotesk", sans-serif';
    ctx.fillText(posText, M + posW / 2, heroTop + 86);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(23, 26, 33, 0.56)';
    ctx.font = '700 26px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`/ ${data.totalRacers}`, M + posW + 18, heroTop + 104);
  }

  const timeY = isTT ? heroTop + 48 : heroTop + 150;
  const heroTimeStr = formatTime((isTT ? data.bestLapMs : data.totalTimeMs) / 1000);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = TOKENS.ink;
  ctx.font = `800 ${isTT ? 132 : 122}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(heroTimeStr, M - 4, timeY);

  // Secondary readout
  const secY = timeY + (isTT ? 150 : 140);
  ctx.font = '700 28px "JetBrains Mono", ui-monospace, monospace';
  if (isTT) {
    if (typeof data.previousDeltaMs === 'number' && Number.isFinite(data.previousDeltaMs)) {
      const deltaSec = data.previousDeltaMs / 1000;
      ctx.fillStyle = deltaSec <= 0 ? TOKENS.mint : TOKENS.vermilion;
      ctx.fillText(`VS PREV PB  ${formatDelta(deltaSec)}`, M, secY);
    } else {
      ctx.fillStyle = TOKENS.vermilion;
      ctx.fillText(`BEST LAP  ${formatTime(data.bestLapMs / 1000)}`, M, secY);
    }
  } else {
    ctx.fillStyle = TOKENS.vermilion;
    ctx.fillText(`BEST LAP  ${formatTime(data.bestLapMs / 1000)}`, M, secY);
  }

  // Enamel NEW RECORD Seal (only when true)
  if (data.isNewRecord) {
    drawNewRecordSeal(ctx, W - M - 88, heroTop + 112, 82);
  }

  // Official Timing Slip Grid
  const slipTop = secY + 86;
  ctx.strokeStyle = 'rgba(23, 26, 33, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(M, slipTop);
  ctx.lineTo(W - M, slipTop);
  ctx.stroke();

  let rowY = slipTop + 54;
  const rowGap = 54;
  drawTimingRow(ctx, 'Circuit', data.trackName, M, rowY, CW, { fontSize: 22, labelSize: 17 });
  rowY += rowGap;
  drawTimingRow(
    ctx,
    'Mode',
    data.mode === 'time-trial' ? 'TIME TRIAL' : 'QUICK RACE',
    M,
    rowY,
    CW,
    { fontSize: 22, labelSize: 17 }
  );
  rowY += rowGap;

  if (data.sectorDeltas.length > 0) {
    const sectorStr = data.sectorDeltas
      .slice(0, 4)
      .map((s) => `${s.label} ${s.isDelta ? formatDelta(s.value) : `${s.value.toFixed(2)}s`}`)
      .join('  ');
    const firstIsDelta = data.sectorDeltas.some((s) => s.isDelta);
    const netDelta = data.sectorDeltas[data.sectorDeltas.length - 1]?.value ?? 0;
    drawTimingRow(ctx, 'Sectors', sectorStr, M, rowY, CW, {
      fontSize: 18,
      labelSize: 17,
      valueColor: firstIsDelta ? (netDelta <= 0 ? TOKENS.mint : TOKENS.vermilion) : TOKENS.ink,
    });
    rowY += rowGap;
  }

  if (data.topSpeedKmh && data.topSpeedKmh > 0) {
    drawTimingRow(ctx, 'Top Speed', `${data.topSpeedKmh} KM/H`, M, rowY, CW, {
      fontSize: 22,
      labelSize: 17,
    });
    rowY += rowGap;
  }

  if (data.driftBoostCount && data.driftBoostCount > 0) {
    drawTimingRow(ctx, 'Drift Boosts', `${data.driftBoostCount}`, M, rowY, CW, {
      fontSize: 22,
      labelSize: 17,
    });
    rowY += rowGap;
  }

  if (data.driverTag) {
    drawTimingRow(ctx, 'Driver', data.driverTag, M, rowY, CW, {
      fontSize: 22,
      labelSize: 17,
      valueColor: TOKENS.cobalt,
    });
    rowY += rowGap;
  }

  drawTimingRow(ctx, 'Date', data.dateLabel, M, rowY, CW, { fontSize: 22, labelSize: 17 });

  // Tasteful checkered footer accent
  drawCheckeredStrip(ctx, M, H - M - 82, CW, 16, 16);

  ctx.fillStyle = 'rgba(23, 26, 33, 0.72)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(data.shareHost, M, H - M - 14);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(23, 26, 33, 0.56)';
  ctx.fillText(data.dateLabel, W - M, H - M - 14);
}

/**
 * Render the "Die-Cast Studio Grand Prix" lap-time poster card onto any HTMLCanvasElement.
 * Resizes the canvas buffer to exact target dimensions (1200x630 or 1080x1920).
 */
export async function renderLapCard(
  canvas: HTMLCanvasElement,
  data: LapCardData,
  format: LapCardFormat = 'card'
): Promise<void> {
  const { width, height } = getLapCardDimensions(format);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  await Promise.all([awaitFontsReady(400), loadLogoImage()]);
  const logoImg = await loadLogoImage();

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (format === 'story') {
    renderStoryLayout(ctx, data, logoImg);
  } else {
    renderCardLayout(ctx, data, logoImg);
  }
}

/**
 * Export the poster card as a crisp PNG Blob using a single reusable offscreen canvas.
 */
export async function exportLapCardPng(
  data: LapCardData,
  format: LapCardFormat = 'card'
): Promise<{ blob: Blob; filename: string }> {
  if (!sharedExportCanvas) {
    sharedExportCanvas = document.createElement('canvas');
  }
  await renderLapCard(sharedExportCanvas, data, format);

  const blob = await new Promise<Blob>((resolve, reject) => {
    sharedExportCanvas!.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode PNG poster'));
    }, 'image/png');
  });

  return {
    blob,
    filename: buildLapCardFilename(data, format),
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function disposeLapCardCanvas(): void {
  if (sharedExportCanvas) {
    sharedExportCanvas.width = 0;
    sharedExportCanvas.height = 0;
    sharedExportCanvas = null;
  }
}
