"""Rolling conversation context engine linking topics, issues, objections, and entities.

Maintains a structured ``ContextState`` across turns rather than treating every
sentence independently: related objections (such as pricing followed later by
budget) merge into a single linked open issue, and objections are marked
addressed once the operator responds and the other party moves on.
"""

from __future__ import annotations

import re
import threading
from dataclasses import dataclass, field
from typing import Any

from occi.conversation.redact import redact_sensitive_text
from occi.events import Utterance

MAX_SUMMARY_WORDS = 120

# Canonical issue groups so related mentions across separate turns link together.
_ISSUE_PATTERNS: list[tuple[str, str, tuple[str, ...], bool]] = [
    (
        "price_budget",
        "Pricing & budget",
        (
            "price",
            "pricing",
            "cost",
            "costly",
            "expensive",
            "too high",
            "cheaper",
            "budget",
            "afford",
            "fee",
            "fees",
            "annual fee",
            "joining fee",
            "charge",
            "charges",
            "discount",
            "emi",
            "mehenga",
            "महंगा",
            "कीमत",
            "बजट",
            "फीस",
            "डिस्काउंट",
            "paisa",
        ),
        True,
    ),
    (
        "existing_product",
        "Existing product / competitor",
        (
            "already have",
            "already using",
            "already use",
            "existing card",
            "current card",
            "pehle se",
            "पहले से",
            "competitor",
            "satisfied with current",
        ),
        True,
    ),
    (
        "trust_security",
        "Security, privacy & risk",
        (
            "security",
            "secure",
            "privacy",
            "fraud",
            "scam",
            "risk",
            "compliance",
            "data leak",
            "encryption",
            "safe",
            "सिक्योरिटी",
            "रिस्क",
        ),
        True,
    ),
    (
        "timeline_deadline",
        "Timeline & deadlines",
        (
            "deadline",
            "timeline",
            "delay",
            "delayed",
            "late",
            "urgent",
            "delivery date",
            "kab tak",
            "कब तक",
            "by friday",
            "by monday",
            "next week",
        ),
        True,
    ),
    (
        "technical_issue",
        "Technical / reliability issue",
        (
            "error",
            "bug",
            "crash",
            "broken",
            "not working",
            "slow",
            "latency",
            "downtime",
            "performance",
            "fail",
            "failed",
            "problem",
            "issue",
            "एरर",
            "बग",
        ),
        True,
    ),
    (
        "refund_cancellation",
        "Cancellation & refund",
        (
            "refund",
            "cancel",
            "cancellation",
            "money back",
            "return",
            "रद्द",
            "रिफंड",
            "कैंसल",
        ),
        True,
    ),
    (
        "scope_change",
        "Scope & requirements",
        (
            "scope",
            "change request",
            "out of scope",
            "extra feature",
            "additional work",
            "architecture",
            "migration",
            "monolith",
            "microservice",
        ),
        False,
    ),
]

_AMOUNT_RE = re.compile(
    r"(?i)(?:₹|rs\.?|inr|\$|usd)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lac|lakh|crore|cr|million|m)\b)?"
    r"|\b\d[\d,]*(?:\.\d+)?\s*(?:%|(?:percent|per\s+cent|rs\.?|inr|usd|rupees|lakh|lakhs|crore|crores)\b)"
)

_DATE_RE = re.compile(
    r"(?i)\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|"
    r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|"
    r"\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|"
    r"today|tomorrow|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|"
    r"this\s+(?:week|month|friday))\b|कल|आज|अगले\s+हफ्ते"
)

_DEADLINE_RE = re.compile(
    r"(?i)\b(?:by|before|within|deadline(?:\s+is)?|due(?:\s+on|\s+by)?)\s+"
    r"(?:\d+\s+(?:hours?|days?|weeks?|months?)|"
    r"(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|"
    r"tomorrow|today|end\s+of\s+(?:day|week|month)|EOD|EOW|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)"
)


def truncate_words(text: str, max_words: int = MAX_SUMMARY_WORDS) -> str:
    """Truncate ``text`` cleanly to at most ``max_words`` words."""
    words = text.split()
    if len(words) <= max_words:
        return " ".join(words)
    return " ".join(words[:max_words])


