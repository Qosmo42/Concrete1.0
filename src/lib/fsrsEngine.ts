import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type {
  DailyProgress,
  LearningOrder,
  MasteryStage,
  Place,
  StoredCardState,
} from '../types';
import { PLACES } from '../data/places';

const params = generatorParameters({
  request_retention: 0.9,
  enable_fuzz: true,
  enable_short_term: true,
});

const scheduler = fsrs(params);

export function createInitialStoredCard(now = new Date()): StoredCardState {
  return {
    card: createEmptyCard(now),
    lastCorrect: null,
    totalReviews: 0,
    correctReviews: 0,
    lastReviewedAt: null,
  };
}

/**
 * Computes the next FSRS card state for a given answer.
 * - Correct answer -> Rating.Good (3) (or Rating.Hard / Easy when user taps)
 * - Wrong answer -> Rating.Again (1)
 */
export function scheduleReview(
  existing: StoredCardState | undefined,
  correct: boolean,
  now = new Date(),
  overrideGrade?: Grade
): { updated: StoredCardState; grade: Grade; nextDue: Date; intervalLabel: string } {
  const base = existing ?? createInitialStoredCard(now);
  const grade: Grade = overrideGrade ?? (correct ? Rating.Good : Rating.Again);

  // Clone and ensure Date objects are valid Date instances
  const currentCard: Card = {
    ...base.card,
    due: new Date(base.card.due),
    last_review: base.card.last_review ? new Date(base.card.last_review) : undefined,
  };

  const result = scheduler.repeat(currentCard, now);
  const nextCard = result[grade].card;
  const nextDue = new Date(nextCard.due);

  const updated: StoredCardState = {
    card: nextCard,
    lastCorrect: correct,
    totalReviews: base.totalReviews + 1,
    correctReviews: base.correctReviews + (correct ? 1 : 0),
    lastReviewedAt: now.toISOString(),
  };

  return {
    updated,
    grade,
    nextDue,
    intervalLabel: formatDuration(nextDue.getTime() - now.getTime()),
  };
}

/**
 * Maps a place's stored FSRS card state into one of the 6 mastery stages:
 * - Not yet seen (unseen)
 * - Incorrect on previous review (incorrect)
 * - Fragile (stability < 4 days or Learning/Relearning)
 * - Sticking (stability >= 4 && < 14 days)
 * - Strong (stability >= 14 && < 45 days)
 * - Mastered (stability >= 45 days)
 */
export function getMasteryStage(state: StoredCardState | undefined): MasteryStage {
  if (!state || state.totalReviews === 0) {
    return 'unseen';
  }
  if (state.lastCorrect === false) {
    return 'incorrect';
  }
  const { card } = state;
  if (card.state === State.New || card.state === State.Learning || card.state === State.Relearning) {
    return 'fragile';
  }
  const stability = card.stability ?? 0;
  if (stability >= 45) return 'mastered';
  if (stability >= 14) return 'strong';
  if (stability >= 4) return 'sticking';
  return 'fragile';
}

export const MASTERY_STAGE_META: Record<
  MasteryStage,
  { label: string; shortLabel: string; description: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  unseen: {
    label: 'Not yet seen',
    shortLabel: 'Unseen',
    description: 'Haven’t been introduced yet',
    color: '#cbd5e1',
    bgClass: 'bg-slate-200',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-300',
  },
  incorrect: {
    label: 'Incorrect on previous review',
    shortLabel: 'Missed',
    description: 'Missed on your last attempt — scheduled soon',
    color: '#ef4444',
    bgClass: 'bg-red-500',
    textClass: 'text-red-700',
    borderClass: 'border-red-300',
  },
  fragile: {
    label: 'Fragile',
    shortLabel: 'Fragile',
    description: 'Early memory (stability < 4 days)',
    color: '#f59e0b',
    bgClass: 'bg-amber-400',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-300',
  },
  sticking: {
    label: 'Sticking',
    shortLabel: 'Sticking',
    description: 'Taking hold (stability 4–13 days)',
    color: '#38bdf8',
    bgClass: 'bg-sky-400',
    textClass: 'text-sky-800',
    borderClass: 'border-sky-300',
  },
  strong: {
    label: 'Strong',
    shortLabel: 'Strong',
    description: 'Solid recall (stability 14–44 days)',
    color: '#10b981',
    bgClass: 'bg-emerald-500',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-300',
  },
  mastered: {
    label: 'Mastered',
    shortLabel: 'Mastered',
    description: 'Long-term memory (stability 45+ days)',
    color: '#047857',
    bgClass: 'bg-emerald-700',
    textClass: 'text-emerald-900',
    borderClass: 'border-emerald-400',
  },
};

export const STAGE_ORDER: MasteryStage[] = [
  'mastered',
  'strong',
  'sticking',
  'fragile',
  'incorrect',
  'unseen',
];

export function computeMasteryBreakdown(cards: Record<string, StoredCardState>): {
  counts: Record<MasteryStage, number>;
  seenCount: number;
  progressPercent: number;
  total: number;
} {
  const counts: Record<MasteryStage, number> = {
    unseen: 0,
    incorrect: 0,
    fragile: 0,
    sticking: 0,
    strong: 0,
    mastered: 0,
  };

  let weightedScore = 0;
  for (const place of PLACES) {
    const stage = getMasteryStage(cards[place.id]);
    counts[stage] += 1;
    switch (stage) {
      case 'mastered':
        weightedScore += 1.0;
        break;
      case 'strong':
        weightedScore += 0.8;
        break;
      case 'sticking':
        weightedScore += 0.55;
        break;
      case 'fragile':
        weightedScore += 0.25;
        break;
      case 'incorrect':
        weightedScore += 0.1;
        break;
      case 'unseen':
        break;
    }
  }

  const total = PLACES.length;
  const seenCount = total - counts.unseen;
  const progressPercent = Math.round((weightedScore / total) * 1000) / 10;

  return { counts, seenCount, progressPercent, total };
}

