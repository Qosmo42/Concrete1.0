"""Build the sample slips, the labelled test set and the form templates.

Inputs: CRA's public fillable slips in public/forms (t4, t4a, t5, 2026 versions) and,
optionally, IRS fw2.pdf passed as an argument (used only as a "wrong form" sample).
Every name, number and address written into a slip here is fictional.

Filling copies the way the forms' own XFA template does it: every field is bound
globally by its leaf name, so a value typed into copy 1 shows on every copy that
uses the same leaf name. We fill every widget that shares a leaf name with the same
value, then drop the XFA packet so viewers show the AcroForm values.

Run: python -I scripts/make_samples.py [path/to/fw2.pdf]
"""

import io
import json
import random
import re
import sys
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FORMS = ROOT / "public" / "forms"
SAMPLES = ROOT / "public" / "samples"
EVAL = ROOT / "public" / "eval"
DATA = ROOT / "src" / "data"

FORM_FILES = {"T4": "t4-fill-26e.pdf", "T4A": "t4a-fill-26e.pdf", "T5": "t5-fill-26e.pdf"}

# 2026 limits, canada.ca CPP and EI rate pages (checked 2026-12-20)
CPP_YMPE, CPP_EXEMPT, CPP_RATE = 74600.00, 3500.00, 0.0595
EI_MIE, EI_RATE = 68900.00, 0.0163


def money(v):
    return f"{v:,.2f}"


def r2(v):
    return round(v + 1e-9, 2)


def leaf(name):
    return re.sub(r"\[\d+\]$", "", name.split(".")[-1])


def slip_index(name):
    m = re.search(r"\.Slip(\d)\[0\]", name)
    return int(m.group(1)) if m else 0


def fill(form, values, copies="all"):
    """values: dict leaf-in-copy-1 -> text. Copies to every widget with the same leaf name."""
    doc = fitz.open(FORMS / FORM_FILES[form])
    page = doc[0]
    by_full = {}
    for w in page.widgets():
        by_full[w.field_name] = w
    # map "logical key" (container path within slip 1) to leaf name
    wanted = {}
    for w in page.widgets():
        if slip_index(w.field_name) != 1:
            continue
        key = w.field_name.split("Slip1[0].", 1)[1]
        if key in values:
            wanted[leaf(w.field_name)] = values[key]
    for w in page.widgets():
        si = slip_index(w.field_name)
        if si == 0:
            continue
        if copies != "all" and si not in copies:
            continue
        lf = leaf(w.field_name)
        if lf in wanted and w.field_type == fitz.PDF_WIDGET_TYPE_TEXT:
            w.field_value = wanted[lf]
            w.update()
    for w in list(page.widgets()):
        if "ClearData" in w.field_name:  # the form's on-screen "Clear Data" button
            page.delete_widget(w)
    # drop XFA so viewers show the AcroForm values
    cat = doc.pdf_catalog()
    m = re.search(r"/AcroForm (\d+) 0 R", doc.xref_object(cat))
    if m:
        doc.xref_set_key(int(m.group(1)), "XFA", "null")
    out = io.BytesIO()
    doc.save(out, garbage=3, deflate=True)
    return out.getvalue()


def keys_for(form):
    """Logical keys inside Slip1 for the fields we fill."""
    doc = fitz.open(FORMS / FORM_FILES[form])
    ks = {}
    for w in doc[0].widgets():
        if slip_index(w.field_name) == 1:
            k = w.field_name.split("Slip1[0].", 1)[1]
            ks[k] = (w.field_label or "", list(w.rect))
    return ks


def find_key(form, pattern):
    for k in keys_for(form):
        if re.search(pattern, k):
            return k
    raise KeyError(f"{form}: {pattern}")


# ---------------------------------------------------------------- slip builders

def t4_values(d):
    v = {
        find_key("T4", r"^EmployersName"): d["payer"],
        find_key("T4", r"^Year"): str(d["year"]),
        find_key("T4", r"Employee\[0\]\.LastName"): d["last"],
        find_key("T4", r"Employee\[0\]\.FirstName"): d["first"],
        find_key("T4", r"Employee\[0\]\.Slip1Address"): d["address"],
    }
    for box, amt in d["boxes"].items():
        v[find_key("T4", rf"^Box{box}\[0\]\.Slip1Box{box}\[0\]$")] = money(amt) if isinstance(amt, float) else amt
    for i, (code, amt) in enumerate(d.get("other", []), start=1):
        v[find_key("T4", rf"OtherInformation\[0\]\.Amount{i}\[0\]")] = money(amt)
    return v


