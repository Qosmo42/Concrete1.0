"""Tiny HTTP side-car so the bot can run as a Render *Web Service* (free plan).

Render web services must listen on $PORT and answer health checks. Free services also go to sleep after ~15 minutes
without inbound HTTP traffic, which would stop long-polling, so a background thread pings the service's own public URL
every few minutes. Standard library only; the bot itself is untouched.
"""
from __future__ import annotations

import logging
import os
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

log = logging.getLogger(__name__)
STARTED = time.time()


class _Health(BaseHTTPRequestHandler):
    def _reply(self, body: bool) -> None:
        payload = f"FLAMES bot is running (up {int(time.time() - STARTED)}s)\n".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if body:
            self.wfile.write(payload)

    def do_GET(self) -> None:  # noqa: N802
        self._reply(True)

    def do_HEAD(self) -> None:  # noqa: N802
        self._reply(False)

    def log_message(self, *args) -> None:  # keep the logs clean
        pass


def start_health_server(port: int) -> None:
    server = ThreadingHTTPServer(("0.0.0.0", port), _Health)
    threading.Thread(target=server.serve_forever, name="health-server", daemon=True).start()
    log.info("Health endpoint listening on :%s", port)


def _ping_forever(url: str, every: int) -> None:
    while True:
        time.sleep(every)
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                r.read(64)
        except Exception as exc:  # never let the pinger die
            log.debug("keep-alive ping failed: %s", exc)


def start_keepalive(url: str, every: int = 600) -> None:
    threading.Thread(target=_ping_forever, args=(url, every), name="keep-alive", daemon=True).start()
    log.info("Keep-alive pinging %s every %ss", url, every)


def start_from_env() -> None:
    """Start the health server when a PORT is provided (Render sets it) and the keep-alive when a public URL is known."""
    port = os.getenv("PORT", "").strip()
    if not port.isdigit():
        return
    start_health_server(int(port))
    url = (os.getenv("KEEPALIVE_URL") or os.getenv("RENDER_EXTERNAL_URL") or "").strip()
    if url and os.getenv("KEEPALIVE", "1").strip().lower() not in {"0", "false", "no", "off"}:
        try:
            every = max(60, int(os.getenv("KEEPALIVE_SECONDS", "600")))
        except ValueError:
            every = 600
        start_keepalive(url, every)
