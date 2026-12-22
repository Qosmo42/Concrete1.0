// Deterministic SAMPLE data. No network, no real person: the same seed and
// `today` always give exactly the same year. Every output is flagged
// isSample: true and renderers label it "SAMPLE DATA".

import { normalize } from './normalize.js';
import { addDays, parseISODate, yearWindow } from '../dates.js';

export const SAMPLE_USER = 'sample-islander';
export const SAMPLE_TODAY = '2026-12-19';

/** Small, well-known 32-bit PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash → 32-bit seed. */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function sampleWorld({ seed = 'isleforge', today = SAMPLE_TODAY } = {}) {
  const rand = mulberry32(hashSeed(String(seed)));
  const { from, to } = yearWindow(today);
  const days = [];

  // Two calm "holiday" stretches and a run of steady days ending today,
  // so the sample shows every feature of the world.
  const restA = 60 + Math.floor(rand() * 40);
  const restB = 200 + Math.floor(rand() * 40);
  const total = Math.round((parseISODate(to) - parseISODate(from)) / 86400000) + 1;
  const streakTail = 9 + Math.floor(rand() * 6);
  const sprintStart = 130 + Math.floor(rand() * 30); // a long mid-year streak
  const sprintLen = 19 + Math.floor(rand() * 6);

  for (let i = 0; i < total; i++) {
    const date = addDays(from, i);
    const dow = parseISODate(date).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const season = 0.75 + 0.5 * Math.sin((i / total) * Math.PI * 2 + 1.2);
    let count = 0;
    const inRest = (i >= restA && i < restA + 9) || (i >= restB && i < restB + 12);
    if (!inRest) {
      const pActive = (weekend ? 0.3 : 0.82) * Math.min(1, season);
      const forced = i >= total - streakTail || (i >= sprintStart && i < sprintStart + sprintLen);
      if (rand() < pActive || forced) {
        count = 1 + Math.floor(rand() * rand() * 11 * season);
      }
      if (rand() < 0.012) count += 18 + Math.floor(rand() * 22); // occasional big day
    }
    days.push({ date, count });
  }

  const sum = days.reduce((s, d) => s + d.count, 0);
  const prs = Math.round(sum * (0.12 + rand() * 0.05));
  const issues = Math.round(sum * (0.05 + rand() * 0.04));
  const reviews = Math.round(sum * (0.08 + rand() * 0.05));
  const totals = { commits: Math.max(0, sum - prs - issues - reviews), pullRequests: prs, issues, reviews };

  return normalize({
    user: SAMPLE_USER,
    isSample: true,
    from,
    to,
    days,
    totals,
    generatedAt: `${today}T00:00:00.000Z`,
  });
}
