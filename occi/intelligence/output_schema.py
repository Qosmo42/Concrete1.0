"""JSON schema definition, LLM output validation, repetition filtering, and number grounding.

Ensures every recommendation conforms to the OCCI schema, avoids repeating
previous suggestions, flags numeric figures missing from retrieved card facts,
and falls back cleanly to approved card replies when the LLM is unavailable.
"""

from __future__ import annotations

import difflib
import json
import re
import uuid
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator

from occi.events import Suggestion
from occi.intelligence.retrieval import RetrievedCard
from occi.packs.loader import KnowledgeCard

UNVERIFIED_NUMBER_WARNING = "Unverified figure, check before saying."
UNVERIFIED_HIDDEN_NOTE = "AI reply hidden: it contained a figure not in the cards."

ALLOWED_STRATEGIES: tuple[str, ...] = (
    "acknowledge_and_clarify",
    "discover_needs",
    "handle_objection",
    "explain_value",
    "troubleshoot",
    "escalate",
    "propose_alternative",
    "agree_and_confirm",
    "negotiate",
    "close_next_step",
)

_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", flags=re.IGNORECASE)
_NUMBER_RE = re.compile(r"(?<![A-Za-z])\d[\d,]*(?:\.\d+)?%?")
_WHITESPACE_PUNCT_RE = re.compile(r"[^\w\u0900-\u097F\s]")


class LlmOutputModel(BaseModel):
    """Pydantic schema supporting P3.2 reply-only JSON and legacy 10-field JSON."""

    should_suggest: bool = True
    suggested_reply: str = ""
    intent: str = "other"
    reason: str = ""
    strategy: str = "acknowledge_and_clarify"
    confidence: Literal["low", "medium", "high"] = "medium"
    card_ids_used: list[str] = Field(default_factory=list)
    needs_info: str | None = None
    topic: str = ""
    customer_need: str | None = None

    @field_validator("suggested_reply", "reason", "topic", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return str(value).strip() if value is not None else ""


def build_output_json_schema(
    pack_intents: list[str] | None = None,  # noqa: ARG001
    force_suggest: bool = False,
) -> dict[str, Any]:
    """Build the minimal two-field JSON Schema (``should_suggest`` + ``reply``)."""
    should_suggest_schema: dict[str, Any] = (
        {"type": "boolean", "enum": [True]} if force_suggest else {"type": "boolean"}
    )

    return {
        "type": "object",
        "required": ["should_suggest", "reply"],
        "properties": {
            "should_suggest": should_suggest_schema,
            "reply": {"type": "string"},
        },
    }


def parse_llm_json(
    raw_text: str,
    allowed_intents: list[str] | None = None,
) -> LlmOutputModel:
    """Parse and validate compact ``{"should_suggest", "reply"}`` or legacy LLM JSON."""
    cleaned = raw_text.strip()
    cleaned = _FENCE_RE.sub("", cleaned).strip()

    # Extract the outermost JSON object if stray whitespace/characters wrap it.
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start : end + 1]

    data = json.loads(cleaned)
    if isinstance(data, dict) and "reply" in data and "suggested_reply" not in data:
        data = {**data, "suggested_reply": data.get("reply", "")}
    parsed = LlmOutputModel.model_validate(data)

    if parsed.strategy not in ALLOWED_STRATEGIES:
        parsed.strategy = "acknowledge_and_clarify"

    if allowed_intents:
        valid_set = {i.strip() for i in allowed_intents if i.strip()} | {"other"}
        if parsed.intent not in valid_set:
            parsed.intent = "other"

    if parsed.should_suggest and not parsed.suggested_reply:
        raise ValueError("reply cannot be empty when should_suggest is true")
    return parsed


