import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Layers,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  TrendingUp,
  ArrowRight,
  BookOpen,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  ReferenceLine,
  Tooltip,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { PEC_STUDY_DATA, getDefaultSemesterForYear } from '../data/pecStudyData';
import { aiFlashcards, aiMockQuestions } from '../api/client';

export default function ExamRadarDrawer() {
  const {
    profile,
    subjects,
    theme,
    examRadarOpen,
    activeStudyContext,
    cgpaHistory,
    openStudyTopic,
    setActiveView,
  } = useApp();

  const [tab, setTab] = useState('pyqs');
  const [expandedPyqId, setExpandedPyqId] = useState(null);
  const [deckMode, setDeckMode] = useState('topic');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [livePyqCache, setLivePyqCache] = useState({});
  const [liveCardCache, setLiveCardCache] = useState({});
  const [loadingPyqs, setLoadingPyqs] = useState(false);
  const [loadingCards, setLoadingCards] = useState(false);
  const pyqReqRef = useRef(0);
  const cardReqRef = useRef(0);

  const isDark = theme === 'dark';
  const accentHex = isDark ? '#D97757' : '#C2410C';
  const targetHex = isDark ? '#E5A93C' : '#B45309';

  const subjectCode = activeStudyContext.subjectCode || subjects[0]?.code || 'PH-101';
  const subjectObj = subjects.find((s) => s.code === subjectCode);
  const subjectName = subjectObj?.name || subjectCode;
  const hasStudyPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, subjectCode);
  const pack = hasStudyPack ? PEC_STUDY_DATA[subjectCode] : null;

  const pyqList = hasStudyPack ? pack.pyqs || [] : livePyqCache[subjectCode] || [];
  const cardCacheKey = `${subjectCode}:${deckMode}`;
  const cards = hasStudyPack
    ? deckMode === 'topic'
      ? pack.topicFlashcards
      : pack.chapterFlashcards
    : liveCardCache[cardCacheKey] || [];
  const safeCardIndex = cardIndex < cards.length ? cardIndex : 0;
  const activeCard = cards[safeCardIndex];

  const loadLivePyqs = useCallback(
    async (force = false) => {
      if (hasStudyPack) return;
      if (!force && livePyqCache[subjectCode]?.length > 0) return;
      const seq = ++pyqReqRef.current;
      setLoadingPyqs(true);
      const studentYear = `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`;
      try {
        const res = await aiMockQuestions({
          subjectCode,
          subjectName,
          count: 4,
          studentYear,
          studentBranch: profile.branch || 'CSE',
        });
        if (seq !== pyqReqRef.current) return;
        const list = Array.isArray(res?.questions) ? res.questions : [];
        if (list.length > 0) {
          setLivePyqCache((prev) => ({ ...prev, [subjectCode]: list }));
        }
      } catch {
        // Keep clean retry button on offline error
      } finally {
        if (seq === pyqReqRef.current) setLoadingPyqs(false);
      }
    },
    [hasStudyPack, livePyqCache, subjectCode, subjectName, profile.year, profile.semester, profile.branch]
  );

  const loadLiveCards = useCallback(
    async (force = false) => {
      if (hasStudyPack) return;
      if (!force && liveCardCache[cardCacheKey]?.length > 0) return;
      const seq = ++cardReqRef.current;
      setLoadingCards(true);
      const studentYear = `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`;
      try {
        const res = await aiFlashcards({
          subjectCode,
          topic: activeStudyContext.topic || subjectName,
          count: deckMode === 'chapter' ? 12 : 5,
          studentYear,
          studentBranch: profile.branch || 'CSE',
        });
        if (seq !== cardReqRef.current) return;
        const raw = Array.isArray(res?.cards)
          ? res.cards
          : Array.isArray(res?.flashcards)
          ? res.flashcards
          : [];
        const normalized = raw
          .filter((c) => c && (c.front || c.question) && (c.back || c.answer))
          .map((c, idx) => ({
            id: c.id || `live-fc-${subjectCode}-${idx}`,
            front: String(c.front || c.question),
            back: String(c.back || c.answer),
            source: String(c.source || c.citation || `${subjectCode} Syllabus`),
          }));
        if (normalized.length > 0) {
          setLiveCardCache((prev) => ({ ...prev, [cardCacheKey]: normalized }));
        }
      } catch {
        // Keep clean retry button on offline error
      } finally {
        if (seq === cardReqRef.current) setLoadingCards(false);
      }
    },
    [hasStudyPack, liveCardCache, cardCacheKey, subjectCode, activeStudyContext.topic, subjectName, deckMode, profile.year, profile.semester, profile.branch]
  );

  useEffect(() => {
    setCardIndex(0);
    setFlipped(false);
    setExpandedPyqId(null);
  }, [subjectCode, deckMode]);

  useEffect(() => {
    if (!examRadarOpen || hasStudyPack) return;
    if (tab === 'pyqs') {
      loadLivePyqs(false);
    } else if (tab === 'flashcards') {
      loadLiveCards(false);
    }
  }, [examRadarOpen, tab, subjectCode, deckMode, hasStudyPack]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function handleSwitchTab(e) {
      if (e?.detail === 'pyqs' || e?.detail === 'flashcards') {
        setTab(e.detail);
      }
    }
    window.addEventListener('saarthi:radar-tab', handleSwitchTab);
    return () => window.removeEventListener('saarthi:radar-tab', handleSwitchTab);
  }, []);

  const chartData = cgpaHistory.map((pt) => ({
    label: pt.label,
    value: pt.actual ?? pt.projected,
  }));

  function handlePrevCard() {
    if (cards.length === 0) return;
    setFlipped(false);
    setCardIndex((prev) => (prev - 1 + cards.length) % cards.length);
  }

  function handleNextCard() {
    if (cards.length === 0) return;
    setFlipped(false);
    setCardIndex((prev) => (prev + 1) % cards.length);
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Synced Tab Switcher */}
      <div className="shrink-0 px-4 pt-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
          <button
            type="button"
            onClick={() => setTab('pyqs')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[12px] font-medium transition-colors ${
              tab === 'pyqs'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <FileText className={`h-3.5 w-3.5 ${tab === 'pyqs' ? 'text-[var(--accent)]' : ''}`} />
            Matching PYQs
          </button>
          <button
            type="button"
            onClick={() => setTab('flashcards')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[12px] font-medium transition-colors ${
              tab === 'flashcards'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <Layers className={`h-3.5 w-3.5 ${tab === 'flashcards' ? 'text-[var(--accent)]' : ''}`} />
            Flashcards
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
        {tab === 'pyqs' ? (
          loadingPyqs ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
              <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Loading {subjectCode} exam PYQs...
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Grounded in PEC official syllabus
              </p>
            </div>
          ) : pyqList.length > 0 ? (
            <div className="space-y-3">
              {!hasStudyPack && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5">
                  <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                    Live PEC Syllabus PYQs • {subjectCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => loadLivePyqs(true)}
                    title="Regenerate PYQs"
                    className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--accent)] hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                </div>
              )}
              {pyqList.map((pyq) => {
                const isOpen = expandedPyqId === pyq.id;
                return (
                  <article
                    key={pyq.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                        {pyq.frequencyBadge}
                      </span>
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                        {pyq.examType} {pyq.year}
                      </span>
                    </div>

                    <p className="mt-2.5 text-[12.5px] leading-relaxed text-[var(--text-primary)]">
                      {pyq.question}
                    </p>

                    {isOpen && (
                      <div className="mt-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                        <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--success)]">
                          Step-by-Step Marking Scheme
                        </p>
                        <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                          {(pyq.markingScheme || []).map((step, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--success)]" />
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <button
                        type="button"
                        onClick={() => setExpandedPyqId(isOpen ? null : pyq.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      >
                        {isOpen ? (
                          <>
                            Hide Scheme <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            View Marking Scheme <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openStudyTopic(subjectCode, pyq.shortTopic || pyq.question)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                      >
                        <BookOpen className="h-3 w-3" />
                        Solve in AI Room
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-center">
              <FileText className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="mt-2.5 font-serif text-[15px] font-medium text-[var(--text-primary)]">
                Generate PYQs for <span className="font-mono">{subjectCode}</span>
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                Pull high-yield PEC exam questions grounded in your official syllabus corpus.
              </p>
              <div className="mt-3.5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => loadLivePyqs(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Load Live {subjectCode} PYQs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('sources')}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                >
                  Upload PDFs in Sources &amp; Files
                </button>
              </div>
            </div>
          )
        ) : loadingCards ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
            <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Generating {subjectCode} flashcards...
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Grounded in PEC official syllabus
            </p>
          </div>
        ) : cards.length > 0 ? (
          <div className="space-y-3">
            {/* Deck Size Toggle */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5">
                <button
                  type="button"
                  onClick={() => setDeckMode('topic')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    deckMode === 'topic'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  5 Topic
                </button>
                <button
                  type="button"
                  onClick={() => setDeckMode('chapter')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    deckMode === 'chapter'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  20 Chapter
                </button>
              </div>
              <span className="font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                {safeCardIndex + 1} / {cards.length}
              </span>
            </div>

            {/* Compact Interactive Flip Card */}
            {activeCard && (
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className={`group flex min-h-[200px] w-full flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  flipped
                    ? 'border-[var(--success)]/45 bg-[var(--success)]/5'
                    : 'border-[var(--border-strong)] bg-[var(--bg-card)] hover:border-[var(--accent)]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                      flipped
                        ? 'bg-[var(--success)]/15 text-[var(--success)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    }`}
                  >
                    {flipped ? 'Answer / Formula' : 'Question'}
                  </span>
                  <RotateCw className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-300 group-hover:rotate-45 group-hover:text-[var(--text-primary)]" />
                </div>

                <p
                  className={`my-4 text-center leading-relaxed ${
                    flipped
                      ? 'font-mono text-[12px] font-medium text-[var(--text-primary)]'
                      : 'font-serif text-[16px] font-medium text-[var(--text-primary)]'
                  }`}
                >
                  {flipped ? activeCard.back : activeCard.front}
                </p>

                <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                  <span className="truncate font-mono">{activeCard.source}</span>
                  <span>Tap to flip</span>
                </div>
              </button>
            )}

            {/* Prev / Next Controls */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handlePrevCard}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                onClick={handleNextCard}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-center">
            <Layers className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
            <p className="mt-2.5 font-serif text-[15px] font-medium text-[var(--text-primary)]">
              Generate Flashcards for <span className="font-mono">{subjectCode}</span>
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
              Create instant revision cards directly from your PEC syllabus.
            </p>
            <div className="mt-3.5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => loadLiveCards(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Load Live {subjectCode} Flashcards
              </button>
              <button
                type="button"
                onClick={() => setActiveView('sources')}
                className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                Upload PDFs in Sources &amp; Files
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Mini CGPA Trajectory Card */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3.5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                If Exam Today:{' '}
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {profile.currentCgpa.toFixed(1)}
                </span>{' '}
                CGPA
              </span>
            </div>
            <span className="font-mono text-[10.5px] text-[var(--warning)]">
              Target {profile.targetCgpa.toFixed(1)}
            </span>
          </div>

          <div className="mt-2 h-[86px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 4, left: 4, bottom: 2 }}>
                <defs>
                  <linearGradient id="radarCgpaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accentHex} stopOpacity={isDark ? 0.28 : 0.16} />
                    <stop offset="100%" stopColor={accentHex} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <YAxis
                  hide
                  domain={[
                    Math.max(5.5, profile.currentCgpa - 1.4),
                    Math.min(10, Math.max(profile.targetCgpa, profile.currentCgpa) + 0.3),
                  ]}
                />
                <ReferenceLine
                  y={profile.targetCgpa}
                  stroke={targetHex}
                  strokeDasharray="3 3"
                  strokeOpacity={0.8}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] shadow-sm">
                        <span className="font-mono font-medium">
                          {Number(payload[0].value).toFixed(2)} CGPA
                        </span>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={accentHex}
                  strokeWidth={2}
                  fill="url(#radarCgpaGrad)"
                  dot={{ r: 2.5, fill: accentHex, strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: accentHex, stroke: isDark ? '#232220' : '#FFFFFF', strokeWidth: 1.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <button
            type="button"
            onClick={() => setActiveView('cgpa-roadmap')}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
          >
            Open Full Roadmap
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
