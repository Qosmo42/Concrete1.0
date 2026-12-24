"""Business-outcome measurement plans tied to verified marketing topics."""
from dataclasses import dataclass


@dataclass(frozen=True)
class BusinessKPI:
    name: str
    numerator: str
    denominator: str
    records: str
    direction: str = "ارتفاع"

    @property
    def formula(self) -> str:
        return f"{self.numerator} ÷ {self.denominator} × 100"


def conversion(name: str, inquiries: str) -> BusinessKPI:
    return BusinessKPI(
        name, f"{inquiries} التي انتهت بطلب مدفوع", f"إجمالي {inquiries}",
        "سجل الاستفسارات والطلبات المدفوعة",
    )


def order_issue(name: str, issue: str) -> BusinessKPI:
    return BusinessKPI(name, f"الطلبات المسلّمة التي سجلت {issue}",
                       "إجمالي الطلبات المسلّمة", "سجل الطلبات والشكاوى", "انخفاض")


SIZE_CONVERSION = conversion("معدل تحويل استفسارات المقاسات إلى شراء", "استفسارات المقاسات")
STOCK_CONVERSION = conversion("معدل تحويل طلبات المنتجات إلى شراء", "طلبات المنتجات المطلوبة")
PRICE_CONVERSION = conversion("معدل تحويل استفسارات الأسعار إلى شراء", "استفسارات الأسعار")
DELIVERY_CONVERSION = conversion("معدل تحويل استفسارات التوصيل إلى شراء", "استفسارات التوصيل")
PRODUCT_CONVERSION = conversion("معدل تحويل استفسارات المنتج إلى شراء", "استفسارات المنتج")
ON_TIME = BusinessKPI("نسبة الطلبات المسلّمة في الموعد",
                      "الطلبات المسلّمة ضمن الموعد الموعود",
                      "إجمالي الطلبات المسلّمة", "سجل التسليم والمواعيد الموعودة")

KPI_BY_TOPIC = {
    "need_large_sizes": SIZE_CONVERSION,
    "need_small_sizes": SIZE_CONVERSION,
    "need_sizes": SIZE_CONVERSION,
    "need_colors": conversion("معدل تحويل استفسارات الألوان إلى شراء", "استفسارات الألوان المطلوبة"),
    "need_stock": STOCK_CONVERSION,
    "need_delivery": DELIVERY_CONVERSION,
    "need_payment": BusinessKPI("معدل إتمام الدفع", "الطلبات المدفوعة",
                                "إجمالي محاولات إتمام الطلب", "سجل الدفع والطلبات"),
    "need_price_info": PRICE_CONVERSION,
    "need_product_info": PRODUCT_CONVERSION,
    "need_other": conversion("معدل تحويل الطلبات الخاصة إلى شراء", "الاستفسارات عن الطلب نفسه"),
    "complaint_price": PRICE_CONVERSION,
    "complaint_delay": ON_TIME,
    "complaint_quality": order_issue("معدل شكاوى الجودة لكل طلب", "شكوى جودة"),
    "complaint_service": conversion("معدل تحويل استفسارات الخدمة إلى شراء", "استفسارات الخدمة"),
    "complaint_stock": STOCK_CONVERSION,
    "complaint_fit": order_issue("معدل الإرجاع بسبب عدم المطابقة", "إرجاعاً بسبب عدم المطابقة"),
    "complaint_delivery_cost": DELIVERY_CONVERSION,
    "complaint_return": BusinessKPI("معدل إعادة الشراء بعد حل طلب الإرجاع",
                                    "الزبائن الذين اشتروا مجدداً بعد حسم الإرجاع",
                                    "الزبائن أصحاب طلبات الإرجاع المحسومة",
                                    "سجل الإرجاع والطلبات"),
    "complaint_other": order_issue("معدل الشكاوى المرتبطة بالمشكلة", "شكوى من المشكلة نفسها"),
    "opportunity_promo": conversion("معدل تحويل استفسارات العرض إلى شراء", "استفسارات العرض"),
    "opportunity_loyalty": BusinessKPI("معدل الشراء المتكرر أو المحال",
                                     "الطلبات المدفوعة من زبائن عائدين أو بإحالة موثقة",
                                     "إجمالي الطلبات المدفوعة", "سجل الطلبات ومصدر الإحالة"),
    "opportunity_content": conversion("معدل تحويل استفسارات المحتوى إلى شراء", "استفسارات المنشور التجريبي"),
    "opportunity_other": conversion("معدل تحويل استفسارات التجربة إلى شراء", "استفسارات التجربة التسويقية"),
}

MEASUREMENT_WINDOW = "قارن أسبوعين قبل التجربة بأسبوعين بعدها من السجلات ذاتها."
MEASUREMENT_NOTE = "مؤشر مقترح للقياس من سجلات المتجر؛ قيمته الحالية تحتاج بيانات المبيعات الفعلية."


def kpi_for_topic(topic_id: str) -> BusinessKPI:
    return KPI_BY_TOPIC[topic_id]
