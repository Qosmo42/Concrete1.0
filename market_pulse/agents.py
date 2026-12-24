"""Four independently prompted roles sharing structured, evidence-linked records."""
import re
import json
from collections.abc import Callable

from .domain import (
    TOPICS, Classification, Classifications, Comment, PreparationStats, PrivacyReview, Redactions,
    StrategyDrafts, Strategy, TopicStat, VerificationReview,
)
from .ingestion import MASK, clean_text, fingerprint, meaningful, scrub
from .kpis import kpi_for_topic
from .ollama_client import AnalysisError, ModelResponseError

BATCH_SIZE = 12
PRIVACY_BATCH_SIZE = 24
VERIFICATION_BATCH_SIZE = 24
STRATEGY_BATCH_SIZE = 4
MAX_STRATEGIES = 6
REQUEST_CUES = re.compile(
    r"\?|؟|بدي|بدّي|بدنا|بدهم|يا\s*ريت|ياريت|ممكن|لو سمحت|بتقدر|بتوفر|"
    r"نحتاج|بحاجة|نفسي|ناقص|جيبوا|هاتوا|وين|قديش|كم |شو |كيف|متى|إمتى|"
    r"في من|فيه من|رجاء|حابب|حابة|اريد|أريد|اطلب|أطلب|لو في|لازم|أتمنى|نتمنى"
)
LARGE_SIZE_CUE = re.compile(r"(?:مقاس|قياس|مقاسات|قياسات)\s*(?:اكبر|كبير[هة]?|واسع[هة]?)|\bxxl\b", re.I)
SMALL_SIZE_CUE = re.compile(r"(?:مقاس|قياس|مقاسات|قياسات)\s*(?:اصغر|صغير[هة]?|ضيق[هة]?)", re.I)
PRICE_QUERY = re.compile(r"^(?:لو سمحت\s+)?(?:كم|قديش|شو|بكم)\s+(?:سعر|ثمن|تكلف[هة]|حق)\b")
PRICE_DISSATISFACTION = re.compile(r"غالي|غالي[هة]|غال[ية]|مرتفع|باهظ|مبالغ|مش معقول|ليش|نار|زياد[هة]")
AFFIRMATIVE_LOYALTY = re.compile(r"بنصح|انصح|برجع اشتري|ارجع اشتري|رح اشتري|رح ارجع اشتري")
NEGATED_LOYALTY = re.compile(r"ما\s+(?:بنصح|انصح|برجع|رح اشتري)|مش\s+(?:بنصح|ناصح)")
SERVICE_CUE = re.compile(r"\bرد\b|الرد|رديت|ردوا|يرد|رسائل|رساله|رسالة|تواصل|حكيت مع|اتصل")
DELIVERY_CUE = re.compile(r"توصيل|طلب|وصل|شحن|مندوب|استلم|تسليم")
SIZE_WORDS = r"xxl|xl|l|m|s|كبير|صغير|وسط|ميديوم|لارج|سمول"
SIZE_EQUIVALENTS = {"كبير": "l", "لارج": "l", "صغير": "s", "سمول": "s",
                    "وسط": "m", "ميديوم": "m"}
SIZE_MISMATCH = re.compile(
    rf"(?:طلبت|اخترت)\s+(?:مقاس\s+)?({SIZE_WORDS})\b"
    rf"\s+(?:(?:بس|لكن)\s+)?و?(?:بعتولي|بعتوا لي|وصلني|اجاني|استلمت)\s+"
    rf"(?:مقاس\s+)?({SIZE_WORDS})\b", re.I
)


