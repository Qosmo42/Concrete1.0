import os
"""Detect chapter / lesson starts from page layout (big-font title pages)."""
import re, collections, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tamilfix import fix_tamil

TAMIL_NUM = {"௧": 1, "௨": 2, "௩": 3, "௪": 4, "௫": 5, "௬": 6, "௭": 7, "௮": 8, "௯": 9}
TAMIL_WORD = {"ஒன்று": 1, "இரண்டு": 2, "மூன்று": 3, "நான்கு": 4, "ஐந்து": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9}
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}
SECTION_WORDS = {"history": "History", "geography": "Geography", "civics": "Civics", "economics": "Economics"}
GENRES = {
    "prose": "Prose", "poem": "Poem", "poetry": "Poem", "supplementary": "Supplementary", "play": "Play",
    "supplementary reader": "Supplementary", "drama": "Play",
    "கவிதைப்பேழை": "Poetry", "உரைநடை உலகம்": "Prose", "விரிவானம்": "Supplementary", "கற்கண்டு": "Grammar",
    "இலக்கணம்": "Grammar", "நாடகம்": "Play", "செய்யுள்": "Poetry", "உரைநடை": "Prose", "துணைப்பாடம்": "Supplementary",
}
NOT_TITLE = re.compile(r"^(learning objectives|warm ?up|introduction$|leanpub|quotable|activity|chapter outline|final$|"
                       r"let us|before you read|read and enjoy|“|\"|- |– |—)", re.I)
NOT_CHAPTER = re.compile(r"concept map|ict corner|table of contents|^\s*contents\s*$|glossary|internet resources|mind ?map|"
                         r"preface|how to use|model question|question paper|e - book|ப�?ொருளடக்கம்|பொருளடக்கம்|"
                         r"திறன் அறிவோம்|கற்பவை கற்றபின்|நாட்டுப்பண்|தமிழ்த்தாய் வாழ்த்து|உறுதிமொழி|"
                         r"national anthem|pledge|texts for listening|listening passage|acknowledg|table of content|^final$|"
                         r"golden rules|global goals|book shop|how to use", re.I)


def norm(t):
    t = fix_tamil(t)
    return re.sub(r"[\s\u200b-\u200d\u2060]+", " ", t).strip()


def numtok(t):
    t = norm(t).rstrip(".:")
    if re.fullmatch(r"\d{1,2}", t):
        return int(t)
    if t in TAMIL_NUM:
        return TAMIL_NUM[t]
    if t in TAMIL_WORD:
        return TAMIL_WORD[t]
    m = re.fullmatch(r"(?:unit|lesson|chapter|இயல்)\s*[-–:]?\s*(\d{1,2}|[IVX]{1,4}|[௧-௯])", t, re.I)
    if m:
        v = m.group(1)
        return int(v) if v.isdigit() else ROMAN.get(v.upper(), TAMIL_NUM.get(v))
    return None


def is_label(t):
    return re.fullmatch(r"(unit|lesson|chapter|இயல்)", norm(t), re.I) is not None


def genre_of(t):
    return GENRES.get(norm(t).lower()) or GENRES.get(norm(t))


def body_size(pages):
    c = collections.Counter()
    for p in pages:
        for l in p["lines"]:
            c[l["s"]] += len(l["t"])
    return c.most_common(1)[0][0] if c else 11


def detect_ocr(pages):
    """Scanned books: a chapter starts on a page that lists 'Learning Objectives'/'Learning outcomes'."""
    out = []
    for p in pages:
        ls = [l["t"].strip() for l in p["lines"] if l["t"].strip()]
        txt = "\n".join(ls[:80])
        if not re.search(r"learning (objectives|outcomes)", txt, re.I):
            continue
        num = None
        m = re.search(r"(?m)^(\d{1,2})\.1\s+\w", txt)
        if m:
            num = int(m.group(1))
        title = []
        for t in ls[:6]:
            if re.match(r"^(\d|learning|chapter outline|unit\b|chapter\b)", t, re.I):
                if title:
                    break
                continue
            if re.fullmatch(r"[A-Za-z][A-Za-z ,&’'():–-]{2,60}", t) and len(re.findall(r"[A-Za-z]", t)) > len(t) * 0.7:
                title.append(t)
            elif title:
                break
            if len(title) >= 3:
                break
        if title:
            out.append({"start": p["p"], "num": num, "genre": None, "title": " ".join(title), "section": None})
    return out


