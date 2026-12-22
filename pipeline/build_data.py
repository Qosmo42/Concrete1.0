import os
"""Package segmented books into the app's static data: catalog.json + one shard per book + syllabus.json."""
import json, os, re, glob, sys, collections, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tamilfix import fix_tamil  # noqa: E402


def clean_text(c):
    c = re.sub(r"[\x00-\x1f\uf000-\uf8ff]", " ", c or "")
    c = re.sub(r"\b(T|t)h (?=(e|is|at|ey|ere|ese|ose|en|us|eir|em|rough|ree)\b)", r"\1h", c)
    c = re.sub(r"([a-z])(fi|fl|ff) (?=[a-z]{2,})", r"\1\2", c)
    c = re.sub(r"([a-z])fef (?=[a-z])", r"\1ffe", c)
    if re.search(r"[\u0B80-\u0BFF]", c):
        c = fix_tamil(c)
    return re.sub(r"\s+", " ", c.replace("\ufffd", "")).strip()

W = os.environ.get("TNPSC_WORK", "work")
APP = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
os.makedirs(f"{APP}/books", exist_ok=True)
MAN = json.load(open(f"{W}/manifest.json"))

UNITS = [
    {"id": "GT", "paper": "lang", "name": "General Tamil", "ta": "பொதுத் தமிழ்", "questions": 100,
     "parts": {"A": "இலக்கணம் (Grammar)", "B": "இலக்கியம் (Literature)", "C": "தமிழ் அறிஞர்கள் (Authors)"}},
    {"id": "GE", "paper": "lang", "name": "General English", "ta": "பொது ஆங்கிலம்", "questions": 100,
     "parts": {"A": "Grammar", "B": "Poetry", "C": "Prose & Authors"}},
    {"id": "U1", "paper": "gs", "name": "General Science", "ta": "பொது அறிவியல்"},
    {"id": "U2", "paper": "gs", "name": "Current Events", "ta": "நடப்பு நிகழ்வுகள்"},
    {"id": "U3", "paper": "gs", "name": "Geography of India", "ta": "இந்திய புவியியல்"},
    {"id": "U4", "paper": "gs", "name": "History & Culture of India", "ta": "இந்திய வரலாறு மற்றும் பண்பாடு"},
    {"id": "U5", "paper": "gs", "name": "Indian Polity", "ta": "இந்திய ஆட்சியியல்"},
    {"id": "U6", "paper": "gs", "name": "Indian Economy", "ta": "இந்தியப் பொருளாதாரம்"},
    {"id": "U7", "paper": "gs", "name": "Indian National Movement", "ta": "இந்திய தேசிய இயக்கம்"},
    {"id": "U8", "paper": "gs", "name": "History, Culture & Movements of Tamil Nadu", "ta": "தமிழ்நாட்டின் வரலாறு, பண்பாடு"},
    {"id": "U9", "paper": "gs", "name": "Development Administration in Tamil Nadu", "ta": "தமிழ்நாட்டில் வளர்ச்சி நிர்வாகம்"},
    {"id": "U10", "paper": "apt", "name": "Aptitude & Mental Ability", "ta": "திறனறிவும் மனக்கணக்கு நுண்ணறிவும்", "questions": 25},
]
BLUEPRINT = {"total": 200, "lang": 100, "gs": 75, "apt": 25,
             "note": "Group 2/2A/4 pattern: language paper 100 + General Studies 75 + Aptitude 25 = 200 questions."}

NOISE_TABLE = re.compile(r"(contents|page\.?\s?no|month|unit\s*$)", re.I)


def sid(*parts):
    return hashlib.md5("|".join(map(str, parts)).encode()).hexdigest()[:10]


def load_tables(bid):
    p = f"{W}/tables/{bid}.json"
    return json.load(open(p)) if os.path.exists(p) else []


