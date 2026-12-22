import { ExamRoom, GradedQuestionReview, LearningProgress, Question, SanitizedQuestion, TopicStat } from '../types';

/** Deterministic or Math.random Fisher-Yates shuffle returning a new array */
export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Generate a clean uppercase room code free of ambiguous characters */
export function generateRoomCode(prefix = 'TIN12'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${suffix}`.replace(/[^A-Z0-9-]/g, '').slice(0, 12);
}

/** Check if an exam room is open and within its valid start/end window */
export function validateRoomAvailability(
  room: Pick<ExamRoom, 'status' | 'startTime' | 'endTime'>,
  nowMs: number = Date.now(),
): { ok: true } | { ok: false; reason: string; code: 'CLOSED' | 'NOT_STARTED' | 'EXPIRED' } {
  if (room.status !== 'open') {
    return { ok: false, reason: 'Phòng thi này đã được giáo viên đóng.', code: 'CLOSED' };
  }
  const startMs = Date.parse(room.startTime);
  const endMs = Date.parse(room.endTime);
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return { ok: false, reason: 'Phòng thi chưa tới giờ mở cửa.', code: 'NOT_STARTED' };
  }
  if (Number.isFinite(endMs) && nowMs > endMs) {
    return { ok: false, reason: 'Phòng thi đã hết hạn tham gia.', code: 'EXPIRED' };
  }
  return { ok: true };
}

/** Strip answer keys and explanations before sending exam questions to a student */
export function sanitizeQuestionForExam(
  q: Question,
  optionOrder: number[] = [0, 1, 2, 3],
): SanitizedQuestion {
  const reorderedOptions: [string, string, string, string] = [
    q.options[optionOrder[0]],
    q.options[optionOrder[1]],
    q.options[optionOrder[2]],
    q.options[optionOrder[3]],
  ];
  return {
    id: q.id,
    topic: q.topic,
    difficulty: q.difficulty,
    prompt: q.prompt,
    ...(q.codeSnippet ? { codeSnippet: q.codeSnippet } : {}),
    options: reorderedOptions,
  };
}

/** Grade an exam attempt against original questions and per-question option permutations */
export function gradeAttempt(
  questions: Question[],
  optionOrders: Record<string, number[]>,
  selectedDisplayAnswers: Record<string, number>,
): {
  correctCount: number;
  totalQuestions: number;
  score: number;
  percentage: number;
  review: GradedQuestionReview[];
} {
  const totalQuestions = questions.length;
  let correctCount = 0;

  const review: GradedQuestionReview[] = questions.map((q) => {
    const order = optionOrders[q.id] || [0, 1, 2, 3];
    const displayOptions: [string, string, string, string] = [
      q.options[order[0]],
      q.options[order[1]],
      q.options[order[2]],
      q.options[order[3]],
    ];
    const selectedDisplayIdx =
      typeof selectedDisplayAnswers[q.id] === 'number' ? selectedDisplayAnswers[q.id] : -1;
    const correctDisplayIdx = order.indexOf(q.correctIndex);
    const isCorrect = selectedDisplayIdx >= 0 && selectedDisplayIdx === correctDisplayIdx;
    if (isCorrect) correctCount += 1;

    return {
      questionId: q.id,
      prompt: q.prompt,
      ...(q.codeSnippet ? { codeSnippet: q.codeSnippet } : {}),
      options: displayOptions,
      selectedIndex: selectedDisplayIdx,
      correctIndex: correctDisplayIdx,
      isCorrect,
      explanation: q.explanation,
      topic: q.topic,
    };
  });

  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) / 10 : 0;
  const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return { correctCount, totalQuestions, score, percentage, review };
}

/** Extract room code from either raw code text or QR URL (?room=CODE) */
export function extractRoomCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const fromQuery = parsed.searchParams.get('room');
      if (fromQuery) {
        return fromQuery.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
      }
    }
  } catch {
    // Fall through to plain code handling
  }
  return trimmed
    .replace(/^ROOM:/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
}

/** Format seconds into MM:SS or HH:MM:SS */
export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/** Calculate updated daily streak given previous streak and lastActiveDate (YYYY-MM-DD) */
export function calculateNextStreak(
  currentStreak: number,
  lastActiveDate: string | undefined,
  todayIsoDate: string = new Date().toISOString().slice(0, 10),
): number {
  if (!lastActiveDate) return 1;
  if (lastActiveDate === todayIsoDate) return Math.max(1, currentStreak);
  const prevMs = Date.parse(`${lastActiveDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIsoDate}T00:00:00Z`);
  const diffDays = Math.round((todayMs - prevMs) / (24 * 60 * 60 * 1000));
  if (diffDays === 1) return Math.max(1, currentStreak) + 1;
  return 1;
}

/** Calculate user level and progress toward next level from XP */
export function calculateLevelFromXp(xp: number): { level: number; currentXp: number; nextLevelXp: number; percent: number } {
  const safeXp = Math.max(0, xp);
  const step = 150;
  const level = Math.floor(safeXp / step) + 1;
  const currentXp = safeXp % step;
  const percent = Math.min(100, Math.round((currentXp / step) * 100));
  return { level, currentXp, nextLevelXp: step, percent };
}

/** Evaluate which badges should be unlocked based on progress, streak, and exam attempts */
export function computeUnlockedBadgeIds(params: {
  completedStages: number[];
  stageScores: Record<string, number>;
  streak: number;
  submittedExamsCount: number;
}): string[] {
  const ids: string[] = [];
  if (params.completedStages.length >= 1) ids.push('first_step');
  if (params.streak >= 3) ids.push('streak_3');
  if (Object.values(params.stageScores).some((score) => score >= 100)) ids.push('sharp_mind');
  if (params.completedStages.includes(5) && params.completedStages.includes(6)) ids.push('web_builder');
  if (params.completedStages.length >= 6) ids.push('semester_master');
  if (params.submittedExamsCount >= 1) ids.push('exam_challenger');
  return ids;
}

/** Convert learningProgress.topicStats into chart-ready sorted array */
export function buildTopicStatsArray(progress: LearningProgress | null): TopicStat[] {
  if (!progress || !progress.topicStats) return [];
  return Object.entries(progress.topicStats).map(([topic, val]) => ({
    topic,
    answered: val.answered,
    correct: val.correct,
    accuracy: val.answered > 0 ? Math.round((val.correct / val.answered) * 100) : 0,
  }));
}

/** Check if answer key submissions are still allowed with small network grace window */
export function isAttemptWithinGraceWindow(expiresAtIso: string, nowMs: number = Date.now(), graceMs = 15000): boolean {
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return true;
  return nowMs <= expiresMs + graceMs;
}
