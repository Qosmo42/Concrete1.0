// Static copy for the crawlable pages: FAQs, thresholds, the worked example,
// data-source licences, limitations and per-scenario narratives. Thresholds
// follow the pLow-based hysteretic bands (see docs/PLAN.md and /how-it-works).

import { getMockMeta } from "./api/mock";
import type { FaqEntry } from "./seo";
import type { HonestyRow } from "./types";

/** Picks honesty-table rows by a substring of their claim, preserving order. */
export function honestyRowsFor(needles: readonly string[]): HonestyRow[] {
  const rows = getMockMeta().honesty;
  return needles
    .map((needle) => rows.find((row) => row.claim.includes(needle)))
    .filter((row): row is HonestyRow => row !== undefined);
}

export const LANDING_HONESTY_NEEDLES = [
  "Winter delay prior, Mail/Express",
  "Delhi (VIDP) December fog",
  "Fog stretch",
  "Platform-change formula constants",
  "Probability you make it (pMake)",
  "Stale feed cap",
] as const;

export const SCENARIO_HONESTY_NEEDLES = [
  "Winter delay prior, Mail/Express",
  "Fog stretch",
  "Platform-change formula constants",
  "Live delay and platform",
  "Next services and catchability",
  "Stale feed cap",
] as const;

/* ---------- Landing FAQ (rendered visibly and mirrored as FAQPage JSON-LD) ---------- */

export const LANDING_FAQS: readonly FaqEntry[] = [
  {
    question: "What does Fog Mode actually do?",
    answer:
      "Enter both trains of a two-leg journey and the station where you change. Fog Mode combines delay and platform updates with a station-specific platform-change estimate, then reports the probability you make the connection, the 90% worst case, and the next trains you could still catch. The interactive demo replays five scripted scenarios tick by tick.",
  },
  {
    question: "Does Fog Mode predict that I will miss my train?",
    answer:
      "No. Fog Mode reports a probability you make it (pMake) and a 90% worst case (pLow = Φ(slack/σ − 1.28)) and uses wording like 'at risk' or 'likely', never 'you will miss it'. It is a decision aid, not a guarantee — always check station displays.",
  },
  {
    question: "What happens when the live feed goes stale?",
    answer:
      "A feed is stale once the newest live update is more than 10 minutes (600 seconds) old. While stale, arrival uncertainty widens and the state is constrained: stale feed data never raises AT_RISK — a raw AT_RISK is capped at WATCH (STALE_CAP_WATCH) — and an existing AT_RISK stays AT_RISK (STALE_HOLD_AT_RISK) until fresh evidence arrives. UNKNOWN is reserved for missing data, never for staleness alone. A timetable-infeasible plan, such as a last service already gone, may still escalate on timetable evidence.",
  },
  {
    question: "Does the winter delay prior change the probability?",
    answer:
      "No. The winter delay prior (pjay-in/indian-railways-delays, CC BY 4.0, 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled, upstream Kaggle MIT) is measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not). It shows how severe winter delays get by train class. The fog prior is wired: fogRisk stretches the platform-change walk and σ_walk and, at 0.30 or above, recommends booking one earlier service (Patna 07:00 = 0.336 → +8 min buffer + earlier service).",
  },
  {
    question: "When does Fog Mode raise AT_RISK, and when does it clear?",
    answer:
      "States use pLow-based hysteretic bands. AT_RISK is entered when pLow < 0.40 (about pMake < 0.848) and exits to WATCH only when pLow > 0.50 (about pMake > 0.900). WATCH is entered from SAFE when pLow < 0.50 and at least 0.40 (about pMake < 0.900) and returns to SAFE only when pLow > 0.60 (about pMake > 0.937). The 0.10 gap in pLow on each boundary is hysteresis: flapping is impossible in the band pLow between 0.40 and 0.50.",
  },
  {
    question: "Is the demo live data?",
    answer:
      "The public demo replays labelled synthetic fixtures through the same decision rules as the engine. Every decision carries a provenance badge — LIVE ●, REPLAY ◐ or SIMULATED ○ — and every source carries a measured, inferred or guessed basis with its age. Nothing in the demo pretends to be a live feed.",
  },
  {
    question: "Are platform numbers cached or guessed?",
    answer:
      "No. A platform chip is shown only when the feed reports a platform: (PF 12) for observed, (PF 12*) when tentative, and nothing when the platform is unknown. Platforms are never cached and never invented; always check station displays.",
  },
  {
    question: "Do I need an account, and is Fog Mode affiliated with Indian Railways?",
    answer:
      "No account and no sign-in: the demo is public and needs no personal details. Fog Mode is an independent project and is not affiliated with Indian Railways, IRCTC or NTES. NTES is not called, scraped or used in any fixture; the demo fixtures are synthetic or derived from openly licensed data.",
  },
];

