"""Pin every quote in pipeline/desk.json to a passage and sentence of the guide.

Exits 1 if any quote is not found word for word in corpus.json, so the page
can never show a citation the guide does not contain.
Usage: python pipeline/resolve.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def norm(s):
    return re.sub(r"\s+", " ", s.replace("’", "'").replace("“", '"').replace("”", '"')).strip()


def main():
    corpus = json.loads((ROOT / "public/data/corpus.json").read_text(encoding="utf-8"))
    desk = json.loads((ROOT / "pipeline/desk.json").read_text(encoding="utf-8"))
    bad = []

    def pin(quote):
        nq = norm(quote)
        for p in corpus["passages"]:
            nt = norm(p["text"])
            at = nt.find(nq)
            if at < 0:
                continue
            sents, pos = [], 0
            for i, s in enumerate(p["sentences"]):
                ns = norm(s["text"])
                start = nt.find(ns, pos)
                end = start + len(ns)
                pos = max(pos, end)
                if start < at + len(nq) and end > at:
                    sents.append(i)
            return {"passage": p["id"], "page": p["page"], "sentences": sents, "quote": quote}
        bad.append(quote)
        return None

    for item in desk["items"]:
        item["feature"] = [pin(q) for q in item["feature"]]
        item["chapter"] = [pin(q) for q in item["chapter"]]
    if bad:
        print("NOT FOUND in the guide text:")
        for b in bad:
            print("  -", b)
        sys.exit(1)
    (ROOT / "public/data/desk.json").write_text(json.dumps(desk, ensure_ascii=False, indent=1), encoding="utf-8")
    n = sum(len(i["feature"]) + len(i["chapter"]) for i in desk["items"])
    print(f"{n} quotes pinned to the guide, {len(desk['questions'])} questions")


if __name__ == "__main__":
    main()
