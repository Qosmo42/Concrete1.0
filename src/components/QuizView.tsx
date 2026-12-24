import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  Clock,
  Sparkles,
  MapPin,
  MousePointerClick,
  ListChecks,
  BarChart3,
  Globe2,
  Map as MapIcon,
  LocateFixed,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import type { Place, QuizContinent, QuizFeedback, QuizMode, StudyScope } from '../types';
import { PLACES, formatArea, formatPopulation, getCategoryLabel } from '../data/places';
import {
  buildMultipleChoiceOptions,
  formatCountdown,
  type DailyQueueStatus,
} from '../lib/fsrsEngine';
import { WorldMap } from './WorldMap';

const CONTINENTS: QuizContinent[] = [
  'Africa',
  'Asia',
  'Europe',
  'North America',
  'South America',
  'Oceania',
];

function shufflePlaces(list: Place[]): Place[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface QuizViewProps {
  queue: DailyQueueStatus;
  quizMode: QuizMode;
  onQuizModeChange: (mode: QuizMode) => void;
  showMicrostateDots: boolean;
  dailyCompleted: number;
  dailyCorrect: number;
  dailyNewGoal: number;
  onSubmitAnswer: (
    target: Place,
    selected: Place,
    mode: QuizMode,
    options?: { isContinentDrill?: boolean }
  ) => QuizFeedback;
  onAdvanceQueue: () => void;
  onGoToDashboard: () => void;
  onAddBonusNew: (count: number) => void;
}

function getQuizCategoryBadge(place: Place): string {
  if (place.category === 'un-member') return 'UN Country';
  if (place.category === 'non-un-country') return 'Country';
  return 'Territory';
}

export const QuizView: React.FC<QuizViewProps> = ({
  queue,
  quizMode,
  onQuizModeChange,
  showMicrostateDots,
  dailyCompleted,
  dailyCorrect,
  dailyNewGoal,
  onSubmitAnswer,
  onAdvanceQueue,
  onGoToDashboard,
  onAddBonusNew,
}) => {
  // Study scope: Daily FSRS queue vs full Continent drill
  const [scope, setScope] = useState<StudyScope>('fsrs');
  const [selectedContinent, setSelectedContinent] = useState<QuizContinent>('Europe');
  const [includeTerritories, setIncludeTerritories] = useState(false);

  // Continent drill session state
  const [continentDeck, setContinentDeck] = useState<Place[]>([]);
  const [continentIndex, setContinentIndex] = useState(0);
  const [continentCorrectCount, setContinentCorrectCount] = useState(0);
  const [continentMissed, setContinentMissed] = useState<Place[]>([]);
  const [continentFinished, setContinentFinished] = useState(false);

  // Active question & feedback state
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [feedback, setFeedback] = useState<QuizFeedback | null>(null);
  const [activePlace, setActivePlace] = useState<Place | null>(queue.nextPlace);
  const [activeIsNew, setActiveIsNew] = useState<boolean>(queue.nextIsNew);

  // Explicit user-initiated camera triggers (never auto-zoom to the target country!)
  const [focusRequest, setFocusRequest] = useState<{ placeId: string; trigger: number; regional: boolean } | null>(null);
  const [resetTrigger, setResetTrigger] = useState(0);
  const [continentFocusTrigger, setContinentFocusTrigger] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const continentCounts = useMemo(() => {
    const counts = {} as Record<QuizContinent, { countries: number; total: number }>;
    for (const c of CONTINENTS) {
      counts[c] = { countries: 0, total: 0 };
    }
    for (const p of PLACES) {
      if (p.continent === 'Antarctica') continue;
      counts[p.continent].total += 1;
      if (p.category !== 'territory') {
        counts[p.continent].countries += 1;
      }
    }
    return counts;
  }, []);

  const currentContinentPool = useMemo(() => {
    return PLACES.filter(
      (p) =>
        p.continent === selectedContinent &&
        (includeTerritories || p.category !== 'territory')
    );
  }, [selectedContinent, includeTerritories]);

  const startContinentDeck = (placesToRun: Place[], shouldFrame = false) => {
    const shuffled = shufflePlaces(placesToRun);
    setContinentDeck(shuffled);
    setContinentIndex(0);
    setContinentCorrectCount(0);
    setContinentMissed([]);
    setContinentFinished(false);
    setFeedback(null);
    setSelectedPlace(null);
    setActivePlace(shuffled[0] ?? null);
    setActiveIsNew(false);
    if (shouldFrame) {
      setContinentFocusTrigger((n) => n + 1);
    }
  };

  // Start/reset continent deck whenever continent or territory filter changes while in continent mode
  useEffect(() => {
    if (scope === 'continent') {
      startContinentDeck(currentContinentPool, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, selectedContinent, includeTerritories]);

  // Keep activePlace synced with FSRS queue ONLY when in FSRS scope and not showing feedback
  useEffect(() => {
    if (scope !== 'fsrs') return;
    if (!feedback) {
      setActivePlace(queue.nextPlace);
      setActiveIsNew(queue.nextIsNew);
      setSelectedPlace(null);
    }
  }, [scope, queue.nextPlace?.id, queue.nextIsNew, feedback]);

  // Live 1-second timer for next review countdown when FSRS queue is finished
  useEffect(() => {
    if (scope !== 'fsrs' || activePlace) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [scope, activePlace]);

  // Multiple-choice options (prefer same continent pool in continent drill mode)
  const options = useMemo(() => {
    if (!activePlace || quizMode !== 'name-it') return [];
    return buildMultipleChoiceOptions(
      activePlace,
      scope === 'continent' ? currentContinentPool : undefined
    );
  }, [activePlace?.id, quizMode, scope, currentContinentPool]);

  // Keyboard shortcuts: Enter/Space to confirm or advance, 1–4 for Name It
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (feedback && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleNext();
        return;
      }
      if (!feedback && activePlace && quizMode === 'read-and-tap' && selectedPlace && e.key === 'Enter') {
        e.preventDefault();
        handleConfirmReadTap();
        return;
      }
      if (!feedback && activePlace && quizMode === 'name-it' && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (options[idx]) {
          e.preventDefault();
          handleChooseOption(options[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleScopeSwitch = (nextScope: StudyScope) => {
    if (nextScope === scope) return;
    setFeedback(null);
    setSelectedPlace(null);
    setScope(nextScope);
    if (nextScope === 'fsrs') {
      setActivePlace(queue.nextPlace);
      setActiveIsNew(queue.nextIsNew);
      setResetTrigger((n) => n + 1);
    }
  };

  const handleMapClick = (place: Place) => {
    if (feedback || !activePlace || quizMode !== 'read-and-tap') return;
    setSelectedPlace(place);
  };

  const recordResult = (target: Place, chosen: Place, mode: QuizMode) => {
    const result = onSubmitAnswer(target, chosen, mode, {
      isContinentDrill: scope === 'continent',
    });
    setFeedback(result);
    if (scope === 'continent') {
      if (result.status === 'correct') {
        setContinentCorrectCount((c) => c + 1);
      } else {
        setContinentMissed((prev) =>
          prev.some((p) => p.id === target.id) ? prev : [...prev, target]
        );
      }
    }
    return result;
  };

  const handleConfirmReadTap = () => {
    if (!activePlace || !selectedPlace || feedback) return;
    recordResult(activePlace, selectedPlace, 'read-and-tap');
  };

  const handleChooseOption = (chosen: Place) => {
    if (!activePlace || feedback) return;
    setSelectedPlace(chosen);
    recordResult(activePlace, chosen, 'name-it');
  };

  const handleNext = () => {
    setFeedback(null);
    setSelectedPlace(null);
    if (scope === 'continent') {
      const nextIdx = continentIndex + 1;
      if (nextIdx >= continentDeck.length) {
        setContinentFinished(true);
        setActivePlace(null);
      } else {
        setContinentIndex(nextIdx);
        setActivePlace(continentDeck[nextIdx]);
      }
    } else {
      onAdvanceQueue();
    }
  };

  const handleModeSwitch = (nextMode: QuizMode) => {
    if (nextMode === quizMode) return;
    setFeedback(null);
    setSelectedPlace(null);
    onQuizModeChange(nextMode);
  };

  const requestLocate = (placeId: string, regional = false) => {
    setFocusRequest((prev) => ({
      placeId,
      trigger: (prev?.trigger ?? 0) + 1,
      regional,
    }));
  };

  // Highlight IDs for WorldMap
  const selectedId = !feedback && quizMode === 'read-and-tap' ? selectedPlace?.id ?? null : null;
  const promptTargetId = !feedback && quizMode === 'name-it' ? activePlace?.id ?? null : null;
  const correctId = feedback ? feedback.target.id : null;
  const wrongId = feedback && feedback.status === 'wrong' ? feedback.selected.id : null;

  const accuracyPct = dailyCompleted > 0 ? Math.round((dailyCorrect / dailyCompleted) * 100) : 0;
  const continentAnsweredCount = continentIndex + (feedback ? 1 : 0);
  const continentTotal = continentDeck.length;
  const continentAccuracyPct =
    continentTotal > 0 ? Math.round((continentCorrectCount / continentTotal) * 100) : 0;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Top Quiz Control Bar */}
      <div className="z-10 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Study Scope Switcher: Daily FSRS vs By Continent */}
            <div className="flex items-center rounded-xl bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => handleScopeSwitch('fsrs')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  scope === 'fsrs'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Daily FSRS</span>
              </button>
              <button
                type="button"
                onClick={() => handleScopeSwitch('continent')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  scope === 'continent'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>By Continent</span>
              </button>
            </div>

            {/* Quiz Mode Switcher */}
            <div className="flex items-center rounded-xl bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => handleModeSwitch('read-and-tap')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  quizMode === 'read-and-tap'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                <span>Read &amp; Tap</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('name-it')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  quizMode === 'name-it'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>Name It</span>
              </button>
            </div>
          </div>

          {/* Right Status Pills */}
          {scope === 'fsrs' ? (
            <div className="flex items-center gap-1.5 text-xs font-medium sm:gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-800 ring-1 ring-amber-200/80"
                title="Due reviews waiting"
              >
                <Clock className="h-3 w-3" />
                <span>{queue.dueReviews.length} due</span>
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-sky-800 ring-1 ring-sky-200/80"
                title="New places remaining today"
              >
                <Sparkles className="h-3 w-3" />
                <span>{queue.newAvailableToday.length} new</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-sky-900 ring-1 ring-sky-200">
                <span>{selectedContinent}:</span>
                <span>
                  {Math.min(continentAnsweredCount, continentTotal)} / {continentTotal}
                </span>
              </span>
              <button
                type="button"
                onClick={() => startContinentDeck(currentContinentPool, false)}
                title="Shuffle & restart continent"
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">Restart</span>
              </button>
            </div>
          )}
        </div>

        {/* Continent Selector Strip (only visible in By Continent mode) */}
        {scope === 'continent' && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 bg-slate-50/90 px-3 py-1.5 sm:px-5">
            <div className="flex shrink-0 items-center gap-1.5">
              {CONTINENTS.map((c) => {
                const count = includeTerritories
                  ? continentCounts[c].total
                  : continentCounts[c].countries;
                const active = selectedContinent === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedContinent(c)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{c}</span>
                    <span
                      className={`text-[10px] ${
                        active ? 'text-sky-100' : 'text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">
              <button
                type="button"
                onClick={() => setIncludeTerritories((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  includeTerritories
                    ? 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{includeTerritories ? '+ Territories' : 'Countries only'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Thin Progress Bar in Continent Mode */}
        {scope === 'continent' && continentTotal > 0 && (
          <div className="h-1 w-full bg-slate-200/80">
            <div
              className="h-full bg-sky-500 transition-all duration-300"
              style={{
                width: `${Math.min(100, (continentAnsweredCount / continentTotal) * 100)}%`,
              }}
            />
          </div>
        )}
      </div>

      {/* Main Interactive Map Stage */}
      <div className="relative flex-1 min-h-0">
        <WorldMap
          mode={quizMode === 'read-and-tap' ? 'quiz-read' : 'quiz-name'}
          selectedId={selectedId}
          promptTargetId={promptTargetId}
          correctId={correctId}
          wrongId={wrongId}
          showMicrostateDots={showMicrostateDots}
          interactive={Boolean(activePlace) && !feedback && quizMode === 'read-and-tap'}
          focusPlaceId={focusRequest?.placeId ?? null}
          focusTrigger={focusRequest?.trigger ?? 0}
          regionalFocus={focusRequest?.regional ?? false}
          resetTrigger={resetTrigger}
          activeContinent={scope === 'continent' ? selectedContinent : null}
          continentFocusTrigger={continentFocusTrigger}
          showHoverTooltip={Boolean(feedback)}
          controlsAtTopRight={
            Boolean(activePlace) &&
            (quizMode === 'name-it' || Boolean(feedback) || Boolean(selectedPlace))
          }
          onPlaceClick={handleMapClick}
        />

        {/* Floating Prompt Card at Top (Read & Tap OR Name It) */}
        {activePlace && (
          <div className="pointer-events-none absolute top-3 left-0 right-0 z-10 flex justify-center px-3 sm:top-4">
            <div className="pointer-events-auto flex max-w-lg flex-col items-center rounded-2xl border border-slate-200/90 bg-white/95 px-5 py-2.5 text-center shadow-lg backdrop-blur-md sm:px-6 sm:py-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                {scope === 'fsrs' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 ${
                      activeIsNew
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {activeIsNew ? 'New Place' : 'Review'}
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-800">
                    {selectedContinent} • {continentIndex + 1}/{continentTotal}
                  </span>
                )}
                <span className="text-slate-400">•</span>
                <span className="text-slate-500">{getQuizCategoryBadge(activePlace)}</span>
              </div>

              {quizMode === 'read-and-tap' ? (
                <>
                  <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                    {activePlace.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {feedback
                      ? 'See result below'
                      : selectedPlace
                        ? 'Selection highlighted in yellow — tap Confirm when ready'
                        : 'Pan & zoom to find this place, then tap it'}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="mt-1 text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                    Which place is highlighted?
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-amber-500" />
                      <span>Pick one of the 4 choices (or press 1–4)</span>
                    </span>
                    {!feedback && (
                      <button
                        type="button"
                        onClick={() => requestLocate(activePlace.id, true)}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                      >
                        <LocateFixed className="h-3 w-3" />
                        <span>Zoom to it</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Read & Tap: Bottom Confirm Floating Bar */}
        {activePlace && !feedback && quizMode === 'read-and-tap' && selectedPlace && (
          <div className="animate-slide-up absolute bottom-4 left-0 right-0 z-20 flex justify-center px-4">
            <div className="flex items-center gap-2.5 rounded-2xl border border-yellow-300 bg-white/95 p-2 pl-4 shadow-xl backdrop-blur-md">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-yellow-400 ring-2 ring-yellow-600/40" />
              <span className="text-xs font-medium text-slate-700 sm:text-sm">
                Location selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedPlace(null)}
                className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleConfirmReadTap}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-95 sm:px-5 sm:text-sm"
              >
                Confirm
              </button>
            </div>
          </div>
        )}

        {/* Name It: Bottom 4 Multiple Choice Grid */}
        {activePlace && !feedback && quizMode === 'name-it' && (
          <div className="animate-slide-up absolute bottom-3 left-0 right-0 z-20 flex justify-center px-3 sm:bottom-5">
            <div className="grid w-full max-w-2xl grid-cols-1 gap-2 rounded-2xl border border-slate-200/90 bg-white/92 p-2.5 shadow-xl backdrop-blur-md sm:grid-cols-2 sm:gap-2.5 sm:p-3">
              {options.map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChooseOption(opt)}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-sm font-semibold text-slate-800 shadow-xs transition hover:border-sky-400 hover:bg-sky-50 hover:text-slate-950 active:scale-[0.98]"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-500">
                    {idx + 1}
                  </span>
                  <span className="truncate">{opt.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Instant Feedback Panel (Correct = Green, Wrong = Red + Green) */}
        {feedback && (
          <div className="animate-slide-up absolute bottom-3 left-0 right-0 z-20 flex justify-center px-3 sm:bottom-5">
            <div
              className={`w-full max-w-2xl rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md sm:p-4 ${
                feedback.status === 'correct'
                  ? 'border-emerald-300 bg-emerald-50/95'
                  : 'border-red-300 bg-white/96'
              }`}
            >
              {feedback.status === 'correct' ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-emerald-950 sm:text-lg">
                          {feedback.target.name}
                        </span>
                        <span className="rounded-full bg-emerald-200/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                          Correct!
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-emerald-900/85 sm:text-sm">
                        <span>
                          Pop: <strong className="font-semibold">{formatPopulation(feedback.target.population)}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Area: <strong className="font-semibold">{formatArea(feedback.target.areaKm2)}</strong>
                        </span>
                        <span>•</span>
                        <span>{getCategoryLabel(feedback.target)}</span>
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-emerald-700">
                        Next FSRS review scheduled in {feedback.intervalLabel}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-95"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                        <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
                        <span className="text-slate-500">You chose:</span>
                        <strong className="font-bold text-red-700">{feedback.selected.name}</strong>
                        <span className="text-slate-500">
                          (Pop: {formatPopulation(feedback.selected.population)})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                        <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        <span className="text-slate-500">Actual answer:</span>
                        <strong className="font-bold text-emerald-800">{feedback.target.name}</strong>
                        <span className="text-slate-600">
                          (Pop: {formatPopulation(feedback.target.population)} • Area: {formatArea(feedback.target.areaKm2)})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
                        <span>
                          {getCategoryLabel(feedback.target)} • Re-queued in {feedback.intervalLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => requestLocate(feedback.target.id, false)}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
                        >
                          <LocateFixed className="h-3 w-3" />
                          <span>Locate</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-95"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Continent Complete Summary Overlay */}
        {scope === 'continent' && continentFinished && !feedback && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[2px]">
            <div className="animate-slide-up w-full max-w-md rounded-3xl border border-slate-200 bg-white/95 p-6 text-center shadow-2xl backdrop-blur-md sm:p-7">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-600">
                <MapIcon className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-slate-900 sm:text-2xl">
                {selectedContinent} complete!
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                You completed all {continentTotal}{' '}
                {includeTerritories ? 'countries & territories' : 'countries'} in {selectedContinent}.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="text-lg font-bold text-slate-900">
                    {continentCorrectCount} / {continentTotal}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">Correct</div>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="text-lg font-bold text-emerald-600">
                    {continentAccuracyPct}%
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">Accuracy</div>
                </div>
              </div>

              {continentMissed.length > 0 && (
                <div className="mt-4 max-h-32 overflow-y-auto rounded-2xl border border-red-100 bg-red-50/60 p-3 text-left">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-red-700">
                    Missed ({continentMissed.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {continentMissed.map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-red-800 ring-1 ring-red-200"
                      >
                        {m.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-5 flex flex-col gap-2">
                {continentMissed.length > 0 && (
                  <button
                    type="button"
                    onClick={() => startContinentDeck(continentMissed, true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 active:scale-95"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Retry {continentMissed.length} missed</span>
                  </button>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => startContinentDeck(currentContinentPool, true)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 active:scale-95"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Restart</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToDashboard}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-95"
                  >
                    <BarChart3 className="h-4 w-4" />
                    <span>Mastery Map</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Daily FSRS Queue Completed Overlay */}
        {scope === 'fsrs' && !activePlace && !feedback && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[2px]">
            <div className="animate-slide-up w-full max-w-md rounded-3xl border border-slate-200 bg-white/95 p-6 text-center shadow-2xl backdrop-blur-md sm:p-8">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
                <Globe2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-slate-900 sm:text-2xl">
                Daily queue complete!
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                {dailyNewGoal === 0
                  ? 'All due reviews are caught up. New places are paused in Settings.'
                  : 'You’ve finished every due review and today’s new places.'}
              </p>

              {/* Next Review Countdown */}
              <div className="mt-5 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-4 py-3.5">
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-700">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Next scheduled review</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold tracking-tight text-slate-900">
                  {queue.nextScheduledDue
                    ? formatCountdown(queue.nextScheduledDue, now)
                    : 'No upcoming reviews'}
                </div>
              </div>

              {/* Today's Stats */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="text-lg font-bold text-slate-900">{dailyCompleted}</div>
                  <div className="text-[11px] font-medium text-slate-500">Reviews today</div>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="text-lg font-bold text-emerald-600">
                    {dailyCompleted > 0 ? `${accuracyPct}%` : '—'}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">Accuracy today</div>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => handleScopeSwitch('continent')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700 active:scale-95"
                >
                  <MapIcon className="h-4 w-4" />
                  <span>By Continent</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddBonusNew(5)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-95"
                >
                  <Sparkles className="h-4 w-4 text-sky-500" />
                  <span>Learn 5 more</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onGoToDashboard}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Open Mastery Map</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
