"""Extract the pages this desk reads from EY's public guide
"Managing your personal taxes 2026-27: A Canadian perspective".

Usage: python pipeline/extract.py <path-to-guide.pdf>

Writes public/data/corpus.json (passages with sentence boxes, word for word
from the PDF) and public/pages/p###.webp (page images, unaltered).
The PDF itself is not in this repo: download it from EY's site (see README).
"""
import json
import re
import sys
from pathlib import Path

import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parent.parent
GUIDE_URL = ("https://www.ey.com/content/dam/ey-unified-site/ey-com/en-ca/insights/tax/"
             "managing-your-personal-taxes/documents/ey-managing-your-personal-taxes-2026-27-canada.pdf")

# The Budget 2026 feature (pp. 8-12) and the chapter pages that state a rule it changes.
PAGES = [8, 9, 10, 11, 12, 33, 34, 35, 43, 56, 58, 72, 73, 101, 113, 118, 119, 126, 133, 181, 192,
         202, 203, 207]
SCALE = 1.75
ABBREV = {"e.g.", "i.e.", "No.", "Nos.", "St.", "vs.", "Mr.", "Ms.", "Dr.", "U.S."}
END = re.compile(r"[.?!][\"”’)]*\d*$")


def clean(s: str) -> str:
    s = re.sub("[\x80-\x9f\ue000-\uf8ff]", "", s).replace("\xa0", " ").replace("\u2011", "-").replace("\u00ad", "")
    return re.sub(r"\s+", " ", s).strip()


def span_index(page):
    spans = []
    for b in page.get_text("dict")["blocks"]:
        for line in b.get("lines", []):
            for sp in line["spans"]:
                if sp["text"].strip():
                    spans.append((fitz.Rect(sp["bbox"]), sp["font"], sp["size"]))
    return spans


def kind_of(word, spans) -> str:
    c = fitz.Rect(word[:4])
    mid = fitz.Point((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2)
    font, size = next(((f, z) for r, f, z in spans if mid in r), ("", 10))
    if "Bold" in font and size >= 11.5:
        return "heading"
    if size < 8:
        return "footnote"
    if "Regular" in font and size < 9.5:
        return "tip"
    if "Bold" in font:
        return "subhead"
    return "body"


def chapter_label(page) -> str:
    top = [clean(b[4]) for b in page.get_text("blocks") if b[1] < 70]
    for t in top:
        m = re.match(r"(CHAPTER \d+|FEATURE)\s*(.*)", t)
        if m:
            return (m.group(1) + " " + m.group(2)).strip()
    return ""


def passages_for(page, pno):
    spans = span_index(page)
    blocks = {}
    for w in page.get_text("words"):
        blocks.setdefault(w[5], []).append(w)
    starts = sorted(min(w[0] for w in ws) for ws in blocks.values())
    cols = []
    for x in starts:
        if not cols or x - cols[-1][-1] > 60:
            cols.append([x])
        else:
            cols[-1].append(x)

    def col(ws):
        x = min(w[0] for w in ws)
        return next(i for i, c in enumerate(cols) if c[0] <= x <= c[-1])
    order = sorted(blocks.values(), key=lambda ws: (col(ws), min(w[1] for w in ws)))
    out = []
    for ws in order:
        if ws[0][1] < 70 or ws[0][1] > page.rect.height - 50:  # running header / footer
            continue
        kind = kind_of(ws[0], spans)
        sents, start = [], 0
        for i, w in enumerate(ws):
            t = clean(w[4])
            if (END.search(t) and t not in ABBREV) or i == len(ws) - 1:
                sents.append(ws[start:i + 1])
                start = i + 1
        sentences = []
        for sw in sents:
            rects = {}
            for w in sw:
                key = (w[5], w[6])
                r = rects.get(key)
                rects[key] = [min(r[0], w[0]), min(r[1], w[1]), max(r[2], w[2]), max(r[3], w[3])] if r else list(w[:4])
            sentences.append({"text": clean(" ".join(w[4] for w in sw)),
                              "rects": [[round(v, 1) for v in r] for r in rects.values()]})
        text = clean(" ".join(w[4] for w in ws))
        if len(text) < 3 or re.fullmatch(r"\d+", text):
            continue
        if kind == "subhead" and len(text) > 90:
            kind = "body"
        x0 = min(w[0] for w in ws); y0 = min(w[1] for w in ws)
        x1 = max(w[2] for w in ws); y1 = max(w[3] for w in ws)
        prev = out[-1] if out else None
        if prev and prev["kind"] == kind and prev["col"] == col(ws) and y0 - prev["box"][3] < 30 and (kind == "heading" or kind in ("tip", "body", "footnote")
                                               and re.match(r"[a-z(]", text)):
            prev["text"] = clean(prev["text"] + " " + text)
            if kind != "heading":
                prev["sentences"][-1]["text"] = clean(prev["sentences"][-1]["text"] + " " + sentences[0]["text"])
                prev["sentences"][-1]["rects"] += sentences[0]["rects"]
                prev["sentences"] += sentences[1:]
            prev["box"] = [min(prev["box"][0], x0), min(prev["box"][1], y0), max(prev["box"][2], x1), max(prev["box"][3], y1)]
            continue
        out.append({"page": pno, "col": col(ws), "kind": kind, "text": text, "box": [round(v, 1) for v in (x0, y0, x1, y1)],
                    "sentences": sentences})
    return out


def main(pdf_path):
    doc = fitz.open(pdf_path)
    assert doc.metadata.get("title", "").startswith("Managing your personal taxes 2026-27"), doc.metadata
    (ROOT / "public/pages").mkdir(parents=True, exist_ok=True)
    corpus, pages = [], {}
    for pno in PAGES:
        page = doc[pno - 1]
        chap = chapter_label(page)
        section = ""
        for p in passages_for(page, pno):
            if p["kind"] in ("heading", "subhead") and len(p["text"]) < 90:
                section = p["text"]
                continue
            if p["kind"] == "heading":
                p["kind"] = "body"
            p["chapter"], p["section"] = chap, section
            del p["col"]
            p["id"] = f"p{pno}-{len([c for c in corpus if c['page'] == pno]) + 1}"
            corpus.append(p)
        pix = page.get_pixmap(matrix=fitz.Matrix(SCALE, SCALE))
        img = ROOT / f"public/pages/p{pno:03d}.webp"
        from PIL import Image
        Image.frombytes("RGB", (pix.width, pix.height), pix.samples).save(img, "WEBP", quality=72)
        pages[pno] = {"w": page.rect.width, "h": page.rect.height, "chapter": chap}
    # Do the chapters (pp. 13 onward) ever point to the Budget 2026 feature?
    back = re.compile(r"2026 federal budget|federal budget 2026|budget 2026|2026 budget|feature chapter|"
                      r"Tax Alert 2026 Issue No\. 48", re.I)
    backlinks = [i + 1 for i in range(12, doc.page_count) if back.search(clean(doc[i].get_text()))]
    data = {"source": {"title": doc.metadata["title"], "publisher": "EY Canada", "url": GUIDE_URL,
                       "pages_total": doc.page_count, "up_to_date": "November 5, 2026",
                       "feature_pages": [8, 12], "chapter_pages_mentioning_budget_2026": backlinks},
            "scale": SCALE, "pages": pages, "passages": corpus}
    (ROOT / "public/data").mkdir(parents=True, exist_ok=True)
    (ROOT / "public/data/corpus.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"{len(corpus)} passages from {len(PAGES)} of {doc.page_count} pages")


if __name__ == "__main__":
    main(sys.argv[1])