def table_block(t):
    cols = [clean_text(c) for c in t["columns"]]
    rows = [[clean_text(c) for c in r] for r in t["rows"]]
    head_txt = " ".join(cols)
    if NOISE_TABLE.search(head_txt) and t["page"] < 12:
        return None
    if re.fullmatch(r"(glossary|கலைச்சொற்கள்)?", head_txt.strip(), re.I) or head_txt.strip().upper().startswith("GLOSSARY"):
        pairs = []
        for r in rows:
            r = [c for c in r if c]
            if len(r) >= 2:
                en = r[0] + (" — " + r[1] if len(r) >= 3 else "")
                ta = r[-1] if re.search(r"[\u0B80-\u0BFF]", r[-1]) else ""
                if not ta and len(r) == 2:
                    en = r[0] + " — " + r[1]
                pairs.append({"en": en, "ta": ta})
        return {"type": "glossary", "pairs": pairs} if len(pairs) >= 3 else None
    # untitled glossary tables: English term | meaning | Tamil
    allrows = [cols] + rows
    ta = lambda x: bool(re.search(r"[\u0B80-\u0BFF]", x or ""))
    if len(cols) in (2, 3) and len(allrows) >= 3 and sum(1 for r in allrows if r and ta(r[-1]) and not ta(r[0])) >= 0.7 * len(allrows):
        pairs = [{"en": r[0] + (" — " + r[1] if len(r) == 3 and r[1] else ""), "ta": r[-1]} for r in allrows if r and r[0]]
        return {"type": "glossary", "pairs": pairs}
    # junk: equations laid out as grids, stray symbols
    letters = lambda x: len(re.findall(r"[A-Za-z\u0B80-\u0BFF]", x))
    cells = [c for r in rows for c in r if c]
    if not cells or sum(1 for c in cells if letters(c) >= 3) < 0.6 * len(cells):
        return None
    if sum(1 for c in cols if letters(c) >= 3) < 0.5 * len(cols):
        if not (len(rows) >= 3 and sum(1 for c in cols if letters(c) >= 2) >= 1):
            return None
    # header row that is actually data (all short / numeric) -> synthesise column names
    if all(re.fullmatch(r"[a-dA-D]?\)?|\d+\.?|[-–]", c or "-") for c in cols):
        return None
    if sum(1 for c in cols if c) < len(cols) * 0.6:
        cols = [c or f"Column {i + 1}" for i, c in enumerate(cols)]
    # drop columns that are separators ("-")
    keep = [i for i in range(len(cols)) if not all((r[i] if i < len(r) else "") in ("-", "–", "") for r in rows) or cols[i]]
    cols = [cols[i] for i in keep]
    rows = [[(r[i] if i < len(r) else "") for i in keep] for r in rows]
    if len(cols) < 2 or len(rows) < 2:
        return None
    return {"type": "table", "heading": "", "columns": cols, "rows": rows, "page": t["page"]}


STOPW = set("""the and for that with this from are was were which have has had been their they them there these those into than then also
such other more most many much some only very can could will would should may might must each about after before between during
under over upon while where when what whom whose who how why not but its it's his her our your you she him all any both
one two three four five first second third called known used use using made make like same different important
following given chapter lesson unit page figure activity example answer question questions students student teacher
through within without because however therefore thus hence another every called known""".split())


def keywords_for(chapters_text):
    """Top distinctive words per chapter (tf-idf) so the launcher finds lessons by their content."""
    import math
    docs = {}
    df = collections.Counter()
    for cid, text in chapters_text.items():
        toks = [w for w in re.findall(r"[a-z][a-z'-]{3,}", text.lower()) if w not in STOPW]
        toks += re.findall(r"[\u0B80-\u0BFF]{4,}", text)
        tf = collections.Counter(toks)
        docs[cid] = tf
        df.update(tf.keys())
    n = len(docs)
    out = {}
    for cid, tf in docs.items():
        total = sum(tf.values()) or 1
        scored = sorted(tf.items(), key=lambda kv: -(kv[1] / total) * math.log(n / (1 + df[kv[0]])))
        out[cid] = [w for w, c in scored[:40] if c >= 2]
    return out


def bigrams_for(chapters_text):
    import math
    docs, df = {}, collections.Counter()
    for cid, text in chapters_text.items():
        toks = re.findall(r"[a-z][a-z'-]{2,}", text.lower().replace("’", "'"))
        toks = [t.replace("'s", "").strip("'") for t in toks]
        bg = collections.Counter(f"{a} {b}" for a, b in zip(toks, toks[1:]) if a not in STOPW and b not in STOPW and len(a) > 3 and len(b) > 3)
        docs[cid] = bg
        df.update(bg.keys())
    n = len(docs)
    out = {}
    for cid, bg in docs.items():
        scored = sorted(bg.items(), key=lambda kv: -kv[1] * math.log(n / (1 + df[kv[0]])))
        out[cid] = [w for w, c in scored[:25] if c >= 2]
    return out


