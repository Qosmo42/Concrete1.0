import { useCallback, useEffect, useMemo, useState } from 'react';
import { Globe2, BarChart3, Settings as SettingsIcon, WifiOff } from 'lucide-react';
import type {
  ActiveView,
  AppStorageData,
  Place,
  QuizFeedback,
  QuizMode,
  ReviewLogEntry,
  UserSettings,
} from './types';
import {
  buildDailyQueue,
  computeMasteryBreakdown,
  scheduleReview,
} from './lib/fsrsEngine';
import {
  createDefaultDaily,
  createEmptyStorage,
  getTodayKey,
  loadStorage,
  saveStorage,
} from './lib/storage';
import { QuizView } from './components/QuizView';
import { DashboardView } from './components/DashboardView';
import { SettingsView } from './components/SettingsView';

export function App() {
  const [data, setData] = useState<AppStorageData>(() => loadStorage());
  const [activeView, setActiveView] = useState<ActiveView>('quiz');
  const [bonusNewToday, setBonusNewToday] = useState(0);
  const [queueTick, setQueueTick] = useState(0);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  // Persist every state change to localStorage
  useEffect(() => {
    saveStorage(data);
  }, [data]);

  // Monitor online/offline status for a subtle offline indicator
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Refresh queue every 15 seconds while on QuizView so newly due short-term reviews appear automatically
  useEffect(() => {
    const id = window.setInterval(() => setQueueTick((t) => t + 1), 15000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveDailyGoal = data.settings.dailyNewGoal + bonusNewToday;

  const queue = useMemo(
    () =>
      buildDailyQueue(
        data.cards,
        data.daily,
        effectiveDailyGoal,
        data.settings.learningOrder,
        new Date()
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.cards, data.daily, effectiveDailyGoal, data.settings.learningOrder, queueTick]
  );

  const breakdown = useMemo(() => computeMasteryBreakdown(data.cards), [data.cards]);

  const handleSubmitAnswer = useCallback(
    (
      target: Place,
      selected: Place,
      mode: QuizMode,
      options?: { isContinentDrill?: boolean }
    ): QuizFeedback => {
      const now = new Date();
      const todayKey = getTodayKey(now);
      const correct = target.id === selected.id;
      const existing = data.cards[target.id];
      const wasUnseen = !existing || existing.totalReviews === 0;

      const scheduled = scheduleReview(existing, correct, now);

      const logEntry: ReviewLogEntry = {
        placeId: target.id,
        timestamp: now.toISOString(),
        mode,
        correct,
        selectedId: correct ? undefined : selected.id,
        rating: scheduled.grade as 1 | 2 | 3 | 4,
      };

      setData((prev) => {
        const daily = prev.daily.dateKey === todayKey ? prev.daily : createDefaultDaily(todayKey);
        const alreadyCountedToday = daily.newIntroducedIds.includes(target.id);
        const nextIntroduced =
          !options?.isContinentDrill && wasUnseen && !alreadyCountedToday
            ? [...daily.newIntroducedIds, target.id]
            : daily.newIntroducedIds;

        return {
          ...prev,
          cards: {
            ...prev.cards,
            [target.id]: scheduled.updated,
          },
          reviewHistory: [...prev.reviewHistory.slice(-4999), logEntry],
          daily: {
            ...daily,
            newIntroducedIds: nextIntroduced,
            reviewsCompleted: daily.reviewsCompleted + 1,
            correctCompleted: daily.correctCompleted + (correct ? 1 : 0),
          },
        };
      });

      if (correct) {
        return {
          status: 'correct',
          target,
          mode,
          nextDue: scheduled.nextDue,
          intervalLabel: scheduled.intervalLabel,
        };
      }
      return {
        status: 'wrong',
        target,
        selected,
        mode,
        nextDue: scheduled.nextDue,
        intervalLabel: scheduled.intervalLabel,
      };
    },
    [data.cards]
  );

  const handleAdvanceQueue = useCallback(() => {
    setQueueTick((t) => t + 1);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const handleImportData = useCallback((next: AppStorageData) => {
    setBonusNewToday(0);
    setData(next);
    setQueueTick((t) => t + 1);
  }, []);

  const handleResetAll = useCallback(() => {
    setBonusNewToday(0);
    setData(createEmptyStorage());
    setQueueTick((t) => t + 1);
  }, []);

  const handleAddBonusNew = useCallback((count: number) => {
    setBonusNewToday((n) => n + count);
    setQueueTick((t) => t + 1);
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50">
      {/* Sleek Distraction-Free Header */}
      <header className="z-30 flex min-h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900 px-3 pt-[env(safe-area-inset-top)] text-white shadow-sm sm:px-5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveView('quiz')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
            <Globe2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight sm:text-base">Atlas Recall</span>
              {isOffline && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  <WifiOff className="h-2.5 w-2.5" />
                  Offline
                </span>
              )}
            </div>
            <div className="hidden text-[10px] font-medium text-slate-400 sm:block">
              197 countries • 50 territories • {breakdown.progressPercent.toFixed(1)}% mastered
            </div>
          </div>
        </button>

        {/* Primary Navigation */}
        <nav className="flex items-center gap-1 rounded-xl bg-slate-800/90 p-1">
          <button
            type="button"
            onClick={() => setActiveView('quiz')}
            className={`relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3.5 ${
              activeView === 'quiz'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            <span>Study</span>
            {queue.remainingCount > 0 && (
              <span
                className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                  activeView === 'quiz'
                    ? 'bg-sky-600 text-white'
                    : 'bg-sky-500/30 text-sky-200'
                }`}
              >
                {queue.remainingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3.5 ${
              activeView === 'dashboard'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Mastery</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3.5 ${
              activeView === 'settings'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
            }`}
            aria-label="Settings"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="relative flex-1 min-h-0">
        {activeView === 'quiz' && (
          <QuizView
            queue={queue}
            quizMode={data.settings.defaultQuizMode}
            onQuizModeChange={(mode) => handleUpdateSettings({ defaultQuizMode: mode })}
            showMicrostateDots={data.settings.showMicrostateDots}
            dailyCompleted={data.daily.reviewsCompleted}
            dailyCorrect={data.daily.correctCompleted}
            dailyNewGoal={effectiveDailyGoal}
            onSubmitAnswer={handleSubmitAnswer}
            onAdvanceQueue={handleAdvanceQueue}
            onGoToDashboard={() => setActiveView('dashboard')}
            onAddBonusNew={handleAddBonusNew}
          />
        )}

        {activeView === 'dashboard' && (
          <DashboardView
            cards={data.cards}
            showMicrostateDots={data.settings.showMicrostateDots}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            data={data}
            cards={data.cards}
            onUpdateSettings={handleUpdateSettings}
            onImportData={handleImportData}
            onResetAll={handleResetAll}
          />
        )}
      </main>
    </div>
  );
}

export default App;
