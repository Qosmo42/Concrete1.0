# -*- coding: utf-8 -*-
"""阶段四：极简 HTTP 服务（标准库实现，单进程）。

路由：
  GET  /health   → 200 存活检查（含模型版本，供探针判断"已就绪"而非只"已启动"）
  GET  /model    → 200 模型卡（版本、工件哈希、门限、dev 指标、已知限制）
  POST /triage   → 200 分诊结果 / 400 JSON 错误 / 422 校验失败 / 413 请求过大
  其它           → 404 或 405

请求体上限 1 MB（叙述上限 20,000 字符，1 MB 足够且能挡住误传附件）。
每个请求写一行 JSONL 到 logs/service.jsonl；写日志失败不影响响应，
只把错误计进 exc_info，避免日志故障导致服务不可用。
"""
from __future__ import annotations

import json
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, Optional, Tuple

from . import config
from .service import InputError, TriageService

MAX_BODY = 1 << 20          # 1 MB
LOG_PATH = config.LOGS / "service.jsonl"


def ensure_log_dir() -> Path:
    config.LOGS.mkdir(parents=True, exist_ok=True)
    return LOG_PATH


def _log(record: Dict) -> None:
    try:
        p = ensure_log_dir()
        with open(p, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    except OSError:
        traceback.print_exc()


def handle(service: TriageService, method: str, path: str,
           body: bytes = b"", content_type: str = "application/json") -> Tuple[int, Dict]:
    """纯函数式处理入口：与 socket 无关，便于集成测试直接调用。"""
    t0 = time.perf_counter()
    route = path.split("?")[0].rstrip("/") or "/"
    if route == "/health":
        if method != "GET":
            return 405, {"error": {"code": "E_METHOD", "message": "只支持 GET"}}
        return 200, {"status": "ok", "model_version": service.manifest["version"],
                     "uptime_s": round(time.time() - START_TS, 1)}
    if route == "/model":
        if method != "GET":
            return 405, {"error": {"code": "E_METHOD", "message": "只支持 GET"}}
        return 200, service.model_card()
    if route != "/triage":
        return 404, {"error": {"code": "E_NOT_FOUND", "message": f"未知路径 {route}"}}
    if method != "POST":
        return 405, {"error": {"code": "E_METHOD", "message": "只支持 POST"}}

    if len(body) > MAX_BODY:
        return 413, {"error": {"code": "E_TOO_LARGE",
                               "message": f"请求体 {len(body)} 字节，上限 {MAX_BODY}"}}
    if "application/json" not in (content_type or "").lower():
        return 415, {"error": {"code": "E_CONTENT_TYPE",
                               "message": "Content-Type 必须为 application/json"}}
    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        return 400, {"error": {"code": "E_JSON", "message": f"JSON 解析失败：{exc}"}}

    try:
        out = service.triage(payload)
    except InputError as exc:
        _log({"ts": time.time(), "path": route, "status": exc.status,
              "error_code": exc.code, "field": exc.field,
              "latency_ms": round((time.perf_counter() - t0) * 1000, 2)})
        return exc.status, {"error": exc.as_dict()}
    except Exception as exc:                      # 兜底：绝不让堆栈出到对外响应
        traceback.print_exc()
        _log({"ts": time.time(), "path": route, "status": 500,
              "error_code": "E_INTERNAL", "message": str(exc)})
        return 500, {"error": {"code": "E_INTERNAL", "message": "服务内部错误，已记录日志"}}

    _log({"ts": time.time(), "path": route, "status": 200,
          "request_id": out["request_id"], "route": out["route"],
          "status_class": out["status"], "label": out["label"],
          "confidence": out["confidence"], "chars": out["text_stats"]["chars"],
          "latency_ms": out["latency_ms"]})
    return 200, out


START_TS = time.time()


def make_handler(service: TriageService):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "ComplaintTriage/1.0"

        def _read_body(self) -> bytes:
            n = int(self.headers.get("Content-Length") or 0)
            return self.rfile.read(n) if n > 0 else b""

        def _send(self, status: int, payload: Dict) -> None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):                                   # noqa: N802
            status, payload = handle(service, "GET", self.path)
            self._send(status, payload)

        def do_POST(self):                                  # noqa: N802
            status, payload = handle(service, "POST", self.path,
                                     self._read_body(),
                                     self.headers.get("Content-Type", ""))
            self._send(status, payload)

        def log_message(self, fmt: str, *args) -> None:     # 静音默认 stderr 日志
            pass

    return Handler


def serve(host: str = "127.0.0.1", port: int = 8080,
          service: Optional[TriageService] = None) -> None:
    svc = service or TriageService()
    httpd = ThreadingHTTPServer((host, port), make_handler(svc))
    print(f"[serve] http://{host}:{port}  model={svc.manifest['version']}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[serve] 收到中断，正在关闭")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    serve()
