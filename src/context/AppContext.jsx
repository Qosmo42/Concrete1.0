import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  checkHealth,
  uploadDocument,
  toggleDocument,
  deleteDocument,
  aiTimetable,
  authMe,
  getAuthToken,
  clearAuthToken,
} from '../api/client';
import {
  getDefaultSemesterForYear,
  getRecommendedSubjects,
  getSemestersForYear,
} from '../data/pecStudyData';

const STORAGE_KEY = 'pec_saarthi_v1';

const VALID_VIEWS = new Set([
  'dashboard',
  'study-room',
  'group-study',
  'cgpa-roadmap',
  'daily-tracker',
  'pyq-bank',
  'sources',
  'settings',
]);

const VALID_MOODS = new Set(['warm', 'creative', 'minimal', 'astral']);

function toFiniteNumber(val, fallback, min = -Infinity, max = Infinity) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function getLetterGrade(gradePoint) {
  const gp = Number(gradePoint);
  if (!Number.isFinite(gp)) return 'B';
  if (gp >= 9.2) return 'A+';
  if (gp >= 8.5) return 'A';
  if (gp >= 7.8) return 'A-';
  if (gp >= 7.0) return 'B+';
  if (gp >= 6.0) return 'B';
  if (gp >= 5.0) return 'C';
  return 'D';
}

export function computeSubjectGradePoint(subject) {
  const readiness = toFiniteNumber(subject?.readiness, 60, 0, 100);
  const quizScorePct = toFiniteNumber(subject?.quizScorePct, readiness, 0, 100);
  const pyqCoveragePct = toFiniteNumber(subject?.pyqCoveragePct, Math.max(0, readiness - 10), 0, 100);
  const mastery = toFiniteNumber(
    0.45 * readiness + 0.3 * quizScorePct + 0.25 * pyqCoveragePct,
    0,
    0,
    100
  );
  const gradePoint = Number(toFiniteNumber(4.0 + (mastery / 100) * 6.0, 4.0, 4.0, 10.0).toFixed(2));
  const letterGrade = getLetterGrade(gradePoint);
  return { mastery: Number(mastery.toFixed(1)), gradePoint, letterGrade };
}

export function computeCreditWeightedSgpa(subjects) {
  if (!Array.isArray(subjects) || subjects.length === 0) return 0;
  let totalCredits = 0;
  let weightedSum = 0;
  for (const sub of subjects) {
    const credits = toFiniteNumber(sub?.credits, 4, 0.5, 12);
    const { gradePoint } = computeSubjectGradePoint(sub);
    totalCredits += credits;
    weightedSum += credits * gradePoint;
  }
  if (totalCredits <= 0) return 0;
  return Number((weightedSum / totalCredits).toFixed(2));
}

export function computeSubjectMaxUpside(subject, allSubjects) {
  const totalCredits = (allSubjects || []).reduce(
    (sum, s) => sum + toFiniteNumber(s?.credits, 4, 0.5, 12),
    0
  );
  if (totalCredits <= 0) return 0;
  const credits = toFiniteNumber(subject?.credits, 4, 0.5, 12);
  const { gradePoint } = computeSubjectGradePoint(subject);
  return Number((((10.0 - gradePoint) * credits) / totalCredits).toFixed(2));
}

function inferSubjectCode(subjects, explicitCode, label = '', id = '') {
  const upperExplicit = (explicitCode || '').trim().toUpperCase();
  if (upperExplicit && subjects.some((s) => s.code.toUpperCase() === upperExplicit)) {
    return upperExplicit;
  }
  const haystack = `${label || ''} ${id || ''}`.toUpperCase();
  for (const sub of subjects) {
    const compact = sub.code.replace('-', '');
    if (haystack.includes(sub.code.toUpperCase()) || haystack.includes(compact)) {
      return sub.code;
    }
  }
  if (id.startsWith('ph-')) return 'PH-101';
  if (id.startsWith('es-')) return 'ES-2305';
  if (id.startsWith('cs-')) return 'CS-101';
  if (id.startsWith('ma-')) return 'MA-101';
  return null;
}

function normalizeSubject(sub, fallback = {}) {
  const readiness = toFiniteNumber(sub?.readiness, fallback.readiness ?? 65, 0, 100);
  const credits = toFiniteNumber(sub?.credits, fallback.credits ?? 4, 0.5, 12);
  const quizScorePct = toFiniteNumber(sub?.quizScorePct, fallback.quizScorePct ?? readiness, 0, 100);
  const pyqCoveragePct = toFiniteNumber(
    sub?.pyqCoveragePct,
    fallback.pyqCoveragePct ?? Math.max(0, readiness - 10),
    0,
    100
  );
  const next = {
    ...fallback,
    ...sub,
    credits,
    readiness,
    quizScorePct,
    pyqCoveragePct,
  };
  const { gradePoint, letterGrade } = computeSubjectGradePoint(next);
  return {
    ...next,
    gradePoint,
    currentGrade: letterGrade,
  };
}

export const DEFAULT_SUBJECTS = [
  {
    code: 'PH-101',
    name: 'Engineering Physics',
    credits: 4,
    readiness: 72,
    quizScorePct: 76,
    pyqCoveragePct: 60,
    currentGrade: 'A-',
    predictedGrade: 'A',
    cgpaImpact: 0.45,
    pecPackActive: true,
    pdfCount: 6,
    pyqYears: 5,
    color: '#C2410C',
  },
  {
    code: 'ES-2305',
    name: 'Basic Electrical & Electronics',
    credits: 4,
    readiness: 58,
    quizScorePct: 64,
    pyqCoveragePct: 45,
    currentGrade: 'B+',
    predictedGrade: 'A-',
    cgpaImpact: 0.65,
    pecPackActive: true,
    pdfCount: 5,
    pyqYears: 4,
    color: '#B45309',
  },
  {
    code: 'CS-101',
    name: 'Programming in C++',
    credits: 4,
    readiness: 84,
    quizScorePct: 88,
    pyqCoveragePct: 75,
    currentGrade: 'A',
    predictedGrade: 'A+',
    cgpaImpact: 0.26,
    pecPackActive: true,
    pdfCount: 4,
    pyqYears: 5,
    color: '#15803D',
  },
  {
    code: 'MA-101',
    name: 'Calculus & Linear Algebra',
    credits: 4,
    readiness: 64,
    quizScorePct: 70,
    pyqCoveragePct: 50,
    currentGrade: 'B+',
    predictedGrade: 'A-',
    cgpaImpact: 0.57,
    pecPackActive: true,
    pdfCount: 5,
    pyqYears: 4,
    color: '#2563EB',
  },
];

