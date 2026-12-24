"""Professional RTL PDF reports with embedded Windows Arabic-compatible fonts."""
from datetime import date
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import os

import arabic_reshaper
from bidi.algorithm import get_display
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from .domain import Result, SENTIMENTS, TOPICS
from .ingestion import clean_text
from .kpis import MEASUREMENT_NOTE, MEASUREMENT_WINDOW, kpi_for_topic

NAVY = HexColor("#102B42")
EMERALD = HexColor("#00866D")
MUTED = HexColor("#526C80")
LIGHT = HexColor("#E8F4F1")
FONT = "MarketArabic"
BOLD = "MarketArabicBold"


@lru_cache(maxsize=1)
def register_fonts():
    candidates = []
    windows_root = os.environ.get("WINDIR") or os.environ.get("SystemRoot")
    if windows_root:
        windows = Path(windows_root) / "Fonts"
        candidates.extend([
            (windows / "arial.ttf", windows / "arialbd.ttf"),
            (windows / "tahoma.ttf", windows / "tahomabd.ttf"),
        ])
    candidates += [
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
         Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
    ]
    for regular, bold in candidates:
        if regular.is_file() and bold.is_file():
            pdfmetrics.registerFont(TTFont(FONT, str(regular)))
            pdfmetrics.registerFont(TTFont(BOLD, str(bold)))
            return
    raise RuntimeError("لم يتم العثور على خط عربي مناسب لتوليد التقرير.")


def rtl(text: str) -> str:
    text = clean_text(str(text))
    # Preserve Arabic and Latin text while labelling glyphs absent from the
    # embedded font, such as color emoji, in the PDF evidence.
    supported = pdfmetrics.getFont(FONT).face.charWidths
    text = "".join(char if ord(char) in supported else "[رمز]" for char in text)
    return get_display(arabic_reshaper.reshape(text), base_dir="R")


def wrap(text: str, size: float, width: float, font: str = FONT) -> list[str]:
    lines = []
    line = ""
    for word in str(text).split():
        candidate = f"{line} {word}".strip()
        if pdfmetrics.stringWidth(rtl(candidate), font, size) > width and line:
            lines.append(line)
            line = word
        else:
            line = candidate
        # Long URLs, identifiers or unbroken words must also wrap.
        while pdfmetrics.stringWidth(rtl(line), font, size) > width:
            cut = 1
            while cut < len(line) and pdfmetrics.stringWidth(rtl(line[:cut + 1]), font, size) <= width:
                cut += 1
            lines.append(line[:cut])
            line = line[cut:]
    if line:
        lines.append(line)
    return lines or [""]