/* ---------- /how-it-works FAQ (rendered visibly and mirrored as FAQPage JSON-LD) ---------- */

export const HOW_IT_WORKS_FAQS: readonly FaqEntry[] = [
  {
    question: "What is slack in Fog Mode?",
    answer:
      "Slack is the time to spare at the change: departure estimate minus expected arrival minus the platform-change walk, in seconds. The walk excludes the 120 s boarding buffer; the buffer is added only to next-service catchability and to the counterfactual reach-by time.",
  },
  {
    question: "How are pMake and the 90% worst case calculated?",
    answer:
      "pMake = Φ(slack/σ), where Φ is the standard normal CDF and σ = max(60 s, hypot(σ_arr, σ_walk, σ_dep)). The 90% worst case is pLow = Φ(slack/σ − 1.28), a one-sided 90% lower bound. There is no separate confidence figure.",
  },
  {
    question: "How do the state thresholds work?",
    answer:
      "SAFE to AT_RISK if pLow < 0.40; SAFE to WATCH if pLow < 0.50 and not below 0.40; WATCH to AT_RISK if pLow < 0.40; WATCH to SAFE if pLow > 0.60; AT_RISK to WATCH if pLow > 0.50 and otherwise it stays AT_RISK. The 0.10 hysteresis gap in pLow on each boundary makes flapping impossible in the band pLow between 0.40 and 0.50.",
  },
  {
    question: "How does staleness change the maths?",
    answer:
      "Stale means stalenessSec = now − observedAt > 600 s. Then σ_stale = min(360 s, hypot(60 s, 0.5 · stalenessSec)) replaces the arrival uncertainty. Stale data never raises AT_RISK (a raw AT_RISK is capped at WATCH) and never clears AT_RISK (held sticky), unless the timetable itself makes the plan infeasible.",
  },
  {
    question: "Is the winter delay prior an input to pMake or σ?",
    answer:
      "No. The winter delay prior (pjay-in/indian-railways-delays, CC BY 4.0, 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled, upstream Kaggle MIT) is measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not). It shows how severe winter delays get by train class. The fog prior is wired: fogRisk stretches the platform-change walk and σ_walk and, at 0.30 or above, recommends booking one earlier service (Patna 07:00 = 0.336 → +8 min buffer + earlier service).",
  },
];

/* ---------- Threshold table (rendered on /how-it-works) ---------- */

export interface ThresholdRow {
  from: string;
  to: string;
  condition: string;
  pMake?: string;
}

export const STATE_THRESHOLDS: readonly ThresholdRow[] = [
  { from: "SAFE", to: "AT_RISK", condition: "pLow < 0.40", pMake: "pMake < 0.848" },
  { from: "SAFE", to: "WATCH", condition: "pLow < 0.50 and pLow ≥ 0.40", pMake: "pMake < 0.900 and ≥ 0.848" },
  { from: "WATCH", to: "AT_RISK", condition: "pLow < 0.40", pMake: "pMake < 0.848" },
  { from: "WATCH", to: "SAFE", condition: "pLow > 0.60", pMake: "pMake > 0.937" },
  { from: "AT_RISK", to: "WATCH", condition: "pLow > 0.50", pMake: "pMake > 0.900" },
  { from: "AT_RISK", to: "AT_RISK", condition: "otherwise it stays AT_RISK", pMake: "pMake ≤ 0.900" },
  { from: "MISSED", to: "MISSED", condition: "now ≥ depEst and arrEst > depEst (any state)" },
  { from: "UNKNOWN", to: "UNKNOWN", condition: "missing or insufficient data only — never staleness alone" },
  { from: "any", to: "last-service reason", condition: "pMake < 0.55 adds the last-service reason (reason only)" },
];

