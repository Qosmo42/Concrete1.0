import { useMemo, useState } from "react";
import {
  AlertCircle,
  Barcode,
  Bookmark,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Loader2,
  Pencil,
  Plus,
  ScanText,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import type { CoachSuggestion, DayMode, FightSession, FoodItem, FoodLogEntry, MacroTargets, SavedMeal } from "../types";
import { formatDayHeading, getLocalTimeContext, shiftDateKey, toDateKey } from "../lib/date";
import { calcDailyMacroSummary, calcMacrosForGrams, sumDailyMacros, parseNum } from "../lib/macros";
import { askFoodCoach } from "../lib/gemini";
import { BarcodeModal } from "./BarcodeModal";
import { LabelPhotoModal } from "./LabelPhotoModal";
import { FoodAddModal } from "./FoodAddModal";
import { MealPhotoModal } from "./MealPhotoModal";
import { SavedMealsModal } from "./SavedMealsModal";
import { CopyYesterdayModal } from "./CopyYesterdayModal";
import { formatFightSessionSummary } from "../lib/planner";
import type { MealItem } from "../lib/gemini";
import type { ConfirmFoodDraft } from "./ConfirmFoodSheet";

interface FoodTabProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  targets: MacroTargets;
  dayMode: DayMode;
  splitTargetsEnabled: boolean;
  onToggleDayMode: () => void;
  todayFightSessions: FightSession[];
  geminiApiKey: string;
  foods: FoodItem[];
  foodLogs: FoodLogEntry[];
  savedMeals: SavedMeal[];
  onLogFood: (draft: ConfirmFoodDraft & { saveToLibrary: boolean }) => void;
  onLogCoachSuggestion: (suggestion: CoachSuggestion) => void;
  onLogMeal: (items: MealItem[], saveAsMealName?: string) => void;
  onLogSavedMeal: (meal: SavedMeal) => void;
  onSaveMeal: (meal: SavedMeal) => void;
  onDeleteSavedMeal: (mealId: string) => void;
  onCopyEntries: (entries: FoodLogEntry[]) => void;
  onUpdateEntryGrams: (entryId: string, grams: number) => void;
  onDeleteEntry: (entryId: string) => void;
  onOpenSettings: () => void;
  caloriesOnly?: boolean;
  coachProfile?: { nutritionGoal?: "cut" | "maintain" | "bulk" | "custom"; weightKg?: number; heightCm?: number };
}

type GoalTone = "left" | "hit" | "over";

/** Within ±5% (or ±50 kcal / ±5 g) of the goal counts as hit. */
export function goalStatus(consumed: number, target: number, unit: "kcal" | "g"): { tone: GoalTone; text: string } {
  const c = Math.round(consumed);
  const t = Math.round(target);
  if (t <= 0) return { tone: "left", text: "No goal" };
  const slack = Math.max(unit === "kcal" ? 50 : 5, t * 0.05);
  const diff = c - t;
  if (Math.abs(diff) <= slack) return { tone: "hit", text: unit === "kcal" ? "On target" : "Hit" };
  if (diff > 0) return { tone: "over", text: `${fmt(diff)}${unit === "g" ? "g" : " kcal"} over` };
  return { tone: "left", text: `${fmt(-diff)}${unit === "g" ? "g" : " kcal"} left` };
}

function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function formatEntryTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

const STATUS_PILL_STYLE: Record<GoalTone, string> = {
  left: "bg-[#EFEDE7] text-[#555A58]",
  hit: "bg-[rgba(136,171,98,0.16)] text-[#46612B]",
  over: "bg-[rgba(222,126,93,0.18)] text-[#9A3412]",
};

const MACRO_STATUS_TEXT: Record<GoalTone, string> = {
  left: "text-[#8A8F8D]",
  hit: "text-[#46612B]",
  over: "text-[#C2410C]",
};

