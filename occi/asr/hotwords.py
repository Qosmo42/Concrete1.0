"""Contextual ASR hotword extraction, custom term merging, and 60s intent boosting.

Builds bounded hotword lists (<= 300 entries) strictly from curated pack
manifests and user custom files -- never from raw transcript text or secrets.
"""

from __future__ import annotations

import os
import re
import time
from dataclasses import dataclass
from pathlib import Path

from occi.asr.engine import Hotword
from occi.packs.loader import KnowledgeCard, KnowledgePack, is_placeholder_fact

DEFAULT_HOTWORD_CAP = 300
DEFAULT_BOOST_SCORE = 1.5
DEFAULT_SESSION_BOOST = 2.0
DEFAULT_SESSION_TTL_S = 60.0

_TOKEN_CLEAN_RE = re.compile(r"[^A-Za-z\s]")
_ALLOWED_SHORT_ACRONYMS = frozenset(
    {"emi", "kyc", "otp", "pin", "gst", "pan", "upi", "noc", "api", "sql", "ci", "cd"}
)
_STATIC_FINANCE_TECH_TERMS: tuple[str, ...] = (
    "annual fee",
    "joining fee",
    "cashback",
    "credit card",
    "debit card",
    "reward points",
    "fee waiver",
    "late fee",
    "hidden charges",
    "lounge access",
    "video kyc",
    "balance transfer",
    "credit limit",
    "cibil score",
    "microservices",
    "monolith",
    "latency",
    "rollback",
)


def default_custom_hotwords_path() -> Path:
    """Return ``%APPDATA%\\OCCI\\hotwords_custom.txt`` cleanly on Windows."""
    appdata = os.environ.get("APPDATA")
    base = Path(appdata) if appdata else Path.home() / "AppData" / "Roaming"
    return base / "OCCI" / "hotwords_custom.txt"


def _clean_phrase(raw: str) -> str:
    cleaned = _TOKEN_CLEAN_RE.sub(" ", raw).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned


def _is_usable_phrase(phrase: str) -> bool:
    if not phrase or not phrase.isascii():
        return False
    low = phrase.lower()
    if low.startswith("placeholder") or "verify before quoting" in low:
        return False
    words = low.split()
    if len(words) > 4:
        return False
    return not (len(words) == 1 and len(low) < 3 and low not in _ALLOWED_SHORT_ACRONYMS)


def extract_card_hotwords(card: KnowledgeCard) -> list[str]:
    """Extract candidate domain terms from one card's title and non-placeholder facts."""
    terms: list[str] = []
    for fact in card.facts:
        if is_placeholder_fact(fact):
            continue
        for chunk in re.split(r"[,.;:/()]+", fact):
            cleaned = _clean_phrase(chunk)
            if _is_usable_phrase(cleaned):
                terms.append(cleaned)
    for chunk in re.split(r"[,.;:/()-]+", card.title):
        cleaned = _clean_phrase(chunk)
        if _is_usable_phrase(cleaned):
            terms.append(cleaned)
    return terms


def build_pack_hotwords(
    pack: KnowledgePack,
    *,
    default_boost: float = DEFAULT_BOOST_SCORE,
    max_entries: int = DEFAULT_HOTWORD_CAP,
) -> list[Hotword]:
    """Build a deduplicated, bounded hotword list for ``pack`` (capped at ``max_entries``)."""
    ordered_keys: dict[str, Hotword] = {}

    def _add(phrase: str, boost: float, source: str) -> None:
        cleaned = _clean_phrase(phrase)
        if not _is_usable_phrase(cleaned):
            return
        key = cleaned.lower()
        if key in ordered_keys or len(ordered_keys) >= max_entries:
            return
        ordered_keys[key] = Hotword(phrase=cleaned, boost=float(boost), source=source)

    # 1. Active product/plan names first, then rules and card terms, then competitors.
    for group_name, group_items in pack.manifest.entities.items():
        if group_name != "competitors":
            for entity in group_items:
                _add(entity, default_boost + 0.1, "pack_entity")

    # 2. Pack rule patterns (excluding regexes & boilerplate).
    for rule in pack.manifest.rules:
        for pat in rule.patterns:
            if pat.startswith("re:"):
                continue
            _add(pat, default_boost, "pack_rule")

    # 3. Curated card terms.
    for card in pack.cards:
        for term in extract_card_hotwords(card):
            _add(term, default_boost, f"card:{card.intent}")

    # 4. Competitor brand names and shared business vocabulary fill remaining cap.
    for entity in pack.manifest.entities.get("competitors", []):
        _add(entity, default_boost + 0.1, "pack_entity")

    for term in _STATIC_FINANCE_TECH_TERMS:
        _add(term, default_boost, "domain_vocab")

    return list(ordered_keys.values())[:max_entries]


