"""Scored trigger policy, phatic family filters, and debouncer deciding when to suggest.

Avoids wasted AI calls and distracting popups during greetings, audio checks,
acknowledgements, and short fillers by combining category-based phatic regex
families with a five-feature score (pack rules, retrieval score, pack
vocabulary overlap, question form, and utterance length).
"""

from __future__ import annotations

import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, replace

from occi.events import Utterance
from occi.intelligence.rules import RuleMatch
from occi.packs.loader import KnowledgePack

# Weights for the five trigger features (dev-calibrated against trigger.score_threshold = 2.0).
_WEIGHT_RULE_MATCH = 3.0  # Strong
_WEIGHT_RETRIEVAL_STRONG = 2.5  # Strong
_WEIGHT_PACK_VOCAB = 1.5  # Medium
_WEIGHT_QUESTION_FORM = 1.0  # Weak
_WEIGHT_TURN_LENGTH = 1.0  # Weak

_SMALL_TALK_WORDS: frozenset[str] = frozenset(
    {
        "ok",
        "okay",
        "yes",
        "yeah",
        "yep",
        "no",
        "nope",
        "right",
        "sure",
        "fine",
        "alright",
        "hmm",
        "hm",
        "uh",
        "huh",
        "oh",
        "ah",
        "haan",
        "ha",
        "ji",
        "theek",
        "thik",
        "hai",
        "hain",
        "hoon",
        "acha",
        "achha",
        "accha",
        "samajh",
        "gaya",
        "gayi",
        "boliye",
        "bolo",
        "ठीक",
        "है",
        "हैं",
        "हाँ",
        "जी",
        "अच्छा",
        "हम्म",
        "ओके",
        "बोलिए",
        "hello",
        "hi",
        "hey",
        "namaste",
        "good",
        "morning",
        "afternoon",
        "evening",
        "night",
        "bye",
        "goodbye",
        "thanks",
        "thank",
        "you",
        "welcome",
        "dhanyawad",
        "shukriya",
        "please",
        "sorry",
        "pardon",
        "excuse",
        "me",
        "sir",
        "mam",
        "maam",
        "नमस्ते",
        "धन्यवाद",
        "how",
        "are",
        "doing",
        "today",
        "well",
        "great",
        "nice",
        "weather",
        "can",
        "hear",
        "audible",
        "loud",
        "clear",
        "clearly",
        "voice",
        "audio",
        "what",
        "was",
        "that",
        "did",
        "say",
        "again",
        "repeat",
        "one",
        "just",
        "a",
        "second",
        "minute",
        "moment",
        "hold",
        "wait",
        "on",
        "go",
        "ahead",
        "ready",
        "ek",
        "min",
        "sec",
        "ruko",
        "rukiye",
        "zara",
        "aap",
        "kaise",
        "aur",
        "एक",
        "मिनट",
        "रुकिए",
        "कैसे",
    }
)

