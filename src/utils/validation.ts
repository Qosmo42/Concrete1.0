import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Địa chỉ email không hợp lệ.'),
  password: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự.'),
});

export const registerSchema = z.object({
  displayName: z.string().trim().min(2, 'Vui lòng nhập họ tên ít nhất 2 ký tự.').max(100, 'Họ tên quá dài.'),
  className: z.string().trim().max(40, 'Tên lớp tối đa 40 ký tự.').optional(),
  email: z.string().trim().email('Địa chỉ email không hợp lệ.'),
  password: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự.').max(128),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Mật khẩu xác nhận không khớp.',
  path: ['confirmPassword'],
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Địa chỉ email không hợp lệ.'),
});

export const questionSchema = z.object({
  topic: z.string().trim().min(2, 'Vui lòng chọn chủ đề.').max(100),
  difficulty: z.enum(['nhan_biet', 'thong_hieu', 'van_dung']),
  scope: z.enum(['practice', 'exam']),
  prompt: z.string().trim().min(5, 'Nội dung câu hỏi cần ít nhất 5 ký tự.').max(1200),
  codeSnippet: z.string().max(1000).optional(),
  options: z.tuple([
    z.string().trim().min(1, 'Đáp án A không được trống.').max(400),
    z.string().trim().min(1, 'Đáp án B không được trống.').max(400),
    z.string().trim().min(1, 'Đáp án C không được trống.').max(400),
    z.string().trim().min(1, 'Đáp án D không được trống.').max(400),
  ]),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(3, 'Vui lòng nhập giải thích đáp án.').max(1200),
});

export const examSchema = z.object({
  title: z.string().trim().min(3, 'Tên đề thi phải có ít nhất 3 ký tự.').max(160),
  description: z.string().max(600).optional(),
  durationMinutes: z.number().int().min(1, 'Tối thiểu 1 phút.').max(240, 'Tối đa 240 phút.'),
  maxAttempts: z.number().int().min(1, 'Tối thiểu 1 lượt.').max(20, 'Tối đa 20 lượt.'),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  showResultMode: z.enum(['hidden', 'score_only', 'score_and_review']),
  questionIds: z.array(z.string()).min(1, 'Vui lòng chọn ít nhất 1 câu hỏi cho đề thi.'),
});

export const roomSchema = z.object({
  examId: z.string().trim().min(1, 'Vui lòng chọn đề thi.'),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,16}$/, 'Mã phòng chỉ gồm chữ in hoa, số, dấu gạch ngang (4–16 ký tự).'),
  startTime: z.string().min(1, 'Chọn thời gian bắt đầu.'),
  endTime: z.string().min(1, 'Chọn thời gian kết thúc.'),
  durationMinutes: z.number().int().min(1).max(240),
  maxAttempts: z.number().int().min(1).max(20),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  showResultMode: z.enum(['hidden', 'score_only', 'score_and_review']),
});