def _append_unique(target: list[str], item: str, max_items: int = 20) -> None:
    clean = item.strip()
    if not clean:
        return
    lowered = {existing.lower() for existing in target}
    if clean.lower() not in lowered:
        target.append(clean)
        if len(target) > max_items:
            del target[0]


@dataclass
class OpenIssue:
    """A linked conversation issue spanning one or more turns."""

    type: str
    first_turn: int
    last_turn: int
    summary: str
    resolved: bool = False

    def to_dict(self) -> dict[str, Any]:
        """Convert to a plain dictionary matching the Section 6 schema."""
        return {
            "type": self.type,
            "first_turn": self.first_turn,
            "last_turn": self.last_turn,
            "summary": self.summary,
            "resolved": self.resolved,
        }


@dataclass
class ObjectionRecord:
    """Tracks an objection raised by the other speaker and whether it was addressed."""

    issue_type: str
    first_turn: int
    last_turn: int
    summary: str
    addressed: bool = False
    addressed_at_turn: int | None = None
    operator_responded_after: bool = False


@dataclass
class DetectedEntities:
    """Entities extracted from conversation turns."""

    competitors: list[str] = field(default_factory=list)
    products: list[str] = field(default_factory=list)
    amounts: list[str] = field(default_factory=list)
    dates: list[str] = field(default_factory=list)
    deadlines: list[str] = field(default_factory=list)


@dataclass
class ContextState:
    """Complete rolling conversation state used to build grounded prompts."""

    turn_count: int = 0
    current_topic: str = "General inquiry"
    open_issues: list[OpenIssue] = field(default_factory=list)
    objections_raised: list[ObjectionRecord] = field(default_factory=list)
    entities: DetectedEntities = field(default_factory=DetectedEntities)
    customer_wants: list[str] = field(default_factory=list)
    shown_suggestion_ids: list[str] = field(default_factory=list)
    summary: str = ""
    last_summary_turn: int = 0


