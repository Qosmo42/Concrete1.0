import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import type { AppData, DatePlan, FightActivityType } from "../types";
import { planLabel, plannedTileStyle, samePlan, togglePlanItem } from "../lib/datePlans";
import { formatShortDate, toDateKey } from "../lib/date";
import { computeMonthlySummary, shiftMonth } from "../lib/monthly";
import { fightActivityLabel } from "../lib/planner";

interface MonthTabProps {
  data: AppData;
  selectedDate: string;
  onJumpToDate: (date: string, tab: "food" | "gym") => void;
  onSetDatePlan: (date: string, plan: DatePlan[] | null) => void;
}

const WEEKDAY_ONE = ["M", "T", "W", "T", "F", "S", "S"];
const COLOR_GYM = "#88AB62";
const COLOR_FIGHT = "#DE7E5D";
const COLOR_CARDIO = "#6F9EB8";

function cellFill(hasGym: boolean, hasFight: boolean, hasCardio: boolean): string | undefined {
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

const FIGHT_PICKS: Array<{ id: FightActivityType; label: string }> = [
  { id: "sparring", label: "Sparring" },
  { id: "bag_work", label: "Bag Work" },
  { id: "grappling", label: "Grappling" },
  { id: "conditioning", label: "Conditioning" },
];

function formatWeekdayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}

