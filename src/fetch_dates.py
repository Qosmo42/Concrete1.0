"""For proposed rules whose structured comments_close_on is null, cache the
free-text `dates` field from the Federal Register API (data/raw/dates.json)."""
import json
import pathlib
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "dates.json"
UA = "labor-rule-clock research script"


def main():
    docs = [x for f in sorted(RAW.glob("*.json")) for x in json.load(open(f))]
    need = sorted({x["document_number"] for x in docs
                   if x["type"] == "Proposed Rule" and not x["comments_close_on"]})
    cache = json.loads(OUT.read_text()) if OUT.exists() else {}
    for n in need:
        if n in cache:
            continue
        url = f"https://www.federalregister.gov/api/v1/documents/{n}.json?fields%5B%5D=dates"
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            cache[n] = json.load(r).get("dates")
        time.sleep(0.2)
    OUT.write_text(json.dumps(cache, indent=1, sort_keys=True))
    print(len(need), "documents,", sum(1 for v in cache.values() if v), "with dates text")


if __name__ == "__main__":
    main()
