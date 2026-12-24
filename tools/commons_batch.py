#!/usr/bin/env python3
"""Fetch many Commons files with one API query (Commons throttles per-file lookups and original downloads from
shared cloud addresses): standard renditions (1920 px, or the largest standard size below a small original),
recorded in SOURCES.jsonl in the same format as footage.py.
    python3 tools/commons_batch.py list.txt          (lines: name|File:Title)
"""
import sys, json, time, urllib.parse, subprocess
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import footage as F

STD = (250, 330, 500, 960, 1280, 1920)
items = [l.strip().split("|", 1) for l in open(sys.argv[1]) if l.strip()]
items = [(n, f) for n, f in items if not list(Path("raw").glob(n + ".*"))]
if not items: print("nothing to fetch"); sys.exit()
def q(titles, w):
    u = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "titles": "|".join(titles), "prop": "imageinfo",
        "iiprop": "url|size|extmetadata", "iiurlwidth": w, "format": "json"})
    for i in range(15):                # Commons answers "too many requests" from shared cloud addresses: back off politely
        try: return F.getjson(u)
        except Exception as e: print("api busy, waiting", 60 + 30 * i, "s", file=sys.stderr, flush=True); time.sleep(60 + 30 * i)
    sys.exit("api failed")
def pages(d):
    norm = {x["to"]: x["from"] for x in d["query"].get("normalized", [])}
    return {norm.get(p["title"], p["title"]): p for p in d["query"]["pages"].values()}
P = pages(q([f for _, f in items], 1920))
small = {}
for n, f in items:
    ii = P[f]["imageinfo"][0]
    if ii["width"] <= 1920: small.setdefault(max([s for s in STD if s < ii["width"]] or [250]), []).append(f)
for w, fs in small.items():
    time.sleep(5)
    for t, p in pages(q(fs, w)).items(): P[t]["imageinfo"][0]["thumburl"] = p["imageinfo"][0]["thumburl"]
Path("raw").mkdir(exist_ok=True)
recs = F.load()
for n, f in items:
    ii = P[f]["imageinfo"][0]; em = ii.get("extmetadata", {}); v = lambda k: F.strip_html(em.get(k, {}).get("value", ""))
    url = ii["thumburl"].replace("thumb.wikimedia.org", "upload.wikimedia.org").split("?")[0]
    dest = Path("raw") / (n + Path(urllib.parse.urlparse(url).path).suffix.lower())
    for i in range(8):
        r = subprocess.run(["curl", "-sfL", "--max-time", "300", "-A", F.UA, "-o", str(dest), url])
        if r.returncode == 0: break
        dest.unlink(missing_ok=True); print("download busy, waiting", 60 + 30 * i, "s", n, file=sys.stderr, flush=True); time.sleep(60 + 30 * i)
    else: print("FAILED", n); continue
    rw = url.split("/")[-1].split("px-")[0]
    rec = {"name": n, "file": str(dest), "url": url, "input": "commons:" + f, "page": ii.get("descriptionurl"), "title": f, "date": v("DateTimeOriginal"),
           "credit": v("Artist") or v("Credit"), "license": v("LicenseShortName"), "license_url": v("LicenseUrl"),
           "attribution_required": v("AttributionRequired"), "rendition": f"{rw}px-wide rendition of a {ii['width']}x{ii['height']} original",
           **F.probe(dest), "note": "", "used": [], "fetched": time.strftime("%Y-%m-%d %H:%M")}
    recs = [x for x in recs if x["name"] != n] + [rec]; F.save(recs)
    print("OK", n, rec["license"], rw, flush=True); time.sleep(10)
