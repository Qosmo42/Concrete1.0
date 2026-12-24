"""Curated synthetic reference data. No model inference is claimed."""
import csv
from pathlib import Path

from .domain import Classification, Result, Strategy
from .ingestion import prepare
from .kpis import kpi_for_topic

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def labeled_examples() -> list[dict]:
    with (DATA_DIR / "labeled_comments.csv").open(encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


DEMO_STRATEGIES = {
    "need_large_sizes": (
        "اختبر الطلب على المقاسات الكبيرة",
        "انشر استطلاعاً عن المقاسات المطلوبة وافتح قائمة حجز مسبق قبل شراء مخزون جديد.",
        "تكرر الاستفسار عن المقاسات الواسعة وظهرت شكاوى من عدم توفرها.",
    ),
    "opportunity_loyalty": (
        "حوّل رضا الزبائن إلى توصيات",
        "اطلب من الزبائن الراضين مشاركة تجربتهم بإذنهم، وشجع الإحالات بمكافأة بسيطة.",
        "عبّر زبائن عن رغبتهم في تكرار الشراء أو التوصية بالمتجر.",
    ),
    "complaint_price": (
        "وضّح قيمة المنتج والسعر",
        "اذكر تكلفة القطعة وما يشمله السعر، واختبر عرضاً على طقم منتقًى دون خفض كل الأسعار.",
        "تكررت اعتراضات على ارتفاع السعر أو اختلافه.",
    ),
    "complaint_delay": (
        "حسّن تجربة التوصيل",
        "حدّد موعداً واقعياً للتسليم وأرسل تحديثاً للزبون عند التأخر.",
        "ذكرت تعليقات انتظار الطلب أو تأخره عن الموعد.",
    ),
    "need_colors": (
        "اختبر الألوان المطلوبة",
        "اعرض عينة من الألوان المطلوبة في منشور تصويت ثم وفّر الأكثر طلباً تدريجياً.",
        "طلب الزبائن ألواناً غير متوفرة ضمن التشكيلة.",
    ),
    "complaint_quality": (
        "راجع جودة القطع قبل الشحن",
        "افحص الخياطة والسحّابات وثبات اللون، وأضف تعليمات العناية إلى وصف المنتج.",
        "وردت شكاوى من الخياطة والقماش وتغير اللون.",
    ),
}

DEMO_REQUESTS = {
    41: ["مقاسات كبيرة"], 43: ["بلوزات"], 44: ["مقاسات كبيرة"],
    45: ["تشكيلة شتوية"], 46: ["لون كحلي"], 47: ["الدفع عند الاستلام"],
    48: ["فساتين", "طول الفستان"], 49: ["مقاسات كبيرة", "XXL"],
    50: ["توفر المنتجات"], 51: ["لون أبيض", "لون بيج"],
    52: ["جدول المقاسات"], 54: ["مقاسات صغيرة"], 55: ["أطقم"],
    56: ["جاكيتات", "صورة من الخلف"], 57: ["مقاسات كبيرة", "فساتين"],
    58: ["نوع القماش"], 59: ["لون أسود"], 61: ["لون أخضر غامق"],
    62: ["تحويل بنكي"], 64: ["مقاسات كبيرة"], 65: ["بناطيل"],
    67: ["مقاسات صغيرة", "جاكيتات"], 69: ["شنط"], 70: ["مقاسات كبيرة"],
    77: ["مقاسات كبيرة"], 90: ["مقاسات كبيرة"], 95: ["جدول المقاسات"],
    96: ["ألوان إضافية"],
}


def demo_result() -> Result:
    examples = labeled_examples()
    comments, stats = prepare(row["comment"] for row in examples)
    by_id = {f"C{i:04d}": row for i, row in enumerate(examples, 1)}
    classifications = [
        Classification(id=comment.id, sentiment=by_id[comment.id]["sentiment"],
                       topics=by_id[comment.id]["topics"].split("|") if by_id[comment.id]["topics"] else [],
                       reason="تصنيف مرجعي أُعد يدوياً ضمن البيانات التجريبية.",
                       requested_items=DEMO_REQUESTS.get(int(comment.id[1:]), []))
        for comment in comments
    ]
    result = Result(comments, classifications, [], stats, "demo", "تصنيفات مرجعية يدوية",
                    synthetic=True)
    for stat in result.topics:
        if stat.topic_id in DEMO_STRATEGIES:
            title, action, rationale = DEMO_STRATEGIES[stat.topic_id]
            result.recommendations.append(Strategy(topic_id=stat.topic_id, title=title,
                                                   action=action, rationale=rationale,
                                                   success_metric=kpi_for_topic(stat.topic_id).name))
    return result
