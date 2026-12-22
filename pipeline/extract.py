import os
"""Column-aware text extraction: one JSON per book with per-page lines (text, size, bold, y).
Image-only pages are filled from OCR output when available."""
import sys, json, os, re
import pymupdf as fitz
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

MAN = json.load(open(os.path.join(os.environ.get("TNPSC_WORK", "work"), "manifest.json")))
OUT = os.path.join(os.environ.get("TNPSC_WORK", "work"), "pages")
OCR = os.path.join(os.environ.get("TNPSC_WORK", "work"), "ocr")
os.makedirs(OUT, exist_ok=True)


def block_lines(bl):
    out = []
    for ln in bl.get("lines", []):
        spans = [s for s in ln["spans"] if s["text"].strip()]
        if not spans:
            continue
        txt = ""
        last_x1 = None
        for s in ln["spans"]:
            t = s["text"]
            if last_x1 is not None and s["bbox"][0] - last_x1 > s["size"] * 0.25 and not txt.endswith(" ") and not t.startswith(" "):
                txt += " "
            txt += t
            last_x1 = s["bbox"][2]
        size = max(s["size"] for s in spans)
        bold = sum(len(s["text"]) for s in spans if (s["flags"] & 16) or "Bold" in s["font"] or "bold" in s["font"]) > 0.6 * sum(len(s["text"]) for s in spans)
        rec = {"t": txt.strip(), "s": round(size, 1), "b": bold, "x": round(ln["bbox"][0]), "y": round(ln["bbox"][1]), "x1": round(ln["bbox"][2])}
        if txt.endswith((" ", "\u00a0")):
            rec["e"] = 1
        out.append(rec)
    return out


def order_blocks(blocks, W):
    """Return blocks in reading order for 1- or 2-column pages."""
    full, left, right = [], [], []
    for bl in blocks:
        x0, y0, x1, y1 = bl["bbox"]
        if x1 <= W * 0.56:
            left.append(bl)
        elif x0 >= W * 0.44:
            right.append(bl)
        else:
            full.append(bl)
    if not left or not right:
        return sorted(blocks, key=lambda b: (round(b["bbox"][1]), b["bbox"][0]))
    full.sort(key=lambda b: b["bbox"][1])
    cuts = [b["bbox"][1] for b in full]
    def band(b):
        y = b["bbox"][1]
        k = 0
        for c in cuts:
            if y >= c:
                k += 1
        return k
    order = []
    nb = len(cuts) + 1
    for k in range(nb):
        if k > 0:
            order.append(full[k - 1])
        order += sorted([b for b in left if band(b) == k], key=lambda b: b["bbox"][1])
        order += sorted([b for b in right if band(b) == k], key=lambda b: b["bbox"][1])
    return order


def ocr_page(bid, pno):
    p = f"{OCR}/{bid}/p{pno+1:04d}.txt"
    if not os.path.exists(p):
        return None
    lines = []
    y = 0
    for raw in open(p, encoding="utf-8", errors="ignore").read().split("\n"):
        t = raw.strip()
        y += 10
        if not t:
            lines.append({"t": "", "s": 0, "b": False, "x": 0, "y": y})
            continue
        lines.append({"t": t, "s": 11, "b": False, "x": 0, "y": y})
    return lines


def extract(book):
    bid = book["id"]
    doc = fitz.open(book["file"])
    pages = []
    ocr_used = 0
    for pno in range(len(doc)):
        page = doc[pno]
        W = page.rect.width
        d = page.get_text("dict", flags=fitz.TEXT_PRESERVE_WHITESPACE)
        blocks = [b for b in d["blocks"] if b.get("type") == 0]
        lines = []
        for bl in order_blocks(blocks, W):
            bl_lines = block_lines(bl)
            if bl_lines:
                bl_lines[0]["nb"] = 1  # new block marker
            lines += bl_lines
        chars = sum(len(l["t"]) for l in lines)
        if chars < 80:
            o = ocr_page(bid, pno)
            if o is not None and sum(len(l["t"]) for l in o) > chars:
                lines, ocr_used = o, ocr_used + 1
                for l in lines:
                    l["ocr"] = 1
        dedup = []
        for l in lines:
            l["t"] = re.sub(r"\bwww\.tntextbooks\.in\b", "", l["t"]).strip()
            if dedup and dedup[-1]["t"] == l["t"] and l["t"]:
                continue  # shadow / outline duplicates
            dedup.append(l)
        lines = dedup
        pages.append({"p": pno + 1, "w": round(W), "h": round(page.rect.height), "lines": [l for l in lines if l["t"] or l.get("ocr")]})
    json.dump({"id": bid, "pages": pages}, open(f"{OUT}/{bid}.json", "w", encoding="utf-8"), ensure_ascii=False)
    return len(pages), ocr_used


if __name__ == "__main__":
    want = set(sys.argv[1:])
    for b in MAN:
        if want and b["id"] not in want:
            continue
        n, o = extract(b)
        print(b["id"], n, "pages", f"ocr={o}" if o else "", flush=True)
