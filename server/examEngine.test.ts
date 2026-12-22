import { describe, expect, it } from 'vitest';
import { ExamEngine, ExamEngineError } from './examEngine';

describe('ExamEngine Integration Tests', () => {
  it('luồng hoàn chỉnh: giáo viên tạo đề & phòng -> học sinh vào thi (ẩn đáp án) -> autosave -> reload khôi phục -> nộp bài -> chặn nộp trùng -> thống kê giáo viên', () => {
    const engine = new ExamEngine(null);
    const t0 = Date.parse('2026-06-01T10:00:00Z');

    // Teacher creates exam and duplicates it
    const exam = engine.upsertExam({
      id: 'exam-test-1',
      title: 'Kiểm tra Tin 12 Test',
      durationMinutes: 10,
      maxAttempts: 2,
      shuffleQuestions: false,
      shuffleOptions: false,
      showResultMode: 'score_and_review',
      questionIds: ['q01', 'q02', 'q06'],
      teacherId: 'teacher-1',
    });
    const dup = engine.duplicateExam(exam.id, 'teacher-1');
    expect(dup.title).toContain('(Bản sao)');

    // Teacher creates room
    const room = engine.createRoom({
      examId: exam.id,
      code: 'TEST12A',
      teacherId: 'teacher-1',
      startTime: new Date(t0 - 60_000).toISOString(),
      endTime: new Date(t0 + 3_600_000).toISOString(),
      durationMinutes: 10,
      maxAttempts: 1,
      shuffleQuestions: false,
      shuffleOptions: false,
      showResultMode: 'score_and_review',
    });
    expect(room.code).toBe('TEST12A');

    // Reject duplicate room code
    expect(() =>
      engine.createRoom({
        examId: exam.id,
        code: 'TEST12A',
        teacherId: 'teacher-1',
        startTime: new Date(t0 - 60_000).toISOString(),
        endTime: new Date(t0 + 3_600_000).toISOString(),
        durationMinutes: 10,
        maxAttempts: 1,
        shuffleQuestions: false,
        shuffleOptions: false,
        showResultMode: 'score_only',
      }),
    ).toThrow(ExamEngineError);

    // Reject invalid room code
    expect(() =>
      engine.startOrResumeAttempt({
        roomCodeOrId: 'KHONGTONTAI',
        userId: 'stu-1',
        studentName: 'Lê An',
        nowMs: t0,
      }),
    ).toThrow(ExamEngineError);

    // Student starts exam -> verify NO answer keys leaked
    const start = engine.startOrResumeAttempt({
      roomCodeOrId: 'TEST12A',
      userId: 'stu-1',
      studentName: 'Lê An',
      className: '12A1',
      nowMs: t0,
    });
    expect(start.resumed).toBe(false);
    expect(start.attempt.questions).toHaveLength(3);
    for (const q of start.attempt.questions || []) {
      expect('correctIndex' in q).toBe(false);
      expect('explanation' in q).toBe(false);
    }

    // Student autosaves answers + review flag
    const save = engine.autosaveAttempt({
      attemptId: start.attempt.id,
      userId: 'stu-1',
      answers: { q01: 1, q02: 0 }, // both correct (q01=1, q02=0)
      flaggedIds: ['q06'],
      nowMs: t0 + 30_000,
    });
    expect(save.expired).toBe(false);

    // Student reloads page -> resumes same attempt with saved answers & flags
    const resumed = engine.startOrResumeAttempt({
      roomCodeOrId: 'TEST12A',
      userId: 'stu-1',
      studentName: 'Lê An',
      nowMs: t0 + 60_000,
    });
    expect(resumed.resumed).toBe(true);
    expect(resumed.attempt.id).toBe(start.attempt.id);
    expect(resumed.attempt.answers).toEqual({ q01: 1, q02: 0 });
    expect(resumed.attempt.flaggedIds).toEqual(['q06']);

    // Prevent another student from reading or submitting stu-1's attempt
    expect(() => engine.getAttemptForStudent(start.attempt.id, 'stu-2')).toThrow(ExamEngineError);
    expect(() =>
      engine.submitAttempt({ attemptId: start.attempt.id, userId: 'stu-2', nowMs: t0 + 90_000 }),
    ).toThrow(ExamEngineError);

    // Student submits exam (leaves q06 wrong = 0, correct is 1)
    const submitted = engine.submitAttempt({
      attemptId: start.attempt.id,
      userId: 'stu-1',
      answers: { q01: 1, q02: 0, q06: 0 },
      flaggedIds: [],
      nowMs: t0 + 120_000,
    });
    expect(submitted.status).toBe('submitted');
    expect(submitted.correctCount).toBe(2);
    expect(submitted.totalQuestions).toBe(3);
    expect(submitted.score).toBe(6.7);
    expect(submitted.review).toHaveLength(3);

    // Anti-duplicate submission lock
    expect(() =>
      engine.submitAttempt({
        attemptId: start.attempt.id,
        userId: 'stu-1',
        nowMs: t0 + 125_000,
      }),
    ).toThrow(/đã được nộp/);

    // Enforce maxAttempts = 1
    expect(() =>
      engine.startOrResumeAttempt({
        roomCodeOrId: 'TEST12A',
        userId: 'stu-1',
        studentName: 'Lê An',
        nowMs: t0 + 130_000,
      }),
    ).toThrow(/hết 1 lượt/);

    // Teacher monitor reflects participant, average score, and missed question q06
    const monitor = engine.getRoomMonitor(room.id);
    expect(monitor.summary.totalParticipants).toBe(1);
    expect(monitor.summary.submittedCount).toBe(1);
    expect(monitor.summary.averageScore).toBe(6.7);
    expect(monitor.summary.wrongQuestions[0].questionId).toBe('q06');
  });

  it('chặn vào phòng thi đã hết hạn và tự động nộp bài khi hết giờ', () => {
    const engine = new ExamEngine(null);
    const t0 = Date.parse('2026-06-01T10:00:00Z');

    // Default expired room
    expect(() =>
      engine.startOrResumeAttempt({
        roomCodeOrId: 'HETHAN12',
        userId: 'stu-expired',
        studentName: 'Trần Bình',
        nowMs: Date.now(),
      }),
    ).toThrow(ExamEngineError);

    // Hidden result mode hides score and review
    const hiddenRoom = engine.createRoom({
      examId: 'exam-gk1-default',
      code: 'HIDE1234',
      teacherId: 'teacher-1',
      startTime: new Date(t0 - 10_000).toISOString(),
      endTime: new Date(t0 + 600_000).toISOString(),
      durationMinutes: 5,
      maxAttempts: 1,
      shuffleQuestions: false,
      shuffleOptions: false,
      showResultMode: 'hidden',
    });
    const started = engine.startOrResumeAttempt({
      roomCodeOrId: hiddenRoom.code,
      userId: 'stu-hide',
      studentName: 'Phạm Chi',
      nowMs: t0,
    });

    // Autosave past expiry auto-submits!
    const autosaveLate = engine.autosaveAttempt({
      attemptId: started.attempt.id,
      userId: 'stu-hide',
      answers: { q01: 1 },
      flaggedIds: [],
      nowMs: t0 + 6 * 60 * 1000,
    });
    expect(autosaveLate.expired).toBe(true);

    const view = engine.getAttemptForStudent(started.attempt.id, 'stu-hide');
    expect(view.status).toBe('submitted');
    expect(view.score).toBe(0);
    expect(view.review).toBeUndefined();
  });
});