class ContextEngine:
    """Updates ``ContextState`` after each final utterance and LLM response."""

    def __init__(
        self,
        competitors: list[str] | None = None,
        products: list[str] | None = None,
        low_memory_mode: bool = False,
        llm_summary_enabled: bool = False,
    ) -> None:
        self._lock = threading.Lock()
        self._competitors = list(competitors or [])
        self._products = list(products or [])
        self._low_memory_mode = low_memory_mode
        self._llm_summary_enabled = llm_summary_enabled
        self._state = ContextState()
        self._recent_turns: list[tuple[str, str]] = []
        self._turn_ids: list[str] = []
        self._llm_topic_set = False
        self._llm_summary_turn = -1

    @property
    def state(self) -> ContextState:
        """Return the current context state."""
        with self._lock:
            return self._state

    def set_pack_entities(
        self,
        competitors: list[str] | None = None,
        products: list[str] | None = None,
    ) -> None:
        """Update competitor and product entity lists when switching knowledge packs."""
        with self._lock:
            self._competitors = list(competitors or [])
            self._products = list(products or [])

    def reset(self) -> None:
        """Reset conversation state for a brand new call session."""
        with self._lock:
            self._state = ContextState()
            self._recent_turns.clear()
            self._turn_ids.clear()
            self._llm_topic_set = False
            self._llm_summary_turn = -1

    def record_shown_suggestion(self, suggestion_id: str) -> None:
        """Record a shown suggestion/card ID to prevent repeating it."""
        with self._lock:
            _append_unique(
                self._state.shown_suggestion_ids, suggestion_id, max_items=100
            )

    def should_request_llm_summary(self) -> bool:
        """Return True every 10 utterances only when LLM summary is explicitly enabled."""
        with self._lock:
            if not self._llm_summary_enabled or self._low_memory_mode:
                return False
            if self._state.turn_count == 0:
                return False
            return (self._state.turn_count - self._state.last_summary_turn) >= 10

    def apply_llm_output(
        self,
        topic: str | None = None,
        customer_need: str | None = None,
        shown_id: str | None = None,
    ) -> None:
        """Incorporate structured context fields returned by the local LLM."""
        with self._lock:
            if topic and topic.strip():
                self._state.current_topic = topic.strip()
                self._llm_topic_set = True
            if customer_need and customer_need.strip():
                _append_unique(
                    self._state.customer_wants,
                    redact_sensitive_text(customer_need.strip()),
                    max_items=10,
                )
            if shown_id:
                _append_unique(
                    self._state.shown_suggestion_ids,
                    shown_id,
                    max_items=100,
                )

    def apply_llm_summary(self, summary_text: str) -> None:
        """Store an LLM-generated rolling summary, capped strictly at 120 words."""
        cleaned = truncate_words(redact_sensitive_text(summary_text), MAX_SUMMARY_WORDS)
        if not cleaned:
            return
        with self._lock:
            self._state.summary = cleaned
            self._state.last_summary_turn = self._state.turn_count
            self._llm_summary_turn = self._state.turn_count

    def _update_objection_resolution_locked(
        self,
        speaker: str,
        matched_types: set[str],
        turn: int,
    ) -> None:
        if speaker == "you":
            for obj in self._state.objections_raised:
                if not obj.addressed:
                    obj.operator_responded_after = True
            return

        for obj in self._state.objections_raised:
            if (
                not obj.addressed
                and obj.operator_responded_after
                and obj.issue_type not in matched_types
            ):
                obj.addressed = True
                obj.addressed_at_turn = turn - 1
                for issue in self._state.open_issues:
                    if issue.type == obj.issue_type:
                        issue.resolved = True

    def process_utterance(
        self,
        utterance: Utterance,
        hinted_intents: list[str] | None = None,
    ) -> ContextState:
        """Update context state from a final utterance and return the updated state."""
        if not utterance.is_final:
            return self.state

        clean_text = redact_sensitive_text(
            utterance.normalized_text or utterance.text
        ).strip()
        if not clean_text:
            return self.state

        with self._lock:
            self._state.turn_count += 1
            turn = self._state.turn_count
            label = "YOU" if utterance.speaker == "you" else "OTHER"
            self._recent_turns.append((label, clean_text))
            self._turn_ids.append(utterance.id)
            if len(self._recent_turns) > 12:
                del self._recent_turns[0]
                del self._turn_ids[0]

            self._extract_entities_locked(clean_text)
            matched_issues = self._detect_issues_locked(clean_text, hinted_intents)
            matched_types = {issue_type for issue_type, _, _ in matched_issues}
            self._update_objection_resolution_locked(
                utterance.speaker, matched_types, turn
            )

            for issue_type, topic_label, is_objection in matched_issues:
                self._link_issue_locked(issue_type, turn, clean_text)
                if utterance.speaker == "other" and is_objection:
                    self._record_objection_locked(issue_type, turn, clean_text)
                if not self._llm_topic_set:
                    self._state.current_topic = topic_label

            # Regenerate rules-based fallback summary if LLM summary hasn't run recently.
            if self._llm_summary_turn < self._state.turn_count:
                self._state.summary = self._build_fallback_summary_locked()

            return self._state

    def replace_utterance_text(self, utterance: Utterance) -> None:
        """Retroactively overwrite redacted utterance text in turns, entities, and summary (D2)."""
        safe_text = redact_sensitive_text(
            utterance.normalized_text or utterance.text
        ).strip()
        label = "YOU" if utterance.speaker == "you" else "OTHER"
        with self._lock:
            for idx, uid in enumerate(self._turn_ids):
                if uid == utterance.id:
                    self._recent_turns[idx] = (label, safe_text)
            for issue in self._state.open_issues:
                issue.summary = redact_sensitive_text(issue.summary)
            for obj in self._state.objections_raised:
                obj.summary = redact_sensitive_text(obj.summary)
            self._state.entities.amounts = [
                amt
                for amt in self._state.entities.amounts
                if not any(tag in redact_sensitive_text(amt) for tag in ("[REDACTED",))
            ]
            self._state.summary = self._build_fallback_summary_locked()

    def _extract_entities_locked(self, text: str) -> None:
        lowered = text.lower()
        for comp in self._competitors:
            if re.search(rf"(?<!\w){re.escape(comp.lower())}(?!\w)", lowered):
                _append_unique(self._state.entities.competitors, comp)
        for prod in self._products:
            if re.search(rf"(?<!\w){re.escape(prod.lower())}(?!\w)", lowered):
                _append_unique(self._state.entities.products, prod)

        for match in _AMOUNT_RE.finditer(text):
            _append_unique(self._state.entities.amounts, match.group(0))
        for match in _DATE_RE.finditer(text):
            _append_unique(self._state.entities.dates, match.group(0))
        for match in _DEADLINE_RE.finditer(text):
            _append_unique(self._state.entities.deadlines, match.group(0))

    @staticmethod
    def _detect_issues_locked(
        text: str,
        hinted_intents: list[str] | None,
    ) -> list[tuple[str, str, bool]]:
        lowered = text.lower()
        found: list[tuple[str, str, bool]] = []
        seen: set[str] = set()

        for issue_type, topic_label, patterns, is_objection in _ISSUE_PATTERNS:
            if any(pat in lowered for pat in patterns):
                found.append((issue_type, topic_label, is_objection))
                seen.add(issue_type)

        # Map pack-level intents onto the same canonical issue buckets where applicable.
        intent_aliases = {
            "pricing_concern": ("price_budget", "Pricing & budget", True),
            "negotiation": ("price_budget", "Pricing & budget", True),
            "existing_product_objection": (
                "existing_product",
                "Existing product / competitor",
                True,
            ),
            "customer_rejection": ("customer_rejection", "Customer rejection", True),
        }
        for intent in hinted_intents or []:
            mapped = intent_aliases.get(intent)
            if mapped and mapped[0] not in seen:
                found.append(mapped)
                seen.add(mapped[0])

        return found

    def _link_issue_locked(self, issue_type: str, turn: int, text: str) -> None:
        snippet = text if len(text) <= 80 else text[:77] + "..."
        for issue in self._state.open_issues:
            if issue.type == issue_type:
                issue.last_turn = turn
                issue.resolved = False
                if snippet.lower() not in issue.summary.lower():
                    combined = f"{issue.summary}; {snippet}"
                    issue.summary = (
                        combined if len(combined) <= 180 else combined[:177] + "..."
                    )
                return

        self._state.open_issues.append(
            OpenIssue(
                type=issue_type,
                first_turn=turn,
                last_turn=turn,
                summary=snippet,
                resolved=False,
            )
        )

    def _record_objection_locked(self, issue_type: str, turn: int, text: str) -> None:
        snippet = text if len(text) <= 80 else text[:77] + "..."
        for obj in self._state.objections_raised:
            if obj.issue_type == issue_type and not obj.addressed:
                obj.last_turn = turn
                obj.operator_responded_after = False
                if snippet.lower() not in obj.summary.lower():
                    combined = f"{obj.summary}; {snippet}"
                    obj.summary = (
                        combined if len(combined) <= 180 else combined[:177] + "..."
                    )
                return

        self._state.objections_raised.append(
            ObjectionRecord(
                issue_type=issue_type,
                first_turn=turn,
                last_turn=turn,
                summary=snippet,
                addressed=False,
                operator_responded_after=False,
            )
        )

    def _build_fallback_summary_locked(self) -> str:
        parts: list[str] = [f"Topic: {self._state.current_topic}."]
        active_issues = [i for i in self._state.open_issues if not i.resolved]
        if active_issues:
            issue_str = "; ".join(f"{i.type} ({i.summary})" for i in active_issues[:3])
            parts.append(f"Open issues: {issue_str}.")
        if self._state.customer_wants:
            parts.append(f"Needs: {', '.join(self._state.customer_wants[:3])}.")
        if self._recent_turns:
            recent = " | ".join(f"{spk}: {txt}" for spk, txt in self._recent_turns[-3:])
            parts.append(f"Recent: {recent}")
        return truncate_words(" ".join(parts), MAX_SUMMARY_WORDS)