export const DEFAULT_PROFILE = {
  name: 'Parth Sharma',
  email: '',
  rollNo: '25103042',
  year: '1st Year',
  semester: 'Sem 1',
  branch: 'CSE',
  targetCgpa: 9.0,
  currentCgpa: computeCreditWeightedSgpa(DEFAULT_SUBJECTS),
  examName: 'End-Sem',
  examType: 'End-Sem',
  examDate: '2027-01-08',
  dailyHours: 4,
  streakDays: 6,
  onboardingComplete: false,
};

export const DEFAULT_TODAY_BLOCKS = [
  {
    id: 'blk-1',
    subjectCode: 'CS-101',
    title: 'Python Recursion & Sorting Trace',
    timeRange: '10:00–11:00 AM',
    durationMins: 60,
    type: 'Revision',
    status: 'completed',
    completed: true,
    impact: '+0.08 CGPA',
  },
  {
    id: 'blk-2',
    subjectCode: 'MA-101',
    title: 'Eigenvalues & Cayley-Hamilton PYQs',
    timeRange: '2:00–3:15 PM',
    durationMins: 75,
    type: 'PYQ Drill',
    status: 'completed',
    completed: true,
    impact: '+0.06 CGPA',
  },
  {
    id: 'blk-3',
    subjectCode: 'PH-101',
    title: "PH-101 Maxwell's Equations",
    timeRange: '5:00–6:00 PM',
    durationMins: 60,
    type: 'Active Now',
    status: 'active',
    completed: false,
    impact: '+0.10 CGPA',
  },
  {
    id: 'blk-4',
    subjectCode: 'ES-2305',
    title: "Thevenin's & Norton's Theorems",
    timeRange: '7:30–8:30 PM',
    durationMins: 60,
    type: 'Concept Deep-Dive',
    status: 'upcoming',
    completed: false,
    impact: '+0.12 CGPA',
  },
  {
    id: 'blk-5',
    subjectCode: 'PH-101',
    title: 'Laser & Fiber Optics Flashcard Sprint',
    timeRange: '9:30–10:15 PM',
    durationMins: 45,
    type: 'Flashcards',
    status: 'upcoming',
    completed: false,
    impact: '+0.05 CGPA',
  },
];

export const DEFAULT_PERSONAL_FILES = [
  {
    id: 'file-1',
    name: 'My_Class_Notes_Unit2.pdf',
    pages: 18,
    subjectCode: 'PH-101',
    size: '2.4 MB',
    uploadedAt: '2026-12-17',
    indexed: true,
    active: true,
  },
  {
    id: 'file-2',
    name: 'Prof_Important_Questions.pdf',
    pages: 9,
    subjectCode: 'ES-2305',
    size: '1.1 MB',
    uploadedAt: '2026-12-18',
    indexed: true,
    active: true,
  },
];

function buildFreshBlocksForSubjects(subjects = []) {
  const valid = Array.isArray(subjects) && subjects.length > 0 ? subjects : DEFAULT_SUBJECTS;
  const SLOT_TEMPLATES = [
    { timeRange: '10:00–11:00 AM', durationMins: 60, type: 'Active Now', suffix: 'Core Concepts & Derivations', impact: '+0.12 CGPA' },
    { timeRange: '2:00–3:15 PM', durationMins: 75, type: 'PYQ Drill', suffix: 'High-Yield PYQ Practice', impact: '+0.10 CGPA' },
    { timeRange: '5:00–6:00 PM', durationMins: 60, type: 'Concept Deep-Dive', suffix: 'Numericals & Problem Set', impact: '+0.09 CGPA' },
    { timeRange: '7:30–8:30 PM', durationMins: 60, type: 'Revision', suffix: 'Formula & Concept Revision', impact: '+0.08 CGPA' },
  ];
  const sortedSubs = [...valid].sort((a, b) => (a.readiness ?? 50) - (b.readiness ?? 50));
  return SLOT_TEMPLATES.map((slot, idx) => {
    const sub = sortedSubs[idx % sortedSubs.length];
    return {
      id: `blk-onboard-${idx + 1}`,
      subjectCode: sub.code,
      title: `${sub.name} — ${slot.suffix}`,
      timeRange: slot.timeRange,
      durationMins: slot.durationMins,
      type: slot.type,
      status: idx === 0 ? 'active' : 'upcoming',
      completed: false,
      impact: slot.impact,
    };
  });
}

function buildCgpaHistory(currentCgpa = 7.8, targetCgpa = 9.0) {
  const actualStart = Number((Math.max(5.5, currentCgpa - 1.0)).toFixed(2));
  const step = (currentCgpa - actualStart) / 5;
  const actualPoints = [
    { week: 'W1', label: 'Nov 10', actual: Number(actualStart.toFixed(2)), projected: null, milestone: 'Baseline Test' },
    { week: 'W2', label: 'Nov 17', actual: Number((actualStart + step * 1.1).toFixed(2)), projected: null, milestone: 'CS-101 Quiz 1' },
    { week: 'W3', label: 'Nov 24', actual: Number((actualStart + step * 2.0).toFixed(2)), projected: null, milestone: 'MA-101 Tutorial' },
    { week: 'W4', label: 'Dec 01', actual: Number((actualStart + step * 3.1).toFixed(2)), projected: null, milestone: 'PH-101 Lab Eval' },
    { week: 'W5', label: 'Dec 08', actual: Number((actualStart + step * 4.0).toFixed(2)), projected: null, milestone: 'ES-2305 PYQ Set' },
    { week: 'W6', label: 'Today', actual: Number(currentCgpa.toFixed(2)), projected: Number(currentCgpa.toFixed(2)), milestone: 'Current Estimate' },
  ];

  const remaining = Math.max(0.2, targetCgpa - currentCgpa);
  const projectedPoints = [
    { week: 'W7', label: 'Dec 26', actual: null, projected: Number(Math.min(10, currentCgpa + remaining * 0.35).toFixed(2)), milestone: 'Units 1–3 Lock' },
    { week: 'W8', label: 'Jan 02', actual: null, projected: Number(Math.min(10, currentCgpa + remaining * 0.72).toFixed(2)), milestone: 'Full Mock PYQs' },
    { week: 'Exam', label: 'Jan 08', actual: null, projected: Number(Math.min(10, targetCgpa).toFixed(2)), milestone: 'End-Sem Target' },
  ];

  return [...actualPoints, ...projectedPoints];
}

