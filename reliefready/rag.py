"""Retrieval-Augmented Generation (RAG) engine.

1. Approved documents are read from the database and split into sections.
2. A TF-IDF search index is built (fast, no downloads, works offline).
3. For each question the best passages are retrieved.
4. If an AI key is configured, the LLM writes a grounded answer from those
   passages; otherwise the app quotes the official steps directly.
"""
import re
import json

import streamlit as st
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from . import db, llm, seed_data

URDU_RE = re.compile(r"[\u0600-\u06FF]")
MIN_SCORE = 0.06


def is_urdu(text):
    return bool(URDU_RE.search(text or ""))


# ------------------------------------------------------------------ chunking
def chunk_document(doc):
    text = doc["content"] or ""
    chunks = []
    sections = re.split(r"\n(?=##\s)", text)
    for sec in sections:
        lines = sec.strip().splitlines()
        if not lines:
            continue
        heading = lines[0].lstrip("#").strip() if lines[0].startswith("#") else "Overview"
        body = "\n".join(lines[1:] if lines[0].startswith("#") else lines).strip()
        if not body:
            continue
        # split very long sections (uploaded PDFs) into ~1200 character pieces
        paras, buf = re.split(r"\n\s*\n", body), ""
        for para in paras:
            if len(buf) + len(para) > 1200 and buf:
                chunks.append((heading, buf.strip()))
                buf = ""
            buf += para + "\n\n"
        if buf.strip():
            chunks.append((heading, buf.strip()))
    return [{"doc_id": doc["id"], "title": doc["title"], "authority": doc["authority"],
             "disaster": doc["disaster"] or "general", "section": h, "text": t} for h, t in chunks]


@st.cache_resource(show_spinner="Preparing the knowledge base...")
def build_index(signature):
    docs = db.fetch(db.documents, db.documents.c.status == "approved")
    chunks = [c for d in docs for c in chunk_document(d)]
    if not chunks:
        return None
    corpus = [f"{c['title']} {c['section']} {c['section']} {c['text']}" for c in chunks]
    vec = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, stop_words="english", min_df=1)
    matrix = vec.fit_transform(corpus)
    return {"chunks": chunks, "vec": vec, "matrix": matrix}


def get_index():
    return build_index(db.docs_signature())


# ------------------------------------------------------------------ helpers
def detect_disaster(text):
    t = (text or "").lower()
    best, hits = None, 0
    for key, words in seed_data.DISASTER_KEYWORDS.items():
        n = sum(len(w) for w in words if w in t)
        if n > hits:
            best, hits = key, n
    return best


def detect_emergency(text):
    t = (text or "").lower()
    return any(w in t for w in seed_data.EMERGENCY_WORDS)


def expand_query(text):
    extra = [en for ur, en in seed_data.URDU_EXPANSION.items() if ur in text]
    return text + " " + " ".join(extra)


PHASE_WORDS = {
    "during": ["during", "now", "entering", "happening", "trapped", "stuck", "indoors", "outdoors", "outside", "field",
               "caught", "rising", "ابھی", "دوران"],
    "before": ["before", "prepare", "preparation", "ready", "plan", "kit", "تیاری", "پہلے"],
    "after": ["after", "return", "back home", "recover", "clean up", "aftershock", "بعد", "واپس"],
}
GENERIC_WORDS = {"during": ["what should i do", "what to do", "protect", "keep", "safe", "کیا کروں", "کیا کریں", "محفوظ"],
                 "before": ["protect", "keep", "safe", "محفوظ"]}
SECTION_PHASE = {"during": ["during", "respond", "what to do"], "before": ["before", "prepare", "prevention"],
                 "after": ["after", "recover"]}


def detect_phases(text):
    t = (text or "").lower()
    found = {p for p, words in PHASE_WORDS.items() if any(w in t for w in words)}
    if not (found & {"before", "after"}):   # generic wording only counts when no explicit phase is named
        found |= {p for p, words in GENERIC_WORDS.items() if any(w in t for w in words)}
    return found


