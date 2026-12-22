"""Extract ruled tables from textbook pages (PyMuPDF find_tables)."""
import json, os, sys, re, os
import pymupdf as fitz
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tamilfix import fix_tamil

MAN = json.load(open(os.path.join(os.environ.get("TNPSC_WORK", "work"), "manifest.json")))
OUT = os.path.join(os.environ.get("TNPSC_WORK", "work"), "tables")
os.makedirs(OUT, exist_ok=True)


def clean(c):
    c = (c or "").replace("\n", " ").replace("\ufffd", "")
    c = re.sub(r"[\x00-\x1f\uf000-\uf8ff]", " ", c)
    c = fix_tamil(c) if re.search(r"[\u0B80-\u0BFF]", c) else c
    return re.sub(r"\s+", " ", c).strip()


def good(rows):
    if len(rows) < 3:
        return False
    ncol = len(rows[0])
    if not (2 <= ncol <= 7):
        return False
    cells = [c for r in rows for c in r]
    filled = [c for c in cells if c]
    if len(filled) < 0.7 * len(cells):
        return False
    if sum(len(c) for c in filled) / max(1, len(filled)) > 140:
        return False  # text boxes, not tables
    if all(len(c) <= 2 for c in filled):
        return False
    return True


def run(book):
    doc = fitz.open(book["file"])
    found = []
    for pno in range(len(doc)):
        page = doc[pno]
        try:
            tabs = page.find_tables()
        except Exception:
            continue
        for t in tabs.tables:
            try:
                rows = [[clean(c) for c in r] for r in t.extract()]
            except Exception:
                continue
            rows = [r for r in rows if any(r)]
            if not good(rows):
                continue
            head = rows[0]
            body = rows[1:]
            found.append({"page": pno + 1, "columns": head, "rows": body})
    json.dump(found, open(f"{OUT}/{book['id']}.json", "w", encoding="utf-8"), ensure_ascii=False)
    return len(found)


if __name__ == "__main__":
    want = set(sys.argv[1:])
    for b in MAN:
        if (want and b["id"] not in want) or "geography" in b["id"] and b["class"] >= 11:
            continue
        print(b["id"], run(b), flush=True)
