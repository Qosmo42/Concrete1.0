import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_EXAMS, DEFAULT_QUESTIONS, DEFAULT_ROOMS } from '../src/data/questions';
import {
  Exam,
  ExamAttempt,
  ExamRoom,
  GradedQuestionReview,
  Question,
  RoomAnalyticsSummary,
  RoomParticipant,
  SanitizedQuestion,
} from '../src/types';
import {
  extractRoomCodeFromInput,
  generateRoomCode,
  gradeAttempt,
  isAttemptWithinGraceWindow,
  sanitizeQuestionForExam,
  shuffleArray,
  validateRoomAvailability,
} from '../src/utils/examLogic';

interface StoredAttempt extends ExamAttempt {
  questionOrder: string[];
  optionOrders: Record<string, number[]>;
  rawAnswers: Record<string, number>;
  rawFlaggedIds: string[];
  gradedReview?: GradedQuestionReview[];
}

interface EngineStateSnapshot {
  questions: Question[];
  exams: Exam[];
  rooms: ExamRoom[];
  attempts: StoredAttempt[];
  participants: RoomParticipant[];
}

export class ExamEngineError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class ExamEngine {
  private questions = new Map<string, Question>();
  private exams = new Map<string, Exam>();
  private rooms = new Map<string, ExamRoom>();
  private attempts = new Map<string, StoredAttempt>();
  private participants = new Map<string, RoomParticipant>();
  private persistPath: string | null;

  constructor(persistPath: string | null = null) {
    this.persistPath = persistPath;
    this.seedDefaults();
    if (this.persistPath) {
      this.loadFromDisk();
    }
  }

  private seedDefaults(): void {
    for (const q of DEFAULT_QUESTIONS) this.questions.set(q.id, structuredClone(q));
    for (const e of DEFAULT_EXAMS) this.exams.set(e.id, structuredClone(e));
    for (const r of DEFAULT_ROOMS) this.rooms.set(r.id, structuredClone(r));
  }

  private loadFromDisk(): void {
    if (!this.persistPath || !fs.existsSync(this.persistPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf-8')) as Partial<EngineStateSnapshot>;
      if (Array.isArray(raw.questions)) {
        for (const q of raw.questions) this.questions.set(q.id, q);
      }
      if (Array.isArray(raw.exams)) {
        for (const e of raw.exams) this.exams.set(e.id, e);
      }
      if (Array.isArray(raw.rooms)) {
        for (const r of raw.rooms) this.rooms.set(r.id, r);
      }
      if (Array.isArray(raw.attempts)) {
        for (const a of raw.attempts) this.attempts.set(a.id, a);
      }
      if (Array.isArray(raw.participants)) {
        for (const p of raw.participants) this.participants.set(`${p.roomId}_${p.userId}`, p);
      }
    } catch {
      // Keep seeded defaults if snapshot file is unreadable
    }
  }

  private saveToDisk(): void {
    if (!this.persistPath) return;
    try {
      const dir = path.dirname(this.persistPath);
      fs.mkdirSync(dir, { recursive: true });
      const snapshot: EngineStateSnapshot = {
        questions: Array.from(this.questions.values()),
        exams: Array.from(this.exams.values()),
        rooms: Array.from(this.rooms.values()),
        attempts: Array.from(this.attempts.values()),
        participants: Array.from(this.participants.values()),
      };
      fs.writeFileSync(this.persistPath, JSON.stringify(snapshot), 'utf-8');
    } catch {
      // Do not crash request flow on ephemeral filesystem write issues
    }
  }

  // ---- Questions (Teacher full access / Practice read) ----
  listPracticeQuestions(): Question[] {
    return Array.from(this.questions.values()).filter((q) => q.scope === 'practice');
  }

  listAllQuestions(): Question[] {
    return Array.from(this.questions.values());
  }

  upsertQuestion(q: Question): Question {
    const clean: Question = {
      ...q,
      updatedAt: new Date().toISOString(),
      createdAt: q.createdAt || new Date().toISOString(),
    };
    this.questions.set(clean.id, clean);
    this.saveToDisk();
    return clean;
  }

  deleteQuestion(id: string): boolean {
    const deleted = this.questions.delete(id);
    if (deleted) this.saveToDisk();
    return deleted;
  }

  // ---- Exams ----
  listExams(): Exam[] {
    return Array.from(this.exams.values()).sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
    );
  }

