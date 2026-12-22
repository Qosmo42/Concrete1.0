"""Measure how often labor-agency comment deadlines and effective dates move.

Reads data/raw/*.json (from fetch.py). Writes results/results.json,
results/followups.csv, and results/by_year.csv.
"""
import csv
import datetime as dt
import glob
import json
import pathlib
import re
import statistics

from deadline import deadline_from_dates

ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "results"

EXT = re.compile(r"extension of (the )?comment|extend(s|ing)? (the )?comment|reopen", re.I)
NOT_ORIGINAL = re.compile(
    r"extension|extend|reopen|correction|correcting|withdraw|hearing|meeting|"
    r"delay|stay|technical amendment|request for information|notice of availability",
    re.I,
)
DELAY = re.compile(r"delay of (the )?effective date|delay(ed)? effective|extension of (the )?effective date", re.I)
START, END = "2018-01-01", "2026-12-19"


def d(s):
    return dt.date.fromisoformat(s) if s else None


def text(x):
    return f"{x.get('action') or ''} {x.get('title') or ''}"


def load():
    seen, docs = set(), []
    for f in sorted(glob.glob(str(RAW / "*.json"))):
        for x in json.load(open(f)):
            if x["document_number"] in seen:
                continue  # a document listed under two agencies
            seen.add(x["document_number"])
            docs.append(x)
    docs.sort(key=lambda x: (x["publication_date"], x["document_number"]))
    return docs


def pct(a, b):
    return round(100.0 * a / b, 1) if b else None


def match(followup, originals):
    """Latest original with a shared RIN published before the followup."""
    rins = set(followup.get("regulation_id_numbers") or [])
    best = None
    for o in originals:
        if o["publication_date"] >= followup["publication_date"]:
            break
        if rins & set(o.get("regulation_id_numbers") or []):
            best = o
    return best


