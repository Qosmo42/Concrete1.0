import type { AppData, DatePlan, FightActivityType, WorkoutTemplate } from "../types";
import { getWeekdayKey } from "./planner";

export type PlanSource = "date" | "weekly" | "none";

export interface ResolvedPlan {
  /** All planned items for the day (empty = nothing planned). */
  plan: DatePlan[];
  source: PlanSource;
}

const FIGHT_IDS: FightActivityType[] = ["sparring", "bag_work", "grappling", "conditioning", "cardio"];

/** A date-specific plan wins over the repeating Mon–Sun schedule. */
export function resolvePlanForDate(
  dateKey: string,
  data: Pick<AppData, "weeklySchedule"> & { datePlans?: AppData["datePlans"] }
): ResolvedPlan {
  const own = data.datePlans?.[dateKey];
  if (own && own.length > 0) return { plan: own, source: "date" };
  const tplId = data.weeklySchedule[getWeekdayKey(dateKey)];
  if (tplId) return { plan: [{ kind: "template", templateId: tplId }], source: "weekly" };
  return { plan: [], source: "none" };
}

export function samePlan(a: DatePlan, b: DatePlan): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "template" && b.kind === "template") return a.templateId === b.templateId;
  if (a.kind === "fight" && b.kind === "fight") return a.activity === b.activity;
  return true;
}

/** Toggle one item. Off Day is exclusive: it clears the rest, and any training item clears it. */
export function togglePlanItem(current: DatePlan[], item: DatePlan): DatePlan[] {
  const has = current.some((p) => samePlan(p, item));
  if (item.kind === "off") return has ? [] : [{ kind: "off" }];
  const rest = current.filter((p) => p.kind !== "off");
  return has ? rest.filter((p) => !samePlan(p, item)) : [...rest, item];
}

export function isTrainingPlan(plan: DatePlan[]): boolean {
  return plan.some((p) => p.kind !== "off");
}

export function templateIdsInPlan(plan: DatePlan[]): string[] {
  return plan.flatMap((p) => (p.kind === "template" ? [p.templateId] : []));
}

const FIGHT_NAMES: Record<string, string> = {
  sparring: "Sparring",
  bag_work: "Bag Work",
  grappling: "Grappling",
  conditioning: "Conditioning",
  cardio: "Cardio",
};

function itemLabel(p: DatePlan, templates: WorkoutTemplate[]): string {
  switch (p.kind) {
    case "template":
      return templates.find((t) => t.id === p.templateId)?.name ?? "Saved workout";
    case "gym":
      return "Gym";
    case "cardio":
      return "Cardio";
    case "off":
      return "Off Day";
    case "fight":
      return p.activity ? FIGHT_NAMES[p.activity] : "Fight / Cond.";
  }
}

export function planLabel(plan: DatePlan[], templates: WorkoutTemplate[]): string {
  if (plan.length === 0) return "Off Day";
  return plan.map((p) => itemLabel(p, templates)).join(" · ");
}

export const PLAN_COLORS = {
  gym: "#88AB62",
  fight: "#DE7E5D",
  cardio: "#6F9EB8",
} as const;

/** Distinct colour families in the plan, in gym → fight → cardio order. */
export function planColors(plan: DatePlan[]): string[] {
  const out: string[] = [];
  if (plan.some((p) => p.kind === "template" || p.kind === "gym")) out.push(PLAN_COLORS.gym);
  if (plan.some((p) => p.kind === "fight")) out.push(PLAN_COLORS.fight);
  if (plan.some((p) => p.kind === "cardio")) out.push(PLAN_COLORS.cardio);
  return out;
}

/** Light tint + dashed outline so planned never looks like completed; mixed days get a soft diagonal split. */
export function plannedTileStyle(plan: DatePlan[]): { background: string; borderColor: string } | null {
  const cs = planColors(plan);
  if (cs.length === 0) return null;
  if (cs.length === 1) return { background: cs[0] + "33", borderColor: cs[0] };
  const step = 100 / cs.length;
  const stops = cs.map((c, i) => c + "40 " + (i * step).toFixed(1) + "% " + ((i + 1) * step).toFixed(1) + "%").join(", ");
  return { background: "linear-gradient(135deg, " + stops + ")", borderColor: "#7D8582" };
}

function parseOne(raw: unknown, templateIds: Set<string>): DatePlan | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  switch (o.kind) {
    case "template":
      return typeof o.templateId === "string" && templateIds.has(o.templateId)
        ? { kind: "template", templateId: o.templateId }
        : null;
    case "gym":
    case "cardio":
    case "off":
      return { kind: o.kind };
    case "fight":
      return FIGHT_IDS.includes(o.activity as FightActivityType)
        ? { kind: "fight", activity: o.activity as FightActivityType }
        : { kind: "fight" };
    default:
      return null;
  }
}

/** Accepts the v2.3 single-object form or the v2.5 array form; returns a clean list (deduped, Off Day exclusive). */
export function parseDatePlan(raw: unknown, templateIds: Set<string>): DatePlan[] {
  const list = Array.isArray(raw) ? raw : [raw];
  let out: DatePlan[] = [];
  for (const r of list) {
    const p = parseOne(r, templateIds);
    if (p && !out.some((x) => samePlan(x, p))) out.push(p);
  }
  if (out.some((p) => p.kind !== "off")) out = out.filter((p) => p.kind !== "off");
  return out;
}
