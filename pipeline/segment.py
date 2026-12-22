import os
"""Turn extracted pages into chapters of typed study blocks, tagged for TNPSC.

Pipeline per book:
  pages -> chapters (layout) -> paragraphs/headings -> blocks
Block types: concept, box, glossary, timeline, table, quiz (mcq/fill/tf/match/qa)
"""
import json, re, os, sys, collections, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tamilfix import fix_tamil
from chapters import detect

W = os.environ.get("TNPSC_WORK", "work")
MAN = json.load(open(f"{W}/manifest.json"))
OUT = f"{W}/blocks"
os.makedirs(OUT, exist_ok=True)

TA = re.compile(r"[\u0B80-\u0BFF]")
TA_CH = r"\u0B80-\u0BFF"

# ---------------------------------------------------------------- heading kinds
H_RULES = [
    ("skip", r"^(activit(y|ies)|let us do|let's do|students?['’]? activit|ict corner|internet resources?|references?|reference books|"
             r"life skills?|project|field (visit|trip)|concept map|mind ?map|learning objectives|learning outcomes|warm ?up|"
             r"steps?\s*:?|url|to acquaint|to know|to understand|to learn|to enable|to identify|after (studying|learning)|teacher'?s? note|e-?book|assessment|qr code|try this|think|discuss|group work|"
             r"செயல்பாடு|இணையச் செயல்பாடு|கற்பவை கற்றபின்|அறிந்து கொள்வோம்|மொழியை ஆள்வோம்|மொழியோடு விளையாடு|"
             r"நிற்க அதற்குத் தக|செயல் திட்டம்|கலைச்சொல் அறிவோம்$)"),
    ("exercise", r"^(evaluation|exercises?|book ?back|let us evaluate|evaluate yourself|test yourself|mcq|"
                 r"மதிப்பீடு|பாடநூல் வினாக்கள்)\b"),
    ("mcq", r"(choose the (correct|best|right|appropriate) (answer|option|word|one)|choose and write|"
            r"multiple choice|objective type|pick (out )?the (correct|odd)|சரியான விடையைத் தேர்ந்தெடு|சரியான விடையை|பலவுள் தெரி|சரியான விடை)"),
    ("fill", r"(fill (in )?the blanks?|கோடிட்ட இடத்தை நிரப்பு|நிரப்புக)"),
    ("tf", r"(true or false|state whether|சரியா.? தவறா|சரியா தவறா)"),
    ("match", r"(match the following|match the|பொருத்துக)"),
    ("ar", r"(assertion|reason)"),
    ("qa", r"(answer (the following )?(in|briefly|in brief|in detail|in a word|in one|the following)|short answer|"
           r"answer briefly|give reasons|give short|write short|very short|long answer|"
           r"குறுவினா|சிறுவினா|நெடுவினா|விடையளி)"),
    ("author", r"^(நூல் ?வெளி|about the (author|poet)|know (about )?the (author|poet))"),
    ("box", r"^(do you know|did you know|fast facts?|info|know more|more to know|more information|interesting facts?|"
            r"points to remember|remember|recap|summary|note|fact file|quick facts|tit ?bits|"
            r"தெரிந்து தெளிவோம்|தெரியுமா|தெரிந்துகொள்வோம்|அறிவோமா|நினைவில் கொள்க)"),
    ("glossary", r"^(glossary|key ?words?|key terms|vocabulary|கலைச்சொற்கள்|கலைச்சொல்)"),
]
H_RULES = [(k, re.compile(p, re.I)) for k, p in H_RULES]


def heading_kind(t):
    t = t.strip().strip(":").strip()
    t2 = re.sub(r"^([IVX]+|\d+|[A-H])[.)]\s*", "", t)
    for k, rx in H_RULES:
        if rx.search(t2):
            return k
    return "section"


# ---------------------------------------------------------------- paragraph assembly
def is_ta(s):
    return bool(TA.search(s))


def join_lines(prev, cur):
    """Return separator to put between prev line and cur line text."""
    a, b = prev["t"], cur["t"]
    if not a or not b:
        return " "
    same_row = abs(prev["y"] - cur["y"]) <= 3
    if same_row:
        gap = cur["x"] - prev.get("x1", cur["x"])
        if is_ta(a[-1]) and is_ta(b[0]) and gap < 2.5:
            return ""
        return " "
    if a.endswith("-") and re.match(r"[a-z]", b) and not is_ta(a):
        return "\x00"  # hyphen join
    if is_ta(a[-1]) and is_ta(b[0]) and not prev.get("e"):
        return ""
    if re.match(r"[\u0BBE-\u0BCD\u0BD7]", b):  # line starting with a vowel sign / pulli continues the word
        return ""
    return " "


class Para:
    __slots__ = ("kind", "text", "page", "size", "bold")

    def __init__(self, kind, text, page, size, bold):
        self.kind, self.text, self.page, self.size, self.bold = kind, text, page, size, bold


