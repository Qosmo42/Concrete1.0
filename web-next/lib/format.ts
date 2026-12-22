import type {
  Alternative,
  Basis,
  Decision,
  OpenedTrip,
  ProvenanceLabel,
  RiskState,
  TripInfo,
  TripLeg,
} from "./types";

export const IST_TIME_ZONE = "Asia/Kolkata";
/**
 * Live data older than this is stale: stale feed data never raises AT_RISK
 * (capped at WATCH) and never clears an AT_RISK that was already set.
 */
export const STALE_AFTER_SEC = 600;
/** Boarding buffer used by the counterfactual close. */
export const BOARDING_BUFFER_SEC = 120;

/* ---------- State presentation (icon + text, never colour alone) ---------- */

export interface StateMeta {
  word: string;
  icon: string;
  headline: string;
  hint: string;
  tone: string;
}

export const STATE_META: Record<RiskState, StateMeta> = {
  SAFE: {
    word: "SAFE",
    icon: "✓",
    headline: "You're on track",
    hint: "Calm, factual · about your connection, not a guarantee.",
    tone: "safe",
  },
  WATCH: {
    word: "WATCH",
    icon: "◐",
    headline: "Tight, but doable",
    hint: "Keeping an eye on it; no alert unless the state changes.",
    tone: "watch",
  },
  AT_RISK: {
    word: "AT RISK",
    icon: "▲",
    headline: "Connection at risk",
    hint: "Likely too tight unless your first train catches up.",
    tone: "at-risk",
  },
  MISSED: {
    word: "MISSED",
    icon: "✕",
    headline: "You likely missed this one",
    hint: "Take the next service — this is not a certainty from noisy data.",
    tone: "missed",
  },
  UNKNOWN: {
    word: "UNKNOWN",
    icon: "?",
    headline: "We don't know yet",
    hint: "Evidence is missing. Platforms can change.",
    tone: "unknown",
  },
};

export const LABEL_META: Record<ProvenanceLabel, { word: ProvenanceLabel; icon: string; title: string }> = {
  LIVE: { word: "LIVE", icon: "●", title: "Live feed from the Fog Mode API" },
  REPLAY: { word: "REPLAY", icon: "◐", title: "Same engine, recorded data" },
  SIMULATED: { word: "SIMULATED", icon: "○", title: "Same engine, synthetic demo data — not live" },
};

export const BASIS_LABEL: Record<Basis, string> = {
  measured: "measured",
  inferred: "inferred",
  guessed: "guessed",
};

export const BASIS_HINT: Record<Basis, string> = {
  measured: "Directly observed or measured data.",
  inferred: "Estimated with a model or a heuristic.",
  guessed: "Uncalibrated assumption — treat as a placeholder.",
};

export function isRiskState(value: unknown): value is RiskState {
  return value === "SAFE" || value === "WATCH" || value === "AT_RISK" || value === "MISSED" || value === "UNKNOWN";
}

export function isProvenanceLabel(value: unknown): value is ProvenanceLabel {
  return value === "LIVE" || value === "REPLAY" || value === "SIMULATED";
}

/* ---------- Time (stored UTC / epoch, rendered IST) ---------- */

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const shortDateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** Accepts epoch seconds, epoch milliseconds or an ISO string; returns epoch ms or null. */
export function toMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value >= 1e12) return value; // epoch ms
    if (value >= 1e9) return value * 1000; // epoch seconds
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return toMs(Number(trimmed));
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export function formatISTTime(value: unknown): string | null {
  const ms = toMs(value);
  return ms == null ? null : timeFmt.format(new Date(ms));
}

export function formatISTDate(value: unknown): string | null {
  const ms = toMs(value);
  return ms == null ? null : dateFmt.format(new Date(ms));
}

export function formatISTShortDate(value: unknown): string | null {
  const ms = toMs(value);
  return ms == null ? null : shortDateFmt.format(new Date(ms));
}

/** Clock label for a timeline tick. Falls back to a relative offset for non-epoch values. */
export function tickLabel(at: number | null | undefined, index: number): string {
  if (at == null || !Number.isFinite(at)) return `#${index + 1}`;
  const clock = formatISTTime(at);
  if (clock) return clock;
  return `+${Math.round(Math.abs(at) / 60)}m`;
}

