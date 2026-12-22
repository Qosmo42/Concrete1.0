"""Build a de-duplicated manifest of textbooks with class/subject/term metadata."""
import json, os, os, re, hashlib, sys

SRC = os.environ.get("TNPSC_PDFS", "pdfs")
OUT = os.path.join(os.environ.get("TNPSC_WORK", "work"), "manifest.json")

def classify(name):
    n = name.lower().replace("-", "_").replace(" ", "_")
    m = re.search(r"class_(\d+)", n) or re.match(r"(\d+)(?:th)", n) or re.search(r"(?:^|_)(\d+)th", n)
    cls = int(m.group(1)) if m else None
    term = None
    t = re.search(r"term_(i{1,3}|\d)(?:_|$)", n)
    if t:
        v = t.group(1)
        term = {"i": 1, "ii": 2, "iii": 3}.get(v, None) or int(v) if v.isdigit() or v in ("i", "ii", "iii") else None
        if v in ("i", "ii", "iii"):
            term = {"i": 1, "ii": 2, "iii": 3}[v]
        else:
            term = int(v)
    subj = None
    for key, val in [("social_science", "Social Science"), ("political_science", "Political Science"),
                     ("economics", "Economics"), ("geography", "Geography"), ("history", "History"),
                     ("mathematics", "Mathematics"), ("science", "Science"), ("tamil", "Tamil"),
                     ("english", "English")]:
        if key in n:
            subj = val
            break
    # "Class_7_Science_English_Science" -> Science (English medium); handled by order above
    if "science_english" in n or "english_science" in n:
        subj = "Science" if "social" not in n else "Social Science"
    if "social_science_english" in n:
        subj = "Social Science"
    if "political_science" in n:
        subj = "Political Science"
    return cls, subj, term

def main():
    seen = {}
    books = []
    for f in sorted(os.listdir(SRC)):
        if not f.lower().endswith(".pdf"):
            continue
        if "syll" in f.lower() or "mapping" in f.lower():
            continue
        p = os.path.join(SRC, f)
        h = hashlib.md5(open(p, "rb").read()).hexdigest()
        if h in seen:
            continue
        seen[h] = f
        cls, subj, term = classify(re.sub(r"^[0-9a-f]{8}-", "", f))
        if not cls or not subj:
            print("UNCLASSIFIED", f, file=sys.stderr)
            continue
        bid = f"c{cls}-{subj.lower().replace(' ', '')}" + (f"-t{term}" if term else "")
        books.append({"id": bid, "file": p, "class": cls, "subject": subj, "term": term})
    ids = [b["id"] for b in books]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        print("DUPLICATE IDS", dup, file=sys.stderr)
    books.sort(key=lambda b: (b["class"], b["subject"], b["term"] or 0))
    json.dump(books, open(OUT, "w"), indent=1)
    for b in books:
        print(b["id"], "|", os.path.basename(b["file"]))
    print(len(books), "books")

main()