# Regex families covering general conversational small-talk categories (never exact-line lists).
PHATIC_CATEGORY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "greetings",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"h(?:ello+|i+|ey+)|namaste|namaskar|good\s+(?:morning|afternoon|evening|night)|"
            r"how\s+(?:are|r)\s+(?:you|u)(?:\s+doing)?(?:\s+today|\s+now)?|"
            r"(?:aap\s+)?kaise\s+(?:hain|ho)|all\s+good|sab\s+(?:badiya|badhiya|theek)|"
            r"nice\s+to\s+(?:meet|talk(?:\s+to)?)\s+you|"
            r"hope\s+you\s+are\s+(?:doing\s+)?(?:well|good)"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "audio_check",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"(?:can|could|are\s+you\s+able\s+to)\s+(?:you\s+|everyone\s+|anybody\s+)?hear\s+(?:me|us)(?:\s+(?:now|ok|okay|clearly|properly))?|"
            r"am\s+i\s+audible(?:\s+to\s+(?:everyone|you|all))?(?:\s+now|\s+clearly)?|"
            r"is\s+(?:my|the)\s+(?:voice|audio|mic|sound|screen)\s+(?:clear|ok|okay|audible|working|visible)|"
            r"(?:can|could)\s+(?:you|u|everyone)\s+see\s+(?:my\s+)?screen|"
            r"(?:aapko\s+)?(?:meri\s+)?(?:awaz|awaaz|voice|audio)\s+(?:clear\s+)?(?:aa\s+rahi|clear|echo\w*)\s*(?:hai|ho\s+raha)?|"
            r"(?:(?:let\s+me|need\s+to|going\s+to)\s+)?(?:fix|check|adjust|plug\s+in|reconnect|switch\s+to|mute|unmute)\s+(?:my\s+|the\s+)?(?:head(?:set|phones?)|ear(?:phones?|buds?)|mic(?:rophone)?|audio|speaker|headphones)|"
            r"(?:you\s+are\s+|voice\s+is\s+)?breaking\s+up|"
            r"(?:bad|poor)\s+(?:connection|network|audio|signal)"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "repeat_please",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"(?:sorry\s+)?what\s+was\s+that|"
            r"(?:sorry\s+)?what\s+did\s+you\s+say|"
            r"(?:can|could|would)\s+(?:you\s+)?(?:please\s+)?(?:repeat|say)(?:\s+that|\s+it)?(?:\s+again)?|"
            r"(?:please\s+)?say\s+(?:that|it)\s+again|come\s+again|"
            r"(?:(?:i\s+)?beg\s+your\s+)?pardon(?:\s+me)?|"
            r"(?:i\s+)?(?:didn'?t|didnt|did\s+not|couldn'?t|could\s+not)\s+(?:quite\s+)?(?:catch|hear|get)\s+(?:that|it|you|what\s+you\s+said)|"
            r"ek\s+baar\s+phir(?:\s+se)?(?:\s+boliye)?|"
            r"(?:phir\s+se|dobara)\s+boliye|"
            r"samajh\s+nahi\s+aaya"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "one_minute",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"(?:just\s+)?(?:a|one)\s+(?:sec(?:ond)?|min(?:ute)?|moment)|"
            r"(?:hold|hang)\s+on(?:\s+(?:please|a\s+(?:sec(?:ond)?|min(?:ute)?)))?|"
            r"bear\s+with\s+me|"
            r"give\s+me\s+(?:a\s+)?(?:sec(?:ond)?|min(?:ute)?|moment)|"
            r"ek\s+(?:minute|min|sec|second)|"
            r"(?:zara|thoda)\s+(?:ruko|rukiye)|"
            r"ruko|rukiye|please\s+wait|wait\s+a\s+(?:sec(?:ond)?|min(?:ute)?|moment)"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "thanks",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"thank(?:s|\s+you)(?:\s+(?:so|very)\s+much|\s+a\s+lot)?(?:\s+for\s+(?:calling|waiting|connecting|your\s+time|reaching\s+out|helping))?|"
            r"dhanyawad|shukriya|much\s+appreciated|you\s+are\s+welcome|most\s+welcome|"
            r"धन्यवाद"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "goodbye",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"good\s*bye|bye(?:\s+bye)?|see\s+you(?:\s+soon)?|"
            r"talk\s+(?:to\s+you\s+)?soon|have\s+a\s+(?:good|nice|great)\s+(?:day|evening|weekend)|"
            r"take\s+care|phir\s+milenge|alvida"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
    (
        "acknowledgement",
        re.compile(
            r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:"
            r"ok(?:ay)?|y(?:es|eah|ep|up)|alright|sure|fine|right|got\s+it|"
            r"sounds\s+good|makes\s+sense|go\s+ahead|"
            r"haan|ha|ji|theek\s+hai|thik\s+hai|samajh\s+gay[aei]|achh?a|boliye|bolo|"
            r"hm+|uh+|oh+|ah+|ठीक\s+है|हाँ|जी|अच्छा|हम्म|ओके|बोलिए"
            r")(?![A-Za-z0-9_\u0900-\u097F])"
        ),
    ),
)

_PHATIC_GLUE_WORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "but",
        "clearly",
        "doing",
        "excuse",
        "for",
        "here",
        "i",
        "in",
        "is",
        "it",
        "just",
        "kindly",
        "loud",
        "mam",
        "maam",
        "me",
        "my",
        "na",
        "now",
        "of",
        "on",
        "or",
        "please",
        "pls",
        "sir",
        "so",
        "sorry",
        "that",
        "the",
        "there",
        "this",
        "to",
        "today",
        "too",
        "very",
        "was",
        "weather",
        "well",
        "with",
        "you",
        "your",
        "aur",
        "zara",
        "kya",
        "aapko",
        "everyone",
        "anyone",
        "anybody",
        "all",
        "team",
        "folks",
        "guys",
        "let",
        "little",
        "bit",
        "quite",
    }
)

