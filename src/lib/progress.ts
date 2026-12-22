import { useCallback, useState } from 'react';

export interface QuizRecord {
  bestCorrect: number;
  total: number;
  attempts: number;
  lastAttemptAt: string;
}

export interface StudyProgress {
  readChapters: string[];
  quizScores: Record<string, QuizRecord>;
}

const STORAGE_KEY = 'db-study-progress-v1';

const EMPTY_PROGRESS: StudyProgress = {
  readChapters: [],
  quizScores: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseQuizRecord(value: unknown): QuizRecord | null {
  if (!isRecord(value)) return null;
  const { bestCorrect, total, attempts, lastAttemptAt } = value;
  if (
    typeof bestCorrect !== 'number' ||
    typeof total !== 'number' ||
    typeof attempts !== 'number' ||
    typeof lastAttemptAt !== 'string'
  ) {
    return null;
  }
  return { bestCorrect, total, attempts, lastAttemptAt };
}

export function loadProgress(): StudyProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return EMPTY_PROGRESS;

    const readChapters = Array.isArray(parsed.readChapters)
      ? parsed.readChapters.filter((x): x is string => typeof x === 'string')
      : [];

    const quizScores: Record<string, QuizRecord> = {};
    if (isRecord(parsed.quizScores)) {
      for (const [key, val] of Object.entries(parsed.quizScores)) {
        const rec = parseQuizRecord(val);
        if (rec) quizScores[key] = rec;
      }
    }

    return { readChapters, quizScores };
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveProgress(progress: StudyProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

export function useProgress(): {
  progress: StudyProgress;
  markChapterRead: (chapterId: string) => void;
  toggleChapterRead: (chapterId: string) => void;
  recordQuizScore: (quizKey: string, correct: number, total: number) => void;
  resetProgress: () => void;
} {
  const [progress, setProgress] = useState<StudyProgress>(loadProgress);

  const update = useCallback((updater: (prev: StudyProgress) => StudyProgress) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  const markChapterRead = useCallback(
    (chapterId: string) => {
      update((prev) =>
        prev.readChapters.includes(chapterId)
          ? prev
          : { ...prev, readChapters: [...prev.readChapters, chapterId] },
      );
    },
    [update],
  );

  const toggleChapterRead = useCallback(
    (chapterId: string) => {
      update((prev) => {
        const exists = prev.readChapters.includes(chapterId);
        return {
          ...prev,
          readChapters: exists
            ? prev.readChapters.filter((id) => id !== chapterId)
            : [...prev.readChapters, chapterId],
        };
      });
    },
    [update],
  );

  const recordQuizScore = useCallback(
    (quizKey: string, correct: number, total: number) => {
      update((prev) => {
        const prior = prev.quizScores[quizKey];
        const nextRecord: QuizRecord = {
          bestCorrect: prior ? Math.max(prior.bestCorrect, correct) : correct,
          total,
          attempts: (prior?.attempts ?? 0) + 1,
          lastAttemptAt: new Date().toISOString(),
        };
        return {
          ...prev,
          quizScores: { ...prev.quizScores, [quizKey]: nextRecord },
        };
      });
    },
    [update],
  );

  const resetProgress = useCallback(() => {
    update(() => EMPTY_PROGRESS);
  }, [update]);

  return {
    progress,
    markChapterRead,
    toggleChapterRead,
    recordQuizScore,
    resetProgress,
  };
}
