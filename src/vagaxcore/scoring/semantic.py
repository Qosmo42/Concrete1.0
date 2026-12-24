"""Explainable, local semantic concept matching for jobs and candidate evidence."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml


@dataclass(frozen=True)
class SemanticMatch:
    concept: str
    matched_alias: str
    source: str
    evidence: str
    confidence: float


@lru_cache(maxsize=4096)
def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", text.lower()).strip()


def _contains_phrase(text: str, phrase: str) -> bool:
    normalized_text = _normalize(text)
    normalized_phrase = _normalize(phrase)
    if not normalized_phrase:
        return False
    return bool(re.search(r"(?<!\w)" + re.escape(normalized_phrase) + r"(?!\w)", normalized_text))


@lru_cache(maxsize=4)
def _load_profile_cached(profile_path: str) -> dict[str, Any]:
    with Path(profile_path).open(encoding="utf-8") as handle:
        return yaml.safe_load(handle) or {}


def load_profile(path: Path) -> dict[str, Any]:
    return _load_profile_cached(str(path))


def infer_matches(job_text: str, profile: dict[str, Any] | None = None) -> list[SemanticMatch]:
    """Return concepts explicitly supported by candidate evidence."""
    data = profile or {}
    matches: list[SemanticMatch] = []
    for concept, definition in (data.get("concepts") or {}).items():
        if not isinstance(definition, dict):
            continue
        evidence_items = definition.get("evidence") or []
        if not evidence_items:
            continue
        aliases = definition.get("aliases") or []
        matched_alias = next((alias for alias in aliases if _contains_phrase(job_text, alias)), None)
        if not matched_alias:
            continue
        evidence = evidence_items[0]
        if not isinstance(evidence, dict):
            continue
        matches.append(
            SemanticMatch(
                concept=str(concept),
                matched_alias=str(matched_alias),
                source=str(evidence.get("source", "perfil")),
                evidence=str(evidence.get("text", "")),
                confidence=float(evidence.get("confidence", 0.85)),
            )
        )
    return matches
