"""Fast keyword and regex intent rule matching for active knowledge packs."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from occi.packs.loader import PackManifest

_PRIORITY_RANK: dict[str, int] = {
    "low": 0,
    "normal": 1,
    "high": 2,
}


@dataclass(frozen=True)
class RuleMatch:
    """Intent matched by one or more patterns from the active pack."""

    intent: str
    matched_patterns: tuple[str, ...]
    priority: Literal["high", "normal", "low"] = "normal"

    @property
    def score(self) -> int:
        """Number of distinct patterns matched for this intent."""
        return len(self.matched_patterns)

    @property
    def priority_rank(self) -> int:
        """Numeric priority rank for deterministic sorting (high=2, normal=1, low=0)."""
        return _PRIORITY_RANK.get(self.priority, 1)


def _pattern_matches(text: str, lowered_text: str, pattern: str) -> bool:
    """Check whether a plain substring or ``re:<regex>`` pattern matches ``text``."""
    pat = pattern.strip()
    if not pat:
        return False
    if pat.startswith("re:"):
        raw_regex = pat[3:]
        try:
            return re.search(raw_regex, text, flags=re.IGNORECASE) is not None
        except re.error:
            return False

    needle = pat.lower()
    if needle.isascii() and needle.replace(" ", "").isalnum():
        # Respect word boundaries for ASCII words/phrases so 'fee' doesn't match 'coffee'.
        escaped = re.escape(needle)
        return (
            re.search(rf"(?<![A-Za-z0-9_]){escaped}(?![A-Za-z0-9_])", lowered_text)
            is not None
        )
    return needle in lowered_text


def _find_matching_entities(lowered_text: str, entities: list[str]) -> list[str]:
    """Return all entity names from ``entities`` present as whole words in text."""
    hits: list[str] = []
    for entity in entities:
        needle = entity.strip().lower()
        if not needle:
            continue
        if re.search(
            rf"(?<![A-Za-z0-9_]){re.escape(needle)}(?![A-Za-z0-9_])", lowered_text
        ):
            hits.append(entity.strip())
    return hits


def match_pack_rules(text: str, pack: PackManifest) -> list[RuleMatch]:
    """Return all matching ``RuleMatch`` entries for ``text`` against ``pack``."""
    if not text or not pack.rules:
        return []

    lowered = text.lower()
    intent_hits: dict[str, list[str]] = {}
    intent_priority: dict[str, Literal["high", "normal", "low"]] = {}

    for rule in pack.rules:
        required_hits: list[str] = []
        if rule.require_entity_group:
            group_entities = pack.entities.get(rule.require_entity_group, [])
            required_hits = _find_matching_entities(lowered, group_entities)
            if not required_hits:
                continue

        rule_matched = False
        for pat in rule.patterns:
            if _pattern_matches(text, lowered, pat):
                rule_matched = True
                hits = intent_hits.setdefault(rule.intent, [])
                if pat not in hits:
                    hits.append(pat)

        if rule_matched:
            for ent in required_hits:
                hits = intent_hits.setdefault(rule.intent, [])
                if ent not in hits:
                    hits.append(ent)
            prev_prio = intent_priority.get(rule.intent, "low")
            if _PRIORITY_RANK.get(rule.priority, 1) > _PRIORITY_RANK.get(prev_prio, 0):
                intent_priority[rule.intent] = rule.priority

    matches = [
        RuleMatch(
            intent=intent,
            matched_patterns=tuple(patterns),
            priority=intent_priority.get(intent, "normal"),
        )
        for intent, patterns in intent_hits.items()
    ]
    matches.sort(key=lambda m: (m.priority_rank, m.score), reverse=True)
    return matches


def extract_pack_entities(text: str, pack: PackManifest) -> list[str]:
    """Find entity names (competitors, products, etc.) mentioned in ``text``."""
    if not text or not pack.entities:
        return []
    lowered = text.lower()
    found: list[str] = []
    seen: set[str] = set()
    for values in pack.entities.values():
        for entity in values:
            needle = entity.strip().lower()
            if not needle or needle in seen:
                continue
            if re.search(
                rf"(?<![A-Za-z0-9_]){re.escape(needle)}(?![A-Za-z0-9_])", lowered
            ):
                seen.add(needle)
                found.append(entity.strip())
    return found
