// Static-content helpers for the /scenarios pages. Everything here is derived
// from the generated scenario data (lib/api/generated-scenarios.json, produced
// by scripts/gen_web_scenarios.py from the Python engine) so the scenario pages,
// the sitemap, the landing cards and the /demo/?preset= deep links all share
// one source of truth.

import { getMockDemo, getMockScenario, type MockScenario } from "./api/mock";
import {
  STATE_META,
  formatCompactDuration,
  formatISTTime,
  formatPercent,
  formatSignedDuration,
  isStaleDecision,
} from "./format";
import type { Decision, ExplainItem, RiskState, TripInfo } from "./types";

export interface ScenarioSummary {
  id: string;
  title: string;
  blurb: string;
  dataAgeHint: string;
  tag?: string;
}

/** The five canonical presets, in backend order: fog-morning-ndls, tight-change-howrah, last-train-home, stale-feed, both-legs-late. */
export const SCENARIO_SUMMARIES: ScenarioSummary[] = getMockDemo().presets.map((preset) => ({
  id: preset.id,
  title: preset.title,
  blurb: preset.blurb,
  dataAgeHint: preset.dataAgeHint ?? "",
  ...(preset.tag ? { tag: preset.tag } : {}),
}));

export const SCENARIO_IDS: string[] = SCENARIO_SUMMARIES.map((summary) => summary.id);

export function getScenarioSummary(id: string): ScenarioSummary | undefined {
  return SCENARIO_SUMMARIES.find((summary) => summary.id === id);
}

export function scenarioPath(id: string): string {
  return `/scenarios/${id}/`;
}

/** Deep link into the interactive demo. trailingSlash: true => "/demo/?preset=<id>". */
export function demoPresetPath(id: string): string {
  return `/demo/?preset=${encodeURIComponent(id)}`;
}

export function getScenarioNeighbours(id: string): { prev?: ScenarioSummary; next?: ScenarioSummary } {
  const index = SCENARIO_SUMMARIES.findIndex((summary) => summary.id === id);
  if (index < 0) return {};
  return {
    prev: index > 0 ? SCENARIO_SUMMARIES[index - 1] : undefined,
    next: index < SCENARIO_SUMMARIES.length - 1 ? SCENARIO_SUMMARIES[index + 1] : undefined,
  };
}

/* ---------- tick -> table row / turning point view models ---------- */

// Engine explain[] rule ids (app/engine/explain.py):
//   STATE_SAFE / STATE_WATCH / STATE_AT_RISK / STATE_MISSED  — the state line
//   SLACK_ARITHMETIC / COUNTERFACTUAL                         — always-on arithmetic
//   NEXT_SERVICE                                              — derived, always-on when present
// Everything else (FOG_STRETCH, PLATFORM_SAME_ISLAND, STALE_CAP_WATCH,
// STALE_HOLD_AT_RISK, LAST_SERVICE_ESCALATION, ...) marks a turning point.
const STATE_RULE_IDS = new Set(["STATE_SAFE", "STATE_WATCH", "STATE_AT_RISK", "STATE_MISSED"]);

const STANDARD_RULE_IDS = new Set(["SLACK_ARITHMETIC", "COUNTERFACTUAL"]);
const DERIVED_RULE_IDS = new Set(["NEXT_SERVICE"]);

function stateRuleOf(decision: Decision): ExplainItem | undefined {
  return decision.explain.find((item) => STATE_RULE_IDS.has(item.ruleId));
}

/** Rule ids that only appear on the tick that caused them (FOG_PRIOR, PLATFORM_FLIP, ...). */
function extraKeyOf(decision: Decision): string {
  return decision.explain
    .filter((item) => !STANDARD_RULE_IDS.has(item.ruleId) && !STATE_RULE_IDS.has(item.ruleId) && !DERIVED_RULE_IDS.has(item.ruleId))
    .map((item) => `${item.ruleId}:${item.margin}`)
    .join("|");
}

function delayOf(decision: Decision): number | null {
  const delay = decision.trip?.legs?.[0]?.delayMin;
  return typeof delay === "number" && Number.isFinite(delay) ? delay : null;
}

function signedDelay(minutes: number): string {
  if (minutes > 0) return `+${minutes}`;
  return String(minutes);
}

function platformOf(trip?: TripInfo | null): { value: string | null; tentative: boolean } {
  const leg2 = trip?.legs?.[1];
  const raw = trip?.changePlatform ?? leg2?.platform ?? null;
  const value = raw == null ? "" : String(raw).replace(/\*+$/, "").trim();
  return {
    value: value === "" ? null : value,
    tentative: Boolean(trip?.changePlatformTentative ?? leg2?.platformTentative ?? false),
  };
}

