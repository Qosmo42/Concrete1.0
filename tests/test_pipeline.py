"""Integration tests use explicit test doubles; no fake live results are shipped."""
from collections import Counter

import pytest

from market_pulse.domain import Classifications, PrivacyReview, Redactions, StrategyDrafts, VerificationReview
from market_pulse.ollama_client import AnalysisError
from market_pulse.pipeline import analyze


class ScriptedClient:
    model = "test-double"

    def __init__(self, reject_first=False, always_reject=False, reject_strategy=False,
                 invalid_ids=False, bad_span=False, unknown_topic=False):
        self.calls = Counter()
        self.reject_first = reject_first
        self.always_reject = always_reject
        self.reject_strategy = reject_strategy
        self.invalid_ids = invalid_ids
        self.bad_span = bad_span
        self.unknown_topic = unknown_topic
        self.market_payloads = []
        self.strategy_payloads = []

    def ensure_available(self):
        pass

    def ask(self, role, data, schema):
        self.calls[schema.__name__] += 1
        if schema in (PrivacyReview, Redactions):
            rows = [{"id": c["id"], "spans": ["سامر"] if "سامر" in c["text"] else []}
                    for c in data["comments"]]
            if self.bad_span:
                rows[0]["spans"] = ["not in comment"]
            if self.invalid_ids:
                rows[0]["id"] = "invented"
            if schema is PrivacyReview:
                return schema.model_validate({"clear_ids": [row["id"] for row in rows if not row["spans"]],
                                              "redactions": [row for row in rows if row["spans"]]})
        elif schema is Classifications:
            self.market_payloads.extend(data["comments"])
            rows = [{"id": c["id"], "sentiment": "neutral",
                     "topics": ["need_large_sizes", "need_colors"],
                     "reason": "طلب واضح", "requested_items": ["مقاسات كبيرة"]} for c in data["comments"]]
            if self.unknown_topic:
                rows[0]["topics"] = ["invented_topic"]
        elif schema is StrategyDrafts:
            self.strategy_payloads.append([topic["topic_id"] for topic in data["topics"]])
            rows = [{"topic_id": t["topic_id"], "title": "اختبار الطلب",
                     "action": "انشر استطلاعاً", "rationale": "طلب متكرر"} for t in data["topics"]]
        elif schema is VerificationReview and "classifications" in data:
            first = self.calls["VerificationReview"] == 1
            rows = [{"id": c["id"],
                     "accepted": not (c["id"] == "C0001" and
                                      (self.always_reject or (self.reject_first and first))),
                     "reason": "راجع المعنى"} for c in data["comments"]]
        elif schema is VerificationReview:
            rows = [{"id": c["topic_id"], "accepted": not self.reject_strategy,
                     "reason": "راجع المبرر"} for c in data["strategies"]]
        else:
            raise AssertionError(schema)
        if schema is VerificationReview:
            return schema.model_validate({"accepted_ids": [row["id"] for row in rows if row["accepted"]],
                                          "rejected": [{"id": row["id"], "reason": row["reason"]}
                                                       for row in rows if not row["accepted"]]})
        return schema.model_validate({"rows": rows})


COMMENTS = ["بخصوص سامر: بده مقاس أكبر", "في لون أخضر ومقاس واسع؟"]


def test_all_four_agents_counts_and_model_privacy():
    client = ScriptedClient()
    result = analyze(COMMENTS, client)
    assert result.source == "ollama"
    assert result.retries == 0
    assert result.sentiment_counts["neutral"] == 2
    assert len(result.topics) == 2
    assert all(topic.count == 2 for topic in result.topics)
    assert all(topic.evidence_ids == ("C0001", "C0002") for topic in result.topics)
    assert len(result.recommendations) == 2
    assert result.request_details[0].label == "مقاسات كبيرة"
    assert result.request_details[0].count == 2
    assert client.calls == {"PrivacyReview": 1, "Classifications": 1, "StrategyDrafts": 1,
                            "VerificationReview": 2}
    assert all("سامر" not in row["text"] for row in client.market_payloads)
    assert result.preparation.redacted == 1


def test_reanalysis_only_targets_disputed_ids():
    client = ScriptedClient(reject_first=True)
    result = analyze(COMMENTS, client)
    assert result.retries == 1
    assert not result.review
    assert [row["id"] for row in client.market_payloads] == ["C0001", "C0002", "C0001"]
    # The first round excluded C0001, so the verified evidence set changed.
    assert client.calls["StrategyDrafts"] == 2