def retrieve(query, k=4):
    idx = get_index()
    if not idx:
        return []
    hint = detect_disaster(query)
    phases = detect_phases(query)
    ql = query.lower().strip()
    definition = (ql.startswith(("what is", "what are", "what's", "define", "explain")) and "warning" not in ql
                  and "sign" not in ql and "should" not in ql) or "کیا ہے" in query or "کیا ہوتا" in query
    if definition:
        phases = set()
    wants_contacts = any(w in query.lower() for w in ["call", "number", "helpline", "contact", "نمبر", "فون"])
    q = idx["vec"].transform([expand_query(query)])
    scores = cosine_similarity(q, idx["matrix"]).ravel()
    for i, c in enumerate(idx["chunks"]):
        sec = c["section"].lower()
        if hint and c["disaster"] == hint:
            scores[i] *= 2.0
        elif hint and c["disaster"] == "general":
            scores[i] *= 0.8
        if any(any(w in sec for w in SECTION_PHASE[p]) for p in phases):
            scores[i] = scores[i] * 2.0 + (0.12 if (hint and c["disaster"] == hint) else 0.03)
        elif phases and any(w in sec for ws in SECTION_PHASE.values() for w in ws):
            scores[i] *= 0.6
        elif not phases and not definition and any(w in sec for w in SECTION_PHASE["during"]):
            scores[i] *= 1.3
        if "who to call" in sec and not wants_contacts:
            scores[i] *= 0.4
        if sec == "overview":
            scores[i] = scores[i] * 2.5 + (0.15 if (hint and c["disaster"] == hint) else 0) if definition else scores[i] * (0.35 if phases else 0.6)
        scores[i] *= min(1.0, (len(c["text"]) / 350) ** 0.25)
    order = scores.argsort()[::-1][:k]
    return [dict(idx["chunks"][i], score=float(scores[i])) for i in order if scores[i] > 0]


def _steps_from(text, limit=6):
    lines = []
    for ln in text.splitlines():
        s = ln.strip()
        m = re.match(r"^(\d+[\.\)]|[-*•])\s+(.*)", s)
        if m:
            lines.append(m.group(2).replace("**", ""))
    if not lines:  # plain paragraphs (e.g. uploaded PDFs)
        sents = re.split(r"(?<=[.!?])\s+", text.replace("\n", " "))
        lines = [x.strip() for x in sents if len(x.strip()) > 25]
    return lines[:limit]


def offline_answer(passages, lang):
    top = passages[0]
    steps = _steps_from(top["text"], limit=7)
    guide = top["title"].replace(" Safety Guide", "").replace(" Guide", "")
    head = f"Here is what the official guidance says. **{top['section']}** ({guide}):"
    body = "\n".join(f"{i+1}. {s}" for i, s in enumerate(steps))
    extra = ""
    for p in passages[1:3]:
        if p["doc_id"] == top["doc_id"] and p["section"] != top["section"] and "who to call" not in p["section"].lower():
            more = _steps_from(p["text"], limit=2)
            if more:
                extra = f"\n\n**Also important ({p['section'].split('(')[0].strip().lower()}):** " + " ".join(more)
            break
    return head + "\n\n" + body + extra


FOLLOW_EN = [("before", "What should I do to prepare for {n}?"), ("during", "What should I do during {n}?"),
             ("after", "What should I do after {n}?"), ("warning", "What are the warning signs of {n}?"),
             ("vulnerable", "How do I protect children and elderly people during {n}?")]
FOLLOW_UR = [("before", "{n} سے پہلے کیا تیاری کریں؟"), ("during", "{n} کے دوران کیا کریں؟"),
             ("after", "{n} کے بعد کیا کریں؟"), ("warning", "{n} کی خطرے کی علامات کیا ہیں؟")]
GENERAL_EN = ["What should be in my emergency kit?", "How do I make a family emergency plan?",
              "Which number should I call for rescue?", "What basic first aid should I know?"]
GENERAL_UR = ["ایمرجنسی بیگ میں کیا رکھوں؟", "خاندانی ایمرجنسی منصوبہ کیسے بنائیں؟", "ریسکیو کے لیے کون سا نمبر ملائیں؟"]


