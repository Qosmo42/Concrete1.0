import { describe, expect, it } from 'vitest';
import { DEFAULT_QUESTIONS } from '../data/questions';
import { STAGES } from '../constants/assets';
import {
  calculateLevelFromXp,
  calculateNextStreak,
  computeUnlockedBadgeIds,
  extractRoomCodeFromInput,
  formatDurationClock,
  gradeAttempt,
  sanitizeQuestionForExam,
  validateRoomAvailability,
} from './examLogic';
import { loginSchema, registerSchema } from './validation';

describe('Ngân hàng 30 câu hỏi Tin học 12 Học kỳ I', () => {
  it('có đúng 30 câu hỏi duy nhất chia thành 6 chặng (mỗi chặng 5 câu)', () => {
    expect(DEFAULT_QUESTIONS).toHaveLength(30);
    const ids = new Set(DEFAULT_QUESTIONS.map((q) => q.id));
    expect(ids.size).toBe(30);
    for (const stage of STAGES) {
      const count = DEFAULT_QUESTIONS.filter((q) => q.stageId === stage.id).length;
      expect(count).toBe(5);
    }
  });

  it('mỗi câu có đúng 4 đáp án A-D, chỉ số đúng 0..3 và có giải thích', () => {
    for (const q of DEFAULT_QUESTIONS) {
      expect(q.options).toHaveLength(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThanOrEqual(3);
      expect(q.explanation.trim().length).toBeGreaterThan(10);
    }
  });
});

describe('Kiểm tra xác thực đầu vào (Auth Validation)', () => {
  it('chấp nhận đăng ký hợp lệ và từ chối mật khẩu xác nhận không khớp', () => {
    const ok = registerSchema.safeParse({
      displayName: 'Nguyễn Minh An',
      className: '12A1',
      email: 'an@truong.edu.vn',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(ok.success).toBe(true);

    const mismatch = registerSchema.safeParse({
      displayName: 'Nguyễn Minh An',
      email: 'an@truong.edu.vn',
      password: 'password123',
      confirmPassword: 'otherPassword',
    });
    expect(mismatch.success).toBe(false);
  });

  it('từ chối email sai định dạng và mật khẩu quá ngắn khi đăng nhập', () => {
    expect(loginSchema.safeParse({ email: 'not-an-email', password: '123' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'ok@edu.vn', password: '123' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'ok@edu.vn', password: 'validpassword' }).success).toBe(true);
  });
});

describe('Logic phòng thi QR, chấm điểm & gamification', () => {
  it('trích xuất đúng mã phòng từ URL QR hoặc chuỗi thường', () => {
    expect(extractRoomCodeFromInput('https://bitxanh12.app/?room=tin12hk1')).toBe('TIN12HK1');
    expect(extractRoomCodeFromInput('ROOM: html12a1')).toBe('HTML12A1');
    expect(extractRoomCodeFromInput(' tin12-ab ')).toBe('TIN12-AB');
    expect(extractRoomCodeFromInput('')).toBe('');
  });

  it('chặn phòng đã đóng, chưa mở hoặc đã hết hạn', () => {
    const now = Date.parse('2026-06-01T10:00:00Z');
    expect(
      validateRoomAvailability(
        { status: 'open', startTime: '2026-06-01T09:00:00Z', endTime: '2026-06-01T12:00:00Z' },
        now,
      ).ok,
    ).toBe(true);
    expect(
      validateRoomAvailability(
        { status: 'closed', startTime: '2026-06-01T09:00:00Z', endTime: '2026-06-01T12:00:00Z' },
        now,
      ),
    ).toMatchObject({ ok: false, code: 'CLOSED' });
    expect(
      validateRoomAvailability(
        { status: 'open', startTime: '2026-06-01T11:00:00Z', endTime: '2026-06-01T12:00:00Z' },
        now,
      ),
    ).toMatchObject({ ok: false, code: 'NOT_STARTED' });
    expect(
      validateRoomAvailability(
        { status: 'open', startTime: '2026-06-01T07:00:00Z', endTime: '2026-06-01T09:00:00Z' },
        now,
      ),
    ).toMatchObject({ ok: false, code: 'EXPIRED' });
  });

  it('ẩn hoàn toàn correctIndex và explanation khi gửi đề thi cho học sinh', () => {
    const sanitized = sanitizeQuestionForExam(DEFAULT_QUESTIONS[0], [1, 0, 2, 3]);
    expect('correctIndex' in sanitized).toBe(false);
    expect('explanation' in sanitized).toBe(false);
    expect(sanitized.options[0]).toBe(DEFAULT_QUESTIONS[0].options[1]);
  });

  it('chấm điểm chính xác kể cả khi thứ tự đáp án bị xáo trộn', () => {
    const q1 = DEFAULT_QUESTIONS[0]; // correctIndex = 1
    const q2 = DEFAULT_QUESTIONS[1]; // correctIndex = 0
    const orders: Record<string, number[]> = {
      [q1.id]: [2, 3, 1, 0], // correct answer moved to display index 2
      [q2.id]: [3, 2, 0, 1], // correct answer moved to display index 2
    };
    const res = gradeAttempt([q1, q2], orders, { [q1.id]: 2, [q2.id]: 1 });
    expect(res.correctCount).toBe(1);
    expect(res.totalQuestions).toBe(2);
    expect(res.score).toBe(5);
    expect(res.percentage).toBe(50);
    expect(res.review[0].isCorrect).toBe(true);
    expect(res.review[1].isCorrect).toBe(false);
  });

  it('tính chuỗi streak, cấp độ XP và mở khóa huy hiệu đúng quy tắc', () => {
    expect(calculateNextStreak(0, undefined, '2026-06-01')).toBe(1);
    expect(calculateNextStreak(3, '2026-06-01', '2026-06-01')).toBe(3);
    expect(calculateNextStreak(3, '2026-05-31', '2026-06-01')).toBe(4);
    expect(calculateNextStreak(5, '2026-05-20', '2026-06-01')).toBe(1);

    expect(calculateLevelFromXp(320)).toEqual({
      level: 3,
      currentXp: 20,
      nextLevelXp: 150,
      percent: 13,
    });

    const badges = computeUnlockedBadgeIds({
      completedStages: [1, 2, 3, 4, 5, 6],
      stageScores: { '1': 100 },
      streak: 3,
      submittedExamsCount: 1,
    });
    expect(badges).toContain('first_step');
    expect(badges).toContain('streak_3');
    expect(badges).toContain('sharp_mind');
    expect(badges).toContain('web_builder');
    expect(badges).toContain('semester_master');
    expect(badges).toContain('exam_challenger');
    expect(formatDurationClock(125)).toBe('02:05');
    expect(formatDurationClock(3661)).toBe('01:01:01');
  });
});