/* ---------- Worked example (COPY-DECK §3, restated under the pLow bands) ---------- */

export interface WorkedFact {
  label: string;
  value: string;
  note: string;
}

export interface WorkedStep {
  ruleId: string;
  margin: string;
  sentence: string;
}

export const WORKED_EXAMPLE: {
  title: string;
  subtitle: string;
  facts: readonly WorkedFact[];
  steps: readonly WorkedStep[];
  footer: string;
  whatWouldChangeIt: readonly string[];
} = {
  title: "Worked example — 12952 → 12002 at NDLS",
  subtitle: "The same arithmetic the engine prints in the 'Why this alert' card, with every number from the engine.",
  facts: [
    { label: "Next departure", value: "21:38", note: "timetable (railgrid)" },
    { label: "Expected first-leg arrival", value: "21:24", note: "live, 6 min old (RailRadar)" },
    {
      label: "Platform change",
      value: "12 min",
      note: "estimated 12 min (NDLS: 16 platforms, 3 footbridges, step-free · inferred); platform 9* → 14",
    },
  ],
  steps: [
    {
      ruleId: "SLACK",
      margin: "+2 min (120 s)",
      sentence: "Slack = 21:38 − 21:24 − 12 min = +2 min (120 s) → positive slack; uncertainty is the risk driver.",
    },
    {
      ruleId: "SIGMA",
      margin: "130.5 s",
      sentence: "σ = max(60, hypot(σ_arr 95 s, σ_walk 80 s, σ_dep 40 s)) = 130.5 s; z = 120 / 130.5 = 0.92.",
    },
    {
      ruleId: "PMAKE",
      margin: "82.1%",
      sentence: "Probability you make it (pMake) = Φ(0.92) = 82.1% · 90% worst case (pLow) = Φ(0.92 − 1.28) = 35.9%.",
    },
    {
      ruleId: "AT_RISK_ENTER",
      margin: "pLow 35.9% < 0.40",
      sentence: "pLow 35.9% < 0.40 → AT_RISK entered from SAFE (AT_RISK exits to WATCH only when pLow > 0.50).",
    },
    {
      ruleId: "NEXT_SERVICE",
      margin: "12626 22:15 (PF 12)",
      sentence:
        "Next service 12626 22:15 (PF 12) · catchable (dep ≥ 21:24 + 12 min + 120 s = 21:38); alternative 12904 22:40 (PF 9*) · catchable.",
    },
    {
      ruleId: "COUNTERFACTUAL",
      margin: "reach-by 21:36",
      sentence: "If you're on platform 14 by 21:36, you make it. (reach-by = depEst 21:38 − 120 s)",
    },
  ],
  footer: "Probability you make it 82.1% · 90% worst case 35.9%. Platform 14 observed; platform 9* tentative. Leg-1 data 6 min old.",
  whatWouldChangeIt: [
    "If 12002 departs 4 min later (21:42): slack = +6 min (360 s) → pMake 99.7%, pLow 93.0% → clears the 0.50 AT_RISK exit and the 0.60 WATCH exit.",
    "If 12952 arrives 1 min later (21:25): slack = +1 min (60 s) → pMake 67.7%, pLow 20.6% → pLow is still below 0.50, so AT_RISK holds; the exit test is on pLow, not on pMake.",
  ],
};

/* ---------- /honesty: sources, licences, attribution ---------- */

export interface SourceLicenceRow {
  source: string;
  use: string;
  licence: string;
  attribution: string;
}