def t4a_values(d):
    v = {
        find_key("T4A", r"^EmployersName"): d["payer"],
        find_key("T4A", r"^Year"): str(d["year"]),
        find_key("T4A", r"Employee\[0\]\.LastName"): d["last"],
        find_key("T4A", r"Employee\[0\]\.FirstName"): d["first"],
        find_key("T4A", r"Employee\[0\]\.Slip1Address"): d["address"],
    }
    for box, amt in d["boxes"].items():
        v[find_key("T4A", rf"^Line{int(box)}\[0\]")] = money(amt)
    slots = [1, 2, 3, 4]
    for (code, amt), i in zip(d.get("other", []), slots):
        v[find_key("T4A", rf"OtherInformation\[0\]\.Box{i}\[0\]")] = code
        v[find_key("T4A", rf"OtherInformation\[0\]\.Amount{i}\[0\]")] = money(amt)
    return v


def t5_values(d):
    v = {
        find_key("T5", r"^Year"): str(d["year"]),
        find_key("T5", r"RecipientsName"): d["recipient"],
        find_key("T5", r"PayersName"): d["payer"],
        find_key("T5", r"^Box21"): "O",
        find_key("T5", r"^Box23"): "1",
    }
    for box, amt in d["boxes"].items():
        v[find_key("T5", rf"^Box{box}\[0\]\.Slip1Box{box}\[0\]$")] = money(amt)
    # other information: instance i means the i-th Box/Amount pair as printed left to right.
    # Container names Box{i} are in printed order; the amount beside Box i is container Amount{i} in copy 1.
    for i, (code, amt) in d.get("other", {}).items():
        v[find_key("T5", rf"OtherInformation\[0\]\.Box{i}\[0\]")] = code
        v[find_key("T5", rf"OtherInformation\[0\]\.Amount{i}\[0\]")] = money(amt)
    return v


def t4_boxes(income, tax_rate=0.17, union=0.0):
    cpp = r2(min(max(min(income, CPP_YMPE) - CPP_EXEMPT, 0) * CPP_RATE, (CPP_YMPE - CPP_EXEMPT) * CPP_RATE))
    ei_ins = min(income, EI_MIE)
    ei = r2(ei_ins * EI_RATE)
    b = {"14": r2(income), "22": r2(income * tax_rate), "16": cpp, "18": ei, "24": r2(ei_ins), "26": r2(min(income, CPP_YMPE))}
    if union:
        b["44"] = r2(union)
    return b


def t5_boxes(interest=0.0, elig=0.0, other_div=0.0):
    b = {}
    if interest:
        b["13"] = r2(interest)
    if elig:
        b["24"] = r2(elig)
        b["25"] = r2(elig * 1.38)
        b["26"] = r2(b["25"] * 0.150198)
    if other_div:
        b["10"] = r2(other_div)
        b["11"] = r2(other_div * 1.15)
        b["12"] = r2(b["11"] * 0.090301)
    return b


# ---------------------------------------------------------------- images

def render_slip(pdf_bytes, form, zoom=3.4):
    tpl = TEMPLATES[form]
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    x0, y0, x1, y1 = tpl["slipBox"]
    clip = fitz.Rect(x0, y0, x1, y1)
    pix = doc[0].get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, annots=True)
    return Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")


def photo(img, blur=0.0, seed=0, bg=(214, 196, 168)):
    rnd = random.Random(seed)
    pad = 70
    W, H = img.width + pad * 2, img.height + pad * 2
    canvas = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(canvas)
    for i in range(0, H, 9):  # wood grain
        shade = rnd.randint(-10, 10)
        d.line([(0, i), (W, i + rnd.randint(-6, 6))], fill=tuple(max(0, min(255, c + shade)) for c in bg), width=3)
    canvas.paste((120, 100, 75), (pad + 6, pad + 8, pad + 6 + img.width, pad + 8 + img.height))
    canvas.paste(img, (pad, pad))
    # warm light falloff
    light = Image.new("L", (W, H), 0)
    ld = ImageDraw.Draw(light)
    ld.ellipse([-W * 0.3, -H * 0.5, W * 1.2, H * 1.4], fill=40)
    light = light.filter(ImageFilter.GaussianBlur(80))
    canvas = Image.composite(Image.new("RGB", (W, H), (255, 248, 232)), canvas, light)
    if blur:
        canvas = canvas.filter(ImageFilter.GaussianBlur(blur))
    return canvas