function formatDurationHm(totalMin: number): string {
  if (totalMin <= 0) return "0m";
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

type SwatchTone = "gym" | "fight" | "cardio" | "off";

const SWATCH_COLOR: Record<SwatchTone, string> = {
  gym: "#88AB62",
  fight: "#DE7E5D",
  cardio: "#6F9EB8",
  off: "#A8ACA9",
};

const ACTIVE_PILL_STYLE: Record<SwatchTone, string> = {
  gym: "border-[#88AB62] bg-[rgba(136,171,98,0.14)] text-[#111414]",
  fight: "border-[#DE7E5D] bg-[rgba(222,126,93,0.14)] text-[#111414]",
  cardio: "border-[#6F9EB8] bg-[rgba(111,158,184,0.14)] text-[#111414]",
  off: "border-[#111414] bg-[#EFEDE7] text-[#111414]",
};

const ACTIVE_CHECK_COLOR: Record<SwatchTone, string> = {
  gym: "text-[#46612B]",
  fight: "text-[#9A3412]",
  cardio: "text-[#2E6280]",
  off: "text-[#111414]",
};

function PlanPillButton({
  label,
  tone,
  active,
  onClick,
}: {
  label: string;
  tone: SwatchTone;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-w-0 items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-left text-[12px] font-semibold transition-colors ${
        active
          ? ACTIVE_PILL_STYLE[tone]
          : "border-[rgba(17,20,20,0.085)] bg-[#F5F3EE] text-[#111414] active:bg-[#EFEDE7]"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
          style={{ background: SWATCH_COLOR[tone] }}
        />
        <span className="truncate">{label}</span>
      </span>
      {active && <Check className={`h-3.5 w-3.5 shrink-0 ${ACTIVE_CHECK_COLOR[tone]}`} strokeWidth={2.8} />}
    </button>
  );
}

export function MonthTab({ data, selectedDate, onJumpToDate, onSetDatePlan }: MonthTabProps) {
  function toggle(date: string, current: DatePlan[], item: DatePlan) {
    const active = current.some((p) => samePlan(p, item));
    if (item.kind === "off" && active) return onSetDatePlan(date, null);
    const next = togglePlanItem(current, item);
    onSetDatePlan(date, next.length > 0 ? next : [{ kind: "off" }]);
  }

  const [initY, initM] = selectedDate.split("-").map(Number);
  const [viewYear, setViewYear] = useState(initY);
  const [viewMonth, setViewMonth] = useState(initM);
  const [pickedDate, setPickedDate] = useState<string>(selectedDate);

  const todayKey = toDateKey();
  const summary = useMemo(
    () => computeMonthlySummary(data, viewYear, viewMonth),
    [data, viewYear, viewMonth]
  );

  const pickedCell = useMemo(
    () => summary.days.find((d) => d.date === pickedDate) ?? summary.days[summary.days.length - 1],
    [summary.days, pickedDate]
  );

  const totalSlots = summary.leadingEmptyCells + summary.days.length;
  const trailingEmptyCells = (7 - (totalSlots % 7)) % 7;

  const shortMonth = new Date(viewYear, viewMonth - 1, 1).toLocaleDateString("en-US", {
    month: "short",
  });
  const isCurrentMonth = todayKey.startsWith(summary.monthKey);
  const rangeEnd = isCurrentMonth ? Number(todayKey.slice(8, 10)) : summary.days.length;
  const totalsRangeLabel = `${shortMonth} 1–${rangeEnd}`;

  function goMonth(delta: number) {
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
    const ym = `${next.year}-${String(next.month).padStart(2, "0")}`;
    setPickedDate(todayKey.startsWith(ym) ? todayKey : `${ym}-01`);
  }

  const selectedCount = pickedCell
    ? pickedCell.plan.filter((p) => p.kind !== "off").length
    : 0;

  return (
    <div className="space-y-[11px]">
      {/* Compact Header + Segmented Month Stepper */}
      <header className="flex items-end justify-between gap-2 pb-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <img src="./icons/icon.svg" alt="" className="h-6 w-6 rounded-[6px]" />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#555A58]">
              DAYZERO
            </span>
          </div>
          <h1 className="mt-1 truncate font-display text-[23px] leading-tight font-bold tracking-[-0.02em] text-[#111414]">
            {summary.label}
          </h1>
        </div>

        <div className="flex shrink-0 items-center divide-x divide-[rgba(17,20,20,0.085)] overflow-hidden rounded-[10px] border border-[rgba(17,20,20,0.085)] bg-white">
          <button
            type="button"
            onClick={() => goMonth(-1)}
            aria-label="Previous month"
            className="flex h-8 w-8 items-center justify-center text-[#111414] active:bg-[#EFEDE7]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => goMonth(1)}
            aria-label="Next month"
            className="flex h-8 w-8 items-center justify-center text-[#111414] active:bg-[#EFEDE7]"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Elevated Sogningar Full-Month Calendar Card */}
      <section className="dz-card w-full max-w-full p-[14px]">
        {/* Top Compact Legend */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#555A58]">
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
          <span className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{ background: `linear-gradient(135deg, ${COLOR_GYM} 50%, ${COLOR_FIGHT} 50%)` }}
            />
            Multi
          </span>
        </div>

        {/* 7-column Mon–Sun Grid */}
        <div className="mt-3 grid grid-cols-7 gap-[5px]">
          {WEEKDAY_ONE.map((wd, i) => (
            <div
              key={`${wd}-${i}`}
              className="pb-1 text-center text-[10px] font-semibold text-[#8A8F8D]"
            >
              {wd}
            </div>
          ))}

          {Array.from({ length: summary.leadingEmptyCells }).map((_, i) => (
            <div key={`lead-${i}`} className="aspect-square" />
          ))}

          {summary.days.map((cell) => {
            const isPicked = pickedCell?.date === cell.date;
            const isToday = cell.date === todayKey;
            const hasCardio = cell.fightSessions.some((f) => f.activity === "cardio");
            const hasFightNonCardio = cell.fightSessions.some((f) => f.activity !== "cardio");
            const bg = cellFill(cell.hasGym, hasFightNonCardio, hasCardio);
            const isMultiCompleted = bg?.startsWith("linear-gradient");
            const planned =
              !bg && (cell.planSource === "date" || cell.date >= todayKey)
                ? plannedTileStyle(cell.plan)
                : null;

            return (
              <button
                key={cell.date}
                type="button"
                onClick={() => setPickedDate(cell.date)}
                aria-label={cell.date + " " + planLabel(cell.plan, data.workoutTemplates)}
                style={
                  bg
                    ? { background: bg }
                    : planned
                      ? { background: planned.background, borderColor: planned.borderColor }
                      : undefined
                }
                className={`relative flex aspect-square w-full items-center justify-center rounded-[8px] transition-all ${
                  bg
                    ? "text-white"
                    : planned
                      ? "border-[1.5px] border-dashed text-[#111414]"
                      : "border border-[rgba(17,20,20,0.06)] bg-[#EFEDE7] text-[#555A58]"
                } ${isPicked ? "dz-selected-ring" : ""}`}
              >
                <span
                  className="font-mono-num text-[12px] leading-none font-semibold"
                  style={isMultiCompleted ? { textShadow: "0 1px 2px rgba(0,0,0,0.22)" } : undefined}
                >
                  {cell.dayNum}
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

          {Array.from({ length: trailingEmptyCells }).map((_, i) => (
            <div key={`trail-${i}`} className="aspect-square" />
          ))}
        </div>
      </section>

      {/* Inline Multi-Select Plan This Day Card */}
      {pickedCell && (
        <section className="dz-card p-[14px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate font-display text-[15px] font-bold tracking-tight text-[#111414]">
              Plan this day · {formatWeekdayShort(pickedCell.date)}, {formatShortDate(pickedCell.date)}
            </h2>
            <span className="shrink-0 rounded-full bg-[#EFEDE7] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#555A58]">
              {selectedCount} selected
            </span>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0 truncate text-xs font-medium text-[#555A58]" data-testid="plan-summary">
              {planLabel(pickedCell.plan, data.workoutTemplates)}
              {pickedCell.planSource === "weekly" ? " · weekly" : ""}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onJumpToDate(pickedCell.date, "food")}
                className="rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
              >
                Food
              </button>
              <button
                type="button"
                onClick={() => onJumpToDate(pickedCell.date, "gym")}
                className="rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111414] active:bg-[#EFEDE7]"
              >
                Gym
              </button>
            </div>
          </div>

          <div data-testid="plan-day">

          {(pickedCell.foodEntriesCount > 0 ||
            pickedCell.gymExercises.length > 0 ||
            pickedCell.fightSessions.length > 0) && (
            <div className="mt-2.5 space-y-1 rounded-[10px] bg-[#F5F3EE] px-3 py-2 text-[11px]">
              {pickedCell.foodEntriesCount > 0 && (
                <div className="font-mono-num text-[#555A58]">
                  <strong className="text-[#111414]">{pickedCell.consumed.kcal}</strong> /{" "}
                  {pickedCell.target.kcal} kcal · P {pickedCell.consumed.protein}g · C{" "}
                  {pickedCell.consumed.carbs}g · F {pickedCell.consumed.fat}g
                </div>
              )}
              {pickedCell.gymExercises.length > 0 && (
                <div className="truncate font-medium text-[#46612B]">
                  Gym: {pickedCell.gymExercises.join(" · ")}
                </div>
              )}
              {pickedCell.fightSessions.length > 0 && (
                <div className="truncate font-medium text-[#9A3412]">
                  Fight:{" "}
                  {pickedCell.fightSessions
                    .map((f) => `${fightActivityLabel(f.activity)} ${f.durationMin}m`)
                    .join(" · ")}
                </div>
              )}
            </div>
          )}

          {/* Saved Workouts (if any) */}
          {data.workoutTemplates.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {data.workoutTemplates.map((tpl) => {
                const plan: DatePlan = { kind: "template", templateId: tpl.id };
                const active = pickedCell.plan.some((p) => samePlan(p, plan));
                return (
                  <PlanPillButton
                    key={tpl.id}
                    label={tpl.name}
                    tone="gym"
                    active={active}
                    onClick={() => toggle(pickedCell.date, pickedCell.plan, plan)}
                  />
                );
              })}
            </div>
          )}

          {/* Core Activity Toggles */}
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                { plan: { kind: "gym" } as DatePlan, label: "Gym", tone: "gym" as const },
                { plan: { kind: "cardio" } as DatePlan, label: "Cardio", tone: "cardio" as const },
                { plan: { kind: "off" } as DatePlan, label: "Off Day", tone: "off" as const },
              ] as const
            ).map((o) => (
              <PlanPillButton
                key={o.label}
                label={o.label}
                tone={o.tone}
                active={pickedCell.plan.some((p) => samePlan(p, o.plan))}
                onClick={() => toggle(pickedCell.date, pickedCell.plan, o.plan)}
              />
            ))}
          </div>

          {/* Fight & Conditioning Specific Toggles */}
          <div className="mt-2.5 border-t border-[rgba(17,20,20,0.085)] pt-2.5">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
              Fight &amp; Conditioning
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FIGHT_PICKS.map((f) => {
                const plan: DatePlan = { kind: "fight", activity: f.id };
                return (
                  <PlanPillButton
                    key={f.id}
                    label={f.label}
                    tone="fight"
                    active={pickedCell.plan.some((p) => samePlan(p, plan))}
                    onClick={() => toggle(pickedCell.date, pickedCell.plan, plan)}
                  />
                );
              })}
            </div>
          </div>

          {pickedCell.planSource === "date" && (
            <button
              type="button"
              onClick={() => onSetDatePlan(pickedCell.date, null)}
              className="mt-2.5 text-xs font-semibold text-[#555A58] underline decoration-[rgba(17,20,20,0.2)] underline-offset-2 active:text-[#111414]"
            >
              Clear · use weekly default
            </button>
          )}
          </div>
        </section>
      )}

      {/* 2×2 Training & Nutrition Totals Card */}
      <section className="dz-card p-[15px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Training &amp; Nutrition Totals
          </h2>
          <span className="font-mono-num text-[11px] font-medium text-[#8A8F8D]">
            {totalsRangeLabel}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4">
          <div className="border-l-2 border-[#88AB62] pl-2.5">
            <div className="text-[11px] font-medium text-[#555A58]">Gym Sessions</div>
            <div className="mt-0.5 font-display text-[20px] leading-tight font-bold text-[#111414] tabular-nums">
              {summary.training.gymSessions}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
              {summary.training.totalSets > 0 || summary.training.gymCardioMinutes === 0
                ? `${summary.training.totalSets} sets · ${summary.training.totalVolumeKg.toLocaleString()} kg${
                    summary.training.gymCardioMinutes > 0
                      ? ` · ${formatDurationHm(summary.training.gymCardioMinutes)} cardio`
                      : ""
                  }`
                : `${formatDurationHm(summary.training.gymCardioMinutes)} cardio`}
            </div>
          </div>

          <div className="border-l-2 border-[#DE7E5D] pl-2.5">
            <div className="text-[11px] font-medium text-[#555A58]">Fight &amp; Cond.</div>
            <div className="mt-0.5 font-display text-[20px] leading-tight font-bold text-[#111414] tabular-nums">
              {summary.training.fightSessions}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
              {formatDurationHm(summary.training.fightMinutes)} logged
            </div>
          </div>

          <div className="border-l-2 border-[#111414] pl-2.5">
            <div className="text-[11px] font-medium text-[#555A58]">Avg Daily Intake</div>
            <div className="mt-0.5 font-display text-[20px] leading-tight font-bold text-[#111414] tabular-nums">
              {summary.nutrition.avgKcal.toLocaleString()} kcal
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
              {summary.nutrition.avgProtein}g protein avg
            </div>
          </div>

          <div className="border-l-2 border-[#E85D26] pl-2.5">
            <div className="text-[11px] font-medium text-[#555A58]">On-Target Days</div>
            <div className="mt-0.5 font-display text-[20px] leading-tight font-bold text-[#111414] tabular-nums">
              {summary.nutrition.onTargetDays} / {summary.nutrition.daysLogged}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
              {summary.nutrition.onTargetPct}% consistency
            </div>
          </div>
        </div>

        {summary.training.newPRs.length > 0 && (
          <div className="mt-4 border-t border-[rgba(17,20,20,0.085)] pt-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
              <Trophy className="h-3 w-3 text-[#E85D26]" />
              New PRs · {summary.training.newPRs.length}
            </div>
            <div className="divide-y divide-[rgba(17,20,20,0.085)]">
              {summary.training.newPRs.slice(0, 5).map((pr) => (
                <div
                  key={`${pr.exercise}-${pr.date}`}
                  className="flex items-center justify-between py-1.5 text-xs"
                >
                  <span className="truncate font-semibold text-[#111414]">{pr.exercise}</span>
                  <span className="shrink-0 font-mono-num text-[11px] font-semibold text-[#46612B]">
                    {pr.weightKg}kg · 1RM {pr.best1RM}kg
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