def _normalize_for_similarity(text: str) -> str:
    no_apos = text.replace("'", "").replace("\u2019", "")
    cleaned = _WHITESPACE_PUNCT_RE.sub(" ", no_apos.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def normalized_similarity(a: str, b: str) -> float:
    """Compute normalized similarity ``[0.0, 1.0]`` between two suggestion strings."""
    na = _normalize_for_similarity(a)
    nb = _normalize_for_similarity(b)
    if not na or not nb:
        return 0.0
    return difflib.SequenceMatcher(None, na, nb).ratio()


def is_repetitive_suggestion(
    candidate_reply: str,
    shown_replies: list[str],
    threshold: float = 0.85,
) -> bool:
    """Return True if ``candidate_reply`` closely repeats any prior shown reply."""
    if not candidate_reply.strip():
        return False
    return any(
        normalized_similarity(candidate_reply, prior) > threshold
        for prior in shown_replies
    )


_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Unambiguous English and Devanagari units that safely map to digits without context.
_UNAMBIGUOUS_UNITS_MAP: dict[str, int] = {
    "zero": 0,
    "shunya": 0,
    "sunya": 0,
    "शून्य": 0,
    "एक": 1,
    "two": 2,
    "दो": 2,
    "three": 3,
    "तीन": 3,
    "four": 4,
    "chaar": 4,
    "चार": 4,
    "five": 5,
    "paanch": 5,
    "panch": 5,
    "पांच": 5,
    "पाँच": 5,
    "six": 6,
    "chhe": 6,
    "chah": 6,
    "छह": 6,
    "छः": 6,
    "छे": 6,
    "seven": 7,
    "saat": 7,  # Spoken/Hindi 7; "saath" (60 / "with") is in _AMBIGUOUS_NUMBER_WORDS.
    "सात": 7,
    "eight": 8,
    "aath": 8,
    "आठ": 8,
    "nine": 9,
    "नौ": 9,
    "ten": 10,
    "दस": 10,
    "eleven": 11,
    "gyarah": 11,
    "ग्यारह": 11,
    "twelve": 12,
    "barah": 12,
    "बारह": 12,
    "thirteen": 13,
    "terah": 13,
    "तेरह": 13,
    "fourteen": 14,
    "chaudah": 14,
    "चौदह": 14,
    "fifteen": 15,
    "pandrah": 15,
    "पंद्रह": 15,
    "sixteen": 16,
    "solah": 16,
    "सोलह": 16,
    "seventeen": 17,
    "satrah": 17,
    "सत्रह": 17,
    "eighteen": 18,
    "atharah": 18,
    "अठारह": 18,
    "nineteen": 19,
    "unnis": 19,
    "उन्नीस": 19,
}

_UNAMBIGUOUS_TENS_MAP: dict[str, int] = {
    "twenty": 20,
    "bees": 20,
    "बीस": 20,
    "thirty": 30,
    "तीस": 30,
    "forty": 40,
    "chalis": 40,
    "चालीस": 40,
    "fifty": 50,
    "pachas": 50,
    "पचास": 50,
    "sixty": 60,
    "साठ": 60,
    "seventy": 70,
    "sattar": 70,
    "सत्तर": 70,
    "eighty": 80,
    "assi": 80,
    "अस्सी": 80,
    "ninety": 90,
    "nabbe": 90,
    "नब्बे": 90,
}

_UNAMBIGUOUS_SMALL_MULTIPLIERS: dict[str, int] = {
    "hundred": 100,
    "सौ": 100,
}

_SCALE_MULTIPLIERS: dict[str, int] = {
    "thousand": 1000,
    "hazaar": 1000,
    "hazar": 1000,
    "हज़ार": 1000,
    "हजार": 1000,
    "lakh": 100_000,
    "lac": 100_000,
    "लाख": 100_000,
    "crore": 10_000_000,
    "करोड़": 10_000_000,
}

# Ambiguous words that frequently act as normal English/Hinglish prose ("aapke saath",
# "mujhe do", "ek baat", "char log", "teen spirit", "how do you", "day one").
# Converted only when paired in a compound number or validated by NUMBER_CONTEXT_RULES.
_AMBIGUOUS_NUMBER_WORDS: dict[str, tuple[str, int]] = {
    "one": ("unit", 1),
    "ek": ("unit", 1),
    "do": ("unit", 2),
    "teen": ("unit", 3),
    "char": ("unit", 4),
    "nau": ("unit", 9),
    "nao": ("unit", 9),
    "das": ("unit", 10),
    "tees": ("tens", 30),
    "saath": ("tens", 60),
    "sau": ("small_mult", 100),
}

_UNITS_MAP: dict[str, int] = {
    **_UNAMBIGUOUS_UNITS_MAP,
    **{k: val for k, (kind, val) in _AMBIGUOUS_NUMBER_WORDS.items() if kind == "unit"},
}
_TENS_MAP: dict[str, int] = {
    **_UNAMBIGUOUS_TENS_MAP,
    **{k: val for k, (kind, val) in _AMBIGUOUS_NUMBER_WORDS.items() if kind == "tens"},
}
_SMALL_MULTIPLIERS: dict[str, int] = {
    **_UNAMBIGUOUS_SMALL_MULTIPLIERS,
    **{
        k: val
        for k, (kind, val) in _AMBIGUOUS_NUMBER_WORDS.items()
        if kind == "small_mult"
    },
}

# Each entry: (rule_name, direction_relative_to_number_word, context_tokens).
NUMBER_CONTEXT_RULES: list[tuple[str, Literal["after", "before"], frozenset[str]]] = [
    # Currency words immediately after the number ("saath rupees", "do rs", "ek ₹").
    (
        "currency_after",
        "after",
        frozenset(
            {
                "rupee",
                "rupees",
                "rupaye",
                "rupaya",
                "rs",
                "inr",
                "₹",
                "रुपये",
                "रुपए",
                "dollar",
                "dollars",
                "usd",
            }
        ),
    ),
    # Currency symbols immediately before the number ("₹ saath", "rs do").
    ("currency_before", "before", frozenset({"₹", "rs", "inr"})),
    # Percentages and multipliers immediately after ("saath percent", "do x", "do guna").
    (
        "rate_or_multiplier_after",
        "after",
        frozenset(
            {
                "%",
                "percent",
                "percentage",
                "pratishat",
                "प्रतिशत",
                "times",
                "guna",
                "गुना",
                "x",
            }
        ),
    ),
    # Scale words immediately after ("ek hazaar", "do lakh", "saath crore").
    (
        "scale_after",
        "after",
        frozenset(
            {
                "hundred",
                "sau",
                "सौ",
                "thousand",
                "hazaar",
                "hazar",
                "हज़ार",
                "हजार",
                "lakh",
                "lac",
                "लाख",
                "crore",
                "करोड़",
            }
        ),
    ),
    # Duration units immediately after ("do minute mein", "do din", "teen saal").
    (
        "duration_after",
        "after",
        frozenset(
            {
                "second",
                "seconds",
                "sec",
                "minute",
                "minutes",
                "min",
                "hour",
                "hours",
                "ghanta",
                "ghante",
                "day",
                "days",
                "din",
                "दिन",
                "week",
                "weeks",
                "hafta",
                "hafte",
                "month",
                "months",
                "mo",
                "mahina",
                "mahine",
                "महीने",
                "महीना",
                "year",
                "years",
                "yr",
                "yrs",
                "saal",
                "साल",
            }
        ),
    ),
    # Quantitative/financial nouns immediately after ("do points", "char cashback").
    (
        "domain_quantity_after",
        "after",
        frozenset(
            {
                "fee",
                "fees",
                "charge",
                "charges",
                "card",
                "cards",
                "cashback",
                "discount",
                "interest",
                "emi",
                "point",
                "points",
            }
        ),
    ),
]

_PROTECTED_CLAIM_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("free", re.compile(r"(?<![A-Za-z0-9_])free(?![A-Za-z0-9_])", re.I)),
    (
        "bilkul free",
        re.compile(r"(?<![A-Za-z0-9_])bilkul[\s-]+free(?![A-Za-z0-9_])", re.I),
    ),
    (
        "no fee",
        re.compile(
            r"(?<![A-Za-z0-9_])no(?:[\s-]+(?:annual|joining|upfront|yearly))?[\s-]+fees?(?![A-Za-z0-9_])",
            re.I,
        ),
    ),
    (
        "no charge",
        re.compile(
            r"(?<![A-Za-z0-9_])no(?:[\s-]+(?:annual|joining|upfront|yearly))?[\s-]+charges?(?![A-Za-z0-9_])",
            re.I,
        ),
    ),
    (
        "zero fee",
        re.compile(
            r"(?<![A-Za-z0-9_])zero(?:[\s-]+(?:annual|joining|upfront|yearly))?[\s-]+fees?(?![A-Za-z0-9_])",
            re.I,
        ),
    ),
    (
        "no cost",
        re.compile(r"(?<![A-Za-z0-9_])no[\s-]+cost(?![A-Za-z0-9_])", re.I),
    ),
    (
        "cost-free",
        re.compile(r"(?<![A-Za-z0-9_])cost[\s-]+free(?![A-Za-z0-9_])", re.I),
    ),
    (
        "complimentary",
        re.compile(r"(?<![A-Za-z0-9_])complimentary(?![A-Za-z0-9_])", re.I),
    ),
    ("half", re.compile(r"(?<![A-Za-z0-9_])half(?![A-Za-z0-9_])", re.I)),
    ("double", re.compile(r"(?<![A-Za-z0-9_])double(?![A-Za-z0-9_])", re.I)),
    ("triple", re.compile(r"(?<![A-Za-z0-9_])triple(?![A-Za-z0-9_])", re.I)),
    ("aadha", re.compile(r"(?<![A-Za-z0-9_])aadha(?![A-Za-z0-9_])", re.I)),
    ("dugna", re.compile(r"(?<![A-Za-z0-9_])dugna(?![A-Za-z0-9_])", re.I)),
    ("muft", re.compile(r"(?<![A-Za-z0-9_])muft(?![A-Za-z0-9_])", re.I)),
    ("waived", re.compile(r"(?<![A-Za-z0-9_])waived(?![A-Za-z0-9_])", re.I)),
    ("guaranteed", re.compile(r"(?<![A-Za-z0-9_])guaranteed(?![A-Za-z0-9_])", re.I)),
    ("lifetime", re.compile(r"(?<![A-Za-z0-9_])lifetime(?![A-Za-z0-9_])", re.I)),
]