def test_persistent_dispute_excluded_from_counts():
    result = analyze(COMMENTS, ScriptedClient(always_reject=True))
    assert result.retries == 1
    assert result.review.keys() == {"C0001"}
    assert result.sentiment_counts["ambiguous"] == 1
    assert result.sentiment_counts["neutral"] == 1
    assert all(topic.evidence_ids == ("C0002",) for topic in result.topics)
    assert result.request_details[0].count == 1


def test_persistent_strategy_rejection_suspended():
    result = analyze(COMMENTS, ScriptedClient(reject_strategy=True))
    assert result.retries == 1
    assert result.recommendations == []
    assert set(result.suspended) == {"need_large_sizes", "need_colors"}


def test_unknown_topics_excluded_and_retried():
    result = analyze(COMMENTS, ScriptedClient(unknown_topic=True))
    assert result.retries == 1
    assert "C0001" in result.review
    assert all(stat.topic_id != "invented_topic" for stat in result.topics)


def test_praise_alone_cannot_ground_a_need():
    class IncorrectPraise(ScriptedClient):
        def ask(self, role, data, schema):
            response = super().ask(role, data, schema)
            if schema is Classifications:
                for row in response.rows:
                    row.sentiment = "positive"
                    row.topics = ["need_product_info"]
                    row.requested_items = []
            return response

    result = analyze(["القماشة بتجنن وناعمة كتير"], IncorrectPraise())
    assert result.retries == 1
    assert result.sentiment_counts["ambiguous"] == 1
    assert not result.topics
    assert not result.recommendations


@pytest.mark.parametrize("options", [{"invalid_ids": True}, {"bad_span": True}])
def test_malformed_output_fails_closed(options):
    with pytest.raises(AnalysisError):
        analyze(COMMENTS, ScriptedClient(**options))


def test_structural_retry_then_success():
    class Recoverable(ScriptedClient):
        def ask(self, role, data, schema):
            self.invalid_ids = schema is PrivacyReview and self.calls["PrivacyReview"] == 0
            return super().ask(role, data, schema)

    client = Recoverable()
    result = analyze(COMMENTS, client)
    assert result.retries == 0
    assert client.calls["PrivacyReview"] == 2
    assert len(result.comments) == 2


def test_unavailable_model_fails_explicitly():
    class Unavailable(ScriptedClient):
        def ensure_available(self):
            raise AnalysisError("unavailable")

    with pytest.raises(AnalysisError, match="unavailable"):
        analyze(COMMENTS, Unavailable())


def test_unchanged_verified_recommendation_is_reused_after_retry():
    class SeparateTopics(ScriptedClient):
        def ask(self, role, data, schema):
            response = super().ask(role, data, schema)
            if schema is Classifications:
                for row in response.rows:
                    row.topics = ["need_large_sizes"] if row.id == "C0001" else ["need_colors"]
                    row.requested_items = []
            return response

    client = SeparateTopics(reject_first=True)
    result = analyze(COMMENTS, client)
    assert result.retries == 1
    assert {row.topic_id for row in result.recommendations} == {"need_large_sizes", "need_colors"}
    assert {stat.topic_id: stat.evidence_ids for stat in result.topics} == {
        "need_large_sizes": ("C0001",), "need_colors": ("C0002",)}
    assert client.strategy_payloads == [["need_colors"], ["need_large_sizes"]]


def test_privacy_and_verification_overlap_fails_exact_coverage():
    from market_pulse.agents import by_exact_id
    privacy = PrivacyReview(clear_ids=["C0001"], redactions=[{"id": "C0001", "spans": ["test"]}])
    review = VerificationReview(accepted_ids=["C0001"],
                                rejected=[{"id": "C0001", "reason": "مراجعة"}])
    for response in (privacy, review):
        with pytest.raises(AnalysisError):
            by_exact_id(response.rows, ["C0001"])


def test_progress_is_monotonic_and_includes_all_agents():
    updates = []
    result = analyze(COMMENTS, ScriptedClient(reject_first=True), on_progress=updates.append)
    assert updates[0].percent == 0 and updates[-1].percent == 100
    assert [event.percent for event in updates] == sorted(event.percent for event in updates)
    assert any(event.retry == 1 for event in updates)
    assert all(event.completed_batches <= event.batches for event in updates)
    assert set(result.agent_seconds) == {"data_preparation", "market_analysis",
                                         "marketing_strategy", "verification"}
    assert result.elapsed_seconds >= sum(result.agent_seconds.values())


