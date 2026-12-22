import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Code2,
  Flame,
  Globe,
  History,
  Lock,
  Network,
  Palette,
  Play,
  QrCode,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BADGES, STAGES } from '../constants/assets';
import { DEFAULT_QUESTIONS } from '../data/questions';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import {
  emptyProgress,
  fetchAchievements,
  fetchLeaderboard,
  fetchLearningProgress,
  saveLearningProgress,
  unlockAchievement,
  updateUserStats,
} from '../services/firestoreService';
import {
  ExamAttempt,
  ExamRoom,
  LeaderboardEntry,
  LearningProgress,
  Question,
  UnlockedAchievement,
} from '../types';
import {
  buildTopicStatsArray,
  calculateLevelFromXp,
  calculateNextStreak,
  computeUnlockedBadgeIds,
  extractRoomCodeFromInput,
  formatDurationClock,
  validateRoomAvailability,
} from '../utils/examLogic';
import { MascotAvatar } from '../components/common/MascotAvatar';
import { useToast } from '../components/common/Toast';
import { PracticeSession } from '../components/student/PracticeSession';
import { QrScannerModal } from '../components/student/QrScannerModal';
import { OnlineExamRunner } from '../components/student/OnlineExamRunner';

type StudentTab = 'path' | 'exams' | 'analytics';

const STAGE_ICONS = {
  brain: Brain,
  network: Network,
  globe: Globe,
  shield: Shield,
  code: Code2,
  palette: Palette,
};

const BADGE_ICONS = {
  sparkles: Sparkles,
  flame: Flame,
  target: Target,
  award: Award,
  code: Code2,
  checkCircle: CheckCircle2,
};