/* ---------- Numbers and durations ---------- */

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Formats a probability in 0..1 as a one-decimal percentage, e.g. 0.848 -> "84.8%". */
export function formatPercent(p: number): string {
  return `${(clamp01(p) * 100).toFixed(1)}%`;
}

export function formatSignedProbability(p: number): string {
  return `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}`;
}

export function formatZ(z: number): string {
  if (!Number.isFinite(z)) return "0.00";
  return `${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(2)}`;
}

/** "7 min 20 s" (keeps the "0 s" part once minutes are present). */
export function formatDuration(totalSec: number): string {
  const abs = Math.round(Math.abs(totalSec));
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  if (m === 0) return `${s} s`;
  return `${m} min ${s} s`;
}

export function formatCompactDuration(totalSec: number): string {
  const abs = Math.round(Math.abs(totalSec));
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  if (m === 0) return `${s} s`;
  if (s === 0) return `${m} min`;
  return `${m} min ${s} s`;
}

export function formatSignedDuration(totalSec: number): string {
  const rounded = Math.round(totalSec);
  if (rounded === 0) return "0 s";
  return `${rounded < 0 ? "−" : "+"}${formatDuration(rounded)}`;
}

/** "15 min 0 s of slack" or "3 min 0 s short of slack". */
export function formatSlack(totalSec: number): string {
  if (totalSec < 0) return `${formatDuration(totalSec)} short of slack`;
  return `${formatDuration(totalSec)} of slack`;
}

/** "47 more minutes" / "21 min 40 s more" / "40 more seconds" (used after "You needed ..."). */
export function formatShortfall(totalSec: number): string {
  const abs = Math.round(Math.max(0, totalSec));
  if (abs < 60) return `${abs} more seconds`;
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  if (s === 0) return `${m} more minutes`;
  return `${m} min ${s} s more`;
}

export function formatDeltaSeconds(totalSec: number): string {
  const abs = Math.round(Math.abs(totalSec));
  if (abs < 60) return `${abs} s`;
  return `${Math.round(abs / 60)} min`;
}