# Scanned books: chapter start pages and titles read from the page images / OCR section lists.
OCR_CHAPTERS = {
    "c11-geography": [(7, 1, "Fundamentals of Geography"), (27, 2, "The Solar System and the Earth"),
                      (57, 3, "Lithosphere: Endogenic Processes"), (84, 4, "Lithosphere: Exogenic Processes"),
                      (111, 5, "Hydrosphere"), (143, 6, "Atmosphere"), (183, 7, "Biosphere"),
                      (224, 8, "Natural Disasters – Public Awareness for Disaster Risk Reduction"),
                      (237, 9, "Map Scale and Measurement"), (250, 10, "Representation of Relief Features and Climatic Data"),
                      (260, 11, "Interpretation of Topographical Maps"), (269, 12, "Weather Instruments"),
                      (284, 13, "Field Work and Report Writing")],
    "c12-geography": [(9, 1, "Population Geography"), (30, 2, "Human Settlements"), (49, 3, "Resources"),
                      (70, 4, "Economic Activities"), (94, 5, "Cultural and Political Geography"), (118, 6, "Geoinformatics"),
                      (138, 7, "Sustainable Development"), (153, 8, "Man-Made Disasters – Public Awareness for Disaster Risk Reduction"),
                      (167, 9, "Surveying"), (172, 10, "Map Projection"), (185, 11, "Thematic Mapping"),
                      (194, 12, "Representation of Geographical Data"), (203, 13, "Statistical Techniques")],
}


