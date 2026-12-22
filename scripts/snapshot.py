"""Record the live Argus API into web/public/snapshot, the site's fallback while the free host wakes.

    python scripts/snapshot.py                      # from production
    python scripts/snapshot.py --api http://localhost:8000 --attacks

Every file is a verbatim response from a real running system: nothing here is invented.
"""
from __future__ import annotations

import argparse
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "snapshot"
PROD = "https://argus-api-b77i.onrender.com"


def get(api: str, path: str, body: dict | None = None, timeout: float = 120):
    req = urllib.request.Request(api + path, method="POST" if body is not None else "GET",
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def main(api: str, attacks: bool, settle: int):
    print("waking", api, get(api, "/api/health"))
    if attacks:   # make sure the recording holds every kind of alert, then let labels arrive
        for kind in ("card_testing", "account_takeover", "app_scam", "crypto_cashout"):
            print("attack", get(api, "/api/attack", {"type": kind, "victims": 6}))
            time.sleep(6)
        print(f"letting the stream run {settle}s")
        time.sleep(settle)
    files = {
        "summary.json": get(api, "/api/live/summary"),
        "recent.json": get(api, "/api/live/recent?limit=200"),
        "alerts.json": get(api, "/api/live/recent?alerts_only=true&limit=100"),
        "metrics.json": get(api, "/api/metrics"),
        "drift.json": get(api, "/api/drift"),
        "customers.json": get(api, "/api/customers/sample?n=8"),
    }
    ids = list(dict.fromkeys(t["txn_id"] for t in files["alerts.json"] + files["recent.json"][:120]))
    txns = {}
    for i in ids:
        try:
            txns[i] = get(api, f"/api/txn/{i}", timeout=30)
        except Exception as e:          # rolled out of the live buffer between calls
            print("skip", i, e)
    files["txns.json"] = txns
    files["meta.json"] = {"taken_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "source": api,
                          "rows": len(files["recent.json"]), "alerts": len(files["alerts.json"]), "txns": len(txns)}
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (OUT / name).write_text(json.dumps(data, separators=(",", ":")))
    print("wrote", {k: (OUT / k).stat().st_size for k in files}, files["meta.json"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default=PROD)
    ap.add_argument("--attacks", action="store_true")
    ap.add_argument("--settle", type=int, default=150)
    a = ap.parse_args()
    main(a.api.rstrip("/"), a.attacks, a.settle)
