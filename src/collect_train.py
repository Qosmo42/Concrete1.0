"""Download CC-licensed / public-domain cat photos from Wikimedia Commons for training."""
import argparse
import csv
import html
import io
import json
import re
import time
from pathlib import Path

import requests
from PIL import Image

API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {"User-Agent": "CatActionClassifier/1.0 (https://github.com/ArtyomMaiorov/CatActionClassifier; "
                         "student course project) python-requests"}
API_PAUSE = 1.5      # seconds between API calls
DL_PAUSE = 0.25      # seconds between image downloads
ALLOWED = ("cc0", "cc by", "cc-by", "public domain", "pd")  # license short-name prefixes

QUERIES = {
    "sleeping": ['"sleeping cat"', '"cat sleeping"', 'incategory:"Sleeping cats"'],
    "lying_awake": ['"lying cat"', '"cat lying"', 'incategory:"Lying cats"'],
    "sitting": ['"sitting cat"', '"cat sitting"', 'incategory:"Sitting cats"'],
    "eating": ['"cat eating"', '"cat drinking"', 'incategory:"Cats eating"'],
    "grooming": ['"cat grooming"', '"cat licking"', 'incategory:"Cats grooming"',
                 'incategory:"Grooming cats"'],
    "playing": ['"cat playing"', '"kitten playing"', 'incategory:"Playing cats"'],
}


def get(url, params=None, tries=6):
    """GET with polite retries: on 429/5xx wait (Retry-After if given, else growing pause)."""
    wait = 5
    for _ in range(tries):
        r = requests.get(url, params=params, headers=HEADERS, timeout=30)
        if r.status_code == 429 or r.status_code >= 500:
            pause = int(r.headers.get("Retry-After", wait)) if r.headers.get("Retry-After", "").isdigit() else wait
            print(f"  HTTP {r.status_code}, waiting {pause}s ...")
            time.sleep(pause)
            wait = min(wait * 2, 120)
            continue
        r.raise_for_status()
        return r
    r.raise_for_status()


def search(query, offset):
    params = {
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"{query} filetype:bitmap", "gsrnamespace": 6,
        "gsrlimit": 50, "gsroffset": offset,
        "prop": "imageinfo", "iiprop": "url|extmetadata|mime", "iiurlwidth": 500,
    }
    data = get(API, params).json()
    pages = data.get("query", {}).get("pages", {}).values()
    more = "continue" in data
    return list(pages), more


def clean(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


def candidates(cls, per_class):
    """Yield (pageid, title, thumb_url, page_url, author, license) for one class."""
    seen = set()
    for q in QUERIES[cls]:
        offset = 0
        while offset < 1000:
            pages, more = search(q, offset)
            for p in pages:
                info = (p.get("imageinfo") or [{}])[0]
                meta = info.get("extmetadata", {})
                lic = clean(meta.get("LicenseShortName", {}).get("value"))
                if not lic.lower().startswith(ALLOWED) or info.get("mime") not in ("image/jpeg", "image/png"):
                    continue
                if p["pageid"] in seen or "thumburl" not in info:
                    continue
                seen.add(p["pageid"])
                yield (p["pageid"], p["title"], info["thumburl"], info.get("descriptionurl", ""),
                       clean(meta.get("Artist", {}).get("value"))[:200], lic)
            if not more or len(seen) >= int(per_class * 1.5):
                break
            offset += 50
            time.sleep(API_PAUSE)
        if len(seen) >= int(per_class * 1.5):
            break
        time.sleep(API_PAUSE)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-class", type=int, default=300)
    ap.add_argument("--out", default="data/web_raw")
    args = ap.parse_args()
    out = Path(args.out)

    # 1) collect candidate lists per class, then drop images claimed by two classes
    cache = Path("data/web_candidates.json")   # restart-safe: searches are not repeated
    cand = {}
    if cache.exists():
        cand = {k: {int(pid): tuple(v) for pid, v in d.items()} for k, d in json.load(open(cache)).items()}
    for cls in QUERIES:
        if cls not in cand:
            cand[cls] = {c[0]: c for c in candidates(cls, args.per_class)}
            cache.parent.mkdir(parents=True, exist_ok=True)
            json.dump(cand, open(cache, "w"))
        print(f"{cls}: {len(cand[cls])} licensed candidates")
    owner = {}
    for cls, d in cand.items():
        for pid in d:
            owner.setdefault(pid, set()).add(cls)
    ambiguous = {pid for pid, s in owner.items() if len(s) > 1}
    print("dropped as ambiguous (returned for 2+ classes):", len(ambiguous))

    # 2) download thumbnails
    rows = []
    for cls, d in cand.items():
        (out / cls).mkdir(parents=True, exist_ok=True)
        n = 0
        for pid, (_, title, url, page, author, lic) in d.items():
            if pid in ambiguous or n >= args.per_class:
                continue
            name = f"{pid}.jpg"
            if (out / cls / name).exists():      # already downloaded in an earlier run
                rows.append({"file": f"{cls}/{name}", "label": cls, "title": title,
                             "source_url": page, "author": author, "license": lic})
                n += 1
                continue
            try:
                img = Image.open(io.BytesIO(get(url).content)).convert("RGB")
            except Exception as e:  # broken file or network hiccup: skip it, keep going
                print("skip", title, e)
                continue
            img.thumbnail((320, 320))
            img.save(out / cls / name, "JPEG", quality=90)
            rows.append({"file": f"{cls}/{name}", "label": cls, "title": title,
                         "source_url": page, "author": author, "license": lic})
            n += 1
            time.sleep(DL_PAUSE)
        print(f"{cls}: downloaded {n}")

    with open("data/train_sources.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print("total:", len(rows), "-> data/train_sources.csv")


if __name__ == "__main__":
    main()
