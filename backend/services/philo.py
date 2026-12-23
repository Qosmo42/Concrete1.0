"""v13 philosophy tutor: question-type detection and prompt building.

Detection is rule-based (transparent, works without any AI key) using the Moroccan BAC wording,
plus the extra cues admins add to each methodology template. It returns the reasons, so the student
sees WHY a methodology was chosen and can override it.
"""
from __future__ import annotations

import json
import re

from ..models import Philosopher, PhiloConcept, PhiloMethod, PhiloRubric

TYPE_LABELS = {
    "problematic": ("سؤال إشكالي", "Question problématique"),
    "text": ("تحليل نص فلسفي", "Analyse de texte"),
    "quote": ("تحليل قولة فلسفية", "Analyse de citation"),
    "conceptual": ("سؤال مفاهيمي", "Question conceptuelle"),
    "knowledge": ("سؤال معرفي", "Question de connaissance"),
    "discussion": ("سؤال للمناقشة", "Question de discussion"),
    "synthesis": ("سؤال تركيبي", "Question de synthèse"),
}

MODES = {
    "text_analysis": "تحليل نص",
    "quote_analysis": "تحليل قولة",
    "question": "سؤال فلسفي (إنشاء كامل)",
    "intro_only": "المقدمة فقط",
    "discussion_only": "المناقشة فقط",
    "full": "جواب منظم كامل",
    "revision_summary": "ملخص للمراجعة",
    "argument_map": "خريطة الحجاج",
}

_DIACRITICS = re.compile(r"[ً-ْـ]")


def norm(text: str) -> str:
    t = _DIACRITICS.sub("", text or "")
    t = re.sub("[إأآا]", "ا", t).replace("ى", "ي").replace("ة", "ه")
    return " ".join(t.lower().split())


# (type, pattern on normalised text, weight, reason)
RULES = [
    ("conceptual", r"^(ما المقصود|ما معني|عرف|حدد دلاله|حدد مفهوم|ما الفرق بين|qu'est-ce que|definissez|définissez)", 5, "يبدأ بطلب تعريف أو تحديد دلالة مفهوم"),
    ("knowledge", r"(اعرض موقف|ما موقف|ما تصور|بين موقف|ابرز موقف|exposez la (these|thèse|position))", 5, "يطلب عرض موقف أو تصور فيلسوف"),
    ("synthesis", r"^(ركب|استخلص|ما الخلاصه|synthetisez|synthétisez)", 5, "يطلب تركيبا أو استخلاصا"),
    ("discussion", r"^(ناقش|ما قيمه|ما حدود|قيم |discutez|evaluez|évaluez)", 4, "يطلب مناقشة أو تقييم أطروحة"),
    ("problematic", r"^(هل |الي اي حد|الى اي حد|بأي معني|باي معني|est-ce que|peut-on|dans quelle mesure|faut-il)", 4, "سؤال مفتوح يبدأ بأداة استفهام إشكالية"),
    ("text", r"(حلل النص|حلل هذا النص|انطلاقا من النص|النص التالي|analysez le texte|ce texte)", 6, "المطلب يذكر النص صراحة"),
    ("quote", r"(القوله|قوله|اوضح مضمون القوله|la citation|cette citation)", 6, "المطلب يذكر القولة صراحة"),
]


