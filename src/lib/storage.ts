import type { Card } from 'ts-fsrs';
import type {
  AppStorageData,
  DailyProgress,
  StoredCardState,
  UserSettings,
} from '../types';
import { PLACE_BY_ID } from '../data/places';

const STORAGE_KEY = 'atlas-recall-data-v1';
const CURRENT_VERSION = 1;

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DEFAULT_SETTINGS: UserSettings = {
  dailyNewGoal: 5,
  learningOrder: 'population',
  defaultQuizMode: 'read-and-tap',
  showMicrostateDots: true,
};

export function createDefaultDaily(dateKey = getTodayKey()): DailyProgress {
  return {
    dateKey,
    newIntroducedIds: [],
    reviewsCompleted: 0,
    correctCompleted: 0,
  };
}

export function createEmptyStorage(): AppStorageData {
  return {
    version: CURRENT_VERSION,
    cards: {},
    reviewHistory: [],
    settings: { ...DEFAULT_SETTINGS },
    daily: createDefaultDaily(),
  };
}

function hydrateCard(rawCard: Record<string, unknown>): Card {
  return {
    ...(rawCard as unknown as Card),
    due: new Date((rawCard.due as string | number | Date) ?? Date.now()),
    last_review: rawCard.last_review
      ? new Date(rawCard.last_review as string | number | Date)
      : undefined,
  };
}

export function hydrateStorage(raw: unknown): AppStorageData {
  if (!raw || typeof raw !== 'object') {
    return createEmptyStorage();
  }
  const data = raw as Partial<AppStorageData>;
  const todayKey = getTodayKey();

  const cards: Record<string, StoredCardState> = {};
  if (data.cards && typeof data.cards === 'object') {
    for (const [id, entry] of Object.entries(data.cards)) {
      if (!PLACE_BY_ID[id] || !entry || typeof entry !== 'object' || !entry.card) {
        continue;
      }
      cards[id] = {
        card: hydrateCard(entry.card as unknown as Record<string, unknown>),
        lastCorrect: typeof entry.lastCorrect === 'boolean' ? entry.lastCorrect : null,
        totalReviews: Number.isFinite(entry.totalReviews) ? entry.totalReviews : 0,
        correctReviews: Number.isFinite(entry.correctReviews) ? entry.correctReviews : 0,
        lastReviewedAt: typeof entry.lastReviewedAt === 'string' ? entry.lastReviewedAt : null,
      };
    }
  }

  const rawSettings = data.settings ?? ({} as Partial<UserSettings>);
  const settings: UserSettings = {
    dailyNewGoal:
      typeof rawSettings.dailyNewGoal === 'number' && rawSettings.dailyNewGoal >= 0 && rawSettings.dailyNewGoal <= 247
        ? Math.floor(rawSettings.dailyNewGoal)
        : DEFAULT_SETTINGS.dailyNewGoal,
    learningOrder:
      rawSettings.learningOrder === 'area' ? 'area' : 'population',
    defaultQuizMode:
      rawSettings.defaultQuizMode === 'name-it' ? 'name-it' : 'read-and-tap',
    showMicrostateDots:
      typeof rawSettings.showMicrostateDots === 'boolean'
        ? rawSettings.showMicrostateDots
        : true,
  };

  const rawDaily = data.daily;
  const daily: DailyProgress =
    rawDaily && rawDaily.dateKey === todayKey
      ? {
          dateKey: todayKey,
          newIntroducedIds: Array.isArray(rawDaily.newIntroducedIds)
            ? rawDaily.newIntroducedIds.filter((id) => typeof id === 'string' && PLACE_BY_ID[id])
            : [],
          reviewsCompleted: Number.isFinite(rawDaily.reviewsCompleted) ? rawDaily.reviewsCompleted : 0,
          correctCompleted: Number.isFinite(rawDaily.correctCompleted) ? rawDaily.correctCompleted : 0,
        }
      : createDefaultDaily(todayKey);

  const reviewHistory = Array.isArray(data.reviewHistory)
    ? data.reviewHistory.slice(-5000)
    : [];

  return {
    version: CURRENT_VERSION,
    cards,
    reviewHistory,
    settings,
    daily,
  };
}

export function loadStorage(): AppStorageData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStorage();
    return hydrateStorage(JSON.parse(raw));
  } catch {
    return createEmptyStorage();
  }
}

export function saveStorage(data: AppStorageData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('Could not persist Atlas Recall progress to localStorage:', err);
  }
}

export function exportProgressJson(data: AppStorageData): string {
  return JSON.stringify(
    {
      app: 'atlas-recall',
      exportedAt: new Date().toISOString(),
      ...data,
    },
    null,
    2
  );
}

export function parseImportedJson(jsonText: string): { ok: true; data: AppStorageData } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'File does not contain a valid JSON object.' };
    }
    if (!('cards' in parsed) || typeof parsed.cards !== 'object') {
      return { ok: false, error: 'Missing "cards" progress data in JSON file.' };
    }
    const hydrated = hydrateStorage(parsed);
    return { ok: true, data: hydrated };
  } catch {
    return { ok: false, error: 'Invalid JSON format. Please select a valid Atlas Recall export file.' };
  }
}
