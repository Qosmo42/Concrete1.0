import {
  isTrainingPlan,
  planLabel,
  plannedTileStyle,
  resolvePlanForDate,
  templateIdsInPlan,
} from "../lib/datePlans";
import { useState } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  ExerciseTrackingType,
  DatePlan,
  FightSession,
  WeekdayKey,
  WeeklySchedule,
  WorkoutSession,
  WorkoutTemplate,
} from "../types";
import { formatShortDate, shiftDateKey, toDateKey } from "../lib/date";
import { getWeekDates, getWeekdayKey } from "../lib/planner";
import type { MuscleGroup } from "../types";
import { getMuscleGroupForExercise, isCardioExercise } from "../lib/exercises";
import { formatCardioTarget } from "../lib/gym";
import { MuscleIcon } from "./MuscleIcon";

interface WeeklyCalendarCardProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  templates: WorkoutTemplate[];
  schedule: WeeklySchedule;
  workouts: WorkoutSession[];
  fightSessions: FightSession[];
  completedPlanExercises: string[];
  onTogglePlanExercise: (exerciseName: string) => void;
  onAssignDay: (day: WeekdayKey, templateId: string | null) => void;
  onSwapDays: (dayA: WeekdayKey, dayB: WeekdayKey) => void;
  onStartTemplate: (template: WorkoutTemplate) => void;
  onQuickLogExercise: (exerciseName: string, category?: MuscleGroup, trackingType?: ExerciseTrackingType) => void;
  onOpenTemplates: () => void;
  onDeleteTemplate: (templateId: string) => void;
  datePlans?: Record<string, DatePlan[]>;
}

const THREE_LETTER_DAY: Record<WeekdayKey, string> = {
  mon: "MON",
  tue: "TUE",
  wed: "WED",
  thu: "THU",
  fri: "FRI",
  sat: "SAT",
  sun: "SUN",
};

const COLOR_GYM = "#88AB62";
const COLOR_FIGHT = "#DE7E5D";
const COLOR_CARDIO = "#6F9EB8";

function getIsoWeekNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil((((dt.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

function completedTileBackground(hasGym: boolean, hasFight: boolean, hasCardio: boolean): string | undefined {
  const colors: string[] = [];
  if (hasGym) colors.push(COLOR_GYM);
  if (hasFight) colors.push(COLOR_FIGHT);
  if (hasCardio) colors.push(COLOR_CARDIO);
  if (colors.length === 0) return undefined;
  if (colors.length === 1) return colors[0];
  if (colors.length === 2) {
    return `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)`;
  }
  return `linear-gradient(135deg, ${colors[0]} 0% 33.3%, ${colors[1]} 33.3% 66.6%, ${colors[2]} 66.6% 100%)`;
}

export function WeeklyCalendarCard({
  selectedDate,
  onSelectDate,
  templates,
  schedule,
  workouts,
  fightSessions,
  completedPlanExercises,
  onTogglePlanExercise,
  onAssignDay,
  onSwapDays,
  onStartTemplate,
  onQuickLogExercise,
  onOpenTemplates,
  onDeleteTemplate,
  datePlans,
}: WeeklyCalendarCardProps) {
  const [swapSource, setSwapSource] = useState<WeekdayKey | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [panelHidden, setPanelHidden] = useState(false);

  const todayKey = toDateKey();
  const weekDays = getWeekDates(selectedDate);
  const selectedWd = getWeekdayKey(selectedDate);
  const selResolved = resolvePlanForDate(selectedDate, { weeklySchedule: schedule, datePlans });
  const selectedTemplateId = templateIdsInPlan(selResolved.plan)[0] ?? null;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  const strengthDates = new Set<string>();
  const fightNonCardioDates = new Set<string>();
  const cardioDates = new Set<string>();
  for (const w of workouts) {
    if (w.exercises.length === 0) continue;
    const hasLift = w.exercises.some((ex) => !isCardioExercise(ex.name, ex.category));
    const hasCardio = w.exercises.some((ex) => isCardioExercise(ex.name, ex.category));
    if (hasLift) strengthDates.add(w.date);
    if (hasCardio) cardioDates.add(w.date);
  }
  for (const f of fightSessions) {
    if (f.activity === "cardio") cardioDates.add(f.date);
    else fightNonCardioDates.add(f.date);
  }

  const weekNum = getIsoWeekNumber(selectedDate);
  const weekRangeLabel = `${formatShortDate(weekDays[0].date)} – ${formatShortDate(weekDays[6].date)}`;

  // Weekly completion pill counts
  let weekDone = 0;
  let weekPlanned = 0;
  for (const d of weekDays) {
    const logged =
      strengthDates.has(d.date) || fightNonCardioDates.has(d.date) || cardioDates.has(d.date);
    const resolved = resolvePlanForDate(d.date, { weeklySchedule: schedule, datePlans });
    if (logged) weekDone += 1;
    if (logged || isTrainingPlan(resolved.plan)) weekPlanned += 1;
  }

  const completedSet = new Set(completedPlanExercises.map((n) => n.toLowerCase()));
  const doneCount = selectedTemplate
    ? selectedTemplate.exercises.filter((e) => completedSet.has(e.name.toLowerCase())).length
    : 0;

  function handleDayTap(dayKey: WeekdayKey, date: string) {
    if (swapSource) {
      if (swapSource !== dayKey) {
        onSwapDays(swapSource, dayKey);
      }
      setSwapSource(null);
      onSelectDate(date);
      return;
    }
    setAssignOpen(false);
    if (date === selectedDate) {
      setPanelHidden((h) => !h);
      setPlanOpen(false);
      return;
    }
    setPlanOpen(false);
    setPanelHidden(false);
    onSelectDate(date);
  }

  return (
    <div className="space-y-[11px]">
      {/* Sogningar Mon–Sun Weekly Calendar Card */}
      <section className="dz-card w-full max-w-full p-[14px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectDate(shiftDateKey(selectedDate, -7))}
              aria-label="Previous week"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#555A58] active:bg-[#EFEDE7]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="truncate font-mono-num text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
              Week {weekNum} · {weekRangeLabel}
            </span>
            <button
              type="button"
              onClick={() => onSelectDate(shiftDateKey(selectedDate, 7))}
              aria-label="Next week"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#555A58] active:bg-[#EFEDE7]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="shrink-0 rounded-full bg-[rgba(136,171,98,0.16)] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#46612B]">
            {weekDone} / {Math.max(weekDone, weekPlanned)} Done
          </span>
        </div>

        {/* Active 2-tap swap banner */}
        {swapSource && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#E85D26] bg-[rgba(232,93,38,0.08)] px-3 py-2 text-xs font-medium text-[#9A3412]">
            <span className="min-w-0 truncate">
              Tap another day to swap with <strong className="uppercase">{swapSource}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSwapSource(null)}
              aria-label="Cancel swap"
              className="ml-2 shrink-0 rounded p-0.5 text-[#E85D26]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 7-column Mon–Sun Square Tiles */}
        <div className="mt-2.5 grid grid-cols-7 gap-[6px]">
          {weekDays.map((day) => {
            const isSelected = day.date === selectedDate;
            return (
              <div
                key={`hdr-${day.key}`}
                className={`text-center text-[10px] font-semibold tracking-[0.04em] ${
                  isSelected ? "text-[#111414]" : "text-[#8A8F8D]"
                }`}
              >
                {THREE_LETTER_DAY[day.key]}
              </div>
            );
          })}

          {weekDays.map((day) => {
            const dayResolved = resolvePlanForDate(day.date, { weeklySchedule: schedule, datePlans });
            const dayPlan = dayResolved.plan;
            const dayLabel = planLabel(dayPlan, templates);
            const isSelected = day.date === selectedDate;
            const isToday = day.date === todayKey;
            const isSwapOrigin = swapSource === day.key;

            const hasGym = strengthDates.has(day.date);
            const hasFight = fightNonCardioDates.has(day.date);
            const hasCardio = cardioDates.has(day.date);
            const bg = completedTileBackground(hasGym, hasFight, hasCardio);
            const isMultiCompleted = bg?.startsWith("linear-gradient");
            const planned =
              bg || (dayResolved.source !== "date" && day.date < todayKey)
                ? null
                : plannedTileStyle(dayPlan);

            return (
              <button
                key={day.key}
                type="button"
                onClick={() => handleDayTap(day.key, day.date)}
                aria-label={`${day.label} ${day.dayNum} ${dayLabel}`}
                style={
                  bg
                    ? { background: bg }
                    : planned
                      ? { background: planned.background, borderColor: planned.borderColor }
                      : undefined
                }
                className={`relative flex aspect-square w-full items-center justify-center rounded-[9px] transition-all ${
                  bg
                    ? "text-white"
                    : planned
                      ? "border-[1.5px] border-dashed text-[#111414]"
                      : "border border-[rgba(17,20,20,0.06)] bg-[#EFEDE7] text-[#555A58]"
                } ${
                  isSwapOrigin
                    ? "dz-swap-ring"
                    : isSelected
                      ? "dz-selected-ring"
                      : ""
                }`}
              >
                <span
                  className="font-mono-num text-[13px] leading-none font-semibold"
                  style={isMultiCompleted ? { textShadow: "0 1px 2px rgba(0,0,0,0.22)" } : undefined}
                >
                  {day.dayNum}
                </span>
                {isToday && (
                  <span
                    className={`absolute bottom-[3px] left-1/2 h-[4px] w-[4px] -translate-x-1/2 rounded-full ${
                      bg ? "bg-white" : "bg-[#111414]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Legend + Workouts Button */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(17,20,20,0.085)] pt-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#555A58]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: COLOR_GYM }} />
              Gym
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: COLOR_FIGHT }} />
              Fight
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: COLOR_CARDIO }} />
              Cardio
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-[#88AB62] bg-[rgba(136,171,98,0.16)]" />
              Planned
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenTemplates}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
          >
            <FolderKanban className="h-3.5 w-3.5 text-[#E85D26]" />
            Workouts ({templates.length})
          </button>
        </div>
      </section>

      {/* Collapsible Accordion Day Plan Card */}
      {!panelHidden && (
        <section data-testid="day-plan" className="dz-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3.5 py-3">
            {selectedTemplate ? (
              <button
                type="button"
                onClick={() => setPlanOpen((o) => !o)}
                aria-expanded={planOpen}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#555A58] transition-transform ${
                    planOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-display text-[15px] font-bold tracking-tight text-[#111414]">
                      {selectedTemplate.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                        doneCount === selectedTemplate.exercises.length &&
                        selectedTemplate.exercises.length > 0
                          ? "bg-[rgba(136,171,98,0.16)] text-[#46612B]"
                          : "bg-[#EFEDE7] text-[#555A58]"
                      }`}
                    >
                      {doneCount}/{selectedTemplate.exercises.length}
                    </span>
                    {selResolved.source === "date" && (
                      <span className="rounded-full bg-[#111414] px-2 py-0.5 text-[10px] font-semibold text-white">
                        This date
                      </span>
                    )}
                  </div>
                  {selResolved.plan.length > 1 && (
                    <div className="mt-0.5 truncate text-[11px] font-medium text-[#8A8F8D]">
                      {planLabel(selResolved.plan, templates)}
                    </div>
                  )}
                </div>
              </button>
            ) : (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                    {weekDays.find((d) => d.key === selectedWd)?.label} Plan
                  </span>
                  {selResolved.source === "date" && (
                    <span className="rounded-full bg-[#111414] px-2 py-0.5 text-[10px] font-semibold text-white">
                      This date
                    </span>
                  )}
                </div>
                <div className="truncate font-display text-[15px] font-bold text-[#555A58]">
                  {planLabel(selResolved.plan, templates)}
                </div>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSwapSource(null);
                  setAssignOpen((o) => !o);
                }}
                className="rounded-[8px] border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
              >
                {assignOpen ? "Done" : "Assign"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignOpen(false);
                  setSwapSource(selectedWd);
                }}
                className="inline-flex items-center gap-1 rounded-[8px] border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
              >
                <ArrowLeftRight className="h-3 w-3 text-[#E85D26]" />
                Swap
              </button>
            </div>
          </div>

          {/* Expanded Accordion Checklist */}
          {selectedTemplate && planOpen && !assignOpen && (
            <div className="border-t border-[rgba(17,20,20,0.085)] bg-white">
              <div className="divide-y divide-[rgba(17,20,20,0.085)]">
                {selectedTemplate.exercises.map((ex) => {
                  const isDone = completedSet.has(ex.name.toLowerCase());
                  const cardio = isCardioExercise(ex.name, ex.category);
                  const group = cardio ? "cardio" : getMuscleGroupForExercise(ex.name);
                  const targetSpec = cardio
                    ? formatCardioTarget(ex)
                    : ex.trackingType === "timed" && ex.targetDurationSec
                      ? `${ex.targetSets ?? 3} × ${ex.targetDurationSec}s`
                      : ex.targetSets || ex.targetReps
                        ? `${ex.targetSets ?? 3} × ${ex.targetReps ?? "8-12"}`
                        : null;
                  return (
                    <div key={ex.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                      <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] border border-[rgba(17,20,20,0.085)] bg-[#F5F3EE] text-[#555A58]">
                        <MuscleIcon group={group} className="h-3.5 w-3.5" />
                      </span>

                      <button
                        type="button"
                        onClick={() => onTogglePlanExercise(ex.name)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`truncate text-[13.5px] leading-snug font-semibold ${
                            isDone ? "text-[#8A8F8D] line-through" : "text-[#111414]"
                          }`}
                        >
                          {ex.name}
                        </div>
                        <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8A8F8D]">
                          {group}
                          {targetSpec ? ` · ${targetSpec}` : ""}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onQuickLogExercise(ex.name, ex.category, ex.trackingType)}
                        aria-label={`Log ${ex.name}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] text-[#555A58] active:bg-[#EFEDE7]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onTogglePlanExercise(ex.name)}
                        aria-label={`Mark ${ex.name} ${isDone ? "not done" : "done"}`}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                          isDone
                            ? "bg-[#88AB62] text-white"
                            : "border-[1.5px] border-[rgba(17,20,20,0.2)] bg-white text-transparent"
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-[rgba(17,20,20,0.085)] bg-[#FAF9F6] px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => onStartTemplate(selectedTemplate)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#111414] py-2 text-xs font-semibold text-white active:bg-[#262B2B]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start {selectedTemplate.name}
                </button>
              </div>
            </div>
          )}

          {/* Inline Assign Saved Workout Drawer */}
          {assignOpen && (
            <div className="space-y-2.5 border-t border-[rgba(17,20,20,0.085)] bg-[#FAF9F6] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                  Assign {weekDays.find((d) => d.key === selectedWd)?.label}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onAssignDay(selectedWd, null);
                    setAssignOpen(false);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    selectedTemplateId === null
                      ? "bg-[#111414] text-white"
                      : "border border-[rgba(17,20,20,0.14)] bg-white text-[#555A58]"
                  }`}
                >
                  Off Day
                </button>
              </div>

              {templates.length > 0 && (
                <ul className="divide-y divide-[rgba(17,20,20,0.085)] overflow-hidden rounded-xl border border-[rgba(17,20,20,0.085)] bg-white">
                  {templates.map((tpl) => (
                    <li key={tpl.id} className="flex min-w-0 items-center gap-3 px-1">
                      <button
                        type="button"
                        onClick={() => {
                          onAssignDay(selectedWd, tpl.id);
                          setAssignOpen(false);
                        }}
                        className={`min-w-0 flex-1 truncate rounded-md px-2.5 py-2 text-left text-sm font-semibold ${
                          selectedTemplateId === tpl.id ? "text-[#E85D26]" : "text-[#111414]"
                        }`}
                      >
                        {tpl.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${tpl.name}`}
                        onClick={() => {
                          if (window.confirm(`Delete "${tpl.name}"? Days using it become off days.`)) {
                            onDeleteTemplate(tpl.id);
                          }
                        }}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#9A3412] active:bg-[rgba(232,93,38,0.1)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {templates.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAssignOpen(false);
                    onOpenTemplates();
                  }}
                  className="text-xs font-semibold text-[#E85D26] underline"
                >
                  Create your first saved workout →
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
