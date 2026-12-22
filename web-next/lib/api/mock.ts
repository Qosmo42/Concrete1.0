// Embedded mock layer for Fog Mode.
//
// Presets, trips and timelines are NOT hand-authored here: they are generated
// from the Python engine's canonical scenario replay by
// `scripts/gen_web_scenarios.py` (run from the repo root:
// `uv run python scripts/gen_web_scenarios.py`) into ./generated-scenarios.json.
//
// Each tick's `decision` in that file is the engine's Decision JSON verbatim
// (state, pMake, pLow, slackSec, sigmaSec, parts, reasons, explain, nextService,
// alternatives, nextCheckAt, provenance). `trip` is presentation metadata
// derived from the replay snapshot/decision, and `atSec` is the tick's
// wall-clock epoch seconds (the demo renders it in IST). Presentation strings
// (dataAgeHint, statePath) are derived from the same generated timeline.
//
// Do not edit numbers or states here — change the fixtures/engine and re-run
// the generator instead.

import type {
  CreateTripInput,
  Decision,
  DemoResponse,
  HonestyRow,
  MetaResponse,
  ProvenanceLabel,
  RiskState,
  TimelineEvent,
  TripInfo,
} from "../types";
import { ApiError } from "./errors";
import generated from "./generated-scenarios.json";

export interface MockScenario {
  id: string;
  title: string;
  blurb: string;
  dataAgeHint: string;
  tag?: string;
  timeline: TimelineEvent[];
}

interface GeneratedTick {
  seq: number;
  offsetSec: number;
  atSec: number;
  decision: Omit<Decision, "trip">;
  trip: TripInfo;
}

interface GeneratedPreset {
  id: string;
  title: string;
  blurb: string;
  label: ProvenanceLabel;
  dataAgeHint: string;
  statePath: RiskState[];
  states: RiskState[];
  expectedStates: RiskState[];
  timeline: GeneratedTick[];
}

interface GeneratedFile {
  _generated: Record<string, string>;
  presets: GeneratedPreset[];
}

const generatedData = generated as unknown as GeneratedFile;

function buildScenario(preset: GeneratedPreset): MockScenario {
  const timeline: TimelineEvent[] = preset.timeline.map((tick) => ({
    seq: tick.seq,
    atSec: tick.atSec,
    // `trip` travels alongside the engine Decision JSON in the generated file;
    // the web view models read it from `decision.trip`.
    decision: { ...tick.decision, trip: tick.trip },
  }));
  return {
    id: preset.id,
    title: preset.title,
    blurb: preset.blurb,
    dataAgeHint: preset.dataAgeHint,
    timeline,
  };
}

const scenarioCache = new Map<string, MockScenario>();

export function getMockScenario(id: string): MockScenario | undefined {
  const preset = generatedData.presets.find((candidate) => candidate.id === id);
  if (!preset) return undefined;
  let scenario = scenarioCache.get(id);
  if (!scenario) {
    scenario = buildScenario(preset);
    scenarioCache.set(id, scenario);
  }
  return scenario;
}

/* ---------- /api/meta and /api/demo fixtures ---------- */

const mockHonesty: HonestyRow[] = [
  {
    claim: "Winter delay prior, Mail/Express (MEX): p90 95 min",
    basis: "measured",
    source: "pjay-in/indian-railways-delays, Hugging Face (CC-BY-4.0); 28.5M stop rows, 3 sampled winter days",
  },
  {
    claim: "Winter delay prior, Superfast (SUF): p90 156 min",
    basis: "measured",
    source: "pjay-in/indian-railways-delays (CC-BY-4.0); sampled winter days, not a live forecast",
  },
  {
    claim: "Delhi (VIDP) December fog: 33.7% of hours under 1 km",
    basis: "measured",
    source: "IEM ASOS METARs, Dec 2025; airport proxy for NDLS",
  },
  {
    claim: "Fog stretch: +50% platform-change time at full fog risk",
    basis: "guessed",
    source: "Uncalibrated heuristic; fog sigmoid constants not fitted",
  },
  {
    claim: "NDLS: 16 platforms, 3 footbridges, step-free",
    basis: "measured",
    source: "Wikipedia infoboxes; OSM refs corroborate",
  },
  {
    claim: "Platform-change formula constants (4 + 0.40·d·D + V)",
    basis: "inferred",
    source: "Calibrated heuristic over the 15-station fixture; TDL = 10 min",
  },
  {
    claim: "Live delay and platform for the first train",
    basis: "measured",
    source: "RailRadar live API (credited, crowdsourced GPS) — embedded fixtures in this demo",
  },
  {
    claim: "Timetable departure of the second train",
    basis: "measured",
    source: "railgrid-india snapshot, 15 Dec 2026 (MIT)",
  },
  {
    claim: "Probability you make it (pMake) and 90% worst case (pLow)",
    basis: "inferred",
    source: "Fog Mode risk engine: Φ(slack/σ), Φ(slack/σ − 1.28); σ = max(60, hypot(σarr, σwalk, σdep))",
  },
  {
    claim: "Stale feed cap: stale data never raises AT_RISK; AT_RISK clears only on fresh evidence",
    basis: "inferred",
    source: "State-machine rule; demonstrated in the Stale feed preset (stale cap and stale hold)",
  },
  {
    claim: "Next services and catchability",
    basis: "inferred",
    source: "Timetable + the same engine; running days not confirmed in this demo",
  },
  {
    claim: "Fog right now: visibility and dew-point depression",
    basis: "inferred",
    source: "Open-Meteo hourly visibility (CC-BY-4.0) + METAR fltCat",
  },
];