_PACK_VOCAB_STOPWORDS: frozenset[str] = (
    _SMALL_TALK_WORDS
    | _PHATIC_GLUE_WORDS
    | frozenset(
        {
            "about",
            "after",
            "also",
            "apply",
            "around",
            "asked",
            "asking",
            "before",
            "between",
            "check",
            "checking",
            "clear",
            "confirm",
            "could",
            "currently",
            "details",
            "does",
            "each",
            "from",
            "have",
            "help",
            "helps",
            "info",
            "into",
            "issue",
            "keep",
            "know",
            "less",
            "like",
            "main",
            "make",
            "more",
            "most",
            "need",
            "needs",
            "next",
            "only",
            "option",
            "options",
            "other",
            "over",
            "please",
            "point",
            "really",
            "right",
            "same",
            "share",
            "should",
            "show",
            "step",
            "tell",
            "than",
            "their",
            "them",
            "then",
            "there",
            "these",
            "they",
            "thing",
            "things",
            "think",
            "this",
            "time",
            "under",
            "using",
            "want",
            "what",
            "when",
            "where",
            "which",
            "while",
            "will",
            "work",
            "works",
            "would",
            "your",
            "call",
            "calling",
            "everyone",
            "headphones",
            "headset",
            "switch",
            "talk",
            "talking",
            "aapka",
            "aapke",
            "aapki",
            "apna",
            "apni",
            "bata",
            "batayein",
            "batao",
            "iska",
            "iske",
            "iski",
            "kare",
            "karen",
            "karna",
            "karte",
            "karta",
            "kya",
            "kyun",
            "kyon",
            "lekin",
            "mein",
            "mera",
            "mere",
            "meri",
            "milega",
            "milti",
            "nahi",
            "pehle",
            "raha",
            "rahe",
            "rahi",
            "sakta",
            "sakte",
            "sakti",
            "taaki",
            "thoda",
            "toh",
            "wala",
            "wali",
            "wale",
            "yeh",
        }
    )
)

_QUESTION_WORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])"
    r"(?:what|why|how|when|where|who|which|whose|whom|"
    r"can\s+you|could\s+you|would\s+you|will\s+you|do\s+you|is\s+there|are\s+there|"
    r"kya|kyun|kyon|kaise|kab|kahan|kaun|kitna|kitne|kitni|"
    r"क्या|क्यों|कैसे|कब|कहाँ|कौन|कितना|कितने|कितनी)"
    r"(?![A-Za-z0-9_\u0900-\u097F])"
)

_CLEAN_PUNCT_RE = re.compile(r"[^\w\u0900-\u097F\s]")


@dataclass(frozen=True)
class TriggerDecision:
    """Outcome of evaluating whether an utterance warrants a copilot suggestion."""

    should_trigger: bool
    reason: str
    is_question: bool = False
    matched_intents: tuple[str, ...] = ()
    score: float = 0.0


def _clean_words(text: str) -> list[str]:
    no_apos = text.replace("'", "").replace("\u2019", "")
    cleaned = _CLEAN_PUNCT_RE.sub(" ", no_apos.lower()).strip()
    return [w for w in cleaned.split() if w]


def build_pack_vocabulary(pack: KnowledgePack) -> frozenset[str]:
    """Extract meaningful domain content words from a pack's rules, entities, and cards."""
    raw_chunks: list[str] = []
    for intent in pack.manifest.intents:
        raw_chunks.append(intent.replace("_", " "))
    for rule in pack.manifest.rules:
        raw_chunks.extend(rule.patterns)
    for ent_list in pack.manifest.entities.values():
        raw_chunks.extend(ent_list)
    for card in pack.cards:
        raw_chunks.append(card.title)
        raw_chunks.extend(card.quotable_facts())
        raw_chunks.append(card.approved_reply_en)
        raw_chunks.append(card.approved_reply_hi)

    vocab: set[str] = set()
    for chunk in raw_chunks:
        for tok in _clean_words(chunk):
            if len(tok) >= 3 and tok not in _PACK_VOCAB_STOPWORDS:
                vocab.add(tok)
    return frozenset(vocab)