export function FoodTab({
  selectedDate,
  onChangeDate,
  targets,
  dayMode,
  splitTargetsEnabled,
  onToggleDayMode,
  todayFightSessions,
  geminiApiKey,
  foods,
  foodLogs,
  savedMeals,
  onLogFood,
  onLogCoachSuggestion,
  onLogMeal,
  onLogSavedMeal,
  onSaveMeal,
  onDeleteSavedMeal,
  onCopyEntries,
  onUpdateEntryGrams,
  onDeleteEntry,
  onOpenSettings,
  caloriesOnly = false,
  coachProfile,
}: FoodTabProps) {
  const [activeModal, setActiveModal] = useState<
    "barcode" | "label" | "meal" | "add" | "saved-meals" | "save-today" | "copy-yesterday" | null
  >(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editGrams, setEditGrams] = useState("");

  // AI Coach state
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachNote, setCoachNote] = useState("");
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<CoachSuggestion[]>([]);

  const todayKey = toDateKey();
  const yesterdayKey = shiftDateKey(selectedDate, -1);
  const yesterdayEntries = useMemo(
    () =>
      foodLogs
        .filter((e) => e.date === yesterdayKey)
        .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt)),
    [foodLogs, yesterdayKey]
  );
  const dayEntries = useMemo(
    () =>
      foodLogs
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
    [foodLogs, selectedDate]
  );

  const consumed = useMemo(() => sumDailyMacros(dayEntries), [dayEntries]);
  const summary = useMemo(() => calcDailyMacroSummary(consumed, targets), [consumed, targets]);
  const timeCtx = getLocalTimeContext();
  const kcalStatus = goalStatus(summary.progress.kcal.consumed, summary.progress.kcal.target, "kcal");
  const kcalDiff = Math.round(summary.progress.kcal.target - summary.progress.kcal.consumed);
  const deltaBadgeText =
    summary.progress.kcal.target <= 0
      ? "No goal"
      : kcalDiff >= 0
        ? `${fmt(kcalDiff)} left`
        : `${fmt(-kcalDiff)} over`;

  function closeCoach() {
    setCoachOpen(false);
    setCoachError(null);
    setSuggestions([]);
  }

  async function handleAskCoach(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setCoachOpen(true);
    setCoachError(null);
    if (!geminiApiKey.trim()) {
      setCoachError("NO_KEY");
      return;
    }
    setCoachLoading(true);
    try {
      const ctx = getLocalTimeContext();
      const res = await askFoodCoach(geminiApiKey, {
        remaining: summary.remaining,
        targets,
        consumed,
        localTime: ctx.localTime,
        timeOfDay: ctx.timeOfDay,
        loggedFoods: Array.from(new Set(dayEntries.map((e) => e.name))),
        dayMode: splitTargetsEnabled ? dayMode : undefined,
        fightSessions: todayFightSessions.map(formatFightSessionSummary),
        note: coachNote,
        caloriesOnly,
        ...coachProfile,
      });
      setSuggestions(res);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : "Could not load suggestions.");
    } finally {
      setCoachLoading(false);
    }
  }

  function startEditGrams(entry: FoodLogEntry) {
    setEditingEntryId(entry.id);
    setEditGrams(String(entry.grams));
  }

  function commitEditGrams(entryId: string) {
    const g = Math.max(1, parseNum(editGrams) || 0);
    if (g > 0) onUpdateEntryGrams(entryId, g);
    setEditingEntryId(null);
  }

  const macroBars = [
    {
      key: "protein",
      label: "Protein",
      item: summary.progress.protein,
      barColor: summary.progress.protein.isOver ? "bg-[#C2410C]" : "bg-[#111414]",
    },
    {
      key: "carbs",
      label: "Carbs",
      item: summary.progress.carbs,
      barColor: summary.progress.carbs.isOver ? "bg-[#C2410C]" : "bg-[#6F9EB8]",
    },
    {
      key: "fat",
      label: "Fat",
      item: summary.progress.fat,
      barColor: summary.progress.fat.isOver ? "bg-[#C2410C]" : "bg-[#DE7E5D]",
    },
  ] as const;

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
            {formatDayHeading(selectedDate, todayKey)}
          </h1>
        </div>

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
      </header>

      {/* Light White Eaten / Goal Hero Card */}
      <section className="dz-card p-[15px]" data-testid="intake-card">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Eaten / Goal
          </span>
          <div className="flex items-center gap-1.5">
            {splitTargetsEnabled && (
              <button
                type="button"
                onClick={onToggleDayMode}
                title="Tap to switch between Training Day and Off Day target"
                className="rounded-full bg-[#EFEDE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#555A58] active:bg-[#E5E2DA]"
              >
                {dayMode === "training" ? "Training Day" : "Off Day"}
              </button>
            )}
            <span
              data-testid="kcal-status"
              className={"rounded-full px-2.5 py-0.5 text-[11px] font-semibold " + STATUS_PILL_STYLE[kcalStatus.tone]}
            >
              {kcalStatus.text}
            </span>
          </div>
        </div>

        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <span className="font-display text-[36px] leading-none font-bold tracking-[-0.03em] text-[#111414] tabular-nums">
              {fmt(summary.progress.kcal.consumed)}
            </span>
            <span className="font-mono-num text-[13px] font-medium text-[#8A8F8D]">
              / {fmt(summary.progress.kcal.target)} kcal
            </span>
          </div>
          <span className="shrink-0 rounded-lg bg-[#EFEDE7] px-2.5 py-1 font-mono-num text-[12px] font-semibold text-[#111414]">
            {deltaBadgeText}
          </span>
        </div>

        <div className="mt-3 h-[6px] w-full overflow-hidden rounded-full bg-[#ECEAE3]">
          <div
            className={
              "h-full rounded-full transition-all duration-300 " +
              (kcalStatus.tone === "over" ? "bg-[#DE7E5D]" : "bg-[#88AB62]")
            }
            style={{ width: summary.progress.kcal.percent + "%" }}
          />
        </div>

        {caloriesOnly ? (
          (consumed.protein > 0 || consumed.carbs > 0 || consumed.fat > 0) && (
            <div
              className="mt-3 border-t border-[rgba(17,20,20,0.085)] pt-2.5 font-mono-num text-[11px] text-[#8A8F8D]"
              data-testid="macro-ref"
            >
              Logged: P {Math.round(consumed.protein)}g · C {Math.round(consumed.carbs)}g · F {Math.round(consumed.fat)}g
            </div>
          )
        ) : (
          <div className="mt-[13px] grid grid-cols-3 gap-2.5 border-t border-[rgba(17,20,20,0.085)] pt-[12px]">
            {macroBars.map((m) => {
              const st = goalStatus(m.item.consumed, m.item.target, "g");
              return (
                <div key={m.key} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="truncate text-[11px] font-medium text-[#555A58]">{m.label}</span>
                  </div>
                  <div className="mt-0.5 truncate font-mono-num text-[11px] font-semibold text-[#111414]">
                    {Math.round(m.item.consumed)}
                    <span className="font-normal text-[#8A8F8D]"> / {Math.round(m.item.target)}g</span>
                  </div>
                  <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-[#ECEAE3]">
                    <div
                      className={"h-full rounded-full transition-all duration-300 " + m.barColor}
                      style={{ width: m.item.percent + "%" }}
                    />
                  </div>
                  <div className={"mt-1 truncate font-mono-num text-[10px] font-medium " + MACRO_STATUS_TEXT[st.tone]}>
                    {st.text}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4-Across Capture Row */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { id: "barcode" as const, label: "Barcode", Icon: Barcode },
          { id: "label" as const, label: "Label Photo", Icon: ScanText },
          { id: "meal" as const, label: "Meal Photo", Icon: Camera },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveModal(id)}
            className="flex flex-col items-center justify-center gap-1.5 rounded-[13px] border border-[rgba(17,20,20,0.085)] bg-white px-1 py-3 text-[#111414] transition-colors active:bg-[#EFEDE7]"
          >
            <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.75} />
            <span className="text-center text-[11px] leading-tight font-semibold">{label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setActiveModal("add")}
          className="flex flex-col items-center justify-center gap-1.5 rounded-[13px] bg-[#E85D26] px-1 py-3 text-white transition-colors active:bg-[#D14F1C]"
        >
          <Plus className="h-[19px] w-[19px] shrink-0" strokeWidth={2.1} />
          <span className="text-center text-[11px] leading-tight font-semibold">Add Food</span>
        </button>
      </div>

      {/* Sleek Matte-Charcoal AI "What should I eat?" Coach Card */}
      <section className="rounded-[16px] bg-[#111414] p-[14px] text-[#F5F3EE]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(232,93,38,0.28)] bg-[rgba(232,93,38,0.16)] text-[#E85D26]">
              <Compass className="h-[18px] w-[18px]" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[14px] leading-tight font-semibold text-[#F5F3EE]">
                What should I eat?
              </h2>
              <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8A8F8D]">
                {timeCtx.localTime} {timeCtx.timeOfDay} ·{" "}
                {summary.remaining.kcal > 0 ? `${summary.remaining.kcal} kcal left` : "At target"}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
          {coachOpen && (coachError || suggestions.length > 0) && (
            <button
              type="button"
              aria-label="Close suggestions"
              data-testid="coach-close"
              onClick={closeCoach}
              className="flex h-[34px] items-center gap-1 rounded-[10px] border border-[rgba(245,243,238,0.16)] px-2.5 text-xs font-semibold text-[#F5F3EE] active:bg-[rgba(255,255,255,0.08)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.2} />
              Close
            </button>
          )}
          <button
            type="button"
            disabled={coachLoading}
            onClick={() => void handleAskCoach()}
            className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-[#E85D26] px-3.5 py-2 text-xs font-semibold text-white active:bg-[#D14F1C] disabled:opacity-60"
          >
            {coachLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Ask"}
          </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleAskCoach(e)} className="mt-3">
          <input
            type="text"
            value={coachNote}
            onChange={(e) => setCoachNote(e.target.value)}
            onFocus={() => setCoachOpen(true)}
            placeholder='Optional note: "after gym", "high protein snack"...'
            className="w-full rounded-[10px] border border-[rgba(245,243,238,0.12)] bg-[rgba(255,255,255,0.06)] px-3 py-2 text-[#F5F3EE] placeholder:text-[#8A8F8D] focus:border-[#E85D26] focus:outline-none"
          />
        </form>

        {coachOpen && coachError === "NO_KEY" && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[rgba(245,243,238,0.1)] bg-[rgba(255,255,255,0.05)] p-3">
            <span className="text-xs text-[#C8CBC9]">
              Add your Gemini API key in Settings to get food ideas.
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E85D26] px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              <Settings className="h-3 w-3" />
              Settings
            </button>
          </div>
        )}

        {coachOpen && coachError && coachError !== "NO_KEY" && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[rgba(222,126,93,0.35)] bg-[rgba(222,126,93,0.14)] p-3 text-xs text-[#FCD5C5]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{coachError}</span>
          </div>
        )}

        {coachOpen && suggestions.length > 0 && (
          <div className="mt-3 space-y-2">
            {suggestions.map((s, idx) => (
              <div
                key={`${s.name}-${idx}`}
                className="rounded-xl border border-[rgba(245,243,238,0.1)] bg-[#1A1E1E] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F5F3EE]">{s.name}</div>
                    <div className="text-xs text-[#8A8F8D]">{s.portion}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLogCoachSuggestion(s)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E85D26] px-2.5 py-1.5 text-xs font-semibold text-white active:bg-[#D14F1C]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Log
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono-num text-[11px]">
                  <span className="rounded-md bg-[rgba(245,243,238,0.12)] px-1.5 py-0.5 font-semibold text-[#F5F3EE]">
                    {s.kcal} kcal
                  </span>
                  <span className="rounded-md bg-[rgba(136,171,98,0.2)] px-1.5 py-0.5 font-medium text-[#B8D498]">
                    P {s.protein}g
                  </span>
                  <span className="rounded-md bg-[rgba(111,158,184,0.2)] px-1.5 py-0.5 font-medium text-[#A8CCE0]">
                    C {s.carbs}g
                  </span>
                  <span className="rounded-md bg-[rgba(222,126,93,0.2)] px-1.5 py-0.5 font-medium text-[#F0B49E]">
                    F {s.fat}g
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-snug text-[#B4B9B7]">{s.reason}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Food Log */}
      <section className="space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Food Log · {dayEntries.length}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveModal("saved-meals")}
              className="inline-flex items-center gap-1 rounded-[10px] border border-[rgba(17,20,20,0.085)] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
            >
              <Bookmark className="h-3.5 w-3.5 text-[#555A58]" strokeWidth={1.8} />
              Saved Meals
            </button>
            <button
              type="button"
              onClick={() => setActiveModal("copy-yesterday")}
              className="inline-flex items-center gap-1 rounded-[10px] border border-[rgba(17,20,20,0.085)] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
            >
              <Copy className="h-3.5 w-3.5 text-[#555A58]" strokeWidth={1.8} />
              Copy Yesterday
            </button>
          </div>
        </div>

        {dayEntries.length === 0 ? (
          <div className="rounded-[16px] border border-dashed border-[rgba(17,20,20,0.14)] bg-white/70 px-4 py-7 text-center">
            <div className="text-sm font-semibold text-[#111414]">Nothing logged yet</div>
            <p className="mt-1 text-xs text-[#8A8F8D]">
              Scan a barcode, snap a label or meal photo, or tap Add Food.
            </p>
          </div>
        ) : (
          <div className="dz-card divide-y divide-[rgba(17,20,20,0.085)] overflow-hidden">
            {dayEntries.map((entry) => {
              const isEditing = editingEntryId === entry.id;
              const loggedTime = formatEntryTime(entry.loggedAt);
              const previewMacros =
                isEditing && entry.kcalPer100g !== undefined
                  ? calcMacrosForGrams(
                      {
                        kcalPer100g: entry.kcalPer100g,
                        proteinPer100g: entry.proteinPer100g ?? 0,
                        carbsPer100g: entry.carbsPer100g ?? 0,
                        fatPer100g: entry.fatPer100g ?? 0,
                      },
                      Math.max(1, parseNum(editGrams) || 0)
                    )
                  : null;

              return (
                <div key={entry.id} className="px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] leading-snug font-semibold text-[#111414]">
                        {entry.name}
                      </div>
                      <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
                        {loggedTime ? `${loggedTime} · ` : ""}
                        {entry.grams}g
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <div className="text-right">
                        <div className="font-display text-[15px] leading-snug font-bold text-[#111414] tabular-nums">
                          {entry.kcal}{" "}
                          <span className="font-sans text-[11px] font-medium text-[#555A58]">kcal</span>
                        </div>
                        <div className="mt-0.5 font-mono-num text-[10px] text-[#8A8F8D]">
                          P {Math.round(entry.protein)} · C {Math.round(entry.carbs)} · F {Math.round(entry.fat)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditGrams(entry)}
                        aria-label={`Edit ${entry.name} grams`}
                        className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#EFEDE7] active:text-[#111414]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        aria-label={`Delete ${entry.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8A8F8D] active:bg-[#FEF2F2] active:text-[#C2410C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-[#F5F3EE] p-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editGrams}
                        onChange={(e) => setEditGrams(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitEditGrams(entry.id);
                          if (e.key === "Escape") setEditingEntryId(null);
                        }}
                        className="w-24 rounded-lg border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-1.5 font-mono-num text-sm font-semibold text-[#111414] focus:border-[#111414] focus:outline-none"
                        autoFocus
                      />
                      <span className="text-xs text-[#555A58]">
                        g{previewMacros ? ` → ${previewMacros.kcal} kcal` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => commitEditGrams(entry.id)}
                        className="ml-auto rounded-lg bg-[#111414] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEntryId(null)}
                        className="rounded-lg border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-1.5 text-xs font-medium text-[#555A58]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="flex justify-end bg-[#FAF9F6] px-3.5 py-2">
              <button
                type="button"
                onClick={() => setActiveModal("save-today")}
                className="text-[11px] font-semibold text-[#555A58] underline decoration-[rgba(17,20,20,0.2)] underline-offset-2 active:text-[#111414]"
              >
                Save today&apos;s log as a Saved Meal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Modals */}
      {activeModal === "barcode" && (
        <BarcodeModal
          savedFoods={foods}
          onClose={() => setActiveModal(null)}
          onLogFood={onLogFood}
        />
      )}
      {activeModal === "label" && (
        <LabelPhotoModal
          geminiApiKey={geminiApiKey}
          onClose={() => setActiveModal(null)}
          onOpenSettings={onOpenSettings}
          onLogFood={onLogFood}
        />
      )}
      {activeModal === "meal" && (
        <MealPhotoModal
          geminiApiKey={geminiApiKey}
          onClose={() => setActiveModal(null)}
          onOpenSettings={onOpenSettings}
          onLogMeal={onLogMeal}
        />
      )}
      {(activeModal === "saved-meals" || activeModal === "save-today") && (
        <SavedMealsModal
          savedMeals={savedMeals}
          savedFoods={foods}
          todayEntries={dayEntries}
          initialMode={activeModal === "save-today" ? "from_today" : "list"}
          onClose={() => setActiveModal(null)}
          onLogSavedMeal={onLogSavedMeal}
          onSaveMeal={onSaveMeal}
          onDeleteSavedMeal={onDeleteSavedMeal}
        />
      )}
      {activeModal === "copy-yesterday" && (
        <CopyYesterdayModal
          yesterdayDate={yesterdayKey}
          entries={yesterdayEntries}
          onClose={() => setActiveModal(null)}
          onCopyEntries={onCopyEntries}
        />
      )}
      {activeModal === "add" && (
        <FoodAddModal
          savedFoods={foods}
          geminiApiKey={geminiApiKey}
          caloriesOnly={caloriesOnly}
          onOpenSettings={onOpenSettings}
          onClose={() => setActiveModal(null)}
          onLogFood={onLogFood}
        />
      )}
    </div>
  );
}