  upsertExam(exam: Exam): Exam {
    const clean: Exam = {
      ...exam,
      updatedAt: new Date().toISOString(),
      createdAt: exam.createdAt || new Date().toISOString(),
    };
    this.exams.set(clean.id, clean);
    this.saveToDisk();
    return clean;
  }

  duplicateExam(examId: string, teacherId: string): Exam {
    const source = this.exams.get(examId);
    if (!source) {
      throw new ExamEngineError('Không tìm thấy đề thi cần nhân bản.', 404, 'EXAM_NOT_FOUND');
    }
    const now = new Date().toISOString();
    const copy: Exam = {
      ...structuredClone(source),
      id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title} (Bản sao)`,
      teacherId,
      createdAt: now,
      updatedAt: now,
    };
    this.exams.set(copy.id, copy);
    this.saveToDisk();
    return copy;
  }

  deleteExam(examId: string): boolean {
    const deleted = this.exams.delete(examId);
    if (deleted) this.saveToDisk();
    return deleted;
  }

  // ---- Rooms ----
  listRooms(): ExamRoom[] {
    return Array.from(this.rooms.values()).sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
    );
  }

  findRoomByCodeOrId(codeOrId: string): ExamRoom | undefined {
    const byId = this.rooms.get(codeOrId);
    if (byId) return byId;
    const normalized = extractRoomCodeFromInput(codeOrId);
    if (!normalized) return undefined;
    for (const room of this.rooms.values()) {
      if (room.code.toUpperCase() === normalized) return room;
    }
    return undefined;
  }

  createRoom(input: {
    examId: string;
    code?: string;
    teacherId: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    maxAttempts: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showResultMode: ExamRoom['showResultMode'];
    examSnapshot?: Exam;
    questionSnapshots?: Question[];
  }): ExamRoom {
    if (Array.isArray(input.questionSnapshots)) {
      for (const q of input.questionSnapshots) {
        if (!this.questions.has(q.id)) {
          this.questions.set(q.id, q);
        }
      }
    }
    if (input.examSnapshot) {
      this.exams.set(input.examSnapshot.id, input.examSnapshot);
    }

    const exam = this.exams.get(input.examId);
    if (!exam) {
      throw new ExamEngineError('Đề thi không tồn tại.', 404, 'EXAM_NOT_FOUND');
    }

    const validQuestions = exam.questionIds.filter((id) => this.questions.has(id));
    if (validQuestions.length === 0) {
      throw new ExamEngineError('Đề thi chưa có câu hỏi hợp lệ.', 400, 'EMPTY_EXAM');
    }

    let code = input.code ? extractRoomCodeFromInput(input.code) : generateRoomCode('TIN12');
    if (!code || code.length < 4) {
      throw new ExamEngineError('Mã phòng thi cần tối thiểu 4 ký tự chữ hoa hoặc số.', 400, 'INVALID_CODE');
    }

    // Ensure uniqueness
    const existing = this.findRoomByCodeOrId(code);
    if (existing) {
      throw new ExamEngineError(`Mã phòng "${code}" đã tồn tại. Vui lòng chọn mã khác.`, 409, 'DUPLICATE_CODE');
    }

    const startMs = Date.parse(input.startTime);
    const endMs = Date.parse(input.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      throw new ExamEngineError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_WINDOW');
    }

    const now = new Date().toISOString();
    const room: ExamRoom = {
      id: `room_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      examId: exam.id,
      examTitle: exam.title,
      teacherId: input.teacherId,
      status: 'open',
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationMinutes: input.durationMinutes,
      maxAttempts: input.maxAttempts,
      shuffleQuestions: input.shuffleQuestions,
      shuffleOptions: input.shuffleOptions,
      showResultMode: input.showResultMode,
      questionCount: validQuestions.length,
      createdAt: now,
      updatedAt: now,
    };
    this.rooms.set(room.id, room);
    this.saveToDisk();
    return room;
  }

  setRoomStatus(roomId: string, status: 'open' | 'closed'): ExamRoom {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new ExamEngineError('Không tìm thấy phòng thi.', 404, 'ROOM_NOT_FOUND');
    }
    room.status = status;
    room.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return room;
  }

  // ---- Student Exam Lifecycle ----
  private formatAttemptForStudent(attempt: StoredAttempt): ExamAttempt {
    const room = this.rooms.get(attempt.roomId);
    const showMode = room?.showResultMode ?? attempt.showResultMode ?? 'score_and_review';

    const questions: SanitizedQuestion[] = attempt.questionOrder
      .map((qid) => {
        const q = this.questions.get(qid);
        if (!q) return null;
        return sanitizeQuestionForExam(q, attempt.optionOrders[qid] || [0, 1, 2, 3]);
      })
      .filter((item): item is SanitizedQuestion => item !== null);

    const base: ExamAttempt = {
      id: attempt.id,
      roomId: attempt.roomId,
      roomCode: attempt.roomCode,
      examId: attempt.examId,
      examTitle: attempt.examTitle,
      userId: attempt.userId,
      studentName: attempt.studentName,
      className: attempt.className,
      status: attempt.status,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      score: attempt.status === 'submitted' && showMode !== 'hidden' ? attempt.score : 0,
      correctCount: attempt.status === 'submitted' && showMode !== 'hidden' ? attempt.correctCount : 0,
      totalQuestions: attempt.totalQuestions,
      timeSpentSeconds: attempt.timeSpentSeconds,
      showResultMode: showMode,
      updatedAt: attempt.updatedAt,
    };

    if (attempt.status === 'in_progress') {
      base.questions = questions;
      base.answers = { ...attempt.rawAnswers };
      base.flaggedIds = [...attempt.rawFlaggedIds];
    } else if (attempt.status === 'submitted' && showMode === 'score_and_review') {
      base.review = attempt.gradedReview;
    }
    return base;
  }

  startOrResumeAttempt(params: {
    roomCodeOrId: string;
    userId: string;
    studentName: string;
    className?: string;
    nowMs?: number;
    rng?: () => number;
  }): { attempt: ExamAttempt; resumed: boolean; serverNowMs: number } {
    const nowMs = params.nowMs ?? Date.now();
    const room = this.findRoomByCodeOrId(params.roomCodeOrId);
    if (!room) {
      throw new ExamEngineError('Mã phòng thi không tồn tại hoặc đã bị xóa.', 404, 'ROOM_NOT_FOUND');
    }

    const availability = validateRoomAvailability(room, nowMs);
    if (!availability.ok) {
      throw new ExamEngineError(availability.reason, 403, availability.code);
    }

    const exam = this.exams.get(room.examId);
    if (!exam) {
      throw new ExamEngineError('Không tìm thấy đề thi của phòng này.', 404, 'EXAM_NOT_FOUND');
    }

    const userAttempts = Array.from(this.attempts.values()).filter(
      (a) => a.roomId === room.id && a.userId === params.userId,
    );

    // Check active attempt first (page refresh recovery!)
    const active = userAttempts.find((a) => a.status === 'in_progress');
    if (active) {
      const expiresMs = Date.parse(active.expiresAt);
      if (nowMs > expiresMs) {
        // Automatically finalize expired attempt before starting or returning
        this.submitAttempt({
          attemptId: active.id,
          userId: params.userId,
          nowMs,
          isAutoSubmit: true,
        });
      } else {
        return {
          attempt: this.formatAttemptForStudent(active),
          resumed: true,
          serverNowMs: nowMs,
        };
      }
    }

    const finishedAttempts = userAttempts.filter((a) => a.status !== 'in_progress');
    if (finishedAttempts.length >= room.maxAttempts) {
      throw new ExamEngineError(
        `Bạn đã sử dụng hết ${room.maxAttempts} lượt làm bài cho phòng thi này.`,
        403,
        'MAX_ATTEMPTS_REACHED',
      );
    }

    const baseQuestions = exam.questionIds
      .map((id) => this.questions.get(id))
      .filter((q): q is Question => Boolean(q));

    if (baseQuestions.length === 0) {
      throw new ExamEngineError('Đề thi chưa có câu hỏi nào.', 400, 'EMPTY_EXAM');
    }

    const rng = params.rng ?? Math.random;
    const orderedQuestions = room.shuffleQuestions ? shuffleArray(baseQuestions, rng) : baseQuestions;
    const questionOrder = orderedQuestions.map((q) => q.id);
    const optionOrders: Record<string, number[]> = {};
    for (const q of orderedQuestions) {
      optionOrders[q.id] = room.shuffleOptions ? shuffleArray([0, 1, 2, 3], rng) : [0, 1, 2, 3];
    }

    const startedAt = new Date(nowMs).toISOString();
    const roomEndMs = Date.parse(room.endTime);
    const durationEndMs = nowMs + room.durationMinutes * 60 * 1000;
    const effectiveEndMs = Number.isFinite(roomEndMs) ? Math.min(durationEndMs, roomEndMs) : durationEndMs;
    const expiresAt = new Date(effectiveEndMs).toISOString();

    const attempt: StoredAttempt = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      roomId: room.id,
      roomCode: room.code,
      examId: exam.id,
      examTitle: room.examTitle,
      userId: params.userId,
      studentName: params.studentName,
      className: params.className || '',
      status: 'in_progress',
      attemptNumber: finishedAttempts.length + 1,
      startedAt,
      expiresAt,
      score: 0,
      correctCount: 0,
      totalQuestions: questionOrder.length,
      timeSpentSeconds: 0,
      showResultMode: room.showResultMode,
      questionOrder,
      optionOrders,
      rawAnswers: {},
      rawFlaggedIds: [],
      updatedAt: startedAt,
    };

    this.attempts.set(attempt.id, attempt);

    const pKey = `${room.id}_${params.userId}`;
    const prevPart = this.participants.get(pKey);
    this.participants.set(pKey, {
      roomId: room.id,
      userId: params.userId,
      studentName: params.studentName,
      className: params.className || prevPart?.className || '',
      status: 'in_progress',
      attemptCount: finishedAttempts.length + 1,
      bestScore: prevPart?.bestScore ?? 0,
      latestAttemptId: attempt.id,
      updatedAt: startedAt,
    });

    this.saveToDisk();
    return {
      attempt: this.formatAttemptForStudent(attempt),
      resumed: false,
      serverNowMs: nowMs,
    };
  }

  autosaveAttempt(params: {
    attemptId: string;
    userId: string;
    answers: Record<string, number>;
    flaggedIds: string[];
    nowMs?: number;
  }): { ok: true; savedAt: string; expired: boolean; serverNowMs: number } {
    const nowMs = params.nowMs ?? Date.now();
    const attempt = this.attempts.get(params.attemptId);
    if (!attempt) {
      throw new ExamEngineError('Không tìm thấy lượt làm bài.', 404, 'ATTEMPT_NOT_FOUND');
    }
    if (attempt.userId !== params.userId) {
      throw new ExamEngineError('Bạn không có quyền chỉnh sửa bài thi của người khác.', 403, 'FORBIDDEN');
    }
    if (attempt.status !== 'in_progress') {
      throw new ExamEngineError('Bài thi đã nộp, không thể cập nhật đáp án.', 409, 'ALREADY_SUBMITTED');
    }

    if (!isAttemptWithinGraceWindow(attempt.expiresAt, nowMs, 0)) {
      this.submitAttempt({
        attemptId: attempt.id,
        userId: params.userId,
        answers: params.answers,
        flaggedIds: params.flaggedIds,
        nowMs,
        isAutoSubmit: true,
      });
      return {
        ok: true,
        savedAt: new Date(nowMs).toISOString(),
        expired: true,
        serverNowMs: nowMs,
      };
    }

    // Validate answers only contain known question IDs and values in [-1..3]
    const cleanAnswers: Record<string, number> = {};
    for (const qid of attempt.questionOrder) {
      const val = params.answers[qid];
      if (typeof val === 'number' && Number.isInteger(val) && val >= -1 && val <= 3) {
        cleanAnswers[qid] = val;
      }
    }
    const allowedIds = new Set(attempt.questionOrder);
    const cleanFlags = Array.from(new Set(params.flaggedIds.filter((id) => allowedIds.has(id))));

    attempt.rawAnswers = cleanAnswers;
    attempt.rawFlaggedIds = cleanFlags;
    attempt.timeSpentSeconds = Math.max(0, Math.round((nowMs - Date.parse(attempt.startedAt)) / 1000));
    attempt.updatedAt = new Date(nowMs).toISOString();
    this.saveToDisk();

    return { ok: true, savedAt: attempt.updatedAt, expired: false, serverNowMs: nowMs };
  }

  submitAttempt(params: {
    attemptId: string;
    userId: string;
    answers?: Record<string, number>;
    flaggedIds?: string[];
    nowMs?: number;
    isAutoSubmit?: boolean;
  }): ExamAttempt {
    const nowMs = params.nowMs ?? Date.now();
    const attempt = this.attempts.get(params.attemptId);
    if (!attempt) {
      throw new ExamEngineError('Không tìm thấy lượt làm bài.', 404, 'ATTEMPT_NOT_FOUND');
    }
    if (attempt.userId !== params.userId) {
      throw new ExamEngineError('Bạn không có quyền nộp bài thi của người khác.', 403, 'FORBIDDEN');
    }
    if (attempt.status === 'submitted' || attempt.status === 'expired') {
      throw new ExamEngineError('Bài thi này đã được nộp trước đó.', 409, 'ALREADY_SUBMITTED');
    }

    // Merge final client answers only if within grace window (prevent post-expiry tampering)
    const withinGrace = isAttemptWithinGraceWindow(attempt.expiresAt, nowMs, 15000);
    if (params.answers && (withinGrace || params.isAutoSubmit)) {
      for (const qid of attempt.questionOrder) {
        const val = params.answers[qid];
        if (typeof val === 'number' && Number.isInteger(val) && val >= -1 && val <= 3) {
          attempt.rawAnswers[qid] = val;
        }
      }
    }
    if (params.flaggedIds) {
      const allowedIds = new Set(attempt.questionOrder);
      attempt.rawFlaggedIds = Array.from(new Set(params.flaggedIds.filter((id) => allowedIds.has(id))));
    }

    const orderedQuestions = attempt.questionOrder
      .map((id) => this.questions.get(id))
      .filter((q): q is Question => Boolean(q));

    const graded = gradeAttempt(orderedQuestions, attempt.optionOrders, attempt.rawAnswers);
    const startMs = Date.parse(attempt.startedAt);
    const maxSeconds = Math.max(1, Math.round((Date.parse(attempt.expiresAt) - startMs) / 1000));
    const rawElapsed = Math.max(1, Math.round((nowMs - startMs) / 1000));

    attempt.status = 'submitted';
    attempt.submittedAt = new Date(nowMs).toISOString();
    attempt.timeSpentSeconds = Math.min(rawElapsed, maxSeconds);
    attempt.score = graded.score;
    attempt.correctCount = graded.correctCount;
    attempt.totalQuestions = graded.totalQuestions;
    attempt.gradedReview = graded.review;
    attempt.updatedAt = attempt.submittedAt;

    const pKey = `${attempt.roomId}_${attempt.userId}`;
    const prevPart = this.participants.get(pKey);
    this.participants.set(pKey, {
      roomId: attempt.roomId,
      userId: attempt.userId,
      studentName: attempt.studentName,
      className: attempt.className || prevPart?.className || '',
      status: 'submitted',
      attemptCount: Math.max(prevPart?.attemptCount ?? 1, attempt.attemptNumber),
      bestScore: Math.max(prevPart?.bestScore ?? 0, attempt.score),
      latestAttemptId: attempt.id,
      updatedAt: attempt.submittedAt,
    });

    this.saveToDisk();
    return this.formatAttemptForStudent(attempt);
  }

  getAttemptForStudent(attemptId: string, userId: string): ExamAttempt {
    const attempt = this.attempts.get(attemptId);
    if (!attempt) {
      throw new ExamEngineError('Không tìm thấy lượt làm bài.', 404, 'ATTEMPT_NOT_FOUND');
    }
    if (attempt.userId !== userId) {
      throw new ExamEngineError('Bạn không có quyền xem bài thi của người khác.', 403, 'FORBIDDEN');
    }
    return this.formatAttemptForStudent(attempt);
  }

  listStudentAttempts(userId: string): ExamAttempt[] {
    return Array.from(this.attempts.values())
      .filter((a) => a.userId === userId)
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .map((a) => this.formatAttemptForStudent(a));
  }

  // ---- Teacher Real-Time Monitor & Analytics ----
  getRoomMonitor(roomId: string): {
    room: ExamRoom;
    participants: RoomParticipant[];
    attempts: ExamAttempt[];
    summary: RoomAnalyticsSummary;
  } {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new ExamEngineError('Không tìm thấy phòng thi.', 404, 'ROOM_NOT_FOUND');
    }

    const participants = Array.from(this.participants.values())
      .filter((p) => p.roomId === roomId)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    const roomAttempts = Array.from(this.attempts.values())
      .filter((a) => a.roomId === roomId)
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));

    const submitted = roomAttempts.filter((a) => a.status === 'submitted');
    const inProgress = participants.filter((p) => p.status === 'in_progress');

    const avgScore =
      submitted.length > 0
        ? Math.round((submitted.reduce((acc, a) => acc + a.score, 0) / submitted.length) * 10) / 10
        : 0;
    const avgTime =
      submitted.length > 0
        ? Math.round(submitted.reduce((acc, a) => acc + a.timeSpentSeconds, 0) / submitted.length)
        : 0;
    const avgAcc =
      submitted.length > 0
        ? Math.round(
            submitted.reduce(
              (acc, a) => acc + (a.totalQuestions > 0 ? (a.correctCount / a.totalQuestions) * 100 : 0),
              0,
            ) / submitted.length,
          )
        : 0;

    // Frequently missed question stats
    const qStats = new Map<string, { wrong: number; total: number; prompt: string; topic: string }>();
    for (const att of submitted) {
      for (const rev of att.gradedReview || []) {
        const entry = qStats.get(rev.questionId) || {
          wrong: 0,
          total: 0,
          prompt: rev.prompt,
          topic: rev.topic,
        };
        entry.total += 1;
        if (!rev.isCorrect) entry.wrong += 1;
        qStats.set(rev.questionId, entry);
      }
    }

    const wrongQuestions = Array.from(qStats.entries())
      .map(([questionId, s]) => ({
        questionId,
        prompt: s.prompt,
        topic: s.topic,
        wrongCount: s.wrong,
        totalAnswered: s.total,
        wrongRate: s.total > 0 ? Math.round((s.wrong / s.total) * 100) : 0,
      }))
      .sort((a, b) => b.wrongRate - a.wrongRate || b.wrongCount - a.wrongCount)
      .slice(0, 8);

    const buckets = [
      { label: '0–4', min: 0, max: 4.99, count: 0 },
      { label: '5–6.5', min: 5, max: 6.99, count: 0 },
      { label: '7–8', min: 7, max: 8.49, count: 0 },
      { label: '8.5–10', min: 8.5, max: 10.1, count: 0 },
    ];
    for (const att of submitted) {
      const bucket = buckets.find((b) => att.score >= b.min && att.score <= b.max);
      if (bucket) bucket.count += 1;
    }

    const cleanAttempts: ExamAttempt[] = roomAttempts.map((a) => ({
      id: a.id,
      roomId: a.roomId,
      roomCode: a.roomCode,
      examId: a.examId,
      examTitle: a.examTitle,
      userId: a.userId,
      studentName: a.studentName,
      className: a.className,
      status: a.status,
      attemptNumber: a.attemptNumber,
      startedAt: a.startedAt,
      expiresAt: a.expiresAt,
      submittedAt: a.submittedAt,
      score: a.score,
      correctCount: a.correctCount,
      totalQuestions: a.totalQuestions,
      timeSpentSeconds: a.timeSpentSeconds,
      showResultMode: room.showResultMode,
      updatedAt: a.updatedAt,
    }));

    return {
      room,
      participants,
      attempts: cleanAttempts,
      summary: {
        roomId: room.id,
        roomCode: room.code,
        examTitle: room.examTitle,
        totalParticipants: participants.length,
        inProgressCount: inProgress.length,
        submittedCount: participants.filter((p) => p.status === 'submitted').length,
        averageScore: avgScore,
        averageTimeSeconds: avgTime,
        averageAccuracy: avgAcc,
        wrongQuestions,
        scoreDistribution: buckets.map((b) => ({ bucket: b.label, count: b.count })),
      },
    };
  }
}