export const SOURCE_LICENCES: readonly SourceLicenceRow[] = [
  {
    source: "RailRadar (railradar.in)",
    use: "Primary live adapter at runtime: delay, platform and next-service candidates. Live calls only; no bulk snapshots in the repo.",
    licence: "Non-commercial; may show data in your own app; no resale, bulk redistribution or competing data service.",
    attribution: "“Data by RailRadar”",
  },
  {
    source: "Open-Meteo",
    use: "Hourly visibility and weather for the fog estimate.",
    licence: "CC BY 4.0 data; the free API tier is non-commercial, ≤ 10,000 calls/day.",
    attribution: "“Weather data by Open-Meteo.com”",
  },
  {
    source: "NOAA Aviation Weather Center (METAR, aviationweather.gov)",
    use: "Live fog cross-check (fltCat, visib); airport METAR is a proxy, not line-side visibility.",
    licence: "US Government public-domain data.",
    attribution: "Courtesy credit “NOAA/AWC”",
  },
  {
    source: "IEM ASOS (Iowa Environmental Mesonet)",
    use: "Historical hourly METARs behind the station × month × hour-band fog prior (Dec 2025 – Feb 2026).",
    licence: "Free archive, credited; the underlying METAR observations are US Government public domain.",
    attribution: "IEM ASOS hourly METARs",
  },
  {
    source: "Ogimet",
    use: "Historical METAR reference.",
    licence: "Free; keep the notice and link.",
    attribution: "(c) Ogimet — https://www.ogimet.com",
  },
  {
    source: "pjay-in/indian-railways-delays (Hugging Face)",
    use: "Winter delay prior (category × season p50 / p80 / p90; 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled). Measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not). It shows how severe winter delays get by train class.",
    licence: "CC BY 4.0; upstream Kaggle rxydenxd/indian-railways-delay-dataset, MIT.",
    attribution: "Cite pjay-in and the upstream Kaggle dataset",
  },
  {
    source: "railgrid-india (GitHub)",
    use: "Timetable, station master and next-service candidates (snapshot 15 Dec 2026).",
    licence: "Code MIT; data per source in data-sources.json (OSM-derived parts ODbL).",
    attribution: "railgrid-india contributors",
  },
  {
    source: "OpenStreetMap / Overpass",
    use: "Platform-geometry sanity check (platforms, footbridges, steps, lifts).",
    licence: "ODbL 1.0; derived databases are ODbL.",
    attribution: "© OpenStreetMap contributors",
  },
  {
    source: "NTES (enquiry.indianrail.gov.in)",
    use: "NOT used. No calls at build time, runtime or in tests; no scraping; no captures in the repo or fixtures.",
    licence: "Terms are red for a public repo (personal enquiry only, no copies stored elsewhere).",
    attribution: "—",
  },
  {
    source: "Fog Mode code and content",
    use: "This site, the decision engine and the synthetic demo fixtures.",
    licence: "MIT.",
    attribution: "Fog Mode contributors",
  },
];

/* ---------- /honesty: limitations ---------- */

export const LIMITATIONS: readonly string[] = [
  "Fog Mode is a decision aid, not a guarantee. Data can be late or missing; platforms change. Always check station displays.",
  "This public site build never calls a live feed: the demo replays synthetic SIMULATED ○ fixtures through the same decision rules as the engine.",
  "Fog constants are uncalibrated estimates. Visibility is not delay minutes: fogRisk only stretches the platform-change walk and σ_walk and can recommend booking one earlier service. The fog prior is wired into the decision (Patna 07:00 = 0.336 → +8 min buffer + earlier service).",
  "Fog priors come from airport METARs (an airport proxy, not line-side visibility), measured from Dec 2025 – Feb 2026 hourly METARs for four airports (Delhi/Lucknow/Patna/Amritsar).",
  "Platform-change formula constants are inferred from a 15-station fixture; platform counts are measured from Wikipedia infoboxes and corroborated with OSM refs. Platform counts P are measured; footbridge counts F, step-free flags and change minutes are inferred or configurable heuristics.",
  "The winter delay prior (pjay-in/indian-railways-delays, CC BY 4.0, 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled, upstream Kaggle MIT) is measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not). It shows how severe winter delays get by train class; it is a prior, not a prediction.",
  "Next-service candidates in the demo do not confirm running days. Multi-station alternates (KOTA, SWM, BPL, ET, NGP, FZR) carry platform counts only, with no walk estimate yet.",
  "The official 77.12% punctuality figure (2024-25 Year Book) could not be re-verified for this build — treat it as unverified.",
  "UNKNOWN is returned only when data is missing or insufficient, never for staleness alone. Stale data is capped at WATCH or held at AT_RISK, never silently treated as fresh.",
  "No accounts, no sign-in and no personal data. In offline demo mode the create-trip form still runs the API's 422 validation ({field, code}) and then stops with DEMO_MODE.",
  "Creating a real trip, live polling and cancellation need the Fog Mode API (NEXT_PUBLIC_API_BASE). Without it the client falls back to the embedded fixtures.",
];