export function sortPlacesByOrder(order: LearningOrder): Place[] {
  return [...PLACES].sort((a, b) =>
    order === 'population' ? b.population - a.population : b.areaKm2 - a.areaKm2
  );
}

export interface DailyQueueStatus {
  dueReviews: Place[];
  newAvailableToday: Place[];
  /** Total remaining items to do right now (due reviews + remaining new slots today) */
  remainingCount: number;
  /** Next place to present (either due review or new place), or null when done */
  nextPlace: Place | null;
  /** Whether nextPlace is a brand-new place or a review */
  nextIsNew: boolean;
  /** Earliest future due date across all reviewed cards, if any */
  nextScheduledDue: Date | null;
  /** Remaining daily new goal slots */
  newSlotsRemaining: number;
}

export function buildDailyQueue(
  cards: Record<string, StoredCardState>,
  daily: DailyProgress,
  dailyNewGoal: number,
  learningOrder: LearningOrder,
  now = new Date()
): DailyQueueStatus {
  const nowMs = now.getTime();

  // 1. Collect all previously-seen cards that are currently due
  const dueWithTime: { place: Place; dueMs: number }[] = [];
  let earliestFutureMs: number | null = null;

  for (const place of PLACES) {
    const state = cards[place.id];
    if (!state || state.totalReviews === 0) continue;

    const dueMs = new Date(state.card.due).getTime();
    if (dueMs <= nowMs) {
      dueWithTime.push({ place, dueMs });
    } else if (earliestFutureMs === null || dueMs < earliestFutureMs) {
      earliestFutureMs = dueMs;
    }
  }

  // Sort due reviews: most overdue first
  dueWithTime.sort((a, b) => a.dueMs - b.dueMs);
  const dueReviews = dueWithTime.map((d) => d.place);

  // 2. Collect unseen places up to remaining daily new goal
  const introducedTodayCount = daily.newIntroducedIds.length;
  const newSlotsRemaining = Math.max(0, dailyNewGoal - introducedTodayCount);

  const ordered = sortPlacesByOrder(learningOrder);
  const newAvailableToday: Place[] = [];

  if (newSlotsRemaining > 0) {
    for (const place of ordered) {
      const state = cards[place.id];
      if (!state || state.totalReviews === 0) {
        newAvailableToday.push(place);
        if (newAvailableToday.length >= newSlotsRemaining) break;
      }
    }
  }

  // Prioritize due reviews first (especially missed/learning cards), then new places
  let nextPlace: Place | null = null;
  let nextIsNew = false;

  if (dueReviews.length > 0) {
    nextPlace = dueReviews[0];
    nextIsNew = false;
  } else if (newAvailableToday.length > 0) {
    nextPlace = newAvailableToday[0];
    nextIsNew = true;
  }

  return {
    dueReviews,
    newAvailableToday,
    remainingCount: dueReviews.length + newAvailableToday.length,
    nextPlace,
    nextIsNew,
    nextScheduledDue: earliestFutureMs !== null ? new Date(earliestFutureMs) : null,
    newSlotsRemaining,
  };
}

/**
 * Generates 4 multiple-choice options for "Name It" mode, including the target
 * and 3 plausible distractors (preferring the provided pool, then same continent / nearby geography).
 */
export function buildMultipleChoiceOptions(target: Place, preferredPool?: Place[]): Place[] {
  const poolCandidates = preferredPool
    ? preferredPool.filter((p) => p.id !== target.id)
    : [];
  const candidates =
    poolCandidates.length >= 3
      ? poolCandidates
      : PLACES.filter((p) => p.id !== target.id);

  // Score candidates by geographic proximity + same continent bonus + category match
  const scored = candidates.map((p) => {
    const dLon = Math.min(Math.abs(p.coords[0] - target.coords[0]), 360 - Math.abs(p.coords[0] - target.coords[0]));
    const dLat = Math.abs(p.coords[1] - target.coords[1]);
    const dist = Math.hypot(dLon, dLat);
    const continentBonus = p.continent === target.continent ? -28 : 0;
    const categoryBonus = p.category === target.category ? -10 : 0;
    const jitter = Math.random() * 24;
    return { place: p, score: dist + continentBonus + categoryBonus + jitter };
  });

  scored.sort((a, b) => a.score - b.score);

  const distractors = scored.slice(0, 3).map((s) => s.place);
  const options = [target, ...distractors];

  // Fisher-Yates shuffle
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}

export function formatDuration(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }
  const days = Math.round(totalHours / 24);
  if (days < 30) {
    return days === 1 ? '1 day' : `${days} days`;
  }
  const months = Math.round(days / 30);
  if (months < 12) {
    return months === 1 ? '1 month' : `${months} months`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return years === '1' ? '1 year' : `${years} years`;
}

export function formatCountdown(target: Date, now: Date): string {
  const diff = Math.max(0, target.getTime() - now.getTime());
  if (diff <= 0) return 'Due now!';
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}
