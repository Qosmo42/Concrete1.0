// Mirrors backend/risk_engine/schemas/dashboard.py (schema 1.1.0).
// Percent fields end in _pct (1 = 1%); peer-risk features are decimals (0.25 = 25%).
// null means "unavailable" and must never be shown as 0.

export const SUPPORTED_SCHEMA = "1.1.0";

export type Num = number | null;
export type ModelKey = "garch_t" | "ewma" | "hist21" | "hs500";
export type VolKey = "garch_t" | "garch_insample" | "ewma" | "hist21";

export interface TestOut {
  name: string; null_hypothesis: string; statistic: number; df: number; p_value: number; significance: number; passed: boolean;
}
export interface Backtest {
  model: ModelKey; level: number; days: number; expected_breaches: number; breaches: number; breach_rate_pct: number;
  kupiec: TestOut; christoffersen: TestOut; conditional_coverage: TestOut; pass_both: boolean; interpretation: string;
}
export interface Comparison { qlike_gain_pct: number; dm_stat: number; dm_p: number; significant_5pct: boolean }
export interface Accuracy { mse: Record<string, number>; qlike: Record<string, number>; vs_ewma: Comparison; vs_hist21: Comparison }
export interface FullSample {
  omega: number; alpha: number; beta: number; mu: number; nu: Num; p_alpha: number; p_beta: number;
  persistence: number; half_life_days: Num; long_run_vol_ann_pct: Num; converged: boolean;
}
export interface MarginMetrics {
  start_pct: Num; end_pct: Num; peak_pct: Num; trough_pct: Num; peak_to_trough: Num; max_1d_increase: Num;
  max_5d_increase: Num; max_20d_increase: Num; max_5d_increase_date: string | null; sharp_increase_days: number | null;
  corr_margin5d_prior_return5d: Num;
}
export interface MarginEvent { start: string; peak_date: string; max_5d_increase: number; margin_at_peak_pct: number; days: number }
export interface BreachObs { date: string; model: ModelKey; level: number; return_pct: number; var_pct: number; excess_loss_pct: number }
export interface Series {
  dates: string[]; ret_pct: Num[]; vol_ann_pct: Record<VolKey, Num[]>; var99_pct: Record<ModelKey, Num[]>;
  var95_pct: Record<ModelKey, Num[]>; margin_pct: Record<ModelKey, Num[]>;
  breach_dates_99: Record<ModelKey, string[]>; breach_dates_95: Record<ModelKey, string[]>;
}
export interface StressInstrument {
  window: string; observations: number; first: string | null; last: string | null; oos_observations: number;
  cumulative_return_pct: Num; worst_day: string | null; worst_return_pct: Num; peak_vol_ann_pct: Record<string, Num>;
  breaches_99: Record<string, number | null>; margin_change_pct: Record<string, Num>; note: string;
}
export interface Instrument {
  name: string; ticker: string; full_sample: FullSample; jumps: { date: string; return_pct: number; price_ratio: number }[];
  series: Series; backtests: Backtest[]; accuracy: Accuracy; margin_metrics: Record<ModelKey, MarginMetrics>;
  margin_events: Record<ModelKey, MarginEvent[]>; material_breaches: BreachObs[]; stress: StressInstrument[];
}
export interface StressWindowDef { key: string; name: string; start: string; end: string; description: string }
export interface StressPeerObs {
  window: string; ticker: string; sector: string | null; observations: number; cumulative_return_pct: Num;
  worst_day: string | null; worst_return_pct: Num; max_drawdown_pct: Num;
}
export interface ModelSummary {
  model: ModelKey; level: number; avg_breach_rate_pct: number; pass_both: number; pass_kupiec: number;
  pass_christoffersen: number; instruments: number;
}
export interface MarginModule {
  oos_start: string; oos_end: string; instruments: Instrument[]; model_summary: ModelSummary[];
  avg_qlike_gain_vs_hist21_pct: number; avg_qlike_gain_vs_ewma_pct: number; stress_windows: StressWindowDef[];
  stress_peer_observations: StressPeerObs[]; margin_proxy_definition: string;
}
export interface ClusterOut {
  cluster: number; display_cluster: number; tier: number; tier_label: string; risk_score: number; stocks: number;
  return_avg: number; volatility_avg: number; sharpe_avg: number; sharpe_min: number; sharpe_max: number;
  max_drawdown_avg: number; ma_ratio_avg: number; description: string; members: string[];
}
export interface MemberOut {
  stock: string; sector: string | null; cluster: number; display_cluster: number; tier: number; mean_return: number;
  volatility: number; sharpe: number; max_drawdown: number; ma_ratio: number;
}
export interface PeerWindow {
  name: string; start: string; end: string; data_first: string; data_last: string; label: string;
  partial: boolean; excluded: { ticker: string; reason: string }[];
  clusters: ClusterOut[]; members: MemberOut[];
}
export interface DataVintage {
  vintage: "reference" | "current"; description: string; downloaded_at_utc: string | null;
  yfinance_version: string | null; last_price_date: string;
  corporate_action_breaks: { ticker: string; from_date: string; note: string }[];
}
export interface Matrix { from_window: string; to_window: string; states: number[]; counts: number[][] }
export interface WatchItem {
  stock: string; sector: string | null; reasons: string[]; tier_prev: number; tier: number; volatility_prev: number;
  volatility: number; max_drawdown: number; sharpe: number;
}
export interface Watchlist { from_window: string; to_window: string; items: WatchItem[] }
export interface SectorComparison {
  window: string; stocks_with_sector: number; stocks_without_sector: string[]; adjusted_rand_index: number;
  multi_member_sectors_spanning_2plus_clusters: number; multi_member_sectors: number;
  within_sector_vol_dispersion: number; within_cluster_vol_dispersion: number;
  avg_within_sector_correlation: Num; avg_within_cluster_correlation: Num;
  sectors: { sector: string; stocks: number; clusters_spanned: number; by_cluster: Record<string, number> }[];
}
export interface PeerModule {
  k: number; data_variant: string; universe: string[]; features: string[]; windows: PeerWindow[]; tier_rule: string;
  tier_labels: Record<string, string>; alignment_note: string; tier_migrations: Matrix[]; cluster_migrations: Matrix[];
  watchlist_rules: Record<string, string>; watchlists: Watchlist[]; sector_source: string; sector_comparison: SectorComparison[];
}
export interface Observation { key: string; title: string; statement: string; evidence: { label: string; value: string }[]; consideration: string }
export interface ReproductionRow {
  metric: string; description: string; published: number; reproduced: Num; difference: Num; tolerance: number; status: string;
}
export interface Dashboard {
  metadata: { title: string; schema_version: string; generated_at_utc: string; generator: string; disclaimer: string };
  reporting_period: { start: string; end: string; out_of_sample_days: number; full_sample_start: string; description: string };
  provenance: {
    sources: { name: string; url: string; commit: string; role: string; licence: string }[];
    data_source: string; data_downloaded_at_utc: string | null; yfinance_version: string | null;
    garch_tickers: Record<string, string>; kmeans_variant: string; kmeans_variant_note: string;
    kmeans_failed_downloads: string[]; reproduction: ReproductionRow[]; owner_decisions: string[];
    dashboard_data: DataVintage;
  };
  model_specs: { key: ModelKey; label: string; origin: "original" | "new"; distribution: string; formula: string; parameters: Record<string, string | number> }[];
  margin: MarginModule;
  peer: PeerModule;
  committee: { observations: Observation[]; rules: string[] };
  limitations: string[];
}

/** Light runtime guard: the JSON is validated by Pydantic at build time; this catches a stale or foreign file. */
export function assertDashboard(x: unknown): Dashboard {
  const d = x as Partial<Dashboard> | null;
  if (!d || typeof d !== "object") throw new Error("Dashboard data is not an object.");
  if (d.metadata?.schema_version !== SUPPORTED_SCHEMA)
    throw new Error(`Unsupported schema version ${String(d.metadata?.schema_version)} (expected ${SUPPORTED_SCHEMA}).`);
  for (const k of ["reporting_period", "provenance", "margin", "peer", "committee", "limitations"] as const)
    if (!(k in d)) throw new Error(`Dashboard data is missing "${k}".`);
  return d as Dashboard;
}