class Report:
    def __init__(self, stream: BytesIO, result: Result):
        register_fonts()
        self.canvas = canvas.Canvas(stream, pagesize=A4)
        self.canvas.setTitle("Market Pulse | Customer comment analysis")
        self.width, self.height = A4
        self.margin = 42
        self.right = self.width - self.margin
        self.content_width = self.width - 2 * self.margin
        self.page = 0
        self.result = result
        self.new_page()

    def new_page(self):
        if self.page:
            self.footer()
            self.canvas.showPage()
        self.page += 1
        c = self.canvas
        c.setFillColor(NAVY)
        c.rect(0, self.height - 82, self.width, 82, fill=1, stroke=0)
        c.setFont(BOLD, 23)
        c.setFillColor(white)
        c.drawRightString(self.right, self.height - 40, rtl("نبض السوق"))
        c.setFillColor(HexColor("#66D6BB"))
        c.setFont("Helvetica-Bold", 12)
        c.drawString(self.margin, self.height - 39, "MARKET PULSE")
        c.setFont(FONT, 10)
        c.setFillColor(white)
        c.drawRightString(self.right, self.height - 59, rtl("تقرير تحليل تعليقات الزبائن"))
        self.y = self.height - 108
        if self.result.source == "demo":
            self.paragraph("بيانات تجريبية اصطناعية • تصنيفات وتوصيات يدوية", 11, EMERALD, BOLD)
        elif self.result.synthetic:
            provider = "السحابي (Groq)" if self.result.source == "groq" else "المحلي (Ollama)"
            self.paragraph(f"عينة تجريبية اصطناعية • تحليل فعلي بالنموذج {provider}", 11, EMERALD, BOLD)

    def footer(self):
        c = self.canvas
        c.setStrokeColor(LIGHT)
        c.line(self.margin, 43, self.right, 43)
        c.setFillColor(MUTED)
        c.setFont(FONT, 9)
        c.drawRightString(self.right, 29, rtl("نبض السوق | جامعة القدس المفتوحة"))
        c.drawString(self.margin, 29, str(self.page))

    def space(self, height: float):
        if self.y - height < 62:
            self.new_page()

    def paragraph(self, text: str, size: int = 11, color=NAVY, font=FONT):
        lines = wrap(text, size, self.content_width, font)
        for line in lines:
            self.space(size + 7)
            self.canvas.setFont(font, size)
            self.canvas.setFillColor(color)
            self.canvas.drawRightString(self.right, self.y, rtl(line))
            self.y -= size + 7
        self.y -= 4

    def heading(self, text: str):
        self.space(54)
        self.y -= 10
        self.paragraph(text, 15, EMERALD, BOLD)
        self.canvas.setStrokeColor(LIGHT)
        self.canvas.line(self.margin, self.y + 1, self.right, self.y + 1)
        self.y -= 10

    def sentiment_bars(self):
        self.space(128)
        counts = self.result.sentiment_counts
        total = len(self.result.comments)
        for key, color in zip(SENTIMENTS, ("#00866D", "#7897AD", "#D16D59", "#D6A24D")):
            self.canvas.setFont(FONT, 11)
            self.canvas.setFillColor(NAVY)
            self.canvas.drawRightString(self.right, self.y, rtl(SENTIMENTS[key]))
            bar_right = self.right - 120
            bar_width = 205
            self.canvas.setFillColor(LIGHT)
            self.canvas.roundRect(bar_right - bar_width, self.y - 4, bar_width, 11, 5, fill=1, stroke=0)
            count = counts[key]
            if count:
                length = bar_width * count / max(total, 1)
                self.canvas.setFillColor(HexColor(color))
                self.canvas.roundRect(bar_right - length, self.y - 4, length, 11,
                                      min(5, length / 2), fill=1, stroke=0)
            self.canvas.setFillColor(NAVY)
            self.canvas.setFont(FONT, 10)
            self.canvas.drawString(self.margin, self.y, f"{count}  ({count / max(total, 1):.0%})")
            self.y -= 26

    def topic_row(self, item):
        label_width = 200
        evidence_width = self.content_width - label_width - 16
        labels = wrap(f"{item.label} | {item.count} تعليق", 11, label_width, BOLD)
        sample = item.evidence_ids[:12]
        ids = "  ".join(sample)
        if item.count > len(sample):
            ids += f"  (+{item.count - len(sample)})"
        evidence = []
        line = ""
        for key in ids.split():
            candidate = f"{line}  {key}".strip()
            if pdfmetrics.stringWidth(candidate, FONT, 9) > evidence_width and line:
                evidence.append(line)
                line = key
            else:
                line = candidate
        if line:
            evidence.append(line)
        height = max(len(labels), len(evidence)) * 15 + 12
        self.space(height)
        c = self.canvas
        c.setFillColor(NAVY)
        c.setFont(BOLD, 11)
        for i, line in enumerate(labels):
            c.drawRightString(self.right, self.y - i * 15, rtl(line))
        c.setFont(FONT, 9)
        c.setFillColor(MUTED)
        for i, line in enumerate(evidence):
            c.drawString(self.margin, self.y - i * 15, line)
        self.y -= height
        c.setStrokeColor(LIGHT)
        c.line(self.margin, self.y + 8, self.right, self.y + 8)

    def finish(self):
        self.footer()
        self.canvas.save()


