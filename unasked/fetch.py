"""Download every randomized interventional trial with posted results from ClinicalTrials.gov API v2."""
import gzip, json, os, sys, time, urllib.parse, urllib.request
from .common import DATA

API = "https://clinicaltrials.gov/api/v2/studies?"
COHORT = {"filter.advanced": "AREA[DesignAllocation]RANDOMIZED", "aggFilters": "results:with,studyType:int"}
FIELDS = ("NCTId,BriefTitle,OfficialTitle,Condition,Keyword,ArmsInterventionsModule,DesignModule,StatusModule,"
          "LeadSponsorName,LeadSponsorClass,AdverseEventsModule")


def get(params):
    url = API + urllib.parse.urlencode(params)
    for i in range(6):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "unasked-research/1.0"})
            return json.load(urllib.request.urlopen(req, timeout=120))
        except Exception as e:  # noqa: BLE001
            print("retry", i, e, file=sys.stderr)
            time.sleep(5 * (i + 1))
    raise SystemExit("ClinicalTrials.gov unreachable")


def pages(fields, size):
    token = None
    while True:
        p = dict(COHORT, pageSize=size, fields=fields)
        if token:
            p["pageToken"] = token
        d = get(p)
        yield d["studies"]
        token = d.get("nextPageToken")
        if not token:
            return


def fetch_studies(out=None):
    out = out or os.path.join(DATA, "raw")
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        os.remove(os.path.join(out, f))
    n = 0
    for n, studies in enumerate(pages(FIELDS, 500), 1):
        with gzip.open(os.path.join(out, f"page{n - 1:04d}.json.gz"), "wt") as f:
            json.dump(studies, f)
        print("studies page", n, len(studies), flush=True)


def fetch_conditions():
    res = {}
    for studies in pages("NCTId,ConditionBrowseModule", 1000):
        for s in studies:
            cb = s.get("derivedSection", {}).get("conditionBrowseModule", {})
            res[s["protocolSection"]["identificationModule"]["nctId"]] = \
                [m["id"] for m in cb.get("meshes", [])] + ["A:" + m["id"] for m in cb.get("ancestors", [])]
    os.makedirs(os.path.join(DATA, "cond"), exist_ok=True)
    with gzip.open(os.path.join(DATA, "cond", "cond_mesh.json.gz"), "wt") as f:
        json.dump(res, f)
    print("conditions", len(res))


if __name__ == "__main__":
    fetch_studies()
    fetch_conditions()