_NUM_WORD_TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F]+|[%₹]|-")


def _is_number_word_token(word: str) -> bool:
    return (
        word in _UNITS_MAP
        or word in _TENS_MAP
        or word in _SMALL_MULTIPLIERS
        or word in _SCALE_MULTIPLIERS
    )


def _matches_number_context(
    tokens: list[re.Match[str]], translated: str, start_idx: int, end_idx: int
) -> bool:
    """Evaluate ``NUMBER_CONTEXT_RULES`` around a single ambiguous number word."""
    prev_tok = tokens[start_idx - 1].group(0).lower() if start_idx > 0 else ""
    prev_gap = (
        translated[tokens[start_idx - 1].end() : tokens[start_idx].start()]
        if start_idx > 0
        else ""
    )
    next_tok = tokens[end_idx].group(0).lower() if end_idx < len(tokens) else ""
    next_gap = (
        translated[tokens[end_idx - 1].end() : tokens[end_idx].start()]
        if end_idx < len(tokens)
        else ""
    )

    for _rule_name, direction, ctx_tokens in NUMBER_CONTEXT_RULES:
        if (
            direction == "after"
            and next_tok in ctx_tokens
            and (re.fullmatch(r"[\s-]+", next_gap) or next_tok in {"%", "₹"})
        ):
            return True
        if (
            direction == "before"
            and prev_tok in ctx_tokens
            and (re.fullmatch(r"[\s-]+", prev_gap) or prev_tok in {"₹"})
        ):
            return True
    return False


def _evaluate_number_phrase(phrase_words: list[str]) -> int:
    """Convert a sequence of English/Hindi number words into an integer."""
    total = 0
    current = 0
    for word in phrase_words:
        if word in _UNITS_MAP:
            current += _UNITS_MAP[word]
        elif word in _TENS_MAP:
            current += _TENS_MAP[word]
        elif word in _SMALL_MULTIPLIERS:
            current = (current or 1) * _SMALL_MULTIPLIERS[word]
        elif word in _SCALE_MULTIPLIERS:
            total += (current or 1) * _SCALE_MULTIPLIERS[word]
            current = 0
    return total + current


def _scan_number_phrase_end(
    tokens: list[re.Match[str]],
    translated: str,
    start_idx: int,
) -> int:
    """Return exclusive end token index of a connected number-word phrase."""
    j = start_idx + 1
    while j < len(tokens):
        gap = translated[tokens[j - 1].end() : tokens[j].start()]
        if not re.fullmatch(r"[\s-]+", gap):
            break
        nxt_low = tokens[j].group(0).lower()
        prev_word = tokens[j - 1].group(0).lower()
        if prev_word in {"-", "and"} and j >= 2:
            prev_word = tokens[j - 2].group(0).lower()
        if (
            nxt_low == "and"
            and j + 1 < len(tokens)
            and _is_number_word_token(tokens[j + 1].group(0).lower())
        ):
            j += 1
            continue
        if (prev_word in _UNITS_MAP and nxt_low in _TENS_MAP) or (
            prev_word in _TENS_MAP and nxt_low in _TENS_MAP
        ):
            break
        if _is_number_word_token(nxt_low):
            j += 1
            continue
        break
    return j