def generate_pdf(result: Result) -> bytes:
    stream = BytesIO()
    report = Report(stream, result)
    source = {"ollama": "تحليل فعلي بواسطة Ollama", "groq": "تحليل فعلي بواسطة Groq",
              "demo": "عرض تجريبي مرجعي"}[result.source]
    report.paragraph(f"المصدر: {source} | التاريخ: {date.today().isoformat()}")
    report.paragraph(f"النموذج: {result.model}", 10, MUTED)
    report.heading("ملخص العينة")
    stat = result.preparation
    report.paragraph(f"المدخلات: {stat.received} | التعليقات الصالحة: {stat.retained} | "
                     f"المكررة: {stat.duplicates} | الفارغة: {stat.empty} | غير الصالحة: {stat.invalid}")
    report.paragraph(f"تعليقات حُجبت منها بيانات شخصية: {stat.redacted} | "
                     f"حالات تتطلب المراجعة: {result.sentiment_counts['ambiguous']} | "
                     f"إعادات التحليل: {result.retries}", 10, MUTED)
    report.heading("توزيع آراء الزبائن")
    report.sentiment_bars()
    report.paragraph("النسب من جميع التعليقات الصالحة. الحالات الملتبسة لا تدخل في تكرارات الموضوعات.", 10, MUTED)
    report.paragraph("تصف النتائج العينة المدخلة وحدها. قد يجمع التعليق الواحد عدة موضوعات. "
                     "يظل القرار لصاحب المتجر.", 10, MUTED)
    report.paragraph("تعرض الجداول ما يصل إلى 12 معرّفاً داعماً لكل موضوع. الشواهد الكاملة متاحة في اللوحة.", 10, MUTED)
    for kind, heading in (("need", "احتياجات الزبائن"), ("complaint", "المشكلات المتكررة"),
                          ("opportunity", "الفرص التسويقية")):
        report.heading(heading)
        topics = [item for item in result.topics if item.kind == kind]
        if not topics:
            report.paragraph("لم تظهر موضوعات مؤكدة ضمن هذه الفئة.")
        for item in topics:
            report.topic_row(item)
    if result.request_details:
        report.heading("المنتجات والمواصفات المطلوبة")
        for item in result.request_details:
            report.topic_row(item)
    stats = {stat.topic_id: stat for stat in result.topics}
    lookup = {row.id: row.text for row in result.comments}
    if not result.recommendations:
        report.heading("توصيات تسويقية قابلة للتجربة")
        report.paragraph("لا توجد توصيات معتمدة من هذا التحليل.")
    for index, row in enumerate(result.recommendations):
        item = stats[row.topic_id]
        kpi = kpi_for_topic(row.topic_id)
        paragraphs = [
            (row.title, 13, EMERALD, BOLD),
            (f"{item.label} | {item.count} تعليق داعم", 11, NAVY, BOLD),
            (row.action, 11, NAVY, FONT),
            ("المبرر: " + row.rationale, 10, MUTED, FONT),
            ("مؤشر الأداء المقترح: " + kpi.name, 10, NAVY, BOLD),
            ("طريقة الحساب: " + kpi.formula, 10, NAVY, FONT),
            (f"الاتجاه المطلوب: {kpi.direction} | المصدر: {kpi.records}", 10, MUTED, FONT),
            (MEASUREMENT_WINDOW, 10, MUTED, FONT),
            ("عينة من الشواهد المنزوعة الهوية:", 10, MUTED, FONT),
        ]
        paragraphs.extend((f"{key} | {lookup[key]}", 10, NAVY, FONT)
                          for key in item.evidence_ids[:3])
        height = sum(len(wrap(text, size, report.content_width, font)) * (size + 7) + 4
                     for text, size, _, font in paragraphs)
        if index == 0:
            report.space(min(height + 76, 580))
            report.heading("توصيات تسويقية قابلة للتجربة")
            report.paragraph(MEASUREMENT_NOTE, 10, MUTED)
        else:
            report.space(min(height, 580))
        for paragraph in paragraphs:
            report.paragraph(*paragraph)
    if result.suspended or result.review:
        report.heading("حالات معلقة للمراجعة البشرية")
        for key, reason in result.review.items():
            report.paragraph(f"{key} | {reason}", 10)
        for key, reason in result.suspended.items():
            report.paragraph(f"{TOPICS[key][0]} | {reason}", 10)
    report.finish()
    return stream.getvalue()