def normalize_evident_topics(item: Classification, comment: Comment) -> None:
    """Reconcile explicit dialect cues before the independent model review.

    The rules handle clear lexical distinctions and keep the source unmodified.
    The verification agent still decides whether the resulting record is sound.
    """
    text = re.sub(r"[\u064B-\u065F\u0670ـ]", "", comment.text.casefold())
    text = re.sub(r"[أإآ]", "ا", text)
    topics = list(item.topics)

    if "need_sizes" in topics:
        if LARGE_SIZE_CUE.search(text):
            topics = ["need_large_sizes" if topic == "need_sizes" else topic for topic in topics]
        elif SMALL_SIZE_CUE.search(text):
            topics = ["need_small_sizes" if topic == "need_sizes" else topic for topic in topics]

    if "complaint_price" in topics and PRICE_QUERY.search(text) and not PRICE_DISSATISFACTION.search(text):
        topics = ["need_price_info" if topic == "complaint_price" else topic for topic in topics]
        if set(topics) == {"need_price_info"}:
            item.sentiment = "neutral"
            item.reason = "استفسار صريح عن السعر دون استياء."

    if item.sentiment == "positive" and AFFIRMATIVE_LOYALTY.search(text) and not NEGATED_LOYALTY.search(text):
        topics.append("opportunity_loyalty")

    if "complaint_delay" in topics and SERVICE_CUE.search(text):
        if not DELIVERY_CUE.search(text):
            topics.remove("complaint_delay")
        topics.append("complaint_service")

    mismatch = SIZE_MISMATCH.search(text)
    if mismatch:
        ordered, delivered = (SIZE_EQUIVALENTS.get(word, word) for word in mismatch.groups())
        if ordered != delivered:
            topics.append("complaint_fit")
            item.sentiment = "negative"
            item.reason = "المقاس المستلم مختلف عن المقاس المطلوب."
            if ordered in ("l", "xl", "xxl"):
                topics.append("need_large_sizes")
                if not item.requested_items:
                    item.requested_items = ["مقاسات كبيرة"]
            elif ordered == "s":
                topics.append("need_small_sizes")
                if not item.requested_items:
                    item.requested_items = ["مقاسات صغيرة"]

    if not item.requested_items:
        if "need_large_sizes" in topics and LARGE_SIZE_CUE.search(text):
            item.requested_items = ["مقاسات كبيرة"]
        elif "need_small_sizes" in topics and SMALL_SIZE_CUE.search(text):
            item.requested_items = ["مقاسات صغيرة"]
    item.topics = list(dict.fromkeys(topics))


def batches(items: list, size: int = BATCH_SIZE, *, cost: Callable = lambda _: 1,
            budget: int = 1800, progress: Callable | None = None, label: str = ""):
    """Bound request size as well as record count, retaining every record."""
    groups = []
    current = []
    used = 0
    for item in items:
        weight = cost(item)
        if current and (len(current) >= size or used + weight > budget):
            groups.append(current)
            current = []
            used = 0
        current.append(item)
        used += weight
    if current:
        groups.append(current)
    for index, group in enumerate(groups, 1):
        message = f"{label} • دفعة {index} من {len(groups)}"
        if progress:
            progress(message, index, len(groups), False)
        yield group
        if progress:
            progress(message, index, len(groups), True)


def by_exact_id(rows, ids: list[str], key: Callable = lambda row: row.id) -> dict:
    mapping = {key(row): row for row in rows}
    if len(rows) != len(mapping) or set(mapping) != set(ids):
        raise ModelResponseError("أعاد الوكيل معرّفات ناقصة أو مكررة أو غير موجودة.")
    return mapping


def ask_exact(client, role, payload, schema, ids, key=lambda row: row.id):
    """One structural retry preserves usable batches without accepting bad IDs."""
    for attempt in range(2):
        try:
            instructions = role + " أعد سجلاً واحداً لكل معرّف مطلوب دون حذف أو اختراع."
            if attempt:
                instructions += " الاستجابة السابقة لم تجتز التحقق البنيوي. راجع المخطط والمعرّفات بعناية."
            response = client.ask(
                instructions,
                {**payload, "required_ids": ids, **({"structural_retry": True} if attempt else {})}, schema,
            )
            return by_exact_id(response.rows, ids, key)
        except ModelResponseError:
            if attempt:
                raise
    raise AssertionError("unreachable")


def dump(rows) -> list[dict]:
    return [row.model_dump() for row in rows]


