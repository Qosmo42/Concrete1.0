"""Bounded Excel loading and deterministic privacy filtering."""
import io
import re
import unicodedata
import zipfile
from collections.abc import Iterable

import pandas as pd
from openpyxl import load_workbook

from .domain import Comment, PreparationStats

MAX_ROWS = 2000
MAX_TEXT = 1000
MASK = "[محجوب]"
HEADER_NAMES = ("التعليق", "تعليق", "التعليقات", "نص التعليق", "comment", "comments", "text")

PII_PATTERNS = [
    r"\b[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}\b",
    r"(?:https?://|www\.)\S+",
    r"(?<!\w)@[\w.\-]+",
    r"(?<!\d)(?:\+|00)?\d(?:[\d\s().\-]*\d){6,}(?!\d)",
    r"(?:اسمي|إسمي|اسم الزبون|اسم العميل|الاسم)\s*[:：]?\s+[^،,؛;.!؟\n]{2,80}",
    r"(?:عنواني|عنوان المنزل|العنوان)\s*[:：]?\s*[^،,؛;.!؟\n]{2,100}",
    r"(?:رقم الهوية|رقم الحساب|رقم البطاقة)\s*[:：]?\s*[^،,؛;.!؟\n]{2,60}",
    # Common personal first names followed by an explicit Palestinian
    # conversational action. The context constraint protects product names.
    r"(?<!\w)(?:سامر|سمير|محمد|أحمد|احمد|محمود|خالد|عمر|إبراهيم|ابراهيم|"
    r"يوسف|حسن|حسين|علي|رامي|سامي|سارة|مريم|فاطمة|ليلى|هبة|رنا|يارا|نور|"
    r"أمل|امل|آية|اية|دينا|لينا|منى)(?=\s+(?:بس[أا]ل|بيس[أا]ل|بتس[أا]ل|"
    r"بده|بدها|بدّو|بدّها|حكى|حكت|اتصل|اتصلت|طلب|طلبت|استفسر|استفسرت)\b)",
]


class InputError(ValueError):
    pass


def excel_table(content: bytes, filename: str) -> pd.DataFrame:
    if not filename.lower().endswith(".xlsx"):
        raise InputError("يرجى رفع ملف Excel بصيغة XLSX.")
    if not content or len(content) > 10 * 1024 * 1024:
        raise InputError("حجم الملف غير صالح. الحد الأقصى 10 ميغابايت.")
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            if sum(item.file_size for item in archive.infolist()) > 50 * 1024 * 1024:
                raise InputError("الملف بعد فك الضغط كبير جداً.")
            if len(archive.infolist()) > 1000:
                raise InputError("بنية ملف Excel غير مدعومة.")
        book = load_workbook(io.BytesIO(content), read_only=True, data_only=False,
                             keep_links=False)
        try:
            sheet = book.worksheets[0]
            if (sheet.max_column or 1) > 50 or (sheet.max_row or 1) > MAX_ROWS + 1:
                raise InputError("الحد الأقصى 2000 تعليق و50 عموداً في الورقة الأولى.")
            rows = list(sheet.iter_rows(max_row=MAX_ROWS + 1, max_col=sheet.max_column or 1))
            while rows and all(cell.value is None for cell in rows[-1]):
                rows.pop()
            if not rows:
                raise InputError("الملف فارغ.")
            headers = []
            for index, cell in enumerate(rows[0]):
                name = str(cell.value or f"عمود {index + 1}").strip()
                headers.append(f"{name} ({index + 1})" if name in headers else name)
            # Formula cells cannot be customer comment text.
            values = [[None if cell.data_type in ("f", "e") else cell.value
                       for cell in row] for row in rows[1:]]
            if not values:
                raise InputError("لا توجد تعليقات بعد صف العناوين.")
            return pd.DataFrame(values, columns=headers)
        finally:
            book.close()
    except InputError:
        raise
    except Exception as exc:
        raise InputError("تعذر قراءة الملف. تأكد من أنه ملف XLSX سليم.") from exc


def preferred_column(columns: Iterable[str]) -> int:
    return next((i for i, col in enumerate(columns, 0)
                 if col.strip().casefold() in HEADER_NAMES), 0)


def scrub(text: str) -> str:
    for pattern in PII_PATTERNS:
        text = re.sub(pattern, MASK, text, flags=re.IGNORECASE)
    return text


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = "".join(c for c in text if unicodedata.category(c) not in ("Cc", "Cf")
                   or c in "\n\r\t")
    return " ".join(text.split())


def fingerprint(text: str) -> str:
    text = re.sub(r"[\u064B-\u065F\u0670ـ]", "", text.casefold())
    text = re.sub(r"[أإآ]", "ا", text)
    return "".join(c for c in text if c.isalnum() or c == "_"
                   or unicodedata.category(c) in ("So", "Sk"))


def meaningful(text: str) -> bool:
    return any(c.isalpha() or unicodedata.category(c) == "So" for c in text.replace(MASK, ""))


def prepare(values: Iterable[object]) -> tuple[list[Comment], PreparationStats]:
    comments = []
    stats = PreparationStats()
    seen = set()
    for value in values:
        stats.received += 1
        if stats.received > MAX_ROWS:
            raise InputError("الحد الأقصى 2000 تعليق لكل تحليل.")
        if value is None or (isinstance(value, float) and pd.isna(value)):
            stats.empty += 1
            continue
        if not isinstance(value, str):
            stats.invalid += 1
            continue
        text = clean_text(value)
        if not text:
            stats.empty += 1
            continue
        if len(text) > MAX_TEXT:
            stats.invalid += 1
            continue
        masked = scrub(text)
        if masked != text:
            stats.redacted += 1
        if not meaningful(masked):
            stats.invalid += 1
            continue
        key = fingerprint(masked)
        if key in seen:
            stats.duplicates += 1
            continue
        seen.add(key)
        comments.append(Comment(id=f"C{stats.received:04d}", text=masked))
    stats.retained = len(comments)
    if not comments:
        raise InputError("لا توجد تعليقات نصية صالحة للتحليل.")
    return comments, stats