def build_paras(pages, start, end, body):
    out = []
    cur = None
    prev = None
    for pg in pages[start - 1:end]:
        H = pg["h"]
        for l in pg["lines"]:
            t = l["t"]
            if not t:
                if l.get("ocr") and cur:  # blank line in OCR text = paragraph break
                    out.append(cur)
                    cur, prev = None, None
                continue
            if l["s"] and l["s"] < body * 0.74 and not l.get("ocr"):
                continue
            if not l.get("ocr") and (l["y"] < H * 0.045 or l["y"] > H * 0.935) and len(t.split()) <= 8:
                continue
            if re.fullmatch(r"\d{1,4}|[ivxlc]{1,5}|[|–-]+", t.strip(), re.I):
                continue
            if re.search(r"\.indd|\d{2}/\d{2}/\d{4}\s+\d{1,2}:\d{2}", t):
                continue
            words = len(t.split())
            heading = (not l.get("ocr")) and words <= 14 and len(t) < 95 and (
                (l["b"] and l["s"] >= body * 0.95 and not t.endswith((",", ";")) and (l.get("nb") or not cur or cur.kind == "h"))
                or l["s"] >= body * 1.18)
            if l.get("ocr"):
                heading = words <= 8 and len(t) < 60 and not t.endswith((".", ",", ";")) and t[:1].isupper() and (cur is None)
            if heading:
                if cur and cur.kind == "h" and prev and abs(prev["y"] - l["y"]) < l["s"] * 2.2 and prev.get("_pg") == pg["p"]:
                    cur.text += " " + t  # multi-line heading
                    prev = dict(l, _pg=pg["p"])
                    continue
                if cur:
                    out.append(cur)
                cur = Para("h", t, pg["p"], l["s"], l["b"])
                prev = dict(l, _pg=pg["p"])
                continue
            newpara = cur is None or cur.kind == "h" or (l.get("nb") and prev is not None and (
                l["y"] - prev["y"] > l["s"] * 1.9 or prev.get("_pg") != pg["p"] or re.match(r"^(\d{1,2}[.)]|[a-dA-D]\)|\(?[a-d]\)|•|■|●|▪|\*|[அஆஇஈ]\))\s", t)))
            if cur is not None and cur.kind == "p" and prev is not None and prev.get("_pg") != pg["p"] and not newpara:
                newpara = False
            if newpara:
                if cur:
                    out.append(cur)
                cur = Para("p", t, pg["p"], l["s"], l["b"])
            else:
                sep = join_lines(prev, l)
                if sep == "\x00":
                    cur.text = cur.text[:-1] + t
                else:
                    cur.text += sep + t
            prev = dict(l, _pg=pg["p"])
    if cur:
        out.append(cur)
    return out


# ---------------------------------------------------------------- Tamil corpus spell-fix
TA_FREQ = collections.Counter()
DOUBLE = re.compile(r"([கஙசஞடணதநபமயரலவழளறன])\1")


def tokenize_ta(s):
    return re.findall(rf"[{TA_CH}]+", s)


def tamil_fix_text(s):
    if not is_ta(s):
        return s
    def fix_tok(m):
        w = m.group(0)
        ds = [dm.start() for dm in DOUBLE.finditer(w)][:4]
        if not ds:
            return w
        best, bestf = w, TA_FREQ[w]
        for mask in range(1, 1 << len(ds)):
            for pulli in (False, True):
                cand, off = w, 0
                for bit, pos in enumerate(ds):
                    if mask >> bit & 1:
                        i = pos + off
                        if pulli:
                            cand = cand[:i + 1] + "்" + cand[i + 1:]
                            off += 1
                        else:
                            cand = cand[:i] + cand[i + 1:]
                            off -= 1
                f = TA_FREQ[cand]
                initial = ds[0] == 0 and (mask & 1) and not pulli
                if (f > bestf * 2 and f >= 2) or (initial and f >= 3 and f >= bestf * 0.5):
                    best, bestf = cand, max(f, bestf) if initial else f
        return best
    return re.sub(rf"[{TA_CH}]+", fix_tok, s)


TA_SIGN = re.compile(r"^[\u0BBE-\u0BCD\u0BD7]")