export interface InvariantNote {
  invariant: string;
  detail: string;
}

export const INVARIANT_NOTES: readonly InvariantNote[] = [
  {
    invariant: "Stale feed data never raises AT_RISK",
    detail:
      "While the newest live update is more than 600 s old, a raw AT_RISK is capped at WATCH (STALE_CAP_WATCH). Exception: a timetable-infeasible plan — for example a last service already gone per timetable, independent of the feed — may still raise AT_RISK or MISSED while stale.",
  },
  {
    invariant: "AT_RISK clears only on fresh evidence",
    detail:
      "Once AT_RISK is set, stale updates hold it (STALE_HOLD_AT_RISK). It steps down to WATCH only when a fresh evaluation lifts pLow above 0.50; UNKNOWN is never produced from staleness alone.",
  },
  {
    invariant: "Screen colour is never the only signal",
    detail:
      "Every state ships with an icon and a word (✓ SAFE, ◐ WATCH, ▲ AT RISK, ✕ MISSED, ? UNKNOWN), and every source carries a measured / inferred / guessed basis chip and its age.",
  },
  {
    invariant: "Every number in this text comes from the engine",
    detail:
      "Wording is code-decided: each sentence is generated from engine outputs, the audit strip shows rule id → margin → sentence, and a number-check test asserts every numeric token in the rendered sentence equals an engine fact.",
  },
];

/* ---------- /scenarios/[id] narratives ---------- */

export interface ScenarioNarrative {
  route: string;
  headline: string;
  paragraphs: readonly string[];
}

