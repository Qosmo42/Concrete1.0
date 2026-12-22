import { auth } from '../lib/firebase';
import {
  Exam,
  ExamAttempt,
  ExamRoom,
  Question,
  RoomAnalyticsSummary,
  RoomParticipant,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError('Mất kết nối mạng. Vui lòng kiểm tra Internet và thử lại.', 0, 'NETWORK_ERROR');
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new ApiError(data.error || 'Yêu cầu không thành công.', res.status, data.code);
  }
  return data;
}

export const api = {
  getPracticeQuestions: () => apiRequest<{ questions: Question[] }>('/api/practice-questions'),

  listRooms: () => apiRequest<{ rooms: ExamRoom[]; serverNowMs: number }>('/api/rooms'),

  lookupRoom: (code: string) =>
    apiRequest<{ room: ExamRoom; serverNowMs: number }>(`/api/rooms/lookup/${encodeURIComponent(code)}`),

  startExam: (payload: { roomCodeOrId: string; studentName: string; className?: string }) =>
    apiRequest<{ attempt: ExamAttempt; resumed: boolean; serverNowMs: number }>('/api/exams/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autosaveExam: (payload: { attemptId: string; answers: Record<string, number>; flaggedIds: string[] }) =>
    apiRequest<{ ok: true; savedAt: string; expired: boolean; serverNowMs: number }>('/api/exams/autosave', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitExam: (payload: {
    attemptId: string;
    answers?: Record<string, number>;
    flaggedIds?: string[];
    isAutoSubmit?: boolean;
  }) =>
    apiRequest<{ attempt: ExamAttempt; serverNowMs: number }>('/api/exams/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyAttempts: () => apiRequest<{ attempts: ExamAttempt[] }>('/api/attempts/me'),

  getAttempt: (attemptId: string) =>
    apiRequest<{ attempt: ExamAttempt; serverNowMs: number }>(`/api/attempts/${encodeURIComponent(attemptId)}`),

  // Teacher APIs
  teacherListQuestions: () => apiRequest<{ questions: Question[] }>('/api/teacher/questions'),

  teacherSaveQuestion: (question: Partial<Question>) =>
    apiRequest<{ question: Question }>('/api/teacher/questions', {
      method: 'POST',
      body: JSON.stringify(question),
    }),

  teacherImportQuestions: (questions: Partial<Question>[]) =>
    apiRequest<{ importedCount: number; questions: Question[] }>('/api/teacher/questions/import', {
      method: 'POST',
      body: JSON.stringify({ questions }),
    }),

  teacherDeleteQuestion: (id: string) =>
    apiRequest<{ ok: true }>(`/api/teacher/questions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  teacherListExams: () => apiRequest<{ exams: Exam[] }>('/api/teacher/exams'),

  teacherSaveExam: (exam: Partial<Exam>) =>
    apiRequest<{ exam: Exam }>('/api/teacher/exams', {
      method: 'POST',
      body: JSON.stringify(exam),
    }),

  teacherDuplicateExam: (id: string) =>
    apiRequest<{ exam: Exam }>(`/api/teacher/exams/${encodeURIComponent(id)}/duplicate`, { method: 'POST' }),

  teacherDeleteExam: (id: string) =>
    apiRequest<{ ok: true }>(`/api/teacher/exams/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  teacherCreateRoom: (payload: {
    examId: string;
    code: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    maxAttempts: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showResultMode: ExamRoom['showResultMode'];
  }) =>
    apiRequest<{ room: ExamRoom }>('/api/teacher/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  teacherSetRoomStatus: (roomId: string, status: 'open' | 'closed') =>
    apiRequest<{ room: ExamRoom }>(`/api/teacher/rooms/${encodeURIComponent(roomId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  teacherGetRoomMonitor: (roomId: string) =>
    apiRequest<{
      room: ExamRoom;
      participants: RoomParticipant[];
      attempts: ExamAttempt[];
      summary: RoomAnalyticsSummary;
    }>(`/api/teacher/rooms/${encodeURIComponent(roomId)}/monitor`),
};