def tamil_join_spaces(s):
    toks = s.split(" ")
    out = []
    for t in toks:
        if out and t and is_ta(t[:1]) and out[-1] and is_ta(out[-1][-1:]):
            a = out[-1]
            if TA_SIGN.match(t):
                out[-1] = a + t
                continue
            ab = re.sub(rf"[^{TA_CH}]", "", a) + re.sub(rf"[^{TA_CH}]", "", t)
            wa = re.findall(rf"[{TA_CH}]+", a)
            wb = re.findall(rf"[{TA_CH}]+", t)
            if wa and wb and re.match(r"[\u0B85-\u0B94]", wb[0]):
                out.append(t)  # an independent vowel always starts a new word
                continue
            if wa and wb and a.endswith(wa[-1]) and t.startswith(wb[0]):
                A, B = wa[-1], wb[0]
                merged = None
                mA = re.search(r"([கஙசஞடணதநபமயரலவழளறனஜஷஸஹ])([\u0BBE-\u0BCC]?)$", A)
                mB = re.match(r"([கஙசஞடணதநபமயரலவழளறனஜஷஸஹ])([\u0BBE-\u0BCC]?)", B)
                if mA and mB and mA.group(1) == mB.group(1) and len(A) > 2:
                    if mA.group(2) and mA.group(2) == mB.group(2):
                        merged = A + B[len(mB.group(0)):]           # கடமை + மையும் -> கடமையும்
                    elif not mA.group(2):
                        merged = A[:-1] + B                          # இல்ல + லை -> இல்லை
                if merged and (TA_FREQ[merged] >= 1 or TA_FREQ[B] <= 2) and TA_FREQ[merged] >= TA_FREQ[A + B]:
                    out[-1] = a[: len(a) - len(A)] + merged
                    rest = t[len(B):]
                    if rest:
                        out[-1] += rest
                    continue
            if wa and wb:
                joined = wa[-1] + wb[0]
                fj = TA_FREQ[joined]
                fa, fb = TA_FREQ[wa[-1]], TA_FREQ[wb[0]]
                starts_pulli = (re.match(r"^[கஙசஞடணதநபமயரலவழளறன]்", wb[0]) is not None  # no Tamil word starts like this
                                or re.match(r"^([கஙசஞடணதநபமயரலவழளறன])\1", wb[0]) is not None
                                or re.search(r"[நஙஞ]்$", wa[-1]) is not None  # ந் ங் ஞ் never end a word
                                or (len(wa[-1]) <= 2 and fa <= 3 and fb <= 3))
                if (starts_pulli or (fj >= 2 and fj >= fb and fj >= fa * 0.5) or (fa <= 1 and fb <= 2 and len(wb[0]) <= 5 and len(wa[-1]) >= 2)
                        or (fa <= 2 and fj >= 2) or (len(wb[0]) <= 2 and fj >= 2)):
                    out[-1] = a + t
                    continue
        out.append(t)
    return " ".join(out)


def fix_ligatures(s):
    """'Th e' -> 'The', 'Classifi cation' -> 'Classification' (broken ligature glyphs)."""
    s = re.sub(r"\b(T|t)h (?=(e|is|at|ey|ere|ese|ose|en|us|eir|em|rough|ree|ird|ick|in|ink|ought|ousand)\b)", r"\1h", s)
    s = re.sub(r"([a-z])(fi|fl|ff|ffi|ffl) (?=[a-z]{2,})", r"\1\2", s)
    s = re.sub(r"\b(fi|fl|ff) (?=[a-z]{3,})", r"\1", s)
    s = re.sub(r"([a-z])fef (?=[a-z])", r"\1ffe", s)  # difef rent -> different
    return s


def clean_text(s):
    s = s.replace("\t", " ").replace("\u00ad", "")
    s = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", s)
    s = re.sub(r"[\uf000-\uf8ff]", "", s)  # private-use glyphs (bullets/icons)
    if is_ta(s):
        s = fix_tamil(s)  # removes U+FFFD inside Tamil words
    s = s.replace("\ufffd", " ")
    s = re.sub(r"(^|\s)[&]+(?=\s|$)", " ", s)  # Wingdings bullets
    s = fix_ligatures(s)
    s = re.sub(r"\s+", " ", s).strip()
    if is_ta(s):
        s = tamil_join_spaces(s)
        s = re.sub(r"([கஙசஞடணதநபமயரலவழளறன])்\1\1", r"\1்\1", s)
        s = tamil_fix_text(s)
    s = re.sub(r"\s+([,.;:!?])", r"\1", s)
    s = re.sub(r"^[•■●▪➢►✓✔❖◆□\-–]\s*", "", s)
    return s.strip()


# ---------------------------------------------------------------- sentences & helpers
def sentences(text):
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z\u0B80-\u0BFF“\"(])", text)
    return [p.strip() for p in parts if len(p.strip()) > 20]


STOP = set("""the a an of to in and or is are was were be been by for on at with from as that this which who whom what when
where why how it its into than then also not no but if so such these those their there they them he she his her our we
you your i my me one two three following given called known statement statements correct incorrect true false answer
choose option options above below all none both only most which among has have had do does did can could will would may
should more less very many much each other any""".split())


def keywords(s):
    if is_ta(s):
        return {w[:4] for w in tokenize_ta(s) if len(w) >= 3}
    return {w for w in re.findall(r"[a-z][a-z'-]{2,}", s.lower()) if w not in STOP}


# ---------------------------------------------------------------- exercise parsers
OPT_RX = re.compile(r"(?:(?<=\s)|^)(?:\(([a-dA-D])\)|([a-dA-D])\)|([a-dA-D])\.(?=\s)|\(?([அஆஇஈ])\))\s*")
Q_RX = re.compile(r"(?:(?<=\s)|^)(\d{1,2})\s*[.)]\s*(?=\S)")
ORDER_EN = "abcd"
ORDER_TA = "அஆஇஈ"


Q_LINE_RX = re.compile(r"(?:^|\n)\s*(\d{1,2})\s*[.)]\s*(?=\S)")


