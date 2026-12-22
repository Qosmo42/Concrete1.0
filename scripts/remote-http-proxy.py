#!/usr/bin/env python3
"""Zero-dependency HTTP-aware Unix-socket proxy for remote OpenAI-compatible servers.

Used in 'remote' mode so UGOS infer_gateway_serv (talking llama.cpp HTTP over
/run/ugreen/llama-gw-socks/gw-*.sock) can offload inference to a LAN GPU host or
OpenAI-compatible backend (vLLM, llama.cpp, Ollama, or OpenAI-compatible router)
with zero local NAS RAM usage.
"""

from __future__ import annotations

import argparse
import dataclasses
import http.client
import json
import logging
import os
import signal
import socket
import socketserver
import ssl
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

LOG = logging.getLogger("remote-http-proxy")

DEFAULT_STRIP_FIELDS = (
    "id_slot",
    "cache_prompt",
    "slot_id",
    "n_predict",
    "mirostat",
    "mirostat_tau",
    "mirostat_eta",
    "tfs_z",
    "typical_p",
    "repeat_last_n",
    "penalize_nl",
    "dynatemp_range",
    "dynatemp_exponent",
    "grammar",
    "samplers",
    "n_keep",
    "ignore_eos",
    "logit_bias_from_file",
)

HOP_BY_HOP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "host",
        "content-length",
        "authorization",
    }
)


@dataclasses.dataclass(frozen=True)
class ProxyConfig:
    scheme: str
    host: str
    port: int
    base_path: str
    remote_model_id: str
    served_alias: str
    api_key: str
    strip_llamacpp_fields: bool
    verify_tls: bool
    timeout: float
    probe_timeout: float
    health_always_ok: bool
    context_length: int
    slots: int


def parse_remote_base_url(raw_url: str) -> tuple[str, str, int, str]:
    parsed = urllib.parse.urlsplit(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"Invalid --remote-base-url '{raw_url}': expected http(s)://host[:port]")
    scheme = parsed.scheme
    host = parsed.hostname
    port = parsed.port or (443 if scheme == "https" else 80)
    path = parsed.path.rstrip("/")
    if path == "/v1":
        path = ""
    elif path.endswith("/v1"):
        path = path[:-3]
    return scheme, host, port, path


def build_upstream_path(base_path: str, req_path: str) -> str:
    split = urllib.parse.urlsplit(req_path)
    rel = split.path or "/"
    if not rel.startswith("/"):
        rel = "/" + rel
    full = f"{base_path}{rel}" if base_path else rel
    if split.query:
        full = f"{full}?{split.query}"
    return full


def make_upstream_connection(cfg: ProxyConfig, timeout: float | None = None) -> http.client.HTTPConnection:
    effective_timeout = cfg.timeout if timeout is None else timeout
    if cfg.scheme == "https":
        if cfg.verify_tls:
            ctx = ssl.create_default_context()
        else:
            ctx = ssl._create_unverified_context()
        return http.client.HTTPSConnection(cfg.host, cfg.port, timeout=effective_timeout, context=ctx)
    return http.client.HTTPConnection(cfg.host, cfg.port, timeout=effective_timeout)


def transform_request_body(raw_body: bytes, cfg: ProxyConfig) -> bytes:
    if not raw_body:
        return raw_body
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return raw_body
    if not isinstance(payload, dict):
        return raw_body

    changed = False
    if cfg.remote_model_id:
        payload["model"] = cfg.remote_model_id
        changed = True
    if cfg.strip_llamacpp_fields:
        for key in DEFAULT_STRIP_FIELDS:
            if key in payload:
                del payload[key]
                changed = True
    if not changed:
        return raw_body
    return json.dumps(payload, separators=(",", ":")).encode("utf-8")


