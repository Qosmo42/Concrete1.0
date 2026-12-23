import re, glob, os
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import llm

CHUNKS = []
for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__) or ".", "data/policies/*.md"))):
    for p in open(f, encoding="utf8").read().split("\n\n"):
        if len(p.strip()) > 30 and not p.startswith("#"): CHUNKS.append((os.path.basename(f), p.strip()))
TEXTS = [c[0].replace(".md", "").replace("_", " ") + " " + c[1] for c in CHUNKS]  # file topic boosts retrieval
VEC = TfidfVectorizer(stop_words="english", ngram_range=(1, 2)).fit(TEXTS)
M = VEC.transform(TEXTS)
SENSITIVE = re.compile(r"fraud|complain|legal|court|harass|foreclos|dispute|hardship|death|suicide|recovery|stolen|lawyer", re.I)

def retrieve(q, k=2):
    sims = cosine_similarity(VEC.transform([q]), M)[0]
    return [(CHUNKS[i], float(sims[i])) for i in sims.argsort()[::-1][:k]]

def emi(principal, annual_rate, months):
    r = annual_rate / 1200
    e = principal / months if r == 0 else principal * r * (1 + r) ** months / ((1 + r) ** months - 1)
    return {"emi": round(e, 2), "total_payable": round(e * months, 2), "total_interest": round(e * months - principal, 2)}

def parse_emi(t):
    t = t.lower(); amt = None
    for m in re.finditer(r"(\d[\d,]*\.?\d*)\s*(lakhs?|lacs?|crores?|cr|l)?\b", t):
        v = float(m.group(1).replace(",", "")); u = m.group(2) or ""
        if u.startswith(("lakh", "lac")) or u == "l": v *= 1e5
        elif u.startswith("cr"): v *= 1e7
        if v >= 10000: amt = v; break
    rate = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent)", t)
    ten = re.search(r"(\d+)\s*(year|yr|month)", t)
    months = int(ten.group(1)) * (12 if ten.group(2) in ("year", "yr") else 1) if ten else None
    return amt, float(rate.group(1)) if rate else None, months

TOOLS = [
    {"name": "emi_calculator", "description": "Compute monthly EMI.", "input_schema": {"type": "object",
     "properties": {"principal": {"type": "number"}, "annual_rate": {"type": "number"}, "months": {"type": "integer"}},
     "required": ["principal", "annual_rate", "months"]}},
    {"name": "escalate_to_officer", "description": "Hand over to a human loan officer (complaints, fraud, legal, hardship, or when policy context lacks the answer).",
     "input_schema": {"type": "object", "properties": {"reason": {"type": "string"}}, "required": ["reason"]}}]

def handle(text):
    if SENSITIVE.search(text):
        return {"reply": "This needs a human officer. I'm connecting you to one now.", "escalated": True}
    if "emi" in text.lower():
        a, r, m = parse_emi(text)
        if a and r is not None and m:
            e = emi(a, r, m)
            return {"reply": f"EMI for Rs {a:,.0f} at {r}% for {m} months is Rs {e['emi']:,.2f}/month (total interest Rs {e['total_interest']:,.2f}).", "escalated": False}
        if not llm.available():
            return {"reply": "Please share loan amount, annual interest rate and tenure to calculate EMI.", "escalated": False}
    hits = retrieve(text)
    if hits[0][1] < 0.12 and not llm.available():
        return {"reply": "I couldn't find that in our policies. Let me connect you to an officer.", "escalated": True}
    if llm.available():
        state = {"escalated": False}
        def run(name, args):
            if name == "emi_calculator": return emi(**args)
            state["escalated"] = True; return {"ok": True}
        ctx = "\n".join(f"[{c[0]}] {c[1]}" for c, _ in hits)
        reply = llm.chat_tools("You are a bank loan enquiry assistant. Answer ONLY from the policy context. Use emi_calculator for EMI. "
                               "Call escalate_to_officer if the answer isn't in context or the case is sensitive.\n\nContext:\n" + ctx, text, TOOLS, run)
        return {"reply": reply or "Connecting you to an officer.", "escalated": state["escalated"] or not reply}
    return {"reply": "\n\n".join(c[1] for c, _ in hits), "escalated": False}