def _seq(rx, text):
    expect, starts = 1, []
    for m in rx.finditer(text):
        if int(m.group(1)) == expect:
            starts.append((m.start(), m.end()))
            expect += 1
    return starts


def split_numbered(text):
    """Split '1. foo 2. bar ...' honouring increasing numbering; prefer numbers at line starts."""
    a, b = _seq(Q_LINE_RX, text), _seq(Q_RX, text)
    starts = a if len(a) >= 3 and len(a) >= 0.6 * len(b) else b
    items = []
    for i, (s, e) in enumerate(starts):
        nxt = starts[i + 1][0] if i + 1 < len(starts) else len(text)
        items.append(text[e:nxt].strip())
    return items


KEY_RX = re.compile(r"(?<![\w.])(1\s*[.)]\s*\(?[a-dA-D]\)?(?=[\s,;]|$)[\s,;]*(?:\d{1,2}\s*[.)]\s*\(?[a-dA-D]\)?(?=[\s,;]|$)[\s,;]*){3,})")


def parse_mcq(chunk):
    found = []
    for m in OPT_RX.finditer(chunk):
        letter = next(g for g in m.groups() if g)
        found.append((letter.lower(), m.start(), m.end()))
    seq, want, ta = [], 0, None
    for letter, s, e in found:
        order = ORDER_TA if letter in ORDER_TA else ORDER_EN
        if want < 4 and letter == order[want] and (ta is None or (letter in ORDER_TA) == ta):
            ta = letter in ORDER_TA
            seq.append((s, e))
            want += 1
    if len(seq) < 3:
        return None
    stem = chunk[:seq[0][0]].strip()
    opts = []
    for i, (s, e) in enumerate(seq):
        nxt = seq[i + 1][0] if i + 1 < len(seq) else len(chunk)
        o = chunk[e:nxt].strip().rstrip(".;,")
        opts.append(o)
    if len(stem) < 6 or any(not o or len(o) > 160 for o in opts):
        return None
    if len(opts[-1]) > 120:  # trailing text swallowed into last option
        return None
    return stem, opts


def suggest_answer(stem, opts, chapter_sents):
    """Pick the option best supported by the chapter text (overlap with stem keywords)."""
    kw = keywords(stem)
    if not kw:
        return None, None, 0
    scores = []
    for i, o in enumerate(opts):
        on = o.strip().lower()
        if not on or re.search(r"(all of the|none of the|both|above|மேற்கண்ட|அனைத்தும்|இவற்றில்)", on):
            scores.append((0, i, None))
            continue
        best, ev = 0, None
        pat = re.escape(on[:40])
        for s in chapter_sents:
            sl = s.lower()
            if re.search(r"(?<![a-z])" + pat + r"(?![a-z])", sl) if not is_ta(on) else on[:max(3, len(on) - 2)] in sl:
                sc = len(kw & keywords(s))
                if sc > best:
                    best, ev = sc, s
        scores.append((best, i, ev))
    scores.sort(reverse=True)
    if scores[0][0] >= 2 and scores[0][0] > scores[1][0]:
        return scores[0][1], scores[0][2], scores[0][0] - scores[1][0]
    return None, None, 0


def parse_items(kind, text):
    items = split_numbered(text)
    if not items and kind in ("fill", "tf", "qa"):
        items = [s for s in re.split(r"\s{2,}|(?<=[.?])\s+(?=[A-Z\u0B80-\u0BFF])", text) if len(s) > 8]
    return [re.sub(r"\s+", " ", i).strip() for i in items if 6 < len(i) < 400]


# ---------------------------------------------------------------- generated questions
DEF_RX = [
    re.compile(r"^(?P<stem>[A-Z][^.?!]{8,140}?)\s(?:is|are|was|were)\s(?:also\s)?(?:called|known as|termed|referred to as|named)\s"
               r"(?:the\s|an?\s)?(?P<ans>[“\"']?[A-Za-z][\w'’ -]{1,42}?)[”\"']?(?=[.,;(]|\sand\s|$)"),
    re.compile(r"^(?P<stem>[A-Z][^.?!]{6,120}?)\swas\s(?P<verb>founded|built|established|written|composed|introduced|started|"
               r"discovered|invented|formed|constructed|authored|launched)\sby\s(?P<ans>[A-Z][\w.’' -]{2,40}?)(?=[.,;(]|\sin\s\d|\sand\s|$)"),
    re.compile(r"^(?P<ans>[A-Z][\w’' -]{2,40}?)\s(?:is|was)\s(?:known|called|hailed|regarded)\sas\s(?:the\s)?(?P<stem>[“\"']?[^.;]{4,80}?)[”\"']?(?=[.;]|$)"),
]