def detect_phatic_category(text: str) -> str | None:
    """Classify ``text`` into a phatic category when all non-glue tokens are conversational."""
    stripped = text.strip()
    if not stripped:
        return "acknowledgement"
    first_cat: str | None = None
    residual = stripped
    for category, pattern in PHATIC_CATEGORY_PATTERNS:
        if pattern.search(residual):
            if first_cat is None:
                first_cat = category
            residual = pattern.sub(" ", residual)
    if first_cat is None:
        return None
    leftover = [w for w in _clean_words(residual) if w not in _PHATIC_GLUE_WORDS]
    return first_cat if not leftover else None


def is_short_filler(text: str, min_words: int = 8) -> bool:
    """Return True if ``text`` is purely phatic small talk or brief filler tokens."""
    words = _clean_words(text)
    if not words:
        return True
    if detect_phatic_category(text) is not None and len(words) <= min_words + 4:
        return True
    return len(words) < min_words and all(w in _SMALL_TALK_WORDS for w in words)


def contains_question(text: str) -> bool:
    """Return True if ``text`` contains a question mark or English/Hindi question word."""
    if "?" in text or "？" in text:
        return True
    return _QUESTION_WORDS_RE.search(text) is not None


def compute_trigger_score(
    text: str,
    rule_matches: list[RuleMatch],
    min_words: int = 8,
    retrieval_score: float = 0.0,
    retrieval_threshold: float = 6.5,
    pack_vocabulary: frozenset[str] | set[str] | None = None,
) -> tuple[float, dict[str, float]]:
    """Compute a transparent feature-based trigger score from five domain/conversational signals."""
    words = _clean_words(text)
    has_vocab_hit = bool(
        pack_vocabulary and any(word in pack_vocabulary for word in words)
    )
    breakdown = {
        "pack_rule_matched": _WEIGHT_RULE_MATCH if rule_matches else 0.0,
        "retrieval_strong": (
            _WEIGHT_RETRIEVAL_STRONG if retrieval_score >= retrieval_threshold else 0.0
        ),
        "pack_vocab": _WEIGHT_PACK_VOCAB if has_vocab_hit else 0.0,
        "question_form": _WEIGHT_QUESTION_FORM if contains_question(text) else 0.0,
        "turn_length": _WEIGHT_TURN_LENGTH if len(words) > min_words else 0.0,
    }
    return sum(breakdown.values()), breakdown


def _scored_trigger_decision(
    score: float,
    score_threshold: float,
    breakdown: dict[str, float],
    is_q: bool,
    matched_intents: tuple[str, ...],
) -> TriggerDecision:
    if score < score_threshold:
        return TriggerDecision(
            should_trigger=False,
            reason="below_trigger_threshold",
            is_question=is_q,
            matched_intents=matched_intents,
            score=score,
        )
    if breakdown["pack_rule_matched"] > 0:
        reason = "pack_rule_matched"
    elif breakdown["retrieval_strong"] > 0:
        reason = "retrieval_strong"
    elif breakdown["question_form"] > 0:
        reason = "question_detected"
    else:
        reason = f"scored_trigger_{score:.1f}"
    return TriggerDecision(
        should_trigger=True,
        reason=reason,
        is_question=is_q,
        matched_intents=matched_intents,
        score=score,
    )


def _legacy_trigger_decision(
    text: str,
    is_q: bool,
    rule_matches: list[RuleMatch],
    min_words: int,
    matched_intents: tuple[str, ...],
    score: float,
) -> TriggerDecision:
    if is_q:
        reason = "question_detected"
        should = True
    elif rule_matches:
        reason = "pack_rule_matched"
        should = True
    elif len(text.split()) > min_words:
        reason = f"length_exceeded_{min_words}_words"
        should = True
    else:
        reason = "below_trigger_threshold"
        should = False
    return TriggerDecision(
        should_trigger=should,
        reason=reason,
        is_question=is_q,
        matched_intents=matched_intents,
        score=score,
    )


