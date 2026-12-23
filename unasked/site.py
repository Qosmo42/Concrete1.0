"""Build the static public site data (docs/data/*.json) and an Atom feed from the ledger, scores and backtest."""
import csv, datetime as dt, json, os
from xml.sax.saxutils import escape
from .common import DATA, ROOT, load_json
from .ledger import chain, records, verify

DOCS = os.path.join(ROOT, "docs")
SITE_URL = os.environ.get("UNASKED_SITE_URL", "https://hkweb3.github.io/unasked/")


def _backtest_examples(cutoff="2019-01-01", n=40):
    p = os.path.join(DATA, "backtest", f"{cutoff}_protective.csv")
    if not os.path.exists(p):
        return []
    rows = []
    for r in csv.DictReader(open(p)):
        if not r["k_v"]:
            continue
        rr_v, p_v = float(r["rr_v"]), float(r["p_v"])
        rows.append({"agent": r["key_name"], "event": r["concept_name"], "k": int(float(r["k"])),
                     "rr": round(float(r["rr"]), 3), "q": float(r["q"]), "k_v": int(float(r["k_v"])),
                     "rr_v": round(rr_v, 3), "p_v": p_v,
                     "outcome": "confirmed" if rr_v < 1 and p_v < 0.05 else
                                "refuted" if rr_v > 1 and p_v < 0.05 else "inconclusive"})
    rows.sort(key=lambda r: ({"confirmed": 0, "refuted": 1, "inconclusive": 2}[r["outcome"]], r["p_v"]))
    return rows[:n]


def main():
    os.makedirs(os.path.join(DOCS, "data"), exist_ok=True)
    recs = records()
    scores = {s["id"]: s for s in load_json("scores.json", [])}
    batches, n, head = verify()
    comps = load_json("comparisons.json.gz", [])
    ledger = []
    for r in recs:
        s = scores.get(r["id"], {})
        e, later = r["evidence"], s.get("later", {})
        ledger.append({"id": r["id"], "sha256": r["sha256"], "sealed_on": r["sealed_on"], "agent": r["agent"],
                       "event": r["event"], "direction": r["direction"], "claim": r["claim"], "k": e["trials"],
                       "rr": e["rr"], "ci": e["ci95"], "q": e["q"], "status": s.get("status", "awaiting"),
                       "later_k": s.get("later_trials", 0), "later_rr": later.get("rr"), "later_p": later.get("p")})
    tally = {}
    for r in ledger:
        tally.setdefault(r["direction"], {}).setdefault(r["status"], 0)
        tally[r["direction"]][r["status"]] += 1
    site = {"generated": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"),
            "comparisons": len(comps), "trials": len({c["nct"] for c in comps}),
            "agents": len({c["agent"] for c in comps}),
            "ledger": {"batches": batches, "hypotheses": n, "head": head, "tally": tally,
                       "chain": chain()},
            "backtest": load_json("backtest/summary.json", []), "examples": _backtest_examples()}
    json.dump(site, open(os.path.join(DOCS, "data", "site.json"), "w"), indent=1)
    json.dump(ledger, open(os.path.join(DOCS, "data", "ledger.json"), "w"), separators=(",", ":"))
    _feed(ledger, site["generated"])
    print(f"site: {len(ledger)} ledger rows, head {head[:12]}")


def _feed(ledger, updated, n=100):
    resolved = [r for r in ledger if r["status"] in ("confirmed", "refuted")]
    recent = sorted(ledger, key=lambda r: r["sealed_on"], reverse=True)
    items = resolved + [r for r in recent if r["direction"] == "protective"][:n]
    out = ['<?xml version="1.0" encoding="utf-8"?>', '<feed xmlns="http://www.w3.org/2005/Atom">',
           "<title>Unasked: sealed hypotheses and their verdicts</title>", f'<link href="{SITE_URL}"/>',
           f"<id>{SITE_URL}</id>", f"<updated>{updated}</updated>"]
    for r in items[:n]:
        title = f"[{r['status']}] {r['agent']} / {r['event']} ({r['direction']})"
        out += ["<entry>", f"<title>{escape(title)}</title>", f"<id>urn:sha256:{r['sha256']}</id>",
                f'<link href="{SITE_URL}#h-{r["id"]}"/>', f"<updated>{r['sealed_on']}T00:00:00Z</updated>",
                f"<summary>{escape(r['claim'])} Sealed {r['sealed_on']}, sha256 {r['sha256']}.</summary>", "</entry>"]
    out.append("</feed>")
    open(os.path.join(DOCS, "feed.xml"), "w").write("\n".join(out))


if __name__ == "__main__":
    main()