export function getMockMeta(): MetaResponse {
  return {
    region: "ap-south-1",
    fogSeason: "Dec 1 – Feb 28",
    presets: generatedData.presets.map((preset) => ({
      id: preset.id,
      title: preset.title,
      blurb: preset.blurb,
    })),
    honesty: mockHonesty,
  };
}

export function getMockDemo(): DemoResponse {
  return {
    presets: generatedData.presets.map((preset) => ({
      id: preset.id,
      title: preset.title,
      blurb: preset.blurb,
      dataAgeHint: preset.dataAgeHint,
    })),
    honesty: mockHonesty,
  };
}

/* ---------- trip creation in demo mode: validates (422), then declines ---------- */

/* ---------- time (inputs are IST wall-clock, stored as epoch) ---------- */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function parseIst(date: string, time: string): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dm || !tm) return null;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  if (hour > 23 || minute > 59) return null;
  const utc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }
  return utc - IST_OFFSET_MS;
}

function createValidationError(field: string | undefined, code: string, message: string): ApiError {
  return new ApiError(422, { ...(field ? { field } : {}), code, message });
}

/**
 * Runs the same 422 validation the API performs, then refuses creation with
 * DEMO_MODE: the offline demo ships presets only.
 */
export function createMockTrip(input: CreateTripInput): never {
  const legs = Array.isArray(input?.legs) ? input.legs : [];
  if (legs.length !== 2) {
    throw createValidationError("legs", "TWO_LEGS_REQUIRED", "A Fog Mode trip needs exactly two legs.");
  }
  const [leg1, leg2] = legs;
  const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

  const train1 = clean(leg1.trainNo);
  const train2 = clean(leg2.trainNo);
  const from = clean(leg1.from);
  const change = clean(input.changeStation);
  const to = clean(leg2.to);

  if (!train1) {
    throw createValidationError("legs[0].trainNo", "MISSING_TRAIN", "Enter the first train number or name, e.g. 12952.");
  }
  if (!train2) {
    throw createValidationError("legs[1].trainNo", "MISSING_TRAIN", "Enter the second train number or name, e.g. 12002.");
  }
  if (same(train1, train2)) {
    throw createValidationError("legs[1].trainNo", "SAME_TRAIN", "Both legs are the same train. Enter the connecting train.");
  }
  if (!from) {
    throw createValidationError("legs[0].from", "MISSING_STATION", "Enter the station where you board the first train, e.g. FZR.");
  }
  if (!change) {
    throw createValidationError("changeStation", "MISSING_STATION", "Enter the station where you change trains, e.g. NDLS.");
  }
  if (!to) {
    throw createValidationError("legs[1].to", "MISSING_STATION", "Enter your destination station, e.g. BPL.");
  }
  if (same(from, change)) {
    throw createValidationError("changeStation", "SAME_STATION", "Origin and change station can't be the same station.");
  }
  if (same(change, to)) {
    throw createValidationError("legs[1].to", "SAME_STATION", "Change and destination can't be the same station.");
  }

  const date1 = clean(leg1.departureDate);
  const time1 = clean(leg1.departureTime);
  const date2 = clean(leg2.departureDate);
  const time2 = clean(leg2.departureTime);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date1) || parseIst(date1, "00:00") == null) {
    throw createValidationError("legs[0].departureDate", "INVALID_DATE", "Enter the first train's date as YYYY-MM-DD.");
  }
  if (!/^\d{2}:\d{2}$/.test(time1) || parseIst(date1, time1) == null) {
    throw createValidationError("legs[0].departureTime", "INVALID_TIME", "Enter the first train's departure time as HH:MM (24-hour).");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date2) || parseIst(date2, "00:00") == null) {
    throw createValidationError("legs[1].departureDate", "INVALID_DATE", "Enter the second train's date as YYYY-MM-DD.");
  }
  if (!/^\d{2}:\d{2}$/.test(time2) || parseIst(date2, time2) == null) {
    throw createValidationError("legs[1].departureTime", "INVALID_TIME", "Enter the second train's departure time as HH:MM (24-hour).");
  }

  const nowIst = new Date(Date.now() + IST_OFFSET_MS);
  const todayUtc = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate());
  const day1Utc = parseIst(date1, "00:00")! + IST_OFFSET_MS;
  const day2Utc = parseIst(date2, "00:00")! + IST_OFFSET_MS;
  if (day1Utc < todayUtc) {
    throw createValidationError("legs[0].departureDate", "PAST_DATE", "That date is in the past. Check the date on your ticket.");
  }
  if (day2Utc < todayUtc) {
    throw createValidationError("legs[1].departureDate", "PAST_DATE", "That date is in the past. Check the date on your ticket.");
  }

  const dep1 = parseIst(date1, time1)!;
  const dep2 = parseIst(date2, time2)!;
  if (dep2 <= dep1) {
    throw createValidationError(
      "legs[1].departureTime",
      "LEG2_BEFORE_LEG1",
      "Leg 2 departs before leg 1. Swap the legs or check the dates and times."
    );
  }

  throw new ApiError(503, {
    code: "DEMO_MODE",
    message: "Demo mode — presets only. Connect the Fog Mode API to create a live trip.",
  });
}