def main():
    OUT.mkdir(exist_ok=True)
    docs = load()
    pr = [x for x in docs if x["type"] == "Proposed Rule"]
    rules = [x for x in docs if x["type"] == "Rule"]

    originals = [x for x in pr if not NOT_ORIGINAL.search(text(x))]
    followups = [x for x in pr if EXT.search(text(x))]

    # the structured comments_close_on is sometimes null while the DATES
    # paragraph names the deadline. Fill it from the text and keep counts.
    dates_text = json.loads((ROOT / "data" / "dates.json").read_text())
    api_null_orig = [o for o in originals if not o["comments_close_on"]]
    recovered = 0
    for x in pr:
        x["close_source"] = "api" if x["comments_close_on"] else ""
        if not x["comments_close_on"]:
            got = deadline_from_dates(dates_text.get(x["document_number"]))
            if got:
                x["comments_close_on"], x["close_source"] = got.isoformat(), "dates_text"
                recovered += x in originals

    # comment period length on original proposals
    with_close = [o for o in originals if o["comments_close_on"]]
    periods = [(d(o["comments_close_on"]) - d(o["publication_date"])).days for o in with_close]

    # match extensions/reopenings to the original by RIN
    rows, moved, moved_any, in_force = [], {}, {}, {}
    for f in followups:
        o = match(f, originals)
        row = {
            "followup_doc": f["document_number"], "followup_date": f["publication_date"],
            "followup_action": f.get("action"), "title": f["title"],
            "rins": ";".join(f.get("regulation_id_numbers") or []),
            "original_doc": o["document_number"] if o else "",
            "original_date": o["publication_date"] if o else "",
            "original_close": (o or {}).get("comments_close_on") or "",
            "original_close_source": (o or {}).get("close_source") or "",
            "new_close": f.get("comments_close_on") or "",
            "deadline_in_force": "", "days_added": "", "days_before_old_close": "", "kind": "",
            "url": f["html_url"],
        }
        row["kind"] = "reopening" if re.search("reopen", text(f), re.I) else "extension"
        if o:
            moved_any.setdefault(o["document_number"], o)
        if o and o["comments_close_on"]:
            # the deadline in force is the latest one set so far for this proposal
            old = d(in_force.get(o["document_number"], o["comments_close_on"]))
            row["deadline_in_force"] = old.isoformat()
            row["days_before_old_close"] = (old - d(f["publication_date"])).days
            if f.get("comments_close_on"):
                row["days_added"] = (d(f["comments_close_on"]) - old).days
            moved.setdefault(o["document_number"], o)
            if f.get("comments_close_on") and f["comments_close_on"] > old.isoformat():
                in_force[o["document_number"]] = f["comments_close_on"]
        rows.append(row)

    matched = [r for r in rows if r["original_doc"]]
    timed = [r for r in rows if r["days_before_old_close"] != ""]
    added_all = [r["days_added"] for r in rows if r["days_added"] != ""]
    added = [a for a in added_all if a > 0]
    ext_timed = [r for r in timed if r["kind"] == "extension"]
    ext_late = [r for r in ext_timed if r["days_before_old_close"] <= 7]
    ext_after = [r for r in ext_timed if r["days_before_old_close"] < 0]
    originals_rin = [o for o in originals if o.get("regulation_id_numbers")]
    moved_any_rin = [o for o in originals_rin if o["document_number"] in moved_any]
    originals_rin_close = [o for o in with_close if o.get("regulation_id_numbers")]
    moved_rin = [o for o in originals_rin_close if o["document_number"] in moved]

    # final rules: effective-date lead time and later delays
    fr_orig = [r for r in rules if not NOT_ORIGINAL.search(text(r))]
    fr_eff = [r for r in fr_orig if r["effective_on"]]
    lead = [(d(r["effective_on"]) - d(r["publication_date"])).days for r in fr_eff]
    delays = [r for r in rules if DELAY.search(text(r))]
    delay_matched = [r for r in delays if match(r, fr_orig)]

    # per-year view of the share of proposals that later moved
    by_year = []
    for y in range(2018, 2027):
        base = [o for o in originals_rin_close if o["publication_date"].startswith(str(y))]
        mv = [o for o in base if o["document_number"] in moved]
        by_year.append({"year": y, "proposals_with_rin_and_deadline": len(base),
                        "later_extended_or_reopened": len(mv), "pct": pct(len(mv), len(base))})

    ex = [b for b in by_year if b["year"] != 2025]
    ex_base = sum(b["proposals_with_rin_and_deadline"] for b in ex)
    ex_mv = sum(b["later_extended_or_reopened"] for b in ex)

    # open windows as of the data cutoff, using the latest deadline from any
    # matched extension or reopening notice
    latest = {}
    for f, r in zip(followups, rows):
        if r["original_doc"] and r["new_close"]:
            latest[r["original_doc"]] = max(latest.get(r["original_doc"], ""), r["new_close"])
    open_rows = []
    for x in originals + followups:
        if x in followups:
            continue
        close = max(x["comments_close_on"] or "", latest.get(x["document_number"], ""))
        if close and close >= END:
            open_rows.append({"document_number": x["document_number"], "published": x["publication_date"],
                              "agency": "; ".join(a for a in (x.get("agency_names") or []) if a),
                              "title": x["title"], "first_deadline": x["comments_close_on"] or "",
                              "current_deadline": close, "close_source": x["close_source"],
                              "url": x["html_url"]})
    open_rows.sort(key=lambda r: r["current_deadline"])
    with open(OUT / "open_windows.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(open_rows[0]) if open_rows else ["document_number"])
        w.writeheader()
        w.writerows(open_rows)

    res = {
        "window": f"{START} to {END}",
        "agencies": "Labor Department (incl. OSHA, WHD, EBSA, ETA, MSHA, OFCCP), EEOC, NLRB",
        "documents_total": len(docs),
        "proposed_rules": len(pr),
        "final_rules": len(rules),
        "original_proposals": len(originals),
        "original_proposals_null_close_in_api": len(api_null_orig),
        "pct_original_proposals_null_close_in_api": pct(len(api_null_orig), len(originals)),
        "null_close_recovered_from_dates_text": recovered,
        "original_proposals_still_missing_close": len(originals) - len(with_close),
        "median_comment_period_days": statistics.median(periods),
        "pct_comment_period_under_45_days": pct(sum(p < 45 for p in periods), len(periods)),
        "extension_or_reopening_notices": len(followups),
        "notices_matched_to_original_by_rin": len(matched),
        "pct_notices_matched": pct(len(matched), len(followups)),
        "originals_with_rin_and_deadline": len(originals_rin_close),
        "originals_later_extended_or_reopened": len(moved_rin),
        "pct_originals_later_extended_or_reopened": pct(len(moved_rin), len(originals_rin_close)),
        "originals_with_rin": len(originals_rin),
        "originals_with_rin_later_extended_or_reopened": len(moved_any_rin),
        "pct_originals_with_rin_later_extended_or_reopened": pct(len(moved_any_rin), len(originals_rin)),
        "moved_originals_with_null_close_in_api": sum(1 for o in moved_any_rin if o["close_source"] != "api"),
        "median_days_added": statistics.median(added) if added else None,
        "notices_where_api_new_close_not_after_old_close": len(added_all) - len(added),
        "notices_with_timing": len(timed),
        "extension_notices_with_timing": len(ext_timed),
        "pct_extensions_published_within_7_days_of_old_deadline_or_after": pct(len(ext_late), len(ext_timed)),
        "pct_extensions_published_after_old_deadline": pct(len(ext_after), len(ext_timed)),
        "pct_originals_moved_excluding_2025": pct(ex_mv, ex_base),
        "open_windows_as_of_cutoff": len(open_rows),
        "final_rules_original": len(fr_orig),
        "median_final_rule_lead_days": statistics.median(lead),
        "pct_final_rules_effective_within_30_days": pct(sum(x <= 30 for x in lead), len(lead)),
        "effective_date_delay_notices": len(delays),
        "effective_date_delays_matched_by_rin": len(delay_matched),
    }
    (OUT / "results.json").write_text(json.dumps(res, indent=2) + "\n")
    with open(OUT / "followups.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    with open(OUT / "by_year.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(by_year[0]))
        w.writeheader()
        w.writerows(by_year)
    print(json.dumps(res, indent=2))
    for b in by_year:
        print(b)


if __name__ == "__main__":
    main()