def suggest_followups(question, passages, lang):
    key = detect_disaster(question) or (passages[0]["disaster"] if passages else None)
    d = seed_data.DISASTER_BY_KEY.get(key)
    answered = (passages[0]["section"].lower() if passages else "")
    asked = question.lower()
    out = []
    if d:
        name = d["ur"] if lang == "ur" else d["name"].lower()
        for tag, tpl in (FOLLOW_UR if lang == "ur" else FOLLOW_EN):
            if tag in answered or (tag == "during" and "respond" in answered) or (tag == "before" and "prepare" in answered):
                continue
            if tag in asked:
                continue
            out.append(tpl.format(n=name))
    pool = GENERAL_UR if lang == "ur" else GENERAL_EN
    qwords = set(re.findall(r"\w+", asked))
    for g in pool:
        gw = set(re.findall(r"\w+", g.lower())) - {"what", "should", "i", "my", "do", "how", "a", "the", "be", "in", "for", "which", "کیا", "میں", "کے"}
        if gw and len(gw & qwords) / len(gw) >= 0.5:
            continue
        out.append(g)
    return out[:3]


URDU_OFFLINE_NOTE = ("مکمل اردو جوابات کے لیے ایڈمن پینل میں AI کی (API key) شامل کریں۔ "
                     "فی الحال سرکاری رہنمائی انگریزی میں دکھائی جا رہی ہے۔")


def no_answer_text(lang):
    if lang == "ur":
        return ("معذرت، مجھے اس سوال پر سرکاری رہنمائی نہیں ملی۔ ایمرجنسی میں **1122** پر کال کریں "
                "یا اپنے صوبے کی PDMA ہیلپ لائن سے رابطہ کریں۔")
    return ("I could not find official guidance on this in the ReliefReady knowledge base. "
            "In an emergency call **Rescue 1122**, or contact your provincial PDMA helpline.")


# ------------------------------------------------------------------ main entry
def answer(question, lang="en", history=None):
    """Return dict(text, sources, emergency, answered, mode, error)."""
    emergency = detect_emergency(question)
    search_q = question
    error = None
    if is_urdu(question) and llm.available():
        try:
            search_q = question + " " + llm.to_english_query(question)
        except Exception as e:  # network or key problem -> keep going offline
            error = str(e)
    passages = retrieve(search_q)
    good = [p for p in passages if p["score"] >= MIN_SCORE]
    if good:
        good = [p for p in good if p["score"] >= 0.4 * good[0]["score"]]

    if not good:
        result = dict(text=no_answer_text(lang), sources=[], emergency=emergency, answered=False, mode="none", error=error,
                      passages=[], followups=(GENERAL_UR if lang == "ur" else GENERAL_EN)[:3])
    else:
        text, mode, follow = None, "offline", []
        if llm.available() and error is None:
            try:
                text, follow = llm.grounded_answer(question, good[:4], lang, history)
                mode = "ai"
                if "NO_ANSWER" in text:
                    text = None
                    result = dict(text=no_answer_text(lang), sources=[], emergency=emergency, answered=False, mode="ai", error=None,
                                  passages=[], followups=(GENERAL_UR if lang == "ur" else GENERAL_EN)[:3])
                    _log(question, lang, result)
                    return result
            except Exception as e:
                error = str(e)
                text = None
        if text is None:
            text, mode = offline_answer(good, lang), "offline"
        seen, sources = set(), []
        for p in good[:3]:
            if p["title"] not in seen:
                seen.add(p["title"])
                sources.append({"title": p["title"], "authority": p["authority"]})
        result = dict(text=text, sources=sources, emergency=emergency, answered=True, mode=mode, error=error,
                      note=URDU_OFFLINE_NOTE if (lang == "ur" and mode == "offline") else None,
                      passages=[{"title": p["title"], "section": p["section"], "authority": p["authority"], "text": p["text"]} for p in good[:3]],
                      followups=follow or suggest_followups(question, good, lang))
    _log(question, lang, result)
    return result


def _log(question, lang, result):
    try:
        result["qid"] = db.add(db.questions, question=question[:2000], language=lang,
                               answered=1 if result["answered"] else 0,
                               sources=json.dumps([s["title"] for s in result["sources"]]))
    except Exception:
        result["qid"] = None