def detect(book, pages, is_tamil):
    body = body_size(pages)
    if book["id"] in OCR_CHAPTERS:
        return [{"start": a, "num": n, "genre": None, "title": t, "section": None} for a, n, t in OCR_CHAPTERS[book["id"]]], 11
    if sum(1 for p in pages if any(l.get("ocr") for l in p["lines"])) > len(pages) * 0.6:
        return detect_ocr(pages), 11
    raw = []
    for p in pages:
        ls = [l for l in p["lines"] if l["t"] and not l.get("ocr")]
        if not ls or p["p"] <= 2:
            continue
        H = p["h"]
        allbig = [l for l in ls if l["s"] >= max(24, body * 2)]
        bigtxt = [norm(l["t"]).lower() for l in allbig]
        if len(ls) < 30 and any(t in SECTION_WORDS for t in bigtxt) and len([t for t in bigtxt if t not in SECTION_WORDS]) <= 2:
            sec = SECTION_WORDS[[t for t in bigtxt if t in SECTION_WORDS][0]]
            raw.append({"p": p["p"], "section": sec})
            continue
        top = [l for l in ls if l["y"] < H * 0.40]
        if not top:
            continue
        mx = max(l["s"] for l in top)
        if mx < max(19, body * 1.6):
            continue
        joined = " ".join(l["t"] for l in top)
        if NOT_CHAPTER.search(joined):
            continue
        bigs = [l for l in top if l["s"] >= max(14, body * 1.2)]
        # section divider page
        num = None
        label = genre = False
        for l in sorted(top, key=lambda l: l["y"]):
            n = numtok(l["t"])
            if n is not None and l["y"] < H * 0.32 and (l["s"] >= max(18, body * 1.5) or (is_label(l["t"].split()[0]) if l["t"].split() else False)):
                num = num if num is not None else n
            if is_label(l["t"]) or re.match(r"^(unit|chapter|lesson|இயல்)\b", norm(l["t"]), re.I):
                label = True
            g = genre_of(l["t"])
            if g:
                genre = g
        for l in ls:  # genre labels can sit slightly lower or be small
            g = genre_of(l["t"])
            if g and l["y"] < H * 0.45:
                genre = g
        if num is None and not label and not genre:
            continue
        cands = []
        for l in sorted(bigs, key=lambda l: (l["y"], l["x"])):
            t = norm(l["t"])
            if numtok(t) is not None or is_label(t) or genre_of(t) or len(t) < 2:
                continue
            if NOT_TITLE.match(t) or re.fullmatch(r"[\d\s./–-]+", t):
                continue
            if t.lower() in SECTION_WORDS:
                continue
            cands.append(l)
        raw.append({"p": p["p"], "num": num, "genre": genre or None, "cands": cands})
    # labels repeated on many chapter pages (theme names etc.) are not titles
    freq = collections.Counter()
    for r in raw:
        for t in {norm(c["t"]) for c in r.get("cands", [])}:
            freq[t] += 1
    chapters, section = [], None
    for r in raw:
        if "section" in r:
            section = r["section"]
            chapters.append({"start": r["p"], "section": section, "divider": True})
            continue
        cs = [c for c in r["cands"] if not (freq[norm(c["t"])] >= 3 and len(raw) > 6)]
        if not cs:
            continue
        smax = max(c["s"] for c in cs)
        cs = [c for c in cs if c["s"] >= smax * (0.8 if is_tamil else 0.72)]
        # keep the first contiguous run of title lines
        run, lasty = [], None
        for c in cs:
            if lasty is not None and c["y"] - lasty > max(c["s"] * 2.6, 40):
                break
            run.append(c)
            lasty = c["y"]
        ded = []
        for c in run:
            dup = [d for d in ded if abs(d["y"] - c["y"]) <= 6 and not (c["x"] >= d.get("x1", 9e9) or d["x"] >= c.get("x1", 9e9))]
            if dup:
                if len(norm(c["t"])) > len(norm(dup[0]["t"])):
                    ded[ded.index(dup[0])] = c
                continue
            ded.append(c)
        toks = norm(" ".join(c["t"] for c in ded)).split()
        toks = [t for i, t in enumerate(toks) if i == 0 or t != toks[i - 1]]
        title = " ".join(toks).strip(" -–:*")
        title = re.sub(r"^(unit|lesson|chapter)\s*[-–]?\s*\w{1,4}\s+", "", title, flags=re.I)
        title = re.sub(r"\s+(prose|poem|supplementary|play)$", "", title, flags=re.I)
        if NOT_CHAPTER.search(title) or not re.search(r"[A-Za-z\u0B80-\u0BFF]{2}", title):
            continue
        p_lines = len(pages[r["p"] - 1]["lines"])
        if len(title) < 2 or len(title) > 110:
            continue
        chapters.append({"start": r["p"], "num": r["num"], "genre": r["genre"], "title": title, "section": section,
                         "opener": p_lines < 14})
    # merge: a unit-opener page followed immediately by a lesson becomes the unit theme
    out = []
    for c in chapters:
        if out and not c.get("divider") and not out[-1].get("divider"):
            prev = out[-1]
            if prev["title"].lower() == c["title"].lower() and c["start"] - prev["start"] <= 2:
                prev["genre"] = prev["genre"] or c["genre"]
                continue
            if (prev.get("opener") or (is_tamil and not prev.get("genre") and c["start"] - prev["start"] == 1 and c["num"] == prev["num"])) and c["start"] - prev["start"] <= 2:
                c["unitTitle"] = prev["title"]
                c["num"] = c["num"] if c["num"] is not None else prev["num"]
                out[-1] = c
                continue
        if out and c.get("unitTitle") is None and out[-1].get("unitTitle") and not c.get("divider") and c.get("num") == out[-1].get("num"):
            c["unitTitle"] = out[-1]["unitTitle"]
        out.append(c)
    return out, body