function describeChange(prev: Decision | null, prevState: RiskState | null, cur: Decision): string {
  const parts: string[] = [];
  const stale = isStaleDecision(cur);
  const prevStale = prev ? isStaleDecision(prev) : null;

  if (prevState == null) {
    parts.push("Start");
  } else {
    parts.push(prevState === cur.state ? `Holds ${STATE_META[cur.state].word}` : `${STATE_META[prevState].word} → ${STATE_META[cur.state].word}`);
  }

  const ruleIds = new Set(cur.explain.map((item) => item.ruleId));
  if (ruleIds.has("STALE_CAP_WATCH")) parts.push("raw AT_RISK capped at WATCH");
  if (ruleIds.has("STALE_HOLD_AT_RISK")) parts.push("AT_RISK held sticky");

  const curDelay = delayOf(cur);
  const prevDelay = prev ? delayOf(prev) : null;
  if (curDelay != null) {
    if (prevDelay != null && prevDelay !== curDelay) parts.push(`delay ${signedDelay(prevDelay)} → ${signedDelay(curDelay)} min`);
    else if (prev == null) parts.push(`delay ${signedDelay(curDelay)} min`);
  }

  const curWalk = Math.round(cur.parts.walk / 60);
  const prevWalk = prev ? Math.round(prev.parts.walk / 60) : null;
  if (prevWalk != null && prevWalk !== curWalk) parts.push(`walk ${prevWalk} → ${curWalk} min`);

  const curPf = platformOf(cur.trip);
  const prevPf = platformOf(prev?.trip);
  if (curPf.value && prevPf.value !== curPf.value) {
    const next = `${curPf.value}${curPf.tentative ? "*" : ""}`;
    parts.push(prevPf.value ? `PF ${prevPf.value} → ${next}` : `PF ${next}`);
  } else if (curPf.value && prevPf.value === curPf.value && curPf.tentative !== prevPf.tentative) {
    parts.push(curPf.tentative ? `PF ${curPf.value} now tentative` : `PF ${curPf.value} confirmed`);
  }

  const ageMin = Math.max(1, Math.round(cur.parts.staleSec / 60));
  if (prev == null) parts.push(`feed ${ageMin} min old${stale ? " (stale)" : ""}`);
  else if (!prevStale && stale) parts.push(`feed stale (${ageMin} min old)`);
  else if (prevStale && stale) parts.push(`still stale (${ageMin} min old)`);
  else if (prevStale && !stale) parts.push(`feed fresh again (${ageMin} min old)`);

  return parts.join(" · ");
}

export interface TickRow {
  seq: number;
  clock: string;
  timeLabel: string;
  state: RiskState;
  stateWord: string;
  icon: string;
  tone: string;
  pMake: string;
  pLow: string;
  slack: string;
  sigma: string;
  changed: string;
  stale: boolean;
}

export interface ScenarioTick {
  index: number;
  seq: number;
  atSec: number;
  decision: Decision;
  row: TickRow;
  headline: string;
  stateRule?: ExplainItem;
  /** State rule + last-service / next-service / fog / platform-flip lines. */
  highlights: ExplainItem[];
  turningPoint: boolean;
}

export interface ScenarioView {
  summary: ScenarioSummary;
  scenario: MockScenario;
  ticks: ScenarioTick[];
  final: ScenarioTick;
  turningPoints: ScenarioTick[];
}

export function buildScenarioView(id: string): ScenarioView | undefined {
  const summary = getScenarioSummary(id);
  const scenario = getMockScenario(id);
  if (!summary || !scenario) return undefined;

  const ticks: ScenarioTick[] = [];
  let prev: Decision | null = null;
  let prevState: RiskState | null = null;
  let prevStateRuleId = "";
  let prevExtraKey = "";

  scenario.timeline.forEach((event, index) => {
    const decision = event.decision;
    const meta = STATE_META[decision.state] ?? STATE_META.UNKNOWN;
    const stateRule = stateRuleOf(decision);
    const clock = formatISTTime(event.atSec) ?? `#${index + 1}`;
    const stale = isStaleDecision(decision);
    const row: TickRow = {
      seq: event.seq,
      clock,
      timeLabel: `${clock} IST`,
      state: decision.state,
      stateWord: meta.word,
      icon: meta.icon,
      tone: meta.tone,
      pMake: formatPercent(decision.pMake),
      pLow: formatPercent(decision.pLow),
      slack: formatSignedDuration(decision.slackSec),
      sigma: `±${formatCompactDuration(decision.sigmaSec)}`,
      changed: describeChange(prev, prevState, decision),
      stale,
    };

    const stateRuleId = stateRule?.ruleId ?? "";
    const extraKey = extraKeyOf(decision);
    const turningPoint =
      index === 0 ||
      decision.state !== prevState ||
      stateRuleId !== prevStateRuleId ||
      extraKey !== prevExtraKey;

    ticks.push({
      index,
      seq: event.seq,
      atSec: event.atSec,
      decision,
      row,
      headline: meta.headline,
      stateRule,
      highlights: decision.explain.filter((item) => !STANDARD_RULE_IDS.has(item.ruleId)),
      turningPoint,
    });

    prev = decision;
    prevState = decision.state;
    prevStateRuleId = stateRuleId;
    prevExtraKey = extraKey;
  });

  const final = ticks[ticks.length - 1];
  return {
    summary,
    scenario,
    ticks,
    final,
    turningPoints: ticks.filter((tick) => tick.turningPoint),
  };
}

/** 1-based position of a scenario among the presets, for "Scenario 1 of 5" labels. */
export function scenarioOrdinal(id: string): number {
  return SCENARIO_IDS.indexOf(id) + 1;
}
