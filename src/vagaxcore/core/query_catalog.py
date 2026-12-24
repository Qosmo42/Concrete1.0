"""Resolve bilingual PT/EN search catalogs and domain evidence for any pack."""
from __future__ import annotations

import functools
import re
import unicodedata
from typing import Any

from vagaxcore.core.areas import active_area, query_catalog, title_evidence


def _append_unique(values: list[str], seen: set[str], value: object) -> None:
    term = " ".join(str(value or "").split())
    key = term.casefold()
    if term and key not in seen:
        seen.add(key)
        values.append(term)


def queries_for_source(config: dict[str, Any], source: str) -> list[str]:
    """Return source-enabled PT/EN query terms, falling back to flat queries."""
    search = config.get("search", {})
    area = active_area(config)
    catalog = query_catalog(area) if area else search.get("query_pairs")
    if not catalog:
        values: list[str] = []
        seen: set[str] = set()
        for term in search.get("queries", []):
            _append_unique(values, seen, term)
        return values

    source_config = config.get("sources", {}).get(source, {})
    tiers = source_config.get("query_tiers")
    if not tiers:
        selected_tracks = [str(t).strip().lower() for t in ((config.get("profile") or {}).get("selected_tracks") or [])]
        security_only = selected_tracks == ["security"]
        if search.get("only_internships"):
            if security_only and "security_internship" in catalog:
                tiers = ["security_internship"]
            elif "internship" in catalog:
                tiers = ["internship", "core"]
            else:
                tiers = list(catalog)
        elif security_only and "security" in catalog:
            tiers = ["security"]
        else:
            tiers = [t for t in catalog if t != "security_internship"] or list(catalog)
    languages = source_config.get("languages", ["pt", "en"])
    values = []
    seen = set()
    for tier in tiers:
        for pair in catalog.get(tier, []):
            if isinstance(pair, dict):
                for language in ("pt", "en"):
                    if language in languages:
                        _append_unique(values, seen, pair.get(language))
            else:
                _append_unique(values, seen, pair)
    return values


def or_groups(terms: list[str], size: int) -> list[str]:
    """Join terms into boolean OR searches of at most ``size`` terms each."""
    if size <= 1:
        return list(terms)
    quoted = [f'"{term}"' if " " in term else term for term in terms]
    return [" OR ".join(quoted[i : i + size]) for i in range(0, len(quoted), size)]


def all_domain_terms(config: dict[str, Any]) -> list[str]:
    """Return all catalog aliases across every tier."""
    catalog = config.get("search", {}).get("query_pairs")
    if not catalog:
        return queries_for_source(config, "")
    values: list[str] = []
    seen: set[str] = set()
    for pairs in catalog.values():
        for pair in pairs:
            if isinstance(pair, dict):
                _append_unique(values, seen, pair.get("pt"))
                _append_unique(values, seen, pair.get("en"))
            else:
                _append_unique(values, seen, pair)
    return values


def _fold(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text)
    normalized = normalized.encode("ascii", "ignore").decode("ascii")
    return " ".join(normalized.casefold().split())


_fold_term = functools.lru_cache(maxsize=8192)(_fold)
_fold_document = functools.lru_cache(maxsize=16)(_fold)


def _normalize(value: object) -> str:
    """Fold case and accents, caching the short terms and the last few job texts."""
    text = str(value or "")
    return _fold_term(text) if len(text) <= 100 else _fold_document(text)


@functools.lru_cache(maxsize=4096)
def _term_pattern(term: str) -> tuple[str, re.Pattern[str] | None]:
    normalized_term = _normalize(term)
    if not normalized_term:
        return "", None
    return normalized_term, re.compile(rf"(?<![a-z0-9]){re.escape(normalized_term)}(?![a-z0-9])")


def _contains(text: str, term: object) -> bool:
    normalized_term, pattern = _term_pattern(str(term or ""))
    if pattern is None or normalized_term not in text:
        return False
    return bool(pattern.search(text))


def _synonyms(config: dict[str, Any]) -> dict[str, set[str]]:
    index: dict[str, set[str]] = {}
    for group in config.get("synonyms") or []:
        terms = {_normalize(term) for term in group if str(term).strip()}
        for term in terms:
            index.setdefault(term, set()).update(terms)
    return index


def skill_vocabulary(config: dict[str, Any]) -> list[str]:
    """Return every skill the pack can name: keywords plus the tools of each family."""
    values: list[str] = []
    seen: set[str] = set()
    for group in ("keywords", "skill_families"):
        for terms in (config.get(group) or {}).values():
            for term in terms or []:
                _append_unique(values, seen, term)
    return values


def resume_vocabulary(config: dict[str, Any]) -> list[str]:
    """Return what a resume can evidence: every skill plus the known certifications."""
    values: list[str] = []
    seen: set[str] = set()
    for term in (*skill_vocabulary(config), *(config.get("certifications") or [])):
        _append_unique(values, seen, term)
    return values


