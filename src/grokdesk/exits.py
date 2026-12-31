"""Exit rules for open paper positions. Pure functions, no I/O."""

from __future__ import annotations

from dataclasses import dataclass

from grokdesk.config import Settings

RUG_CURVE_DRAIN_FRACTION = 0.5  # curve SOL fell by half from its peak since entry


@dataclass(frozen=True)
class Mark:
    cost_lamports: int
    value_lamports: int
    peak_value_lamports: int
    held_seconds: float
    curve_sol: int
    peak_curve_sol: int
    graduated: bool


def exit_reason(mark: Mark, settings: Settings) -> str | None:
    """Return the first exit rule that fires, or None to keep holding."""
    if mark.graduated:
        return "graduated"
    if mark.peak_curve_sol > 0 and mark.curve_sol <= mark.peak_curve_sol * (1 - RUG_CURVE_DRAIN_FRACTION):
        return "rug_alert_curve_drained"
    if mark.cost_lamports > 0:
        change_pct = (mark.value_lamports - mark.cost_lamports) / mark.cost_lamports * 100
        if change_pct <= -settings.stop_loss_pct:
            return "stop_loss"
        if change_pct >= settings.take_profit_pct:
            return "take_profit"
    if mark.peak_value_lamports > mark.cost_lamports:
        drop_pct = (mark.peak_value_lamports - mark.value_lamports) / mark.peak_value_lamports * 100
        if drop_pct >= settings.trailing_stop_pct:
            return "trailing_stop"
    if mark.held_seconds >= settings.max_hold_seconds:
        return "max_hold"
    return None
