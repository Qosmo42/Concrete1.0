"""Framework-agnostic UI presentation controller for two-stage suggestion display.

Tracks instant card timestamps across Stage 1 (card) and Stage 2 (AI refine)
updates, computes stage timing records without importing Qt widgets, and keeps
``MainWindow`` focused purely on widget wiring.
"""

from __future__ import annotations

import time

from occi.events import FallbackReason, Suggestion
from occi.intelligence.recommender import StageTimings
from occi.system.timing import TimingRecord


def compute_base_eot_s(timings: StageTimings) -> float:
    """Return baseline monotonic end-of-turn timestamp for latency measurements."""
    if timings.eot_detected_s is not None:
        return timings.eot_detected_s
    return timings.asr_final_s or timings.trigger_start_s or timings.retrieval_done_s


class SuggestionPresentationController:
    """Pure Python state tracker separating UI rendering from presentation decisions."""

    def __init__(self, max_cached_cards: int = 64) -> None:
        self._max_cached_cards = max(4, max_cached_cards)
        self._card_shown_s_by_utt: dict[str, float] = {}

    def record_instant_card_shown(
        self,
        utterance_id: str,
        timings: StageTimings,
        now_s: float | None = None,
    ) -> float:
        """Store instant card presentation timestamp and return latency in milliseconds."""
        ts = now_s if now_s is not None else time.perf_counter()
        self._card_shown_s_by_utt[utterance_id] = ts
        if len(self._card_shown_s_by_utt) > self._max_cached_cards:
            oldest = next(iter(self._card_shown_s_by_utt))
            self._card_shown_s_by_utt.pop(oldest, None)
        return max(0.0, (ts - compute_base_eot_s(timings)) * 1000.0)

    def pop_card_shown_timestamp(self, utterance_id: str) -> float | None:
        """Pop previously recorded instant card timestamp for ``utterance_id``."""
        return self._card_shown_s_by_utt.pop(utterance_id, None)

    @staticmethod
    def card_fallback_note(suggestion: Suggestion, timings: StageTimings) -> str:
        """Return safe status note when AI fallback preserves the instant card."""
        if (
            getattr(timings, "fallback_reason", None)
            == FallbackReason.UNVERIFIED_NUMBER
        ):
            return suggestion.reason
        return "AI unavailable — kept card."

    @staticmethod
    def build_timing_record(
        suggestion: Suggestion,
        timings: StageTimings,
        ui_shown_s: float,
        prior_card_s: float | None,
    ) -> TimingRecord:
        """Construct an instrumented ``TimingRecord`` for persistence."""
        effective_card_s = (
            prior_card_s
            if prior_card_s is not None
            else getattr(timings, "card_shown_s", None)
        )
        return TimingRecord.from_timestamps(
            utterance_id=suggestion.utterance_id,
            eot_detected_s=timings.eot_detected_s,
            asr_final_s=timings.asr_final_s,
            retrieval_done_s=timings.retrieval_done_s,
            llm_first_token_s=timings.llm_first_token_s,
            llm_complete_s=timings.llm_complete_s,
            ui_shown_s=ui_shown_s,
            used_cards_only=timings.used_cards_only,
            trigger_start_s=timings.trigger_start_s,
            card_shown_s=effective_card_s,
            prompt_tokens=int(getattr(timings, "prompt_tokens", 0)),
            prefill_ms=float(getattr(timings, "prefill_ms", 0.0)),
            llm_skipped=bool(getattr(timings, "llm_skipped", False)),
            cache_hit=bool(getattr(timings, "cache_hit", False)),
            timeout_count=int(getattr(timings, "timeout_count", 0)),
            fallback_reason=getattr(timings, "fallback_reason", None),
        )
