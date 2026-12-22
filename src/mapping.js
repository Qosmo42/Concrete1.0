// Isleforge's mapping from activity to the city. Shared by the SVG
// renderer and the 3D page so both always tell the same story.

import { computeStats } from './stats.js';
import { MIX_KEYS } from './themes.js';
import { parseISODate } from './dates.js';

export const MAX_LANDMARKS = 7;
const LEVEL_EDGES = [0.35, 0.65, 0.9]; // normalised-height thresholds for levels 1→2→3→4

/** Scale reference: the user's own 95th-percentile active day (at least 1). */
export function scaleFor(stats) {
  return Math.max(1, stats.p95);
}

/** 0 for quiet days; log-scaled against the user's p95, allowed to overshoot to 1.6. */
export function normalisedHeight(count, scale) {
  if (!(count > 0)) return 0;
  return Math.min(1.6, Math.log2(1 + count) / Math.log2(1 + Math.max(1, scale)));
}

export function levelFor(count, scale) {
  if (!(count > 0)) return 0;
  const n = normalisedHeight(count, scale);
  if (n < LEVEL_EDGES[0]) return 1;
  if (n < LEVEL_EDGES[1]) return 2;
  if (n < LEVEL_EDGES[2]) return 3;
  return 4;
}

/** World units per storey, and the extra height of a ground-floor storefront. */
export const FLOOR_H = 0.12;
export const GROUND_EXTRA = 0.05;
export const PARK_H = 0.04;

/** Storeys for a day: 0 for quiet days (a park), about 40 at your p95 day, capped at 60. */
export function floorsFor(count, scale) {
  if (!(count > 0)) return 0;
  return Math.min(60, Math.max(1, Math.round(1 + 39 * normalisedHeight(count, scale) ** 1.35)));
}

/** World-unit height of a lot: a low grass slab for parks, otherwise the building's height. */
export function heightFor(count, scale) {
  const floors = floorsFor(count, scale);
  return floors === 0 ? PARK_H : floors * FLOOR_H + GROUND_EXTRA;
}

/** Top 3 days plus any day ≥ 2.5× p95, capped, returned in date order. */
export function pickLandmarks(days, stats) {
  const ranked = days.filter((d) => d.count > 0)
    .slice().sort((a, b) => b.count - a.count || (a.date < b.date ? -1 : 1));
  const threshold = 2.5 * Math.max(1, stats.p95);
  const chosen = ranked.filter((d, i) => i < 3 || d.count >= threshold).slice(0, MAX_LANDMARKS);
  return chosen.map((d) => d.date).sort();
}

export function activityMix(totals) {
  const sum = MIX_KEYS.reduce((s, k) => s + (totals?.[k] ?? 0), 0);
  const shares = {};
  for (const k of MIX_KEYS) shares[k] = sum ? (totals[k] ?? 0) / sum : 0;
  const dominant = sum ? MIX_KEYS.reduce((a, b) => (shares[b] > shares[a] ? b : a)) : null;
  return { sum, shares, dominant };
}

/** City grid: blocks per row, lot size and street width (world units). */
export const CITY_COLS = 9;
export const LOT = 1;
export const STREET = 1.1;
export const BLOCK_W = 4 * LOT + STREET;
export const BLOCK_D = 2 * LOT + STREET;

/**
 * One city block per week, laid out row by row in a serpentine so that
 * consecutive weeks are always neighbours: the oldest week is at the back left.
 */
export function blockPosition(week, rows) {
  const row = Math.floor(week / CITY_COLS);
  const c = week % CITY_COLS;
  const col = row % 2 === 0 ? c : CITY_COLS - 1 - c;
  return {
    x: (col - (CITY_COLS - 1) / 2) * BLOCK_W,
    z: (row - (rows - 1) / 2) * BLOCK_D,
    row,
    col,
  };
}

/**
 * Lots inside a block: back row Sunday–Wednesday, front row Thursday–Saturday
 * (left to right), and the front-right corner is a small public plaza.
 */
export function lotOffset(slot) {
  const front = slot >= 4 ? 1 : 0;
  const c = front ? slot - 4 : slot;
  return { dx: (c - 1.5) * LOT, dz: (front - 0.5) * LOT };
}

/**
 * Build the full world model from normalised data.
 * Each tile is one lot: it knows its week (block), weekday, level, floors and features.
 */
export function buildWorld(data) {
  const days = data.days;
  const stats = computeStats(days);
  const scale = scaleFor(stats);
  const landmarkSet = new Set(pickLandmarks(days, stats));
  const inRange = (date, s) => s.length > 0 && date >= s.start && date <= s.end;

  const firstDow = days.length ? parseISODate(days[0].date).getUTCDay() : 0;
  const weeks = Math.ceil((days.length + firstDow) / 7);
  const rows = Math.max(1, Math.ceil(weeks / CITY_COLS));
  const blocks = Array.from({ length: rows * CITY_COLS }, (_, w) => ({
    week: w, ...blockPosition(w, rows), total: 0, start: null, isPark: w >= weeks,
  }));

  const tiles = days.map((d, i) => {
    const slot = i + firstDow;
    const week = Math.floor(slot / 7);
    const dow = slot % 7;
    const blk = blocks[week];
    blk.total += d.count;
    blk.start ??= d.date;
    const off = lotOffset(dow);
    return {
      index: i,
      date: d.date,
      count: d.count,
      week,
      dow,
      level: levelFor(d.count, scale),
      floors: floorsFor(d.count, scale),
      height: heightFor(d.count, scale),
      x: blk.x + off.dx,
      y: 0,
      z: blk.z + off.dz,
      landmark: landmarkSet.has(d.date),
      currentStreak: inRange(d.date, stats.currentStreak),
      longestStreak: inRange(d.date, stats.longestStreak),
    };
  });

  return {
    user: data.user,
    isSample: data.isSample,
    range: data.range,
    generatedAt: data.generatedAt,
    totals: data.totals,
    stats,
    scale,
    mix: activityMix(data.totals),
    weeks,
    rows,
    blocks,
    tiles,
    landmarks: tiles.filter((t) => t.landmark),
  };
}