def normalize_number_words(text: str) -> str:
    """Convert Devanagari digits and English/Hindi number words to digits."""
    if not text:
        return ""
    translated = text.translate(_DEVANAGARI_DIGITS)
    tokens = list(_NUM_WORD_TOKEN_RE.finditer(translated))
    if not tokens:
        return translated

    out: list[str] = []
    last_pos = 0
    i = 0
    while i < len(tokens):
        if not _is_number_word_token(tokens[i].group(0).lower()):
            i += 1
            continue

        j = _scan_number_phrase_end(tokens, translated, i)
        phrase_words = [
            tokens[k].group(0).lower()
            for k in range(i, j)
            if tokens[k].group(0).lower() not in {"-", "and"}
        ]
        if not phrase_words:
            i += 1
            continue

        if (
            len(phrase_words) == 1
            and phrase_words[0] in _AMBIGUOUS_NUMBER_WORDS
            and not _matches_number_context(tokens, translated, i, j)
        ):
            i = j
            continue

        out.append(translated[last_pos : tokens[i].start()])
        out.append(str(_evaluate_number_phrase(phrase_words)))
        last_pos = tokens[j - 1].end()
        i = j

    out.append(translated[last_pos:])
    return "".join(out)


_CLAIM_EQUIVALENCE_GROUPS: dict[str, tuple[re.Pattern[str], ...]] = {
    # Equivalent ways to state a zero-fee / waived-fee proposition across English and Hinglish.
    "fee_zero": (
        re.compile(
            r"(?<![A-Za-z0-9_])(?:no|zero|nil|0)(?:[\s-]+(?:annual|joining|upfront|yearly))?[\s-]+fees?(?![A-Za-z0-9_])",
            re.I,
        ),
        re.compile(r"(?<![A-Za-z0-9_])free[\s-]+of[\s-]+cost(?![A-Za-z0-9_])", re.I),
        re.compile(r"(?<![A-Za-z0-9_])fee[\s-]+waived(?![A-Za-z0-9_])", re.I),
        re.compile(r"(?<![A-Za-z0-9_])koi[\s-]+fee[\s-]+nahi(?![A-Za-z0-9_])", re.I),
    ),
}


def _card_approved_texts(card: KnowledgeCard) -> list[str]:
    """Return human-approved texts for grounding: non-placeholder facts plus approved replies."""
    texts = card.quotable_facts()
    if card.approved_reply_en and card.approved_reply_en.strip():
        texts.append(card.approved_reply_en)
    if card.approved_reply_hi and card.approved_reply_hi.strip():
        texts.append(card.approved_reply_hi)
    return texts


def _matches_equivalence_group(group_name: str, text: str) -> bool:
    patterns = _CLAIM_EQUIVALENCE_GROUPS.get(group_name, ())
    return any(pat.search(text) for pat in patterns)


def _normalize_numeric_token(token: str) -> str:
    return token.replace(",", "").rstrip("%").strip()


def extract_fact_numbers(cards: list[KnowledgeCard]) -> set[str]:
    """Collect normalized numeric figures explicitly present in card facts & approved replies."""
    allowed: set[str] = set()
    for card in cards:
        for text in _card_approved_texts(card):
            norm_fact = normalize_number_words(text)
            for match in _NUMBER_RE.finditer(norm_fact):
                allowed.add(_normalize_numeric_token(match.group(0)))
            if _matches_equivalence_group("fee_zero", text):
                allowed.add("0")
    return allowed


DEFAULT_CLAIM_LEXICON: dict[str, tuple[str, ...]] = {
    "fee_zero": (
        "no fee",
        "zero fee",
        "nil fee",
        "free of cost",
        "fee waived",
        "koi fee nahi",
        "कोई शुल्क नहीं",
        "बिना शुल्क",
        "no annual charge",
        "no joining charge",
        "zero cost",
        "cost-free",
        "complimentary",
        "bilkul free",
        "muft",
        "मुफ्त",
    ),
    "discount": (
        "discount",
        "percent off",
        "% off",
        "flat off",
        "chhoot",
        "छूट",
        "half price",
        "half the fee",
        "aadha",
        "आधा",
    ),
    "cashback": ("cashback", "cash back", "कैशबैक"),
    "emi": (
        "emi",
        "no-cost emi",
        "no cost emi",
        "zero cost emi",
        "interest-free emi",
        "ईएमआई",
        "kisht",
        "किश्त",
    ),
    "insurance": ("insurance", "accident cover", "travel cover", "bima", "बीमा"),
    "refund": (
        "full refund",
        "instant refund",
        "100% refund",
        "money back",
        "refund guarantee",
        "पूरा रिफंड",
        "पैसे वापस",
    ),
    "warranty": (
        "extended warranty",
        "lifetime warranty",
        "replacement guarantee",
        "free replacement",
        "वारंटी",
    ),
    "lounge": ("lounge", "airport lounge", "complimentary lounge", "लाउंज"),
    "guarantee": ("guarantee", "guaranteed", "assured", "pakka", "पक्का", "गारंटी"),
    "lifetime": ("lifetime", "for life", "life-time", "zindagi bhar", "आजीवन"),
    "instant_approval": (
        "instant approval",
        "pre-approved",
        "preapproved",
        "guaranteed approval",
        "turant approve",
        "तुरंत अप्रूवल",
    ),
    "free_gift": (
        "free gift",
        "welcome gift",
        "free voucher",
        "joining voucher",
        "muft gift",
        "मुफ्त गिफ्ट",
    ),
    "sla_time": (
        "within 24 hours",
        "within 48 hours",
        "same day",
        "same-day",
        "24 ghante mein",
        "48 ghante mein",
        "एक दिन में",
    ),
}

_HINGLISH_SPELLING_MAP: dict[str, str] = {
    "dont": "do not",
    "doesnt": "do not",
    "didn't": "did not",
    "didnt": "did not",
    "does": "do",
    "wont": "will not",
    "cant": "can not",
    "nhi": "nahi",
    "nahin": "nahi",
    "nah": "nahi",
    "krna": "karna",
    "kre": "kare",
    "krenge": "karenge",
    "zyada": "jyada",
    "bahot": "bahut",
    "kyonki": "kyunki",
    "kyon": "kyun",
    "fees": "fee",
    "cards": "card",
    "charges": "charge",
    "ur": "your",
    "guranteed": "guaranteed",
    "gurantee": "guarantee",
}


