export type UserRole = 'student' | 'teacher';

export type DifficultyLevel = 'nhan_biet' | 'thong_hieu' | 'van_dung';

export type QuestionScope = 'practice' | 'exam';

export type ShowResultMode = 'hidden' | 'score_only' | 'score_and_review';

export type RoomStatus = 'open' | 'closed';

export type AttemptStatus = 'in_progress' | 'submitted' | 'expired';

export type ParticipantStatus = 'joined' | 'in_progress' | 'submitted';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  className?: string;
  photoURL?: string;
  xp: number;
  streak: number;
  lastActiveDate?: string;
  totalCompleted: number;
  correctCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  className?: string;
  xp: number;
  streak: number;
  totalCompleted: number;
  correctCount: number;
  updatedAt?: string;
}

export interface StageDefinition {
  id: number;
  title: string;
  shortTitle: string;
  topic: string;
  description: string;
  iconName: 'brain' | 'network' | 'globe' | 'shield' | 'code' | 'palette';
  xpReward: number;
}

export interface Question {
  id: string;
  stageId?: number;
  topic: string;
  difficulty: DifficultyLevel;
  scope: QuestionScope;
  prompt: string;
  codeSnippet?: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SanitizedQuestion {
  id: string;
  topic: string;
  difficulty: DifficultyLevel;
  prompt: string;
  codeSnippet?: string;
  options: [string, string, string, string];
}

export interface Exam {
  id: string;
  title: string;
  description?: string;
  durationMinutes: number;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showResultMode: ShowResultMode;
  questionIds: string[];
  teacherId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamRoom {
  id: string;
  code: string;
  examId: string;
  examTitle: string;
  teacherId: string;
  status: RoomStatus;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showResultMode: ShowResultMode;
  questionCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RoomParticipant {
  roomId: string;
  userId: string;
  studentName: string;
  className?: string;
  status: ParticipantStatus;
  attemptCount: number;
  bestScore: number;
  latestAttemptId?: string;
  updatedAt?: string;
}

export interface AnswerRecord {
  questionId: string;
  userId: string;
  selectedIndex: number; // -1 means unanswered
  flagged: boolean;
  updatedAt?: string;
}

export interface GradedQuestionReview {
  questionId: string;
  prompt: string;
  codeSnippet?: string;
  options: [string, string, string, string];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  topic: string;
}

export interface ExamAttempt {
  id: string;
  roomId: string;
  roomCode: string;
  examId: string;
  examTitle: string;
  userId: string;
  studentName: string;
  className?: string;
  status: AttemptStatus;
  attemptNumber: number;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string;
  score: number; // 0..10 scale
  correctCount: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  showResultMode?: ShowResultMode;
  questions?: SanitizedQuestion[];
  answers?: Record<string, number>;
  flaggedIds?: string[];
  review?: GradedQuestionReview[];
  updatedAt?: string;
}

export interface TopicStat {
  topic: string;
  answered: number;
  correct: number;
  accuracy: number;
}

export interface LearningProgress {
  userId: string;
  completedStages: number[];
  stageScores: Record<string, number>;
  wrongQuestionIds: string[];
  answeredQuestionIds: string[];
  correctQuestionIds: string[];
  topicStats: Record<string, { answered: number; correct: number }>;
  updatedAt?: string;
}

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  category: 'progress' | 'streak' | 'mastery' | 'exam';
  iconName: 'sparkles' | 'flame' | 'target' | 'award' | 'code' | 'checkCircle';
}

export interface UnlockedAchievement {
  badgeId: string;
  userId: string;
  title: string;
  unlockedAt: string;
}

export interface RoomAnalyticsSummary {
  roomId: string;
  roomCode: string;
  examTitle: string;
  totalParticipants: number;
  inProgressCount: number;
  submittedCount: number;
  averageScore: number;
  averageTimeSeconds: number;
  averageAccuracy: number;
  wrongQuestions: Array<{
    questionId: string;
    prompt: string;
    topic: string;
    wrongCount: number;
    totalAnswered: number;
    wrongRate: number;
  }>;
  scoreDistribution: Array<{ bucket: string; count: number }>;
}