export function StudentWorkspace({
  initialRoomCode,
  onClearInitialRoom,
}: {
  initialRoomCode?: string | null;
  onClearInitialRoom?: () => void;
}) {
  const { profile, setLocalProfile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<StudentTab>(initialRoomCode ? 'exams' : 'path');
  const [questions, setQuestions] = useState<Question[]>(DEFAULT_QUESTIONS);
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const [achievements, setAchievements] = useState<UnlockedAchievement[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [myAttempts, setMyAttempts] = useState<ExamAttempt[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Practice session state
  const [practiceConfig, setPracticeConfig] = useState<{
    title: string;
    subtitle: string;
    questions: Question[];
    stageId?: number;
    xpReward: number;
    isReview?: boolean;
  } | null>(null);

  // Exam lobby & runner state
  const [roomInput, setRoomInput] = useState(initialRoomCode || '');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [activeExam, setActiveExam] = useState<{
    attempt: ExamAttempt;
    serverOffsetMs: number;
    resumed: boolean;
  } | null>(null);

  const loadAll = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    try {
      const [qRes, prog, ach, board, rRes, aRes] = await Promise.all([
        api.getPracticeQuestions().catch(() => ({ questions: DEFAULT_QUESTIONS })),
        fetchLearningProgress(profile.uid).catch(() => emptyProgress(profile.uid)),
        fetchAchievements(profile.uid).catch(() => []),
        fetchLeaderboard().catch(() => []),
        api.listRooms().catch(() => ({ rooms: [], serverNowMs: Date.now() })),
        api.getMyAttempts().catch(() => ({ attempts: [] })),
      ]);

      setQuestions(qRes.questions.length > 0 ? qRes.questions : DEFAULT_QUESTIONS);
      setProgress(prog);
      setAchievements(ach);
      setLeaderboard(board);
      setRooms(rRes.rooms);
      setMyAttempts(aRes.attempts);

      // Auto-recover if student reloaded page during an active exam
      const running = aRes.attempts.find((a) => a.status === 'in_progress');
      if (running && !initialRoomCode) {
        const detail = await api.getAttempt(running.id).catch(() => null);
        if (detail && detail.attempt.status === 'in_progress') {
          setActiveExam({
            attempt: detail.attempt,
            serverOffsetMs: detail.serverNowMs - Date.now(),
            resumed: true,
          });
        }
      }
    } finally {
      setLoadingData(false);
    }
  }, [profile, initialRoomCode]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Clear pending QR param after prefilling input
  useEffect(() => {
    if (initialRoomCode) {
      setRoomInput(initialRoomCode);
      setTab('exams');
      onClearInitialRoom?.();
    }
  }, [initialRoomCode, onClearInitialRoom]);

  const handleJoinRoom = useCallback(
    async (rawCode: string) => {
      const code = extractRoomCodeFromInput(rawCode);
      if (!code) {
        setRoomError('Vui lòng nhập mã phòng thi hợp lệ.');
        return;
      }
      setRoomError(null);
      setJoiningRoom(true);
      try {
        const res = await api.startExam({
          roomCodeOrId: code,
          studentName: profile?.displayName || 'Học sinh',
          className: profile?.className || '',
        });
        setActiveExam({
          attempt: res.attempt,
          serverOffsetMs: res.serverNowMs - Date.now(),
          resumed: res.resumed,
        });
        setQrOpen(false);
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Không thể tham gia phòng thi.');
      } finally {
        setJoiningRoom(false);
      }
    },
    [profile],
  );

  const handlePracticeComplete = useCallback(
    async (results: Array<{ questionId: string; topic: string; isCorrect: boolean }>) => {
      if (!profile || !progress || !practiceConfig) return;

      const correctCount = results.filter((r) => r.isCorrect).length;
      const accuracy = results.length > 0 ? Math.round((correctCount / results.length) * 100) : 0;
      const earnedXp = practiceConfig.isReview
        ? correctCount * 10
        : correctCount * 10 + (accuracy >= 60 ? practiceConfig.xpReward : 15);

      const answeredSet = new Set(progress.answeredQuestionIds);
      const correctSet = new Set(progress.correctQuestionIds);
      const wrongSet = new Set(progress.wrongQuestionIds);
      const topicStats = { ...(progress.topicStats || {}) };

      for (const r of results) {
        answeredSet.add(r.questionId);
        if (r.isCorrect) {
          correctSet.add(r.questionId);
          wrongSet.delete(r.questionId);
        } else {
          wrongSet.add(r.questionId);
        }
        const cur = topicStats[r.topic] || { answered: 0, correct: 0 };
        topicStats[r.topic] = {
          answered: cur.answered + 1,
          correct: cur.correct + (r.isCorrect ? 1 : 0),
        };
      }

      const completedStages = new Set(progress.completedStages);
      const stageScores = { ...(progress.stageScores || {}) };
      if (practiceConfig.stageId) {
        if (accuracy >= 60) completedStages.add(practiceConfig.stageId);
        stageScores[String(practiceConfig.stageId)] = Math.max(
          stageScores[String(practiceConfig.stageId)] || 0,
          accuracy,
        );
      }

      const nextProgress: LearningProgress = {
        userId: profile.uid,
        completedStages: Array.from(completedStages).sort((a, b) => a - b),
        stageScores,
        answeredQuestionIds: Array.from(answeredSet),
        correctQuestionIds: Array.from(correctSet),
        wrongQuestionIds: Array.from(wrongSet),
        topicStats,
        updatedAt: new Date().toISOString(),
      };
      setProgress(nextProgress);

      const today = new Date().toISOString().slice(0, 10);
      const nextStreak = calculateNextStreak(profile.streak, profile.lastActiveDate, today);
      const nextStats = {
        xp: profile.xp + earnedXp,
        streak: nextStreak,
        lastActiveDate: today,
        totalCompleted: nextProgress.answeredQuestionIds.length,
        correctCount: nextProgress.correctQuestionIds.length,
      };
      const updatedProfile = { ...profile, ...nextStats };
      setLocalProfile(() => updatedProfile);

      // Save to Firestore
      await Promise.allSettled([
        saveLearningProgress(nextProgress),
        updateUserStats(profile.uid, nextStats, updatedProfile),
      ]);

      // Check and unlock badges
      const submittedExamsCount = myAttempts.filter((a) => a.status === 'submitted').length;
      const unlockedIds = computeUnlockedBadgeIds({
        completedStages: nextProgress.completedStages,
        stageScores: nextProgress.stageScores,
        streak: nextStreak,
        submittedExamsCount,
      });
      const existingBadgeSet = new Set(achievements.map((a) => a.badgeId));
      const newBadges = BADGES.filter((b) => unlockedIds.includes(b.id) && !existingBadgeSet.has(b.id));

      for (const b of newBadges) {
        await unlockAchievement(profile.uid, b.id, b.title).catch(() => {});
        showToast(`Mở khóa huy hiệu mới: ${b.title}!`, 'success');
      }
      if (newBadges.length > 0) {
        setAchievements((prev) => [
          ...prev,
          ...newBadges.map((b) => ({
            badgeId: b.id,
            userId: profile.uid,
            title: b.title,
            unlockedAt: new Date().toISOString(),
          })),
        ]);
      }

      fetchLeaderboard().then(setLeaderboard).catch(() => {});
    },
    [profile, progress, practiceConfig, myAttempts, achievements, setLocalProfile, showToast],
  );

  const levelInfo = useMemo(() => calculateLevelFromXp(profile?.xp || 0), [profile?.xp]);
  const topicChartData = useMemo(() => buildTopicStatsArray(progress), [progress]);
  const wrongQuestions = useMemo(() => {
    const wrongSet = new Set(progress?.wrongQuestionIds || []);
    return questions.filter((q) => wrongSet.has(q.id));
  }, [questions, progress]);
  const unlockedBadgeSet = useMemo(() => new Set(achievements.map((a) => a.badgeId)), [achievements]);

  // If currently in active practice session
  if (practiceConfig) {
    return (
      <PracticeSession
        title={practiceConfig.title}
        subtitle={practiceConfig.subtitle}
        questions={practiceConfig.questions}
        xpReward={practiceConfig.xpReward}
        isReviewMode={practiceConfig.isReview}
        onExit={() => setPracticeConfig(null)}
        onComplete={handlePracticeComplete}
      />
    );
  }

  // If currently in active online exam
  if (activeExam) {
    return (
      <OnlineExamRunner
        initialAttempt={activeExam.attempt}
        serverOffsetMs={activeExam.serverOffsetMs}
        resumed={activeExam.resumed}
        onFinished={async (finished) => {
          setMyAttempts((prev) => [finished, ...prev.filter((a) => a.id !== finished.id)]);
          if (profile) {
            const existingBadgeSet = new Set(achievements.map((a) => a.badgeId));
            if (!existingBadgeSet.has('exam_challenger')) {
              await unlockAchievement(profile.uid, 'exam_challenger', 'Thí sinh tự tin').catch(() => {});
              setAchievements((prev) => [
                ...prev,
                {
                  badgeId: 'exam_challenger',
                  userId: profile.uid,
                  title: 'Thí sinh tự tin',
                  unlockedAt: new Date().toISOString(),
                },
              ]);
              showToast('Mở khóa huy hiệu: Thí sinh tự tin!', 'success');
            }
          }
        }}
        onExit={() => {
          setActiveExam(null);
          loadAll();
        }}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Compact Workspace Sub-Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 tracking-tight">
            Chào {profile?.displayName || 'bạn'}
          </h1>
          <p className="text-sm text-navy-600 mt-0.5">
            {profile?.className ? `Lớp ${profile.className} · ` : ''}Cấp {levelInfo.level} · {levelInfo.currentXp}/{levelInfo.nextLevelXp} XP tới cấp tiếp theo
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-xl self-start sm:self-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'path'}
            onClick={() => setTab('path')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'path' ? 'bg-white text-navy-900 shadow-xs' : 'text-navy-600 hover:text-navy-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Ôn tập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'exams'}
            onClick={() => setTab('exams')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'exams' ? 'bg-white text-navy-900 shadow-xs' : 'text-navy-600 hover:text-navy-900'
            }`}
          >
            <QrCode className="w-4 h-4" />
            Phòng thi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'analytics'}
            onClick={() => setTab('analytics')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'analytics' ? 'bg-white text-navy-900 shadow-xs' : 'text-navy-600 hover:text-navy-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Thống kê
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
        <div className="bg-white border border-border-hairline rounded-xl p-4">
          <div className="text-xs text-navy-600 mb-1">Câu đã hoàn thành</div>
          <div className="text-2xl font-extrabold text-navy-900 tabular-nums">
            {progress?.answeredQuestionIds.length || 0}
            <span className="text-sm font-medium text-navy-400">/{questions.length}</span>
          </div>
          <div className="mt-2 h-1.5 bg-surface-subtle rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-500 rounded-full"
              style={{
                width: `${Math.min(100, Math.round(((progress?.answeredQuestionIds.length || 0) / Math.max(1, questions.length)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="bg-white border border-border-hairline rounded-xl p-4">
          <div className="text-xs text-navy-600 mb-1">Điểm kinh nghiệm</div>
          <div className="text-2xl font-extrabold text-brand-700 tabular-nums flex items-center gap-1.5">
            <Sparkles className="w-5 h-5 text-brand-500" />
            {profile?.xp || 0} XP
          </div>
          <div className="text-xs text-navy-400 mt-1">Cấp độ {levelInfo.level}</div>
        </div>

        <div className="bg-white border border-border-hairline rounded-xl p-4">
          <div className="text-xs text-navy-600 mb-1">Chuỗi học tập</div>
          <div className="text-2xl font-extrabold text-amber-600 tabular-nums flex items-center gap-1.5">
            <Flame className="w-5 h-5 text-amber-500" />
            {profile?.streak || 0} ngày
          </div>
          <div className="text-xs text-navy-400 mt-1">Ôn đều mỗi ngày</div>
        </div>

        <div className="bg-white border border-border-hairline rounded-xl p-4">
          <div className="text-xs text-navy-600 mb-1">Câu cần ôn lại</div>
          <div className="text-2xl font-extrabold text-navy-900 tabular-nums">{wrongQuestions.length}</div>
          <div className="text-xs text-navy-400 mt-1">
            {wrongQuestions.length > 0 ? 'Bấm bên dưới để luyện lại' : 'Không còn câu sai'}
          </div>
        </div>
      </div>

      {loadingData ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-border-hairline rounded-xl animate-pulse" />
          ))}
        </div>
      ) : tab === 'path' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Duolingo-inspired 6-Stage Learning Path */}
          <div className="lg:col-span-8 bg-white border border-border-hairline rounded-2xl p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-6 border-b border-border-hairline">
              <div>
                <h2 className="text-xl font-bold text-navy-900">Lộ trình Tin học 12 – Học kỳ I</h2>
                <p className="text-sm text-navy-600">6 chặng kiến thức · Mỗi chặng 5 câu trắc nghiệm kèm giải thích</p>
              </div>
              {wrongQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPracticeConfig({
                      title: 'Ôn lại câu đã làm sai',
                      subtitle: 'Trả lời đúng để gỡ câu hỏi khỏi danh sách cần ôn',
                      questions: wrongQuestions,
                      xpReward: 20,
                      isReview: true,
                    })
                  }
                  className="btn-tactile-navy px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 self-start whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Ôn lại {wrongQuestions.length} câu sai
                </button>
              )}
            </div>

            <div className="relative space-y-5">
              {STAGES.map((stage, idx) => {
                const Icon = STAGE_ICONS[stage.iconName];
                const stageQuestions = questions.filter((q) => q.stageId === stage.id);
                const fallbackQuestions =
                  stageQuestions.length > 0 ? stageQuestions : questions.slice(idx * 5, idx * 5 + 5);
                const isDone = progress?.completedStages.includes(stage.id);
                const bestScore = progress?.stageScores?.[String(stage.id)] ?? 0;

                return (
                  <div
                    key={stage.id}
                    className={`flex flex-col sm:flex-row sm:items-center gap-4 p-4 sm:p-5 rounded-xl border transition-colors ${
                      isDone
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : idx === (progress?.completedStages.length || 0)
                          ? 'bg-white border-brand-500 ring-1 ring-brand-500/20'
                          : 'bg-surface-subtle/50 border-border-hairline'
                    }`}
                  >
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border-b-[3px] ${
                        isDone
                          ? 'bg-brand-500 border-brand-700 text-white'
                          : 'bg-navy-900 border-navy-800 text-white'
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="w-7 h-7" /> : <Icon className="w-6 h-6" />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-navy-600 mb-0.5">
                        <span className="font-mono font-semibold">{fallbackQuestions.length} câu</span>
                        <span aria-hidden="true">·</span>
                        <span>+{stage.xpReward} XP</span>
                        {bestScore > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-brand-700 tabular-nums">
                              Cao nhất {bestScore}%
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-navy-900">{stage.title}</h3>
                      <p className="text-sm text-navy-600 mt-0.5">{stage.description}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPracticeConfig({
                          title: stage.title,
                          subtitle: stage.topic,
                          questions: fallbackQuestions,
                          stageId: stage.id,
                          xpReward: stage.xpReward,
                        })
                      }
                      className={`px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        isDone ? 'btn-tactile-outline' : 'btn-tactile-primary'
                      }`}
                    >
                      <Play className="w-4 h-4" />
                      {isDone ? 'Luyện lại' : 'Bắt đầu'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Sidebar: Mascot Tip + Badges + Mini Open Rooms */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-border-hairline rounded-2xl p-5 flex items-start gap-3.5">
              <MascotAvatar mood={wrongQuestions.length > 0 ? 'thinking' : 'happy'} size="md" />
              <div>
                <h3 className="text-sm font-bold text-navy-900 mb-1">Gợi ý từ Bít</h3>
                <p className="text-sm text-navy-600 leading-relaxed">
                  {wrongQuestions.length > 0
                    ? `Bạn đang có ${wrongQuestions.length} câu trả lời sai. Hãy ôn lại ngay để giữ vững kiến thức trước khi vào phòng thi!`
                    : 'Mỗi ngày hoàn thành 1 chặng sẽ giúp duy trì chuỗi Streak và tích lũy thêm điểm XP.'}
                </p>
              </div>
            </div>

            <div className="bg-white border border-border-hairline rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-navy-900">Thành tích &amp; Huy hiệu</h3>
                <span className="text-xs font-mono text-navy-600 tabular-nums">
                  {unlockedBadgeSet.size}/{BADGES.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {BADGES.map((b) => {
                  const Icon = BADGE_ICONS[b.iconName];
                  const unlocked = unlockedBadgeSet.has(b.id);
                  return (
                    <div
                      key={b.id}
                      className={`p-3 rounded-xl border text-center ${
                        unlocked
                          ? 'bg-emerald-50 border-emerald-200 text-navy-900'
                          : 'bg-surface-subtle/60 border-border-hairline text-navy-400 opacity-75'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 mx-auto mb-1.5 ${unlocked ? 'text-brand-600' : 'text-navy-400'}`}
                      />
                      <div className="text-xs font-bold leading-tight">{b.title}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-border-hairline rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-navy-900">Phòng thi đang mở</h3>
                <button
                  type="button"
                  onClick={() => setTab('exams')}
                  className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer"
                >
                  Xem tất cả
                </button>
              </div>
              <div className="space-y-2.5">
                {rooms
                  .filter((r) => validateRoomAvailability(r).ok)
                  .slice(0, 2)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setTab('exams');
                        setRoomInput(r.code);
                      }}
                      className="w-full text-left p-3 rounded-xl border border-border-hairline hover:border-brand-500 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-mono font-bold text-brand-700">{r.code}</span>
                        <span className="text-navy-600">{r.durationMinutes} phút</span>
                      </div>
                      <div className="text-sm font-semibold text-navy-900 truncate">{r.examTitle}</div>
                    </button>
                  ))}
              </div>
            </div>
          </aside>
        </div>
      ) : tab === 'exams' ? (
        <div className="space-y-6">
          {/* Join Room by Code / QR Scanner */}
          <div className="bg-white border border-border-hairline rounded-2xl p-6 sm:p-8">
            <div className="max-w-2xl">
              <h2 className="text-xl font-bold text-navy-900 mb-1">Tham gia phòng thi trực tuyến</h2>
              <p className="text-sm text-navy-600 mb-5">
                Nhập mã phòng do giáo viên cung cấp hoặc quét mã QR bằng camera điện thoại.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleJoinRoom(roomInput);
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => {
                    setRoomInput(e.target.value.toUpperCase());
                    setRoomError(null);
                  }}
                  placeholder="Nhập mã phòng (VD: TIN12HK1)"
                  aria-label="Mã phòng thi"
                  className="flex-1 px-4 py-3 text-base font-mono uppercase rounded-xl border border-border-hairline bg-white focus:border-brand-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={joiningRoom}
                  className="btn-tactile-primary px-6 py-3 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {joiningRoom ? 'Đang vào...' : 'Vào phòng thi'}
                </button>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="btn-tactile-outline px-5 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  Quét mã QR
                </button>
              </form>

              {roomError && (
                <div role="alert" className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  {roomError}
                </div>
              )}
            </div>
          </div>

          {/* Open Rooms Table/Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-border-hairline rounded-2xl p-6">
              <h3 className="text-lg font-bold text-navy-900 mb-4">Danh sách phòng thi</h3>
              {rooms.length === 0 ? (
                <p className="text-sm text-navy-600 py-6 text-center">Hiện chưa có phòng thi nào được mở.</p>
              ) : (
                <div className="space-y-3">
                  {rooms.map((r) => {
                    const status = validateRoomAvailability(r);
                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-xl border border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-navy-600 mb-1">
                            <span className="font-mono font-bold text-navy-900">{r.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>{r.questionCount} câu</span>
                            <span aria-hidden="true">·</span>
                            <span>{r.durationMinutes} phút</span>
                            <span aria-hidden="true">·</span>
                            <span className={status.ok ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                              {status.ok ? 'Đang mở' : status.code === 'EXPIRED' ? 'Hết hạn' : 'Đã đóng'}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-navy-900">{r.examTitle}</div>
                        </div>
                        <button
                          type="button"
                          disabled={!status.ok || joiningRoom}
                          onClick={() => handleJoinRoom(r.code)}
                          className="btn-tactile-primary px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                        >
                          {status.ok ? 'Tham gia' : 'Đã khóa'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Attempt History */}
            <div className="lg:col-span-5 bg-white border border-border-hairline rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <History className="w-5 h-5 text-navy-600" />
                <h3 className="text-lg font-bold text-navy-900">Lịch sử làm bài</h3>
              </div>
              {myAttempts.length === 0 ? (
                <p className="text-sm text-navy-600 py-6 text-center">Bạn chưa có lượt làm bài thi nào.</p>
              ) : (
                <div className="space-y-3">
                  {myAttempts.map((a) => (
                    <div key={a.id} className="p-3.5 rounded-xl border border-border-hairline">
                      <div className="flex items-center justify-between gap-2 text-xs text-navy-600 mb-1">
                        <span className="font-mono font-bold">{a.roomCode}</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {formatDurationClock(a.timeSpentSeconds)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-navy-900 truncate">{a.examTitle}</div>
                      <div className="mt-1.5 flex items-center justify-between text-xs">
                        <span className="text-navy-600">
                          {a.status === 'submitted'
                            ? a.showResultMode === 'hidden'
                              ? 'Đã nộp (ẩn điểm)'
                              : `Điểm: ${a.score}/10 (${a.correctCount}/${a.totalQuestions})`
                            : 'Đang làm dở'}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const detail = await api.getAttempt(a.id).catch(() => null);
                            if (detail) {
                              setActiveExam({
                                attempt: detail.attempt,
                                serverOffsetMs: detail.serverNowMs - Date.now(),
                                resumed: a.status === 'in_progress',
                              });
                            }
                          }}
                          className="font-semibold text-brand-600 hover:underline cursor-pointer"
                        >
                          {a.status === 'in_progress' ? 'Tiếp tục' : 'Xem lại'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <QrScannerModal
            open={qrOpen}
            onClose={() => setQrOpen(false)}
            onDetected={(code) => {
              setRoomInput(code);
              setQrOpen(false);
              handleJoinRoom(code);
            }}
          />
        </div>
      ) : (
        /* Analytics & Leaderboard Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-border-hairline rounded-2xl p-6">
              <h2 className="text-lg font-bold text-navy-900 mb-1">Điểm mạnh &amp; điểm yếu theo chủ đề</h2>
              <p className="text-sm text-navy-600 mb-5">Tỷ lệ trả lời đúng (%) trong các chặng ôn tập</p>
              {topicChartData.length === 0 ? (
                <div className="py-12 text-center text-sm text-navy-600">
                  Hãy hoàn thành ít nhất một câu hỏi ôn tập để hiển thị biểu đồ thống kê.
                </div>
              ) : (
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topicChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2EBE5" />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12, fill: '#4A6074' }} unit="%" />
                      <YAxis
                        type="category"
                        dataKey="topic"
                        width={145}
                        tick={{ fontSize: 11, fill: '#0F2438' }}
                      />
                      <Tooltip formatter={(val) => [`${val ?? 0}%`, 'Độ chính xác']} />
                      <Bar dataKey="accuracy" fill="#16A34A" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-border-hairline rounded-2xl p-6">
              <h2 className="text-lg font-bold text-navy-900 mb-4">Tất cả huy hiệu</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {BADGES.map((b) => {
                  const Icon = BADGE_ICONS[b.iconName];
                  const unlocked = unlockedBadgeSet.has(b.id);
                  return (
                    <div
                      key={b.id}
                      className={`p-4 rounded-xl border flex items-start gap-3 ${
                        unlocked ? 'bg-emerald-50 border-emerald-200' : 'bg-surface-subtle/50 border-border-hairline opacity-70'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          unlocked ? 'bg-brand-500 text-white' : 'bg-white text-navy-400 border border-border-hairline'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-navy-900 flex items-center gap-1.5">
                          {b.title}
                          {!unlocked && <Lock className="w-3.5 h-3.5 text-navy-400" />}
                        </div>
                        <p className="text-xs text-navy-600 mt-0.5">{b.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-border-hairline rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-bold text-navy-900">Bảng xếp hạng XP</h2>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-sm text-navy-600 py-8 text-center">
                Chưa có dữ liệu xếp hạng. Hoàn thành chặng đầu tiên để ghi danh!
              </p>
            ) : (
              <div className="divide-y divide-border-hairline">
                {leaderboard.map((entry, idx) => (
                  <div
                    key={entry.uid}
                    className={`py-3 flex items-center gap-3 ${
                      entry.uid === profile?.uid ? 'bg-brand-50/60 -mx-3 px-3 rounded-lg' : ''
                    }`}
                  >
                    <span className="w-7 text-center font-mono text-sm font-bold text-navy-600 tabular-nums">
                      #{idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-navy-900 truncate">
                        {entry.displayName}
                        {entry.uid === profile?.uid ? ' (Bạn)' : ''}
                      </div>
                      <div className="text-xs text-navy-600">
                        {entry.className ? `Lớp ${entry.className} · ` : ''}Chuỗi {entry.streak} ngày
                      </div>
                    </div>
                    <span className="text-sm font-extrabold font-mono text-brand-700 tabular-nums shrink-0">
                      {entry.xp} XP
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
