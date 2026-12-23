"""Single-flight intelligence orchestrator: trigger -> retrieval -> LLM -> validation.

Runs on one dedicated background thread. If a newer relevant utterance arrives
while a suggestion is generating, the in-flight generation is cancelled
immediately and restarted with the fresher conversation context.
"""

from __future__ import annotations

import json
import logging
import re
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path
from statistics import median
from typing import Any, Protocol

from pydantic import ValidationError

from occi.asr.confidence import (
    LOW_WORD_CONF_THRESHOLD,
    reply_echoes_low_conf_number,
)
from occi.config import AppConfig
from occi.conversation.context import ContextEngine
from occi.conversation.redact import redact_sensitive_text
from occi.events import FallbackReason, Suggestion, Utterance
from occi.intelligence.output_schema import (
    UNVERIFIED_HIDDEN_NOTE,
    build_cards_only_suggestion,
    build_output_json_schema,
    classify_unverified_issues,
    extract_partial_reply_from_json,
    find_banned_phrases,
    is_repetitive_suggestion,
    parse_llm_json,
    to_suggestion,
)
from occi.intelligence.prompt_builder import (
    build_copilot_messages,
    resolve_reply_language,
)
from occi.intelligence.retrieval import KnowledgeRetriever, RetrievedCard
from occi.intelligence.rules import match_pack_rules
from occi.intelligence.trigger import (
    OtherUtteranceDebouncer,
    build_pack_vocabulary,
    evaluate_trigger,
)
from occi.packs.loader import KnowledgePack

_LOGGER = logging.getLogger("occi.intelligence.recommender")
SESSION_REPLY_CACHE_MAX = 64
_CACHE_PUNCT_RE = re.compile(r"[^\w\s]+", re.UNICODE)


def _normalize_cache_query(text: str) -> str:
    """Normalize an utterance for in-memory session caching; skip if redacted."""
    if not text or "[REDACTED_" in text:
        return ""
    redacted = redact_sensitive_text(text)
    if "[REDACTED_" in redacted:
        return ""
    stripped = _CACHE_PUNCT_RE.sub(" ", redacted.lower())
    return " ".join(stripped.split())


class LlmBackend(Protocol):
    """Minimal LLM backend interface (satisfied by ``LocalLlmEngine`` or mocks)."""

    @property
    def is_loaded(self) -> bool: ...

    def count_tokens(self, text: str) -> int: ...

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        on_token: Callable[[str], None] | None = None,
        on_first_token: Callable[[], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> str: ...

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,
        cancel_event: threading.Event | None = None,
    ) -> str | None: ...


@dataclass
class SuggestionRequest:
    """Latest pending recommendation task for the single-flight worker."""

    request_id: int
    trigger_utterance: Utterance
    recent_utterances: list[Utterance]
    pack: KnowledgePack
    force: bool = False
    trigger_timestamp_s: float = 0.0


@dataclass
class StageTimings:
    """Per-stage timestamps/durations recorded for one suggestion."""

    utterance_id: str
    eot_detected_s: float | None = None
    asr_final_s: float | None = None
    trigger_start_s: float = 0.0
    retrieval_done_s: float = 0.0
    card_shown_s: float | None = None
    card_shown_ms: float = 0.0
    llm_first_token_s: float | None = None
    llm_complete_s: float = 0.0
    retrieval_ms: float = 0.0
    prompt_tokens: int = 0
    prefill_ms: float = 0.0
    llm_first_token_ms: float = 0.0
    llm_complete_ms: float = 0.0
    total_ms: float = 0.0
    used_cards_only: bool = False
    llm_skipped: bool = False
    cache_hit: bool = False
    retries_needed: int = 0
    valid_json: bool = True
    timed_out: bool = False
    timeout_count: int = 0
    fallback_reason: FallbackReason | None = None