def save_jpg(img, path, q=86):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "JPEG", quality=q)


def receipt_image(seed=3):
    W, H = 520, 760
    img = Image.new("RGB", (W, H), (250, 248, 240))
    d = ImageDraw.Draw(img)
    try:
        f = ImageFont.truetype("cour.ttf", 22)
        fb = ImageFont.truetype("courbd.ttf", 28)
    except OSError:
        f = fb = ImageFont.load_default()
    y = 40
    d.text((140, y), "CORNER GROCER", font=fb, fill=(20, 20, 20)); y += 60
    rnd = random.Random(seed)
    items = ["MILK 2L", "BREAD", "APPLES", "COFFEE", "EGGS DOZ", "RICE 2KG"]
    tot = 0
    for it in items:
        p = rnd.randint(199, 1299) / 100
        tot += p
        d.text((50, y), f"{it:<14}{p:>8.2f}", font=f, fill=(30, 30, 30)); y += 40
    y += 20
    d.text((50, y), f"{'TOTAL':<14}{tot:>8.2f}", font=fb, fill=(10, 10, 10)); y += 60
    d.text((50, y), "THANK YOU", font=f, fill=(30, 30, 30))
    return photo(img, seed=seed, bg=(120, 128, 140))


# ---------------------------------------------------------------- templates

def build_templates():
    out = {}
    for form, fn in FORM_FILES.items():
        doc = fitz.open(FORMS / fn)
        page = doc[0]
        ws = [w for w in page.widgets() if slip_index(w.field_name) > 0]
        s1 = [w for w in ws if slip_index(w.field_name) == 1]
        s2 = [w for w in ws if slip_index(w.field_name) == 2]
        y_top1 = min(w.rect.y0 for w in s1)
        y_top2 = min(w.rect.y0 for w in s2)
        pitch = round(y_top2 - y_top1, 2)
        # slip box: from page top of copy 1 to just before copy 2 starts
        slip_y0 = 0.0
        slip_y1 = pitch - 2
        widgets = []
        for w in s1:
            widgets.append({
                "full": w.field_name,
                "leaf": leaf(w.field_name),
                "key": w.field_name.split("Slip1[0].", 1)[1],
                "label": w.field_label or "",
                "type": w.field_type_string,
                "rect": [round(v, 2) for v in w.rect],
            })
        words = page.get_text("words")
        anchors = []
        for target in ("Statement", "Recipient's", "Employee's", "Payer's", "Employer's"):
            for wd in words:
                if wd[4] == target and wd[1] < slip_y1:
                    anchors.append({"word": target, "rect": [round(v, 2) for v in wd[:4]]})
                    break
        # words printed once on copy 1: the photo reader lines a photo up against these
        inslip = [wd for wd in words if wd[3] < slip_y1 and re.fullmatch(r"[A-Za-z']{4,}", wd[4])]
        counts = {}
        for wd in inslip:
            counts[wd[4].lower()] = counts.get(wd[4].lower(), 0) + 1
        unique_words = [{"t": wd[4], "r": [round(v, 1) for v in wd[:4]]} for wd in inslip if counts[wd[4].lower()] == 1]
        other_all = [{"copy": slip_index(w.field_name), "full": w.field_name, "leaf": leaf(w.field_name),
                      "label": w.field_label or "", "rect": [round(v, 2) for v in w.rect]}
                     for w in ws if "OtherInformation" in w.field_name]
        out[form] = {
            "otherAll": other_all,
            "words": unique_words,
            "file": fn,
            "page": [page.rect.width, page.rect.height],
            "pitch": pitch,
            "slipBox": [0, slip_y0, page.rect.width, slip_y1],
            "widgets": widgets,
            "anchors": anchors,
        }
    return out


TEMPLATES = build_templates()


# ---------------------------------------------------------------- samples

