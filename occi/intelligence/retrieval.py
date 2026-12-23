"""SQLite FTS5 knowledge card indexer and BM25 retriever.

Indexes all loaded knowledge packs into an in-memory SQLite FTS5 virtual table
(no embedding model required) and retrieves top-K relevant cards for the active
pack with rule-intent boosting and dismissed-card filtering.
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
from dataclasses import dataclass

from occi.events import Utterance
from occi.intelligence.rules import RuleMatch, extract_pack_entities, match_pack_rules
from occi.packs.loader import KnowledgeCard, KnowledgePack

_QUERY_TOKEN_RE = re.compile(r"[\w\u0900-\u097F]+")
_INTENT_MATCH_BOOST = 3.5
_HIGH_PRIORITY_INTENT_BOOST = 8.0

# Keep Devanagari matras, anusvara, visarga, nukta, and halant inside FTS5 tokens
# so SQLite unicode61 does not split Hindi words at combining vowel signs (D12).
_DEVANAGARI_COMBINING_TOKENCHARS = "".join(
    chr(cp)
    for cp in (
        *range(0x0900, 0x0904),
        *range(0x093A, 0x0950),
        *range(0x0951, 0x0958),
        0x0962,
        0x0963,
    )
)


@dataclass(frozen=True)
class RetrievedCard:
    """A retrieved knowledge card paired with its final ranking score."""

    card: KnowledgeCard
    score: float
    intent_boosted: bool


def build_fts_query(tokens: list[str]) -> str:
    """Build a safe SQLite FTS5 ``OR`` query from arbitrary token strings."""
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw_tok in tokens:
        for word in _QUERY_TOKEN_RE.findall(raw_tok):
            norm = word.strip().lower()
            # Filter single-character noise and FTS5 boolean keywords.
            if len(norm) < 2 or norm in {"and", "or", "not", "near"}:
                continue
            if norm not in seen:
                seen.add(norm)
                cleaned.append(f'"{norm}"')
    return " OR ".join(cleaned[:40])


def build_retrieval_query_text(
    recent_utterances: list[Utterance],
    rule_matches: list[RuleMatch],
    entities: list[str],
) -> list[str]:
    """Build query tokens from last Other + last 2 turns + rule intents + entities."""
    selected_texts: list[str] = []

    other_finals = [u for u in recent_utterances if u.speaker == "other" and u.is_final]
    if other_finals:
        last_other = other_finals[-1]
        selected_texts.append(last_other.normalized_text or last_other.text)

    for utt in recent_utterances[-2:]:
        txt = utt.normalized_text or utt.text
        if txt not in selected_texts:
            selected_texts.append(txt)

    for match in rule_matches:
        selected_texts.append(match.intent.replace("_", " "))
        selected_texts.extend(match.matched_patterns)

    selected_texts.extend(entities)

    tokens: list[str] = []
    for chunk in selected_texts:
        tokens.extend(_QUERY_TOKEN_RE.findall(chunk))
    return tokens


class KnowledgeRetriever:
    """In-memory SQLite FTS5 index over loaded knowledge pack cards."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(":memory:", check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._cards_by_key: dict[tuple[str, str], KnowledgeCard] = {}
        self._create_schema()

    def _create_schema(self) -> None:
        safe_tc = _DEVANAGARI_COMBINING_TOKENCHARS.replace("'", "''")
        with self._conn:
            self._conn.execute(f"""
                CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(
                    card_id UNINDEXED,
                    pack_id UNINDEXED,
                    intent,
                    title,
                    facts,
                    replies,
                    tokenize='unicode61 tokenchars ''{safe_tc}'''
                );
                """)

    def index_packs(self, packs: dict[str, KnowledgePack]) -> int:
        """Rebuild the FTS5 index from ``packs`` and return total indexed card count."""
        with self._lock, self._conn:
            self._conn.execute("DELETE FROM cards_fts")
            self._cards_by_key.clear()
            count = 0
            for pack_id, pack in packs.items():
                for card in pack.cards:
                    self._cards_by_key[(pack_id, card.id)] = card
                    facts_text = " ".join(card.facts)
                    replies_text = f"{card.approved_reply_en} {card.approved_reply_hi}"
                    intent_text = f"{card.intent} {card.intent.replace('_', ' ')}"
                    self._conn.execute(
                        """
                        INSERT INTO cards_fts(card_id, pack_id, intent, title, facts, replies)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            card.id,
                            pack_id,
                            intent_text,
                            card.title,
                            facts_text,
                            replies_text,
                        ),
                    )
                    count += 1
            return count

    def close(self) -> None:
        """Close the in-memory FTS5 database cleanly."""
        with self._lock:
            self._conn.close()

    def _query_fts_locked(
        self,
        pack_id: str,
        fts_query: str,
        dismissed: set[str],
        matched_intents: set[str],
        high_priority_intents: set[str],
    ) -> dict[str, RetrievedCard]:
        scored: dict[str, RetrievedCard] = {}
        if not fts_query:
            return scored
        rows = self._conn.execute(
            """
            SELECT card_id, -bm25(cards_fts, 2.0, 3.0, 2.0, 1.0) AS relevance
            FROM cards_fts
            WHERE pack_id = ? AND cards_fts MATCH ?
            ORDER BY relevance DESC
            LIMIT 25
            """,
            (pack_id, fts_query),
        ).fetchall()
        for row in rows:
            card_id = str(row["card_id"])
            if card_id in dismissed:
                continue
            card = self._cards_by_key.get((pack_id, card_id))
            if card is None:
                continue
            boosted = card.intent in matched_intents
            boost = (
                _HIGH_PRIORITY_INTENT_BOOST
                if card.intent in high_priority_intents
                else (_INTENT_MATCH_BOOST if boosted else 0.0)
            )
            scored[card_id] = RetrievedCard(
                card=card,
                score=float(row["relevance"]) + boost,
                intent_boosted=boosted,
            )
        return scored

    def _add_unmatched_intent_cards(
        self,
        pack: KnowledgePack,
        scored: dict[str, RetrievedCard],
        dismissed: set[str],
        matched_intents: set[str],
        high_priority_intents: set[str],
    ) -> None:
        for card in pack.cards:
            if card.id in dismissed or card.id in scored:
                continue
            if card.intent in matched_intents:
                boost = (
                    _HIGH_PRIORITY_INTENT_BOOST
                    if card.intent in high_priority_intents
                    else _INTENT_MATCH_BOOST
                )
                scored[card.id] = RetrievedCard(
                    card=card,
                    score=boost,
                    intent_boosted=True,
                )

    def retrieve(
        self,
        pack: KnowledgePack,
        recent_utterances: list[Utterance],
        top_k: int = 3,
        dismissed_card_ids: set[str] | None = None,
        include_dismissed: bool = False,
        extra_entities: list[str] | None = None,
    ) -> list[RetrievedCard]:
        """Retrieve top-K cards from ``pack`` ranked by BM25 + rule intent boost."""
        pack_id = pack.manifest.id
        dismissed = set() if include_dismissed else set(dismissed_card_ids or ())

        other_texts = [
            (u.normalized_text or u.text)
            for u in recent_utterances
            if u.speaker == "other" and u.is_final
        ]
        latest_other = other_texts[-1] if other_texts else ""
        combined_text = " ".join(
            (u.normalized_text or u.text) for u in recent_utterances[-3:]
        )

        rule_matches = match_pack_rules(latest_other or combined_text, pack.manifest)
        matched_intents = {m.intent for m in rule_matches}
        high_priority_intents = {m.intent for m in rule_matches if m.priority == "high"}
        pack_entities = extract_pack_entities(combined_text, pack.manifest)
        all_entities = list(pack_entities) + list(extra_entities or [])

        tokens = build_retrieval_query_text(
            recent_utterances=recent_utterances,
            rule_matches=rule_matches,
            entities=all_entities,
        )
        fts_query = build_fts_query(tokens)

        with self._lock:
            scored = self._query_fts_locked(
                pack_id, fts_query, dismissed, matched_intents, high_priority_intents
            )
            if matched_intents:
                self._add_unmatched_intent_cards(
                    pack, scored, dismissed, matched_intents, high_priority_intents
                )

        ranked = sorted(
            scored.values(),
            key=lambda item: (item.score, item.intent_boosted),
            reverse=True,
        )
        return ranked[: max(1, top_k)]

    @staticmethod
    def serialize_card_for_debug(card: KnowledgeCard) -> str:
        """Format a card as JSON for inspection tools."""
        return json.dumps(card.model_dump(), indent=2, ensure_ascii=False)