def test_adaptive_batches_cover_every_record_without_exceeding_budget():
    from market_pulse.agents import batches
    from market_pulse.domain import Comment
    comments = [Comment(id=f"C{i}", text="ع" * length)
                for i, length in enumerate([20, 1000, 20, 800, 100, 10])]
    groups = list(batches(comments, 24, cost=lambda row: len(row.text), budget=1400))
    assert [row for group in groups for row in group] == comments
    assert all(sum(len(row.text) for row in group) <= 1400 for group in groups)


def test_privacy_and_verification_compact_every_id_in_larger_batches():
    comments = [f"طلب مقاس كبير {i}" for i in range(18)]
    client = ScriptedClient()
    result = analyze(comments, client)
    assert len(result.comments) == 18
    assert client.calls["PrivacyReview"] == 1
    assert client.calls["Classifications"] == 2
    assert len(result.verified) == 18


def test_pre_masked_records_use_explicit_per_id_privacy_contract():
    client = ScriptedClient()
    result = analyze(["سامر بسأل إذا في مقاس أكبر؟", "في مقاسات واسعة؟"], client)
    assert client.calls["Redactions"] == 1
    assert client.calls["PrivacyReview"] == 0
    assert result.preparation.redacted == 1
    assert all("سامر" not in row.text for row in result.comments)


def test_business_kpis_are_topic_specific_and_do_not_invent_values():
    from market_pulse.domain import TOPICS
    from market_pulse.kpis import KPI_BY_TOPIC, kpi_for_topic
    assert set(KPI_BY_TOPIC) == set(TOPICS)
    assert kpi_for_topic("complaint_delay").name == "نسبة الطلبات المسلّمة في الموعد"
    assert kpi_for_topic("complaint_quality").direction == "انخفاض"
    assert all("÷" in kpi.formula and kpi.denominator and kpi.records
               for kpi in KPI_BY_TOPIC.values())
    result = analyze(COMMENTS, ScriptedClient())
    assert all(row.success_metric == kpi_for_topic(row.topic_id).name for row in result.recommendations)


def test_explicit_dialect_cues_are_normalized_without_inventing_evidence():
    from market_pulse.agents import normalize_evident_topics
    from market_pulse.domain import Classification, Comment

    def normalize(text, sentiment, topics):
        row = Classification(id="C0001", sentiment=sentiment, topics=topics,
                             requested_items=[], reason="تصنيف")
        normalize_evident_topics(row, Comment(id=row.id, text=text))
        return row

    price = normalize("كم سعر الجاكيت الجديد؟", "negative", ["complaint_price"])
    assert price.sentiment == "neutral" and price.topics == ["need_price_info"]
    expensive = normalize("كم سعره؟ الأسعار غالية كتير", "negative", ["complaint_price"])
    assert expensive.sentiment == "negative" and expensive.topics == ["complaint_price"]
    size = normalize("عندكم قياسات أوسع؟ في مقاس أكبر؟", "neutral", ["need_sizes"])
    assert size.topics == ["need_large_sizes"] and size.requested_items == ["مقاسات كبيرة"]
    wrong_fit = normalize("اخترت مقاس XL بس وصلني مقاس صغير", "neutral", ["need_sizes"])
    assert wrong_fit.sentiment == "negative" and "complaint_fit" in wrong_fit.topics
    loyalty = normalize("المحل ممتاز وبنصح الكل فيه", "positive", [])
    assert loyalty.topics == ["opportunity_loyalty"]
    service = normalize("بعتت رسائل وما حدا رد", "negative", ["complaint_delay"])
    assert service.topics == ["complaint_service"]


def test_only_numeric_draft_is_repaired_before_semantic_verification():
    class NumericDraft(ScriptedClient):
        def ask(self, role, data, schema):
            response = super().ask(role, data, schema)
            if schema is StrategyDrafts and self.calls["StrategyDrafts"] == 1:
                response.rows[0].action = "أظهر خصماً بنسبة 50%"
            return response

    client = NumericDraft()
    result = analyze(COMMENTS, client)
    assert client.strategy_payloads == [
        ["need_colors", "need_large_sizes"], ["need_colors"]]
    assert client.calls["Classifications"] == 1
    assert result.retries == 0
    assert len(result.recommendations) == 2
    assert not result.suspended