def with_umbrella_skills(skills: list[str], config: dict[str, Any]) -> list[str]:
    """Add the umbrella skills evidenced by ``skills`` (Wazuh evidences SIEM, not QRadar)."""
    synonyms = _synonyms(config)
    families = config.get("skill_families") or {}
    result = list(skills)
    known: set[str] = set()
    for skill in result:
        name = _normalize(skill)
        known |= synonyms.get(name, {name})
        for umbrella, tools in families.items():
            if _normalize(umbrella) not in known and any(_normalize(tool) in known for tool in tools or []):
                result.append(str(umbrella))
                known |= synonyms.get(_normalize(umbrella), {_normalize(umbrella)})
    return result


class SkillMatcher:
    """Find skills named in a text, telling apart names that overlap or are common words."""

    def __init__(self, config: dict[str, Any]) -> None:
        self._config = config
        self._synonyms = _synonyms(config)
        self._names = {_normalize(term) for term in resume_vocabulary(config)} | set(self._synonyms)
        self._names |= {_normalize(phrase) for phrase in config.get("ignored_phrases") or []}
        self._context = {
            _normalize(term): [_normalize(hint) for hint in hints or []]
            for term, hints in (config.get("ambiguous_terms") or {}).items()
        }
        self._longer: dict[str, list[str]] = {}

    def _longer_names(self, name: str) -> list[str]:
        """Longer names that contain ``name`` but are a different skill (React Native vs React)."""
        if name not in self._longer:
            own = self._synonyms.get(name, {name})
            self._longer[name] = sorted(
                (
                    other
                    for other in self._names - own
                    if _contains(other, name)
                    and not own & {_normalize(term) for term in with_umbrella_skills([other], self._config)}
                ),
                key=len,
                reverse=True,
            )
        return self._longer[name]

    def count(self, text: str, term: str) -> int:
        """Count mentions of exactly ``term`` in ``text``."""
        name, pattern = _term_pattern(term)
        folded = _normalize(text)
        if pattern is None or name not in folded:
            return 0
        hints = self._context.get(name)
        if hints and not any(_contains(folded, hint) for hint in hints):
            return 0
        for other in self._longer_names(name):
            _, other_pattern = _term_pattern(other)
            if other_pattern is not None and other in folded:
                folded = other_pattern.sub(" ", folded)
        return len(pattern.findall(folded))

    def names(self, text: str, term: str) -> bool:
        """Whether ``text`` names ``term`` or one of its synonyms."""
        name = _normalize(term)
        return any(self.count(text, alias) for alias in self._synonyms.get(name, {name}))


def relevance_groups(config: dict[str, Any]) -> list[list[str]]:
    """Group related terms to decide whether a job belongs to the area, never to prove a skill."""
    synonyms = _synonyms(config)
    groups = [[str(term) for term in group] for group in config.get("synonyms") or []]
    families = [(umbrella, *(tools or [])) for umbrella, tools in (config.get("skill_families") or {}).items()]
    for terms in (*families, *(config.get("related_terms") or [])):
        related: set[str] = set()
        for term in terms:
            related |= synonyms.get(_normalize(term), {_normalize(term)})
        groups.append(sorted(related))
    return groups


def domain_evidence(job: dict[str, Any], config: dict[str, Any]) -> list[dict[str, str]]:
    """Return catalog aliases evidenced in a job's title or description."""
    area = active_area(config)
    if area:
        # Description-only matches stay subject to ``min_score``.
        return [{"tier": "area", "term": term} for term in title_evidence(job, area)]
    catalog = config.get("search", {}).get("query_pairs") or {}
    text = _normalize(f"{job.get('title', '')} {job.get('description', '')}")
    synonyms = _synonyms({"synonyms": relevance_groups(config)})
    evidence: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for tier, pairs in catalog.items():
        for pair in pairs:
            aliases = pair.values() if isinstance(pair, dict) else [pair]
            for alias in aliases:
                normalized_alias = _normalize(alias)
                if "trainee" in normalized_alias:
                    continue
                key = (str(tier), normalized_alias)
                variants = synonyms.get(normalized_alias, {normalized_alias})
                if key in seen or not any(_contains(text, variant) for variant in variants):
                    continue
                seen.add(key)
                evidence.append({"tier": str(tier), "term": str(alias)})
    return evidence


def ecosystem_gaps(evidence: list[dict[str, str]], config: dict[str, Any]) -> list[str]:
    """List matched ecosystem terms not supported by confirmed candidate skills."""
    skills = with_umbrella_skills(config.get("candidate", {}).get("skills", []), config)
    confirmed = [_normalize(skill) for skill in skills]
    synonyms = _synonyms(config)
    gaps: list[str] = []
    seen: set[str] = set()
    for match in evidence:
        if match.get("tier") != "ecosystem":
            continue
        term = str(match.get("term", ""))
        normalized_term = _normalize(term)
        variants = synonyms.get(normalized_term, {normalized_term})
        is_confirmed = any(
            variant == skill or variant in skill or skill in variant
            for variant in variants
            for skill in confirmed
            if skill and variant
        )
        if normalized_term and not is_confirmed and normalized_term not in seen:
            seen.add(normalized_term)
            gaps.append(term)
    return gaps
