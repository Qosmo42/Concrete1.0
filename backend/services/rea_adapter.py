"""Optional REA integration layer.

Research notes (verified December 2026 against the upstream repositories):

* REA — https://github.com/morluto/rea (MIT) — "Reverse Engineer Anything".
  An MCP server + CLI (``npx -y rea-agents@latest ...``) that lets an agent
  inspect native binaries, JavaScript/Electron apps, .NET assemblies, websites,
  Android apps, firmware and *recorded runtime and network activity*. Analysis
  runs locally and requires tools such as Hopper, Ghidra, IDA or Kuna for native
  targets. It is not bundled here and its interfaces are not assumed: APIXTRACT
  only exports a standard HAR 1.2 evidence bundle (recorded network activity)
  that REA-style tooling can read, and it never invokes REA automatically.

* Reverse API Engineer — https://github.com/kalil0321/reverse-api-engineer (MIT)
  — captures website traffic to a HAR file (manually, via a browser agent, or
  through Playwright/Chrome MCP) and then has a configured model write an API
  client from that HAR. APIXTRACT is complementary: import the HAR that RAE
  produced to explore it without a model, or export a HAR bundle here and feed
  it back to ``reverse-api-engineer engineer``. No model SDK or API key is
  required by APIXTRACT itself.

Both projects are MIT licensed; this module shares no code with either of them.
"""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import datetime, timezone
from http import HTTPStatus
from pathlib import Path
from typing import Any

from backend import __version__
from backend.core import config
from backend.core.security import MASK

REA_REPO = "https://github.com/morluto/rea"
RAE_REPO = "https://github.com/kalil0321/reverse-api-engineer"


def rea_status() -> dict:
    """Report whether an optional REA command is available; never executes it."""
    configured = os.environ.get("APIXTRACT_REA_COMMAND", "").strip()
    command = configured or "rea"
    path = shutil.which(command) if command else None
    return {
        "available": bool(path),
        "command": command,
        "command_path": path or "",
        "configured_by_env": bool(configured),
        "rea_repo": REA_REPO,
        "rae_repo": RAE_REPO,
        "notes": (
            "APIXTRACT does not run REA or Reverse API Engineer. It exports a HAR 1.2 evidence bundle "
            "(masked headers) that recorded-network-activity tooling can consume, and it imports HAR "
            "captures that those tools produce."
        ),
    }


def _phrase(status: Any) -> str:
    try:
        return HTTPStatus(int(status)).phrase
    except (ValueError, TypeError):
        return ""


def build_har(endpoints: list[dict]) -> dict:
    """Convert endpoint details into a HAR 1.2 document (secrets already masked)."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    entries: list[dict] = []
    for endpoint in endpoints:
        method = str(endpoint.get("method", "GET")).upper()
        req_headers = [
            {"name": str(item.get("key", "")), "value": str(item.get("value", ""))}
            for item in endpoint.get("headers") or []
            if item.get("key")
        ]
        query = [
            {"name": str(item.get("key", "")), "value": str(item.get("value", ""))}
            for item in endpoint.get("query") or []
            if item.get("key")
        ]
        body = str(endpoint.get("body") or "")
        content_type = next(
            (item["value"] for item in req_headers if item["name"].lower() == "content-type"), ""
        )
        request: dict[str, Any] = {
            "method": method,
            "url": str(endpoint.get("url", "")),
            "httpVersion": "HTTP/1.1",
            "cookies": [],
            "headers": req_headers,
            "queryString": query,
            "headersSize": -1,
            "bodySize": len(body.encode("utf-8")),
        }
        if body:
            request["postData"] = {"mimeType": content_type or "text/plain", "text": body}
        resp_headers = [
            {"name": str(item.get("key", "")), "value": str(item.get("value", ""))}
            for item in endpoint.get("response_headers") or []
            if item.get("key")
        ]
        resp_body = str(endpoint.get("response_body") or "")
        resp_ct = str(endpoint.get("response_content_type") or "")
        if not resp_ct:
            resp_ct = next(
                (item["value"] for item in resp_headers if item["name"].lower() == "content-type"), ""
            )
        response: dict[str, Any] = {
            "status": int(endpoint["status_code"]) if endpoint.get("status_code") is not None else 0,
            "statusText": _phrase(endpoint.get("status_code")),
            "httpVersion": "HTTP/1.1",
            "cookies": [],
            "headers": resp_headers,
            "content": {
                "size": len(resp_body.encode("utf-8")),
                "mimeType": resp_ct or "application/octet-stream",
                "text": resp_body,
            },
            "redirectURL": "",
            "headersSize": -1,
            "bodySize": len(resp_body.encode("utf-8")),
        }
        entries.append(
            {
                "startedDateTime": endpoint.get("created_at") or now,
                "time": 0,
                "request": request,
                "response": response,
                "cache": {},
                "timings": {"send": 0, "wait": 0, "receive": 0},
                "comment": f"MYRIAD APIXTRACT endpoint #{endpoint.get('id')} ({endpoint.get('host')})",
            }
        )
    return {
        "log": {
            "version": "1.2",
            "creator": {"name": config.APP_NAME, "version": __version__},
            "entries": entries,
        }
    }


def export_bundle(
    endpoints: list[dict], *, host: str | None = None, endpoint_ids: list[int] | None = None
) -> dict:
    """Write a HAR evidence bundle into the workspace exports folder."""
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    suffix = re.sub(r"[^A-Za-z0-9.-]+", "-", host or "").strip("-")
    folder_name = f"{timestamp}-{suffix}" if suffix else timestamp
    base = config.exports_dir() / "rea"
    folder = (base / folder_name).resolve()
    if base.resolve() not in folder.parents and folder != base.resolve():
        raise ValueError("Invalid export folder.")
    folder.mkdir(parents=True, exist_ok=True)

    har = build_har(endpoints)
    har_path = folder / "evidence.har"
    har_path.write_text(json.dumps(har, indent=2, ensure_ascii=False), encoding="utf-8")

    manifest = {
        "generator": f"{config.APP_NAME} {__version__}",
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "entries": len(endpoints),
        "filter": {"host": host or None, "endpoint_ids": endpoint_ids or None},
        "secrets": "Request headers, query parameters and auth were masked before storage; the bundle contains no usable credentials.",
        "endpoints": [
            {
                "id": ep.get("id"),
                "method": ep.get("method"),
                "host": ep.get("host"),
                "path": ep.get("path"),
                "status_code": ep.get("status_code"),
            }
            for ep in endpoints
        ],
        "usage": {
            "rea": "Point REA-compatible network-activity analysis at evidence.har (see " + REA_REPO + ").",
            "reverse_api_engineer": "Re-run generation on this capture with reverse-api-engineer's 'engineer' mode (see " + RAE_REPO + ").",
        },
    }
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    readme = (
        f"# APIXTRACT evidence bundle\n\n"
        f"- Entries: {len(endpoints)}\n"
        f"- HAR: `evidence.har` (HAR 1.2, secrets masked)\n"
        f"- Manifest: `manifest.json`\n\n"
        f"This folder is plain data. APIXTRACT never executes anything from it.\n"
    )
    (folder / "README.md").write_text(readme, encoding="utf-8")

    relative = folder.relative_to(config.data_dir().resolve()).as_posix()
    return {
        "directory": relative,
        "files": [f"{relative}/evidence.har", f"{relative}/manifest.json", f"{relative}/README.md"],
        "entries": len(endpoints),
        "har": har,
        "manifest": manifest,
    }