class DataPreparationAgent:
    def __init__(self, client, progress=None):
        self.client = client
        self.progress = progress

    def run(self, comments: list[Comment], stats: PreparationStats) -> list[Comment]:
        cleaned = []
        seen = set()
        for group in batches(comments, PRIVACY_BATCH_SIZE, cost=lambda row: len(row.text),
                             budget=1800, progress=self.progress, label="تجهيز البيانات"):
            if any(MASK in row.text for row in group):
                # A pre-masked ID confused the grouped clear/redacted response
                # on Qwen3. Keep explicit per-ID span records for these batches.
                instructions = ("افحص الخصوصية لكل تعليق. في rows أعد id وspans للنصوص الحرفية "
                                "المتبقية التي تكشف اسماً أو عنواناً دقيقاً أو هاتفاً أو معرف حساب. "
                                "العلامة [محجوب] محتوى محمي سابقاً؛ تجاهلها ولا تحاول إعادة بنائها. "
                                "إن لم تبق معلومات شخصية أعد spans فارغة. "
                                "أبق أسماء المنتجات والمدن العامة دون تغيير.")
                schema = Redactions
            else:
                instructions = ("مهمتك الخصوصية: افحص كل تعليق. ضع معرّفات التعليقات الخالية من المعلومات الشخصية "
                                "في clear_ids. ضع بقية المعرفات في redactions مع spans بالنصوص الحرفية الموجودة في التعليق "
                                "التي تكشف اسماً شخصياً أو عنواناً دقيقاً أو هاتفاً أو معرف حساب أو معلومات شخصية أخرى. "
                                "لا تحجب اسم المنتج أو المدينة المذكورة كمنطقة توصيل عامة. "
                                "يجب أن يظهر كل معرّف مرة واحدة في إحدى القائمتين.")
                schema = PrivacyReview
            mapping = ask_exact(self.client, instructions,
                                {"comments": dump(group)}, schema, [row.id for row in group])
            for row in group:
                masked = row.text
                spans = mapping[row.id].spans
                if any(not span.strip() or span not in row.text for span in spans):
                    raise AnalysisError("لم يتمكن وكيل التجهيز من تأكيد مواضع حجب البيانات الشخصية.")
                for span in sorted(set(spans), key=len, reverse=True):
                    masked = masked.replace(span, MASK)
                masked = scrub(masked)
                if masked != row.text and MASK not in row.text:
                    stats.redacted += 1
                if not meaningful(masked):
                    stats.invalid += 1
                    continue
                key = fingerprint(masked)
                if key in seen:
                    stats.duplicates += 1
                    continue
                seen.add(key)
                cleaned.append(Comment(id=row.id, text=masked))
        stats.retained = len(cleaned)
        if not cleaned:
            raise AnalysisError("لم تبق تعليقات صالحة بعد فحص الخصوصية.")
        return cleaned


class MarketAnalysisAgent:
    def __init__(self, client, progress=None):
        self.client = client
        self.progress = progress

    def run(self, comments: list[Comment], feedback: dict[str, str]) -> dict[str, Classification]:
        results = {}
        for group in batches(comments, cost=lambda row: len(row.text), budget=1400,
                             progress=self.progress, label="تحليل السوق"):
            mapping = ask_exact(self.client,
                "صنّف كل تعليق باللهجة الفلسطينية. positive رضا/مدح، negative شكوى أو استياء "
                "حتى عند صياغتها كسؤال (من الصبح بسأل وما رديتوا). "
                "neutral سؤال أو استفسار دون استياء (مثل في منه مقاس أكبر؟)، "
                "ambiguous للسخرية غير المحسومة والتعليقات المختلطة أو غير المفهومة. "
                "استخرج المواضيع الصريحة فقط من قائمة الرموز، بلا تكرار. "
                "مدح القماش أو اللون أو المقاس وحده يعبر عن رضا فقط وtopics فارغة. "
                "need_product_info يقتصر على طلب صريح لمعلومة أو مواصفة. "
                "للأسئلة عن مقاس أكبر أو واسع أو XXL استخدم need_large_sizes، "
                "ولمقاس أصغر استخدم need_small_sizes؛ need_sizes للقياسات العامة. "
                "opportunity_loyalty للتوصية أو الإحالة أو نية تكرار الشراء (بنصح بالمتجر أو رح أشتري مرة ثانية)، "
                "حتى لو اقترنت بالمدح. اجمع كل موضوع صريح؛ شكوى من رد بطيء وتوصيل بطيء تحمل "
                "complaint_service وcomplaint_delay. استلام قياس غير المطلوب complaint_fit وnegative. "
                "في requested_items أدرج أسماء المنتجات والمواصفات "
                "المطلوبة صراحة، مثل مقاسات كبيرة، فساتين، لون كحلي، بصياغة عربية معيارية قصيرة "
                "لا تتجاوز 60 حرفاً للعنصر. اجعلها فارغة إن لم يوجد طلب محدد. "
                "اذكر سبباً موجزاً جداً بالعربية (حتى ست كلمات) دون بيانات شخصية. "
                "إذا أُعيد تعليق للمراجعة، افحص الملاحظة وأعد تصنيفه من النص.",
                {"comments": dump(group), "topic_catalog": TOPICS,
                 "review_feedback": {c.id: feedback[c.id] for c in group if c.id in feedback}},
                Classifications, [row.id for row in group],
            )
            for comment in group:
                item = mapping[comment.id]
                if set(item.topics) - TOPICS.keys() or len(set(item.topics)) != len(item.topics):
                    # Let verification request repair; unknown topics are never counted.
                    item.topics = list(dict.fromkeys(item.topics))
                item.reason = scrub(clean_text(item.reason))
                item.requested_items = [scrub(clean_text(label)) for label in item.requested_items]
                normalize_evident_topics(item, comment)
            results.update(mapping)
        return results