def main():
    catalog = {"version": 1, "units": UNITS, "blueprint": BLUEPRINT, "books": [], "chapters": []}
    table_index = []
    chapter_text = {}
    totals = collections.Counter()
    for b in MAN:
        d = json.load(open(f"{W}/blocks/{b['id']}.json"))
        tables = load_tables(b["id"])
        chapters = d["chapters"]
        for t in tables:
            blk = table_block(t)
            if not blk:
                continue
            for ch in chapters:
                if ch["pages"][0] <= t["page"] <= ch["pages"][1]:
                    if blk["type"] == "glossary":
                        # replace weaker text-parsed glossary
                        ch["blocks"] = [x for x in ch["blocks"] if x["type"] != "glossary"]
                        prev = [x for x in ch["blocks"] if x["type"] == "glossary"]
                    ch["blocks"].append(blk)
                    break
        shard = {"bookId": b["id"], "chapters": {}}
        bookmeta = {"id": b["id"], "class": b["class"], "subject": b["subject"], "term": b["term"], "chapters": []}
        for ch in chapters:
            # order: concepts/boxes/tables in reading order (by page), glossary & timeline at end
            body = [x for x in ch["blocks"] if x["type"] in ("concept", "box")]  # already in reading order
            lastp = 0
            for x in body:  # boxes inherit the page of the card before them
                lastp = x.get("page") or lastp
                x["page"] = lastp or None
            for tb in sorted([x for x in ch["blocks"] if x["type"] == "table"], key=lambda x: x.get("page") or 0):
                pos = len(body)
                for k, x in enumerate(body):
                    if (x.get("page") or 0) > (tb.get("page") or 0):
                        pos = k
                        break
                body.insert(pos, tb)
            # a chapter "Summary"/"Points to remember" box belongs at the end
            summ = [x for x in body if x["type"] == "box" and re.match(r"(summary|recap|points to remember)", x.get("heading", ""), re.I)]
            body = [x for x in body if x not in summ] + summ
            # merge duplicate glossary blocks
            gl = [x for x in ch["blocks"] if x["type"] == "glossary"]
            pairs, seen = [], set()
            for g in gl:
                for p in g["pairs"]:
                    k = p["en"].lower()[:40]
                    if k not in seen:
                        seen.add(k)
                        pairs.append(p)
            tail = ([{"type": "glossary", "pairs": pairs}] if pairs else []) + [x for x in ch["blocks"] if x["type"] == "timeline"]
            blocks, seen_txt = [], set()
            for x in body + tail:
                key = x.get("text", "")[:120]
                if x["type"] in ("concept", "box") and key in seen_txt:
                    continue
                seen_txt.add(key)
                blocks.append(x)
            for i, x in enumerate(blocks):
                x["id"] = f"{ch['id']}:b{i}"
            quiz = []
            for i, q in enumerate(ch["quiz"]):
                q = {k: v for k, v in q.items() if k != "type"}
                q["id"] = f"{ch['id']}:q{sid(q['q'], q.get('options'))}"
                if q["kind"] == "qa" and len(q["q"]) < 12:
                    continue
                quiz.append(q)
            # unique ids
            ids = collections.Counter(q["id"] for q in quiz)
            for q in quiz:
                if ids[q["id"]] > 1:
                    q["id"] += f"-{quiz.index(q)}"
            shard["chapters"][ch["id"]] = {"blocks": blocks, "quiz": quiz}
            for x in blocks:
                if x["type"] == "table":
                    table_index.append({"id": x["id"], "chapterId": ch["id"], "heading": x.get("heading", ""),
                                        "columns": x["columns"], "rows": len(x["rows"]), "preview": x["rows"][:2]})
            cnt = collections.Counter(x["type"] for x in blocks)
            qc = collections.Counter()
            for q in quiz:
                if q["kind"] == "mcq":
                    qc["mcq"] += 1
                    if q.get("answer") is not None:
                        qc["scored"] += 1
                else:
                    qc[q["kind"]] += 1
            heads = []
            for x in blocks:
                h = x.get("heading")
                if h and h not in heads and h != ch["title"] and len(h) < 70:
                    heads.append(h)
            gloss_terms = [p["en"].split(" — ")[0] for x in blocks if x["type"] == "glossary" for p in x["pairs"]][:40]
            meta = {k: ch[k] for k in ("id", "bookId", "class", "term", "subject", "area", "tnpsc", "part", "priority",
                                        "levels", "title", "num", "genre", "unitTitle", "pages")}
            meta["counts"] = {"concept": cnt["concept"], "box": cnt["box"], "table": cnt["table"], "glossary": cnt["glossary"],
                              "timeline": cnt["timeline"], "mcq": qc["mcq"], "scored": qc["scored"],
                              "practice": qc["fill"] + qc["tf"] + qc["qa"] + qc["match"]}
            meta["heads"] = heads[:14]
            chapter_text[ch["id"]] = " ".join([ch["title"]] + [x.get("text", "") for x in blocks] + [" ".join(c for r in x.get("rows", []) for c in r) for x in blocks if x["type"] == "table"])
            meta["terms"] = gloss_terms
            catalog["chapters"].append(meta)
            bookmeta["chapters"].append(ch["id"])
            totals.update(cnt)
            totals.update({"q_" + k: v for k, v in qc.items()})
        catalog["books"].append(bookmeta)
        raw = json.dumps(shard, ensure_ascii=False, separators=(",", ":"))
        open(f"{APP}/books/{b['id']}.json", "w", encoding="utf-8").write(raw)
    kws = keywords_for(chapter_text)
    kw2 = bigrams_for(chapter_text)
    for m in catalog["chapters"]:
        m["kw"] = kws.get(m["id"], [])
        m["kw2"] = kw2.get(m["id"], [])
    json.dump(catalog, open(f"{APP}/catalog.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(table_index, open(f"{APP}/tables.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("tables", len(table_index))
    print(dict(totals))
    print("chapters", len(catalog["chapters"]))


if __name__ == "__main__":
    main()
