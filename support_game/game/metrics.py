"""Consequence model: four indicators that every decision moves."""

from collections.abc import Iterable, Mapping

from support_game.content.models import METRIC_MAX, METRIC_MIN, GameContent
from support_game.game.models import GameState, MetricChange


def merge_effects(*effects: Mapping[str, int]) -> dict[str, int]:
    total: dict[str, int] = {}
    for effect in effects:
        for metric_id, delta in effect.items():
            total[metric_id] = total.get(metric_id, 0) + delta
    return {metric_id: delta for metric_id, delta in total.items() if delta != 0}


def negate(effects: Mapping[str, int]) -> dict[str, int]:
    return {metric_id: -delta for metric_id, delta in effects.items()}


def total_deltas(changes: Iterable[MetricChange]) -> dict[str, int]:
    return merge_effects(*(change.deltas for change in changes))


def clamp(value: int) -> int:
    return max(METRIC_MIN, min(METRIC_MAX, value))


def metric_values(content: GameContent, changes: Iterable[MetricChange]) -> dict[str, int]:
    deltas = total_deltas(changes)
    return {metric.id: clamp(metric.initial + deltas.get(metric.id, 0)) for metric in content.metrics}


def current_metrics(content: GameContent, state: GameState) -> dict[str, int]:
    return metric_values(content, state.metric_log)


def health_index(content: GameContent, values: Mapping[str, int]) -> int:
    """Average "goodness" of all indicators on a 0..100 scale (cost counts inverted)."""
    goodness = [
        values[metric.id] if metric.higher_is_better else METRIC_MAX - values[metric.id] for metric in content.metrics
    ]
    return round(sum(goodness) / len(goodness)) if goodness else 0


def log_change(state: GameState, reason: str, deltas: Mapping[str, int]) -> GameState:
    cleaned = merge_effects(deltas)
    if not cleaned:
        return state
    change = MetricChange(reason=reason, deltas=cleaned)
    return state.model_copy(update={"metric_log": (*state.metric_log, change)})