def topic_payload(stat: TopicStat, comments: dict[str, Comment]) -> dict:
    sample_ids = stat.evidence_ids[:5]
    return {
        "topic_id": stat.topic_id, "label": stat.label, "kind": stat.kind,
        "verified_count": stat.count,
        "sample": dump([comments[key] for key in sample_ids]),
    }


def topic_cost(stat: TopicStat, comments: dict[str, Comment]) -> int:
    return 100 + sum(len(comments[key].text) for key in stat.evidence_ids[:5])


class MarketingStrategyAgent:
    def __init__(self, client, progress=None):
        self.client = client
        self.progress = progress

    def run(self, topics: list[TopicStat], comments: dict[str, Comment],
            feedback: dict[str, str]) -> list[Strategy]:
        output = []
        for group in batches(topics[:MAX_STRATEGIES], STRATEGY_BATCH_SIZE,
                             cost=lambda stat: topic_cost(stat, comments), budget=1800,
                             progress=self.progress, label="الاستراتيجية"):
            mapping = ask_exact(self.client,
                "اقترح لكل topic_id إجراءً تسويقياً عملياً منخفض التكلفة لمتجر فلسطيني صغير، "
                "عنواناً مختصراً ومبرراً مرتبطاً بالشواهد. اجعل الإجراء ملائماً لمؤشر الأداء المقترح "
                "والذي تقيسه سجلات المتجر. "
                "اكتب العنوان والإجراء والمبرر بالعربية بلا أرقام رقمية أو علامات نسب، حتى في المواعيد المقترحة؛ "
                "تكتب المنصة الأعداد المحسوبة وفترة القياس. "
                "لا تعد بنتائج مؤكدة. راعِ ملاحظات المراجعة السابقة.",
                {"topics": [{**topic_payload(stat, comments), "proposed_kpi": kpi_for_topic(stat.topic_id).name}
                            for stat in group],
                 "feedback": {stat.topic_id: feedback[stat.topic_id]
                              for stat in group if stat.topic_id in feedback}}, StrategyDrafts,
                [stat.topic_id for stat in group], key=lambda row: row.topic_id,
            )
            # Repair style-only numerical claims locally in the strategy
            # stage, rather than reclassifying supporting customer comments.
            numeric = [stat for stat in group if re.search(
                r"\d|[%٪]", " ".join((mapping[stat.topic_id].title,
                                      mapping[stat.topic_id].action,
                                      mapping[stat.topic_id].rationale)))]
            if numeric:
                mapping.update(ask_exact(self.client,
                    "أعد صياغة التوصيات المحددة من الشواهد الفعلية. اكتب عنواناً وإجراءً ومبرراً "
                    "موجزاً دون أي رقم أو نسبة أو مدة رقمية؛ استخدم وصفاً مثل موعد واضح. "
                    "لا تستنتج ادعاءات كمية من التعليقات.",
                    {"topics": [{**topic_payload(stat, comments),
                                 "proposed_kpi": kpi_for_topic(stat.topic_id).name} for stat in numeric]},
                    StrategyDrafts, [stat.topic_id for stat in numeric], key=lambda row: row.topic_id,
                ))
            for stat in group:
                row = mapping[stat.topic_id]
                output.append(Strategy(topic_id=row.topic_id, title=scrub(clean_text(row.title)),
                                       action=scrub(clean_text(row.action)),
                                       rationale=scrub(clean_text(row.rationale)),
                                       success_metric=kpi_for_topic(row.topic_id).name))
        return output


