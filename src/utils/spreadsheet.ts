import * as XLSX from 'xlsx';
import { DifficultyLevel, ExamAttempt, Question } from '../types';

export interface ParsedImportResult {
  questions: Question[];
  errors: string[];
}

function normalizeDifficulty(raw: string): DifficultyLevel {
  const val = raw.trim().toLowerCase();
  if (val.includes('vận') || val.includes('van') || val === 'hard') return 'van_dung';
  if (val.includes('thông') || val.includes('thong') || val === 'medium') return 'thong_hieu';
  return 'nhan_biet';
}

function normalizeCorrectIndex(raw: unknown): number {
  const str = String(raw ?? '').trim().toUpperCase();
  if (str === 'A' || str === '0') return 0;
  if (str === 'B' || str === '1') return 1;
  if (str === 'C' || str === '2') return 2;
  if (str === 'D' || str === '3') return 3;
  return -1;
}

/** Parse XLSX or CSV uploaded file into validated Question array */
export async function parseQuestionsFromFile(file: File, teacherId: string): Promise<ParsedImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { questions: [], errors: ['Tệp không có trang dữ liệu nào.'] };
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const questions: Question[] = [];
  const errors: string[] = [];

  rows.forEach((row, index) => {
    const lineNum = index + 2;
    const prompt = String(row.prompt ?? row['Câu hỏi'] ?? row['Noi dung'] ?? '').trim();
    const optA = String(row.A ?? row.optionA ?? row['Đáp án A'] ?? '').trim();
    const optB = String(row.B ?? row.optionB ?? row['Đáp án B'] ?? '').trim();
    const optC = String(row.C ?? row.optionC ?? row['Đáp án C'] ?? '').trim();
    const optD = String(row.D ?? row.optionD ?? row['Đáp án D'] ?? '').trim();
    const topic = String(row.topic ?? row['Chủ đề'] ?? 'Trí tuệ nhân tạo AI').trim();
    const difficultyRaw = String(row.difficulty ?? row['Mức độ'] ?? 'nhan_biet');
    const correctRaw = row.correct ?? row.correctIndex ?? row['Đáp án đúng'] ?? '';
    const explanation = String(row.explanation ?? row['Giải thích'] ?? 'Chưa có giải thích chi tiết.').trim();
    const codeSnippet = String(row.codeSnippet ?? row['Mã nguồn'] ?? '').trim();

    if (!prompt || !optA || !optB || !optC || !optD) {
      errors.push(`Dòng ${lineNum}: Thiếu nội dung câu hỏi hoặc đáp án A/B/C/D.`);
      return;
    }

    const correctIndex = normalizeCorrectIndex(correctRaw);
    if (correctIndex < 0 || correctIndex > 3) {
      errors.push(`Dòng ${lineNum}: Đáp án đúng phải là A, B, C, D (hoặc 0–3).`);
      return;
    }

    questions.push({
      id: `imp_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
      topic: topic.slice(0, 100),
      difficulty: normalizeDifficulty(difficultyRaw),
      scope: 'practice',
      prompt: prompt.slice(0, 1200),
      ...(codeSnippet ? { codeSnippet: codeSnippet.slice(0, 1000) } : {}),
      options: [optA.slice(0, 400), optB.slice(0, 400), optC.slice(0, 400), optD.slice(0, 400)],
      correctIndex,
      explanation: explanation.slice(0, 1200),
      createdBy: teacherId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  return { questions, errors };
}

/** Generate a sample CSV template for teachers importing questions */
export function downloadQuestionImportTemplate(): void {
  const rows = [
    {
      'Câu hỏi': 'Thẻ HTML nào dùng để tạo đoạn văn bản?',
      'Chủ đề': 'HTML và cấu trúc trang web',
      'Mức độ': 'nhan_biet',
      'Đáp án A': '<p>',
      'Đáp án B': '<div>',
      'Đáp án C': '<h1>',
      'Đáp án D': '<br>',
      'Đáp án đúng': 'A',
      'Giải thích': 'Thẻ <p> (paragraph) định nghĩa một đoạn văn bản trong HTML.',
      'Mã nguồn': '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CauHoi');
  XLSX.writeFile(wb, 'mau_nhap_cau_hoi_tin12.xlsx');
}

/** Export student exam attempts to Excel (.xlsx) or CSV (.csv) */
export function exportExamResults(
  attempts: ExamAttempt[],
  roomCode: string,
  format: 'xlsx' | 'csv',
): void {
  const data = attempts.map((a, idx) => ({
    STT: idx + 1,
    'Họ tên học sinh': a.studentName,
    Lớp: a.className || '—',
    'Mã phòng': a.roomCode,
    'Lần thi': a.attemptNumber,
    'Trạng thái': a.status === 'submitted' ? 'Đã nộp bài' : a.status === 'in_progress' ? 'Đang thi' : 'Hết giờ',
    'Điểm (thang 10)': a.status === 'submitted' ? a.score : '',
    'Số câu đúng': `${a.correctCount}/${a.totalQuestions}`,
    'Tỷ lệ đúng (%)': a.totalQuestions > 0 ? Math.round((a.correctCount / a.totalQuestions) * 100) : 0,
    'Thời gian làm (giây)': a.timeSpentSeconds || 0,
    'Thời điểm nộp': a.submittedAt ? new Date(a.submittedAt).toLocaleString('vi-VN') : '—',
  }));

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KetQua');

  const safeCode = roomCode.replace(/[^A-Z0-9-]/gi, '') || 'PHONGTHI';
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ket_qua_${safeCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(wb, `ket_qua_${safeCode}.xlsx`);
  }
}