export function createSeedState() {
  return {
    profile: { ...DEFAULT_PROFILE },
    subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
    todayBlocks: DEFAULT_TODAY_BLOCKS.map((b) => ({ ...b })),
    personalFiles: DEFAULT_PERSONAL_FILES.map((f) => ({ ...f })),
    solvedPyqIds: ['ph-pyq-1', 'cs-pyq-1'],
    subjectMarks: {},
    attendance: {},
    cgpaHistory: buildCgpaHistory(DEFAULT_PROFILE.currentCgpa, DEFAULT_PROFILE.targetCgpa),
    cgpaBoostLog: [],
    theme: 'light',
    studyMood: 'warm',
    astralTrailEnabled: true,
    activeView: 'dashboard',
    sidebarOpen: true,
    examRadarOpen: false,
    activeStudyContext: {
      subjectCode: 'PH-101',
      topic: "Maxwell's Equations",
    },
  };
}

/**
 * Storage adapter helpers — replace with FastAPI fetch calls in future steps
 * without rewriting consuming UI components.
 */
function loadPersistedState() {
  const seed = createSeedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return seed;

    const rawProfile = parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : {};
    const resolvedYear = rawProfile.year || seed.profile.year;
    const validSems = getSemestersForYear(resolvedYear);
    const resolvedSemester = validSems.includes(rawProfile.semester)
      ? rawProfile.semester
      : getDefaultSemesterForYear(resolvedYear);

    const safeProfile = {
      ...seed.profile,
      ...rawProfile,
      year: resolvedYear,
      semester: resolvedSemester,
      currentCgpa: toFiniteNumber(rawProfile.currentCgpa, seed.profile.currentCgpa, 0, 10),
      targetCgpa: toFiniteNumber(rawProfile.targetCgpa, seed.profile.targetCgpa, 0, 10),
      dailyHours: toFiniteNumber(rawProfile.dailyHours, seed.profile.dailyHours, 1, 16),
      streakDays: toFiniteNumber(rawProfile.streakDays, seed.profile.streakDays, 0, 9999),
      examName: rawProfile.examName || rawProfile.examType || seed.profile.examName,
      examDate: typeof rawProfile.examDate === 'string' ? rawProfile.examDate : seed.profile.examDate,
      onboardingComplete: Boolean(rawProfile.onboardingComplete),
    };

    const rawSubjects =
      Array.isArray(parsed.subjects) && parsed.subjects.length > 0
        ? parsed.subjects.filter((s) => s && typeof s.code === 'string' && typeof s.name === 'string')
        : seed.subjects;

    const defaultByCode = new Map(DEFAULT_SUBJECTS.map((s) => [s.code, s]));
    const safeSubjects = (rawSubjects.length > 0 ? rawSubjects : seed.subjects).map((s) =>
      normalizeSubject(s, defaultByCode.get(s.code) || {})
    );

    const computedSgpa = computeCreditWeightedSgpa(safeSubjects);
    safeProfile.currentCgpa = computedSgpa;

    const rawBlocks =
      Array.isArray(parsed.todayBlocks) && parsed.todayBlocks.length > 0
        ? parsed.todayBlocks.filter((b) => b && typeof b.id === 'string' && typeof b.title === 'string')
        : seed.todayBlocks;
    const enrolledCodeSet = new Set(safeSubjects.map((s) => s.code));
    const blocksMatchEnrolled = rawBlocks.some((b) => enrolledCodeSet.has(b.subjectCode));
    const safeBlocks =
      rawBlocks.length > 0 && blocksMatchEnrolled
        ? rawBlocks
        : buildFreshBlocksForSubjects(safeSubjects);

    const safeFiles = Array.isArray(parsed.personalFiles)
      ? parsed.personalFiles.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
      : seed.personalFiles;

    const safeSolvedPyqs = Array.isArray(parsed.solvedPyqIds)
      ? parsed.solvedPyqIds.filter((id) => typeof id === 'string')
      : seed.solvedPyqIds;

    const safeHistory =
      Array.isArray(parsed.cgpaHistory) && parsed.cgpaHistory.length > 0
        ? parsed.cgpaHistory
        : buildCgpaHistory(safeProfile.currentCgpa, safeProfile.targetCgpa);

    return {
      ...seed,
      ...parsed,
      profile: safeProfile,
      subjects: safeSubjects.length > 0 ? safeSubjects : seed.subjects,
      todayBlocks: safeBlocks.length > 0 ? safeBlocks : seed.todayBlocks,
      personalFiles: safeFiles,
      solvedPyqIds: safeSolvedPyqs,
      subjectMarks:
        parsed.subjectMarks && typeof parsed.subjectMarks === 'object' ? parsed.subjectMarks : {},
      attendance:
        parsed.attendance && typeof parsed.attendance === 'object' ? parsed.attendance : {},
      cgpaHistory: safeHistory,
      cgpaBoostLog: Array.isArray(parsed.cgpaBoostLog) ? parsed.cgpaBoostLog : [],
      activeView: VALID_VIEWS.has(parsed.activeView) ? parsed.activeView : 'dashboard',
      activeStudyContext: {
        ...seed.activeStudyContext,
        ...(parsed.activeStudyContext && typeof parsed.activeStudyContext === 'object'
          ? parsed.activeStudyContext
          : {}),
      },
      // Always honor explicit values if present, otherwise use clean defaults
      theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : 'light',
      studyMood: VALID_MOODS.has(parsed.studyMood) ? parsed.studyMood : 'warm',
      astralTrailEnabled:
        typeof parsed.astralTrailEnabled === 'boolean' ? parsed.astralTrailEnabled : true,
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : true,
      examRadarOpen: typeof parsed.examRadarOpen === 'boolean' ? parsed.examRadarOpen : false,
    };
  } catch {
    return seed;
  }
}

