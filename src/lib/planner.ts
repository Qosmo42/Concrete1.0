import type {
  AppData,
  DayMode,
  FightActivityType,
  FightSession,
  MacroTargets,
  WeekdayKey,
  WeeklySchedule,
} from "../types";
import { toDateKey } from "./date";

export const WEEKDAYS: Array<{ key: WeekdayKey; short: string; label: string }> = [
  { key: "mon", short: "Mon", label: "Monday" },
  { key: "tue", short: "Tue", label: "Tuesday" },
  { key: "wed", short: "Wed", label: "Wednesday" },
  { key: "thu", short: "Thu", label: "Thursday" },
  { key: "fri", short: "Fri", label: "Friday" },
  { key: "sat", short: "Sat", label: "Saturday" },
  { key: "sun", short: "Sun", label: "Sunday" },
];

export const FIGHT_ACTIVITIES: Array<{
  id: FightActivityType;
  label: string;
  short: string;
}> = [
  { id: "sparring", label: "Sparring", short: "Sparring" },
  { id: "bag_work", label: "Bag Work", short: "Bag Work" },
  { id: "grappling", label: "Grappling / Drilling", short: "Grappling" },
  { id: "conditioning", label: "Conditioning", short: "Cond." },
  { id: "cardio", label: "Cardio", short: "Cardio" },
];

export function createEmptyWeeklySchedule(): WeeklySchedule {
  return {
    mon: null,
    tue: null,
    wed: null,
    thu: null,
    fri: null,
    sat: null,
    sun: null,
  };
}

export function getWeekdayKey(dateKey: string): WeekdayKey {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  // JS getDay(): 0=Sun, 1=Mon..6=Sat -> map to 0=Mon..6=Sun
  const idx = (dt.getDay() + 6) % 7;
  return WEEKDAYS[idx].key;
}

export interface WeekDaySlot {
  key: WeekdayKey;
  short: string;
  label: string;
  date: string;
  dayNum: number;
}

export function getWeekDates(anchorDateKey: string): WeekDaySlot[] {
  const [y, m, d] = anchorDateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const mondayOffset = (dt.getDay() + 6) % 7;
  const monday = new Date(y, m - 1, d - mondayOffset);

  return WEEKDAYS.map((wd, idx) => {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    return {
      key: wd.key,
      short: wd.short,
      label: wd.label,
      date: toDateKey(cur),
      dayNum: cur.getDate(),
    };
  });
}

export function swapScheduleDays(
  schedule: WeeklySchedule,
  dayA: WeekdayKey,
  dayB: WeekdayKey
): WeeklySchedule {
  if (dayA === dayB) return schedule;
  return {
    ...schedule,
    [dayA]: schedule[dayB],
    [dayB]: schedule[dayA],
  };
}

export interface ResolvedDayTargets {
  mode: DayMode;
  splitEnabled: boolean;
  source: "override" | "logged" | "schedule" | "default";
  targets: MacroTargets;
}

export function resolveDayTargets(
  dateKey: string,
  data: Pick<AppData, "settings" | "weeklySchedule" | "workouts" | "fightSessions"> & {
    datePlans?: AppData["datePlans"];
  }
): ResolvedDayTargets {
  const { settings, weeklySchedule, workouts, fightSessions } = data;
  if (!settings.splitTrainingTargets) {
    return {
      mode: "training",
      splitEnabled: false,
      source: "default",
      targets: settings.targets,
    };
  }

  const trainingTargets = settings.trainingTargets ?? settings.targets;
  const offDayTargets = settings.offDayTargets ?? settings.targets;

  const override = settings.dayModeOverrides?.[dateKey];
  if (override === "training" || override === "off") {
    return {
      mode: override,
      splitEnabled: true,
      source: "override",
      targets: override === "training" ? trainingTargets : offDayTargets,
    };
  }

  const hasStrength = workouts.some((w) => w.date === dateKey && w.exercises.length > 0);
  const hasFight = fightSessions.some((f) => f.date === dateKey);
  if (hasStrength || hasFight) {
    return {
      mode: "training",
      splitEnabled: true,
      source: "logged",
      targets: trainingTargets,
    };
  }

  const datePlan = data.datePlans?.[dateKey];
  if (datePlan && datePlan.length > 0) {
    const training = datePlan.some((p) => p.kind !== "off");
    return {
      mode: training ? "training" : "off",
      splitEnabled: true,
      source: "schedule",
      targets: training ? trainingTargets : offDayTargets,
    };
  }

  const wd = getWeekdayKey(dateKey);
  const scheduled = weeklySchedule[wd];
  if (scheduled) {
    return {
      mode: "training",
      splitEnabled: true,
      source: "schedule",
      targets: trainingTargets,
    };
  }

  return {
    mode: "off",
    splitEnabled: true,
    source: "schedule",
    targets: offDayTargets,
  };
}

export function fightActivityLabel(activity: FightActivityType): string {
  return FIGHT_ACTIVITIES.find((a) => a.id === activity)?.label ?? activity;
}

export function formatFightSessionSummary(s: FightSession): string {
  const label = fightActivityLabel(s.activity);
  const parts = [`${s.durationMin}m`];
  if (s.rounds?.trim()) parts.push(s.rounds.trim());
  parts.push(`RPE ${s.rpe}/10`);
  return `${label} (${parts.join(", ")})`;
}
