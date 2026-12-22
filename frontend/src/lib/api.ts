import type {
  AddressSuggestResponse,
  Cluster,
  ConsolidatedStop,
  CostParams,
  DisruptionResponse,
  Hub,
  InterventionDecision,
  MlMetrics,
  MonteCarloResponse,
  OptimiseSummary,
  Order,
  OrderPrediction,
  RiderRoute,
  SensitivityResponse,
  ZonePenalty,
} from "./types";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  generate: (body: { seed: number; n_orders: number; n_riders: number; weather: string | null }) =>
    req<{
      run_id: string;
      seed: number;
      day_name: string;
      weather: string;
      hub: Hub;
      counts: { orders: number; riders: number; cod_pct: number; landmark_only_pct: number; societies: number };
      orders_preview: Order[];
      zone_penalties: Record<string, ZonePenalty>;
    }>("/api/pipeline/generate", { method: "POST", body: JSON.stringify(body) }),

  predict: () =>
    req<{
      summary: { orders_scored: number; avg_p_fail: number; high_risk_count: number; medium_risk_count: number; low_risk_count: number; poor_address_count: number };
      pincode_risk: { pincode: string; area: string; order_count: number; avg_p_fail: number; expected_failures: number }[];
      predictions: OrderPrediction[];
    }>("/api/pipeline/predict", { method: "POST" }),

  consolidate: () =>
    req<{
      stops: ConsolidatedStop[];
      clusters: Cluster[];
      summary: OptimiseSummary["consolidation"];
    }>("/api/pipeline/consolidate", { method: "POST" }),

  optimise: (body: {
    cost_params: CostParams;
    risk_threshold: number;
    use_rider_preferences: boolean;
    fairness_mode: boolean;
  }) =>
    req<{
      run_id: string;
      summary: OptimiseSummary;
      hub: Hub;
      routes: RiderRoute[];
      baseline_routes: RiderRoute[];
      stops: ConsolidatedStop[];
      clusters: Cluster[];
      zone_penalties: Record<string, ZonePenalty>;
      intervention_decisions: Record<string, InterventionDecision>;
    }>("/api/pipeline/optimise", { method: "POST", body: JSON.stringify(body) }),

  recalculate: (body: { cost_params: CostParams; risk_threshold: number }) =>
    req<{
      summary: OptimiseSummary;
      intervention_decisions: Record<string, InterventionDecision>;
    }>("/api/recalculate", { method: "POST", body: JSON.stringify(body) }),

  disruption: (body: { kind: "rider_absent" | "breakdown" | "order_surge" | "road_blockage"; count?: number; surge_orders?: number; blocked_pincode?: string }) =>
    req<DisruptionResponse>("/api/disruption", { method: "POST", body: JSON.stringify(body) }),

  mlMetrics: () => req<MlMetrics>("/api/ml/metrics"),

  suggestAddress: (order_id: string) =>
    req<AddressSuggestResponse>("/api/address/suggest", { method: "POST", body: JSON.stringify({ order_id }) }),

  monteCarlo: (body: { cost_params: CostParams; risk_threshold: number; n_days?: number; start_seed?: number }) =>
    req<MonteCarloResponse>("/api/simulate/montecarlo", { method: "POST", body: JSON.stringify(body) }),

  sensitivity: (body: { cost_params: CostParams; risk_threshold: number }) =>
    req<SensitivityResponse>("/api/simulate/sensitivity", { method: "POST", body: JSON.stringify(body) }),

  askCopilot: (question: string) =>
    req<{ intent: string; provider: string; answer: string; facts: Record<string, unknown> }>(
      "/api/copilot/ask",
      { method: "POST", body: JSON.stringify({ question }) }
    ),

  exportOndc: () => req<Record<string, unknown>>("/api/export/ondc"),
};