def detect(text: str, extra_cues: dict[str, list[str]] | None = None) -> dict:
    raw = (text or "").strip()
    t = norm(raw)
    words = len(re.findall(r"\w+", raw))
    scores = {k: 0.0 for k in TYPE_LABELS}
    reasons = {k: [] for k in TYPE_LABELS}
    for kind, pattern, weight, reason in RULES:
        if re.search(pattern, t):
            scores[kind] += weight
            reasons[kind].append(reason)
    quoted = re.findall(r"[«\"“]([^»\"”]{10,})[»\"”]", raw)
    if quoted:
        q_words = max(len(q.split()) for q in quoted)
        if q_words <= 60:
            scores["quote"] += 3
            reasons["quote"].append("يتضمن قولة قصيرة بين علامتي تنصيص")
        else:
            scores["text"] += 3
            reasons["text"].append("يتضمن مقطعا طويلا بين علامتي تنصيص")
    if words >= 90:
        scores["text"] += 4
        reasons["text"].append(f"طول الوثيقة ({words} كلمة) يناسب نصا فلسفيا")
    elif 15 <= words < 90 and (quoted or re.search(r"(اوضح|بين|حلل).*(ناقش|وناقش)", t)):
        scores["quote"] += 2
        reasons["quote"].append("قولة متبوعة بمطلب تحليل ومناقشة")
    if words < 40 and (raw.endswith("?") or raw.endswith("؟")) and not quoted:
        scores["problematic"] += 2
        reasons["problematic"].append("سؤال قصير ينتهي بعلامة استفهام")
    if re.search(r"\([^)]*(\d{3,4}|ص\.|p\.)[^)]*\)\s*$", raw):
        scores["text"] += 2
        reasons["text"].append("ينتهي بإحالة على مصدر (مؤلف، صفحة)")
    for kind, cues in (extra_cues or {}).items():
        if kind in scores:
            for cue in cues:
                c = norm(cue)
                if c and len(c) >= 3 and c in t:
                    scores[kind] += 1
                    reasons[kind].append(f"عبارة دالة: « {cue} »")
                    break
    # the three BAC formats take precedence over sub-question cues found inside a long text
    if words >= 90:
        for k in ("conceptual", "knowledge", "synthesis", "discussion", "problematic"):
            scores[k] *= 0.5
    best = max(scores, key=lambda k: scores[k])
    total = sum(scores.values())
    if total == 0:
        best, conf = "problematic", 0.3
        reasons[best].append("لا مؤشر واضح: نفترض سؤالا إشكاليا، يمكنك تغيير النوع")
    else:
        conf = round(scores[best] / total, 2)
    ranked = sorted(((k, v) for k, v in scores.items() if v > 0 and k != best), key=lambda kv: -kv[1])
    return {"type": best, "label_ar": TYPE_LABELS[best][0], "label_fr": TYPE_LABELS[best][1], "confidence": conf,
            "reasons": reasons[best], "words": words,
            "alternatives": [{"type": k, "label_ar": TYPE_LABELS[k][0], "score": v} for k, v in ranked[:3]],
            "uncertain": conf < 0.55 or total < 3}


def method_cues() -> dict[str, list[str]]:
    return {m.question_type: json.loads(m.cues_json or "[]") for m in PhiloMethod.query.filter_by(enabled=True)}


def method_for(qtype: str) -> PhiloMethod | None:
    return PhiloMethod.query.filter_by(question_type=qtype, enabled=True).first()


def relevant_philosophers(text: str, limit: int = 12) -> list[Philosopher]:
    """Philosophers whose concepts/positions match words of the question (verified-first)."""
    t = norm(text)
    scored = []
    for p in Philosopher.query.filter_by(published=True):
        positions = json.loads(p.positions_json or "[]")
        hay = [norm(x.get("concept", "")) for x in positions] + [norm(c) for c in (p.concepts or "").split(",")]
        hits = sum(1 for h in hay if h and len(h) >= 3 and h in t)
        if norm(p.name_ar) in t or (p.name_fr and p.name_fr.lower() in (text or "").lower()):
            hits += 5
        if hits:
            scored.append((hits + (0.5 if p.reviewed else 0), p))
    scored.sort(key=lambda x: -x[0])
    return [p for _, p in scored[:limit]]


def references_block(philosophers: list[Philosopher]) -> str:
    if not philosophers:
        return ("لا توجد في قاعدة البيانات مواقف مرتبطة مباشرة بهذا الموضوع. إذا ذكرت فيلسوفا فاقتصر على المواقف "
                "المعروفة جدا وأشر بوضوح إلى ضرورة التحقق منها.")
    lines = ["مواقف من قاعدة بيانات المنصة (صياغات وليست اقتباسات حرفية):"]
    for p in philosophers:
        for pos in json.loads(p.positions_json or "[]"):
            status = "مراجع من أستاذ" if p.reviewed else "غير مراجع بعد"
            lines.append(f"- {p.name_ar} ({p.name_fr}) — {pos.get('concept', '')}: {pos.get('position_ar', '')} [{status}]")
    return "\n".join(lines)


def default_rubric(qtype: str | None = None) -> PhiloRubric | None:
    rows = PhiloRubric.query.all()
    for r in rows:
        if qtype and qtype in (r.question_types or "").split(","):
            return r
    return next((r for r in rows if r.is_default), rows[0] if rows else None)


def concepts_in(text: str, limit: int = 10) -> list[PhiloConcept]:
    t = norm(text)
    return [c for c in PhiloConcept.query.all() if norm(c.term_ar) and norm(c.term_ar) in t][:limit]


def keyword_overlap(expected: str, given: str) -> float:
    """Rough indicator (0..1) used only when no AI is configured; shown as approximate."""
    stop = {"في", "من", "علي", "الي", "ان", "هو", "هي", "ما", "لا", "التي", "الذي", "عن", "مع", "كل", "و", "او", "ثم", "هذا", "هذه"}
    a = {w for w in re.findall(r"\w+", norm(expected)) if len(w) > 2 and w not in stop}
    b = {w for w in re.findall(r"\w+", norm(given)) if len(w) > 2 and w not in stop}
    return round(len(a & b) / len(a), 2) if a else 0.0