class VerificationAgent:
    def __init__(self, client, progress=None):
        self.client = client
        self.progress = progress

    def classifications(self, comments: list[Comment],
                        results: dict[str, Classification]) -> dict[str, str]:
        issues = {}
        for group in batches(comments, VERIFICATION_BATCH_SIZE,
                             cost=lambda row: len(row.text) + len(json.dumps(
                                 results[row.id].model_dump(exclude={"reason"}), ensure_ascii=False)),
                             budget=3200, progress=self.progress, label="تحقق التصنيفات"):
            verdicts = ask_exact(self.client,
                "راجع كل تصنيف بشكل مستقل من النص الأصلي واللهجة الفلسطينية. "
                "هل المشاعر والمواضيع مدعومة نصياً؟ هل هناك موضوع مهم مفقود أو تصنيف خاطئ؟ "
                "تأكد من أن كل احتياج يمثل سؤالاً أو طلباً أو نقصاً ظاهراً. "
                "أمثلة: مدح القماش وحده = إيجابي بلا احتياج؛ طلب مقاس أكبر = need_large_sizes. "
                "تحقق من أن أسماء المنتجات والمواصفات المطلوبة صريحة في التعليق. "
                "افحص كل تعليق. ضع معرفات التصنيفات المدعومة في accepted_ids؛ "
                "ضع التصنيفات المتعارضة أو الملتبسة في rejected مع id وسبب حتى ست كلمات. "
                "يجب أن يظهر كل معرّف مرة واحدة في إحدى القائمتين.",
                {"comments": dump(group),
                 "classifications": [results[c.id].model_dump(exclude={"reason"}) for c in group],
                 "topic_catalog": TOPICS}, VerificationReview, [row.id for row in group],
            )
            for row in group:
                result = results[row.id]
                verdict = verdicts[row.id]
                if set(result.topics) - TOPICS.keys():
                    issues[row.id] = "رمز موضوع غير صالح."
                elif any(not label or len(label) > 60 or MASK in label for label in result.requested_items):
                    issues[row.id] = "وصف المنتج أو المواصفة يحتاج مراجعة."
                elif result.requested_items and not any(TOPICS[key][1] == "need" for key in result.topics):
                    issues[row.id] = "تفصيل الطلب غير مرتبط بموضوع احتياج."
                elif result.sentiment == "positive" and any(
                    TOPICS[key][1] == "need" for key in result.topics
                ) and not REQUEST_CUES.search(row.text):
                    issues[row.id] = "المدح وحده لا يدعم وجود احتياج."
                elif result.sentiment == "ambiguous":
                    issues[row.id] = "المعنى ملتبس ويحتاج مراجعة بشرية."
                elif not verdict.accepted:
                    issues[row.id] = scrub(clean_text(verdict.reason)) or "تصنيف يحتاج مراجعة."
        return issues

    def strategies(self, strategies: list[Strategy], topics: list[TopicStat],
                   comments: dict[str, Comment]) -> dict[str, str]:
        issues = {}
        stats = {stat.topic_id: stat for stat in topics}
        for group in batches(strategies, STRATEGY_BATCH_SIZE,
                             cost=lambda row: topic_cost(stats[row.topic_id], comments) + len(row.action) + len(row.rationale),
                             budget=2400, progress=self.progress, label="تحقق التوصيات"):
            verdicts = ask_exact(self.client,
                "تحقق أن كل توصية مبنية على الموضوع والشواهد المقدمة وأنها قابلة للتجربة "
                "ولا تضيف ادعاءات أو أعداداً أو ضمانات غير مسندة. "
                "ارفض أي مبرر يزعم وجود طلب بينما النص يمدح فقط، وراجع كل مثال حرفياً. "
                "تحقق أن الإجراء يرتبط بمؤشر الأداء المقترح. "
                "ضع topic_id لكل توصية مقبولة في accepted_ids، والمرفوضة في rejected مع id "
                "وسبب موجز. يجب أن يظهر كل معرّف مرة واحدة في إحدى القائمتين.",
                {"strategies": dump(group),
                 "evidence": [topic_payload(stats[row.topic_id], comments) for row in group]},
                VerificationReview, [row.topic_id for row in group],
            )
            for row in group:
                text = " ".join([row.title, row.action, row.rationale, row.success_metric])
                if re.search(r"\d|[%٪]", text):
                    issues[row.topic_id] = "تحتوي التوصية على كمية رقمية غير مسندة."
                elif not verdicts[row.topic_id].accepted:
                    issues[row.topic_id] = scrub(clean_text(verdicts[row.topic_id].reason)) or "توصية تحتاج مراجعة."
        return issues