class RecommenderService:
    """Orchestrates debouncing, retrieval, streaming LLM inference, and fallbacks."""

    def __init__(
        self,
        config: AppConfig,
        system_prompt_path: Path,
        retriever: KnowledgeRetriever,
        context_engine: ContextEngine,
        llm_engine: LlmBackend,
        on_suggestion: Callable[[Suggestion, StageTimings], None] | None = None,
        on_stream_token: Callable[[str], None] | None = None,
        on_status: Callable[[str], None] | None = None,
        summary_idle_delay_s: float = 3.0,
    ) -> None:
        self._config = config
        self._system_prompt = system_prompt_path.read_text(encoding="utf-8").strip()
        self._retriever = retriever
        self._context = context_engine
        self._llm = llm_engine
        self._on_suggestion = on_suggestion
        self._on_stream_token = on_stream_token
        self._on_status = on_status
        self._summary_idle_delay_s = max(0.0, float(summary_idle_delay_s))

        self._lock = threading.Lock()
        self._wake_event = threading.Event()
        self._stop_event = threading.Event()
        self._worker_thread: threading.Thread | None = None

        self._request_counter = 0
        self._pending_request: SuggestionRequest | None = None
        self._active_cancel_event: threading.Event | None = None
        self._last_idle_since_s: float | None = None
        self._last_recent_utterances: list[Utterance] = []
        self._summary_cancel_event: threading.Event | None = None
        self._summary_thread: threading.Thread | None = None
        self._summary_in_flight: bool = False

        self._dismissed_card_ids: set[str] = set()
        self._shown_replies: list[str] = []
        self._reply_cache: OrderedDict[tuple[str, str, str, str, str], Suggestion] = (
            OrderedDict()
        )
        self._vocab_cache: dict[str, frozenset[str]] = {}
        self._active_pack: KnowledgePack | None = None
        self._recent_finals_provider: Callable[[], list[Utterance]] | None = None
        self._instant_cards_by_utt: dict[str, Suggestion] = {}
        self._recent_llm_durations_s: deque[float] = deque(maxlen=25)

        self._debouncer = OtherUtteranceDebouncer(
            debounce_ms=config.trigger.debounce_ms,
            on_ready=self._on_debounced_other_utterance,
        )

    def set_active_pack(self, pack: KnowledgePack | None) -> None:
        """Set the currently active industry pack."""
        with self._lock:
            self._active_pack = pack

    def set_recent_finals_provider(
        self,
        provider: Callable[[], list[Utterance]],
    ) -> None:
        """Register a callback returning chronological final utterances."""
        with self._lock:
            self._recent_finals_provider = provider

    def _cancel_summary_locked(self) -> None:
        if self._summary_cancel_event is not None:
            self._summary_cancel_event.set()

    @property
    def cache_size(self) -> int:
        """Return number of entries currently stored in the session reply cache."""
        with self._lock:
            return len(self._reply_cache)

    def reset_session(self) -> None:
        """Clear shown replies, reply cache, dismissed cards, and pending triggers."""
        self._debouncer.cancel()
        with self._lock:
            self._dismissed_card_ids.clear()
            self._shown_replies.clear()
            self._reply_cache.clear()
            self._pending_request = None
            self._last_idle_since_s = None
            self._last_recent_utterances.clear()
            self._instant_cards_by_utt.clear()
            if self._active_cancel_event is not None:
                self._active_cancel_event.set()
            self._cancel_summary_locked()

    def mark_card_dismissed(self, card_ids: list[str]) -> None:
        """Exclude dismissed cards from automatic retrieval for the rest of this session."""
        with self._lock:
            self._dismissed_card_ids.update(card_ids)

    def start(self) -> None:
        """Start the single-flight background intelligence thread."""
        if self._worker_thread is not None and self._worker_thread.is_alive():
            return
        self._stop_event.clear()
        self._worker_thread = threading.Thread(
            target=self._worker_loop,
            name="occi-intelligence",
            daemon=True,
        )
        self._worker_thread.start()

    def stop(self, timeout: float = 2.0) -> None:
        """Cancel any active generation and stop the worker thread."""
        self._debouncer.cancel()
        self._stop_event.set()
        with self._lock:
            if self._active_cancel_event is not None:
                self._active_cancel_event.set()
            self._cancel_summary_locked()
            self._pending_request = None
            summary_thread = self._summary_thread
        self._wake_event.set()
        if self._worker_thread is not None and self._worker_thread.is_alive():
            self._worker_thread.join(timeout=timeout)
        self._worker_thread = None
        if summary_thread is not None and summary_thread.is_alive():
            summary_thread.join(timeout=min(timeout, 0.5))
        with self._lock:
            if self._summary_thread is summary_thread and not (
                summary_thread is not None and summary_thread.is_alive()
            ):
                self._summary_thread = None

    def _emit_card_immediately_on_turn(self, utterance: Utterance) -> int | None:
        """Emit Stage-1 card immediately on ``other`` turn and return AI debounce ms (D10)."""
        with self._lock:
            pack = self._active_pack
            provider = self._recent_finals_provider
            dismissed = set(self._dismissed_card_ids)
        if pack is None or self._on_suggestion is None:
            return None
        matches = match_pack_rules(
            utterance.normalized_text or utterance.text, pack.manifest
        )
        finals = (provider() if provider is not None else []) or [utterance]
        if finals[-1].id != utterance.id:
            finals = list(finals) + [utterance]
        extra_entities = (
            self._context.state.entities.competitors
            + self._context.state.entities.products
        )
        t0 = time.perf_counter()
        retrieved = self._retriever.retrieve(
            pack=pack,
            recent_utterances=finals,
            top_k=self._config.retrieval.top_k,
            dismissed_card_ids=dismissed,
            include_dismissed=False,
            extra_entities=extra_entities,
        )
        t_ret = time.perf_counter()
        top_score = retrieved[0].score if retrieved else 0.0
        decision = evaluate_trigger(
            utterance,
            matches,
            min_words=self._config.trigger.min_words,
            force=False,
            retrieval_score=top_score,
            retrieval_threshold=self._config.trigger.retrieval_threshold,
            pack_vocabulary=self._get_pack_vocabulary(pack),
            score_threshold=self._config.trigger.score_threshold,
        )
        if not decision.should_trigger:
            return None

        if self._config.trigger.debounce_ms <= 0:
            return 0
        high_prio = any(m.priority == "high" for m in matches)
        resolved_lang = resolve_reply_language(
            self._config.language.reply_language,
            [u for u in finals if u.is_final][-8:],
        )
        card_sug = build_cards_only_suggestion(
            utterance_id=utterance.id,
            retrieved_cards=retrieved,
            reply_language=resolved_lang,
            fallback_reason="Instant card",
        )
        if self._llm.is_loaded and card_sug.should_suggest:
            base_eot = (
                utterance.eot_detected_s
                if utterance.eot_detected_s is not None
                else (utterance.asr_final_s or t0)
            )
            t_card = time.perf_counter()
            timings = StageTimings(
                utterance_id=utterance.id,
                eot_detected_s=utterance.eot_detected_s,
                asr_final_s=utterance.asr_final_s,
                trigger_start_s=t0,
                retrieval_done_s=t_ret,
                card_shown_s=t_card,
                card_shown_ms=round(max(0.0, (t_card - base_eot) * 1000.0), 2),
                llm_complete_s=t_ret,
                retrieval_ms=(t_ret - t0) * 1000.0,
            )
            with self._lock:
                self._instant_cards_by_utt[utterance.id] = card_sug
                if len(self._instant_cards_by_utt) > 64:
                    oldest_key = next(iter(self._instant_cards_by_utt))
                    self._instant_cards_by_utt.pop(oldest_key, None)
            self._on_suggestion(card_sug, timings)

        if decision.is_question or high_prio:
            return min(
                self._config.trigger.debounce_ms,
                self._config.trigger.fast_debounce_ms,
            )
        return self._config.trigger.debounce_ms

    def on_final_utterance(self, utterance: Utterance) -> None:
        """Handle a new final utterance from either speaker."""
        if not utterance.is_final:
            return
        with self._lock:
            self._cancel_summary_locked()
            self._last_idle_since_s = time.monotonic()
            self._last_recent_utterances.append(utterance)
            if len(self._last_recent_utterances) > 12:
                del self._last_recent_utterances[0]
        if utterance.speaker == "other":
            delay_ms = self._emit_card_immediately_on_turn(utterance)
            self._debouncer.submit(utterance, delay_ms=delay_ms)

    def suggest_now(self, recent_utterances: list[Utterance] | None = None) -> None:
        """Force an immediate suggestion (called by 'Suggest now' button or hotkey)."""
        flushed = self._debouncer.flush_now()
        with self._lock:
            pack = self._active_pack
            provider = self._recent_finals_provider
        if pack is None:
            return
        finals = (
            list(recent_utterances)
            if recent_utterances is not None
            else (provider() if provider is not None else [])
        )
        target_utt = flushed or (finals[-1] if finals else None)
        if target_utt is None:
            return
        self._enqueue_request(
            trigger_utterance=target_utt,
            recent_utterances=finals,
            pack=pack,
            force=True,
        )

    def _get_pack_vocabulary(self, pack: KnowledgePack) -> frozenset[str]:
        cached = self._vocab_cache.get(pack.manifest.id)
        if cached is None:
            cached = build_pack_vocabulary(pack)
            self._vocab_cache[pack.manifest.id] = cached
        return cached

    def _on_debounced_other_utterance(self, utterance: Utterance) -> None:
        with self._lock:
            pack = self._active_pack
            provider = self._recent_finals_provider
        if pack is None:
            return

        matches = match_pack_rules(
            utterance.normalized_text or utterance.text,
            pack.manifest,
        )
        finals = provider() if provider is not None else [utterance]
        if not finals:
            finals = [utterance]
        top_cards = self._retriever.retrieve(
            pack=pack,
            recent_utterances=finals,
            top_k=1,
            extra_entities=(
                self._context.state.entities.competitors
                + self._context.state.entities.products
            ),
        )
        top_score = top_cards[0].score if top_cards else 0.0
        decision = evaluate_trigger(
            utterance,
            matches,
            min_words=self._config.trigger.min_words,
            force=False,
            retrieval_score=top_score,
            retrieval_threshold=self._config.trigger.retrieval_threshold,
            pack_vocabulary=self._get_pack_vocabulary(pack),
            score_threshold=self._config.trigger.score_threshold,
        )
        if not decision.should_trigger:
            return

        self._enqueue_request(
            trigger_utterance=utterance,
            recent_utterances=finals,
            pack=pack,
            force=False,
        )

    def _enqueue_request(
        self,
        trigger_utterance: Utterance,
        recent_utterances: list[Utterance],
        pack: KnowledgePack,
        force: bool,
    ) -> None:
        with self._lock:
            self._request_counter += 1
            if self._active_cancel_event is not None:
                # Single-flight: cancel any older in-flight LLM generation immediately.
                self._active_cancel_event.set()
            # Cancel any idle summary immediately so the new request takes precedence.
            self._cancel_summary_locked()
            self._last_idle_since_s = None
            self._pending_request = SuggestionRequest(
                request_id=self._request_counter,
                trigger_utterance=trigger_utterance,
                recent_utterances=list(recent_utterances),
                pack=pack,
                force=force,
                trigger_timestamp_s=time.perf_counter(),
            )
            self._wake_event.set()

    def _next_wait_timeout(self) -> float:
        if (
            self._config.low_memory_mode
            or not self._config.context.llm_summary_enabled
            or not self._llm.is_loaded
            or not self._context.should_request_llm_summary()
        ):
            return 0.2
        with self._lock:
            if self._summary_in_flight or self._last_idle_since_s is None:
                return 0.2
            remaining = self._summary_idle_delay_s - (
                time.monotonic() - self._last_idle_since_s
            )
            return max(0.01, min(0.2, remaining))

    def _maybe_start_idle_summary(self) -> None:
        if (
            self._config.low_memory_mode
            or not self._config.context.llm_summary_enabled
            or not self._llm.is_loaded
            or not self._context.should_request_llm_summary()
        ):
            return

        with self._lock:
            if (
                self._pending_request is not None
                or self._active_cancel_event is not None
                or self._summary_in_flight
                or (
                    self._summary_thread is not None and self._summary_thread.is_alive()
                )
                or self._last_idle_since_s is None
                or (time.monotonic() - self._last_idle_since_s)
                < self._summary_idle_delay_s
            ):
                return
            cancel_event = threading.Event()
            self._summary_cancel_event = cancel_event
            self._summary_in_flight = True
            turns_snapshot = list(self._last_recent_utterances[-10:])
            provider = self._recent_finals_provider

        if provider is not None:
            try:
                latest_turns = provider()
                if latest_turns:
                    turns_snapshot = list(latest_turns[-10:])
            except (RuntimeError, ValueError, OSError) as exc:
                _LOGGER.warning(
                    "Summary recent-turns fetch skipped (%s)", type(exc).__name__
                )

        with self._lock:
            if (
                self._stop_event.is_set()
                or cancel_event.is_set()
                or self._pending_request is not None
            ):
                if self._summary_cancel_event is cancel_event:
                    self._summary_cancel_event = None
                self._summary_in_flight = False
                return
            summary_thread = threading.Thread(
                target=self._run_background_summary,
                args=(turns_snapshot, cancel_event),
                name="occi-summary",
                daemon=True,
            )
            self._summary_thread = summary_thread
            summary_thread.start()

    def _run_background_summary(
        self,
        turns_snapshot: list[Utterance],
        cancel_event: threading.Event,
    ) -> None:
        try:
            if cancel_event.is_set() or self._stop_event.is_set():
                return
            turns_text = "\n".join(
                f"{'YOU' if u.speaker == 'you' else 'OTHER'}: {u.normalized_text or u.text}"
                for u in turns_snapshot
            )
            summary = self._llm.generate_summary(
                turns_text=turns_text,
                previous_summary=self._context.state.summary,
                cancel_event=cancel_event,
            )
            if (
                summary
                and not cancel_event.is_set()
                and not self._stop_event.is_set()
                and self.is_idle()
            ):
                self._context.apply_llm_summary(summary)
        except (InterruptedError, RuntimeError, ValueError, OSError) as exc:
            _LOGGER.warning("Background LLM summary skipped (%s)", type(exc).__name__)
        finally:
            with self._lock:
                if self._summary_cancel_event is cancel_event:
                    self._summary_cancel_event = None
                self._summary_in_flight = False

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            self._wake_event.wait(timeout=self._next_wait_timeout())
            self._wake_event.clear()

            while not self._stop_event.is_set():
                with self._lock:
                    req = self._pending_request
                    self._pending_request = None
                    if req is None:
                        break
                    cancel_event = threading.Event()
                    self._active_cancel_event = cancel_event
                    self._last_idle_since_s = None

                try:
                    self._process_request(req, cancel_event)
                except Exception as exc:
                    _LOGGER.warning(
                        "Intelligence worker error (%s)", type(exc).__name__
                    )
                    if self._on_status is not None:
                        self._on_status(f"Suggestion error ({type(exc).__name__})")
                finally:
                    with self._lock:
                        if self._active_cancel_event is cancel_event:
                            self._active_cancel_event = None
                        self._last_recent_utterances = list(req.recent_utterances[-10:])
                        self._last_idle_since_s = time.monotonic()

            if not self._stop_event.is_set():
                self._maybe_start_idle_summary()

    def _active_context_labels(self) -> tuple[str, str | None]:
        open_issues = [i for i in self._context.state.open_issues if not i.resolved]
        raw_topic = self._context.state.current_topic
        active_topic = "" if raw_topic == "General inquiry" else raw_topic
        wants = self._context.state.customer_wants
        need = (
            wants[-1] if wants else (open_issues[-1].summary if open_issues else None)
        )
        return active_topic, need

    def _emit_instant_card(
        self,
        card_sug: Suggestion,
        timings: StageTimings,
        cancel: threading.Event,
        on_card_ready: Callable[[Suggestion, StageTimings], None] | None,
        already_emitted: bool = False,
    ) -> None:
        if already_emitted:
            return
        if (
            self._llm.is_loaded
            and card_sug.should_suggest
            and on_card_ready is not None
            and not cancel.is_set()
        ):
            on_card_ready(card_sug, replace(timings))

    def _build_fallback_or_final_suggestion(
        self,
        suggestion: Suggestion | None,
        card_sug: Suggestion,
        timings: StageTimings,
        llm_fail_reason: FallbackReason | None,
        trigger_utterance: Utterance,
        retrieved: list[RetrievedCard],
        resolved_lang: str,
        trigger_required: bool,
        high_priority_intents: list[str],
    ) -> Suggestion:
        if suggestion is None:
            timings.used_cards_only = True
            timings.valid_json = False
            timings.llm_complete_s = time.perf_counter()
            timings.fallback_reason = llm_fail_reason or FallbackReason.INVALID_JSON
            reason = (
                "Cards-only mode"
                if not self._llm.is_loaded
                else (
                    UNVERIFIED_HIDDEN_NOTE
                    if timings.fallback_reason == FallbackReason.UNVERIFIED_NUMBER
                    else (
                        "Timed out; showing approved card"
                        if timings.timed_out
                        else "Fallback after invalid LLM output"
                    )
                )
            )
            return build_cards_only_suggestion(
                utterance_id=trigger_utterance.id,
                retrieved_cards=retrieved,
                reply_language=resolved_lang,
                fallback_reason=reason,
                suggestion_id=card_sug.id,
            )

        if trigger_required and not suggestion.should_suggest:
            return (
                card_sug
                if card_sug.should_suggest
                else replace(suggestion, should_suggest=True, stage="ai")
            )

        intent_val = (
            high_priority_intents[0]
            if (
                high_priority_intents
                and suggestion.should_suggest
                and suggestion.intent not in high_priority_intents
            )
            else suggestion.intent
        )
        return replace(suggestion, id=card_sug.id, intent=intent_val, stage="ai")

    def _try_skip_or_cache(
        self,
        pack: KnowledgePack,
        trigger_utterance: Utterance,
        retrieved: list[RetrievedCard],
        card_sug: Suggestion,
        timings: StageTimings,
        high_priority_intents: list[str],
        resolved_lang: str,
        shown_replies: list[str],
        active_topic: str,
        customer_need: str | None,
        force: bool,
        trigger_required: bool,
        t0: float,
    ) -> tuple[Suggestion | None, tuple[str, str, str, str, str] | None]:
        if self._should_skip_llm(
            pack,
            force,
            high_priority_intents,
            retrieved,
            card_sug,
            resolved_lang,
            shown_replies,
        ):
            top_title = (
                retrieved[0].card.title if retrieved else high_priority_intents[0]
            )
            skipped_sug = replace(
                card_sug,
                intent=high_priority_intents[0],
                confidence="high",
                reason=f"Strong rule + card match: {top_title}",
                topic=active_topic or card_sug.topic,
                customer_need=customer_need,
            )
            timings.llm_skipped = True
            timings.valid_json = True
            timings.llm_complete_s = time.perf_counter()
            timings.total_ms = (time.perf_counter() - t0) * 1000.0
            self._record_suggestion_context(skipped_sug)
            return skipped_sug, None

        cache_key = self._build_cache_key(
            pack, trigger_utterance, retrieved, high_priority_intents, resolved_lang
        )
        if not force and trigger_required and cache_key is not None:
            cached_sug = self._lookup_reply_cache(
                cache_key,
                trigger_utterance.id,
                retrieved,
                shown_replies,
                pack.claims,
                active_topic,
                customer_need,
            )
            if cached_sug is not None:
                timings.cache_hit = True
                timings.valid_json = True
                timings.llm_complete_s = time.perf_counter()
                timings.total_ms = (time.perf_counter() - t0) * 1000.0
                self._record_suggestion_context(cached_sug)
                return cached_sug, cache_key
        return None, cache_key

    def _run_llm_phase(
        self,
        pack: KnowledgePack,
        recent_utterances: list[Utterance],
        trigger_utterance: Utterance,
        retrieved: list[RetrievedCard],
        shown_replies: list[str],
        high_priority_intents: list[str],
        rule_matches: list[Any],
        active_topic: str,
        customer_need: str | None,
        trigger_required: bool,
        cancel: threading.Event,
        timings: StageTimings,
    ) -> tuple[Suggestion | None, FallbackReason | None, str]:
        profile = self._config.llm.get_active_profile()
        is_low_mem = (
            self._config.low_memory_mode
            or self._config.llm.active_profile == "low_memory"
        )
        built = build_copilot_messages(
            system_prompt=self._system_prompt,
            pack=pack,
            context=self._context.state,
            recent_utterances=recent_utterances,
            retrieved_cards=retrieved,
            shown_replies=shown_replies,
            reply_language_setting=self._config.language.reply_language,
            n_ctx=profile.n_ctx,
            max_tokens=profile.max_tokens,
            prompt_suffix=profile.prompt_suffix,
            token_counter=self._llm.count_tokens,
            high_priority_intents=high_priority_intents,
            max_prompt_tokens=860 if is_low_mem else None,
        )
        timings.prompt_tokens = built.estimated_tokens
        _LOGGER.info(
            "LLM request prompt_tokens=%d (profile=%s, budget=%d)",
            built.estimated_tokens,
            self._config.llm.active_profile,
            built.budget_tokens,
        )
        if not self._llm.is_loaded:
            return None, FallbackReason.NO_LLM, built.resolved_reply_language

        schema = build_output_json_schema(
            pack.manifest.intents, force_suggest=trigger_required
        )
        (
            suggestion,
            first_s,
            first_ms,
            complete_s,
            complete_ms,
            retries,
            timed_out,
            llm_fail_reason,
        ) = self._try_llm_with_retry(
            messages=built.messages,
            schema=schema,
            pack_intents=pack.manifest.intents,
            utterance_id=trigger_utterance.id,
            retrieved=retrieved,
            shown_replies=shown_replies,
            cancel=cancel,
            pack_claims=pack.claims,
            rule_matches=rule_matches,
            active_topic=active_topic,
            customer_need=customer_need,
            recent_utterances=recent_utterances,
        )
        timings.llm_first_token_s = first_s
        timings.llm_first_token_ms = first_ms
        timings.prefill_ms = round(first_ms, 2) if first_s is not None else 0.0
        timings.llm_complete_s = complete_s
        timings.llm_complete_ms = complete_ms
        timings.retries_needed = retries
        timings.timed_out = timed_out
        timings.timeout_count = 1 if timed_out else 0
        return suggestion, llm_fail_reason, built.resolved_reply_language

    def generate_suggestion_sync(
        self,
        pack: KnowledgePack,
        recent_utterances: list[Utterance],
        trigger_utterance: Utterance,
        force: bool = False,
        cancel_event: threading.Event | None = None,
        on_card_ready: Callable[[Suggestion, StageTimings], None] | None = None,
    ) -> tuple[Suggestion, StageTimings]:
        """Synchronously execute retrieval -> instant card -> LLM refinement -> validation."""
        t0 = time.perf_counter()
        cancel = cancel_event or threading.Event()
        with self._lock:
            dismissed = set(self._dismissed_card_ids)
            shown_replies = list(self._shown_replies)
            pre_emitted_card = self._instant_cards_by_utt.pop(
                trigger_utterance.id, None
            )

        extra_entities = (
            self._context.state.entities.competitors
            + self._context.state.entities.products
        )
        retrieved: list[RetrievedCard] = self._retriever.retrieve(
            pack=pack,
            recent_utterances=recent_utterances,
            top_k=self._config.retrieval.top_k,
            dismissed_card_ids=dismissed,
            include_dismissed=force,
            extra_entities=extra_entities,
        )
        t_retrieval = time.perf_counter()
        rule_matches = match_pack_rules(
            trigger_utterance.normalized_text or trigger_utterance.text,
            pack.manifest,
        )
        high_priority_intents = [m.intent for m in rule_matches if m.priority == "high"]
        top_score = retrieved[0].score if retrieved else 0.0
        trigger_decision = evaluate_trigger(
            trigger_utterance,
            rule_matches,
            min_words=self._config.trigger.min_words,
            force=force,
            retrieval_score=top_score,
            retrieval_threshold=self._config.trigger.retrieval_threshold,
            pack_vocabulary=self._get_pack_vocabulary(pack),
            score_threshold=self._config.trigger.score_threshold,
        )
        trigger_required = bool(force or trigger_decision.should_trigger)
        finals_for_lang = [u for u in recent_utterances if u.is_final][-8:]
        resolved_lang = resolve_reply_language(
            self._config.language.reply_language, finals_for_lang
        )
        card_sug = (
            pre_emitted_card
            if pre_emitted_card is not None
            else build_cards_only_suggestion(
                utterance_id=trigger_utterance.id,
                retrieved_cards=retrieved,
                reply_language=resolved_lang,
                fallback_reason="Instant card",
            )
        )
        t_card = time.perf_counter()
        base_eot = (
            trigger_utterance.eot_detected_s
            if trigger_utterance.eot_detected_s is not None
            else (trigger_utterance.asr_final_s or t0)
        )
        timings = StageTimings(
            utterance_id=trigger_utterance.id,
            eot_detected_s=trigger_utterance.eot_detected_s,
            asr_final_s=trigger_utterance.asr_final_s,
            trigger_start_s=t0,
            retrieval_done_s=t_retrieval,
            card_shown_s=t_card,
            card_shown_ms=round(max(0.0, (t_card - base_eot) * 1000.0), 2),
            llm_complete_s=t_retrieval,
            retrieval_ms=(t_retrieval - t0) * 1000.0,
        )
        active_topic, customer_need = self._active_context_labels()
        fast_sug, cache_key = self._try_skip_or_cache(
            pack,
            trigger_utterance,
            retrieved,
            card_sug,
            timings,
            high_priority_intents,
            resolved_lang,
            shown_replies,
            active_topic,
            customer_need,
            force,
            trigger_required,
            t0,
        )
        if fast_sug is not None:
            return fast_sug, timings

        self._emit_instant_card(
            card_sug,
            timings,
            cancel,
            on_card_ready,
            already_emitted=(pre_emitted_card is not None),
        )
        suggestion, llm_fail_reason, used_lang = self._run_llm_phase(
            pack,
            recent_utterances,
            trigger_utterance,
            retrieved,
            shown_replies,
            high_priority_intents,
            rule_matches,
            active_topic,
            customer_need,
            trigger_required,
            cancel,
            timings,
        )
        if cancel.is_set():
            timings.fallback_reason = FallbackReason.CANCELLED
            raise InterruptedError(
                "Suggestion generation superseded by newer utterance."
            )

        suggestion = self._build_fallback_or_final_suggestion(
            suggestion,
            card_sug,
            timings,
            llm_fail_reason,
            trigger_utterance,
            retrieved,
            used_lang,
            trigger_required,
            high_priority_intents,
        )
        timings.total_ms = (time.perf_counter() - t0) * 1000.0
        self._record_suggestion_context(suggestion)
        if (
            not timings.used_cards_only
            and suggestion.should_suggest
            and suggestion.suggested_reply
            and "[REDACTED_" not in suggestion.suggested_reply
            and cache_key is not None
        ):
            self._store_reply_cache(cache_key, suggestion)
        return suggestion, timings

    def _should_skip_llm(
        self,
        pack: KnowledgePack,
        force: bool,
        high_priority_intents: list[str],
        retrieved: list[RetrievedCard],
        card_sug: Suggestion,
        resolved_lang: str,
        shown_replies: list[str],
    ) -> bool:
        """Decide whether a strong high-priority card match can skip the LLM."""
        if (
            not self._llm.is_loaded
            or not self._config.trigger.skip_llm_on_strong_card
            or force
        ):
            return False
        if pack.manifest.id in {"software", "business"}:
            return False
        if not high_priority_intents or not retrieved or not card_sug.should_suggest:
            return False
        top_rc = retrieved[0]
        if top_rc.score < self._config.trigger.skip_llm_score_threshold:
            return False
        if top_rc.card.intent not in high_priority_intents:
            return False
        use_hi = resolved_lang in {"hinglish_roman", "hindi_devanagari"}
        approved_reply = (
            top_rc.card.approved_reply_hi if use_hi else top_rc.card.approved_reply_en
        )
        if not approved_reply.strip() or not card_sug.suggested_reply.strip():
            return False
        return not is_repetitive_suggestion(card_sug.suggested_reply, shown_replies)

    def _build_cache_key(
        self,
        pack: KnowledgePack,
        trigger_utterance: Utterance,
        retrieved: list[RetrievedCard],
        high_priority_intents: list[str],
        resolved_lang: str,
    ) -> tuple[str, str, str, str, str] | None:
        if not retrieved:
            return None
        raw = trigger_utterance.normalized_text or trigger_utterance.text
        norm_other = _normalize_cache_query(raw)
        if not norm_other:
            return None
        top_card = retrieved[0].card
        intent_key = (
            high_priority_intents[0] if high_priority_intents else top_card.intent
        )
        return (pack.manifest.id, top_card.id, intent_key, resolved_lang, norm_other)

    def _lookup_reply_cache(
        self,
        cache_key: tuple[str, str, str, str, str],
        utterance_id: str,
        retrieved: list[RetrievedCard],
        shown_replies: list[str],
        pack_claims: dict[str, list[str]],
        active_topic: str,
        customer_need: str | None,
    ) -> Suggestion | None:
        with self._lock:
            cached = self._reply_cache.get(cache_key)
            if cached is not None:
                self._reply_cache.move_to_end(cache_key)
        if cached is None or not cached.suggested_reply:
            return None
        if is_repetitive_suggestion(cached.suggested_reply, shown_replies):
            return None
        grounding_cards = [rc.card for rc in retrieved]
        if find_banned_phrases(cached.suggested_reply, grounding_cards):
            return None
        if classify_unverified_issues(
            cached.suggested_reply, grounding_cards, pack_claims=pack_claims
        ).blocking_items:
            return None
        return replace(
            cached,
            utterance_id=utterance_id,
            stage="ai",
            topic=active_topic or cached.topic,
            customer_need=customer_need,
        )

    def _store_reply_cache(
        self,
        cache_key: tuple[str, str, str, str, str],
        suggestion: Suggestion,
    ) -> None:
        with self._lock:
            if cache_key in self._reply_cache:
                self._reply_cache.move_to_end(cache_key)
            while len(self._reply_cache) >= SESSION_REPLY_CACHE_MAX:
                self._reply_cache.popitem(last=False)
            self._reply_cache[cache_key] = suggestion

    def is_idle(self) -> bool:
        """Return True when no pending suggestion generation request is waiting."""
        with self._lock:
            return self._pending_request is None

    def _check_reply_rejection_reason(
        self,
        reply: str,
        retrieved: list[RetrievedCard],
        shown_replies: list[str],
        pack_claims: dict[str, list[str]] | None,
        recent_utterances: list[Utterance] | None,
    ) -> FallbackReason | None:
        if is_repetitive_suggestion(reply, shown_replies):
            return FallbackReason.REPETITION
        cards = [rc.card for rc in retrieved]
        if find_banned_phrases(reply, cards):
            return FallbackReason.BANNED_PHRASE
        if classify_unverified_issues(
            reply, cards, pack_claims=pack_claims
        ).blocking_items:
            return FallbackReason.UNVERIFIED_NUMBER
        if recent_utterances and reply_echoes_low_conf_number(
            reply,
            recent_utterances,
            retrieved,
            threshold=LOW_WORD_CONF_THRESHOLD + 0.10,
        ):
            return FallbackReason.UNVERIFIED_NUMBER
        return None

    def _try_llm_with_retry(
        self,
        messages: list[dict[str, str]],
        schema: dict[str, Any],
        pack_intents: list[str],
        utterance_id: str,
        retrieved: list[RetrievedCard],
        shown_replies: list[str],
        cancel: threading.Event,
        pack_claims: dict[str, list[str]] | None = None,
        rule_matches: list[Any] | None = None,
        active_topic: str = "",
        customer_need: str | None = None,
        recent_utterances: list[Utterance] | None = None,
    ) -> tuple[
        Suggestion | None,
        float | None,
        float,
        float,
        float,
        int,
        bool,
        FallbackReason | None,
    ]:
        first_token_s: float | None = None
        first_token_ms = 0.0
        complete_s = time.perf_counter()
        complete_ms = 0.0
        retries = 0
        timed_out = False
        last_reason: FallbackReason | None = None

        budget_s = float(
            getattr(self._config.llm, "suggestion_budget_s", 0.0)
            or self._config.llm.timeout_seconds
        )
        budget_deadline = time.monotonic() + max(0.05, budget_s)

        for attempt in range(2):
            if cancel.is_set():
                last_reason = FallbackReason.CANCELLED
                raise InterruptedError("Cancelled")
            remaining_s = budget_deadline - time.monotonic()
            if remaining_s <= 0.0:
                timed_out = True
                last_reason = FallbackReason.TIMEOUT
                break
            if attempt > 0:
                with self._lock:
                    durations = list(self._recent_llm_durations_s)
                min_retry_s = median(durations) if durations else 0.05
                if remaining_s < min_retry_s:
                    _LOGGER.info(
                        "Skipping LLM retry (remaining=%.2fs < median=%.2fs)",
                        remaining_s,
                        min_retry_s,
                    )
                    break

            t_start = time.perf_counter()
            first_token_s = None
            stream_buf = ""
            emitted_len = 0
            attempt_cancel = threading.Event()
            budget_expired = threading.Event()
            relay_stop = threading.Event()

            def _relay_parent_cancel(
                src: threading.Event = cancel,
                dst: threading.Event = attempt_cancel,
                stop_ev: threading.Event = relay_stop,
            ) -> None:
                while not stop_ev.is_set():
                    if src.is_set():
                        dst.set()
                        return
                    src.wait(timeout=0.02)

            def _on_budget_timer(
                expired: threading.Event = budget_expired,
                dst: threading.Event = attempt_cancel,
            ) -> None:
                expired.set()
                dst.set()

            relay_thread = threading.Thread(
                target=_relay_parent_cancel, name="occi-cancel-relay", daemon=True
            )
            relay_thread.start()
            budget_timer = threading.Timer(max(0.01, remaining_s), _on_budget_timer)
            budget_timer.daemon = True
            budget_timer.start()

            if self._on_stream_token is not None:
                self._on_stream_token("")

            def _on_first(start_ts: float = t_start) -> None:
                nonlocal first_token_s, first_token_ms
                if first_token_s is None:
                    now = time.perf_counter()
                    first_token_s = now
                    first_token_ms = (now - start_ts) * 1000.0

            def _on_filtered_token(raw_chunk: str) -> None:
                nonlocal stream_buf, emitted_len
                if self._on_stream_token is None or not raw_chunk:
                    return
                stream_buf += raw_chunk
                extracted, _done = extract_partial_reply_from_json(stream_buf)
                if extracted and len(extracted) > emitted_len:
                    delta = extracted[emitted_len:]
                    emitted_len = len(extracted)
                    self._on_stream_token(delta)

            try:
                raw_json = self._llm.generate_json_stream(
                    messages=messages,
                    json_schema=schema,
                    on_token=_on_filtered_token,
                    on_first_token=_on_first,
                    cancel_event=attempt_cancel,
                )
                complete_s = time.perf_counter()
                complete_ms = (complete_s - t_start) * 1000.0
                with self._lock:
                    self._recent_llm_durations_s.append(complete_s - t_start)
                parsed = parse_llm_json(raw_json, allowed_intents=pack_intents)
                if parsed.should_suggest:
                    rejection = self._check_reply_rejection_reason(
                        parsed.suggested_reply,
                        retrieved,
                        shown_replies,
                        pack_claims,
                        recent_utterances,
                    )
                    if rejection is not None:
                        _LOGGER.info(
                            "LLM reply rejected (%s, attempt %d); retrying.",
                            rejection,
                            attempt + 1,
                        )
                        last_reason = rejection
                        retries += 1
                        continue
                return (
                    to_suggestion(
                        parsed,
                        utterance_id,
                        retrieved,
                        pack_claims=pack_claims,
                        rule_matches=rule_matches,
                        active_topic=active_topic,
                        customer_need=customer_need,
                    ),
                    first_token_s,
                    first_token_ms,
                    complete_s,
                    complete_ms,
                    retries,
                    False,
                    None,
                )
            except InterruptedError:
                if budget_expired.is_set() and not cancel.is_set():
                    timed_out = True
                    last_reason = FallbackReason.TIMEOUT
                    complete_s = time.perf_counter()
                    complete_ms = (complete_s - t_start) * 1000.0
                    _LOGGER.warning(
                        "LLM suggestion budget exceeded (attempt %d)", attempt + 1
                    )
                    break
                last_reason = FallbackReason.CANCELLED
                raise
            except TimeoutError:
                timed_out = True
                last_reason = FallbackReason.TIMEOUT
                complete_s = time.perf_counter()
                complete_ms = (complete_s - t_start) * 1000.0
                _LOGGER.warning("LLM generation timed out (attempt %d)", attempt + 1)
                break
            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                last_reason = FallbackReason.INVALID_JSON
                retries += 1
                _LOGGER.warning(
                    "LLM output invalid JSON (attempt %d, error=%s)",
                    attempt + 1,
                    type(exc).__name__,
                )
            except Exception as exc:
                last_reason = FallbackReason.INVALID_JSON
                complete_s = time.perf_counter()
                complete_ms = (complete_s - t_start) * 1000.0
                _LOGGER.warning(
                    "LLM generation failed without retry (attempt %d, error=%s)",
                    attempt + 1,
                    type(exc).__name__,
                )
                break
            finally:
                budget_timer.cancel()
                relay_stop.set()
        return (
            None,
            first_token_s,
            first_token_ms,
            complete_s,
            complete_ms,
            retries,
            timed_out,
            last_reason,
        )

    def _record_suggestion_context(self, suggestion: Suggestion) -> None:
        self._context.apply_llm_output(
            topic=suggestion.topic,
            customer_need=suggestion.customer_need,
            shown_id=suggestion.card_ids_used[0] if suggestion.card_ids_used else None,
        )
        if suggestion.should_suggest and suggestion.suggested_reply:
            with self._lock:
                self._shown_replies.append(suggestion.suggested_reply)
                if len(self._shown_replies) > 30:
                    del self._shown_replies[0]

    def _process_request(
        self,
        req: SuggestionRequest,
        cancel_event: threading.Event,
    ) -> None:
        if self._on_status is not None:
            mode_msg = (
                "Generating suggestion..."
                if self._llm.is_loaded
                else "Preparing cards-only suggestion..."
            )
            self._on_status(mode_msg)

        def _emit_instant_card(
            card_sug: Suggestion, card_timings: StageTimings
        ) -> None:
            if self._on_suggestion is not None and not cancel_event.is_set():
                self._on_suggestion(card_sug, card_timings)

        try:
            suggestion, timings = self.generate_suggestion_sync(
                pack=req.pack,
                recent_utterances=req.recent_utterances,
                trigger_utterance=req.trigger_utterance,
                force=req.force,
                cancel_event=cancel_event,
                on_card_ready=_emit_instant_card,
            )
        except InterruptedError:
            _LOGGER.debug("Cancelled stale suggestion request #%d", req.request_id)
            return

        if self._on_suggestion is not None and not cancel_event.is_set():
            self._on_suggestion(suggestion, timings)
