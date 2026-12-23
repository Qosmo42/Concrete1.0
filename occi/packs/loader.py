"""Loader and Pydantic validator for OCCI industry knowledge packs.

Each pack resides in a folder under ``packs/<pack_id>/`` with a ``pack.json``
manifest and ``cards/*.json`` response cards. Invalid or corrupt files are
skipped with clear human-readable warnings so OCCI never crashes on bad packs.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field, ValidationError, field_validator

_LOGGER = logging.getLogger("occi.packs.loader")


class PackRule(BaseModel):
    """Keyword or regex patterns mapped to a pack intent."""

    intent: str = Field(min_length=1)
    patterns: list[str] = Field(min_length=1)
    priority: Literal["high", "normal", "low"] = "normal"
    require_entity_group: str | None = None


class PackManifest(BaseModel):
    """Validated metadata, intents, rules, and entity lists from ``pack.json``."""

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    version: str = Field(min_length=1)
    operator_role: str = "Conversation Specialist"
    release: bool = False
    intents: list[str] = Field(min_length=1)
    rules: list[PackRule] = Field(default_factory=list)
    entities: dict[str, list[str]] = Field(default_factory=dict)

    @field_validator("intents")
    @classmethod
    def _clean_intents(cls, value: list[str]) -> list[str]:
        cleaned = [item.strip() for item in value if item.strip()]
        if not cleaned:
            raise ValueError("Pack must declare at least one non-empty intent.")
        return cleaned


def is_placeholder_fact(text: str) -> bool:
    """Return True if ``text`` is an unverified placeholder awaiting owner values."""
    return "placeholder" in text.lower()


class KnowledgeCard(BaseModel):
    """Validated knowledge and approved-response card from ``cards/*.json``."""

    id: str = Field(min_length=1)
    intent: str = Field(min_length=1)
    title: str = Field(min_length=1)
    status: Literal["draft", "approved"] = "approved"
    facts: list[str] = Field(default_factory=list)
    approved_reply_en: str = Field(min_length=1)
    approved_reply_hi: str = Field(min_length=1)
    strategy: str = Field(min_length=1)
    do_not_say: list[str] = Field(default_factory=list)
    approved_by: str = Field(min_length=1)
    last_reviewed: str = Field(min_length=1)
    approved_at: str = ""

    def quotable_facts(self) -> list[str]:
        """Return only verified, non-placeholder facts safe to pass to the AI."""
        return [
            fact
            for fact in self.facts
            if fact and fact.strip() and not is_placeholder_fact(fact)
        ]


@dataclass
class KnowledgePack:
    """Loaded pack manifest paired with its validated cards and claim lexicon."""

    manifest: PackManifest
    cards: list[KnowledgeCard] = field(default_factory=list)
    folder: Path | None = None
    claims: dict[str, list[str]] = field(default_factory=dict)


def load_pack_claims(pack_dir: Path) -> tuple[dict[str, list[str]], list[str]]:
    """Load and validate optional ``claims.yaml`` claim trigger lexicon for a pack."""
    claims_path = pack_dir / "claims.yaml"
    if not claims_path.is_file():
        return {}, []
    try:
        raw = yaml.safe_load(claims_path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        return {}, [f"Invalid claims.yaml '{claims_path}': {exc}"]

    if raw is None:
        return {}, []
    if not isinstance(raw, dict):
        return {}, [f"Invalid claims.yaml '{claims_path}': expected mapping."]

    claim_map = (
        raw.get("claims", raw)
        if "claims" in raw and isinstance(raw.get("claims"), dict)
        else raw
    )
    if not isinstance(claim_map, dict):
        return {}, [
            f"Invalid claims.yaml '{claims_path}': claims section must be a mapping."
        ]

    cleaned: dict[str, list[str]] = {}
    for key, phrases in claim_map.items():
        if not isinstance(key, str) or not key.strip() or not isinstance(phrases, list):
            return {}, [f"Invalid claim entry '{key}' in '{claims_path}'."]
        clean_phrases = [str(p).strip() for p in phrases if str(p).strip()]
        if not clean_phrases:
            return {}, [
                f"Empty trigger phrase list for claim '{key}' in '{claims_path}'."
            ]
        cleaned[key.strip()] = clean_phrases
    return cleaned, []


@dataclass
class PackLoadResult:
    """All valid knowledge packs plus any warnings for skipped/corrupt files."""

    packs: dict[str, KnowledgePack] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def load_pack_folder(pack_dir: Path) -> tuple[KnowledgePack | None, list[str]]:
    """Load and validate a single knowledge pack folder."""
    warnings: list[str] = []
    manifest_path = pack_dir / "pack.json"
    if not manifest_path.is_file():
        return None, [f"Skipped folder '{pack_dir.name}': missing pack.json"]

    try:
        raw_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest = PackManifest.model_validate(raw_manifest)
    except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
        msg = f"Invalid pack manifest '{manifest_path}': {exc}"
        _LOGGER.warning(msg)
        return None, [msg]

    cards: list[KnowledgeCard] = []
    seen_ids: set[str] = set()
    cards_dir = pack_dir / "cards"
    if cards_dir.is_dir():
        for card_path in sorted(cards_dir.glob("*.json")):
            try:
                raw_card = json.loads(card_path.read_text(encoding="utf-8"))
                card = KnowledgeCard.model_validate(raw_card)
            except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
                msg = f"Skipped corrupt card '{card_path.name}' in pack '{manifest.id}': {exc}"
                _LOGGER.warning(msg)
                warnings.append(msg)
                continue

            if card.id in seen_ids:
                msg = f"Skipped duplicate card id '{card.id}' in '{card_path.name}'"
                _LOGGER.warning(msg)
                warnings.append(msg)
                continue

            seen_ids.add(card.id)
            cards.append(card)

    claims, claim_warnings = load_pack_claims(pack_dir)
    for msg in claim_warnings:
        _LOGGER.warning(msg)
        warnings.append(msg)

    return (
        KnowledgePack(manifest=manifest, cards=cards, folder=pack_dir, claims=claims),
        warnings,
    )


def load_all_packs(packs_dir: Path) -> PackLoadResult:
    """Discover, load, and validate all knowledge packs inside ``packs_dir``."""
    result = PackLoadResult()
    if not packs_dir.is_dir():
        result.warnings.append(f"Knowledge packs directory does not exist: {packs_dir}")
        return result

    for entry in sorted(packs_dir.iterdir()):
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        pack, warnings = load_pack_folder(entry)
        result.warnings.extend(warnings)
        if pack is None:
            continue
        if pack.manifest.id in result.packs:
            result.warnings.append(
                f"Duplicate pack id '{pack.manifest.id}' in '{entry.name}'; skipped."
            )
            continue
        result.packs[pack.manifest.id] = pack

    _LOGGER.info(
        "Loaded %d knowledge pack(s) with %d warning(s).",
        len(result.packs),
        len(result.warnings),
    )
    return result
