"""Shared typed contracts and deterministic statistics."""
from dataclasses import dataclass, field
from typing import Literal
import re
import unicodedata

from pydantic import BaseModel, ConfigDict, Field

Sentiment = Literal["positive", "neutral", "negative", "ambiguous"]
TopicKind = Literal["need", "complaint", "opportunity"]
SENTIMENTS = {
    "positive": "إيجابي", "neutral": "محايد", "negative": "سلبي",
    "ambiguous": "بحاجة للمراجعة",
}
TOPICS = {
    "need_large_sizes": ("مقاسات أكبر", "need"),
    "need_small_sizes": ("مقاسات أصغر", "need"),
    "need_sizes": ("خيارات المقاسات", "need"),
    "need_colors": ("ألوان إضافية", "need"),
    "need_stock": ("توفر المنتجات والتشكيلات", "need"),
    "need_delivery": ("خيارات ومناطق التوصيل", "need"),
    "need_payment": ("خيارات الدفع", "need"),
    "need_price_info": ("معلومات الأسعار", "need"),
    "need_product_info": ("تفاصيل ومواصفات المنتج", "need"),
    "need_other": ("طلبات أخرى", "need"),
    "complaint_price": ("ارتفاع الأسعار", "complaint"),
    "complaint_delay": ("تأخر التوصيل", "complaint"),
    "complaint_quality": ("جودة المنتج", "complaint"),
    "complaint_service": ("خدمة الزبائن", "complaint"),
    "complaint_stock": ("نفاد المخزون", "complaint"),
    "complaint_fit": ("عدم مطابقة المقاس أو الوصف", "complaint"),
    "complaint_delivery_cost": ("تكلفة التوصيل", "complaint"),
    "complaint_return": ("صعوبة الاستبدال والإرجاع", "complaint"),
    "complaint_other": ("مشكلات أخرى", "complaint"),
    "opportunity_promo": ("العروض والخصومات", "opportunity"),
    "opportunity_loyalty": ("ولاء الزبائن والتوصيات", "opportunity"),
    "opportunity_content": ("تحسين المحتوى وعرض المنتجات", "opportunity"),
    "opportunity_other": ("فرص تسويقية أخرى", "opportunity"),
}
SIZE_DETAIL_ALIASES = {
    "مقاسات اكبر": "مقاسات كبيرة",
    "مقاس اكبر": "مقاسات كبيرة",
    "مقاس كبير": "مقاسات كبيرة",
    "قياسات كبيرة": "مقاسات كبيرة",
    "مقاسات واسعة": "مقاسات كبيرة",
    "مقاسات اصغر": "مقاسات صغيرة",
    "مقاس اصغر": "مقاسات صغيرة",
    "مقاس صغير": "مقاسات صغيرة",
    "قياسات صغيرة": "مقاسات صغيرة",
}


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Comment(Contract):
    id: str
    text: str


class Redaction(Contract):
    id: str
    spans: list[str]


class Redactions(Contract):
    rows: list[Redaction]


class PrivacyReview(Contract):
    """Explicitly account for every input while avoiding empty span records."""
    clear_ids: list[str]
    redactions: list[Redaction]

    @property
    def rows(self) -> list[Redaction]:
        return [Redaction(id=key, spans=[]) for key in self.clear_ids] + self.redactions


class Classification(Contract):
    id: str
    sentiment: Sentiment
    topics: list[str] = Field(max_length=8)
    reason: str = Field(min_length=1, max_length=240)
    requested_items: list[str] = Field(max_length=6)


class Classifications(Contract):
    rows: list[Classification]


class Verdict(Contract):
    id: str
    accepted: bool
    reason: str = Field(min_length=1, max_length=240)


class Verdicts(Contract):
    rows: list[Verdict]


class RejectedRecord(Contract):
    id: str
    reason: str = Field(min_length=1, max_length=240)


class VerificationReview(Contract):
    """A decision for every ID, with reasons required for all rejections."""
    accepted_ids: list[str]
    rejected: list[RejectedRecord]

    @property
    def rows(self) -> list[Verdict]:
        return ([Verdict(id=key, accepted=True, reason="موافق") for key in self.accepted_ids]
                + [Verdict(id=row.id, accepted=False, reason=row.reason) for row in self.rejected])


class StrategyDraft(Contract):
    topic_id: str
    title: str = Field(min_length=1, max_length=100)
    action: str = Field(min_length=1, max_length=320)
    rationale: str = Field(min_length=1, max_length=240)


class Strategy(StrategyDraft):
    success_metric: str = Field(min_length=1, max_length=120)


class StrategyDrafts(Contract):
    rows: list[StrategyDraft]


class Strategies(Contract):
    rows: list[Strategy]


@dataclass
class PreparationStats:
    received: int = 0
    empty: int = 0
    invalid: int = 0
    duplicates: int = 0
    redacted: int = 0
    retained: int = 0


@dataclass(frozen=True)
class TopicStat:
    topic_id: str
    label: str
    kind: str
    evidence_ids: tuple[str, ...]

    @property
    def count(self) -> int:
        return len(self.evidence_ids)


@dataclass
class Result:
    comments: list[Comment]
    classifications: list[Classification]
    recommendations: list[Strategy]
    preparation: PreparationStats
    source: Literal["ollama", "groq", "demo"]
    model: str
    synthetic: bool = False
    review: dict[str, str] = field(default_factory=dict)
    suspended: dict[str, str] = field(default_factory=dict)
    retries: int = 0
    elapsed_seconds: float | None = None
    agent_seconds: dict[str, float] = field(default_factory=dict)

    @property
    def verified(self) -> list[Classification]:
        return [row for row in self.classifications
                if row.id not in self.review and row.sentiment != "ambiguous"]

    @property
    def sentiment_counts(self) -> dict[str, int]:
        counts = dict.fromkeys(SENTIMENTS, 0)
        for row in self.verified:
            counts[row.sentiment] += 1
        counts["ambiguous"] = len(self.comments) - len(self.verified)
        return counts

    @property
    def topics(self) -> list[TopicStat]:
        return aggregate_topics(self.verified)

    @property
    def request_details(self) -> list[TopicStat]:
        """Specific, verified product and specification requests."""
        evidence: dict[str, set[str]] = {}
        labels = {}
        for row in self.verified:
            for label in row.requested_items:
                key = unicodedata.normalize("NFKC", label).casefold()
                key = re.sub(r"[\u064B-\u065F\u0670ـ]", "", key)
                key = re.sub(r"[أإآ]", "ا", key)
                key = " ".join(key.split())
                if key:
                    canonical = SIZE_DETAIL_ALIASES.get(key, label)
                    key = SIZE_DETAIL_ALIASES.get(key, key)
                    labels.setdefault(key, canonical)
                    evidence.setdefault(key, set()).add(row.id)
        return sorted(
            [TopicStat(key, labels[key], "need", tuple(sorted(ids)))
             for key, ids in evidence.items()],
            key=lambda item: (-item.count, item.label),
        )


def aggregate_topics(rows: list[Classification]) -> list[TopicStat]:
    evidence: dict[str, set[str]] = {}
    for row in rows:
        for topic in row.topics:
            if topic in TOPICS:
                evidence.setdefault(topic, set()).add(row.id)
    stats = [
        TopicStat(key, TOPICS[key][0], TOPICS[key][1], tuple(sorted(ids)))
        for key, ids in evidence.items()
    ]
    return sorted(stats, key=lambda item: (-item.count, item.topic_id))