/** "16 min" / "1 h 16 min" for delay values in minutes. */
export function formatDelayWords(minutes: number): string {
  const abs = Math.round(Math.abs(minutes));
  if (abs < 60) return `${abs} min`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatAge(ageSec: number): string {
  if (!Number.isFinite(ageSec)) return "age unknown";
  const sec = Math.max(0, Math.round(ageSec));
  if (sec < 45) return "just now";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)} h ago`;
  return `${Math.round(sec / 86400)} d ago`;
}

/* ---------- Decision helpers ---------- */

export function isStaleDecision(decision: Decision): boolean {
  const stale = decision.parts?.staleSec;
  return typeof stale === "number" && stale > STALE_AFTER_SEC;
}

/** Age of the freshest provenance source (drives "Latest update X min ago"). */
export function latestUpdateAgeSec(decision: Decision): number {
  const ages = (decision.provenance?.sources ?? [])
    .map((source) => source.ageSec)
    .filter((age) => typeof age === "number" && Number.isFinite(age));
  if (ages.length === 0) return decision.parts?.staleSec ?? 0;
  return Math.min(...ages);
}

/**
 * Decision time for sources: source.at is when the source was observed;
 * we prefer the explicit ageSec because the fixture snapshots are historical.
 */

export interface PlatformChipModel {
  /** "(PF 12)" or "(PF 12*)" when tentative. */
  label: string;
  platform: string;
  tentative: boolean;
}

/**
 * Platform chips are rendered from `platform` (+ `platformTentative`) only:
 * nothing is rendered when the platform is absent, so the UI never implies a
 * cached or guessed platform.
 */
export function platformChipInfo(
  platform: string | number | null | undefined,
  tentative?: boolean
): PlatformChipModel | null {
  if (platform == null) return null;
  const value = String(platform).trim().replace(/\*+$/, "");
  if (value === "") return null;
  const isTentative = Boolean(tentative);
  return {
    label: isTentative ? `(PF ${value}*)` : `(PF ${value})`,
    platform: value,
    tentative: isTentative,
  };
}

export function tripPlatformChip(trip?: TripInfo | null): PlatformChipModel | null {
  if (!trip) return null;
  const leg2 = getLegs(trip)[1];
  const platform = trip.changePlatform ?? leg2?.platform ?? null;
  const tentative = trip.changePlatformTentative ?? leg2?.platformTentative ?? false;
  return platformChipInfo(platform, tentative);
}

export interface NextServiceItem extends Alternative {
  earliestCatchable?: boolean;
}

/**
 * Up to 3 later services from `alternatives` (canonical). Only when
 * `alternatives` is missing/empty does the card fall back to `nextService`.
 */
export function getNextServices(decision: Decision): NextServiceItem[] {
  const alternatives = Array.isArray(decision.alternatives) ? decision.alternatives : [];
  let items: Alternative[];
  if (alternatives.length > 0) {
    items = alternatives.slice(0, 3);
  } else if (decision.nextService) {
    const service = decision.nextService;
    items = [
      {
        trainNo: service.trainNo,
        dep: service.dep,
        pMake: service.pMake,
        status: "catchable",
        bufferMin: service.bufferMin,
        ...(service.platform != null ? { platform: service.platform } : {}),
        ...(service.platformTentative != null ? { platformTentative: service.platformTentative } : {}),
      },
    ];
  } else {
    return [];
  }

  let marked = false;
  return items.map((item) => {
    if (!marked && item.status === "catchable") {
      marked = true;
      return { ...item, earliestCatchable: true };
    }
    return item;
  });
}

export function getTripInfo(decision: Decision, opened?: OpenedTrip | null): TripInfo | undefined {
  return decision.trip ?? opened?.trip ?? undefined;
}

export interface PriorChips {
  winterDelay?: string;
  platformChange?: string;
  winterDelayHint?: string;
  platformChangeHint?: string;
}

/** Stat chips are shown only when the decision/trip actually carries the prior. */
export function getPriorChips(decision: Decision, trip?: TripInfo | null): PriorChips {
  const winter = decision.priors?.winterDelay ?? trip?.priors?.winterDelay;
  const platform = decision.priors?.platformChange ?? trip?.priors?.platformChange;
  const chips: PriorChips = {};
  if (winter && Number.isFinite(winter.p90Min) && winter.category) {
    chips.winterDelay = `Winter delay prior: p90 ${Math.round(winter.p90Min)} min (${winter.category})`;
    chips.winterDelayHint = [
      winter.season ? `${winter.season} season` : null,
      winter.source ?? "pjay-in/indian-railways-delays (CC-BY-4.0)",
      "basis: inferred",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (platform && Number.isFinite(platform.minutes)) {
    const basis = platform.basis ?? "inferred";
    chips.platformChange = `Platform change: ~${Math.round(platform.minutes)} min (${basis})`;
    chips.platformChangeHint = [
      "Station platform-change model",
      platform.fromPlatform && platform.toPlatform ? `PF ${platform.fromPlatform} → ${platform.toPlatform}` : null,
      `basis: ${basis}`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return chips;
}

/* ---------- Counterfactual close ---------- */

export interface Counterfactual {
  tone: "condition" | "needed";
  headline: string;
  detail?: string;
}

/**
 * "If you reach platform 5 by 06:18, you make it." / "You needed 47 more minutes."
 * Latest platform arrival = departure - 2 min boarding buffer; projected platform
 * arrival = expected arrival + platform walk.
 */
export function deriveCounterfactual(decision: Decision, fallbackTrip?: TripInfo | null): Counterfactual | null {
  const { state } = decision;
  if (state !== "WATCH" && state !== "AT_RISK" && state !== "MISSED") return null;

  const info = decision.trip ?? fallbackTrip ?? undefined;
  const legs = info?.legs ?? [];
  const leg2 = legs[1];
  const platform = String(info?.changePlatform ?? leg2?.platform ?? "").replace(/\*+$/, "").trim();
  const leg2No = leg2?.trainNo;
  const neededAt = platform ? `platform ${platform}` : "the platform";

  const depMs = toMs(decision.parts?.depEst);
  const arrMs = toMs(decision.parts?.arrEst);
  const walkSec = typeof decision.parts?.walk === "number" ? decision.parts.walk : (info?.walkSec ?? 0);
  const slackSec = Number.isFinite(decision.slackSec) ? decision.slackSec : 0;

  if (depMs != null && arrMs != null) {
    // Reach-by time = depEst - 120 s boarding buffer; walk itself excludes the buffer.
    const latestMs = depMs - BOARDING_BUFFER_SEC * 1000;
    const projectedMs = arrMs + walkSec * 1000;
    const shortfallSec = (projectedMs - latestMs) / 1000;
    const depText = formatISTTime(depMs);
    const latestText = formatISTTime(latestMs);
    const projectedText = formatISTTime(projectedMs);

    if (state === "MISSED") {
      const needed = Math.max(0, Math.round(shortfallSec > 0 ? shortfallSec : -slackSec));
      let detail: string | undefined;
      if (depText && latestText) {
        if (platform) {
          detail = `${leg2No ? `Train ${leg2No}` : "It"} left at ${depText}; you'd have needed ${neededAt} by ${latestText}.`;
        } else {
          detail = `${leg2No ? `Train ${leg2No}` : "It"} left at ${depText}; you'd have needed to reach the platform by ${latestText}.`;
        }
      }
      return { tone: "needed", headline: `You needed ${formatShortfall(needed)}.`, detail };
    }

    if (depText && latestText && projectedText) {
      const delta = formatDeltaSeconds(shortfallSec);
      const detail =
        shortfallSec > 0
          ? `Projected at ${projectedText} — ${delta} after that target.`
          : `Projected at ${projectedText} — ${delta} to spare.`;
      return {
        tone: "condition",
        headline: platform
          ? `If you're on platform ${platform} by ${latestText}, you make it.`
          : `If you reach the platform by ${latestText}, you make it.`,
        detail,
      };
    }
  }

  // No absolute clock times in the decision: fall back to slack-only wording.
  const shortfall = BOARDING_BUFFER_SEC - slackSec;
  if (state === "MISSED") {
    const needed = Math.max(0, Math.round(shortfall > 0 ? shortfall : -slackSec));
    return { tone: "needed", headline: `You needed ${formatShortfall(needed)}.` };
  }
  if (shortfall > 0) {
    return {
      tone: "condition",
      headline: `If your first train makes up ${formatCompactDuration(shortfall)}, you make it.`,
    };
  }
  return {
    tone: "condition",
    headline: `If your first train holds its time, you make it with ${formatCompactDuration(-shortfall)} to spare.`,
  };
}

