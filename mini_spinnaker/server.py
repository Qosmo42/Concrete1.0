"""Threaded local HTTP server for the Mini Spinnaker API and web console."""

from __future__ import annotations

import json
import logging
import mimetypes
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from .api import API
from .cloud import Cloud
from .config import (
    DEFAULT_DB,
    DEFAULT_HEALTH_DELAY,
    DEFAULT_HOST,
    DEFAULT_POLL_INTERVAL,
    DEFAULT_PORT,
    DEFAULT_WORKERS,
    LOOPBACK_HOSTS,
    MAX_REQUEST_BYTES,
)
from .db import Database
from .errors import ConfigError
from .executor import Executor
from .store import Store

logger = logging.getLogger(__name__)

WEB_DIR = Path(__file__).resolve().parent / "web"


class MiniHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, server_address, api: API, web_dir: Path) -> None:
        self.api = api
        self.web_dir = Path(web_dir).resolve()
        super().__init__(server_address, _Handler)


class _Handler(BaseHTTPRequestHandler):
    server_version = "MiniSpinnaker/0.1"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003
        logger.debug("%s - %s", self.address_string(), fmt % args)

    def _send_bytes(
        self, status: int, data: bytes, content_type: str, *, extra: dict[str, str] | None = None
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _send_json(self, status: int, payload: dict[str, Any], *, close: bool = False) -> None:
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        extra = {"Connection": "close"} if close else None
        self._send_bytes(status, data, "application/json; charset=utf-8", extra=extra)

    def _dispatch(self, method: str) -> None:
        parsed = urlsplit(self.path)
        is_api = parsed.path == "/api" or parsed.path.startswith("/api/")
        if is_api:
            body = b""
            length_header = self.headers.get("Content-Length")
            if length_header is not None:
                try:
                    length = int(length_header)
                except ValueError:
                    self._send_json(
                        400,
                        {
                            "error": {
                                "code": "BAD_REQUEST",
                                "message": "invalid Content-Length header",
                                "details": {"contentLength": length_header},
                            }
                        },
                        close=True,
                    )
                    return
                if length < 0:
                    self._send_json(
                        400,
                        {
                            "error": {
                                "code": "BAD_REQUEST",
                                "message": "negative Content-Length",
                                "details": None,
                            }
                        },
                        close=True,
                    )
                    return
                if length > MAX_REQUEST_BYTES:
                    self._send_json(
                        413,
                        {
                            "error": {
                                "code": "PAYLOAD_TOO_LARGE",
                                "message": f"request body exceeds {MAX_REQUEST_BYTES} bytes",
                                "details": None,
                            }
                        },
                        close=True,
                    )
                    return
                if length:
                    body = self.rfile.read(length)
            status, payload = self.server.api.handle(method, self.path, body)
            self._send_json(status, payload)
            return
        if method != "GET":
            self._send_json(
                404,
                {
                    "error": {
                        "code": "NOT_FOUND",
                        "message": "static resources are read-only",
                        "details": None,
                    }
                },
            )
            return
        self._serve_static(parsed.path)

    def _serve_static(self, raw_path: str) -> None:
        path = unquote(raw_path)
        if path in ("", "/"):
            rel = "index.html"
        else:
            rel = path.lstrip("/")
        if "\x00" in rel or "\\" in rel:
            self._send_bytes(404, b"Not found\n", "text/plain; charset=utf-8")
            return
        parts = [part for part in rel.split("/") if part not in ("", ".")]
        if not parts or any(part == ".." for part in parts):
            self._send_bytes(404, b"Not found\n", "text/plain; charset=utf-8")
            return
        web_dir = self.server.web_dir
        candidate = (web_dir / "/".join(parts)).resolve()
        try:
            candidate.relative_to(web_dir)
        except ValueError:
            self._send_bytes(404, b"Not found\n", "text/plain; charset=utf-8")
            return
        if not candidate.is_file():
            self._send_bytes(404, b"Not found\n", "text/plain; charset=utf-8")
            return
        ctype = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self._send_bytes(200, candidate.read_bytes(), ctype)

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_PATCH(self) -> None:
        self._dispatch("PATCH")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def do_HEAD(self) -> None:
        self._dispatch("GET")


class MiniSpinnakerServer:
    """Owns the database, cloud, API, HTTP listener, and (optionally) executor."""

    def __init__(
        self,
        *,
        host: str = DEFAULT_HOST,
        port: int = DEFAULT_PORT,
        db_path: str | Path = DEFAULT_DB,
        health_delay: float = DEFAULT_HEALTH_DELAY,
        poll_interval: float = DEFAULT_POLL_INTERVAL,
        workers: int = DEFAULT_WORKERS,
        allow_non_loopback: bool = False,
        cloud: Cloud | None = None,
        executor=None,
        web_dir: str | Path = WEB_DIR,
    ) -> None:
        if host not in LOOPBACK_HOSTS and not allow_non_loopback:
            raise ConfigError(
                f"refusing to bind non-loopback host '{host}' without allow_non_loopback=True;"
                " this single-user service has no authentication"
            )
        self.db = Database(db_path)
        self.store = Store(self.db)
        self.cloud = cloud or Cloud(
            self.store, health_delay=health_delay, poll_interval=poll_interval
        )
        self.executor = (
            executor
            if executor is not None
            else Executor(self.store, self.cloud, workers=workers)
        )
        self.api = API(self.store, self.cloud, self.executor)
        self.httpd = MiniHTTPServer((host, port), self.api, Path(web_dir))
        self.host, self.port = self.httpd.server_address[0], int(self.httpd.server_address[1])
        self._thread: threading.Thread | None = None
        self._executor_started = False
        self._closed = False
        self._close_lock = threading.Lock()

    @property
    def base_url(self) -> str:
        return f"http://{self.host}:{self.port}"

    def _ensure_executor_started(self) -> None:
        if (
            not self._executor_started
            and self.executor is not None
            and hasattr(self.executor, "start")
        ):
            self.executor.start()
            self._executor_started = True

    def start_background(self) -> "MiniSpinnakerServer":
        self._ensure_executor_started()
        if self._thread is None:
            self._thread = threading.Thread(
                target=self.httpd.serve_forever,
                kwargs={"poll_interval": 0.05},
                daemon=True,
                name="mini-spinnaker-http",
            )
            self._thread.start()
        return self

    def serve_forever(self) -> None:
        self._ensure_executor_started()
        self.httpd.serve_forever(poll_interval=0.1)

    def shutdown(self) -> None:
        with self._close_lock:
            if self._closed:
                return
            self._closed = True
            try:
                self.httpd.shutdown()
            except Exception:
                pass
            self.httpd.server_close()
            if self._thread is not None:
                self._thread.join(timeout=2.0)
            if self.executor is not None and hasattr(self.executor, "stop"):
                self.executor.stop()
            self.db.close()
