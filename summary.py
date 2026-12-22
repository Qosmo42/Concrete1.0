"""python3 summary.py [matches.csv]"""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path


def summarize(rows, column="mi"):
    docs = defaultdict(list)
    for row in rows:
        doc, index = row["sent_id"].rsplit("-", 1)
        docs[doc].append((int(index), int(row[column])))
    pairs = {key: "".join(str(m) for _, m in sorted(val))
             for key, val in docs.items() if len(val) > 1}
    return dict(sentences=sum(map(len, docs.values())), matches=sum(m for v in docs.values() for _, m in v),
                documents=len(docs), repeated=len(pairs), sequences=pairs)


if __name__ == "__main__":
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("matches.csv")
    with path.open(encoding="utf8") as file:
        rows = list(csv.DictReader(file))
    print(json.dumps({
        "exact": summarize(rows),
        "restored": summarize(rows, "mi_restored"),
        "without_775_6": summarize(r for r in rows if r["sent_id"] != "775-6"),
    }, indent=2))
