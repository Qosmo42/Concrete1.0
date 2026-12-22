"""Shared, conservative funding thresholds for ranking and final validation."""
from dataclasses import dataclass
from typing import Any
from .config import MIN_OUTCOMES

@dataclass(frozen=True)
class EvidenceThresholds:
    min_confirmed_outcomes: int = MIN_OUTCOMES
    min_impressions: int | None = None
    min_spend_per_arm_usd: float | None = None
    testing_allowance_usd: float | None = None

def _field(value: Any) -> tuple[Any, bool]:
    if hasattr(value, "value"):
        quote=getattr(value,"quote",None); source=getattr(value,"source",None)
        return value.value, bool(quote and source in {"request","brief"})
    if isinstance(value, dict):
        return value.get("value"), bool(value.get("quote") and value.get("source") in {"request","brief"})
    return None,False

def resolve_thresholds(constraints: Any = None) -> EvidenceThresholds:
    """Use explicit quoted constraint values; otherwise use documented defaults."""
    if hasattr(constraints, "model_dump"):
        constraints = constraints.model_dump(mode="python")
    constraints = constraints if isinstance(constraints, dict) else {}
    def positive_int(name: str, default: int | None) -> int | None:
        value,validated = _field(constraints.get(name))
        if not validated: return default
        try:
            parsed = int(value)
            return parsed if parsed >= 0 else default
        except (TypeError, ValueError):
            return default
    def nonnegative_float(name: str) -> float | None:
        value,validated = _field(constraints.get(name))
        if not validated: return None
        try:
            parsed = float(value)
            return parsed if parsed >= 0 else None
        except (TypeError, ValueError):
            return None
    return EvidenceThresholds(
        min_confirmed_outcomes=positive_int("min_confirmed_outcomes", MIN_OUTCOMES),
        min_impressions=positive_int("min_impressions", None),
        min_spend_per_arm_usd=nonnegative_float("min_spend_per_arm_usd"),
        testing_allowance_usd=nonnegative_float("testing_allowance_usd"),
    )

def eligible_value(value: Any) -> bool:
    """Normalize SQLite, CSV, and JSON boolean representations."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value == 1
    if isinstance(value, str):
        return value.strip().casefold() in {"1", "true", "yes", "eligible"}
    return False
