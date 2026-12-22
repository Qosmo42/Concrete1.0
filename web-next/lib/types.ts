// Shared types for the Fog Mode web client. Shapes mirror the frozen API
// contract (docs/PLAN.md); fields marked optional are tolerated extensions.

export type RiskState = "SAFE" | "WATCH" | "AT_RISK" | "MISSED" | "UNKNOWN";
export type Basis = "measured" | "inferred" | "guessed";
export type ProvenanceLabel = "LIVE" | "REPLAY" | "SIMULATED";
export type BackendKind = "api" | "mock";
export type AlternativeStatus = "catchable" | "cant_make_it";

/* ---------- /api/meta and /api/demo ---------- */

export interface HonestyRow {
  claim: string;
  basis: Basis;
  source: string;
}

export interface PresetSummary {
  id: string;
  title: string;
  blurb: string;
}

export interface MetaResponse {
  region: string;
  fogSeason: string;
  presets: PresetSummary[];
  honesty: HonestyRow[];
}

export interface DemoPreset extends PresetSummary {
  tripId?: string;
  token?: string;
  /** Optional presentation hint (set by the embedded fixtures). */
  dataAgeHint?: string;
  /** Optional tag such as "Edge case" (set by the embedded fixtures). */
  tag?: string;
}

export interface DemoResponse {
  presets: DemoPreset[];
  honesty: HonestyRow[];
}

/* ---------- Decision JSON ---------- */

export interface DecisionParts {
  arrEst: number;
  depEst: number;
  walk: number;
  sigmaArr: number;
  sigmaWalk: number;
  sigmaDep: number;
  staleSec: number;
  fog: number;
}

export interface Reason {
  ruleId: string;
  text: string;
  severity?: string;
}

export interface ExplainItem {
  ruleId: string;
  margin: string | number;
  sentence: string;
}

/** The earliest service you could still catch, or null when there is none. */
export interface NextService {
  trainNo: string;
  dep: string | number;
  pMake: number;
  bufferMin: number;
  platform?: string;
  platformTentative?: boolean;
}

/** A later candidate shown in the Next services card (up to 3). */
export interface Alternative {
  trainNo: string;
  dep: string | number;
  pMake: number;
  status: AlternativeStatus;
  bufferMin: number;
  platform?: string;
  platformTentative?: boolean;
  name?: string;
}

export interface ProvenanceSource {
  name: string;
  /** ISO-8601 UTC timestamp string, epoch seconds, or null when unknown. */
  at: string | number | null;
  ageSec: number;
  basis: Basis;
}

export interface Provenance {
  label: ProvenanceLabel;
  sources: ProvenanceSource[];
}

export interface TripLeg {
  trainNo: string;
  name?: string;
  from: string;
  to: string;
  departureDate?: string;
  departureTime?: string;
  arrivalDate?: string;
  arrivalTime?: string;
  platform?: string;
  platformTentative?: boolean;
  delayMin?: number;
}

export interface WinterDelayPrior {
  category: string;
  p90Min: number;
  p50Min?: number;
  season?: string;
  source?: string;
}

export interface PlatformChangePrior {
  minutes: number;
  basis?: Basis;
  fromPlatform?: string;
  toPlatform?: string;
}

export interface FogPrior {
  risk?: number;
  label?: string;
}

export interface TripPriors {
  winterDelay?: WinterDelayPrior;
  platformChange?: PlatformChangePrior;
  fog?: FogPrior;
}

/** Optional trip metadata carried alongside a decision. */
export interface TripInfo {
  id?: string;
  title?: string;
  changeStation?: string;
  changeStationName?: string;
  changePlatform?: string | null;
  changePlatformTentative?: boolean;
  walkSec?: number;
  lastService?: boolean;
  legs?: TripLeg[];
  priors?: TripPriors;
}

export interface Decision {
  v: number;
  state: RiskState;
  pMake: number;
  pLow: number;
  slackSec: number;
  sigmaSec: number;
  parts: DecisionParts;
  reasons: Reason[];
  nextService: NextService | null;
  nextCheckAt: string | number;
  explain: ExplainItem[];
  provenance: Provenance;
  trip?: TripInfo;
  alternatives?: Alternative[];
  priors?: TripPriors;
}

/* ---------- API payloads ---------- */

export interface CreateTripLegInput {
  trainNo: string;
  from: string;
  to: string;
  departureDate: string;
  departureTime: string;
}

export interface CreateTripInput {
  legs: [CreateTripLegInput, CreateTripLegInput];
  changeStation: string;
  walkSec?: number;
  platform?: string;
}

export interface CreateTripResponse {
  id: string;
  token: string;
}

export interface TripResponse {
  trip?: TripInfo;
  decision: Decision;
}

export interface TimelineEvent {
  seq: number;
  atSec: number;
  decision: Decision;
}

export interface TimelineResponse {
  events: TimelineEvent[];
}

export interface ReplayResponse {
  id: string;
  scenario: string;
  label: string;
}

export interface ApiErrorBody {
  field?: string;
  code: string;
  message: string;
}

/* ---------- Client-side view models ---------- */

/** A trip opened in the UI, whether from the live API or embedded fixtures. */
export interface OpenedTrip {
  /** Unique id for this open (replay resets key off it). */
  uid: string;
  id: string;
  token: string;
  title: string;
  scenarioId: string;
  backend: BackendKind;
  /** True only for trips created through the form in this session. */
  createdLive: boolean;
  ticks: Decision[];
  /** Timeline event timestamps: epoch seconds or offset seconds; null if unknown. */
  tickAt: Array<number | null>;
  trip?: TripInfo | null;
  /** Shown when a live call failed and an embedded fixture was used instead. */
  note?: string;
}
