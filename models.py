"""Data models and type definitions for the benchmark system.

Enforces strict separation between estimates and actual billed charges,
preserves unavailable metrics as None/UNAVAILABLE, and defines immutable
structures for candidates, scenarios, runs, and evaluations.
"""

from dataclasses import dataclass, field, asdict
from typing import Optional, Dict, Any, List
from datetime import datetime
import json


@dataclass(frozen=True)
class ModelCandidate:
    """Approved model candidate definition."""
    name: str                       # Approved display name (e.g. 'GPT-6 Luna')
    group: str                      # 'A' or 'B'
    candidate_id: str               # Slug identifier (e.g. 'gpt-6-luna')
    verified_model_id: Optional[str] # Exact Floodgate model ID (None if unresolved)
    is_verified: bool = False
    
    # Pricing catalog rates (USD per 1M tokens)
    input_rate_per_m: Optional[float] = None
    output_rate_per_m: Optional[float] = None
    cache_read_rate_per_m: Optional[float] = None
    cache_write_rate_per_m: Optional[float] = None
    pricing_source: str = "unverified"
    pricing_notes: str = ""
    cache_write_1h_rate_per_m: Optional[float] = None
    minimum_usd: Optional[float] = None
    routing_group: Optional[str] = None
    context_tiers: tuple[Dict[str, Any], ...] = ()
    key_availability_status: str = "UNVERIFIED"
    catalog_version: Optional[str] = None
    exact_rate_decimals: Optional[Dict[str, str]] = None
    missing_billing_dimensions: tuple[str, ...] = ()

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class UsageMetrics:
    """Usage metrics captured from API response or mock."""
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
    reasoning_tokens: Optional[int] = None
    cache_read_tokens: Optional[int] = None
    cache_write_tokens: Optional[int] = None
    total_tokens: Optional[int] = None
    execution_latency_ms: float = 0.0
    request_errors: int = 0
    retry_count: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CostBreakdown:
    """Explicit distinction between list price, estimated cost, and billed cost."""
    list_price_input_rate: Optional[float] = None     # USD per 1M tokens
    list_price_output_rate: Optional[float] = None    # USD per 1M tokens
    estimated_cost_usd: Optional[float] = None        # Computed from tokens * list price
    actual_billed_cost_usd: Optional[float] = None    # Directly from gateway billed units
    billed_quota_units: Optional[float] = None        # Floodgate quota units
    is_actual_billed: bool = False                    # True ONLY if reported by gateway

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class Scenario:
    """Benchmark test fixture definition."""
    id: str                         # e.g. 'scenario_a1_normal'
    group: str                      # 'A' or 'B'
    category: str                   # 'normal', 'complex', 'incomplete_contradictory'
    title: str
    description: str
    system_prompt: str
    user_prompt: str
    expected_output_format: str     # 'json', 'structured_markdown', 'analysis'
    assertions: List[Dict[str, Any]] = field(default_factory=list)
    scoring_rubric: Dict[str, Any] = field(default_factory=dict)
    version: str = "1.0.0"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class RunRecord:
    """Complete record of a single benchmark run."""
    run_id: str
    group: str
    model_name: str
    model_id: str
    scenario_id: str
    repetition_index: int           # 1, 2, or 3
    status: str = "pending"         # pending, running, completed, failed, skipped
    is_mock: bool = True
    is_cache_experiment: bool = False
    cache_mode: Optional[str] = None # 'cold', 'warm', None
    response_text: Optional[str] = None
    error_message: Optional[str] = None
    metrics: UsageMetrics = field(default_factory=UsageMetrics)
    cost: CostBreakdown = field(default_factory=CostBreakdown)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    completed_at: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        return d


@dataclass
class EvaluationResult:
    """Detailed evaluation score and rubric assessment for a run."""
    run_id: str
    model_name: str
    group: str
    scenario_id: str
    repetition_index: int
    objective_passed: bool
    objective_score: float          # 0.0 - 100.0
    rubric_score: float             # 0.0 - 100.0
    composite_score: float          # 0.0 - 100.0
    is_disqualified: bool = False
    disqualification_reason: Optional[str] = None
    requires_human_review: bool = False
    human_review_reasons: List[str] = field(default_factory=list)
    criteria_scores: Dict[str, float] = field(default_factory=dict)
    assertion_results: List[Dict[str, Any]] = field(default_factory=list)
    evaluated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    review_state: str = "not_required"  # not_required, pending, reviewed, rejected, unreviewable
    review_evidence: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CacheExperimentRecord:
    """Record of cold vs warm cache comparison."""
    experiment_id: str
    model_name: str
    scenario_id: str
    cold_run_id: str
    warm_run_id: str
    cold_latency_ms: float
    warm_latency_ms: float
    latency_savings_pct: float
    cold_cache_read_tokens: Optional[int]
    warm_cache_read_tokens: Optional[int]
    cold_billed_cost_usd: Optional[float]
    warm_billed_cost_usd: Optional[float]
    cost_savings_pct: Optional[float]
    caching_supported: bool
    notes: str
    is_mock: bool = False
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

