#!/usr/bin/env python3
"""Create family calendar event via Microsoft Graph (HA MS365 integration cannot write).

Usage:
  evening_events_graph.py create "<summary>" "<start_iso>" "<end_iso>"
  evening_events_graph.py append_fp "<fingerprint>"
  evening_events_graph.py list_fps
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SECRETS = Path("/config/packages/evening_events_graph.secrets.json")
NOTIFIED = Path("/config/packages/evening_notified.txt")
FAM_NAME = "28582FamCal"
MAILBOX_DEFAULT = "trevor@thomasduke.com"


def load_secrets() -> dict:
    """Prefer /config/secrets.yaml. Fall back to the local json, which is not shared."""
    wanted = {
        "graph_tenant_id": "tenant_id",
        "graph_client_id": "client_id",
        "graph_client_secret": "client_secret",
        "graph_mailbox": "mailbox",
    }
    found = {}
    secrets_yaml = Path("/config/secrets.yaml")
    if secrets_yaml.exists():
        for line in secrets_yaml.read_text(errors="ignore").splitlines():
            if not line or line[0].isspace() or line.startswith("#") or ":" not in line:
                continue
            key, val = line.split(":", 1)
            key = key.strip()
            if key not in wanted:
                continue
            val = val.strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                val = val[1:-1]
            found[wanted[key]] = val
    if all(found.get(k) for k in ("tenant_id", "client_id", "client_secret", "mailbox")):
        return found
    return json.loads(SECRETS.read_text())


def token(cfg: dict) -> str:
    data = urllib.parse.urlencode(
        {
            "client_id": cfg["client_id"],
            "client_secret": cfg["client_secret"],
            "scope": "https://graph.microsoft.com/.default",
            "grant_type": "client_credentials",
        }
    ).encode()
    req = urllib.request.Request(
        f"https://login.microsoftonline.com/{cfg['tenant_id']}/oauth2/v2.0/token",
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    return json.loads(urllib.request.urlopen(req, timeout=30).read())["access_token"]


def graph_json(tok: str, method: str, url: str, body: dict | None = None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
        method=method,
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return json.loads(raw) if raw else {}


def fam_calendar_id(tok: str, mailbox: str) -> str:
    url = f"https://graph.microsoft.com/v1.0/users/{mailbox}/calendars?$select=id,name,canEdit"
    cals = graph_json(tok, "GET", url).get("value", [])
    for c in cals:
        if c.get("name") == FAM_NAME and c.get("canEdit"):
            return c["id"]
    raise SystemExit(f"writable calendar {FAM_NAME!r} not found")


def normalize_dt(s: str) -> str:
    s = s.strip()
    # HA may pass 2026-07-20T18:00:00+00:00 or 2026-07-20 18:00:00
    s = s.replace(" ", "T")
    if s.endswith("Z"):
        return s
    # strip tz for Graph local body; we pass timeZone America/Detroit separately when naive
    if "+" in s[10:] or s.count("-") > 2:
        # keep as-is ISO with offset → convert to UTC iso
        from datetime import datetime

        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt.strftime("%Y-%m-%dT%H:%M:%S")
    if "T" not in s:
        s = s.replace(" ", "T")
    return s[:19]


def cmd_create(summary: str, start: str, end: str) -> None:
    cfg = load_secrets()
    mailbox = cfg.get("mailbox", MAILBOX_DEFAULT)
    tok = token(cfg)
    cal_id = fam_calendar_id(tok, mailbox)
    body = {
        "subject": summary.strip(),
        "body": {"contentType": "text", "content": "Added from work calendar (evening_events)"},
        "start": {"dateTime": normalize_dt(start), "timeZone": "UTC"},
        "end": {"dateTime": normalize_dt(end), "timeZone": "UTC"},
    }
    # If inputs look local without offset, treat as America/Detroit
    if "+" not in start and "Z" not in start.upper():
        body["start"]["timeZone"] = "America/Detroit"
        body["end"]["timeZone"] = "America/Detroit"
    url = f"https://graph.microsoft.com/v1.0/users/{mailbox}/calendars/{cal_id}/events"
    ev = graph_json(tok, "POST", url, body)
    print(f"created:{ev.get('id','')[:40]}")


def cmd_append_fp(fp: str) -> None:
    fp = fp.strip()
    if not fp:
        return
    NOTIFIED.parent.mkdir(parents=True, exist_ok=True)
    existing = set()
    if NOTIFIED.exists():
        existing = {ln.strip() for ln in NOTIFIED.read_text().splitlines() if ln.strip()}
    if fp not in existing:
        with NOTIFIED.open("a") as f:
            f.write(fp + "\n")
    print("ok")


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    cmd = argv[1]
    try:
        if cmd == "create" and len(argv) >= 5:
            cmd_create(argv[2], argv[3], argv[4])
            return 0
        if cmd == "append_fp" and len(argv) >= 3:
            cmd_append_fp(argv[2])
            return 0
        if cmd == "list_fps":
            print(NOTIFIED.read_text() if NOTIFIED.exists() else "")
            return 0
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read()[:400].decode(), file=sys.stderr)
        return 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
