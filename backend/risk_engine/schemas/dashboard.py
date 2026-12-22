"""Versioned schema of ``frontend/public/data/risk_dashboard.json``.

Conventions:
* Percent values carry a ``_pct`` suffix (1.0 = 1%). Fractions carry no suffix
  (0.25 = 25%). Peer-risk features are annualised decimals, as in the original.
* Missing or unavailable values are ``null``, never 0.
* Dates are ISO ``YYYY-MM-DD`` strings and refer to the day a value applies to.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

SCHEMA_VERSION = "1.1.0"

Num = float | None


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --------------------------------------------------------------------------- shared
class SourceRepo(Strict):
    name: str
    url: str
    commit: str
    role: str
    licence: str


class ReproductionRow(Strict):
    metric: str
    description: str
    published: float
    reproduced: float | None
    difference: float | None
    tolerance: float
    status: str


class CorporateActionBreak(Strict):
    ticker: str
    from_date: str
    note: str


class DataVintage(Strict):
    """NEW in 1.1.0: which price snapshot the dashboard was built from."""
    vintage: Literal["reference", "current"]
    description: str
    downloaded_at_utc: str | None
    yfinance_version: str | None
    last_price_date: str
    corporate_action_breaks: list[CorporateActionBreak]


class Provenance(Strict):
    sources: list[SourceRepo]
    data_source: str
    data_downloaded_at_utc: str | None
    yfinance_version: str | None
    garch_tickers: dict[str, str]
    kmeans_variant: str
    kmeans_variant_note: str
    kmeans_failed_downloads: list[str]
    reproduction: list[ReproductionRow]
    owner_decisions: list[str]
    dashboard_data: DataVintage


class Metadata(Strict):
    title: str
    schema_version: Literal["1.1.0"] = SCHEMA_VERSION
    generated_at_utc: str
    generator: str
    disclaimer: str


class ReportingPeriod(Strict):
    start: str
    end: str
    out_of_sample_days: int
    full_sample_start: str
    description: str


class ModelSpec(Strict):
    key: str
    label: str
    origin: Literal["original", "new"]
    distribution: str
    formula: str
    parameters: dict[str, float | int | str]


# --------------------------------------------------------------------------- module A
class TestOut(Strict):
    name: str
    null_hypothesis: str
    statistic: float
    df: int
    p_value: float
    significance: float
    passed: bool


class Backtest(Strict):
    model: str
    level: float
    days: int
    expected_breaches: float
    breaches: int
    breach_rate_pct: float
    kupiec: TestOut
    christoffersen: TestOut
    conditional_coverage: TestOut
    pass_both: bool
    interpretation: str


class Comparison(Strict):
    qlike_gain_pct: float
    dm_stat: float
    dm_p: float
    significant_5pct: bool


class Accuracy(Strict):
    mse: dict[str, float]
    qlike: dict[str, float]
    vs_ewma: Comparison
    vs_hist21: Comparison


class FullSample(Strict):
    omega: float
    alpha: float
    beta: float
    mu: float
    nu: Num
    p_alpha: float
    p_beta: float
    persistence: float
    half_life_days: Num
    long_run_vol_ann_pct: Num
    converged: bool


class Jump(Strict):
    date: str
    return_pct: float
    price_ratio: float


class MarginMetrics(Strict):
    start_pct: Num
    end_pct: Num
    peak_pct: Num
    trough_pct: Num
    peak_to_trough: Num
    max_1d_increase: Num
    max_5d_increase: Num
    max_20d_increase: Num
    max_5d_increase_date: str | None
    sharp_increase_days: int | None
    corr_margin5d_prior_return5d: Num


class MarginEvent(Strict):
    start: str
    peak_date: str
    max_5d_increase: float
    margin_at_peak_pct: float
    days: int


class BreachObs(Strict):
    date: str
    model: str
    level: float
    return_pct: float
    var_pct: float
    excess_loss_pct: float = Field(description="loss beyond VaR, % of position")


class Series(Strict):
    dates: list[str]
    ret_pct: list[Num]
    vol_ann_pct: dict[str, list[Num]]
    var99_pct: dict[str, list[Num]]
    var95_pct: dict[str, list[Num]]
    margin_pct: dict[str, list[Num]]
    breach_dates_99: dict[str, list[str]]
    breach_dates_95: dict[str, list[str]]


class StressInstrument(Strict):
    window: str
    observations: int
    first: str | None
    last: str | None
    oos_observations: int
    cumulative_return_pct: Num
    worst_day: str | None
    worst_return_pct: Num
    peak_vol_ann_pct: dict[str, Num]
    breaches_99: dict[str, int | None]
    margin_change_pct: dict[str, Num]
    note: str


class Instrument(Strict):
    name: str
    ticker: str
    full_sample: FullSample
    jumps: list[Jump]
    series: Series
    backtests: list[Backtest]
    accuracy: Accuracy
    margin_metrics: dict[str, MarginMetrics]
    margin_events: dict[str, list[MarginEvent]]
    material_breaches: list[BreachObs]
    stress: list[StressInstrument]


class StressWindowDef(Strict):
    key: str
    name: str
    start: str
    end: str
    description: str


class StressPeerObs(Strict):
    window: str
    ticker: str
    sector: str | None
    observations: int
    cumulative_return_pct: Num
    worst_day: str | None
    worst_return_pct: Num
    max_drawdown_pct: Num


class ModelSummary(Strict):
    model: str
    level: float
    avg_breach_rate_pct: float
    pass_both: int
    pass_kupiec: int
    pass_christoffersen: int
    instruments: int


class MarginModule(Strict):
    oos_start: str
    oos_end: str
    instruments: list[Instrument]
    model_summary: list[ModelSummary]
    avg_qlike_gain_vs_hist21_pct: float
    avg_qlike_gain_vs_ewma_pct: float
    stress_windows: list[StressWindowDef]
    stress_peer_observations: list[StressPeerObs]
    margin_proxy_definition: str


# --------------------------------------------------------------------------- module B
class ClusterOut(Strict):
    cluster: int
    display_cluster: int
    tier: int
    tier_label: str
    risk_score: float
    stocks: int
    return_avg: float
    volatility_avg: float
    sharpe_avg: float
    sharpe_min: float
    sharpe_max: float
    max_drawdown_avg: float
    ma_ratio_avg: float
    description: str
    members: list[str]


class MemberOut(Strict):
    stock: str
    sector: str | None
    cluster: int
    display_cluster: int
    tier: int
    mean_return: float
    volatility: float
    sharpe: float
    max_drawdown: float
    ma_ratio: float


class Exclusion(Strict):
    ticker: str
    reason: str


class PeerWindow(Strict):
    name: str
    start: str
    end: str
    data_first: str
    data_last: str
    label: str
    partial: bool          # NEW in 1.1.0: data ends before the window end (year to date)
    excluded: list[Exclusion]  # NEW in 1.1.0: tickers removed before clustering, with the reason
    clusters: list[ClusterOut]
    members: list[MemberOut]


class Matrix(Strict):
    from_window: str
    to_window: str
    states: list[int]
    counts: list[list[int]]


class WatchItem(Strict):
    stock: str
    sector: str | None
    reasons: list[str]
    tier_prev: int
    tier: int
    volatility_prev: float
    volatility: float
    max_drawdown: float
    sharpe: float


class Watchlist(Strict):
    from_window: str
    to_window: str
    items: list[WatchItem]


class SectorRow(Strict):
    sector: str
    stocks: int
    clusters_spanned: int
    by_cluster: dict[str, int]


class SectorComparison(Strict):
    window: str
    stocks_with_sector: int
    stocks_without_sector: list[str]
    adjusted_rand_index: float
    multi_member_sectors_spanning_2plus_clusters: int
    multi_member_sectors: int
    within_sector_vol_dispersion: float
    within_cluster_vol_dispersion: float
    avg_within_sector_correlation: Num
    avg_within_cluster_correlation: Num
    sectors: list[SectorRow]


class PeerModule(Strict):
    k: int
    data_variant: str
    universe: list[str]
    features: list[str]
    windows: list[PeerWindow]
    tier_rule: str
    tier_labels: dict[str, str]
    alignment_note: str
    tier_migrations: list[Matrix]
    cluster_migrations: list[Matrix]
    watchlist_rules: dict[str, str]
    watchlists: list[Watchlist]
    sector_source: str
    sector_comparison: list[SectorComparison]


# --------------------------------------------------------------------------- committee
class Evidence(Strict):
    label: str
    value: str


class Observation(Strict):
    key: str
    title: str
    statement: str
    evidence: list[Evidence]
    consideration: str


class Committee(Strict):
    observations: list[Observation]
    rules: list[str]


class RiskDashboard(Strict):
    metadata: Metadata
    reporting_period: ReportingPeriod
    provenance: Provenance
    model_specs: list[ModelSpec]
    margin: MarginModule
    peer: PeerModule
    committee: Committee
    limitations: list[str]