@lru_cache(maxsize=512)
def _compile_claim_pattern(phrase: str) -> re.Pattern[str]:
    escaped = re.escape(phrase.strip()).replace(r"\ ", r"[\s-]+")
    return re.compile(
        rf"(?<![A-Za-z0-9_\u0900-\u097F]){escaped}(?![A-Za-z0-9_\u0900-\u097F])",
        re.I,
    )


def _normalize_banned_tokens(text: str) -> list[str]:
    norm = _normalize_for_similarity(text)
    if not norm:
        return []
    tokens: list[str] = []
    for raw in norm.split():
        mapped = _HINGLISH_SPELLING_MAP.get(raw, raw)
        tokens.extend(mapped.split())
    return tokens


def find_unverified_claims(
    reply_text: str,
    cards: list[KnowledgeCard],
    pack_claims: dict[str, list[str]] | None = None,
    residual_reply_text: str | None = None,
) -> list[str]:
    """Return claim categories triggered in ``reply_text`` but unsupported by ``cards``."""
    if not reply_text:
        return []
    lexicon: dict[str, list[str] | tuple[str, ...]] = (
        dict(pack_claims) if pack_claims else dict(DEFAULT_CLAIM_LEXICON)
    )
    all_facts_text = " ".join(text for c in cards for text in _card_approved_texts(c))
    check_text = residual_reply_text if residual_reply_text is not None else reply_text
    flagged: list[str] = []
    for claim_type, triggers in lexicon.items():
        if not triggers:
            continue
        reply_hit = any(
            _compile_claim_pattern(trig).search(check_text) for trig in triggers
        )
        if not reply_hit:
            continue
        fact_hit = any(
            _compile_claim_pattern(trig).search(all_facts_text) for trig in triggers
        )
        if claim_type == "fee_zero" and not fact_hit:
            fact_hit = _matches_equivalence_group("fee_zero", all_facts_text)
        if not fact_hit:
            flagged.append(f"claim:{claim_type}")
    return flagged


def find_unverified_numbers(
    reply_text: str,
    cards: list[KnowledgeCard],
) -> list[str]:
    """Return any unverified numeric figures (including word numbers) or protected claims."""
    if not reply_text:
        return []
    fact_numbers = extract_fact_numbers(cards)
    norm_reply = normalize_number_words(reply_text)
    unverified: list[str] = []
    seen: set[str] = set()
    for match in _NUMBER_RE.finditer(norm_reply):
        raw = match.group(0)
        norm = _normalize_numeric_token(raw)
        if norm not in fact_numbers and raw not in seen:
            seen.add(raw)
            unverified.append(raw)

    all_facts_text = " ".join(text for c in cards for text in _card_approved_texts(c))
    supported_equiv_patterns: list[re.Pattern[str]] = []
    for group_name in _CLAIM_EQUIVALENCE_GROUPS:
        supported_in_cards = _matches_equivalence_group(group_name, all_facts_text)
        if (
            _matches_equivalence_group(group_name, reply_text)
            and not supported_in_cards
        ):
            if group_name not in seen:
                seen.add(group_name)
                unverified.append(group_name)
        elif supported_in_cards:
            supported_equiv_patterns.extend(_CLAIM_EQUIVALENCE_GROUPS[group_name])

    # Avoid double-flagging sub-words inside an already verified equivalence phrase (e.g. "free" in "free of cost").
    residual_reply_for_claims = reply_text
    for eq_pat in supported_equiv_patterns:
        residual_reply_for_claims = eq_pat.sub(" ", residual_reply_for_claims)

    for claim_name, pattern in _PROTECTED_CLAIM_PATTERNS:
        if (
            claim_name not in seen
            and pattern.search(residual_reply_for_claims)
            and not pattern.search(all_facts_text)
        ):
            seen.add(claim_name)
            unverified.append(claim_name)

    return unverified


def find_unverified_issues(
    reply_text: str,
    cards: list[KnowledgeCard],
    pack_claims: dict[str, list[str]] | None = None,
) -> list[str]:
    """Return all unverified numbers, protected claims, and unsupported pack claims."""
    if not reply_text:
        return []
    issues = find_unverified_numbers(reply_text, cards)
    seen = set(issues)
    all_facts_text = " ".join(text for c in cards for text in _card_approved_texts(c))
    residual_reply = reply_text
    for group_name, patterns in _CLAIM_EQUIVALENCE_GROUPS.items():
        if _matches_equivalence_group(group_name, all_facts_text):
            for pat in patterns:
                residual_reply = pat.sub(" ", residual_reply)
    for tag in find_unverified_claims(
        reply_text,
        cards,
        pack_claims=pack_claims,
        residual_reply_text=residual_reply,
    ):
        if tag not in seen:
            seen.add(tag)
            issues.append(tag)
    return issues


NumberRiskClass = Literal["product_fact", "service_promise", "operator_action"]


@dataclass(frozen=True)
class NumberRiskRule:
    """Declarative rule grading a numeric figure match by its surrounding context."""

    risk: NumberRiskClass
    name: str
    window_before: int
    window_after: int
    pattern: re.Pattern[str]


@dataclass(frozen=True)
class NumberRiskReport:
    """Graded unverified items: blocking product facts, warning promises, allowed actions."""

    blocking_items: list[str] = field(default_factory=list)
    warning_items: list[str] = field(default_factory=list)
    allowed_items: list[str] = field(default_factory=list)


