import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Plus,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import type {
  DatePlan,
  ExerciseTrackingType,
  FightSession,
  MuscleGroup,
  WeekdayKey,
  WeeklySchedule,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from "../types";
import {
  getCardioInclineMeta,
  getDefaultRepsModeForExercise,
  resolveExerciseTrackingType,
  supportsRepsTimeToggle,
} from "../lib/exercises";
import { formatDayHeading, formatShortDate, makeId, shiftDateKey, toDateKey } from "../lib/date";
import {
  computeSessionSummary,
  estimate1RM,
  formatCardioSetSummary,
  formatExerciseCompactSummary,
  formatTimedSetSummary,
  getExerciseHistory,
  getExercisePRs,
  getLoggedExerciseNames,
  getPreviousExerciseSession,
  normalizeExerciseName,
} from "../lib/gym";
import { parseNum, round1 } from "../lib/macros";
import { WeeklyCalendarCard } from "./WeeklyCalendarCard";
import { WorkoutTemplatesModal } from "./WorkoutTemplatesModal";
import { FightLogView } from "./FightLogView";
import { ExercisePickerPanel } from "./ExercisePickerPanel";

interface GymTabProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  workouts: WorkoutSession[];
  templates: WorkoutTemplate[];
  weeklySchedule: WeeklySchedule;
  datePlans?: Record<string, DatePlan[]>;
  fightSessions: FightSession[];
  completedPlanExercises: string[];
  customExerciseTypes?: Record<string, ExerciseTrackingType>;
  onSaveCustomExerciseType?: (exerciseName: string, type: ExerciseTrackingType) => void;
  onSetPlanExerciseCompleted?: (exerciseName: string, completed: boolean) => void;
  onTogglePlanExercise: (exerciseName: string) => void;
  onUpsertWorkout: (session: WorkoutSession) => void;
  onSaveTemplate: (template: WorkoutTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
  onAssignDay: (day: WeekdayKey, templateId: string | null) => void;
  onSwapDays: (dayA: WeekdayKey, dayB: WeekdayKey) => void;
  onAddFightSession: (session: FightSession) => void;
  onDeleteFightSession: (id: string) => void;
}

export function GymTab({
  selectedDate,
  onChangeDate,
  workouts,
  templates,
  weeklySchedule,
  datePlans,
  fightSessions,
  completedPlanExercises,
  customExerciseTypes,
  onSaveCustomExerciseType,
  onSetPlanExerciseCompleted,
  onTogglePlanExercise,
  onUpsertWorkout,
  onSaveTemplate,
  onDeleteTemplate,
  onAssignDay,
  onSwapDays,
  onAddFightSession,
  onDeleteFightSession,
}: GymTabProps) {
  const [view, setView] = useState<"log" | "fight" | "progress">("log");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [selectedProgressExercise, setSelectedProgressExercise] = useState<string>("");
  const [dayListCollapsed, setDayListCollapsed] = useState<boolean>(false);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  const todayKey = toDateKey();
  const currentSession = useMemo(
    () => workouts.find((w) => w.date === selectedDate) ?? null,
    [workouts, selectedDate]
  );

  // When switching date, auto-collapse the day list if that session is already finished
  useEffect(() => {
    setDayListCollapsed(Boolean(currentSession?.completed));
    setCollapsedMap({});
  }, [selectedDate, currentSession?.id]);

  const sessionSummary = useMemo(
    () => (currentSession ? computeSessionSummary(currentSession, customExerciseTypes) : null),
    [currentSession, customExerciseTypes]
  );

  const loggedNames = useMemo(() => getLoggedExerciseNames(workouts), [workouts]);

  const activeProgressExercise =
    selectedProgressExercise && loggedNames.includes(selectedProgressExercise)
      ? selectedProgressExercise
      : loggedNames[0] || "";

  const progressHistory = useMemo(
    () => (activeProgressExercise ? getExerciseHistory(workouts, activeProgressExercise) : []),
    [workouts, activeProgressExercise]
  );

  const progressPRs = useMemo(() => getExercisePRs(progressHistory), [progressHistory]);

  function isExerciseCollapsed(ex: WorkoutExercise): boolean {
    if (collapsedMap[ex.id] !== undefined) return collapsedMap[ex.id];
    return Boolean(ex.completed);
  }

  function toggleExerciseCollapsed(ex: WorkoutExercise) {
    const currentlyCollapsed = isExerciseCollapsed(ex);
    setCollapsedMap((prev) => ({ ...prev, [ex.id]: !currentlyCollapsed }));
  }

  function ensureSession(): WorkoutSession {
    if (currentSession) return currentSession;
    return {
      id: makeId("wk"),
      date: selectedDate,
      exercises: [],
      updatedAt: new Date().toISOString(),
    };
  }

  function handleStartTemplate(template: WorkoutTemplate) {
    const session = ensureSession();
    const existingKeys = new Set(session.exercises.map((e) => normalizeExerciseName(e.name)));
    const added: WorkoutExercise[] = template.exercises
      .filter((te) => !existingKeys.has(normalizeExerciseName(te.name)))
      .map((te) => {
        const trackingType = resolveExerciseTrackingType(te, customExerciseTypes);
        const prev = getPreviousExerciseSession(
          workouts,
          te.name,
          selectedDate,
          te.category,
          trackingType
        );
        if (trackingType === "cardio") {
          const ref = prev?.sets[0];
          const firstInterval: WorkoutSet = {
            id: makeId("set"),
            weightKg: 0,
            reps: 0,
            durationMin: te.targetMinutes ?? ref?.durationMin,
            speedKmh: te.targetSpeedKmh ?? ref?.speedKmh,
            incline: te.targetIncline ?? ref?.incline,
            intensity: te.targetIntensity ?? ref?.intensity,
          };
          return {
            id: makeId("ex"),
            name: te.name,
            category: "cardio",
            trackingType: "cardio",
            sets: [firstInterval],
          };
        }
        if (trackingType === "timed") {
          const setCount = Math.max(1, Math.min(8, te.targetSets ?? (prev?.sets.length || 3)));
          const sets: WorkoutSet[] = Array.from({ length: setCount }).map((_, idx) => {
            const ref = prev?.sets[idx] ?? prev?.sets[prev.sets.length - 1];
            return {
              id: makeId("set"),
              weightKg: ref?.weightKg ?? 0,
              reps: 0,
              durationSec: te.targetDurationSec ?? ref?.durationSec ?? 45,
              ...(ref?.intensity ? { intensity: ref.intensity } : {}),
            };
          });
          return {
            id: makeId("ex"),
            name: te.name,
            trackingType: "timed",
            durationUnit: "sec",
            sets,
          };
        }
        const setCount = Math.max(1, Math.min(8, te.targetSets ?? (prev?.sets.length || 3)));
        const sets = Array.from({ length: setCount }).map((_, idx) => {
          const ref = prev?.sets[idx] ?? prev?.sets[prev.sets.length - 1];
          return {
            id: makeId("set"),
            weightKg: trackingType === "bodyweight" ? ref?.weightKg ?? 0 : ref?.weightKg ?? 0,
            reps: ref?.reps ?? (parseNum(te.targetReps?.split("-")[0] ?? "") || 0),
          };
        });
        return {
          id: makeId("ex"),
          name: te.name,
          trackingType,
          sets,
        };
      });

    if (added.length > 0) {
      onUpsertWorkout({
        ...session,
        completed: false,
        exercises: [...session.exercises, ...added],
        updatedAt: new Date().toISOString(),
      });
      setDayListCollapsed(false);
    }
    setView("log");
  }

  function addExercise(
    name: string,
    category?: MuscleGroup,
    explicitTrackingType?: ExerciseTrackingType
  ) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const trackingType = resolveExerciseTrackingType(
      { name: trimmed, category, trackingType: explicitTrackingType },
      customExerciseTypes
    );
    if (explicitTrackingType && onSaveCustomExerciseType) {
      onSaveCustomExerciseType(trimmed, explicitTrackingType);
    }

    const session = ensureSession();
    const prev = getPreviousExerciseSession(
      workouts,
      trimmed,
      selectedDate,
      category,
      trackingType
    );

    let firstSet: WorkoutSet;
    if (trackingType === "cardio") {
      firstSet = {
        id: makeId("set"),
        weightKg: 0,
        reps: 0,
        ...(prev?.sets[0]?.durationMin ? { durationMin: prev.sets[0].durationMin } : {}),
        ...(prev?.sets[0]?.speedKmh ? { speedKmh: prev.sets[0].speedKmh } : {}),
        ...(prev?.sets[0]?.incline ? { incline: prev.sets[0].incline } : {}),
        ...(prev?.sets[0]?.intensity ? { intensity: prev.sets[0].intensity } : {}),
      };
    } else if (trackingType === "timed") {
      firstSet = {
        id: makeId("set"),
        weightKg: prev?.sets[0]?.weightKg ?? 0,
        reps: 0,
        durationSec: prev?.sets[0]?.durationSec ?? 45,
        ...(prev?.sets[0]?.intensity ? { intensity: prev.sets[0].intensity } : {}),
      };
    } else if (trackingType === "bodyweight") {
      firstSet = {
        id: makeId("set"),
        weightKg: prev?.sets[0]?.weightKg ?? 0,
        reps: prev?.sets[0]?.reps ?? 0,
      };
    } else {
      firstSet = prev?.sets[0]
        ? { id: makeId("set"), weightKg: prev.sets[0].weightKg, reps: prev.sets[0].reps }
        : { id: makeId("set"), weightKg: 0, reps: 0 };
    }

    const newEx: WorkoutExercise = {
      id: makeId("ex"),
      name: trimmed,
      ...(trackingType === "cardio" ? { category: "cardio" } : category ? { category } : {}),
      trackingType,
      ...(trackingType === "timed" ? { durationUnit: "sec" } : {}),
      ...(trackingType === "bodyweight" && (prev?.sets[0]?.weightKg ?? 0) > 0
        ? { addedWeight: true }
        : {}),
      sets: [firstSet],
    };

    const updated: WorkoutSession = {
      ...session,
      completed: false,
      exercises: [...session.exercises, newEx],
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
    setDayListCollapsed(false);
    setCollapsedMap((prevMap) => ({ ...prevMap, [newEx.id]: false }));
    setPickerOpen(false);
  }

  function addSet(exerciseId: string) {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        const type = resolveExerciseTrackingType(ex, customExerciseTypes);
        const lastSet = ex.sets[ex.sets.length - 1];
        const prev = getPreviousExerciseSession(workouts, ex.name, selectedDate, ex.category, type);
        const nextIdx = ex.sets.length;
        const prevRef = prev?.sets[nextIdx] ?? prev?.sets[prev.sets.length - 1];

        if (type === "cardio") {
          const src = lastSet ?? prevRef;
          return {
            ...ex,
            completed: false,
            sets: [
              ...ex.sets,
              {
                id: makeId("set"),
                weightKg: 0,
                reps: 0,
                ...(src?.durationMin ? { durationMin: src.durationMin } : {}),
                ...(src?.speedKmh ? { speedKmh: src.speedKmh } : {}),
                ...(src?.incline ? { incline: src.incline } : {}),
                ...(src?.intensity ? { intensity: src.intensity } : {}),
              },
            ],
          };
        }
        if (type === "timed") {
          const src = lastSet ?? prevRef;
          return {
            ...ex,
            completed: false,
            sets: [
              ...ex.sets,
              {
                id: makeId("set"),
                weightKg: src?.weightKg ?? 0,
                reps: 0,
                durationSec: src?.durationSec ?? 45,
                ...(src?.intensity ? { intensity: src.intensity } : {}),
              },
            ],
          };
        }
        return {
          ...ex,
          completed: false,
          sets: [
            ...ex.sets,
            {
              id: makeId("set"),
              weightKg: lastSet ? lastSet.weightKg : prevRef?.weightKg ?? 0,
              reps: lastSet ? lastSet.reps : prevRef?.reps ?? 0,
            },
          ],
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function updateCardioSet(
    exerciseId: string,
    setId: string,
    field: "durationMin" | "speedKmh" | "incline" | "intensity",
    raw: string
  ) {
    if (!currentSession) return;
    const parsed = parseNum(raw);
    const val =
      Number.isFinite(parsed) && parsed > 0
        ? field === "intensity"
          ? Math.min(10, Math.max(1, Math.round(parsed)))
          : parsed
        : undefined;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) => (s.id === setId ? { ...s, [field]: val } : s)),
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function updateTimedSet(
    exerciseId: string,
    setId: string,
    field: "duration" | "weightKg" | "intensity",
    raw: string,
    unit: "sec" | "min"
  ) {
    if (!currentSession) return;
    const parsed = parseNum(raw);
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) => {
            if (s.id !== setId) return s;
            if (field === "duration") {
              const sec =
                Number.isFinite(parsed) && parsed > 0
                  ? Math.round(unit === "min" ? parsed * 60 : parsed)
                  : undefined;
              return { ...s, durationSec: sec };
            }
            if (field === "weightKg") {
              return { ...s, weightKg: Math.max(0, Number.isFinite(parsed) ? parsed : 0) };
            }
            const rpe =
              Number.isFinite(parsed) && parsed > 0
                ? Math.min(10, Math.max(1, Math.round(parsed)))
                : undefined;
            return { ...s, intensity: rpe };
          }),
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function updateSet(exerciseId: string, setId: string, field: "weightKg" | "reps", raw: string) {
    if (!currentSession) return;
    const val = Math.max(0, parseNum(raw) || 0);
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId ? { ...s, [field]: field === "reps" ? Math.round(val) : val } : s
          ),
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function toggleSetCompleted(exerciseId: string, setId: string) {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId ? { ...s, completed: !s.completed } : s
          ),
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function toggleExerciseDone(ex: WorkoutExercise) {
    if (!currentSession) return;
    const nextDone = !ex.completed;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((item) => {
        if (item.id !== ex.id) return item;
        return {
          ...item,
          completed: nextDone,
          sets: nextDone
            ? item.sets.map((s) => ({ ...s, completed: true }))
            : item.sets,
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
    if (onSetPlanExerciseCompleted) {
      onSetPlanExerciseCompleted(ex.name, nextDone);
    }
    // Marking Done collapses the card neatly; unmarking expands it
    setCollapsedMap((prev) => ({ ...prev, [ex.id]: nextDone }));
  }

  function toggleBodyweightAddedKg(exerciseId: string) {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        const nextAdded = !ex.addedWeight;
        return {
          ...ex,
          addedWeight: nextAdded,
          sets: nextAdded ? ex.sets : ex.sets.map((s) => ({ ...s, weightKg: 0 })),
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function switchExerciseRepsTimeMode(ex: WorkoutExercise, targetMode: "reps" | "time") {
    if (!currentSession) return;
    const nextType: ExerciseTrackingType =
      targetMode === "time" ? "timed" : getDefaultRepsModeForExercise(ex.name);
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((item) => {
        if (item.id !== ex.id) return item;
        return {
          ...item,
          trackingType: nextType,
          ...(nextType === "timed" ? { durationUnit: item.durationUnit ?? "sec" } : {}),
          sets:
            nextType === "timed"
              ? item.sets.map((s) => ({
                  ...s,
                  durationSec: s.durationSec ?? 45,
                }))
              : item.sets,
        };
      }),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function switchDurationUnit(exerciseId: string, unit: "sec" | "min") {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises.map((ex) =>
        ex.id === exerciseId ? { ...ex, durationUnit: unit } : ex
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function handleFinishTraining() {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      completed: true,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
    setDayListCollapsed(true);
  }

  function handleEditWorkout() {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      completed: false,
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
    setDayListCollapsed(false);
  }

  function deleteSet(exerciseId: string, setId: string) {
    if (!currentSession) return;
    const updated: WorkoutSession = {
      ...currentSession,
      exercises: currentSession.exercises
        .map((ex) => {
          if (ex.id !== exerciseId) return ex;
          return { ...ex, sets: ex.sets.filter((s) => s.id !== setId) };
        })
        .filter((ex) => ex.sets.length > 0),
      updatedAt: new Date().toISOString(),
    };
    onUpsertWorkout(updated);
  }

  function deleteExercise(exerciseId: string) {
    if (!currentSession) return;
    onUpsertWorkout({
      ...currentSession,
      exercises: currentSession.exercises.filter((ex) => ex.id !== exerciseId),
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <div className="space-y-[11px]">
      {/* Compact Header + Segmented Date Stepper */}
      <header className="flex items-end justify-between gap-2 pb-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <img src="./icons/icon.svg" alt="" className="h-6 w-6 rounded-[6px]" />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#555A58]">
              DAYZERO
            </span>
          </div>
          <h1 className="mt-1 truncate font-display text-[23px] leading-tight font-bold tracking-[-0.02em] text-[#111414]">
            {view === "progress" ? "PRs & Progression" : formatDayHeading(selectedDate, todayKey)}
          </h1>
        </div>

        {view !== "progress" && (
          <div className="flex shrink-0 items-center divide-x divide-[rgba(17,20,20,0.085)] overflow-hidden rounded-[10px] border border-[rgba(17,20,20,0.085)] bg-white">
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateKey(selectedDate, -1))}
              aria-label="Previous day"
              className="flex h-8 w-8 items-center justify-center text-[#111414] active:bg-[#EFEDE7]"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
            </button>
            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => onChangeDate(todayKey)}
                className="h-8 px-2.5 text-[11px] font-semibold text-[#E85D26] active:bg-[#EFEDE7]"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateKey(selectedDate, 1))}
              aria-label="Next day"
              className="flex h-8 w-8 items-center justify-center text-[#111414] active:bg-[#EFEDE7]"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>
        )}
      </header>

      {/* Weekly Mon–Sun Calendar + Collapsible Accordion Day Plan */}
      {view !== "progress" && (
        <WeeklyCalendarCard
          selectedDate={selectedDate}
          onSelectDate={onChangeDate}
          templates={templates}
          schedule={weeklySchedule}
          datePlans={datePlans}
          workouts={workouts}
          fightSessions={fightSessions}
          completedPlanExercises={completedPlanExercises}
          onTogglePlanExercise={onTogglePlanExercise}
          onAssignDay={onAssignDay}
          onSwapDays={onSwapDays}
          onStartTemplate={handleStartTemplate}
          onQuickLogExercise={(exName, category, trackingType) => {
            addExercise(exName, category, trackingType);
            setView("log");
          }}
          onOpenTemplates={() => setTemplatesOpen(true)}
          onDeleteTemplate={onDeleteTemplate}
        />
      )}

      {/* Segmented Control: Workout | Fight & Cond. | PRs */}
      <div className="grid grid-cols-3 rounded-[11px] bg-[#E9E6DF] p-[3px]">
        {(
          [
            { id: "log" as const, label: "Workout" },
            { id: "fight" as const, label: "Fight & Cond." },
            { id: "progress" as const, label: "PRs" },
          ] as const
        ).map((seg) => {
          const active = view === seg.id;
          return (
            <button
              key={seg.id}
              type="button"
              onClick={() => setView(seg.id)}
              className={`rounded-[8px] py-2 text-[12px] transition-all ${
                active
                  ? "bg-white font-semibold text-[#111414] shadow-[0_1px_2px_rgba(17,20,20,0.06)]"
                  : "font-medium text-[#555A58]"
              }`}
            >
              {seg.label}
            </button>
          );
        })}
      </div>

      {view === "log" ? (
        <>
          {/* Day Exercise List + Entire-Day Collapse / Training Complete Dropdown */}
          {!currentSession || currentSession.exercises.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[rgba(17,20,20,0.14)] bg-white/70 px-4 py-7 text-center">
              <div className="text-sm font-semibold text-[#111414]">No lifts logged for this day</div>
              <p className="mt-1 text-xs text-[#8A8F8D]">
                Start your scheduled workout above or add an exercise below.
              </p>
            </div>
          ) : (
            <div className="space-y-[10px]">
              {/* Training Complete ✓ Summary Dropdown OR Collapsible Day Workout Header */}
              {currentSession.completed && sessionSummary ? (
                <section
                  data-testid="training-complete-card"
                  className="rounded-[16px] border border-[rgba(136,171,98,0.38)] bg-[#F5F9F0] p-[14px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      data-testid="day-workout-toggle"
                      onClick={() => setDayListCollapsed((v) => !v)}
                      aria-expanded={!dayListCollapsed}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#88AB62] text-white">
                        <Check className="h-4 w-4" strokeWidth={2.7} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-[16px] leading-tight font-bold text-[#111414]">
                          Training Complete
                        </div>
                        <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#46612B]">
                          {sessionSummary.exerciseCount} exercise{sessionSummary.exerciseCount === 1 ? "" : "s"}
                          {" · "}
                          {sessionSummary.totalSets} set{sessionSummary.totalSets === 1 ? "" : "s"}
                          {sessionSummary.totalVolumeKg > 0
                            ? ` · ${sessionSummary.totalVolumeKg.toLocaleString()} kg`
                            : ""}
                          {sessionSummary.totalTimedMinutes > 0
                            ? ` · ${sessionSummary.totalTimedMinutes}m`
                            : ""}
                        </div>
                      </div>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#46612B]">
                        {dayListCollapsed ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronUp className="h-4 w-4" />
                        )}
                      </span>
                    </button>
                  </div>

                  {/* Compact 4-metric strip */}
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    <div className="rounded-[10px] bg-white/85 px-2 py-1.5 text-center">
                      <div className="font-mono-num text-[13px] font-bold text-[#111414]">
                        {sessionSummary.exerciseCount}
                      </div>
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[#8A8F8D]">
                        Exercises
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/85 px-2 py-1.5 text-center">
                      <div className="font-mono-num text-[13px] font-bold text-[#111414]">
                        {sessionSummary.totalSets}
                      </div>
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[#8A8F8D]">
                        Sets
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/85 px-2 py-1.5 text-center">
                      <div className="font-mono-num text-[13px] font-bold text-[#111414]">
                        {sessionSummary.totalVolumeKg > 0
                          ? `${sessionSummary.totalVolumeKg.toLocaleString()}`
                          : "—"}
                      </div>
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[#8A8F8D]">
                        Vol (kg)
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/85 px-2 py-1.5 text-center">
                      <div className="font-mono-num text-[13px] font-bold text-[#111414]">
                        {sessionSummary.totalTimedMinutes > 0
                          ? `${sessionSummary.totalTimedMinutes}m`
                          : "—"}
                      </div>
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[#8A8F8D]">
                        Time
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[rgba(136,171,98,0.22)] pt-2">
                    <button
                      type="button"
                      onClick={() => setDayListCollapsed((v) => !v)}
                      className="text-[12px] font-semibold text-[#46612B]"
                    >
                      {dayListCollapsed ? "Show Exercises" : "Hide Exercises"}
                    </button>
                    <button
                      type="button"
                      data-testid="edit-workout-btn"
                      onClick={handleEditWorkout}
                      className="rounded-lg border border-[rgba(17,20,20,0.12)] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
                    >
                      Edit Workout
                    </button>
                  </div>
                </section>
              ) : (
                <button
                  type="button"
                  data-testid="day-workout-toggle"
                  onClick={() => setDayListCollapsed((v) => !v)}
                  aria-expanded={!dayListCollapsed}
                  className="dz-card flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left active:bg-[#F5F3EE]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-[14px] font-bold text-[#111414]">
                        Today&apos;s Workout ({currentSession.exercises.length})
                      </span>
                      {sessionSummary && sessionSummary.completedExerciseCount > 0 && (
                        <span className="shrink-0 rounded-full bg-[rgba(136,171,98,0.16)] px-2 py-0.5 font-mono-num text-[10.5px] font-semibold text-[#46612B]">
                          {sessionSummary.completedExerciseCount}/{sessionSummary.exerciseCount} done
                        </span>
                      )}
                    </div>
                    {dayListCollapsed && sessionSummary && (
                      <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8A8F8D]">
                        {sessionSummary.totalSets} sets
                        {sessionSummary.totalVolumeKg > 0
                          ? ` · ${sessionSummary.totalVolumeKg.toLocaleString()} kg`
                          : ""}
                        {sessionSummary.totalTimedMinutes > 0
                          ? ` · ${sessionSummary.totalTimedMinutes}m`
                          : ""}
                      </div>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F5F3EE] px-2 py-1 text-[11px] font-semibold text-[#555A58]">
                    {dayListCollapsed ? "Expand" : "Minimize"}
                    {dayListCollapsed ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>
              )}

              {/* Exercise Cards (hidden when entire day is collapsed) */}
              {!dayListCollapsed && (
                <div className="space-y-[10px]" data-testid="exercise-list">
                  {currentSession.exercises.map((ex) => {
                    const trackingType = resolveExerciseTrackingType(ex, customExerciseTypes);
                    const collapsed = isExerciseCollapsed(ex);
                    const compactSummary = formatExerciseCompactSummary(ex, customExerciseTypes);

                    if (collapsed) {
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          data-testid="exercise-collapsed-row"
                          data-exercise-name={ex.name}
                          onClick={() => toggleExerciseCollapsed(ex)}
                          className={`dz-card flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors active:bg-[#F5F3EE] ${
                            ex.completed ? "border-[rgba(136,171,98,0.38)] bg-[#F7FAF3]" : ""
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                ex.completed
                                  ? "bg-[#88AB62] text-white"
                                  : "border border-[rgba(17,20,20,0.16)] bg-white text-transparent"
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={2.8} />
                            </span>
                            <span className="truncate font-display text-[14.5px] font-bold text-[#111414]">
                              {ex.name}
                            </span>
                            <span className="truncate font-mono-num text-[11.5px] text-[#555A58]">
                              · {compactSummary}
                            </span>
                          </div>
                          <ChevronDown className="h-4 w-4 shrink-0 text-[#8A8F8D]" />
                        </button>
                      );
                    }

                    const prev = getPreviousExerciseSession(
                      workouts,
                      ex.name,
                      selectedDate,
                      ex.category,
                      trackingType
                    );
                    const firstIncompleteIdx = ex.sets.findIndex((s) => !s.completed);
                    const showRepsTimeToggle = supportsRepsTimeToggle(ex.name, trackingType);

                    // 1. CARDIO CARD
                    if (trackingType === "cardio") {
                      const inclMeta = getCardioInclineMeta(ex.name);
                      const prevSummary = prev
                        ? prev.sets
                            .map((s) => formatCardioSetSummary(s, ex.name))
                            .filter(Boolean)
                            .join(" · ")
                        : "";

                      return (
                        <section key={ex.id} data-testid="cardio-card" className="dz-card p-[14px]">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              data-testid="exercise-header-toggle"
                              onClick={() => toggleExerciseCollapsed(ex)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                <h2 className="truncate font-display text-[17px] leading-snug font-bold tracking-tight text-[#111414]">
                                  {ex.name}
                                </h2>
                                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8A8F8D]" />
                              </div>
                              <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8A8F8D]">
                                {prevSummary ? `Prev: ${prevSummary}` : "First logged session"}
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="rounded-md bg-[rgba(111,158,184,0.16)] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#3B6B85]">
                                Cardio
                              </span>
                              <button
                                type="button"
                                onClick={() => deleteExercise(ex.id)}
                                aria-label={`Remove ${ex.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#FEF2F2] active:text-[#C2410C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 5-Column Cardio Interval Grid */}
                          <div className="mt-3">
                            <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_54px_32px] items-center gap-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A8F8D]">
                              <span className="text-center">Min</span>
                              <span className="text-center">km/h</span>
                              <span className="truncate text-center">{inclMeta.short}</span>
                              <span className="text-center">RPE</span>
                              <span className="text-center">✓</span>
                            </div>

                            <div className="space-y-1.5">
                              {ex.sets.map((s, idx) => {
                                const isDone = Boolean(s.completed);
                                const isActiveRow = !isDone && idx === firstIncompleteIdx;

                                return (
                                  <div
                                    key={s.id}
                                    data-testid="cardio-row"
                                    data-completed={isDone ? "true" : "false"}
                                    className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_54px_32px] items-center gap-1.5 rounded-[10px] px-1.5 py-1.5 transition-colors ${
                                      isDone ? "bg-[rgba(136,171,98,0.11)]" : "bg-[#F5F3EE]"
                                    }`}
                                  >
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={s.durationMin || ""}
                                      placeholder="20"
                                      aria-label={`Interval ${idx + 1} minutes`}
                                      onChange={(e) =>
                                        updateCardioSet(ex.id, s.id, "durationMin", e.target.value)
                                      }
                                      className={`w-full rounded-[8px] border bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none ${
                                        isActiveRow
                                          ? "border-[#111414]"
                                          : "border-[rgba(17,20,20,0.10)]"
                                      }`}
                                    />

                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={s.speedKmh || ""}
                                      placeholder="—"
                                      aria-label={`Interval ${idx + 1} speed km/h`}
                                      onChange={(e) =>
                                        updateCardioSet(ex.id, s.id, "speedKmh", e.target.value)
                                      }
                                      className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                    />

                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={s.incline || ""}
                                      placeholder={inclMeta.placeholder}
                                      aria-label={`Interval ${idx + 1} ${inclMeta.label}`}
                                      onChange={(e) =>
                                        updateCardioSet(ex.id, s.id, "incline", e.target.value)
                                      }
                                      className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                    />

                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      defaultValue={s.intensity || ""}
                                      placeholder="7"
                                      aria-label={`Interval ${idx + 1} intensity RPE`}
                                      onChange={(e) =>
                                        updateCardioSet(ex.id, s.id, "intensity", e.target.value)
                                      }
                                      className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                    />

                                    <button
                                      type="button"
                                      onClick={() => toggleSetCompleted(ex.id, s.id)}
                                      aria-label={`Toggle interval ${idx + 1} completed`}
                                      aria-pressed={isDone}
                                      className={`flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors ${
                                        isDone
                                          ? "bg-[#88AB62] text-white"
                                          : "border border-[rgba(17,20,20,0.14)] bg-white text-[#8A8F8D] active:bg-[#EFEDE7]"
                                      }`}
                                    >
                                      <Check className="h-4 w-4" strokeWidth={2.6} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="mt-3 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => addSet(ex.id)}
                                className="flex flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] py-2.5 text-[12px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add Interval
                              </button>
                              <button
                                type="button"
                                data-testid="exercise-done-btn"
                                onClick={() => toggleExerciseDone(ex)}
                                className={`flex items-center justify-center gap-1 rounded-[10px] px-3.5 py-2.5 text-[12px] font-semibold transition-colors ${
                                  ex.completed
                                    ? "bg-[#88AB62] text-white"
                                    : "border border-[rgba(136,171,98,0.45)] bg-[rgba(136,171,98,0.12)] text-[#46612B] active:bg-[#88AB62] active:text-white"
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                                {ex.completed ? "Done ✓" : "Done"}
                              </button>
                              {ex.sets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => deleteSet(ex.id, ex.sets[ex.sets.length - 1].id)}
                                  aria-label="Remove last interval"
                                  className="flex h-[38px] items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 text-[11px] font-semibold text-[#8A8F8D] active:text-[#C2410C]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </section>
                      );
                    }

                    // 2. TIMED / INTERVAL CARD (Kettlebell Intervals, Planks, Shadowboxing, etc.)
                    if (trackingType === "timed") {
                      const unit = ex.durationUnit ?? "sec";
                      const prevSummary = prev
                        ? prev.sets
                            .map((s) => formatTimedSetSummary(s))
                            .filter(Boolean)
                            .join(" · ")
                        : "";

                      return (
                        <section key={ex.id} data-testid="timed-card" className="dz-card p-[14px]">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              data-testid="exercise-header-toggle"
                              onClick={() => toggleExerciseCollapsed(ex)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                <h2 className="truncate font-display text-[17px] leading-snug font-bold tracking-tight text-[#111414]">
                                  {ex.name}
                                </h2>
                                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8A8F8D]" />
                              </div>
                              <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8A8F8D]">
                                {prevSummary ? `Prev: ${prevSummary}` : "Time interval"}
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {showRepsTimeToggle && (
                                <div
                                  data-testid="reps-time-toggle"
                                  className="inline-flex rounded-lg bg-[#EFEDE7] p-0.5 text-[11px] font-semibold"
                                >
                                  <button
                                    type="button"
                                    onClick={() => switchExerciseRepsTimeMode(ex, "reps")}
                                    className="rounded-md px-2 py-0.5 text-[#555A58]"
                                  >
                                    Reps
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => switchExerciseRepsTimeMode(ex, "time")}
                                    className="rounded-md bg-[#111414] px-2 py-0.5 text-white"
                                  >
                                    Time
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                data-testid="duration-unit-toggle"
                                onClick={() =>
                                  switchDurationUnit(ex.id, unit === "sec" ? "min" : "sec")
                                }
                                className="rounded-md border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#111414]"
                              >
                                {unit === "sec" ? "sec" : "min"}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteExercise(ex.id)}
                                aria-label={`Remove ${ex.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#FEF2F2] active:text-[#C2410C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 5-Column Timed Interval Grid: SET | TIME | KG (opt) | RPE | ✓ */}
                          <div className="mt-3">
                            <div className="mb-1.5 grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_50px_32px] items-center gap-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A8F8D]">
                              <span className="text-center">#</span>
                              <span className="text-center">{unit === "min" ? "Min" : "Sec"}</span>
                              <span className="text-center">KG (opt)</span>
                              <span className="text-center">RPE</span>
                              <span className="text-center">✓</span>
                            </div>

                            <div className="space-y-1.5">
                              {ex.sets.map((s, idx) => {
                                const isDone = Boolean(s.completed);
                                const isActiveRow = !isDone && idx === firstIncompleteIdx;
                                const displayDuration =
                                  s.durationSec && s.durationSec > 0
                                    ? unit === "min"
                                      ? round1(s.durationSec / 60)
                                      : Math.round(s.durationSec)
                                    : "";

                                return (
                                  <div
                                    key={`${s.id}-${unit}`}
                                    data-testid="timed-row"
                                    data-completed={isDone ? "true" : "false"}
                                    className={`grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_50px_32px] items-center gap-1.5 rounded-[10px] px-1.5 py-1.5 transition-colors ${
                                      isDone ? "bg-[rgba(136,171,98,0.11)]" : "bg-[#F5F3EE]"
                                    }`}
                                  >
                                    <span className="text-center font-mono-num text-[12px] font-bold text-[#111414]">
                                      {idx + 1}
                                    </span>

                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={displayDuration}
                                      placeholder={unit === "min" ? "1" : "45"}
                                      aria-label={`Interval ${idx + 1} duration ${unit}`}
                                      onChange={(e) =>
                                        updateTimedSet(ex.id, s.id, "duration", e.target.value, unit)
                                      }
                                      className={`w-full rounded-[8px] border bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none ${
                                        isActiveRow
                                          ? "border-[#111414]"
                                          : "border-[rgba(17,20,20,0.10)]"
                                      }`}
                                    />

                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={s.weightKg || ""}
                                      placeholder="—"
                                      aria-label={`Interval ${idx + 1} weight kg`}
                                      onChange={(e) =>
                                        updateTimedSet(ex.id, s.id, "weightKg", e.target.value, unit)
                                      }
                                      className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                    />

                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      defaultValue={s.intensity || ""}
                                      placeholder="8"
                                      aria-label={`Interval ${idx + 1} RPE`}
                                      onChange={(e) =>
                                        updateTimedSet(ex.id, s.id, "intensity", e.target.value, unit)
                                      }
                                      className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                    />

                                    <button
                                      type="button"
                                      onClick={() => toggleSetCompleted(ex.id, s.id)}
                                      aria-label={`Toggle interval ${idx + 1} completed`}
                                      aria-pressed={isDone}
                                      className={`flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors ${
                                        isDone
                                          ? "bg-[#88AB62] text-white"
                                          : "border border-[rgba(17,20,20,0.14)] bg-white text-[#8A8F8D] active:bg-[#EFEDE7]"
                                      }`}
                                    >
                                      <Check className="h-4 w-4" strokeWidth={2.6} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="mt-3 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => addSet(ex.id)}
                                className="flex flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] py-2.5 text-[12px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add Interval
                              </button>
                              <button
                                type="button"
                                data-testid="exercise-done-btn"
                                onClick={() => toggleExerciseDone(ex)}
                                className={`flex items-center justify-center gap-1 rounded-[10px] px-3.5 py-2.5 text-[12px] font-semibold transition-colors ${
                                  ex.completed
                                    ? "bg-[#88AB62] text-white"
                                    : "border border-[rgba(136,171,98,0.45)] bg-[rgba(136,171,98,0.12)] text-[#46612B] active:bg-[#88AB62] active:text-white"
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                                {ex.completed ? "Done ✓" : "Done"}
                              </button>
                              {ex.sets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => deleteSet(ex.id, ex.sets[ex.sets.length - 1].id)}
                                  aria-label="Remove last interval"
                                  className="flex h-[38px] items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 text-[11px] font-semibold text-[#8A8F8D] active:text-[#C2410C]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </section>
                      );
                    }

                    // 3. BODYWEIGHT ("OWN WEIGHT") CARD
                    if (trackingType === "bodyweight") {
                      const showAddedKg = Boolean(ex.addedWeight) || ex.sets.some((s) => s.weightKg > 0);
                      const prevBest = prev
                        ? prev.sets.reduce((acc, s) => (s.reps > acc.reps ? s : acc), prev.sets[0])
                        : null;

                      return (
                        <section key={ex.id} data-testid="bodyweight-card" className="dz-card p-[14px]">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              data-testid="exercise-header-toggle"
                              onClick={() => toggleExerciseCollapsed(ex)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                <h2 className="truncate font-display text-[17px] leading-snug font-bold tracking-tight text-[#111414]">
                                  {ex.name}
                                </h2>
                                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8A8F8D]" />
                              </div>
                              <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
                                {prevBest
                                  ? `Prev: ${prevBest.weightKg > 0 ? `+${prevBest.weightKg}kg × ` : ""}${prevBest.reps} reps`
                                  : "Own weight"}
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {showRepsTimeToggle && (
                                <div
                                  data-testid="reps-time-toggle"
                                  className="inline-flex rounded-lg bg-[#EFEDE7] p-0.5 text-[11px] font-semibold"
                                >
                                  <button
                                    type="button"
                                    onClick={() => switchExerciseRepsTimeMode(ex, "reps")}
                                    className="rounded-md bg-[#111414] px-2 py-0.5 text-white"
                                  >
                                    Reps
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => switchExerciseRepsTimeMode(ex, "time")}
                                    className="rounded-md px-2 py-0.5 text-[#555A58]"
                                  >
                                    Time
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                data-testid="bodyweight-plus-kg-btn"
                                aria-pressed={showAddedKg}
                                onClick={() => toggleBodyweightAddedKg(ex.id)}
                                className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] font-semibold transition-colors ${
                                  showAddedKg
                                    ? "bg-[#111414] text-white"
                                    : "border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] text-[#555A58]"
                                }`}
                              >
                                +kg
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteExercise(ex.id)}
                                aria-label={`Remove ${ex.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#FEF2F2] active:text-[#C2410C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Bodyweight Set Table */}
                          <div className="mt-3">
                            <div className="mb-1.5 grid grid-cols-[28px_minmax(0,1fr)_64px_56px_32px] items-center gap-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A8F8D]">
                              <span className="text-center">Set</span>
                              <span>Previous</span>
                              <span className="text-center">{showAddedKg ? "+KG" : "Load"}</span>
                              <span className="text-center">Reps</span>
                              <span className="text-center">✓</span>
                            </div>

                            <div className="space-y-1.5">
                              {ex.sets.map((s, idx) => {
                                const prevSet = prev?.sets[idx];
                                const isDone = Boolean(s.completed);
                                const isActiveRow = !isDone && idx === firstIncompleteIdx;

                                return (
                                  <div
                                    key={s.id}
                                    data-testid="bodyweight-row"
                                    data-completed={isDone ? "true" : "false"}
                                    className={`grid grid-cols-[28px_minmax(0,1fr)_64px_56px_32px] items-center gap-1.5 rounded-[10px] px-1.5 py-1.5 transition-colors ${
                                      isDone ? "bg-[rgba(136,171,98,0.11)]" : "bg-[#F5F3EE]"
                                    }`}
                                  >
                                    <span className="text-center font-mono-num text-[12px] font-bold text-[#111414]">
                                      {idx + 1}
                                    </span>

                                    <span className="truncate font-mono-num text-[12px] text-[#8A8F8D]">
                                      {prevSet
                                        ? prevSet.weightKg > 0
                                          ? `+${prevSet.weightKg} × ${prevSet.reps}`
                                          : `Own × ${prevSet.reps}`
                                        : "—"}
                                    </span>

                                    {showAddedKg ? (
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        defaultValue={s.weightKg || ""}
                                        placeholder="+0"
                                        aria-label={`Set ${idx + 1} added kg`}
                                        onChange={(e) =>
                                          updateSet(ex.id, s.id, "weightKg", e.target.value)
                                        }
                                        className="w-full rounded-[8px] border border-[rgba(17,20,20,0.10)] bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                                      />
                                    ) : (
                                      <span
                                        data-testid="own-wt-pill"
                                        className="rounded-[8px] bg-[#E9E6DF] py-1.5 text-center text-[11px] font-semibold text-[#555A58]"
                                      >
                                        Own wt
                                      </span>
                                    )}

                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      defaultValue={s.reps || ""}
                                      placeholder="0"
                                      aria-label={`Set ${idx + 1} reps`}
                                      onChange={(e) =>
                                        updateSet(ex.id, s.id, "reps", e.target.value)
                                      }
                                      className={`w-full rounded-[8px] border bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none ${
                                        isActiveRow
                                          ? "border-[#111414]"
                                          : "border-[rgba(17,20,20,0.10)]"
                                      }`}
                                    />

                                    <button
                                      type="button"
                                      onClick={() => toggleSetCompleted(ex.id, s.id)}
                                      aria-label={`Toggle set ${idx + 1} completed`}
                                      aria-pressed={isDone}
                                      className={`flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors ${
                                        isDone
                                          ? "bg-[#88AB62] text-white"
                                          : "border border-[rgba(17,20,20,0.14)] bg-white text-[#8A8F8D] active:bg-[#EFEDE7]"
                                      }`}
                                    >
                                      <Check className="h-4 w-4" strokeWidth={2.6} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="mt-3 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => addSet(ex.id)}
                                className="flex flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] py-2.5 text-[12px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add Set
                              </button>
                              <button
                                type="button"
                                data-testid="exercise-done-btn"
                                onClick={() => toggleExerciseDone(ex)}
                                className={`flex items-center justify-center gap-1 rounded-[10px] px-3.5 py-2.5 text-[12px] font-semibold transition-colors ${
                                  ex.completed
                                    ? "bg-[#88AB62] text-white"
                                    : "border border-[rgba(136,171,98,0.45)] bg-[rgba(136,171,98,0.12)] text-[#46612B] active:bg-[#88AB62] active:text-white"
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                                {ex.completed ? "Done ✓" : "Done"}
                              </button>
                              {ex.sets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => deleteSet(ex.id, ex.sets[ex.sets.length - 1].id)}
                                  aria-label="Remove last set"
                                  className="flex h-[38px] items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 text-[11px] font-semibold text-[#8A8F8D] active:text-[#C2410C]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </section>
                      );
                    }

                    // 4. WEIGHTED LIFTING CARD (Hevy-Grade Set Table)
                    const best1RM = ex.sets.reduce(
                      (m, s) => Math.max(m, estimate1RM(s.weightKg, s.reps)),
                      0
                    );
                    const prevBest = prev
                      ? prev.sets.reduce(
                          (acc, s) => (s.weightKg > acc.weightKg ? s : acc),
                          prev.sets[0]
                        )
                      : null;

                    return (
                      <section key={ex.id} data-testid="weighted-card" className="dz-card p-[14px]">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            data-testid="exercise-header-toggle"
                            onClick={() => toggleExerciseCollapsed(ex)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              <h2 className="truncate font-display text-[17px] leading-snug font-bold tracking-tight text-[#111414]">
                                {ex.name}
                              </h2>
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8A8F8D]" />
                            </div>
                            <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
                              {prevBest
                                ? `Prev: ${prevBest.weightKg}kg × ${prevBest.reps}`
                                : "First logged session"}
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {showRepsTimeToggle && (
                              <div
                                data-testid="reps-time-toggle"
                                className="inline-flex rounded-lg bg-[#EFEDE7] p-0.5 text-[11px] font-semibold"
                              >
                                <button
                                  type="button"
                                  onClick={() => switchExerciseRepsTimeMode(ex, "reps")}
                                  className="rounded-md bg-[#111414] px-2 py-0.5 text-white"
                                >
                                  Reps
                                </button>
                                <button
                                  type="button"
                                  onClick={() => switchExerciseRepsTimeMode(ex, "time")}
                                  className="rounded-md px-2 py-0.5 text-[#555A58]"
                                >
                                  Time
                                </button>
                              </div>
                            )}
                            {best1RM > 0 && (
                              <span className="rounded-md bg-[rgba(136,171,98,0.14)] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#46612B]">
                                1RM {best1RM}kg
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteExercise(ex.id)}
                              aria-label={`Remove ${ex.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#FEF2F2] active:text-[#C2410C]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Hevy 5-Column Set Table */}
                        <div className="mt-3">
                          <div className="mb-1.5 grid grid-cols-[28px_minmax(0,1fr)_64px_56px_32px] items-center gap-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A8F8D]">
                            <span className="text-center">Set</span>
                            <span>Previous</span>
                            <span className="text-center">KG</span>
                            <span className="text-center">Reps</span>
                            <span className="text-center">✓</span>
                          </div>

                          <div className="space-y-1.5">
                            {ex.sets.map((s, idx) => {
                              const prevSet = prev?.sets[idx];
                              const isDone = Boolean(s.completed);
                              const isActiveRow = !isDone && idx === firstIncompleteIdx;

                              return (
                                <div
                                  key={s.id}
                                  data-testid="set-row"
                                  data-completed={isDone ? "true" : "false"}
                                  className={`grid grid-cols-[28px_minmax(0,1fr)_64px_56px_32px] items-center gap-1.5 rounded-[10px] px-1.5 py-1.5 transition-colors ${
                                    isDone ? "bg-[rgba(136,171,98,0.11)]" : "bg-[#F5F3EE]"
                                  }`}
                                >
                                  <span className="text-center font-mono-num text-[12px] font-bold text-[#111414]">
                                    {idx + 1}
                                  </span>

                                  <span className="truncate font-mono-num text-[12px] text-[#8A8F8D]">
                                    {prevSet ? `${prevSet.weightKg} × ${prevSet.reps}` : "—"}
                                  </span>

                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    defaultValue={s.weightKg || ""}
                                    placeholder="0"
                                    aria-label={`Set ${idx + 1} weight kg`}
                                    onChange={(e) =>
                                      updateSet(ex.id, s.id, "weightKg", e.target.value)
                                    }
                                    className={`w-full rounded-[8px] border bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none ${
                                      isActiveRow
                                        ? "border-[#111414]"
                                        : "border-[rgba(17,20,20,0.10)]"
                                    }`}
                                  />

                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    defaultValue={s.reps || ""}
                                    placeholder="0"
                                    aria-label={`Set ${idx + 1} reps`}
                                    onChange={(e) => updateSet(ex.id, s.id, "reps", e.target.value)}
                                    className={`w-full rounded-[8px] border bg-white px-1 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:outline-none ${
                                      isActiveRow
                                        ? "border-[#111414]"
                                        : "border-[rgba(17,20,20,0.10)]"
                                    }`}
                                  />

                                  <button
                                    type="button"
                                    onClick={() => toggleSetCompleted(ex.id, s.id)}
                                    aria-label={`Toggle set ${idx + 1} completed`}
                                    aria-pressed={isDone}
                                    className={`flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors ${
                                      isDone
                                        ? "bg-[#88AB62] text-white"
                                        : "border border-[rgba(17,20,20,0.14)] bg-white text-[#8A8F8D] active:bg-[#EFEDE7]"
                                    }`}
                                  >
                                    <Check className="h-4 w-4" strokeWidth={2.6} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => addSet(ex.id)}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] py-2.5 text-[12px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add Set
                            </button>
                            <button
                              type="button"
                              data-testid="exercise-done-btn"
                              onClick={() => toggleExerciseDone(ex)}
                              className={`flex items-center justify-center gap-1 rounded-[10px] px-3.5 py-2.5 text-[12px] font-semibold transition-colors ${
                                ex.completed
                                  ? "bg-[#88AB62] text-white"
                                  : "border border-[rgba(136,171,98,0.45)] bg-[rgba(136,171,98,0.12)] text-[#46612B] active:bg-[#88AB62] active:text-white"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                              {ex.completed ? "Done ✓" : "Done"}
                            </button>
                            {ex.sets.length > 1 && (
                              <button
                                type="button"
                                onClick={() => deleteSet(ex.id, ex.sets[ex.sets.length - 1].id)}
                                aria-label="Remove last set"
                                className="flex h-[38px] items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 text-[11px] font-semibold text-[#8A8F8D] active:text-[#C2410C]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Bottom Actions: Add Exercise + Finish Training */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="flex flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#E85D26] px-4 py-3 text-sm font-semibold text-white active:bg-[#D14F1C]"
            >
              <Plus className="h-4 w-4" />
              Add Exercise
            </button>

            {currentSession && currentSession.exercises.length > 0 && !currentSession.completed && (
              <button
                type="button"
                data-testid="finish-training-btn"
                onClick={handleFinishTraining}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded-[13px] bg-[#111414] px-4 py-3 text-sm font-semibold text-white active:bg-[#2A2E2D]"
              >
                <Check className="h-4 w-4 text-[#88AB62]" strokeWidth={2.6} />
                Finish Training
              </button>
            )}
          </div>
        </>
      ) : view === "fight" ? (
        <FightLogView
          selectedDate={selectedDate}
          fightSessions={fightSessions}
          onAddFightSession={onAddFightSession}
          onDeleteFightSession={onDeleteFightSession}
        />
      ) : (
        /* Progress & PRs View */
        <div className="space-y-[11px]">
          {loggedNames.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[rgba(17,20,20,0.14)] bg-white px-4 py-10 text-center">
              <div className="text-sm font-semibold text-[#111414]">No lift history yet</div>
              <p className="mt-1 text-xs text-[#8A8F8D]">
                Log weighted workouts first to see PRs and progression.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {loggedNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setSelectedProgressExercise(name)}
                    className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeProgressExercise === name
                        ? "bg-[#111414] text-white"
                        : "border border-[rgba(17,20,20,0.085)] bg-white text-[#555A58]"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="dz-card p-3">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                    <Trophy className="h-3 w-3 text-[#E85D26]" />
                    Max Wt
                  </div>
                  <div className="mt-1 font-display text-[22px] font-bold text-[#111414] tabular-nums">
                    {progressPRs.heaviestWeight}
                    <span className="ml-0.5 font-mono-num text-xs font-medium text-[#8A8F8D]">kg</span>
                  </div>
                </div>
                <div className="dz-card p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                    Est. 1RM
                  </div>
                  <div className="mt-1 font-display text-[22px] font-bold text-[#46612B] tabular-nums">
                    {progressPRs.best1RM}
                    <span className="ml-0.5 font-mono-num text-xs font-medium text-[#8A8F8D]">kg</span>
                  </div>
                </div>
                <div className="dz-card p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                    Best Vol
                  </div>
                  <div className="mt-1 font-display text-[22px] font-bold text-[#111414] tabular-nums">
                    {progressPRs.bestSetVolume}
                    <span className="ml-0.5 font-mono-num text-xs font-medium text-[#8A8F8D]">kg</span>
                  </div>
                </div>
              </div>

              <section className="dz-card p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                    Est. 1RM Trend ({progressHistory.length} sessions)
                  </h2>
                  <span className="text-xs font-semibold text-[#111414]">
                    {activeProgressExercise}
                  </span>
                </div>
                <ProgressionChart points={progressHistory} />
              </section>

              <section className="dz-card overflow-hidden">
                <div className="border-b border-[rgba(17,20,20,0.085)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                  Session History
                </div>
                <div className="divide-y divide-[rgba(17,20,20,0.085)]">
                  {[...progressHistory].reverse().map((pt) => (
                    <div key={pt.date} className="px-4 py-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#111414]">
                          {formatShortDate(pt.date)}
                        </span>
                        <span className="font-mono-num font-semibold text-[#46612B]">
                          1RM {pt.best1RM} kg · Vol {pt.totalVolume} kg
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {pt.sets.map((s) => (
                          <span
                            key={s.id}
                            className="rounded-md bg-[#F5F3EE] px-2 py-0.5 font-mono-num text-[11px] text-[#555A58]"
                          >
                            {s.weightKg}kg × {s.reps}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* Add Exercise Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
          <div className="max-h-[90dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[rgba(17,20,20,0.085)] pb-3">
              <h3 className="font-display text-lg font-bold tracking-tight text-[#111414]">
                Add Exercise
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(17,20,20,0.085)] text-[#555A58]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ExercisePickerPanel
              recentNames={loggedNames}
              customExerciseTypes={customExerciseTypes}
              onPick={(exName, category, trackingType) =>
                addExercise(exName, category, trackingType)
              }
              autoFocus
            />
          </div>
        </div>
      )}

      {/* Saved Workouts Builder Modal */}
      {templatesOpen && (
        <WorkoutTemplatesModal
          templates={templates}
          customExerciseTypes={customExerciseTypes}
          onSaveCustomExerciseType={onSaveCustomExerciseType}
          onClose={() => setTemplatesOpen(false)}
          onSaveTemplate={onSaveTemplate}
          onDeleteTemplate={onDeleteTemplate}
        />
      )}
    </div>
  );
}

function ProgressionChart({
  points,
}: {
  points: Array<{ date: string; best1RM: number; maxWeight: number }>;
}) {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return (
      <div className="rounded-xl bg-[#F5F3EE] px-3 py-5 text-center text-xs text-[#555A58]">
        1 session logged ({points[0].best1RM} kg est. 1RM). Log another session to see the trend line.
      </div>
    );
  }

  const W = 320;
  const H = 130;
  const padX = 24;
  const padY = 16;

  const values = points.map((p) => p.best1RM);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(5, maxVal - minVal);

  const coords = points.map((p, i) => {
    const x = padX + (i / (points.length - 1)) * (W - padX * 2);
    const y = H - padY - ((p.best1RM - minVal) / span) * (H - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full overflow-visible">
      <line
        x1={padX}
        y1={H - padY}
        x2={W - padX}
        y2={H - padY}
        stroke="rgba(17,20,20,0.085)"
        strokeWidth="1"
      />
      <line x1={padX} y1={padY} x2={W - padX} y2={padY} stroke="rgba(17,20,20,0.085)" strokeWidth="1" />
      <polyline
        fill="none"
        stroke="#88AB62"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polyline}
      />
      {coords.map((c) => (
        <g key={c.date}>
          <circle cx={c.x} cy={c.y} r="4" fill="#111414" stroke="#FFFFFF" strokeWidth="2" />
        </g>
      ))}
      <text x={padX} y={padY - 4} fontSize="9" fill="#8A8F8D" fontWeight="600">
        {maxVal} kg
      </text>
      <text x={padX} y={H - 2} fontSize="9" fill="#8A8F8D" fontWeight="600">
        {formatShortDate(points[0].date)}
      </text>
      <text
        x={W - padX}
        y={H - 2}
        textAnchor="end"
        fontSize="9"
        fill="#8A8F8D"
        fontWeight="600"
      >
        {formatShortDate(points[points.length - 1].date)}
      </text>
    </svg>
  );
}