def gen_definition_items(sents):
    out = []
    for s in sents:
        if len(s) > 240 or is_ta(s):
            continue
        for i, rx in enumerate(DEF_RX):
            m = rx.search(s)
            if not m:
                continue
            ans = m.group("ans").strip(" “”\"'’")
            if len(ans.split()) > 6 or len(ans) < 3 or ans.lower() in STOP or re.match(r"(as|the|a|an|by|of)\b", ans, re.I):
                continue
            if i == 2:
                q = f"Who/what is known as “{m.group('stem').strip(' “”')}”?"
            else:
                q = s[:m.start("ans")] + "______" + s[m.end("ans"):]
            out.append({"q": q.strip(), "ans": ans, "src": s, "pool": f"def{0 if i != 1 else 1}"})
            break
    return out


YEAR_RX = re.compile(r"\b(1[0-9]{3}|20[0-2][0-9])\b(?!\s*(?:km|m|mm|metres?|sq|kg|°|%|crore|lakh|million|rs|₹))")


def gen_year_items(sents):
    out = []
    for s in sents:
        if is_ta(s) or not (50 <= len(s) <= 230):
            continue
        ys = YEAR_RX.findall(s)
        if len(set(ys)) != 1:
            continue
        y = ys[0]
        if not (1000 <= int(y) <= 2024):
            continue
        q = YEAR_RX.sub("______", s, count=1)
        out.append({"q": q, "ans": y, "src": s, "pool": "year"})
    return out


