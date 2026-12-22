#!/usr/bin/env python3
"""
shield_ui.py — Local defensive security audit dashboard for Launch Shield Pro.
Loopback-only (127.0.0.1:8844), zero external dependencies.
Copyright (c) 2026 Starlake (mrxmrx-gsheu3) — MIT License.
"""

from __future__ import annotations

import argparse
import http.server
import json
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import shield_audit  # noqa: E402

UI_FILE = ROOT / "ui" / "index.html"


class Handler(http.server.BaseHTTPRequestHandler):
    def _json(self, obj: object, code: int = 200) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length", "0"))
        return json.loads(self.rfile.read(n).decode("utf-8")) if n > 0 else {}

    def do_GET(self) -> None:
        p = urllib.parse.urlparse(self.path)
        if p.path in ("/", "/index.html"):
            html = UI_FILE.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            return
        if p.path == "/api/checklist":
            self._json([{"id": n, "en": en, "ar": ar} for n, en, ar in shield_audit.CHECKLIST_27])
            return
        self._json({"error": "Not found"}, 404)

    def do_POST(self) -> None:
        try:
            body = self._body()
            if self.path == "/api/scan":
                target = str(body.get("target", "")).strip()
                mode = body.get("mode", "static")
                rep = shield_audit.check_url_headers(target) if mode == "url" else shield_audit.scan_target(target)
                rep["txt_report"] = shield_audit.render_arabic_txt(rep)
                self._json(rep)
                return
        except Exception as exc:
            self._json({"error": str(exc)}, 400)
            return
        self._json({"error": "Not found"}, 404)

    def log_message(self, format: str, *args) -> None:
        return


def main() -> int:
    parser = argparse.ArgumentParser(description="Launch Shield Pro UI")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8844)
    args = parser.parse_args()
    server = http.server.ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Launch Shield Pro UI running at http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