export const SCENARIO_NARRATIVES: Readonly<Record<string, ScenarioNarrative>> = {
  "fog-morning-ndls": {
    route: "12952 → 12002 · change at NDLS (New Delhi)",
    headline:
      "A fog-stretched platform change at New Delhi and a first train that slips from on time to 45 minutes late: SAFE → WATCH → AT_RISK → MISSED.",
    paragraphs: [
      "12952 is scheduled into New Delhi at 06:10 and the connecting 12002 leaves NDLS for BPL at 06:50. This is the REPLAY ground-truth fixture: synthetic inputs stepped through the same engine rules, with a Delhi (VIDP) fog observation that stretches the platform-change walk and adds a fog buffer to it. At 06:00 the first train is on time and the connection is SAFE.",
      "At 06:02 the feed reports 12952 five minutes late; slack shrinks and the state enters WATCH. At 06:04 the delay reaches ten minutes, slack turns negative, and the state enters AT_RISK. Two more snapshots hold AT_RISK — first fresh, then with the feed ageing — and at 06:48 the delay has grown to 45 minutes while 12002 is still estimated to leave at 06:50.",
      "At 06:50 exactly, now ≥ depEst and arrEst > depEst, so the state becomes MISSED. The wording stays forward-looking, and the next services remain on screen: 12004 at 07:45 is the earliest catchable, followed by 12006 and 12008.",
    ],
  },
  "tight-change-howrah": {
    route: "12837 → 12840 · change at HWH (Howrah Jn)",
    headline:
      "A same-island change at Howrah becomes a cross-platform walk when 12840 flips from platform 1 to 3 — then flips back before departure.",
    paragraphs: [
      "12837 is due into Howrah Jn at 21:50 and 12840 leaves HWH for MCA at 21:58. At 21:45 both trains are on platform 1, so the change is a 3-minute same-island walk; with 12837 a minute late the connection opens in WATCH.",
      "At 21:46 the feed moves 12840 to platform 3. The walk rises to a 7-minute change, slack falls to zero, and the state enters AT_RISK. A fresh tick at 21:47 holds AT_RISK.",
      "At 21:49 the feed puts both trains back on platform 1 and 12837 back on time. The same-island walk returns, pLow rises above the 0.50 exit line, and AT_RISK steps down to WATCH. The scenario ends in WATCH, not MISSED, because the feed reversed the platform change before the train left. Next services are 12842 at 22:40 and 12844 at 23:25; neither carries a platform in this fixture, so no platform chip is shown.",
    ],
  },
  "last-train-home": {
    route: "12952 → 12002 · change at NDLS (New Delhi)",
    headline:
      "The last connection of the night crosses midnight at New Delhi: SAFE slips to AT_RISK, last-service escalation fires, and the 00:05 departure is missed.",
    paragraphs: [
      "12952 is due into New Delhi at 23:50 on 20 December; the connecting 12002 leaves NDLS for BPL at 00:05 on 21 December — the next day in IST. Both legs are on platform 7, so the change is a flat 3-minute same-platform walk, and with no later service in the timetable this is the last departure of the night.",
      "Snapshots run from 23:30 to 00:05 and every calculation stays in epoch seconds, so crossing midnight is a 15-minute gap, not a negative one. The connection is SAFE while 12952 is on time or six minutes late, then enters AT_RISK when the delay reaches ten minutes.",
      "From 23:45 the engine also attaches LAST_SERVICE_ESCALATION: no later service can be caught and pMake has fallen below the last-service threshold. AT_RISK holds as the delay grows to 20 minutes, and at 00:05 — the departure minute — the state becomes MISSED. Next services is empty; look for tomorrow's first train and check station displays.",
    ],
  },
  "stale-feed": {
    route: "12345 → 12347 · change at CNB (Kanpur Central)",
    headline:
      "The feed goes quiet at Kanpur Central: stale data caps a raw AT_RISK at WATCH, fresh evidence raises AT_RISK, and stale updates cannot clear it until a fresh update arrives.",
    paragraphs: [
      "12345 is due into Kanpur Central at 10:00 and 12347 leaves CNB for NDLS at 10:40; the station walk is 11 minutes. The trip is SAFE at 10:00. At 10:01 a fresh update puts 12345 24 minutes late, slack falls to five minutes, and the state enters WATCH.",
      "At 10:11 the newest live update is 11 minutes old — past the 10-minute freshness limit. Uncertainty widens with staleness and the raw state would be AT_RISK, but stale data never raises AT_RISK: STALE_CAP_WATCH caps it at WATCH. A fresh update at 10:12 confirms 12345 is 30 minutes late, and the state enters AT_RISK.",
      "At 10:23 and 10:24 a backlogged update claims 12345 is back on time, but the update is already 11 and 12 minutes old. STALE_HOLD_AT_RISK keeps AT_RISK: stale evidence cannot clear it. Fresh updates at 10:25 and 10:26 then step the state down AT_RISK → WATCH → SAFE — the two-step hysteretic exit.",
      "Next services 12349 (11:40), 12351 (12:30) and 12353 (13:20) are catchable throughout; the fixture reports no platforms for them, so no platform chips appear.",
    ],
  },
  "both-legs-late": {
    route: "12560 → 12562 · change at BSB (Varanasi)",
    headline:
      "Leg 1 runs 18 minutes late into Varanasi and pushes the connection to AT_RISK — then leg 2 is observed 12 minutes late too, and slack recovers in two steps back to SAFE.",
    paragraphs: [
      "12560 is due into Varanasi (BSB) at 18:00 and 12562 leaves for NDLS at 18:30; the change is an 11-minute walk between platform 4 and platform 9. Both legs are on time at 18:00, so the connection is SAFE.",
      "At 18:02 the feed reports 12560 18 minutes late. Expected arrival moves to 18:18 — one minute of slack against an 11-minute walk — and the state enters AT_RISK.",
      "At 18:04 the feed also observes 12562 running 12 minutes late. Expected departure moves to 18:42 and slack recovers to 13 minutes; because leg 2 is now observed rather than timetable-only, its departure uncertainty drops too. AT_RISK exits to WATCH — the hysteretic state machine needs a second step before SAFE.",
      "A fresh tick at 18:06 lifts the state from WATCH to SAFE. Next services 12564 at 19:20 and 12566 at 20:10 stay catchable; neither carries a platform in this fixture, so no platform chips appear.",
    ],
  },
};

export function getScenarioNarrative(id: string): ScenarioNarrative | undefined {
  return SCENARIO_NARRATIVES[id];
}
