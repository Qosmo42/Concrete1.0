import type { DatePlan } from "./types";
import { removeTemplate } from "./lib/templates";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Dumbbell, Settings, Utensils } from "lucide-react";
import type {
  ActiveTab,
  ExerciseTrackingType,
  AppData,
  AppSettings,
  CoachSuggestion,
  FightSession,
  FoodItem,
  FoodLogEntry,
  SavedMeal,
  WeekdayKey,
  WorkoutSession,
  WorkoutTemplate,
} from "./types";
import { createEmptyAppData, defaultStorage } from "./lib/storage";
import { makeId, toDateKey } from "./lib/date";
import { normalizeExerciseName } from "./lib/gym";
import { calcMacrosForGrams, round1 } from "./lib/macros";
import type { MealItem } from "./lib/gemini";
import { mealItemLogName } from "./lib/meal";
import { resolveDayTargets, swapScheduleDays } from "./lib/planner";
import { FoodTab } from "./components/FoodTab";
import { GymTab } from "./components/GymTab";
import { MonthTab } from "./components/MonthTab";
import { SettingsTab } from "./components/SettingsTab";
import type { ConfirmFoodDraft } from "./components/ConfirmFoodSheet";

export function App() {
  const [data, setData] = useState<AppData>(() => defaultStorage.load());
  const [activeTab, setActiveTab] = useState<ActiveTab>("food");
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey());

  useEffect(() => {
    defaultStorage.save(data);
  }, [data]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  const resolvedTargets = useMemo(
    () => resolveDayTargets(selectedDate, data),
    [selectedDate, data]
  );

  const todayFightSessions = useMemo(
    () => data.fightSessions.filter((f) => f.date === selectedDate),
    [data.fightSessions, selectedDate]
  );

  function handleLogFood(draft: ConfirmFoodDraft & { saveToLibrary: boolean }) {
    const nowIso = new Date().toISOString();
    const totals = calcMacrosForGrams(draft, draft.grams);

    setData((prev) => {
      let foods = prev.foods;
      let foodId = draft.existingFoodId;

      if (draft.saveToLibrary) {
        const existingIdx = foods.findIndex(
          (f) =>
            (foodId && f.id === foodId) ||
            (draft.barcode && f.barcode === draft.barcode) ||
            f.name.toLowerCase() === draft.name.toLowerCase()
        );
        if (existingIdx >= 0) {
          foodId = foods[existingIdx].id;
          const updatedItem: FoodItem = {
            ...foods[existingIdx],
            name: draft.name,
            brand: draft.brand ?? foods[existingIdx].brand,
            barcode: draft.barcode ?? foods[existingIdx].barcode,
            kcalPer100g: draft.kcalPer100g,
            proteinPer100g: draft.proteinPer100g,
            carbsPer100g: draft.carbsPer100g,
            fatPer100g: draft.fatPer100g,
            defaultGrams: draft.grams,
            updatedAt: nowIso,
          };
          foods = foods.map((f, i) => (i === existingIdx ? updatedItem : f));
        } else {
          foodId = makeId("food");
          foods = [
            {
              id: foodId,
              name: draft.name,
              brand: draft.brand,
              barcode: draft.barcode,
              kcalPer100g: draft.kcalPer100g,
              proteinPer100g: draft.proteinPer100g,
              carbsPer100g: draft.carbsPer100g,
              fatPer100g: draft.fatPer100g,
              defaultGrams: draft.grams,
              source: draft.source,
              updatedAt: nowIso,
            },
            ...foods,
          ];
        }
      }

      const entry: FoodLogEntry = {
        id: makeId("log"),
        date: selectedDate,
        name: draft.name,
        grams: draft.grams,
        kcal: totals.kcal,
        protein: totals.protein,
        carbs: totals.carbs,
        fat: totals.fat,
        foodId,
        kcalPer100g: draft.kcalPer100g,
        proteinPer100g: draft.proteinPer100g,
        carbsPer100g: draft.carbsPer100g,
        fatPer100g: draft.fatPer100g,
        loggedAt: nowIso,
      };

      return {
        ...prev,
        foods,
        foodLogs: [entry, ...prev.foodLogs],
      };
    });
  }

  function handleLogCoachSuggestion(s: CoachSuggestion) {
    const nowIso = new Date().toISOString();
    const g = Math.max(1, s.grams || 100);
    const factor = 100 / g;
    const entry: FoodLogEntry = {
      id: makeId("log"),
      date: selectedDate,
      name: s.name,
      grams: g,
      kcal: Math.round(s.kcal),
      protein: round1(s.protein),
      carbs: round1(s.carbs),
      fat: round1(s.fat),
      kcalPer100g: Math.round(s.kcal * factor),
      proteinPer100g: round1(s.protein * factor),
      carbsPer100g: round1(s.carbs * factor),
      fatPer100g: round1(s.fat * factor),
      loggedAt: nowIso,
    };
    setData((prev) => ({
      ...prev,
      foodLogs: [entry, ...prev.foodLogs],
    }));
  }

  function handleLogMeal(items: MealItem[], saveAsMealName?: string) {
    const now = Date.now();
    const entries: FoodLogEntry[] = items.map((it, i) => {
      const m = calcMacrosForGrams(it, it.grams);
      return {
        id: makeId("log"),
        date: selectedDate,
        name: mealItemLogName(it),
        grams: it.grams,
        ...m,
        kcalPer100g: it.kcalPer100g,
        proteinPer100g: it.proteinPer100g,
        carbsPer100g: it.carbsPer100g,
        fatPer100g: it.fatPer100g,
        loggedAt: new Date(now + (items.length - i)).toISOString(),
      };
    });

    setData((prev) => {
      let savedMeals = prev.savedMeals;
      if (saveAsMealName && saveAsMealName.trim()) {
        const meal: SavedMeal = {
          id: makeId("meal"),
          name: saveAsMealName.trim(),
          items: items.map((it) => ({
            id: makeId("smi"),
            name: mealItemLogName(it),
            grams: it.grams,
            kcalPer100g: it.kcalPer100g,
            proteinPer100g: it.proteinPer100g,
            carbsPer100g: it.carbsPer100g,
            fatPer100g: it.fatPer100g,
          })),
          updatedAt: new Date(now).toISOString(),
        };
        savedMeals = [meal, ...savedMeals];
      }
      return {
        ...prev,
        savedMeals,
        foodLogs: [...entries, ...prev.foodLogs],
      };
    });
  }

  function handleLogSavedMeal(meal: SavedMeal) {
    const now = Date.now();
    const entries: FoodLogEntry[] = meal.items.map((it, i) => {
      const m = calcMacrosForGrams(it, it.grams);
      return {
        id: makeId("log"),
        date: selectedDate,
        name: it.name,
        grams: it.grams,
        ...m,
        kcalPer100g: it.kcalPer100g,
        proteinPer100g: it.proteinPer100g,
        carbsPer100g: it.carbsPer100g,
        fatPer100g: it.fatPer100g,
        loggedAt: new Date(now + (meal.items.length - i)).toISOString(),
      };
    });
    setData((prev) => ({
      ...prev,
      foodLogs: [...entries, ...prev.foodLogs],
    }));
  }

  function handleSaveMeal(meal: SavedMeal) {
    setData((prev) => ({
      ...prev,
      savedMeals: [meal, ...prev.savedMeals.filter((m) => m.id !== meal.id)],
    }));
  }

  function handleDeleteSavedMeal(mealId: string) {
    setData((prev) => ({
      ...prev,
      savedMeals: prev.savedMeals.filter((m) => m.id !== mealId),
    }));
  }

  function handleCopyEntries(sourceEntries: FoodLogEntry[]) {
    const now = Date.now();
    const copies: FoodLogEntry[] = sourceEntries.map((e, i) => ({
      ...e,
      id: makeId("log"),
      date: selectedDate,
      loggedAt: new Date(now + (sourceEntries.length - i)).toISOString(),
    }));
    setData((prev) => ({
      ...prev,
      foodLogs: [...copies, ...prev.foodLogs],
    }));
  }

  function handleToggleDayMode() {
    const nextMode = resolvedTargets.mode === "training" ? "off" : "training";
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        dayModeOverrides: {
          ...(prev.settings.dayModeOverrides ?? {}),
          [selectedDate]: nextMode,
        },
      },
    }));
  }

  function handleUpdateEntryGrams(entryId: string, grams: number) {
    setData((prev) => ({
      ...prev,
      foodLogs: prev.foodLogs.map((entry) => {
        if (entry.id !== entryId) return entry;
        if (entry.kcalPer100g !== undefined) {
          const next = calcMacrosForGrams(
            {
              kcalPer100g: entry.kcalPer100g,
              proteinPer100g: entry.proteinPer100g ?? 0,
              carbsPer100g: entry.carbsPer100g ?? 0,
              fatPer100g: entry.fatPer100g ?? 0,
            },
            grams
          );
          return { ...entry, grams, ...next };
        }
        const ratio = entry.grams > 0 ? grams / entry.grams : 1;
        return {
          ...entry,
          grams,
          kcal: Math.round(entry.kcal * ratio),
          protein: round1(entry.protein * ratio),
          carbs: round1(entry.carbs * ratio),
          fat: round1(entry.fat * ratio),
        };
      }),
    }));
  }

  function handleDeleteEntry(entryId: string) {
    setData((prev) => ({
      ...prev,
      foodLogs: prev.foodLogs.filter((e) => e.id !== entryId),
    }));
  }

  function handleUpsertWorkout(session: WorkoutSession) {
    setData((prev) => {
      const exists = prev.workouts.some((w) => w.id === session.id || w.date === session.date);
      const workouts = exists
        ? prev.workouts.map((w) =>
            w.id === session.id || w.date === session.date ? session : w
          )
        : [session, ...prev.workouts];
      return { ...prev, workouts };
    });
  }

  function handleSaveTemplate(template: WorkoutTemplate) {
    setData((prev) => {
      const exists = prev.workoutTemplates.some((t) => t.id === template.id);
      const workoutTemplates = exists
        ? prev.workoutTemplates.map((t) => (t.id === template.id ? template : t))
        : [template, ...prev.workoutTemplates];
      return { ...prev, workoutTemplates };
    });
  }

  function handleDeleteTemplate(templateId: string) {
    setData((prev) => {
      const r = removeTemplate(prev.workoutTemplates, prev.weeklySchedule, templateId);
      const datePlans: Record<string, DatePlan[]> = {};
      for (const [k, list] of Object.entries(prev.datePlans ?? {})) {
        const kept = list.filter((p) => !(p.kind === "template" && p.templateId === templateId));
        if (kept.length > 0) datePlans[k] = kept;
      }
      return { ...prev, workoutTemplates: r.templates, weeklySchedule: r.schedule, datePlans };
    });
  }

  function handleSetDatePlan(date: string, plan: DatePlan[] | null) {
    setData((prev) => {
      const datePlans = { ...(prev.datePlans ?? {}) };
      if (plan && plan.length > 0) datePlans[date] = plan;
      else delete datePlans[date];
      return { ...prev, datePlans };
    });
  }

  function handleAssignDay(day: WeekdayKey, templateId: string | null) {
    setData((prev) => ({
      ...prev,
      weeklySchedule: {
        ...prev.weeklySchedule,
        [day]: templateId,
      },
    }));
  }

  function handleSwapDays(dayA: WeekdayKey, dayB: WeekdayKey) {
    setData((prev) => ({
      ...prev,
      weeklySchedule: swapScheduleDays(prev.weeklySchedule, dayA, dayB),
    }));
  }

  function handleAddFightSession(session: FightSession) {
    setData((prev) => ({
      ...prev,
      fightSessions: [session, ...prev.fightSessions],
    }));
  }

  function handleDeleteFightSession(id: string) {
    setData((prev) => ({
      ...prev,
      fightSessions: prev.fightSessions.filter((f) => f.id !== id),
    }));
  }

  function handleSetPlanExerciseCompleted(exerciseName: string, completed: boolean) {
    setData((prev) => {
      const map = { ...(prev.completedPlanExercises ?? {}) };
      const cur = map[selectedDate] ?? [];
      const lower = exerciseName.toLowerCase();
      const exists = cur.some((x) => x.toLowerCase() === lower);
      if (completed && !exists) {
        map[selectedDate] = [...cur, exerciseName];
        return { ...prev, completedPlanExercises: map };
      }
      if (!completed && exists) {
        map[selectedDate] = cur.filter((x) => x.toLowerCase() !== lower);
        return { ...prev, completedPlanExercises: map };
      }
      return prev;
    });
  }

  function handleSaveCustomExerciseType(exerciseName: string, trackingType: ExerciseTrackingType) {
    const key = normalizeExerciseName(exerciseName);
    if (!key) return;
    setData((prev) => ({
      ...prev,
      customExerciseTypes: {
        ...(prev.customExerciseTypes ?? {}),
        [key]: trackingType,
      },
    }));
  }

  function handleTogglePlanExercise(exerciseName: string) {
    setData((prev) => {
      const map = { ...(prev.completedPlanExercises ?? {}) };
      const cur = map[selectedDate] ?? [];
      const lower = exerciseName.toLowerCase();
      const exists = cur.some((x) => x.toLowerCase() === lower);
      map[selectedDate] = exists
        ? cur.filter((x) => x.toLowerCase() !== lower)
        : [...cur, exerciseName];
      return { ...prev, completedPlanExercises: map };
    });
  }

  function handleUpdateSettings(settings: AppSettings) {
    setData((prev) => ({ ...prev, settings }));
  }

  function handleImportData(next: AppData) {
    setData(next);
  }

  function handleClearData() {
    defaultStorage.clear();
    setData(createEmptyAppData());
  }

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof Utensils }> = [
    { id: "food", label: "Food", icon: Utensils },
    { id: "gym", label: "Gym", icon: Dumbbell },
    { id: "month", label: "Month", icon: CalendarDays },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-[#F5F3EE] sm:border-x sm:border-[rgba(17,20,20,0.085)]">
      <main className="safe-top flex-1 px-4 pb-24">
        {activeTab === "food" && (
          <FoodTab
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            targets={resolvedTargets.targets}
            dayMode={resolvedTargets.mode}
            splitTargetsEnabled={resolvedTargets.splitEnabled}
            onToggleDayMode={handleToggleDayMode}
            todayFightSessions={todayFightSessions}
            geminiApiKey={data.settings.geminiApiKey}
            foods={data.foods}
            foodLogs={data.foodLogs}
            savedMeals={data.savedMeals}
            onLogFood={handleLogFood}
            onLogCoachSuggestion={handleLogCoachSuggestion}
            onLogMeal={handleLogMeal}
            onLogSavedMeal={handleLogSavedMeal}
            onSaveMeal={handleSaveMeal}
            onDeleteSavedMeal={handleDeleteSavedMeal}
            onCopyEntries={handleCopyEntries}
            onUpdateEntryGrams={handleUpdateEntryGrams}
            onDeleteEntry={handleDeleteEntry}
            onOpenSettings={() => setActiveTab("settings")}
            caloriesOnly={data.settings.trackingMode === "calories_only"}
            coachProfile={{
              nutritionGoal: data.settings.nutritionGoal,
              weightKg: data.settings.body?.weightKg,
              heightCm: data.settings.body?.heightCm,
            }}
          />
        )}
        {activeTab === "gym" && (
          <GymTab
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            workouts={data.workouts}
            templates={data.workoutTemplates}
            weeklySchedule={data.weeklySchedule}
            datePlans={data.datePlans}
            fightSessions={data.fightSessions}
            completedPlanExercises={data.completedPlanExercises?.[selectedDate] ?? []}
            customExerciseTypes={data.customExerciseTypes ?? {}}
            onSaveCustomExerciseType={handleSaveCustomExerciseType}
            onSetPlanExerciseCompleted={handleSetPlanExerciseCompleted}
            onTogglePlanExercise={handleTogglePlanExercise}
            onUpsertWorkout={handleUpsertWorkout}
            onSaveTemplate={handleSaveTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onAssignDay={handleAssignDay}
            onSwapDays={handleSwapDays}
            onAddFightSession={handleAddFightSession}
            onDeleteFightSession={handleDeleteFightSession}
          />
        )}
        {activeTab === "month" && (
          <MonthTab
            data={data}
            selectedDate={selectedDate}
            onSetDatePlan={handleSetDatePlan}
            onJumpToDate={(date, tab) => {
              setSelectedDate(date);
              setActiveTab(tab);
            }}
          />
        )}
        {activeTab === "settings" && (
          <SettingsTab
            data={data}
            onUpdateSettings={handleUpdateSettings}
            onImportData={handleImportData}
            onClearData={handleClearData}
          />
        )}
      </main>

      {/* Fixed iPhone Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="safe-bottom fixed right-0 bottom-0 left-0 z-40 mx-auto max-w-[480px] border-t border-[rgba(17,20,20,0.085)] bg-white/95 backdrop-blur-xs"
      >
        <div className="grid grid-cols-4 px-2 pt-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-colors ${
                  active ? "text-[#E85D26]" : "text-[#555A58]"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.1 : 1.75} />
                <span className="text-[11px] font-semibold tracking-tight">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