def parse_hotwords_file(
    path: Path,
    *,
    default_boost: float = DEFAULT_BOOST_SCORE,
    source: str = "file",
) -> list[Hotword]:
    """Parse ``PHRASE [:BOOST]`` lines from a sherpa-style hotwords file."""
    if not path.is_file():
        return []
    entries: list[Hotword] = []
    for raw_line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        boost = float(default_boost)
        phrase = line
        if " :" in line:
            head, tail = line.rsplit(" :", 1)
            try:
                boost = float(tail.strip())
                phrase = head.strip()
            except ValueError:
                phrase = line
        cleaned = _clean_phrase(phrase)
        if _is_usable_phrase(cleaned):
            entries.append(Hotword(phrase=cleaned, boost=boost, source=source))
    return entries


def load_pack_hotwords(
    pack: KnowledgePack,
    *,
    pack_dir: Path | None = None,
    custom_path: Path | None = None,
    default_boost: float = DEFAULT_BOOST_SCORE,
    max_entries: int = DEFAULT_HOTWORD_CAP,
) -> list[Hotword]:
    """Load ``packs/<pack>/hotwords.txt`` (or build dynamically) + user custom terms."""
    folder = pack_dir or pack.folder
    merged: dict[str, Hotword] = {}

    if folder is not None and (folder / "hotwords.txt").is_file():
        base_list = parse_hotwords_file(
            folder / "hotwords.txt",
            default_boost=default_boost,
            source="pack_file",
        )
    else:
        base_list = build_pack_hotwords(
            pack,
            default_boost=default_boost,
            max_entries=max_entries,
        )

    for hw in base_list:
        key = hw.phrase.lower()
        if key not in merged and len(merged) < max_entries:
            merged[key] = hw

    custom_file = custom_path or default_custom_hotwords_path()
    for hw in parse_hotwords_file(
        custom_file,
        default_boost=default_boost,
        source="user_custom",
    ):
        key = hw.phrase.lower()
        if key in merged or len(merged) < max_entries:
            merged[key] = hw

    return list(merged.values())[:max_entries]


def format_hotwords_lines(hotwords: list[Hotword]) -> str:
    """Serialize hotwords into sherpa-onnx UTF-8 text format (``PHRASE :score``)."""
    lines = [
        f"{hw.phrase.strip().upper()} :{hw.boost:.2f}"
        for hw in hotwords
        if hw.phrase.strip()
    ]
    return "\n".join(lines) + ("\n" if lines else "")


@dataclass
class _BoostState:
    phrase: str
    expires_at_s: float
    boost: float


class HotwordSessionManager:
    """Maintains base hotwords plus 60-second temporary boost for detected intents."""

    def __init__(
        self,
        pack: KnowledgePack,
        *,
        base_hotwords: list[Hotword],
        max_entries: int = DEFAULT_HOTWORD_CAP,
        session_boost: float = DEFAULT_SESSION_BOOST,
        ttl_seconds: float = DEFAULT_SESSION_TTL_S,
    ) -> None:
        self._pack = pack
        self._base = list(base_hotwords)[:max_entries]
        self._max_entries = max(1, int(max_entries))
        self._session_boost = float(session_boost)
        self._ttl_seconds = float(ttl_seconds)
        self._active_boosts: dict[str, _BoostState] = {}

    def record_intent(
        self,
        intent: str,
        *,
        now_s: float | None = None,
    ) -> list[Hotword]:
        """Raise boost of domain terms linked to ``intent`` for ``ttl_seconds``."""
        ts = time.monotonic() if now_s is None else float(now_s)
        expires = ts + self._ttl_seconds
        intent_terms: list[str] = []

        for rule in self._pack.manifest.rules:
            if rule.intent == intent:
                for pat in rule.patterns:
                    if not pat.startswith("re:"):
                        cleaned = _clean_phrase(pat)
                        if _is_usable_phrase(cleaned):
                            intent_terms.append(cleaned)
        for card in self._pack.cards:
            if card.intent == intent:
                intent_terms.extend(extract_card_hotwords(card))

        for phrase in intent_terms:
            key = phrase.lower()
            if (
                len(self._active_boosts) < self._max_entries
                or key in self._active_boosts
            ):
                self._active_boosts[key] = _BoostState(
                    phrase=phrase,
                    expires_at_s=expires,
                    boost=self._session_boost,
                )
        return self.active_hotwords(now_s=ts)

    def active_hotwords(self, *, now_s: float | None = None) -> list[Hotword]:
        """Return bounded active hotwords with expired dynamic boosts evicted."""
        ts = time.monotonic() if now_s is None else float(now_s)
        expired = [k for k, st in self._active_boosts.items() if ts > st.expires_at_s]
        for k in expired:
            del self._active_boosts[k]

        merged: dict[str, Hotword] = {}
        # Boosted intent terms first so they never get truncated below the cap.
        for key, st in self._active_boosts.items():
            if len(merged) >= self._max_entries:
                break
            merged[key] = Hotword(
                phrase=st.phrase,
                boost=st.boost,
                source="dynamic_intent",
            )
        for hw in self._base:
            key = hw.phrase.lower()
            if key in merged:
                if hw.boost > merged[key].boost:
                    merged[key] = hw
            elif len(merged) < self._max_entries:
                merged[key] = hw
        return list(merged.values())[: self._max_entries]
