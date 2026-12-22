"""Pull Federal Register proposed and final rules for US labor agencies.

Source: the Federal Register API (https://www.federalregister.gov/developers/documentation/api/v1).
No key needed. Federal Register content is a US government work.
Writes one JSON file per (agency, year) to data/raw/.
"""
import json
import pathlib
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
AGENCIES = [
    "labor-department",
    "equal-employment-opportunity-commission",
    "national-labor-relations-board",
]
YEARS = range(2018, 2027)
FIELDS = [
    "document_number", "publication_date", "comments_close_on", "effective_on",
    "title", "type", "action", "regulation_id_numbers", "docket_ids",
    "agency_names", "html_url",
]
BASE = "https://www.federalregister.gov/api/v1/documents.json"
UA = "labor-rule-clock research script"


def build_url(agency, year):
    params = [
        ("per_page", "1000"),
        ("order", "oldest"),
        ("conditions[agencies][]", agency),
        ("conditions[type][]", "PRORULE"),
        ("conditions[type][]", "RULE"),
        ("conditions[publication_date][gte]", f"{year}-01-01"),
        ("conditions[publication_date][lte]", f"{year}-12-31"),
    ] + [("fields[]", f) for f in FIELDS]
    return BASE + "?" + urllib.parse.urlencode(params)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    for agency in AGENCIES:
        for year in YEARS:
            out = RAW / f"{agency}_{year}.json"
            if out.exists():
                continue
            url, docs = build_url(agency, year), []
            while url:
                page = get(url)
                docs.extend(page.get("results", []))
                url = page.get("next_page_url")
                time.sleep(0.3)
            out.write_text(json.dumps(docs, indent=1))
            print(agency, year, len(docs))


if __name__ == "__main__":
    main()
