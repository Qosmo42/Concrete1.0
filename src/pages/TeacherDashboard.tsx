import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DIFFICULTY_LABELS, RESULT_MODE_LABELS, TOPIC_LIST } from '../constants/assets';
import { api } from '../services/api';
import {
  DifficultyLevel,
  Exam,
  ExamAttempt,
  ExamRoom,
  Question,
  RoomAnalyticsSummary,
  RoomParticipant,
  ShowResultMode,
} from '../types';
import { formatDurationClock, generateRoomCode } from '../utils/examLogic';
import {
  downloadQuestionImportTemplate,
  exportExamResults,
  parseQuestionsFromFile,
} from '../utils/spreadsheet';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/common/Toast';
import { QrRoomModal } from '../components/teacher/QrRoomModal';

type TeacherTab = 'monitor' | 'rooms' | 'exams' | 'questions';

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function TeacherDashboard() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<TeacherTab>('rooms');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrRoom, setQrRoom] = useState<ExamRoom | null>(null);

  // Monitor state
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [monitorData, setMonitorData] = useState<{
    room: ExamRoom;
    participants: RoomParticipant[];
    attempts: ExamAttempt[];
    summary: RoomAnalyticsSummary;
  } | null>(null);

  // Question CRUD state
  const [qSearch, setQSearch] = useState('');
  const [qTopicFilter, setQTopicFilter] = useState('all');
  const [qFormOpen, setQFormOpen] = useState(false);
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qPrompt, setQPrompt] = useState('');
  const [qCodeSnippet, setQCodeSnippet] = useState('');
  const [qTopic, setQTopic] = useState(TOPIC_LIST[0]);
  const [qDiff, setQDiff] = useState<DifficultyLevel>('nhan_biet');
  const [qScope, setQScope] = useState<'practice' | 'exam'>('practice');
  const [qOptions, setQOptions] = useState<[string, string, string, string]>(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExplanation, setQExplanation] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);

  // Exam CRUD state
  const [eFormOpen, setEFormOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [eDuration, setEDuration] = useState(15);
  const [eMaxAttempts, setEMaxAttempts] = useState(2);
  const [eShuffleQ, setEShuffleQ] = useState(true);
  const [eShuffleOpt, setEShuffleOpt] = useState(true);
  const [eResultMode, setEResultMode] = useState<ShowResultMode>('score_and_review');
  const [eQuestionIds, setEQuestionIds] = useState<string[]>([]);

  // Room Create state
  const [rFormOpen, setRFormOpen] = useState(false);
  const [rExamId, setRExamId] = useState('');
  const [rCode, setRCode] = useState(generateRoomCode('TIN12'));
  const [rStart, setRStart] = useState(() => toLocalInputValue(new Date()));
  const [rEnd, setREnd] = useState(() => toLocalInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
  const [rDuration, setRDuration] = useState(15);
  const [rMaxAttempts, setRMaxAttempts] = useState(2);
  const [rShuffleQ, setRShuffleQ] = useState(true);
  const [rShuffleOpt, setRShuffleOpt] = useState(true);
  const [rResultMode, setRResultMode] = useState<ShowResultMode>('score_and_review');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, eRes, rRes] = await Promise.all([
        api.teacherListQuestions(),
        api.teacherListExams(),
        api.listRooms(),
      ]);
      setQuestions(qRes.questions);
      setExams(eRes.exams);
      setRooms(rRes.rooms);
      if (!selectedRoomId && rRes.rooms.length > 0) {
        setSelectedRoomId(rRes.rooms[0].id);
      }
      if (!rExamId && eRes.exams.length > 0) {
        setRExamId(eRes.exams[0].id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không tải được dữ liệu giáo viên.', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedRoomId, rExamId, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadMonitor = useCallback(
    async (roomId: string) => {
      if (!roomId) return;
      try {
        const res = await api.teacherGetRoomMonitor(roomId);
        setMonitorData(res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không tải được dữ liệu phòng thi.', 'error');
      }
    },
    [showToast],
  );

  // Live refresh when on Monitor tab
  useEffect(() => {
    if (tab !== 'monitor' || !selectedRoomId) return;
    loadMonitor(selectedRoomId);
    const id = window.setInterval(() => loadMonitor(selectedRoomId), 5000);
    return () => window.clearInterval(id);
  }, [tab, selectedRoomId, loadMonitor]);

  const filteredQuestions = useMemo(() => {
    const q = qSearch.trim().toLowerCase();
    return questions.filter((item) => {
      if (qTopicFilter !== 'all' && item.topic !== qTopicFilter) return false;
      if (q && !item.prompt.toLowerCase().includes(q) && !item.topic.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [questions, qSearch, qTopicFilter]);

  // ---- Handlers: Questions ----
  const openNewQuestion = () => {
    setEditingQId(null);
    setQPrompt('');
    setQCodeSnippet('');
    setQTopic(TOPIC_LIST[0]);
    setQDiff('nhan_biet');
    setQScope('practice');
    setQOptions(['', '', '', '']);
    setQCorrect(0);
    setQExplanation('');
    setQFormOpen(true);
  };

  const openEditQuestion = (q: Question) => {
    setEditingQId(q.id);
    setQPrompt(q.prompt);
    setQCodeSnippet(q.codeSnippet || '');
    setQTopic(q.topic);
    setQDiff(q.difficulty);
    setQScope(q.scope);
    setQOptions([...q.options] as [string, string, string, string]);
    setQCorrect(q.correctIndex);
    setQExplanation(q.explanation);
    setQFormOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.teacherSaveQuestion({
        ...(editingQId ? { id: editingQId } : {}),
        topic: qTopic,
        difficulty: qDiff,
        scope: qScope,
        prompt: qPrompt,
        codeSnippet: qCodeSnippet || undefined,
        options: qOptions,
        correctIndex: qCorrect,
        explanation: qExplanation,
      });
      setQuestions((prev) => {
        const exists = prev.some((x) => x.id === res.question.id);
        return exists
          ? prev.map((x) => (x.id === res.question.id ? res.question : x))
          : [res.question, ...prev];
      });
      setQFormOpen(false);
      showToast(editingQId ? 'Đã cập nhật câu hỏi.' : 'Đã thêm câu hỏi mới.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.', 'error');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    try {
      await api.teacherDeleteQuestion(id);
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      showToast('Đã xóa câu hỏi khỏi ngân hàng.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không xóa được câu hỏi.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErrors([]);
    try {
      const parsed = await parseQuestionsFromFile(file, profile?.uid || 'teacher');
      setImportErrors(parsed.errors);
      if (parsed.questions.length > 0) {
        const res = await api.teacherImportQuestions(parsed.questions);
        setQuestions((prev) => [...res.questions, ...prev]);
        showToast(`Đã nhập thành công ${res.importedCount} câu hỏi từ tệp.`, 'success');
      } else {
        showToast('Không có câu hỏi hợp lệ nào trong tệp.', 'error');
      }
    } catch {
      showToast('Không thể đọc tệp Excel/CSV. Vui lòng dùng đúng tệp mẫu.', 'error');
    }
    e.target.value = '';
  };

  // ---- Handlers: Exams ----
  const openNewExam = () => {
    setEditingExamId(null);
    setETitle('');
    setEDesc('');
    setEDuration(15);
    setEMaxAttempts(2);
    setEShuffleQ(true);
    setEShuffleOpt(true);
    setEResultMode('score_and_review');
    setEQuestionIds(questions.slice(0, 5).map((q) => q.id));
    setEFormOpen(true);
  };

  const openEditExam = (ex: Exam) => {
    setEditingExamId(ex.id);
    setETitle(ex.title);
    setEDesc(ex.description || '');
    setEDuration(ex.durationMinutes);
    setEMaxAttempts(ex.maxAttempts);
    setEShuffleQ(ex.shuffleQuestions);
    setEShuffleOpt(ex.shuffleOptions);
    setEResultMode(ex.showResultMode);
    setEQuestionIds([...ex.questionIds]);
    setEFormOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.teacherSaveExam({
        ...(editingExamId ? { id: editingExamId } : {}),
        title: eTitle,
        description: eDesc,
        durationMinutes: Number(eDuration),
        maxAttempts: Number(eMaxAttempts),
        shuffleQuestions: eShuffleQ,
        shuffleOptions: eShuffleOpt,
        showResultMode: eResultMode,
        questionIds: eQuestionIds,
      });
      setExams((prev) => {
        const exists = prev.some((x) => x.id === res.exam.id);
        return exists ? prev.map((x) => (x.id === res.exam.id ? res.exam : x)) : [res.exam, ...prev];
      });
      setEFormOpen(false);
      showToast(editingExamId ? 'Đã cập nhật đề thi.' : 'Đã tạo đề thi mới.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không lưu được đề thi.', 'error');
    }
  };

  const handleDuplicateExam = async (id: string) => {
    try {
      const res = await api.teacherDuplicateExam(id);
      setExams((prev) => [res.exam, ...prev]);
      showToast('Đã nhân bản đề thi thành công.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi nhân bản đề thi.', 'error');
    }
  };

  const handleDeleteExam = async (id: string) => {
    try {
      await api.teacherDeleteExam(id);
      setExams((prev) => prev.filter((x) => x.id !== id));
      showToast('Đã xóa đề thi.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa đề thi.', 'error');
    }
  };

  // ---- Handlers: Rooms ----
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.teacherCreateRoom({
        examId: rExamId,
        code: rCode.toUpperCase().trim(),
        startTime: new Date(rStart).toISOString(),
        endTime: new Date(rEnd).toISOString(),
        durationMinutes: Number(rDuration),
        maxAttempts: Number(rMaxAttempts),
        shuffleQuestions: rShuffleQ,
        shuffleOptions: rShuffleOpt,
        showResultMode: rResultMode,
      });
      setRooms((prev) => [res.room, ...prev]);
      setSelectedRoomId(res.room.id);
      setRFormOpen(false);
      setQrRoom(res.room);
      showToast(`Đã tạo phòng thi ${res.room.code}!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không tạo được phòng thi.', 'error');
    }
  };

  const handleToggleRoomStatus = async (room: ExamRoom) => {
    const nextStatus = room.status === 'open' ? 'closed' : 'open';
    try {
      const res = await api.teacherSetRoomStatus(room.id, nextStatus);
      setRooms((prev) => prev.map((r) => (r.id === room.id ? res.room : r)));
      showToast(nextStatus === 'closed' ? `Đã đóng phòng ${room.code}` : `Đã mở lại phòng ${room.code}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái phòng.', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 tracking-tight">
            Quản lý giảng dạy
          </h1>
          <p className="text-sm text-navy-600 mt-0.5">
            {questions.length} câu hỏi · {exams.length} đề thi · {rooms.filter((r) => r.status === 'open').length} phòng đang mở
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-xl" role="tablist">
          {(
            [
              { id: 'rooms', label: 'Phòng thi QR', icon: QrCode },
              { id: 'monitor', label: 'Theo dõi & Thống kê', icon: BarChart3 },
              { id: 'exams', label: 'Đề thi', icon: FileText },
              { id: 'questions', label: 'Ngân hàng câu hỏi', icon: FileSpreadsheet },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  tab === item.id ? 'bg-white text-navy-900 shadow-xs' : 'text-navy-600 hover:text-navy-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white border border-border-hairline rounded-xl animate-pulse" />
          ))}
        </div>
      ) : tab === 'rooms' ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setRCode(generateRoomCode('TIN12'));
                if (!rExamId && exams[0]) setRExamId(exams[0].id);
                setRFormOpen(true);
              }}
              className="btn-tactile-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo phòng thi &amp; mã QR
            </button>
          </div>

          {rFormOpen && (
            <form
              onSubmit={handleCreateRoom}
              className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 animate-pop-in"
            >
              <h2 className="text-lg font-bold text-navy-900">Tạo phòng thi mới</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Chọn đề thi</label>
                  <select
                    value={rExamId}
                    onChange={(e) => {
                      setRExamId(e.target.value);
                      const ex = exams.find((x) => x.id === e.target.value);
                      if (ex) {
                        setRDuration(ex.durationMinutes);
                        setRMaxAttempts(ex.maxAttempts);
                        setRResultMode(ex.showResultMode);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.questionIds.length} câu)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Mã phòng duy nhất</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={rCode}
                      onChange={(e) => setRCode(e.target.value.toUpperCase())}
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono uppercase rounded-lg border border-border-hairline"
                    />
                    <button
                      type="button"
                      onClick={() => setRCode(generateRoomCode('TIN12'))}
                      className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Đổi
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Hiển thị kết quả</label>
                  <select
                    value={rResultMode}
                    onChange={(e) => setRResultMode(e.target.value as ShowResultMode)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    {Object.entries(RESULT_MODE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Bắt đầu</label>
                  <input
                    type="datetime-local"
                    required
                    value={rStart}
                    onChange={(e) => setRStart(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Kết thúc</label>
                  <input
                    type="datetime-local"
                    required
                    value={rEnd}
                    onChange={(e) => setREnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-navy-900 mb-1">Thời lượng (phút)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={rDuration}
                      onChange={(e) => setRDuration(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-900 mb-1">Số lượt thi</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rMaxAttempts}
                      onChange={(e) => setRMaxAttempts(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rShuffleQ}
                    onChange={(e) => setRShuffleQ(e.target.checked)}
                    className="rounded accent-brand-600"
                  />
                  Xáo trộn thứ tự câu hỏi
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rShuffleOpt}
                    onChange={(e) => setRShuffleOpt(e.target.checked)}
                    className="rounded accent-brand-600"
                  />
                  Xáo trộn đáp án A, B, C, D
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRFormOpen(false)}
                  className="btn-tactile-outline px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-tactile-primary px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Mở phòng &amp; Sinh QR
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rooms.map((room) => (
              <div
                key={room.id}
                className="bg-white border border-border-hairline rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs mb-2">
                    <span className="font-mono text-sm font-extrabold text-brand-700">{room.code}</span>
                    <span className={`font-semibold ${room.status === 'open' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {room.status === 'open' ? 'Đang mở' : 'Đã đóng'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-navy-900 mb-1">{room.examTitle}</h3>
                  <p className="text-xs text-navy-600 leading-relaxed">
                    {room.questionCount} câu · {room.durationMinutes} phút · Tối đa {room.maxAttempts} lượt
                    <br />
                    Đóng lúc: {new Date(room.endTime).toLocaleString('vi-VN')}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t border-border-hairline">
                  <button
                    type="button"
                    onClick={() => setQrRoom(room)}
                    className="btn-tactile-primary flex-1 px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Mã QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRoomId(room.id);
                      setTab('monitor');
                    }}
                    className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Theo dõi
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleRoomStatus(room)}
                    aria-label={room.status === 'open' ? `Đóng phòng ${room.code}` : `Mở phòng ${room.code}`}
                    className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {room.status === 'open' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'monitor' ? (
        <div className="space-y-6">
          <div className="bg-white border border-border-hairline rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="monitor-room" className="text-sm font-semibold text-navy-900">
                Chọn phòng thi:
              </label>
              <select
                id="monitor-room"
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white font-medium"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.code}] {r.examTitle}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => loadMonitor(selectedRoomId)}
                className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Làm mới
              </button>
            </div>

            {monitorData && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => exportExamResults(monitorData.attempts, monitorData.room.code, 'xlsx')}
                  className="btn-tactile-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Xuất Excel
                </button>
                <button
                  type="button"
                  onClick={() => exportExamResults(monitorData.attempts, monitorData.room.code, 'csv')}
                  className="btn-tactile-outline px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Xuất CSV
                </button>
              </div>
            )}
          </div>

          {!monitorData ? (
            <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center text-sm text-navy-600">
              Chọn một phòng thi để xem trạng thái thí sinh theo thời gian thực.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-border-hairline rounded-xl p-4">
                  <div className="text-xs text-navy-600 mb-1">Đã tham gia</div>
                  <div className="text-2xl font-extrabold text-navy-900 tabular-nums">
                    {monitorData.summary.totalParticipants}
                  </div>
                </div>
                <div className="bg-white border border-border-hairline rounded-xl p-4">
                  <div className="text-xs text-navy-600 mb-1">Đang thi / Đã nộp</div>
                  <div className="text-2xl font-extrabold text-brand-700 tabular-nums">
                    {monitorData.summary.inProgressCount} / {monitorData.summary.submittedCount}
                  </div>
                </div>
                <div className="bg-white border border-border-hairline rounded-xl p-4">
                  <div className="text-xs text-navy-600 mb-1">Điểm trung bình</div>
                  <div className="text-2xl font-extrabold text-navy-900 tabular-nums">
                    {monitorData.summary.averageScore}/10
                  </div>
                </div>
                <div className="bg-white border border-border-hairline rounded-xl p-4">
                  <div className="text-xs text-navy-600 mb-1">Tỷ lệ đúng TB</div>
                  <div className="text-2xl font-extrabold text-navy-900 tabular-nums">
                    {monitorData.summary.averageAccuracy}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white border border-border-hairline rounded-2xl p-6">
                  <h3 className="text-base font-bold text-navy-900 mb-4">Phổ điểm học sinh</h3>
                  <div className="h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monitorData.summary.scoreDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2EBE5" />
                        <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: '#4A6074' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4A6074' }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Số học sinh" fill="#16A34A" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-6 bg-white border border-border-hairline rounded-2xl p-6">
                  <h3 className="text-base font-bold text-navy-900 mb-4">Câu hỏi thường trả lời sai</h3>
                  {monitorData.summary.wrongQuestions.length === 0 ? (
                    <p className="text-sm text-navy-600 py-8 text-center">Chưa có bài nộp nào để phân tích câu sai.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                      {monitorData.summary.wrongQuestions.map((wq) => (
                        <div key={wq.questionId} className="p-3 rounded-lg bg-surface-subtle border border-border-hairline">
                          <div className="flex items-start justify-between gap-2 text-xs mb-1">
                            <span className="font-semibold text-navy-900 line-clamp-2">{wq.prompt}</span>
                            <span className="font-mono font-bold text-red-700 shrink-0 tabular-nums">
                              Sai {wq.wrongRate}%
                            </span>
                          </div>
                          <div className="text-xs text-navy-600">
                            {wq.topic} · {wq.wrongCount}/{wq.totalAnswered} lượt sai
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-border-hairline rounded-2xl p-6 overflow-x-auto">
                <h3 className="text-base font-bold text-navy-900 mb-4">Danh sách học sinh trong phòng</h3>
                {monitorData.participants.length === 0 ? (
                  <p className="text-sm text-navy-600 py-6 text-center">
                    Chưa có học sinh nào tham gia phòng {monitorData.room.code}. Hãy chiếu mã QR lên màn hình lớp.
                  </p>
                ) : (
                  <table className="w-full text-sm text-left min-w-[600px]">
                    <thead>
                      <tr className="border-b border-border-hairline text-xs text-navy-600">
                        <th className="py-2.5 pr-4 font-semibold">Họ tên học sinh</th>
                        <th className="py-2.5 px-3 font-semibold">Lớp</th>
                        <th className="py-2.5 px-3 font-semibold">Trạng thái</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Lượt thi</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Điểm cao nhất</th>
                        <th className="py-2.5 pl-3 font-semibold text-right">Cập nhật</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {monitorData.participants.map((p) => (
                        <tr key={`${p.roomId}_${p.userId}`} className="hover:bg-surface-subtle/60">
                          <td className="py-3 pr-4 font-semibold text-navy-900">{p.studentName}</td>
                          <td className="py-3 px-3 text-navy-600">{p.className || '—'}</td>
                          <td className="py-3 px-3 font-medium">
                            {p.status === 'submitted' ? (
                              <span className="text-emerald-700">Đã nộp bài</span>
                            ) : p.status === 'in_progress' ? (
                              <span className="text-amber-700">Đang thi</span>
                            ) : (
                              <span className="text-navy-600">Chưa bắt đầu</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">{p.attemptCount}</td>
                          <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                            {p.status === 'submitted' ? `${p.bestScore}/10` : '—'}
                          </td>
                          <td className="py-3 pl-3 text-right text-xs text-navy-600 tabular-nums">
                            {p.updatedAt ? new Date(p.updatedAt).toLocaleTimeString('vi-VN') : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      ) : tab === 'exams' ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openNewExam}
              className="btn-tactile-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo đề thi mới
            </button>
          </div>

          {eFormOpen && (
            <form
              onSubmit={handleSaveExam}
              className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 animate-pop-in"
            >
              <h2 className="text-lg font-bold text-navy-900">
                {editingExamId ? 'Chỉnh sửa đề thi' : 'Tạo đề thi mới'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Tên đề thi</label>
                  <input
                    type="text"
                    required
                    value={eTitle}
                    onChange={(e) => setETitle(e.target.value)}
                    placeholder="Kiểm tra giữa kỳ I – Tin học 12"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Hiển thị kết quả</label>
                  <select
                    value={eResultMode}
                    onChange={(e) => setEResultMode(e.target.value as ShowResultMode)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    {Object.entries(RESULT_MODE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Mô tả ngắn</label>
                  <input
                    type="text"
                    value={eDesc}
                    onChange={(e) => setEDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-navy-900 mb-1">Thời lượng (phút)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={eDuration}
                      onChange={(e) => setEDuration(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-900 mb-1">Số lượt tối đa</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={eMaxAttempts}
                      onChange={(e) => setEMaxAttempts(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={eShuffleQ} onChange={(e) => setEShuffleQ(e.target.checked)} className="accent-brand-600" />
                  Xáo trộn câu hỏi
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={eShuffleOpt} onChange={(e) => setEShuffleOpt(e.target.checked)} className="accent-brand-600" />
                  Xáo trộn đáp án
                </label>
              </div>

              <div>
                <div className="text-xs font-semibold text-navy-900 mb-2">
                  Chọn câu hỏi đưa vào đề ({eQuestionIds.length} đã chọn)
                </div>
                <div className="max-h-60 overflow-y-auto border border-border-hairline rounded-xl divide-y divide-border-hairline">
                  {questions.map((q) => {
                    const checked = eQuestionIds.includes(q.id);
                    return (
                      <label
                        key={q.id}
                        className="flex items-start gap-3 p-3 text-sm hover:bg-surface-subtle cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEQuestionIds((prev) =>
                              checked ? prev.filter((id) => id !== q.id) : [...prev, q.id],
                            )
                          }
                          className="mt-1 accent-brand-600"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-navy-900 line-clamp-1">{q.prompt}</div>
                          <div className="text-xs text-navy-600">
                            {q.topic} · {DIFFICULTY_LABELS[q.difficulty]}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEFormOpen(false)}
                  className="btn-tactile-outline px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-tactile-primary px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer">
                  Lưu đề thi
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.map((ex) => (
              <div key={ex.id} className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3">
                <div>
                  <h3 className="text-base font-bold text-navy-900">{ex.title}</h3>
                  {ex.description && <p className="text-sm text-navy-600 mt-1">{ex.description}</p>}
                  <p className="text-xs text-navy-600 mt-2">
                    {ex.questionIds.length} câu · {ex.durationMinutes} phút · Tối đa {ex.maxAttempts} lượt ·{' '}
                    {RESULT_MODE_LABELS[ex.showResultMode]}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-3 border-t border-border-hairline">
                  <button
                    type="button"
                    onClick={() => openEditExam(ex)}
                    className="btn-tactile-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Chỉnh sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateExam(ex.id)}
                    className="btn-tactile-outline px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Nhân bản
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteExam(ex.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Question Bank Tab */
        <div className="space-y-5">
          <div className="bg-white border border-border-hairline rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-navy-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Tìm nội dung câu hỏi..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-border-hairline"
                />
              </div>
              <select
                value={qTopicFilter}
                onChange={(e) => setQTopicFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
              >
                <option value="all">Tất cả chủ đề</option>
                {TOPIC_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadQuestionImportTemplate}
                className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Tải tệp mẫu
              </button>
              <label className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Nhập Excel / CSV
                <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={handleImportFile} />
              </label>
              <button
                type="button"
                onClick={openNewQuestion}
                className="btn-tactile-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm câu hỏi
              </button>
            </div>
          </div>

          {importErrors.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-1">
              <div className="font-bold">Một số dòng trong tệp chưa hợp lệ:</div>
              {importErrors.slice(0, 5).map((err, i) => (
                <div key={i}>- {err}</div>
              ))}
            </div>
          )}

          {qFormOpen && (
            <form
              onSubmit={handleSaveQuestion}
              className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 animate-pop-in"
            >
              <h2 className="text-lg font-bold text-navy-900">
                {editingQId ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Chủ đề</label>
                  <select
                    value={qTopic}
                    onChange={(e) => setQTopic(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    {TOPIC_LIST.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Mức độ</label>
                  <select
                    value={qDiff}
                    onChange={(e) => setQDiff(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900 mb-1">Phạm vi</label>
                  <select
                    value={qScope}
                    onChange={(e) => setQScope(e.target.value as 'practice' | 'exam')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline bg-white"
                  >
                    <option value="practice">Ôn tập công khai</option>
                    <option value="exam">Chỉ dùng trong đề thi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900 mb-1">Nội dung câu hỏi</label>
                <textarea
                  rows={2}
                  required
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900 mb-1">Đoạn mã minh họa (tùy chọn)</label>
                <textarea
                  rows={2}
                  value={qCodeSnippet}
                  onChange={(e) => setQCodeSnippet(e.target.value)}
                  placeholder="<p>Xin chào</p>"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-border-hairline"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {['A', 'B', 'C', 'D'].map((letter, idx) => (
                  <div key={letter}>
                    <label className="block text-xs font-semibold text-navy-900 mb-1 flex items-center gap-2">
                      <span>Đáp án {letter}</span>
                      <input
                        type="radio"
                        name="correct-option"
                        checked={qCorrect === idx}
                        onChange={() => setQCorrect(idx)}
                        className="accent-brand-600"
                      />
                      <span className="font-normal text-navy-600">Đáp án đúng</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={qOptions[idx]}
                      onChange={(e) => {
                        const copy = [...qOptions] as [string, string, string, string];
                        copy[idx] = e.target.value;
                        setQOptions(copy);
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900 mb-1">Giải thích kiến thức</label>
                <textarea
                  rows={2}
                  required
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border-hairline"
                />
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setQFormOpen(false)}
                  className="btn-tactile-outline px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-tactile-primary px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer">
                  Lưu câu hỏi
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-border-hairline rounded-2xl divide-y divide-border-hairline">
            {filteredQuestions.length === 0 ? (
              <p className="p-8 text-center text-sm text-navy-600">Không tìm thấy câu hỏi phù hợp.</p>
            ) : (
              filteredQuestions.map((q) => (
                <div key={q.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-navy-600 mb-1">
                      {q.topic} · {DIFFICULTY_LABELS[q.difficulty]} · Đáp án đúng:{' '}
                      <strong className="text-emerald-700">{['A', 'B', 'C', 'D'][q.correctIndex]}</strong>
                    </div>
                    <div className="text-sm font-bold text-navy-900">{q.prompt}</div>
                    <div className="text-xs text-navy-600 mt-1 line-clamp-2">{q.explanation}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="btn-tactile-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      aria-label={`Xóa câu hỏi ${q.id}`}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <QrRoomModal room={qrRoom} onClose={() => setQrRoom(null)} />
    </div>
  );
}
