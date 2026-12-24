import type { SrsState } from '../types';

export const DAY = 86_400_000;

export function newSrs(): SrsState {
  return { ef: 2.5, interval: 0, reps: 0, due: 0, lapses: 0 };
}

/** Rating keys 1–4 → SM-2 quality 0–5. */
export const RATING_TO_Q: Record<1 | 2 | 3 | 4, number> = { 1: 1, 2: 3, 3: 4, 4: 5 };
export const RATING_LABELS: Record<1 | 2 | 3 | 4, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/**
 * SM-2 (SuperMemo 2) scheduling. Intervals are in days; "Again" re-queues in ~1 minute.
 * Intervals are capped so everything resurfaces before test day.
 */
export function review(prev: SrsState | undefined, rating: 1 | 2 | 3 | 4, now = Date.now(), capDays = 10): SrsState {
  const s = { ...(prev ?? newSrs()) };
  const q = RATING_TO_Q[rating];
  if (q < 3) {
    s.reps = 0;
    s.interval = 0;
    s.lapses += 1;
    s.due = now + 60_000;
  } else {
    s.reps += 1;
    if (s.reps === 1) s.interval = 1;
    else if (s.reps === 2) s.interval = rating === 4 ? 4 : 3;
    else s.interval = Math.round(s.interval * s.ef);
    if (rating === 2) s.interval = Math.max(1, Math.round(s.interval * 0.6));
    s.interval = Math.min(s.interval, capDays);
    s.due = now + s.interval * DAY;
  }
  s.ef = Math.max(1.3, s.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  s.last = now;
  s.lastQ = q;
  return s;
}

/** 0 = unseen/failing … 1 = mastered. */
export function masteryScore(s: SrsState | undefined): number {
  if (!s || !s.last) return 0;
  if ((s.lastQ ?? 0) < 3) return 0.15;
  if (s.reps >= 3 || s.interval >= 6) return 1;
  if (s.reps === 2) return 0.75;
  return 0.5;
}

export function isDue(s: SrsState | undefined, now = Date.now()): boolean {
  return !s || !s.last || s.due <= now;
}