function persistState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Gracefully ignore storage quota / privacy mode errors
  }
}

const AppContext = createContext(null);

function readInitialRoomParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return code || null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }) {
  const [state, setState] = useState(() => {
    const loaded = loadPersistedState();
    const roomParam = readInitialRoomParam();
    if (roomParam) {
      return {
        ...loaded,
        profile: { ...loaded.profile, onboardingComplete: true },
        activeView: 'group-study',
      };
    }
    return loaded;
  });

  const [pendingRoomCode, setPendingRoomCode] = useState(readInitialRoomParam);
  const [authUser, setAuthUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [backendStatus, setBackendStatus] = useState({
    online: false,
    geminiConfigured: false,
    model: '',
  });
  const backendOnlineRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    persistState(state);
  }, [state]);

  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    if (!token) return undefined;
    authMe(token)
      .then((res) => {
        if (!active || !res?.user) return;
        setAuthUser(res.user);
        setState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            name: res.user.name || prev.profile.name,
            email: res.user.email || prev.profile.email || '',
            rollNo: res.user.rollNo || prev.profile.rollNo,
          },
        }));
      })
      .catch(() => {
        if (!active) return;
        clearAuthToken();
        setAuthUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const openAuthModal = useCallback((mode = 'login') => {
    setAuthModalMode(mode === 'signup' ? 'signup' : 'login');
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const continueAsGuest = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const applyAuthenticatedUser = useCallback((user) => {
    if (!user) return;
    setAuthUser(user);
    setAuthModalOpen(false);
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        name: user.name || prev.profile.name,
        email: user.email || '',
        rollNo: user.rollNo || prev.profile.rollNo,
        year: user.year || prev.profile.year,
        branch: user.branch || prev.profile.branch,
      },
    }));
  }, []);

  const signOut = useCallback(() => {
    clearAuthToken();
    setAuthUser(null);
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        email: '',
      },
    }));
  }, []);

  useEffect(() => {
    let active = true;
    checkHealth()
      .then((info) => {
        if (!active) return;
        const nextStatus = {
          online: info?.status === 'ok',
          geminiConfigured: Boolean(info?.gemini_configured),
          model: info?.gemini_model || '',
        };
        backendOnlineRef.current = nextStatus.online;
        setBackendStatus(nextStatus);
      })
      .catch(() => {
        if (!active) return;
        backendOnlineRef.current = false;
        setBackendStatus({ online: false, geminiConfigured: false, model: '' });
      });
    return () => {
      active = false;
    };
  }, []);

  const clearPendingRoomCode = useCallback(() => {
    setPendingRoomCode(null);
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', state.theme || 'light');
    }
  }, [state.theme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-mood', state.studyMood || 'warm');
    }
  }, [state.studyMood]);

  const setTheme = useCallback((nextTheme) => {
    setState((prev) => ({
      ...prev,
      theme: nextTheme === 'dark' ? 'dark' : 'light',
    }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const setStudyMood = useCallback((nextMood) => {
    const resolved = VALID_MOODS.has(nextMood) ? nextMood : 'warm';
    setState((prev) => ({
      ...prev,
      studyMood: resolved,
      theme: resolved === 'astral' && prev.studyMood !== 'astral' ? 'dark' : prev.theme,
    }));
  }, []);

  const toggleAstralTrail = useCallback(() => {
    setState((prev) => ({
      ...prev,
      astralTrailEnabled: !prev.astralTrailEnabled,
    }));
  }, []);

  const setActiveView = useCallback((view) => {
    setState((prev) => ({ ...prev, activeView: view }));
  }, []);

  const setSidebarOpen = useCallback((open) => {
    setState((prev) => ({ ...prev, sidebarOpen: Boolean(open) }));
  }, []);

  const toggleSidebar = useCallback(() => {
    setState((prev) => ({ ...prev, sidebarOpen: !prev.sidebarOpen }));
  }, []);

  const setExamRadarOpen = useCallback((open) => {
    setState((prev) => ({ ...prev, examRadarOpen: Boolean(open) }));
  }, []);

  const toggleExamRadar = useCallback(() => {
    setState((prev) => ({ ...prev, examRadarOpen: !prev.examRadarOpen }));
  }, []);

  const toggleFocusMode = useCallback(() => {
    setState((prev) => {
      const currentlyFocused = !prev.sidebarOpen && !prev.examRadarOpen;
      if (currentlyFocused) {
        return { ...prev, sidebarOpen: true, examRadarOpen: false };
      }
      return { ...prev, sidebarOpen: false, examRadarOpen: false };
    });
  }, []);

  const toggleBlock = useCallback((id) => {
    setState((prev) => {
      const target = prev.todayBlocks.find((b) => b.id === id);
      if (!target) return prev;
      const willComplete = !target.completed;
      const nextBlocks = prev.todayBlocks.map((block) =>
        block.id === id
          ? {
              ...block,
              completed: willComplete,
              status: willComplete ? 'completed' : block.type === 'Active Now' ? 'active' : 'upcoming',
            }
          : block
      );
      const deltaReadiness = willComplete ? 4 : -4;
      const nextSubjects = prev.subjects.map((sub) =>
        sub.code === target.subjectCode
          ? normalizeSubject(
              { ...sub, readiness: toFiniteNumber(sub.readiness + deltaReadiness, sub.readiness, 0, 100) },
              sub
            )
          : sub
      );
      const nextCgpa = computeCreditWeightedSgpa(nextSubjects);
      const nextHistory = prev.cgpaHistory.map((pt) =>
        pt.week === 'W6' ? { ...pt, actual: nextCgpa, projected: nextCgpa } : pt
      );
      return {
        ...prev,
        todayBlocks: nextBlocks,
        subjects: nextSubjects,
        profile: { ...prev.profile, currentCgpa: nextCgpa },
        cgpaHistory: nextHistory,
      };
    });
  }, []);

  const addTodayBlock = useCallback(({ subjectCode, title, timeRange, durationMins = 60, type = 'Study Session' }) => {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle) return null;
    const newBlock = {
      id: `blk-${Date.now()}`,
      subjectCode: subjectCode || 'PH-101',
      title: cleanTitle,
      timeRange: (timeRange || '8:30–9:30 PM').trim(),
      durationMins: Number(durationMins) || 60,
      type,
      status: 'upcoming',
      completed: false,
      impact: '+0.08 CGPA',
    };
    setState((prev) => ({
      ...prev,
      todayBlocks: [...prev.todayBlocks, newBlock],
    }));
    return newBlock;
  }, []);

  const regenerateTodayBlocks = useCallback(async () => {
    const TOPIC_POOL = {
      'ES-2305': [
        { title: "Thevenin's & Norton's High-Yield PYQs", type: 'PYQ Drill', impact: '+0.14 SGPA', durationMins: 60 },
        { title: 'Series RLC Resonance & Q-Factor', type: 'Concept Deep-Dive', impact: '+0.11 SGPA', durationMins: 50 },
        { title: 'Superposition Numericals Sprint', type: 'Revision', impact: '+0.09 SGPA', durationMins: 45 },
      ],
      'MA-101': [
        { title: 'Cayley-Hamilton & Inverse Proofs', type: 'PYQ Drill', impact: '+0.12 SGPA', durationMins: 60 },
        { title: 'Gauss Divergence & Stokes Practice', type: 'Concept Deep-Dive', impact: '+0.10 SGPA', durationMins: 55 },
        { title: 'Eigenvalue Short-Cut Revision', type: 'Flashcards', impact: '+0.07 SGPA', durationMins: 40 },
      ],
      'PH-101': [
        { title: "Maxwell's Equations Derivation Set", type: 'Concept Deep-Dive', impact: '+0.11 SGPA', durationMins: 60 },
        { title: 'Displacement Current & Poynting Vector', type: 'PYQ Drill', impact: '+0.09 SGPA', durationMins: 45 },
        { title: 'Fiber Optics NA Flashcard Sprint', type: 'Flashcards', impact: '+0.06 SGPA', durationMins: 40 },
      ],
      'CS-101': [
        { title: 'Python Recursion & Sorting PYQ Trace', type: 'PYQ Drill', impact: '+0.10 SGPA', durationMins: 50 },
        { title: 'NumPy, OOP & Tkinter Dry-Run Drill', type: 'Revision', impact: '+0.08 SGPA', durationMins: 45 },
      ],
    };
    const TIME_SLOTS = ['5:00–6:00 PM', '6:30–7:30 PM', '8:15–9:05 PM', '9:30–10:15 PM'];

    const snapshot = stateRef.current;
    const completedSnapshot = snapshot.todayBlocks.filter((b) => b.completed);
    const completedTitles = completedSnapshot.map((b) => b.title);
    const examsPayload = snapshot.profile.examDate
      ? [
          {
            name: `${snapshot.profile.examType || 'End-Sem'} Exams`,
            type: snapshot.profile.examType || 'End-Sem',
            date: snapshot.profile.examDate,
          },
        ]
      : [];

    try {
      const result = await aiTimetable({
        subjects: snapshot.subjects,
        exams: examsPayload,
        targetCgpa: snapshot.profile.targetCgpa,
        dailyHours: snapshot.profile.dailyHours,
        completedTitles,
      });

      if (result && Array.isArray(result.blocks) && result.blocks.length > 0) {
        const stamp = Date.now();
        const mappedBlocks = result.blocks.slice(0, 4).map((b, idx) => ({
          id: `blk-ai-${stamp}-${idx}`,
          subjectCode: b.subjectCode || snapshot.subjects[0]?.code || 'PH-101',
          title: String(b.title || 'Priority Study Session').trim(),
          timeRange: b.timeRange || TIME_SLOTS[idx % TIME_SLOTS.length],
          durationMins: Number(b.durationMins) || 50,
          type: idx === 0 ? 'Active Now' : b.type || 'PYQ Drill',
          status: idx === 0 ? 'active' : 'upcoming',
          completed: false,
          impact: b.impact || '+0.09 SGPA',
        }));

        setState((prev) => ({
          ...prev,
          todayBlocks: [...prev.todayBlocks.filter((b) => b.completed), ...mappedBlocks],
        }));

        return {
          source: result.source === 'live' ? 'live' : 'fallback',
          rationale:
            result.rationale ||
            'Schedule re-prioritized by lowest mastery, credit weight, and upcoming exams.',
        };
      }
    } catch {
      // Fall through cleanly to local TOPIC_POOL generator
    }

    let fallbackRationale = 'Schedule re-prioritized locally by lowest subject readiness.';
    setState((prev) => {
      const completed = prev.todayBlocks.filter((b) => b.completed);
      const pendingCount = Math.max(3, prev.todayBlocks.length - completed.length);
      const slotCount = Math.min(4, pendingCount);
      const sortedWeakest = [...prev.subjects].sort((a, b) => a.readiness - b.readiness);
      const stamp = Date.now();
      const weakest = sortedWeakest[0];
      if (weakest) {
        fallbackRationale = `Prioritized ${weakest.code} (${weakest.readiness}% readiness) first using your offline study plan.`;
      }

      const generated = Array.from({ length: slotCount }, (_, idx) => {
        const sub = sortedWeakest[idx % sortedWeakest.length] || prev.subjects[0];
        const pool = TOPIC_POOL[sub.code] || [
          { title: `${sub.name} Priority PYQs`, type: 'PYQ Drill', impact: '+0.09 SGPA', durationMins: 50 },
          { title: `${sub.name} Quick Revision`, type: 'Revision', impact: '+0.07 SGPA', durationMins: 45 },
        ];
        const pick = pool[(stamp + idx) % pool.length];
        return {
          id: `blk-ai-${stamp}-${idx}`,
          subjectCode: sub.code,
          title: pick.title,
          timeRange: TIME_SLOTS[idx % TIME_SLOTS.length],
          durationMins: pick.durationMins,
          type: idx === 0 ? 'Active Now' : pick.type,
          status: idx === 0 ? 'active' : 'upcoming',
          completed: false,
          impact: pick.impact,
        };
      });

      return {
        ...prev,
        todayBlocks: [...completed, ...generated],
      };
    });

    return { source: 'fallback', rationale: fallbackRationale };
  }, []);

  const addPersonalFile = useCallback((file, rawFile = null) => {
    const tempId = file.id || `file-${Date.now()}`;
    const newFile = {
      id: tempId,
      name: file.name,
      pages: file.pages || 12,
      subjectCode: file.subjectCode || 'PH-101',
      size: file.size || '1.8 MB',
      uploadedAt: file.uploadedAt || new Date().toISOString().slice(0, 10),
      indexed: true,
      active: true,
    };
    setState((prev) => ({
      ...prev,
      personalFiles: [newFile, ...prev.personalFiles],
    }));

    // When FastAPI is online and a real browser File object is provided, parse via pypdf & persist in SQLite
    if (rawFile && backendOnlineRef.current) {
      uploadDocument(rawFile, newFile.subjectCode)
        .then((saved) => {
          if (!saved?.id) return;
          setState((prev) => ({
            ...prev,
            personalFiles: prev.personalFiles.map((f) =>
              f.id === tempId
                ? {
                    ...f,
                    id: saved.id,
                    name: saved.name || f.name,
                    pages: saved.pages || f.pages,
                    size: saved.size || f.size,
                    uploadedAt: saved.uploadedAt || f.uploadedAt,
                    indexed: true,
                    active: Boolean(saved.active),
                  }
                : f
            ),
          }));
        })
        .catch(() => {
          // Keep optimistic local record cleanly if backend upload fails
        });
    }

    return newFile;
  }, []);

  const togglePersonalFile = useCallback((id) => {
    setState((prev) => ({
      ...prev,
      personalFiles: prev.personalFiles.map((file) =>
        file.id === id ? { ...file, active: !file.active } : file
      ),
    }));
    if (backendOnlineRef.current && String(id).startsWith('doc-')) {
      toggleDocument(id).catch(() => {});
    }
  }, []);

  const removePersonalFile = useCallback((id) => {
    setState((prev) => ({
      ...prev,
      personalFiles: prev.personalFiles.filter((file) => file.id !== id),
    }));
    if (backendOnlineRef.current && String(id).startsWith('doc-')) {
      deleteDocument(id).catch(() => {});
    }
  }, []);

  const toggleSolvedPyq = useCallback((pyqId, label = 'PYQ Solved') => {
    setState((prev) => {
      const alreadySolved = prev.solvedPyqIds.includes(pyqId);
      const subjCode = inferSubjectCode(prev.subjects, null, label, pyqId);
      const coverageDelta = alreadySolved ? -10 : 10;

      const nextSubjects = subjCode
        ? prev.subjects.map((sub) =>
            sub.code === subjCode
              ? normalizeSubject(
                  {
                    ...sub,
                    pyqCoveragePct: toFiniteNumber(
                      (sub.pyqCoveragePct ?? 50) + coverageDelta,
                      50,
                      0,
                      100
                    ),
                  },
                  sub
                )
              : sub
          )
        : prev.subjects;

      const prevCgpa = prev.profile.currentCgpa;
      const nextCgpa = computeCreditWeightedSgpa(nextSubjects);
      const realDelta = Number((nextCgpa - prevCgpa).toFixed(2));
      const nextHistory = prev.cgpaHistory.map((pt) =>
        pt.week === 'W6' ? { ...pt, actual: nextCgpa, projected: nextCgpa } : pt
      );

      if (alreadySolved) {
        return {
          ...prev,
          solvedPyqIds: prev.solvedPyqIds.filter((id) => id !== pyqId),
          subjects: nextSubjects,
          profile: { ...prev.profile, currentCgpa: nextCgpa },
          cgpaHistory: nextHistory,
        };
      }

      return {
        ...prev,
        solvedPyqIds: [...prev.solvedPyqIds, pyqId],
        subjects: nextSubjects,
        profile: { ...prev.profile, currentCgpa: nextCgpa },
        cgpaHistory: nextHistory,
        cgpaBoostLog: [
          {
            id: `boost-${Date.now()}`,
            delta: realDelta,
            label,
            subjectCode: subjCode || undefined,
            at: new Date().toISOString(),
          },
          ...prev.cgpaBoostLog.slice(0, 14),
        ],
      };
    });
  }, []);

  const togglePecPack = useCallback((code) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub) =>
        sub.code === code ? { ...sub, pecPackActive: !sub.pecPackActive } : sub
      ),
    }));
  }, []);

  const boostCgpa = useCallback((delta, label = 'Study Boost', subjectCode = null) => {
    const safeDelta = toFiniteNumber(delta, 0, -5, 5);
    setState((prev) => {
      const targetCode = inferSubjectCode(prev.subjects, subjectCode, label);
      let nextSubjects = prev.subjects;
      let nextCgpa = prev.profile.currentCgpa;

      if (targetCode) {
        // Proportionally lift subject mastery (capped at 100%) so one subject can never inflate SGPA past its credit weight
        const isQuiz = /quiz/i.test(label || '');
        const isPyq = /pyq/i.test(label || '');
        const readinessGain = isPyq ? 6 : isQuiz ? 4 : Math.max(4, Math.round(Math.abs(safeDelta) * 40));
        const quizGain = isQuiz ? 12 : Math.round(Math.abs(safeDelta) * 20);
        const pyqGain = isPyq ? 14 : 0;

        nextSubjects = prev.subjects.map((sub) =>
          sub.code === targetCode
            ? normalizeSubject(
                {
                  ...sub,
                  readiness: toFiniteNumber(sub.readiness + readinessGain, sub.readiness, 0, 100),
                  quizScorePct: toFiniteNumber(
                    (sub.quizScorePct ?? sub.readiness) + quizGain,
                    sub.readiness,
                    0,
                    100
                  ),
                  pyqCoveragePct: toFiniteNumber(
                    (sub.pyqCoveragePct ?? 50) + pyqGain,
                    50,
                    0,
                    100
                  ),
                },
                sub
              )
            : sub
        );
        nextCgpa = computeCreditWeightedSgpa(nextSubjects);
      } else {
        // Backward-compatible global boost across active subjects
        const lift = Math.max(1, Math.round(safeDelta * 12));
        nextSubjects = prev.subjects.map((sub) =>
          normalizeSubject(
            {
              ...sub,
              readiness: toFiniteNumber(sub.readiness + lift, sub.readiness, 0, 100),
              quizScorePct: toFiniteNumber((sub.quizScorePct ?? sub.readiness) + lift, sub.readiness, 0, 100),
            },
            sub
          )
        );
        nextCgpa = computeCreditWeightedSgpa(nextSubjects);
      }

      const actualDelta = Number((nextCgpa - prev.profile.currentCgpa).toFixed(2));
      const nextHistory = prev.cgpaHistory.map((pt) =>
        pt.week === 'W6'
          ? { ...pt, actual: nextCgpa, projected: nextCgpa }
          : pt
      );
      return {
        ...prev,
        subjects: nextSubjects,
        profile: { ...prev.profile, currentCgpa: nextCgpa },
        cgpaHistory: nextHistory,
        cgpaBoostLog: [
          {
            id: `boost-${Date.now()}`,
            delta: actualDelta,
            label,
            subjectCode: targetCode || undefined,
            at: new Date().toISOString(),
          },
          ...prev.cgpaBoostLog.slice(0, 14),
        ],
      };
    });
  }, []);

  const syncMockResult = useCallback((subjectCode, scorePct, label = '') => {
    const safePct = Math.round(toFiniteNumber(scorePct, 0, 0, 100));
    const upperCode = (subjectCode || '').trim().toUpperCase();
    if (!upperCode) return;

    setState((prev) => {
      const targetSub = prev.subjects.find((s) => s.code.toUpperCase() === upperCode);
      if (!targetSub) return prev;

      const readinessGain = safePct >= 75 ? 6 : safePct >= 50 ? 4 : 2;
      const prevQuiz = toFiniteNumber(targetSub.quizScorePct, 0, 0, 100);
      const nextQuiz = prevQuiz === 0 ? safePct : Math.round(0.4 * prevQuiz + 0.6 * safePct);

      const nextSubjects = prev.subjects.map((sub) =>
        sub.code.toUpperCase() === upperCode
          ? normalizeSubject(
              {
                ...sub,
                readiness: toFiniteNumber(sub.readiness + readinessGain, sub.readiness, 0, 100),
                quizScorePct: toFiniteNumber(nextQuiz, safePct, 0, 100),
              },
              sub
            )
          : sub
      );
      const nextCgpa = computeCreditWeightedSgpa(nextSubjects);
      const actualDelta = Number((nextCgpa - prev.profile.currentCgpa).toFixed(2));
      const nextHistory = prev.cgpaHistory.map((pt) =>
        pt.week === 'W6' ? { ...pt, actual: nextCgpa, projected: nextCgpa } : pt
      );

      return {
        ...prev,
        subjects: nextSubjects,
        profile: { ...prev.profile, currentCgpa: nextCgpa },
        cgpaHistory: nextHistory,
        cgpaBoostLog: [
          {
            id: `mock-${Date.now()}`,
            delta: actualDelta,
            label: label || `${targetSub.code} Timed Mock (${safePct}%)`,
            subjectCode: targetSub.code,
            at: new Date().toISOString(),
          },
          ...prev.cgpaBoostLog.slice(0, 14),
        ],
      };
    });
  }, []);

  const openStudyTopic = useCallback((subjectCode, topic, options = {}) => {
    const autoSend = options.autoSend !== false;
    setState((prev) => ({
      ...prev,
      activeStudyContext: {
        subjectCode: subjectCode || prev.activeStudyContext.subjectCode,
        topic: topic || prev.activeStudyContext.topic,
        autoSend,
        requestId: autoSend ? Date.now() : null,
      },
      activeView: 'study-room',
    }));
  }, []);

  const completeOnboarding = useCallback((formData) => {
    setState((prev) => {
      const rawSubjects =
        Array.isArray(formData.subjects) && formData.subjects.length > 0
          ? formData.subjects
          : DEFAULT_SUBJECTS;

      const nextSubjects = rawSubjects.map((sub) =>
        normalizeSubject(
          {
            ...sub,
            readiness: toFiniteNumber(sub.readiness, 35, 0, 100),
            quizScorePct: 0,
            pyqCoveragePct: 0,
          },
          sub
        )
      );

      const computedSgpa = computeCreditWeightedSgpa(nextSubjects);
      const targetCgpa = toFiniteNumber(formData.targetCgpa, prev.profile.targetCgpa, 4, 10);
      const chosenExamName = (formData.examName || formData.examType || 'End-Sem').trim();
      const chosenExamDate =
        typeof formData.examDate === 'string' ? formData.examDate.trim() : '';

      const chosenYear = formData.year || prev.profile.year;
      const validSems = getSemestersForYear(chosenYear);
      const chosenSemester = validSems.includes(formData.semester)
        ? formData.semester
        : getDefaultSemesterForYear(chosenYear);

      const nextProfile = {
        ...prev.profile,
        name: formData.name?.trim() || 'Student',
        rollNo: formData.rollNo?.trim() ?? '',
        year: chosenYear,
        semester: chosenSemester,
        branch: formData.branch || prev.profile.branch,
        targetCgpa,
        currentCgpa: computedSgpa,
        examName: chosenExamName,
        examType: chosenExamName,
        examDate: chosenExamDate,
        dailyHours: toFiniteNumber(formData.dailyHours, prev.profile.dailyHours, 1, 16),
        streakDays: 1,
        onboardingComplete: true,
      };

      const freshBlocks = buildFreshBlocksForSubjects(nextSubjects);

      return {
        ...prev,
        profile: nextProfile,
        subjects: nextSubjects,
        todayBlocks: freshBlocks,
        personalFiles: [],
        solvedPyqIds: [],
        cgpaBoostLog: [],
        cgpaHistory: buildCgpaHistory(computedSgpa, targetCgpa),
        activeStudyContext: {
          subjectCode: nextSubjects[0]?.code || 'PH-101',
          topic:
            nextSubjects[0]?.code === 'PH-101'
              ? "Maxwell's Equations"
              : `${nextSubjects[0]?.name || 'Core'} Fundamentals`,
          autoSend: false,
          requestId: null,
        },
        activeView: 'dashboard',
        sidebarOpen: true,
        examRadarOpen: false,
      };
    });
  }, []);

  const loadDemoProfile = useCallback(() => {
    const seed = createSeedState();
    setState({
      ...seed,
      profile: {
        ...seed.profile,
        onboardingComplete: true,
      },
      activeView: 'dashboard',
      sidebarOpen: true,
      examRadarOpen: false,
    });
  }, []);

  const resetOnboarding = useCallback(() => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        onboardingComplete: false,
      },
    }));
  }, []);

  const updateProfile = useCallback((patch) => {
    setState((prev) => {
      const nextProfile = { ...prev.profile, ...patch };
      const academicChanged =
        nextProfile.year !== prev.profile.year ||
        nextProfile.semester !== prev.profile.semester ||
        nextProfile.branch !== prev.profile.branch;

      if (academicChanged) {
        const recommended = getRecommendedSubjects(
          nextProfile.year,
          nextProfile.branch,
          nextProfile.semester
        );
        const customSubjects = prev.subjects.filter((s) => s.isCustom);
        const nextSubjects = [...recommended, ...customSubjects].map((sub) =>
          normalizeSubject(
            {
              ...sub,
              readiness: toFiniteNumber(sub.readiness, 35, 0, 100),
              quizScorePct: toFiniteNumber(sub.quizScorePct, 0, 0, 100),
              pyqCoveragePct: toFiniteNumber(sub.pyqCoveragePct, 0, 0, 100),
            },
            sub
          )
        );
        const computedSgpa = computeCreditWeightedSgpa(nextSubjects);
        const syncedProfile = { ...nextProfile, currentCgpa: computedSgpa };
        return {
          ...prev,
          profile: syncedProfile,
          subjects: nextSubjects,
          todayBlocks: buildFreshBlocksForSubjects(nextSubjects),
          cgpaHistory: buildCgpaHistory(computedSgpa, syncedProfile.targetCgpa),
          activeStudyContext: {
            subjectCode: nextSubjects[0]?.code || prev.activeStudyContext.subjectCode,
            topic: `${nextSubjects[0]?.name || 'Core'} Fundamentals`,
            autoSend: false,
            requestId: null,
          },
        };
      }

      const shouldRebuild =
        patch.currentCgpa !== undefined || patch.targetCgpa !== undefined;
      return {
        ...prev,
        profile: nextProfile,
        cgpaHistory: shouldRebuild
          ? buildCgpaHistory(nextProfile.currentCgpa, nextProfile.targetCgpa)
          : prev.cgpaHistory,
      };
    });
  }, []);

  const updateSubjectMarks = useCallback((subjectCode, patch) => {
    if (!subjectCode || !patch) return;
    setState((prev) => ({
      ...prev,
      subjectMarks: {
        ...(prev.subjectMarks || {}),
        [subjectCode]: {
          ...((prev.subjectMarks && prev.subjectMarks[subjectCode]) || {}),
          ...patch,
        },
      },
    }));
  }, []);

  const updateAttendance = useCallback((subjectCode, action, payload = {}) => {
    if (!subjectCode) return;
    setState((prev) => {
      const current = (prev.attendance && prev.attendance[subjectCode]) || {
        attended: 0,
        total: 0,
      };
      let next = current;
      if (action === 'present') {
        next = { attended: current.attended + 1, total: current.total + 1 };
      } else if (action === 'absent') {
        next = { attended: current.attended, total: current.total + 1 };
      } else if (action === 'reset') {
        next = { attended: 0, total: 0 };
      } else if (action === 'set') {
        const total = Math.max(0, Math.floor(Number(payload.total) || 0));
        const attended = Math.min(total, Math.max(0, Math.floor(Number(payload.attended) || 0)));
        next = { attended, total };
      }
      return {
        ...prev,
        attendance: {
          ...(prev.attendance || {}),
          [subjectCode]: next,
        },
      };
    });
  }, []);

  const derived = useMemo(() => {
    const totalBlocks = state.todayBlocks.length;
    const completedBlocks = state.todayBlocks.filter((b) => b.completed).length;
    const completionPct =
      totalBlocks === 0 ? 0 : Math.round((completedBlocks / totalBlocks) * 100);
    const activePecPacks = state.subjects.filter((s) => s.pecPackActive).length;
    const activePersonalFiles = state.personalFiles.filter((f) => f.active).length;
    const isFocusMode = !state.sidebarOpen && !state.examRadarOpen;

    return {
      totalBlocks,
      completedBlocks,
      completionPct,
      activePecPacks,
      activePersonalFiles,
      isFocusMode,
    };
  }, [state.todayBlocks, state.subjects, state.personalFiles, state.sidebarOpen, state.examRadarOpen]);

  const value = useMemo(
    () => ({
      ...state,
      ...derived,
      backendStatus,
      authUser,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      continueAsGuest,
      applyAuthenticatedUser,
      signOut,
      pendingRoomCode,
      clearPendingRoomCode,
      setActiveView,
      setTheme,
      toggleTheme,
      setStudyMood,
      toggleAstralTrail,
      setSidebarOpen,
      toggleSidebar,
      setExamRadarOpen,
      toggleExamRadar,
      toggleFocusMode,
      toggleBlock,
      addTodayBlock,
      regenerateTodayBlocks,
      addPersonalFile,
      togglePersonalFile,
      removePersonalFile,
      toggleSolvedPyq,
      togglePecPack,
      boostCgpa,
      syncMockResult,
      openStudyTopic,
      completeOnboarding,
      loadDemoProfile,
      resetOnboarding,
      updateProfile,
      updateSubjectMarks,
      updateAttendance,
    }),
    [
      state,
      derived,
      backendStatus,
      authUser,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      continueAsGuest,
      applyAuthenticatedUser,
      signOut,
      pendingRoomCode,
      clearPendingRoomCode,
      setActiveView,
      setTheme,
      toggleTheme,
      setStudyMood,
      toggleAstralTrail,
      setSidebarOpen,
      toggleSidebar,
      setExamRadarOpen,
      toggleExamRadar,
      toggleFocusMode,
      toggleBlock,
      addTodayBlock,
      regenerateTodayBlocks,
      addPersonalFile,
      togglePersonalFile,
      removePersonalFile,
      toggleSolvedPyq,
      togglePecPack,
      boostCgpa,
      syncMockResult,
      openStudyTopic,
      completeOnboarding,
      loadDemoProfile,
      resetOnboarding,
      updateProfile,
      updateSubjectMarks,
      updateAttendance,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return ctx;
}