def make_mcq_from(item, pool_vals, rng_key):
    ans = item["ans"]
    if item["pool"] == "year":
        y = int(ans)
        cands = sorted({int(v) for v in pool_vals if v != ans and abs(int(v) - y) <= 120}, key=lambda v: abs(v - y))
        d = [str(v) for v in cands[:3]]
        k = 1
        while len(d) < 3:
            for v in (y + 5 * k, y - 5 * k, y + 3 * k):
                if str(v) not in d and v != y and len(d) < 3:
                    d.append(str(v))
            k += 1
    else:
        def shape(v):
            return (len(v.split()) > 1, v[:1].isupper())
        seen, ordered = set(), []
        for v in pool_vals:
            k = v.lower()
            if k == ans.lower() or k in seen or ans.lower() in k or k in ans.lower():
                continue
            seen.add(k)
            ordered.append(v)
        same = [v for v in ordered if shape(v) == shape(ans) and abs(len(v) - len(ans)) < 22]
        rest = [v for v in ordered if v not in same]
        cands = same[:12] + rest[:6]
        rank = {v: i // 6 for i, v in enumerate(cands)}
        cands = sorted(cands, key=lambda v: (rank[v], hashlib.md5((v + rng_key).encode()).hexdigest()))
        d = cands[:3]
        if len(d) < 3:
            return None
    opts = d + [ans]
    opts.sort(key=lambda v: hashlib.md5((v + rng_key).encode()).hexdigest())
    return opts, opts.index(ans)


# ---------------------------------------------------------------- tagging
INM = re.compile(r"(nationalism|national movement|freedom|gandhi|extremism|swadeshi|revolt|resistance to british|"
                 r"people.?s revolt|1857|independence|radicalism|anti-imperialist|communalism|last phase|"
                 r"birth of nationalism|anti-colonial|towards modernity|effects of british|coming of the europeans|"
                 r"advent of the europeans|from trade to territory|reform movements)", re.I)
TN = re.compile(r"(tamil|tamizh|tamilagam|sangam|pallava|chola|pandya|dravid|justice party|self.?respect|"
                r"art and architecture of tamil nadu|social transformation|freedom struggle)", re.I)
TN_DEV = re.compile(r"(tamil ?nadu economy|economy of tamil nadu|agriculture in tamil nadu|employment in india and tamil nadu|"
                    r"industrial clusters|political developments in tamil|tamil nadu political|human geography of tamil|"
                    r"physical geography of tamil|physical of tamil|geography of tamil)", re.I)
ICT = re.compile(r"(computer|libre ?office|visual communication|digital painting|hardware|software|impress|calc|ict)", re.I)
WORLD = re.compile(r"(world war|between two world wars|classical world|middle ages|age of revolutions|age of reason|"
                   r"europe in turmoil|imperialism|modern age|colonialism in asia|after world war|intellectual awakening|"
                   r"exploring continents|asia and europe|north america|industrial revolution|ancient civilisations)", re.I)

CORE_11_12 = {
    ("c11-history",): set(range(1, 20)) - {2, 6, 8},
    ("c12-history",): set(range(1, 9)),
    ("c11-politicalscience",): {11, 12, 13, 14, 15},
    ("c12-politicalscience",): set(range(1, 9)),
    ("c12-geography",): {3, 4, 5, 7, 8},
    ("c11-economics",): {7, 8, 9, 10, 11},
    ("c12-economics",): {1, 2, 5, 6, 7, 8, 9, 11},
    ("c11-tamil",): set(range(1, 9)),
    ("c12-tamil",): set(range(1, 9)),
}
TA_GRAMMAR = re.compile(r"(இலக்கணம்|எழுத்து|சொல்|புணர்ச்சி|அணி|யாப்பு|தொகை|தொடர்|வேற்றுமை|பொருள்கோள்|அகப்பொருள்|புறப்பொருள்|"
                        r"வினை|பெயர்|குறுக்க|குற்றியல|மயங்கொலி|அளபெடை|பகுபத|வல்லினம்|ஆகுபெயர்|எச்சம்|இடைச்சொல்|"
                        r"உரிச்சொல்|வழக்கு|பா - வகை|அலகிடு|மெய்ப்பாடு|பொருத்த|சுட்டு|வினா)")


def tag_chapter(book, ch):
    subj = book["subject"]
    area = ch.get("section") or {"Political Science": "Polity", "Social Science": "History"}.get(subj, subj)
    if area == "Civics":
        area = "Polity"
    title = ch["title"]
    pri = "core"
    if subj == "Tamil":
        g = ch.get("genre")
        part = "A" if (g == "Grammar" or (not g and TA_GRAMMAR.search(title))) else "B"
        unit = "GT"
        area = "Tamil"
    elif subj == "English":
        part = "A" if re.search(r"grammar", title, re.I) else ("B" if ch.get("genre") == "Poem" else "C")
        unit = "GE"
        area = "English"
    else:
        part = None
        if area == "Science":
            unit = "U1"
        elif area == "Mathematics":
            unit = "U10"
        elif area == "Geography":
            unit = "U9" if TN_DEV.search(title) else "U3"
        elif area == "Polity":
            unit = "U8" if TN_DEV.search(title) else "U5"
        elif area == "Economics":
            unit = "U9" if TN_DEV.search(title) else "U6"
        else:  # History
            area = "History"
            if INM.search(title) and not re.search(r"world", title, re.I):
                unit = "U7"
            elif TN.search(title):
                unit = "U8"
            else:
                unit = "U4"
        if ICT.search(title) and area == "Science":
            pri = "low"
        if WORLD.search(title):
            pri = "extra"
    key = (book["id"],)
    if key in CORE_11_12 and ch.get("num") is not None:
        if ch["num"] not in CORE_11_12[key]:
            pri = "extra" if pri == "core" else pri
    elif book["class"] >= 11 and key not in CORE_11_12:
        pri = "extra" if pri == "core" else pri
    levels = ["G1", "G2", "G4"] if book["class"] <= 10 else ["G1", "G2"]
    return area, unit, part, pri, levels


# ---------------------------------------------------------------- main per chapter
def chapter_blocks(book, ch, paras, cid):
    blocks = []
    mode, sub, heading = "body", None, ch["title"]
    buf, buf_page = [], None
    box, box_kind, box_head = None, None, None
    exq = collections.defaultdict(list)  # kind -> text pieces
    gloss_lines = []
    key_text = []
    all_text = []

    def flush_concept():
        nonlocal buf, buf_page
        if not buf:
            return
        text = " ".join(buf).strip()
        if len(text) >= 60:
            # split long text into ~700 char cards at sentence boundaries
            ss = sentences(text) or [text]
            card, cards = "", []
            for s in ss:
                if len(card) + len(s) > 750 and card:
                    cards.append(card.strip())
                    card = ""
                card += " " + s
            if card.strip():
                cards.append(card.strip())
            for c in cards:
                blocks.append({"type": "concept", "heading": heading, "text": c, "page": buf_page})
        buf, buf_page = [], None

    def flush_box():
        nonlocal box
        if box:
            text = " ".join(box).strip()
            if 25 <= len(text) <= 1500:
                blocks.append({"type": "box", "kind": box_kind, "heading": box_head, "text": text})
        box = None

    for p in paras:
        t = clean_text(p.text)
        if not t:
            continue
        if p.kind == "h":
            k = heading_kind(t)
            if re.fullmatch(r"(answers?|answer key|key|விடைகள்)\s*:?", t, re.I):
                flush_concept()
                flush_box()
                mode = "key"
                continue
            if mode == "exercise" and k in ("section",):
                # sub-headings inside exercises (e.g. 'I.' alone) keep the mode
                if re.fullmatch(r"([IVX]+|\d+)[.)]?", t):
                    continue
                exq[sub or "qa"].append(t)
                continue
            flush_box()
            if k in ("mcq", "fill", "tf", "match", "qa", "ar", "exercise"):
                flush_concept()
                mode = "exercise"
                sub = None if k == "exercise" else k
                continue
            if k == "skip":
                flush_concept()
                mode = "skip"
                continue
            if k in ("box", "author"):
                if mode != "exercise":
                    flush_concept()
                    mode = "box"
                    box, box_kind, box_head = [], ("author" if k == "author" else "info"), t
                continue
            if k == "glossary":
                flush_concept()
                mode = "glossary"
                continue
            # ordinary section heading
            if mode in ("skip", "box", "glossary", "key"):
                mode = "body"
            if mode == "body":
                flush_concept()
                heading = t
            continue
        # paragraph
        if mode == "body":
            k = heading_kind(t) if len(t) < 90 else "section"
            if k in ("mcq", "fill", "tf", "match", "exercise") and len(t) < 90:
                flush_concept()
                mode, sub = "exercise", (None if k == "exercise" else k)
                continue
            if buf_page is None:
                buf_page = p.page
            buf.append(t)
            all_text.append(t)
            if sum(len(x) for x in buf) > 1400:
                flush_concept()
        elif mode == "box":
            box.append(t)
            all_text.append(t)
            if sum(len(x) for x in box) > 900:
                flush_box()
                mode = "body"
        elif mode == "glossary":
            gloss_lines.append(t)
        elif mode == "key":
            key_text.append(t)
        elif mode == "exercise":
            m = re.match(r"^(?:[IVX]+|[A-H])[.)]\s*(.{3,80})$", t)
            if m and heading_kind(m.group(1)) != "section":
                sub = heading_kind(m.group(1))
                if sub == "exercise":
                    sub = None
                continue
            k = heading_kind(t) if len(t) < 70 else "section"
            if k in ("mcq", "fill", "tf", "match", "qa", "ar"):
                sub = k
                continue
            exq[sub or "unknown"].append(t)
        # skip mode drops text
    flush_concept()
    flush_box()

    sents = [s for t in all_text for s in sentences(t)]
    # ---- exercises
    quiz = []
    chapter_key = {}
    km0 = KEY_RX.search(" ".join(key_text))
    if km0:
        for a, b in re.findall(r"(\d{1,2})\s*[.)-]?\s*\(?([a-dA-D])\)?", km0.group(1)):
            chapter_key.setdefault(int(a), "abcd".index(b.lower()))
    for kind, pieces in exq.items():
        text = "\n".join(pieces)
        if kind in ("mcq", "ar", "unknown"):
            key = dict(chapter_key) if kind == "mcq" else {}
            km = KEY_RX.search(text)
            if km:
                for a, b in re.findall(r"(\d{1,2})\s*[.)-]?\s*\(?([a-dA-D])\)?", km.group(1)):
                    key.setdefault(int(a), "abcd".index(b.lower()))
                text = text[:km.start()] + " " + text[km.end():]
            for qi, item in enumerate(split_numbered(text)):
                r = parse_mcq(item)
                if not r:
                    continue
                stem, opts = r
                ans, ev, conf = suggest_answer(stem, opts, sents)
                q = {"type": "quiz", "kind": "mcq", "q": stem, "options": opts, "source": "book"}
                if (qi + 1) in key and key[qi + 1] < len(opts):
                    q["answer"] = key[qi + 1]
                    q["answerSource"] = "textbook key"
                elif ans is not None:
                    q.update({"suggested": ans, "evidence": ev[:400] if ev else None})
                quiz.append(q)
        elif kind in ("fill", "tf"):
            for it in parse_items(kind, text):
                if kind == "fill" and not re.search(r"_{2,}|\.{4,}|-{3,}|…", it):
                    continue
                quiz.append({"type": "quiz", "kind": kind, "q": it, "source": "book"})
        elif kind == "match":
            lines = [x for x in pieces if 2 < len(x) < 200]
            if 3 <= len(lines) <= 30:
                quiz.append({"type": "quiz", "kind": "match", "q": "Match the following", "lines": lines, "source": "book"})
        elif kind == "qa":
            for it in parse_items(kind, text)[:25]:
                if it.endswith("?") or len(it) < 160:
                    quiz.append({"type": "quiz", "kind": "qa", "q": it, "source": "book"})
    # ---- glossary pairs: rows are "English term/meaning  Tamil"
    pairs = []
    gtext = " ".join(gloss_lines)
    for m in re.finditer(rf"([A-Za-z(][^{TA_CH}]{{1,160}}?)\s+([{TA_CH}][{TA_CH}\s,()/.\-]*[{TA_CH})])", gtext):
        en = m.group(1).strip(" ,;-–:")
        ta = re.sub(r"\s+", " ", m.group(2)).strip(" ,")
        if 2 <= len(en) <= 160:
            pairs.append({"en": en, "ta": ta})
    if not pairs:
        for g in gloss_lines:
            m2 = re.match(r"^([A-Za-z][A-Za-z ()'’-]{1,40}?)\s*[-–:]\s+(.{5,200})$", g)
            if m2:
                pairs.append({"en": m2.group(1).strip() + " — " + m2.group(2).strip(), "ta": ""})
    if pairs:
        blocks.append({"type": "glossary", "pairs": pairs[:80]})
    # ---- timeline (history-ish chapters)
    return blocks, quiz, sents


def build_book(book, pages):
    is_tamil = book["subject"] == "Tamil"
    chs, body = detect(book, pages, is_tamil)
    real = [c for c in chs if not c.get("divider")]
    results = []
    for i, ch in enumerate(chs):
        if ch.get("divider"):
            continue
        nxt = [c["start"] for c in chs if c["start"] > ch["start"]]
        end = (min(nxt) - 1) if nxt else len(pages)
        results.append((ch, ch["start"], end))
    return results, body


def main():
    want = set(sys.argv[1:])
    books = [b for b in MAN if not want or b["id"] in want]
    # pass 1: paragraphs for every book (and Tamil token stats)
    staged = []
    for b in books:
        pages = json.load(open(f"{W}/pages/{b['id']}.json"))["pages"]
        chs, body = build_book(b, pages)
        chap_paras = []
        for ch, s, e in chs:
            paras = build_paras(pages, s, e, body)
            chap_paras.append((ch, s, e, paras))
            if b["subject"] == "Tamil" or any(is_ta(p.text) for p in paras[:5]):
                for p in paras:
                    for w in tokenize_ta(fix_tamil(p.text)):
                        TA_FREQ[w] += 1
        staged.append((b, chap_paras))
        print("paras", b["id"], len(chs), flush=True)
    # pass 2: blocks
    gen_pool = collections.defaultdict(list)
    for b, chap_paras in staged:
        chapters = []
        for idx, (ch, s, e, paras) in enumerate(chap_paras):
            ch = dict(ch)
            ch["title"] = clean_text(ch["title"])
            if ch.get("unitTitle"):
                ch["unitTitle"] = clean_text(ch["unitTitle"])
            cid = f"{b['id']}-{idx + 1:02d}"
            blocks, quiz, sents = chapter_blocks(b, ch, paras, cid)
            area, unit, part, pri, levels = tag_chapter(b, ch)
            gens = gen_definition_items(sents)
            if area in ("History", "Polity", "Economics", "Geography") or unit in ("U7", "U8"):
                gens += gen_year_items(sents)
            for gq in gens:
                gen_pool[(area, gq["pool"])].append(gq["ans"])
            chapters.append({"id": cid, "bookId": b["id"], "class": b["class"], "term": b["term"], "subject": b["subject"],
                             "area": area, "tnpsc": unit, "part": part, "priority": pri, "levels": levels,
                             "title": ch["title"], "num": ch.get("num"), "genre": ch.get("genre"), "unitTitle": ch.get("unitTitle"),
                             "pages": [s, e], "blocks": blocks, "quiz": quiz, "_gens": gens, "_sents": sents})
        b["_chapters"] = chapters
    # pass 3: turn generated items into MCQs with distractors from same chapter/book/area, timelines
    ch_gens, book_gens = {}, collections.defaultdict(list)
    for b, _ in staged:
        for ch in b["_chapters"]:
            ch_gens[ch["id"]] = ch.pop("_gens")
            for gq in ch_gens[ch["id"]]:
                book_gens[(b["id"], gq["pool"])].append(gq["ans"])
    for b, _ in staged:
        for ch in b["_chapters"]:
            seen = set()
            for gq in ch_gens[ch["id"]]:
                if gq["src"] in seen:
                    continue
                seen.add(gq["src"])
                key = ch["id"] + gq["src"][:40]
                local = [x["ans"] for x in ch_gens[ch["id"]] if x["pool"] == gq["pool"]]
                book_pool = book_gens[(b["id"], gq["pool"])]
                pool = local + book_pool + gen_pool[(ch["area"], gq["pool"])]
                r = make_mcq_from(gq, pool, key)
                if not r:
                    continue
                opts, ans_idx = r
                ch["quiz"].append({"type": "quiz", "kind": "mcq", "q": gq["q"], "options": opts, "answer": ans_idx,
                                   "source": "generated", "gen": gq["pool"], "evidence": gq["src"]})
            sents = ch.pop("_sents")
            if ch["area"] == "History" or ch["tnpsc"] in ("U7", "U8"):
                ev = []
                for s in sents:
                    if is_ta(s) or len(s) > 260:
                        continue
                    m = re.search(r"\b(1[0-9]{3}|20[0-2][0-9])\b|(\d{1,4})\s*(B\.?C\.?E?|BCE|A\.?D\.?|CE)\b", s)
                    if m:
                        if m.group(1):
                            y = int(m.group(1))
                            if not (1000 <= y <= 2025):
                                continue
                            lab = m.group(1)
                        else:
                            y = int(m.group(2)) * (-1 if "B" in m.group(3) else 1)
                            lab = m.group(0)
                        ev.append({"y": y, "label": lab, "text": s})
                uniq, used = [], set()
                for e in sorted(ev, key=lambda e: e["y"]):
                    k = e["text"][:60]
                    if k not in used:
                        used.add(k)
                        uniq.append(e)
                if len(uniq) >= 3:
                    ch["blocks"].append({"type": "timeline", "events": uniq[:60]})
        out = {"book": {k: v for k, v in b.items() if not k.startswith("_") and k != "file"}, "chapters": b["_chapters"]}
        json.dump(out, open(f"{OUT}/{b['id']}.json", "w", encoding="utf-8"), ensure_ascii=False)
        nb = sum(len(c["blocks"]) for c in b["_chapters"])
        nq = sum(len(c["quiz"]) for c in b["_chapters"])
        nbq = sum(1 for c in b["_chapters"] for q in c["quiz"] if q["source"] == "book" and q["kind"] == "mcq")
        nsg = sum(1 for c in b["_chapters"] for q in c["quiz"] if q.get("suggested") is not None)
        print(f"{b['id']:22} ch={len(b['_chapters']):3} blocks={nb:4} quiz={nq:4} bookMCQ={nbq:3} suggested={nsg:3}", flush=True)


if __name__ == "__main__":
    main()