class ThreadingUnixStreamServer(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(
        self,
        server_address: str,
        handler_cls: type[BaseHTTPRequestHandler],
        cfg: ProxyConfig,
    ) -> None:
        self.cfg = cfg
        self._active_sockets: set[socket.socket] = set()
        self._lock = threading.Lock()
        super().__init__(server_address, handler_cls)

    def get_request(self) -> tuple[socket.socket, Any]:
        conn, addr = super().get_request()
        with self._lock:
            self._active_sockets.add(conn)
        return conn, addr

    def close_request(self, request: socket.socket) -> None:
        with self._lock:
            self._active_sockets.discard(request)
        super().close_request(request)

    def close_active_sockets(self) -> None:
        with self._lock:
            sockets = list(self._active_sockets)
        for sock in sockets:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            try:
                sock.close()
            except OSError:
                pass


class RemoteProxyHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: ThreadingUnixStreamServer

    def address_string(self) -> str:
        return "unix-client"

    def log_message(self, format: str, *args: object) -> None:
        LOG.info("%s - " + format, self.address_string(), *args)

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self.wfile.flush()

    def _read_request_body(self) -> bytes:
        content_length = self.headers.get("Content-Length")
        if content_length is not None:
            length = int(content_length)
            return self.rfile.read(length) if length > 0 else b""

        if "chunked" in self.headers.get("Transfer-Encoding", "").lower():
            chunks: list[bytes] = []
            while True:
                line = self.rfile.readline()
                if not line:
                    break
                size_str = line.split(b";", 1)[0].strip()
                chunk_size = int(size_str, 16)
                if chunk_size == 0:
                    while True:
                        trailer = self.rfile.readline()
                        if not trailer or trailer in (b"\r\n", b"\n"):
                            break
                    break
                chunks.append(self.rfile.read(chunk_size))
                self.rfile.read(2)
            return b"".join(chunks)

        return b""

    def _upstream_probe(self, path: str) -> tuple[int, bytes] | None:
        cfg = self.server.cfg
        conn = make_upstream_connection(cfg, timeout=cfg.probe_timeout)
        try:
            headers: dict[str, str] = {}
            if cfg.api_key:
                headers["Authorization"] = f"Bearer {cfg.api_key}"
            conn.request("GET", build_upstream_path(cfg.base_path, path), headers=headers)
            resp = conn.getresponse()
            body = resp.read()
            return resp.status, body
        except OSError as exc:
            LOG.warning("Upstream probe %s failed: %s", path, exc)
            return None
        finally:
            conn.close()

    def _handle_health(self) -> None:
        if self.server.cfg.health_always_ok:
            self._send_json(200, {"status": "ok"})
            return
        probe = self._upstream_probe("/health")
        if probe is not None and 200 <= probe[0] < 300:
            self._send_json(200, {"status": "ok"})
            return
        if probe is not None and probe[0] in (404, 405, 501):
            models_probe = self._upstream_probe("/v1/models")
            if models_probe is not None and 200 <= models_probe[0] < 300:
                self._send_json(200, {"status": "ok"})
                return
        self._send_json(503, {"status": "error"})

    def _handle_models(self) -> None:
        cfg = self.server.cfg
        self._send_json(
            200,
            {
                "object": "list",
                "data": [
                    {
                        "id": cfg.served_alias,
                        "object": "model",
                        "created": int(time.time()),
                        "owned_by": "remote-proxy",
                        "num_ctx": cfg.context_length,
                        "context_length": cfg.context_length,
                        "capabilities": ["completion", "vision"],
                    }
                ],
            },
        )

    def _handle_props(self) -> None:
        cfg = self.server.cfg
        probe = self._upstream_probe("/props")
        if probe is not None and 200 <= probe[0] < 300:
            try:
                parsed = json.loads(probe[1].decode("utf-8"))
                self._send_json(probe[0], parsed)
                return
            except (UnicodeDecodeError, json.JSONDecodeError):
                pass
        self._send_json(
            200,
            {
                "default_generation_settings": {"n_ctx": cfg.context_length},
                "total_slots": cfg.slots,
                "model_alias": cfg.served_alias,
            },
        )

    def _handle_slots(self) -> None:
        cfg = self.server.cfg
        probe = self._upstream_probe("/slots")
        if probe is not None and 200 <= probe[0] < 300:
            try:
                parsed = json.loads(probe[1].decode("utf-8"))
                self._send_json(probe[0], parsed)
                return
            except (UnicodeDecodeError, json.JSONDecodeError):
                pass
        self._send_json(
            200,
            [{"id": idx, "is_processing": False, "n_ctx": cfg.context_length} for idx in range(cfg.slots)],
        )

    def _forward_request(self, method: str) -> None:
        cfg = self.server.cfg
        raw_body = self._read_request_body()
        body = transform_request_body(raw_body, cfg) if method in ("POST", "PUT", "PATCH") else raw_body

        fwd_headers: dict[str, str] = {}
        for name, val in self.headers.items():
            if name.lower() in HOP_BY_HOP_HEADERS:
                continue
            fwd_headers[name] = val
        if body or method in ("POST", "PUT", "PATCH"):
            fwd_headers["Content-Length"] = str(len(body))
        if cfg.api_key:
            fwd_headers["Authorization"] = f"Bearer {cfg.api_key}"

        upstream_path = build_upstream_path(cfg.base_path, self.path)
        conn = make_upstream_connection(cfg)
        try:
            conn.request(method, upstream_path, body=body if body else None, headers=fwd_headers)
            resp = conn.getresponse()
        except OSError as exc:
            LOG.warning("Upstream %s %s failed: %s", method, upstream_path, exc)
            conn.close()
            self._send_json(502, {"error": {"message": f"Upstream request failed: {exc}", "type": "proxy_error"}})
            return

        try:
            resp_headers = list(resp.getheaders())
            content_type = resp.getheader("Content-Type", "").lower()
            content_length = resp.getheader("Content-Length")
            is_sse = "text/event-stream" in content_type
            stream_close = is_sse or content_length is None

            self.send_response(resp.status, resp.reason)
            for name, val in resp_headers:
                lname = name.lower()
                if lname in ("connection", "keep-alive", "transfer-encoding", "proxy-connection"):
                    continue
                if stream_close and lname == "content-length":
                    continue
                self.send_header(name, val)

            if stream_close:
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()

            while True:
                chunk = resp.read1(4096) if hasattr(resp, "read1") else resp.read(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            conn.close()

    def do_GET(self) -> None:  # noqa: N802
        path_only = urllib.parse.urlsplit(self.path).path
        if path_only == "/health":
            self._handle_health()
        elif path_only == "/v1/models":
            self._handle_models()
        elif path_only == "/props":
            self._handle_props()
        elif path_only == "/slots":
            self._handle_slots()
        else:
            self._forward_request("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._forward_request("POST")

    def do_PUT(self) -> None:  # noqa: N802
        self._forward_request("PUT")

    def do_DELETE(self) -> None:  # noqa: N802
        self._forward_request("DELETE")


def run_proxy(socket_path: Path, socket_mode: int, cfg: ProxyConfig) -> None:
    socket_path.parent.mkdir(parents=True, exist_ok=True)
    if socket_path.exists() or socket_path.is_socket():
        socket_path.unlink()

    server = ThreadingUnixStreamServer(str(socket_path), RemoteProxyHandler, cfg)
    os.chmod(socket_path, socket_mode)
    LOG.info(
        "Listening on %s -> %s://%s:%d%s (alias=%s, remote_model=%s)",
        socket_path,
        cfg.scheme,
        cfg.host,
        cfg.port,
        cfg.base_path or "",
        cfg.served_alias,
        cfg.remote_model_id or "<passthrough>",
    )

    stop_event = threading.Event()

    def on_signal(_signum: int, _frame: Any) -> None:
        stop_event.set()

    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)

    server_thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.25}, daemon=True)
    server_thread.start()
    try:
        while not stop_event.is_set() and server_thread.is_alive():
            stop_event.wait(timeout=0.5)
    finally:
        LOG.info("Shutting down remote proxy on %s", socket_path)
        server.shutdown()
        server.close_active_sockets()
        server.server_close()
        server_thread.join(timeout=2.0)
        try:
            if socket_path.exists() or socket_path.is_socket():
                socket_path.unlink()
        except OSError:
            pass


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="HTTP-aware Unix domain socket proxy for remote LLM endpoints")
    parser.add_argument("--unix-socket", required=True, type=Path, help="Path to listen Unix socket")
    parser.add_argument("--socket-mode", default="0660", help="Octal permissions for created Unix socket (default: 0660)")
    parser.add_argument("--remote-base-url", required=True, help="Remote server URL (e.g. http://gpu-host.local:8000)")
    parser.add_argument("--remote-model-id", default="", help="Optional model ID rewrite for remote server")
    parser.add_argument(
        "--served-alias",
        default="Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF",
        help="Model ID exposed to UGOS on /v1/models",
    )
    parser.add_argument("--api-key", default="", help="Optional Bearer token (prefer REMOTE_API_KEY env var)")
    parser.add_argument(
        "--strip-llamacpp-fields",
        dest="strip_llamacpp_fields",
        action="store_true",
        default=True,
        help="Strip llama.cpp-only JSON keys before forwarding (default: enabled)",
    )
    parser.add_argument(
        "--no-strip-llamacpp-fields",
        dest="strip_llamacpp_fields",
        action="store_false",
        help="Preserve all JSON request keys (use when remote is another llama-server)",
    )
    parser.add_argument("--verify-tls", dest="verify_tls", action="store_true", default=True)
    parser.add_argument("--no-verify-tls", dest="verify_tls", action="store_false")
    parser.add_argument("--timeout", type=float, default=300.0, help="Upstream request socket timeout in seconds")
    parser.add_argument("--probe-timeout", type=float, default=5.0, help="Upstream probe timeout for /health, /props, /slots (default: 5s)")
    parser.add_argument(
        "--health-always-ok",
        action="store_true",
        default=False,
        help="Always return HTTP 200 on GET /health without probing upstream (useful for strict cloud OpenAI endpoints)",
    )
    parser.add_argument("--context-length", type=int, default=65536, help="Context length reported on /v1/models & /props")
    parser.add_argument("--slots", type=int, default=7, help="Slot count reported on /props & /slots stubs")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    args = parse_args(argv)
    scheme, host, port, base_path = parse_remote_base_url(args.remote_base_url)
    api_key = args.api_key or os.environ.get("REMOTE_API_KEY", "")
    cfg = ProxyConfig(
        scheme=scheme,
        host=host,
        port=port,
        base_path=base_path,
        remote_model_id=args.remote_model_id,
        served_alias=args.served_alias,
        api_key=api_key,
        strip_llamacpp_fields=args.strip_llamacpp_fields,
        verify_tls=args.verify_tls,
        timeout=args.timeout,
        probe_timeout=args.probe_timeout,
        health_always_ok=args.health_always_ok,
        context_length=args.context_length,
        slots=args.slots,
    )
    mode = int(args.socket_mode, 8)
    try:
        run_proxy(args.unix_socket, mode, cfg)
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