# Order matters: check explicit currency/rate/product nouns first, then delivery/SLA
# time promises, then immediate operator actions/step labels; unmatched -> product_fact.
NUMBER_RISK_RULES: tuple[NumberRiskRule, ...] = (
    # Currency symbols, percentages, multipliers, EMI, cashback, points -> always block.
    NumberRiskRule(
        risk="product_fact",
        name="hard_currency_percent_or_emi",
        window_before=24,
        window_after=24,
        pattern=re.compile(
            r"(?:[₹%]|(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"rupees?|rs\.?|rupaye|inr|paise|percent|pratishat|cashback|emi|"
            r"points|reward\s+points?|bonus\s+points?|multiplier|lakh|lakhs|"
            r"crore|crores|gst|प्रतिशत|रुपये|पैसे|लाख|करोड़|ईएमआई|किश्त"
            r")(?![A-Za-z0-9_\u0900-\u097F]))",
            re.I,
        ),
    ),
    # Attached delivery / turnaround / SLA duration units -> warn without hiding.
    NumberRiskRule(
        risk="service_promise",
        name="sla_duration_unit",
        window_before=16,
        window_after=20,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"within\s+\d+|working\s+days?|business\s+days?|calendar\s+days?|"
            r"days?|hours?|hrs?|weeks?|months?|din|dino|dinon|ghante|ghanton|"
            r"hafte|mahine|mahino|दिन|दिनों|घंटे|घंटों|हफ्ते|महीने|महीनों"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
    # Callback SLA promises ("2 minute mein callback", "call back in 5 minutes") -> warn.
    NumberRiskRule(
        risk="service_promise",
        name="callback_time_promise",
        window_before=28,
        window_after=36,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"call\s+(?:you\s+)?back|callback|वापस\s+कॉल"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
    # Immediate operator call-handling / short minutes/seconds / step labels -> allow.
    NumberRiskRule(
        risk="operator_action",
        name="immediate_action_unit",
        window_before=12,
        window_after=14,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"step|steps|point|points|option|options|part|attempt|attempts|"
            r"minutes?|mins?|minat|seconds?|secs?|baar|bar|"
            r"मिनट|सेकंड|बार|स्टेप"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
    # Other product/financial figures (fees, rates, limits, prices, tenures) -> block.
    NumberRiskRule(
        risk="product_fact",
        name="product_metric_fallback",
        window_before=24,
        window_after=28,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"fee|fees|charges?|rate|interest|limit|discount|shulk|byaaj|daam|"
            r"price|cost|amount|worth|value|yr|year|years|saal|salana|"
            r"annual|joining|waiver|slab|शुल्क|फीस|ब्याज|दाम|साल"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
    # Broader delivery/approval/activation/resolution SLA context -> warn.
    NumberRiskRule(
        risk="service_promise",
        name="sla_verb_context",
        window_before=38,
        window_after=46,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"mil\s+jayega|mil\s+jaayega|arrive|deliver|delivered|delivery|"
            r"dispatch|dispatched|approved|approval|activate|activated|"
            r"resolution|resolved|processed|credited|डिलीवरी|मिल\s+जाएगा"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
    # Broader operator hold/verify/connect actions without callback promise -> allow.
    NumberRiskRule(
        risk="operator_action",
        name="operator_action_context",
        window_before=36,
        window_after=36,
        pattern=re.compile(
            r"(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"hold|wait|rukiye|ruko|ruk|dijiye|diya|"
            r"check|verify|confirm|transfer|connect|dekhta|batata|bhejta|"
            r"रुकिए|रुकें|चेक|कॉल"
            r")(?![A-Za-z0-9_\u0900-\u097F])",
            re.I,
        ),
    ),
)


def _classify_numeric_match(norm_reply: str, match: re.Match[str]) -> NumberRiskClass:
    """Classify one numeric occurrence in ``norm_reply`` using ``NUMBER_RISK_RULES``."""
    raw = match.group(0)
    if "%" in raw:
        return "product_fact"
    for rule in NUMBER_RISK_RULES:
        start = max(0, match.start() - rule.window_before)
        end = min(len(norm_reply), match.end() + rule.window_after)
        if rule.pattern.search(norm_reply[start:end]):
            return rule.risk
    return "product_fact"


def _grade_numeric_tokens(
    norm_reply: str,
    fact_numbers: set[str],
) -> tuple[list[str], list[str], list[str]]:
    """Bucket unverified numeric occurrences into blocking, warning, and allowed lists."""
    blocking: list[str] = []
    warning: list[str] = []
    allowed: list[str] = []
    seen_buckets: set[tuple[NumberRiskClass, str]] = set()
    for match in _NUMBER_RE.finditer(norm_reply):
        raw = match.group(0)
        norm = _normalize_numeric_token(raw)
        if norm in fact_numbers:
            continue
        risk = _classify_numeric_match(norm_reply, match)
        key = (risk, raw)
        if key in seen_buckets:
            continue
        seen_buckets.add(key)
        if risk == "product_fact":
            blocking.append(raw)
        elif risk == "service_promise":
            warning.append(raw)
        else:
            allowed.append(raw)
    return blocking, warning, allowed


def _classify_non_numeric_issue(tag: str) -> NumberRiskClass:
    """Map protected-claim or pack-claim tags to blocking vs warning risk."""
    if tag == "claim:sla_time":
        return "service_promise"
    return "product_fact"


def classify_unverified_issues(
    reply_text: str,
    cards: list[KnowledgeCard],
    pack_claims: dict[str, list[str]] | None = None,
) -> NumberRiskReport:
    """Grade unverified figures and claims into product_fact, service_promise, operator_action."""
    if not reply_text:
        return NumberRiskReport()
    fact_numbers = extract_fact_numbers(cards)
    norm_reply = normalize_number_words(reply_text)
    blocking, warning, allowed = _grade_numeric_tokens(norm_reply, fact_numbers)
    seen_block = set(blocking)
    seen_warn = set(warning)

    all_issues = find_unverified_issues(reply_text, cards, pack_claims=pack_claims)
    numeric_tokens = {
        _NUMBER_RE.sub("", "")
    }  # kept empty; track parsed numbers separately
    norm_tokens_found = {m.group(0) for m in _NUMBER_RE.finditer(norm_reply)}
    del numeric_tokens
    for tag in all_issues:
        if tag in norm_tokens_found:
            continue
        risk = _classify_non_numeric_issue(tag)
        if risk == "service_promise":
            if tag not in seen_warn:
                seen_warn.add(tag)
                warning.append(tag)
        elif tag not in seen_block:
            seen_block.add(tag)
            blocking.append(tag)
    return NumberRiskReport(
        blocking_items=blocking,
        warning_items=warning,
        allowed_items=allowed,
    )


def find_banned_phrases(
    reply_text: str,
    cards: list[KnowledgeCard],
    similarity_threshold: float = 0.85,
) -> list[str]:
    """Return prohibited ``do_not_say`` phrases found verbatim or via fuzzy token-set match."""
    norm_reply = _normalize_for_similarity(reply_text)
    if not norm_reply:
        return []
    reply_tokens = _normalize_banned_tokens(reply_text)
    hits: list[str] = []
    seen: set[str] = set()
    for card in cards:
        for phrase in card.do_not_say:
            norm_phrase = _normalize_for_similarity(phrase)
            if not norm_phrase or norm_phrase in seen:
                continue
            phrase_tokens = _normalize_banned_tokens(phrase)
            matched = bool(
                re.search(rf"(?<!\w){re.escape(norm_phrase)}(?!\w)", norm_reply)
            )
            if not matched and len(phrase_tokens) >= 2 and reply_tokens:
                phrase_set = sorted(set(phrase_tokens))
                m = len(phrase_tokens)
                min_w = max(2, m - 1)
                max_w = min(len(reply_tokens), m + 2)
                for win_len in range(min_w, max_w + 1):
                    for start in range(0, len(reply_tokens) - win_len + 1):
                        win_set = sorted(set(reply_tokens[start : start + win_len]))
                        if (
                            difflib.SequenceMatcher(None, phrase_set, win_set).ratio()
                            >= similarity_threshold
                        ):
                            matched = True
                            break
                    if matched:
                        break
            if matched:
                seen.add(norm_phrase)
                hits.append(phrase)
    return hits


def _pick_resolved_intent(
    high_intents: list[str],
    all_rule_intents: list[str],
    top_card: KnowledgeCard | None,
) -> str:
    if high_intents:
        return str(high_intents[0])
    if top_card is not None and top_card.intent in all_rule_intents:
        return top_card.intent
    if all_rule_intents:
        return str(all_rule_intents[0])
    if top_card is not None:
        return top_card.intent
    return "other"


def _pick_card_confidence(
    high_intents: list[str],
    all_rule_intents: list[str],
    score: float,
) -> Literal["low", "medium", "high"]:
    if high_intents or (all_rule_intents and score >= 8.0):
        return "high"
    if all_rule_intents or score >= 4.5:
        return "medium"
    return "low"


def resolve_suggestion_metadata(
    retrieved_cards: list[RetrievedCard],
    rule_matches: list[Any] | None = None,
    active_topic: str = "",
    customer_need: str | None = None,
) -> tuple[str, str, str, Literal["low", "medium", "high"], list[str], str, str | None]:
    """Derive intent, strategy, reason, confidence, card IDs, and context labels in code."""
    rules = rule_matches or []
    high_intents = [m.intent for m in rules if getattr(m, "priority", "") == "high"]
    all_rule_intents = [m.intent for m in rules]
    top_rc = retrieved_cards[0] if retrieved_cards else None
    top_card = top_rc.card if top_rc is not None else None
    intent = _pick_resolved_intent(high_intents, all_rule_intents, top_card)

    if top_card is not None:
        strategy = (
            top_card.strategy
            if top_card.strategy in ALLOWED_STRATEGIES
            else "acknowledge_and_clarify"
        )
        reason = f"Card: {top_card.title}"
        card_ids = [top_card.id]
        confidence = _pick_card_confidence(
            high_intents,
            all_rule_intents,
            float(top_rc.score) if top_rc is not None else 0.0,
        )
        topic = active_topic.strip() or top_card.title
    else:
        strategy = "acknowledge_and_clarify"
        reason = "Contextual reply"
        card_ids = []
        confidence = "medium" if all_rule_intents else "low"
        topic = active_topic.strip() or "General inquiry"

    return intent, strategy, reason, confidence, card_ids, topic, customer_need


def _override_valid_card_ids(
    parsed_ids: list[str],
    cards: list[KnowledgeCard],
    fallback_ids: list[str],
) -> list[str]:
    if not parsed_ids:
        return fallback_ids
    card_map = {c.id: c for c in cards}
    valid_ids = [cid for cid in parsed_ids if cid in card_map]
    return valid_ids or fallback_ids


def _resolve_needs_info_text(
    parsed_needs_info: str | None,
    unverified: list[str],
    needs_check: bool,
) -> str | None:
    if parsed_needs_info:
        return parsed_needs_info
    if unverified:
        return UNVERIFIED_NUMBER_WARNING
    return "Check before quoting" if needs_check else None


def to_suggestion(
    parsed: LlmOutputModel,
    utterance_id: str,
    retrieved_cards: list[RetrievedCard],
    pack_claims: dict[str, list[str]] | None = None,
    rule_matches: list[Any] | None = None,
    active_topic: str = "",
    customer_need: str | None = None,
    suggestion_id: str | None = None,
) -> Suggestion:
    """Convert validated LLM output into a ``Suggestion`` with code-computed metadata."""
    cards = [rc.card for rc in retrieved_cards]
    risk_report = (
        classify_unverified_issues(
            parsed.suggested_reply, cards, pack_claims=pack_claims
        )
        if parsed.suggested_reply
        else NumberRiskReport()
    )
    unverified = risk_report.blocking_items + risk_report.warning_items

    if cards or rule_matches:
        (
            resolved_intent,
            resolved_strategy,
            resolved_reason,
            resolved_confidence,
            resolved_ids,
            resolved_topic,
            resolved_need,
        ) = resolve_suggestion_metadata(
            retrieved_cards=retrieved_cards,
            rule_matches=rule_matches,
            active_topic=active_topic,
            customer_need=customer_need,
        )
    else:
        resolved_intent = parsed.intent or "other"
        resolved_strategy = parsed.strategy
        resolved_reason = parsed.reason or "Contextual reply"
        resolved_confidence = parsed.confidence
        resolved_ids = parsed.card_ids_used
        resolved_topic = parsed.topic or active_topic or "General inquiry"
        resolved_need = parsed.customer_need or customer_need

    resolved_ids = _override_valid_card_ids(parsed.card_ids_used, cards, resolved_ids)
    used_set = set(resolved_ids)
    target_cards = [c for c in cards if c.id in used_set] if used_set else cards[:1]
    needs_check = any(c.status == "draft" for c in target_cards)
    needs_info_text = _resolve_needs_info_text(
        parsed.needs_info, unverified, needs_check
    )
    return Suggestion(
        id=suggestion_id or uuid.uuid4().hex,
        utterance_id=utterance_id,
        should_suggest=parsed.should_suggest,
        intent=resolved_intent,
        suggested_reply=parsed.suggested_reply,
        reason=parsed.reason or resolved_reason,
        strategy=resolved_strategy,
        confidence=resolved_confidence,
        card_ids_used=resolved_ids,
        needs_info=needs_info_text,
        topic=parsed.topic or resolved_topic,
        customer_need=parsed.customer_need or resolved_need,
        has_unverified_numbers=bool(unverified),
        unverified_numbers=unverified,
        needs_check_before_quoting=needs_check,
        stage="ai",
    )


def build_cards_only_suggestion(
    utterance_id: str,
    retrieved_cards: list[RetrievedCard],
    reply_language: str,
    fallback_reason: str = "Cards-only fallback",
    suggestion_id: str | None = None,
) -> Suggestion:
    """Create a card-stage suggestion directly from the top retrieved card."""
    resolved_id = suggestion_id or uuid.uuid4().hex
    if not retrieved_cards:
        return Suggestion(
            id=resolved_id,
            utterance_id=utterance_id,
            should_suggest=False,
            intent="other",
            suggested_reply="",
            reason="No matching knowledge card available.",
            strategy="acknowledge_and_clarify",
            confidence="low",
            card_ids_used=[],
            needs_info=None,
            topic="General inquiry",
            customer_need=None,
            stage="card",
        )

    card = retrieved_cards[0].card
    use_hi = reply_language in {"hinglish_roman", "hindi_devanagari"}
    reply = card.approved_reply_hi if use_hi else card.approved_reply_en
    strategy = (
        card.strategy
        if card.strategy in ALLOWED_STRATEGIES
        else "acknowledge_and_clarify"
    )
    risk_report = classify_unverified_issues(reply, [card])
    unverified = risk_report.blocking_items + risk_report.warning_items

    reason_text = (
        UNVERIFIED_HIDDEN_NOTE
        if fallback_reason == UNVERIFIED_HIDDEN_NOTE
        else f"{fallback_reason}: {card.title}"
    )
    needs_check = card.status == "draft"
    needs_info_text: str | None = None
    if unverified and needs_check:
        needs_info_text = "Check before quoting; verify figures against current policy."
    elif unverified:
        needs_info_text = "Verify placeholder figures against current policy."
    elif needs_check:
        needs_info_text = "Check before quoting"

    return Suggestion(
        id=resolved_id,
        utterance_id=utterance_id,
        should_suggest=True,
        intent=card.intent,
        suggested_reply=reply,
        reason=reason_text,
        strategy=strategy,
        confidence="low",
        card_ids_used=[card.id],
        needs_info=needs_info_text,
        topic=card.title,
        customer_need=None,
        has_unverified_numbers=bool(unverified),
        unverified_numbers=unverified,
        needs_check_before_quoting=needs_check,
        stage="card",
    )


_REPLY_FIELD_START_RE = re.compile(r'"(?:suggested_reply|reply)"\s*:\s*"')
_JSON_ESCAPE_MAP: dict[str, str] = {
    "n": "\n",
    "r": "\r",
    "t": "\t",
    "b": "\b",
    "f": "\f",
    '"': '"',
    "\\": "\\",
    "/": "/",
}


def _scan_json_string_content(buf: str, start_idx: int) -> tuple[str, bool]:
    """Scan JSON string content from ``start_idx``, holding back incomplete escapes."""
    chars: list[str] = []
    i = start_idx
    n = len(buf)
    while i < n:
        ch = buf[i]
        if ch == '"':
            return "".join(chars), True
        if ch != "\\":
            chars.append(ch)
            i += 1
            continue
        if i + 1 >= n:
            break
        esc = buf[i + 1]
        if esc == "u":
            if i + 6 > n:
                break
            hex_part = buf[i + 2 : i + 6]
            if all(c in "0123456789abcdefABCDEF" for c in hex_part):
                chars.append(chr(int(hex_part, 16)))
            i += 6
            continue
        chars.append(_JSON_ESCAPE_MAP.get(esc, esc))
        i += 2
    return "".join(chars), False


def extract_partial_reply_from_json(raw_json_buffer: str) -> tuple[str | None, bool]:
    """Extract decoded text inside ``reply`` / ``suggested_reply`` cleanly while streaming."""
    match = _REPLY_FIELD_START_RE.search(raw_json_buffer)
    if match is None:
        return None, False
    return _scan_json_string_content(raw_json_buffer, match.end())


def validate_against_schema_error(raw: str) -> str | None:
    """Helper returning validation error string or None if valid."""
    try:
        parse_llm_json(raw)
        return None
    except (json.JSONDecodeError, ValidationError, ValueError) as exc:
        return str(exc)
