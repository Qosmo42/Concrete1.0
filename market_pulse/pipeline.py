"""Orchestrate the four agents with one bounded, evidence-targeted retry."""
from collections.abc import Callable, Iterable

from .agents import (MAX_STRATEGIES, DataPreparationAgent, MarketAnalysisAgent,
                     MarketingStrategyAgent, VerificationAgent)
from .domain import Result, aggregate_topics
from .ingestion import prepare
from .groq_client import cloud_preview
from .progress import AnalysisProgress, ProgressUpdate

MAX_REANALYSES = 1


def analyze(values: Iterable[object], client,
            progress: Callable[[str], None] = lambda _: None, *, synthetic: bool = False,
            on_progress: Callable[[ProgressUpdate], None] | None = None,
            cloud_confirmed: bool = False) -> Result:
    cloud = getattr(client, "source", "ollama") == "groq"
    tracker = AnalysisProgress(progress, on_progress)
    if cloud:
        comments, stats = cloud_preview(values, confirmed=cloud_confirmed)
        with client.analysis_slot():
            return _analyze(values, client, progress, synthetic, tracker, cloud=True, prepared=(comments, stats))
    return _analyze(values, client, progress, synthetic, tracker, cloud=False)


def _analyze(values, client, progress, synthetic, tracker, *, cloud, prepared=None):
    tracker.connecting(cloud)
    client.ensure_available()
    tracker.begin("preparation", "وكيل تجهيز البيانات • تنظيف وحجب البيانات الشخصية")
    comments, stats = prepared if prepared is not None else prepare(values)
    configure = getattr(client, "configure_for", None)
    if configure:
        configure(comments)
    comments = DataPreparationAgent(client, tracker.batch).run(comments, stats)
    lookup = {row.id: row for row in comments}
    market = MarketAnalysisAgent(client, tracker.batch)
    strategy = MarketingStrategyAgent(client, tracker.batch)
    verifier = VerificationAgent(client, tracker.batch)
    classifications = {}
    feedback = {}
    strategy_feedback = {}
    targets = comments
    review = {}
    retries = 0
    disputed_topics: set[str] = set()
    strategy_cache = {}
    while True:
        tracker.begin("market", "وكيل تحليل السوق • تصنيف التعليقات والموضوعات", retry=retries)
        classifications.update(market.run(targets, feedback))
        tracker.begin("classification_review", "وكيل التحقق • تدقيق التصنيفات", retry=retries)
        new_issues = verifier.classifications(targets, classifications)
        for row in targets:
            review.pop(row.id, None)
        review.update(new_issues)
        verified = [row for row in classifications.values() if row.id not in review]
        topics = aggregate_topics(verified)
        selected = topics[:MAX_STRATEGIES]
        # An accepted recommendation can be reused only when its complete
        # set of verified source IDs is identical within this same analysis.
        reusable = {stat.topic_id: strategy_cache[stat.topic_id][1] for stat in selected
                    if stat.topic_id in strategy_cache
                    and strategy_cache[stat.topic_id][0] == stat.evidence_ids}
        changed = [stat for stat in selected if stat.topic_id not in reusable]
        tracker.begin("strategy", "وكيل الاستراتيجية • صياغة إجراءات مرتبطة بالشواهد", retry=retries)
        new_recommendations = strategy.run(changed, lookup, strategy_feedback)
        tracker.begin("strategy_review", "وكيل التحقق • مطابقة التوصيات مع الشواهد", retry=retries)
        suspended = verifier.strategies(new_recommendations, topics, lookup)
        combined = {**reusable, **{row.topic_id: row for row in new_recommendations}}
        recommendations = [combined[stat.topic_id] for stat in selected]
        strategy_cache = {stat.topic_id: (stat.evidence_ids, combined[stat.topic_id])
                          for stat in selected if stat.topic_id not in suspended}
        disputed_topics.update(suspended)
        if (not review and not suspended) or retries >= MAX_REANALYSES:
            break
        feedback = dict(review)
        for stat in topics:
            if stat.topic_id in suspended:
                for evidence_id in stat.evidence_ids:
                    feedback.setdefault(evidence_id, suspended[stat.topic_id])
        strategy_feedback = suspended
        targets = [lookup[key] for key in feedback]
        retries += 1
        progress("إعادة تحليل الحالات المتعارضة • المحاولة المحدودة")
    # Do not release a recommendation when its previously disputed evidence
    # remains unresolved after the permitted re-analysis.
    for stat in topics:
        if stat.topic_id in disputed_topics and any(
            stat.topic_id in classifications[key].topics for key in review
        ):
            suspended.setdefault(stat.topic_id, "بقيت شواهد متعارضة تتطلب مراجعة بشرية.")
    elapsed, agent_seconds = tracker.finish()
    return Result(
        comments=comments, classifications=[classifications[row.id] for row in comments],
        recommendations=[row for row in recommendations if row.topic_id not in suspended],
        preparation=stats, source="groq" if cloud else "ollama", model=client.model,
        synthetic=synthetic, review=review, suspended=suspended, retries=retries,
        elapsed_seconds=elapsed, agent_seconds=agent_seconds,
    )
