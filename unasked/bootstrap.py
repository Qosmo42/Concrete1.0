"""Fetch the two free NLM vocabularies: MeSH descriptors (events/conditions) and RxNorm prescribable (drugs)."""
import datetime as dt, gzip, io, json, os, sys, urllib.request, zipfile
import xml.etree.ElementTree as ET
from .common import DATA

MESH_URL = "https://nlmpubs.nlm.nih.gov/projects/mesh/MESH_FILES/xmlmesh/desc{year}.gz"
RXNORM_URL = "https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_{mmddyyyy}.zip"
UA = {"User-Agent": "unasked-research/1.0"}


def _ok(url):
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=UA), timeout=60)
        return r.status == 200 and "html" not in (r.headers.get("Content-Type") or "")
    except Exception:  # noqa: BLE001
        return False


def _download(url):
    print("download", url, flush=True)
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600).read()


def parse_mesh(xml_bytes):
    out = {}
    for _, el in ET.iterparse(io.BytesIO(xml_bytes)):
        if el.tag != "DescriptorRecord":
            continue
        ui = el.findtext("DescriptorUI")
        out[ui] = {"name": el.findtext("DescriptorName/String"),
                   "trees": [t.text for t in el.findall("TreeNumberList/TreeNumber")],
                   "terms": sorted({t.text for t in el.findall("ConceptList/Concept/TermList/Term/String")})}
        el.clear()
    return out


def mesh(force=False):
    path = os.path.join(DATA, "mesh_desc.json")
    if os.path.exists(path) and not force:
        return
    year = dt.date.today().year
    url = next(MESH_URL.format(year=y) for y in (year + 1, year, year - 1) if _ok(MESH_URL.format(year=y)))
    desc = parse_mesh(gzip.decompress(_download(url)))
    os.makedirs(DATA, exist_ok=True)
    with open(path, "w") as f:
        json.dump(desc, f)
    print("mesh descriptors", len(desc))


def _first_mondays(n=4):
    d = dt.date.today().replace(day=1)
    for _ in range(n):
        m = d + dt.timedelta(days=(7 - d.weekday()) % 7)
        if m <= dt.date.today():
            yield m
        d = (d - dt.timedelta(days=1)).replace(day=1)


def rxnorm(force=False):
    rrf = os.path.join(DATA, "rxnorm", "rrf")
    if os.path.exists(os.path.join(rrf, "RXNREL.RRF")) and not force:
        return
    url = os.environ.get("RXNORM_URL") or next(
        u for u in (RXNORM_URL.format(mmddyyyy=m.strftime("%m%d%Y")) for m in _first_mondays()) if _ok(u))
    z = zipfile.ZipFile(io.BytesIO(_download(url)))
    os.makedirs(rrf, exist_ok=True)
    for name in ("RXNCONSO.RRF", "RXNREL.RRF"):
        member = next(m for m in z.namelist() if m.endswith("rrf/" + name))
        with open(os.path.join(rrf, name), "wb") as f:
            f.write(z.read(member))
    print("rxnorm", url)


if __name__ == "__main__":
    force = "--force" in sys.argv
    mesh(force)
    rxnorm(force)