/* ---------- Trip / route helpers ---------- */

export function getLegs(trip?: TripInfo | null): TripLeg[] {
  return trip?.legs ?? [];
}

export function routeTitle(trip?: TripInfo | null, fallback?: string): string {
  const legs = getLegs(trip);
  if (legs.length >= 2 && legs[0].trainNo && legs[1].trainNo) {
    return `${legs[0].trainNo} → ${legs[1].trainNo}`;
  }
  return fallback ?? trip?.title ?? "Your trip";
}

export function routeSubtitle(trip?: TripInfo | null): string | null {
  const legs = getLegs(trip);
  if (legs.length < 2) return null;
  const first = legs[0];
  const second = legs[1];
  const firstLabel = [first.trainNo, first.name].filter(Boolean).join(" ");
  const secondLabel = [second.trainNo, second.name].filter(Boolean).join(" ");
  return `${firstLabel} → ${secondLabel}`;
}

export function changeStationLabel(trip?: TripInfo | null): string | null {
  if (!trip) return null;
  const code = trip.changeStation;
  const name = trip.changeStationName;
  if (code && name) return `${name} (${code})`;
  return name ?? code ?? null;
}

export function tripDateLabel(trip?: TripInfo | null): string | null {
  const legs = getLegs(trip);
  const leg2 = legs[1];
  const leg1 = legs[0];
  // Prefer the connecting train's date: that is the day of the change itself.
  const iso = leg2?.departureDate ?? leg1?.departureDate ?? leg2?.arrivalDate ?? null;
  if (!iso) return null;
  return formatISTShortDate(`${iso}T00:00:00+05:30`) ?? iso;
}

export function openedTripLabel(opened: OpenedTrip): ProvenanceLabel {
  const last = opened.ticks[opened.ticks.length - 1];
  return last?.provenance?.label ?? "SIMULATED";
}