PEOPLE = [
    ("TREMBLAY", "Jordan", "88 Example Avenue\nToronto ON  M5V 0A1"),
    ("OKAFOR", "Amara", "12 Sample Crescent\nMississauga ON  L5B 0A2"),
    ("NGUYEN", "Linh", "401-30 Demo Street\nOttawa ON  K1P 0A3"),
    ("SINGH", "Harpreet", "7 Placeholder Road\nBrampton ON  L6Y 0A4"),
    ("MARTIN", "Chloe", "55 Fictional Lane\nHamilton ON  L8P 0A5"),
    ("ROSSI", "Marco", "220 Pretend Blvd\nVaughan ON  L4K 0A6"),
]
EMPLOYERS = ["Lakeshore Bakery Ltd.", "Brightwater Clinics Inc.", "Northline Freight Co.",
             "Cedar & Pine Studio Ltd.", "Queen West Books Inc.", "Harbour Robotics Corp."]
T5_PAYERS = ["Harbourfront Savings Co-op\n1 Example Quay\nToronto ON  M5J 0A1",
             "Maplewood Trust Company\n9 Sample Plaza\nOttawa ON  K1A 0A2",
             "Prairie North Credit Union\n4 Demo Way\nRegina SK  S4P 0A3",
             "Fundy Bay Investments Ltd.\n2 Pretend Wharf\nSaint John NB  E2L 0A4"]
T4A_PAYERS = ["Northbridge Pension Trust", "Riverside Scholarship Fund", "Granite Hill Annuities Inc."]

T5_OTHER_NAMES = {"14": "Other income from Canadian sources", "15": "Foreign income", "16": "Foreign tax paid",
                  "17": "Royalties from Canadian sources"}


def t5_doc(person, payer, year, boxes, other):
    last, first, addr = person
    return {"year": year, "recipient": f"{last} {first}\n{addr}", "payer": payer, "boxes": boxes, "other": other}


def t4_doc(person, payer, year, boxes):
    last, first, addr = person
    return {"year": year, "payer": payer, "last": last, "first": first, "address": addr, "boxes": boxes}


def t4a_doc(person, payer, year, boxes, other=None):
    last, first, addr = person
    return {"year": year, "payer": payer, "last": last, "first": first, "address": addr, "boxes": boxes, "other": other or []}


def label_fields(form, d):
    """Ground truth amounts by box code."""
    f = {}
    if form == "T4":
        for k, v in d["boxes"].items():
            f[k] = v
    elif form == "T4A":
        for k, v in d["boxes"].items():
            f[k.zfill(3)] = v
        for code, amt in d.get("other", []):
            f[code.zfill(3)] = amt
    elif form == "T5":
        for k, v in d["boxes"].items():
            f[k] = v
        for _, (code, amt) in d.get("other", {}).items():
            f[code] = amt
    return {k: round(v, 2) for k, v in f.items()}


def build_pdf(form, d):
    if form == "T4":
        return fill("T4", t4_values(d))
    if form == "T4A":
        return fill("T4A", t4a_values(d))
    return fill("T5", t5_values(d))


