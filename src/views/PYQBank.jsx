import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  BookOpenCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Clock,
  Pause,
  Play,
  Image as ImageIcon,
  X,
  Loader2,
  Lightbulb,
  AlertCircle,
  Award,
  RotateCcw,
} from 'lucide-react';
import { PEC_STUDY_DATA, getDefaultSemesterForYear } from '../data/pecStudyData';
import { useApp } from '../context/AppContext';
import { aiEvaluateAnswer, aiMockQuestions } from '../api/client';

const EXAM_FILTERS = ['All', 'End-Sem', 'Mid-Sem'];
const MAX_ANSWER_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const MOCK_PRESETS = [
  { id: 'quick', label: 'Quick Drill', count: 3, durationSecs: 15 * 60, subtitle: '3 Qs • 15 min' },
  { id: 'midsem', label: 'Mid-Sem Sim', count: 5, durationSecs: 45 * 60, subtitle: '5 Qs • 45 min' },
];

function formatCountdown(secs) {
  const safe = Math.max(0, Math.floor(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatMarks(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function TimedMockView({ initialSubject, onExit }) {
  const { profile, subjects, openStudyTopic, syncMockResult } = useApp();

  const subjectOptions = useMemo(() => {
    const map = new Map();
    subjects.forEach((s) => map.set(s.code, { code: s.code, name: s.name }));
    Object.values(PEC_STUDY_DATA).forEach((p) => {
      if (!map.has(p.code)) map.set(p.code, { code: p.code, name: p.name });
    });
    return Array.from(map.values());
  }, [subjects]);

  const [mockSubject, setMockSubject] = useState(
    initialSubject && initialSubject !== 'All Subjects'
      ? initialSubject
      : subjects[0]?.code || 'PH-101'
  );
  const [presetId, setPresetId] = useState('quick');
  const [stage, setStage] = useState('setup'); // 'setup' | 'active' | 'finished'
  const [mockQuestions, setMockQuestions] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [paused, setPaused] = useState(false);

  const [answers, setAnswers] = useState({});
  const [photos, setPhotos] = useState({}); // { [pyqId]: { file, previewUrl, name } }
  const [photoError, setPhotoError] = useState('');
  const [grades, setGrades] = useState({});
  const [gradingId, setGradingId] = useState(null);
  const [gradeError, setGradeError] = useState('');
  const [synced, setSynced] = useState(false);
  const [startingMock, setStartingMock] = useState(false);
  const [startError, setStartError] = useState('');

  const photoInputRef = useRef(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const mockReqSeqRef = useRef(0);

  useEffect(() => {
    if (subjectOptions.length > 0 && !subjectOptions.some((s) => s.code === mockSubject)) {
      setMockSubject(subjectOptions[0].code);
    }
  }, [subjectOptions, mockSubject]);

  const hasPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, mockSubject);
  const availablePyqs = hasPack ? PEC_STUDY_DATA[mockSubject].pyqs || [] : [];
  const activeSubjectObj = subjectOptions.find((s) => s.code === mockSubject);
  const activePreset = MOCK_PRESETS.find((p) => p.id === presetId) || MOCK_PRESETS[0];

  // Revoke any remaining preview object URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(photosRef.current).forEach((p) => {
        if (p?.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
    };
  }, []);

  // Countdown timer tick (auto-finish at 00:00)
  useEffect(() => {
    if (stage !== 'active' || paused) return undefined;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setStage('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [stage, paused]);

  function clearAllPhotos() {
    Object.values(photosRef.current).forEach((p) => {
      if (p?.previewUrl) URL.revokeObjectURL(p.previewUrl);
    });
    setPhotos({});
  }

  async function handleStartMock() {
    if (startingMock) return;
    setStartError('');
    clearAllPhotos();

    const launchWithQuestions = (picked) => {
      setMockQuestions(picked);
      setCurrentIdx(0);
      setSecondsLeft(activePreset.durationSecs);
      setPaused(false);
      setAnswers({});
      setGrades({});
      setPhotoError('');
      setGradeError('');
      setSynced(false);
      setStage('active');
    };

    if (hasPack && availablePyqs.length > 0) {
      const picked = availablePyqs.slice(0, Math.min(activePreset.count, availablePyqs.length));
      launchWithQuestions(picked);
      return;
    }

    const seq = ++mockReqSeqRef.current;
    setStartingMock(true);
    const subjectName = activeSubjectObj?.name || mockSubject;
    const studentYear = `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`;
    try {
      const res = await aiMockQuestions({
        subjectCode: mockSubject,
        subjectName,
        count: activePreset.count,
        studentYear,
        studentBranch: profile.branch || 'CSE',
      });
      if (seq !== mockReqSeqRef.current) return;
      const generated = Array.isArray(res?.questions) ? res.questions : [];
      if (generated.length > 0) {
        launchWithQuestions(generated.slice(0, activePreset.count));
        return;
      }
      throw new Error('No questions returned');
    } catch {
      if (seq !== mockReqSeqRef.current) return;
      const fallbackQs = Array.from({ length: activePreset.count }, (_, idx) => ({
        id: `local-mock-${mockSubject.toLowerCase()}-${idx + 1}`,
        subjectCode: mockSubject,
        subjectName,
        year: '2024',
        examType: idx % 2 === 0 ? 'Mid-Sem' : 'End-Sem',
        marks: idx % 2 === 0 ? 6 : 10,
        frequencyBadge: `Syllabus Focus • Unit ${(idx % 4) + 1}`,
        shortTopic: `${subjectName} Unit ${idx + 1}`,
        question: `Explain and derive the core governing equations and engineering applications of Unit ${idx + 1} in ${mockSubject} (${subjectName}). Support your answer with a neat labeled diagram.`,
        markingScheme: [
          'Core definitions, assumptions & governing law (2M)',
          'Step-by-step derivation / analytical formulation (4M)',
          'Labeled diagram, SI units & practical application (2M)',
        ],
      }));
      launchWithQuestions(fallbackQs);
    } finally {
      if (seq === mockReqSeqRef.current) {
        setStartingMock(false);
      }
    }
  }

  function handleResetToSetup() {
    mockReqSeqRef.current += 1;
    setStartingMock(false);
    setStartError('');
    clearAllPhotos();
    setStage('setup');
    setPaused(false);
    setMockQuestions([]);
    setCurrentIdx(0);
    setAnswers({});
    setGrades({});
    setPhotoError('');
    setGradeError('');
    setSynced(false);
  }

  const activeQ = mockQuestions[currentIdx] || null;
  const activeAnswer = activeQ ? answers[activeQ.id] || '' : '';
  const activePhoto = activeQ ? photos[activeQ.id] || null : null;
  const activeGrade = activeQ ? grades[activeQ.id] || null : null;

  function handlePhotoPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeQ) return;
    setPhotoError('');

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setPhotoError('Please upload a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > MAX_ANSWER_PHOTO_BYTES) {
      setPhotoError('Handwritten photo must be 5 MB or smaller.');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setPhotos((prev) => {
      const old = prev[activeQ.id];
      if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
      return {
        ...prev,
        [activeQ.id]: { file, previewUrl, name: file.name },
      };
    });
  }

  function handleRemovePhoto(pyqId) {
    setPhotos((prev) => {
      const old = prev[pyqId];
      if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
      const next = { ...prev };
      delete next[pyqId];
      return next;
    });
  }

  async function handleGradeActive() {
    if (!activeQ || gradingId) return;
    if (!activeAnswer.trim() && !activePhoto?.file) {
      setGradeError('Type your answer or upload a handwritten sheet photo before grading.');
      return;
    }

    setGradeError('');
    setGradingId(activeQ.id);
    try {
      const res = await aiEvaluateAnswer({
        subjectCode: mockSubject,
        question: activeQ.question,
        maxMarks: activeQ.marks || 5,
        studentAnswer: activeAnswer,
        markingScheme: (activeQ.markingScheme || []).join('\n'),
        imageFile: activePhoto?.file || null,
        studentYear: `${profile.year || '1st Year'} (${
          profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')
        })`,
        studentBranch: profile.branch || 'CSE',
      });
      setGrades((prev) => ({ ...prev, [activeQ.id]: res }));
    } catch (err) {
      setGradeError(err?.message || 'Unable to grade answer. Check that FastAPI backend is running.');
    } finally {
      setGradingId(null);
    }
  }

  const gradedCount = mockQuestions.filter((q) => Boolean(grades[q.id])).length;
  const totalMaxMarks = mockQuestions.reduce((sum, q) => sum + Number(q.marks || 0), 0);
  const totalAwardedMarks = mockQuestions.reduce(
    (sum, q) => sum + (grades[q.id] ? Number(grades[q.id].marksAwarded || 0) : 0),
    0
  );
  const scorePct = totalMaxMarks > 0 ? Math.round((totalAwardedMarks / totalMaxMarks) * 100) : 0;

  function handleSyncReadiness() {
    if (synced || totalMaxMarks <= 0) return;
    syncMockResult(
      mockSubject,
      scorePct,
      `${mockSubject} ${activePreset.label} (${formatMarks(totalAwardedMarks)}/${formatMarks(totalMaxMarks)} • ${scorePct}%)`
    );
    setSynced(true);
  }

  const verdictStyle = (verdict) => {
    if (verdict === 'Excellent') {
      return 'border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]';
    }
    if (verdict === 'Good') {
      return 'border-[var(--warning)]/35 bg-[var(--warning)]/12 text-[var(--warning)]';
    }
    return 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400';
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            PYQ Bank
          </button>
          <div>
            <h1 className="font-serif text-[24px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[26px]">
              Timed PEC Mock Test
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Simulate exam pressure and get mark-by-mark AI grading on typed or handwritten answers.
            </p>
          </div>
        </div>

        {stage !== 'setup' && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[13px] font-semibold ${
                stage === 'finished'
                  ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  : secondsLeft <= 120
                    ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {stage === 'finished' ? '00:00 • Done' : formatCountdown(secondsLeft)}
            </span>

            {stage === 'active' && (
              <>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setStage('finished');
                  }}
                  className="inline-flex h-8 items-center rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                >
                  Finish Mock
                </button>
              </>
            )}

            {stage === 'finished' && (
              <button
                type="button"
                onClick={handleResetToSetup}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Mock
              </button>
            )}
          </div>
        )}
      </div>

      {/* SETUP STAGE */}
      {stage === 'setup' && (
        <div className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Select Subject
            </label>
            <select
              value={mockSubject}
              onChange={(e) => setMockSubject(e.target.value)}
              className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-[13px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              {subjectOptions.map((sub) => (
                <option key={sub.code} value={sub.code}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
              Choose Mock Preset
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MOCK_PRESETS.map((preset) => {
                const active = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={startingMock}
                    onClick={() => setPresetId(preset.id)}
                    className={`rounded-xl border p-4 text-left transition-colors disabled:opacity-60 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
                        {preset.label}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {preset.subtitle}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12.5px] text-[var(--text-secondary)]">
                      {hasPack ? (
                        <>
                          Uses {Math.min(preset.count, availablePyqs.length)} real PEC{' '}
                          <span className="font-mono">{mockSubject}</span> PYQs with AI rubric
                          evaluation.
                        </>
                      ) : (
                        <>
                          Generates {preset.count} syllabus-grounded PEC{' '}
                          <span className="font-mono">{mockSubject}</span> questions live via
                          Gemini with AI rubric evaluation.
                        </>
                      )}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {startError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-[12.5px] text-red-600 dark:text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{startError}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[12.5px] text-[var(--text-muted)]">
              Typed text or handwritten answer photo (JPG/PNG/WEBP, max 5 MB)
            </span>
            <button
              type="button"
              disabled={startingMock}
              onClick={handleStartMock}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {startingMock ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating {mockSubject} Mock...
                </>
              ) : (
                <>
                  Begin Mock Test
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE / FINISHED STAGE */}
      {stage !== 'setup' && activeQ && (
        <div className="space-y-5">
          {/* Question Navigator Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {mockQuestions.map((q, idx) => {
                const isActive = idx === currentIdx;
                const isGraded = Boolean(grades[q.id]);
                const hasDraft = Boolean((answers[q.id] || '').trim() || photos[q.id]);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setPhotoError('');
                      setGradeError('');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[12px] font-medium transition-colors ${
                      isActive
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : isGraded
                          ? 'border-[var(--success)]/40 bg-[var(--success)]/12 text-[var(--success)]'
                          : hasDraft
                            ? 'border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    Q{idx + 1}
                    {isGraded && <Check className="h-3 w-3 stroke-[3]" />}
                  </button>
                );
              })}
            </div>

            <span className="font-mono text-[12px] text-[var(--text-muted)]">
              {gradedCount}/{mockQuestions.length} graded
            </span>
          </div>

          {/* Active Question + Answer Card */}
          <article className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  Q{currentIdx + 1} • {mockSubject}
                </span>
                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  {activeQ.examType} {activeQ.year}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                  {activeQ.frequencyBadge}
                </span>
                <span className="rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                  {activeQ.marks} Marks
                </span>
              </div>
            </div>

            <p className="text-[15px] leading-relaxed text-[var(--text-primary)]">
              {activeQ.question}
            </p>

            {/* Answer Textarea */}
            <div className="space-y-2.5">
              <textarea
                rows={5}
                value={activeAnswer}
                onChange={(e) =>
                  setAnswers((prev) => ({ ...prev, [activeQ.id]: e.target.value }))
                }
                placeholder="Write your step-by-step derivation, key formulas, assumptions, and final answer with SI units..."
                className="w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]"
              />

              {/* Photo Attachment Preview */}
              {activePhoto && (
                <div className="inline-flex max-w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 pr-3">
                  <img
                    src={activePhoto.previewUrl}
                    alt={activePhoto.name}
                    className="h-12 w-12 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                  />
                  <div className="min-w-0">
                    <p className="max-w-[220px] truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                      {activePhoto.name}
                    </p>
                    <p className="text-[10.5px] text-[var(--text-muted)]">
                      Handwritten sheet ready for Gemini Vision grading
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(activeQ.id)}
                    aria-label="Remove handwritten photo"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {(photoError || gradeError) && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-[12.5px] text-red-600 dark:text-red-400">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{photoError || gradeError}</span>
                </div>
              )}
            </div>

            {/* Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handlePhotoPick}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <ImageIcon className="h-4 w-4 text-[var(--accent)]" />
                  Upload Handwritten Photo
                </button>
              </div>

              <button
                type="button"
                disabled={gradingId === activeQ.id || (!activeAnswer.trim() && !activePhoto)}
                onClick={handleGradeActive}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {gradingId === activeQ.id ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Grading...
                  </>
                ) : activeGrade ? (
                  'Re-grade with AI'
                ) : (
                  'Grade with AI'
                )}
              </button>
            </div>
          </article>

          {/* Editorial AI Score Card */}
          {activeGrade && (
            <section className="animate-fade-up space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-serif text-[28px] font-semibold leading-none text-[var(--text-primary)]">
                    {formatMarks(activeGrade.marksAwarded)}{' '}
                    <span className="font-mono text-[15px] font-normal text-[var(--text-muted)]">
                      / {formatMarks(activeGrade.maxMarks)} marks
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {activeGrade.mode !== 'live' && (
                    <span className="text-[11px] text-[var(--text-muted)]">Offline preview</span>
                  )}
                  <span
                    className={`rounded-full border px-3 py-0.5 text-[11.5px] font-semibold ${verdictStyle(
                      activeGrade.verdict
                    )}`}
                  >
                    {activeGrade.verdict}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--success)]">
                    Strengths
                  </p>
                  <ul className="space-y-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {(activeGrade.strengths || []).map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Missing Steps
                  </p>
                  <ul className="space-y-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {(activeGrade.missingSteps || []).length === 0 ? (
                      <li className="text-[var(--success)]">All key rubric steps covered.</li>
                    ) : (
                      activeGrade.missingSteps.map((m, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                          <span>{m}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>

              {activeGrade.modelAnswerOutline && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-4">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Model Answer Outline
                  </p>
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--text-primary)]">
                    {activeGrade.modelAnswerOutline}
                  </p>
                </div>
              )}

              {activeGrade.examTip && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/8 p-3.5">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
                  <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
                    <span className="font-semibold text-[var(--warning)]">Exam Tip: </span>
                    {activeGrade.examTip}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Final Mock Summary Bar */}
          {(stage === 'finished' || gradedCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Award className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    {stage === 'finished' ? 'Final Mock Summary' : 'Running Mock Score'}
                  </p>
                  <p className="font-serif text-[20px] font-semibold text-[var(--text-primary)]">
                    {formatMarks(totalAwardedMarks)} / {formatMarks(totalMaxMarks)} marks{' '}
                    <span className="font-mono text-[13.5px] font-medium text-[var(--accent)]">
                      ({scorePct}%)
                    </span>
                    <span className="ml-2 font-sans text-[12px] font-normal text-[var(--text-muted)]">
                      • {gradedCount}/{mockQuestions.length} graded
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={synced || gradedCount === 0}
                onClick={handleSyncReadiness}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium transition-colors ${
                  synced
                    ? 'border border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]'
                    : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45'
                }`}
              >
                {synced ? (
                  <>
                    <Check className="h-4 w-4 stroke-[2.5]" />
                    Readiness Synced
                  </>
                ) : (
                  'Sync Readiness'
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function extractUnitTag(unitLabel = '') {
  const parts = unitLabel.split('•');
  return parts[0]?.trim() || unitLabel;
}

function isHighFrequency(badge = '') {
  return /\b([3-9]x|\d{2}x)\b/i.test(badge) || /high[-\s]?yield/i.test(badge);
}

export default function PYQBank() {
  const { profile, subjects, solvedPyqIds, toggleSolvedPyq, openStudyTopic } = useApp();

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All Subjects');
  const [examFilter, setExamFilter] = useState('All');
  const [highFreqOnly, setHighFreqOnly] = useState(false);
  const [expandedIds, setExpandedIds] = useState({});
  const [mockOpen, setMockOpen] = useState(false);
  const [livePyqsByCode, setLivePyqsByCode] = useState({});
  const [generatingCode, setGeneratingCode] = useState(null);
  const bankReqSeqRef = useRef(0);

  const subjectFilters = useMemo(() => {
    const enrolled = subjects.map((s) => s.code);
    return ['All Subjects', ...Array.from(new Set(enrolled))];
  }, [subjects]);

  useEffect(() => {
    if (subjectFilter !== 'All Subjects' && !subjectFilters.includes(subjectFilter)) {
      setSubjectFilter('All Subjects');
    }
  }, [subjectFilters, subjectFilter]);

  const enrolledCodeSet = useMemo(() => new Set(subjects.map((s) => s.code)), [subjects]);

  const staticPyqs = useMemo(() => {
    return Object.values(PEC_STUDY_DATA).flatMap((pack) =>
      pack.pyqs.map((pyq) => ({
        ...pyq,
        subjectCode: pack.code,
        subjectName: pack.name,
        unitLabel: pack.unitLabel,
        unitShort: extractUnitTag(pack.unitLabel),
      }))
    );
  }, []);

  const allPyqs = useMemo(() => {
    const liveList = Object.values(livePyqsByCode).flat();
    const enrolledStatic = staticPyqs.filter((p) => enrolledCodeSet.has(p.subjectCode));
    return [...liveList, ...enrolledStatic];
  }, [livePyqsByCode, staticPyqs, enrolledCodeSet]);

  async function handleGenerateSubjectPyqs(targetCode) {
    const code = targetCode && targetCode !== 'All Subjects' ? targetCode : subjects[0]?.code;
    if (!code || generatingCode) return;
    const subObj = subjects.find((s) => s.code === code);
    const seq = ++bankReqSeqRef.current;
    setGeneratingCode(code);
    const studentYear = `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`;
    try {
      const res = await aiMockQuestions({
        subjectCode: code,
        subjectName: subObj?.name || code,
        count: 5,
        studentYear,
        studentBranch: profile.branch || 'CSE',
      });
      if (seq !== bankReqSeqRef.current) return;
      const list = Array.isArray(res?.questions) ? res.questions : [];
      if (list.length > 0) {
        setLivePyqsByCode((prev) => ({
          ...prev,
          [code]: list.map((q) => ({
            ...q,
            subjectCode: code,
            subjectName: subObj?.name || q.subjectName || code,
            unitShort: q.unitShort || 'Syllabus',
          })),
        }));
      }
    } catch {
      // Keep UI clean so user can retry or launch Timed Mock
    } finally {
      if (seq === bankReqSeqRef.current) {
        setGeneratingCode(null);
      }
    }
  }

  useEffect(() => {
    if (subjectFilter === 'All Subjects') return;
    const hasStatic = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, subjectFilter);
    if (!hasStatic && !livePyqsByCode[subjectFilter] && !generatingCode) {
      handleGenerateSubjectPyqs(subjectFilter);
    }
  }, [subjectFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredPyqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPyqs.filter((pyq) => {
      if (subjectFilter !== 'All Subjects' && pyq.subjectCode !== subjectFilter) return false;
      if (examFilter !== 'All' && pyq.examType !== examFilter) return false;
      if (highFreqOnly && !isHighFrequency(pyq.frequencyBadge)) return false;
      if (!q) return true;
      return (
        pyq.question.toLowerCase().includes(q) ||
        pyq.shortTopic.toLowerCase().includes(q) ||
        pyq.subjectCode.toLowerCase().includes(q) ||
        pyq.subjectName.toLowerCase().includes(q)
      );
    });
  }, [allPyqs, search, subjectFilter, examFilter, highFreqOnly]);

  function toggleScheme(id) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (mockOpen) {
    return (
      <TimedMockView
        initialSubject={subjectFilter}
        onExit={() => setMockOpen(false)}
      />
    );
  }

  return (
    <div className="space-y-6 pb-4">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            PEC Previous Year Questions Bank
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Curated Mid-Sem &amp; End-Sem questions synced live with Exam Radar &amp; your CGPA
            predictor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
            <BookOpenCheck className="h-3.5 w-3.5 text-[var(--warning)]" />
            <span className="font-mono">{filteredPyqs.length} Questions</span>
            <span className="text-[var(--border-strong)]">•</span>
            <span className="font-mono font-medium text-[var(--success)]">
              {solvedPyqIds.length} Solved
            </span>
          </span>

          <button
            type="button"
            onClick={() => setMockOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Clock className="h-3.5 w-3.5" />
            Start Timed Mock
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions, topics, or course codes..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pl-10 pr-4 text-[13.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Dynamic Enrolled Subject Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {subjectFilters.map((code) => {
              const active = subjectFilter === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSubjectFilter(code)}
                  className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                    code === 'All Subjects' ? '' : 'font-mono'
                  } ${
                    active
                      ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>

          {/* Exam Type + High Frequency Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
              {EXAM_FILTERS.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setExamFilter(type)}
                  className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors ${
                    examFilter === type
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHighFreqOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors ${
                highFreqOnly
                  ? 'border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--warning)]/35 hover:text-[var(--warning)]'
              }`}
            >
              <Flame className="h-3.5 w-3.5 text-[var(--warning)]" />
              High Frequency Only
            </button>
          </div>
        </div>
      </div>

      {/* PYQ Cards List */}
      {generatingCode ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-12 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <p className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
            Generating PEC syllabus PYQs for <span className="font-mono">{generatingCode}</span>...
          </p>
          <p className="text-[13px] text-[var(--text-muted)]">
            Pulling high-yield exam questions &amp; marking schemes from your official PEC corpus.
          </p>
        </div>
      ) : filteredPyqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] p-10 text-center">
          <p className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
            {allPyqs.length === 0
              ? `Generate live PEC PYQs for your ${profile.year} ${profile.branch} subjects`
              : 'No matching questions found'}
          </p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--text-muted)]">
            {allPyqs.length === 0
              ? 'Pick any subject pill above or generate syllabus-grounded Mid-Sem & End-Sem questions with full marking schemes.'
              : 'Try clearing the search query or relaxing your active filters.'}
          </p>
          {subjects[0] && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleGenerateSubjectPyqs(
                    subjectFilter !== 'All Subjects' ? subjectFilter : subjects[0].code
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                <BookOpenCheck className="h-4 w-4" />
                Generate Live{' '}
                {subjectFilter !== 'All Subjects' ? subjectFilter : subjects[0].code} PYQs
              </button>
              <button
                type="button"
                onClick={() => setMockOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                <Clock className="h-4 w-4 text-[var(--accent)]" />
                Start Timed Mock
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredPyqs.map((pyq) => {
            const isSolved = solvedPyqIds.includes(pyq.id);
            const isExpanded = Boolean(expandedIds[pyq.id]);

            return (
              <article
                key={pyq.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                {/* Top Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">
                      {pyq.subjectCode}
                    </span>
                    <span className="text-[var(--border-strong)]">•</span>
                    <span className="text-[12px] text-[var(--text-secondary)]">{pyq.unitShort}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                      {pyq.frequencyBadge}
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                      {pyq.examType} {pyq.year}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSolvedPyq(pyq.id, `${pyq.subjectCode} PYQ Solved`)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        isSolved
                          ? 'border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--success)]/40 hover:text-[var(--success)]'
                      }`}
                    >
                      {isSolved ? (
                        <>
                          <Check className="h-3 w-3 stroke-[3]" />
                          Solved
                        </>
                      ) : (
                        'Unsolved'
                      )}
                    </button>
                  </div>
                </div>

                {/* Question Text */}
                <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                  {pyq.question}
                </p>

                {/* Inline Marking Scheme */}
                {isExpanded && (
                  <div className="mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--success)]">
                      Step-by-Step Marking Scheme ({pyq.marks} Marks)
                    </p>
                    <ul className="space-y-2 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                      {pyq.markingScheme.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5">
                  <button
                    type="button"
                    onClick={() => toggleScheme(pyq.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    {isExpanded ? (
                      <>
                        Hide Marking Scheme <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        View Marking Scheme <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openStudyTopic(pyq.subjectCode, pyq.question)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    Solve with AI
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