def evaluate_trigger(
    utterance: Utterance,
    rule_matches: list[RuleMatch],
    min_words: int = 8,
    force: bool = False,
    *,
    retrieval_score: float = 0.0,
    retrieval_threshold: float = 6.5,
    pack_vocabulary: frozenset[str] | set[str] | None = None,
    score_threshold: float = 2.0,
    min_avg_confidence: float = 0.40,
) -> TriggerDecision:
    """Evaluate five-feature trigger score with phatic small-talk gating."""
    text = (utterance.normalized_text or utterance.text).strip()
    matched_intents = tuple(m.intent for m in rule_matches)
    is_q = contains_question(text)

    if force:
        return TriggerDecision(
            should_trigger=True,
            reason="manual_suggest_now",
            is_question=is_q,
            matched_intents=matched_intents,
            score=_WEIGHT_RULE_MATCH,
        )
    if not utterance.is_final or utterance.speaker != "other":
        return TriggerDecision(should_trigger=False, reason="not_final_other")

    words = _clean_words(text)
    if not words:
        return TriggerDecision(should_trigger=False, reason="short_filler")

    if (
        not rule_matches
        and utterance.avg_confidence is not None
        and utterance.avg_confidence < min_avg_confidence
    ):
        return TriggerDecision(
            should_trigger=False,
            reason="low_asr_confidence",
            is_question=is_q,
            matched_intents=matched_intents,
            score=0.0,
        )

    strong_feature = bool(rule_matches) or (retrieval_score >= retrieval_threshold)
    phatic_cat = detect_phatic_category(text)
    is_small_talk = len(words) < min_words and all(
        w in _SMALL_TALK_WORDS for w in words
    )
    if not strong_feature and (phatic_cat is not None or is_small_talk):
        return TriggerDecision(
            should_trigger=False,
            reason=f"phatic_{phatic_cat}" if phatic_cat else "short_filler",
            is_question=is_q,
            matched_intents=matched_intents,
            score=0.0,
        )

    score, breakdown = compute_trigger_score(
        text=text,
        rule_matches=rule_matches,
        min_words=min_words,
        retrieval_score=retrieval_score,
        retrieval_threshold=retrieval_threshold,
        pack_vocabulary=pack_vocabulary,
    )
    if pack_vocabulary is not None or retrieval_score > 0.0:
        return _scored_trigger_decision(
            score, score_threshold, breakdown, is_q, matched_intents
        )
    return _legacy_trigger_decision(
        text, is_q, rule_matches, min_words, matched_intents, score
    )


class OtherUtteranceDebouncer:
    """Merges rapid sequential final utterances from ``Other`` within ``debounce_ms``."""

    def __init__(
        self,
        debounce_ms: int = 1500,
        on_ready: Callable[[Utterance], None] | None = None,
    ) -> None:
        self._debounce_s = max(0.0, debounce_ms / 1000.0)
        self._on_ready = on_ready
        self._lock = threading.Lock()
        self._pending: Utterance | None = None
        self._timer: threading.Timer | None = None

    def set_callback(self, on_ready: Callable[[Utterance], None]) -> None:
        """Set or replace the callback invoked when a debounced utterance flushes."""
        with self._lock:
            self._on_ready = on_ready

    def submit(
        self,
        utterance: Utterance,
        delay_ms: int | None = None,
    ) -> None:
        """Accept a final ``other`` utterance and wait up to ``delay_ms`` to merge."""
        if not utterance.is_final or utterance.speaker != "other":
            return

        effective_s = (
            max(0.0, delay_ms / 1000.0) if delay_ms is not None else self._debounce_s
        )
        if effective_s <= 0.0:
            if self._on_ready is not None:
                self._on_ready(utterance)
            return

        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None

            if self._pending is None:
                self._pending = utterance
            else:
                merged_raw = f"{self._pending.text} {utterance.text}".strip()
                merged_norm = (
                    f"{self._pending.normalized_text} {utterance.normalized_text}"
                ).strip()
                self._pending = replace(
                    utterance,
                    start_time=self._pending.start_time,
                    text=merged_raw,
                    normalized_text=merged_norm,
                )

            self._timer = threading.Timer(effective_s, self._flush)
            self._timer.daemon = True
            self._timer.start()

    def flush_now(self) -> Utterance | None:
        """Flush and return any buffered utterance immediately (e.g. on 'Suggest now')."""
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
            utt = self._pending
            self._pending = None
        if utt is not None and self._on_ready is not None:
            self._on_ready(utt)
        return utt

    def cancel(self) -> None:
        """Discard any pending debounced utterance and cancel the timer."""
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
            self._pending = None

    def _flush(self) -> None:
        with self._lock:
            utt = self._pending
            self._pending = None
            self._timer = None
            cb = self._on_ready
        if utt is not None and cb is not None:
            cb(utt)


def wait_for_debounce_in_tests(delay_s: float) -> None:
    """Sleep helper for timing-sensitive unit tests."""
    time.sleep(delay_s)