def main():
    SAMPLES.mkdir(parents=True, exist_ok=True)
    EVAL.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    w2_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None

    # ---- first-screen samples
    hero_t5 = t5_doc(PEOPLE[0], T5_PAYERS[0], 2026, t5_boxes(interest=412.35, elig=1000.00),
                     {1: ("14", 60.00), 2: ("15", 1240.00), 3: ("16", 186.00)})
    t4 = t4_doc(PEOPLE[0], EMPLOYERS[0], 2026, t4_boxes(52400.00, 0.15, union=412.00))
    t4a = t4a_doc(PEOPLE[0], T4A_PAYERS[0], 2026, {"16": 18200.00, "22": 2730.00})
    t4_last = t4_doc(PEOPLE[0], EMPLOYERS[0], 2025, t4_boxes(49800.00, 0.15))

    samples = []

    def add_sample(sid, title, kind, path, form=None, d=None, note=""):
        payer = (d or {}).get("payer", "").split("\n")[0]
        samples.append({"id": sid, "title": title, "kind": kind, "path": path, "form": form, "payer": payer,
                        "truth": label_fields(form, d) if (form and d) else {}, "note": note})

    (SAMPLES / "t5-2026.pdf").write_bytes(build_pdf("T5", hero_t5))
    add_sample("t5", "T5 investment slip", "pdf", "samples/t5-2026.pdf", "T5", hero_t5)
    (SAMPLES / "t4-2026.pdf").write_bytes(t4_pdf := build_pdf("T4", t4))
    add_sample("t4", "T4 from an employer", "pdf", "samples/t4-2026.pdf", "T4", t4)
    (SAMPLES / "t4a-2026.pdf").write_bytes(build_pdf("T4A", t4a))
    add_sample("t4a", "T4A pension slip", "pdf", "samples/t4a-2026.pdf", "T4A", t4a)
    save_jpg(photo(render_slip(t4_pdf, "T4"), seed=1), SAMPLES / "t4-photo.jpg")
    add_sample("t4photo", "Photo of the T4", "image", "samples/t4-photo.jpg", "T4", t4)
    save_jpg(photo(render_slip(t4_pdf, "T4"), blur=4.8, seed=2), SAMPLES / "t4-photo-blurry.jpg")
    add_sample("blurry", "Blurry photo", "image", "samples/t4-photo-blurry.jpg", "T4", t4, "blurry")
    (SAMPLES / "t4-2025.pdf").write_bytes(build_pdf("T4", t4_last))
    add_sample("lastyear", "Last year's T4", "pdf", "samples/t4-2025.pdf", "T4", t4_last, "wrong year")
    if w2_path:
        w2 = fitz.open(w2_path)
        one = fitz.open()
        pg = one.new_page(width=w2[3].rect.width, height=w2[3].rect.height)
        pg.show_pdf_page(pg.rect, w2, 3)  # Copy B of the blank IRS form, as flat page content
        one.save(SAMPLES / "us-w2.pdf", garbage=4, deflate=True)
        add_sample("w2", "A US W-2", "pdf", "samples/us-w2.pdf", None, None, "wrong form")
    save_jpg(receipt_image(), SAMPLES / "receipt.jpg")
    add_sample("receipt", "Grocery receipt", "image", "samples/receipt.jpg", None, None, "not a slip")

    # ---- labelled test set (seeded, fictional)
    rnd = random.Random(20261220)
    items = []

    def add_item(iid, kind, path, form, d, expect, note, dup_of=None):
        items.append({"id": iid, "kind": kind, "path": path, "form": form,
                      "truth": label_fields(form, d) if (form and d) else {},
                      "expect": expect, "note": note, "dupOf": dup_of})

    # T4s
    for i in range(4):
        inc = rnd.randint(31000, 98000) + rnd.randint(0, 99) / 100
        d = t4_doc(PEOPLE[i], EMPLOYERS[i], 2026, t4_boxes(inc, rnd.choice([0.13, 0.16, 0.19]), union=rnd.choice([0, 0, 388.5])))
        p = f"eval/t4-{i + 1}.pdf"
        (ROOT / "public" / p).write_bytes(build_pdf("T4", d))
        add_item(f"t4-{i + 1}", "pdf", p, "T4", d, "accept", "T4")
    # T4As
    for i in range(3):
        pen = rnd.randint(9000, 32000) + rnd.randint(0, 99) / 100
        other = [("028", r2(rnd.randint(200, 1800)))] if i == 1 else []
        d = t4a_doc(PEOPLE[i + 1], T4A_PAYERS[i], 2026, {"16": r2(pen), "22": r2(pen * 0.12)}, other)
        p = f"eval/t4a-{i + 1}.pdf"
        (ROOT / "public" / p).write_bytes(build_pdf("T4A", d))
        add_item(f"t4a-{i + 1}", "pdf", p, "T4A", d, "accept", "T4A" + (" + other income" if other else ""))
    # T5s with other information in printed slots 2 and 3
    pairs = [(("14", 35.00), ("15", 980.00), ("16", 147.00)), (("17", 80.00), ("14", 220.00), ("15", 1310.00)),
             (("15", 410.00), ("17", 640.00), ("14", 95.00)), (("17", 120.00), ("15", 2400.00), ("16", 360.00)),
             (("15", 260.00), ("14", 515.00), ("17", 75.00))]
    for i, (z, a, b) in enumerate(pairs):
        d = t5_doc(PEOPLE[(i + 2) % 6], T5_PAYERS[i % 4], 2026,
                   t5_boxes(interest=rnd.randint(40, 900) + 0.25, elig=rnd.choice([0, 500.0, 1200.0]),
                            other_div=rnd.choice([0, 0, 300.0])),
                   {1: z, 2: a, 3: b})
        p = f"eval/t5-{i + 1}.pdf"
        (ROOT / "public" / p).write_bytes(build_pdf("T5", d))
        add_item(f"t5-{i + 1}", "pdf", p, "T5", d, "accept",
                 f"T5 · boxes {a[0]} & {b[0]}")
    # T5 with only slot 1
    d = t5_doc(PEOPLE[5], T5_PAYERS[1], 2026, t5_boxes(interest=233.10), {1: ("15", 410.00)})
    (ROOT / "public/eval/t5-6.pdf").write_bytes(build_pdf("T5", d))
    add_item("t5-6", "pdf", "eval/t5-6.pdf", "T5", d, "accept", "T5 · one extra box")
    # T5 with a payer typo in box 26
    d = t5_doc(PEOPLE[1], T5_PAYERS[2], 2026, t5_boxes(interest=120.00, elig=800.00), {})
    d["boxes"]["26"] = r2(d["boxes"]["26"] + 63.00)
    (ROOT / "public/eval/t5-typo.pdf").write_bytes(build_pdf("T5", d))
    add_item("t5-typo", "pdf", "eval/t5-typo.pdf", "T5", d, "ask:26", "T5 · box 26 typo")
    # T4 with CPP over the 2026 maximum
    d = t4_doc(PEOPLE[3], EMPLOYERS[4], 2026, t4_boxes(88000.00, 0.2))
    d["boxes"]["16"] = 4320.45
    (ROOT / "public/eval/t4-cpp.pdf").write_bytes(build_pdf("T4", d))
    add_item("t4-cpp", "pdf", "eval/t4-cpp.pdf", "T4", d, "ask:16", "T4 · CPP over the max")
    # Last year's slip
    d = t4_doc(PEOPLE[2], EMPLOYERS[5], 2025, t4_boxes(61000.00, 0.17))
    (ROOT / "public/eval/t4-2025.pdf").write_bytes(build_pdf("T4", d))
    add_item("t4-2025", "pdf", "eval/t4-2025.pdf", "T4", d, "ask:year", "T4 for 2025")
    # duplicate of t5-1
    add_item("t5-1-again", "pdf", "eval/t5-1.pdf", "T5", None, "duplicate", "Same T5 twice", dup_of="t5-1")
    items[-1]["truth"] = items[[i["id"] for i in items].index("t5-1")]["truth"]
    # blank T4
    (ROOT / "public/eval/t4-blank.pdf").write_bytes((FORMS / FORM_FILES["T4"]).read_bytes())
    add_item("t4-blank", "pdf", "eval/t4-blank.pdf", "T4", None, "reject:blank", "Blank T4")
    if w2_path:
        add_item("w2", "pdf", "samples/us-w2.pdf", None, None, "reject:wrong-form", "US W-2")
    # photos
    d = t4_doc(PEOPLE[4], EMPLOYERS[1], 2026, t4_boxes(57250.40, 0.16))
    pdfb = build_pdf("T4", d)
    save_jpg(photo(render_slip(pdfb, "T4"), seed=7), EVAL / "t4-photo.jpg")
    add_item("t4-photo", "image", "eval/t4-photo.jpg", "T4", d, "accept", "T4 photo")
    save_jpg(photo(render_slip(pdfb, "T4"), blur=4.8, seed=8), EVAL / "t4-photo-blurry.jpg")
    add_item("t4-blurry", "image", "eval/t4-photo-blurry.jpg", "T4", d, "reject:blurry", "Blurry T4 photo")
    d = t5_doc(PEOPLE[2], T5_PAYERS[3], 2026, t5_boxes(interest=318.40, elig=650.00), {})
    pdfb = build_pdf("T5", d)
    save_jpg(photo(render_slip(pdfb, "T5"), seed=9), EVAL / "t5-photo.jpg")
    add_item("t5-photo", "image", "eval/t5-photo.jpg", "T5", d, "accept", "T5 photo")
    d = t4a_doc(PEOPLE[5], T4A_PAYERS[2], 2026, {"16": 14100.00, "22": 1692.00})
    pdfb = build_pdf("T4A", d)
    save_jpg(photo(render_slip(pdfb, "T4A"), blur=4.2, seed=10), EVAL / "t4a-photo-blurry.jpg")
    add_item("t4a-blurry", "image", "eval/t4a-photo-blurry.jpg", "T4A", d, "reject:blurry", "Blurry T4A photo")
    add_item("receipt", "image", "samples/receipt.jpg", None, None, "reject:not-a-slip", "Grocery receipt")

    (DATA / "templates.json").write_text(json.dumps(TEMPLATES, indent=1))
    (DATA / "samples.json").write_text(json.dumps(samples, indent=1))
    (DATA / "eval.json").write_text(json.dumps(items, indent=1))
    print(f"samples {len(samples)}, eval items {len(items)}")


if __name__ == "__main__":
    main()
