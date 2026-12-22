#!/usr/bin/env python3
"""Tiny speed-test app for Maxlayer. Stdlib only, no secrets.

Measures, from wherever it runs:
  - download throughput from Cloudflare's public speed endpoint
  - upload throughput to Cloudflare's public speed endpoint
  - HTTPS latency to api.telegram.org (no token, no session)

Endpoints:
  GET /            simple HTML page (button runs a test)
  GET /health      {"ok": true}
  GET /api/test    run a test, return JSON
      ?down_mb=10&up_mb=5   sizes in MiB (capped, see MAX_MB)
      ?cached=1             return last result if < 60s old (default behaviour)
"""
import json
import os
import threading
import time
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PORT = int(os.environ.get("PORT", "8080"))
MAX_MB = 25
DEFAULT_DOWN_MB = 10
DEFAULT_UP_MB = 5
CACHE_TTL_S = 60
TIMEOUT_S = 60
UA = "maxlayer-speedtest/1.0 (+stdlib urllib)"

DOWN_URL = "https://speed.cloudflare.com/__down?bytes={n}"
UP_URL = "https://speed.cloudflare.com/__up"
TELEGRAM_URL = "https://api.telegram.org/"
CLOUDFLARE_URL = "https://speed.cloudflare.com/"

_lock = threading.Lock()
_cache = {"at": 0.0, "result": None}


def _req(url, data=None, method=None):
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("User-Agent", UA)
    return r


def measure_download(nbytes):
    start = time.perf_counter()
    got = 0
    with urllib.request.urlopen(_req(DOWN_URL.format(n=nbytes)), timeout=TIMEOUT_S) as resp:
        first = None
        while True:
            chunk = resp.read(256 * 1024)
            if not chunk:
                break
            if first is None:
                first = time.perf_counter()
            got += len(chunk)
    end = time.perf_counter()
    elapsed = end - start
    return {
        "bytes": got,
        "seconds": round(elapsed, 3),
        "ttfb_ms": round(((first or end) - start) * 1000, 1),
        "mbps": round(got * 8 / elapsed / 1e6, 2) if elapsed else None,
        "mb_per_s": round(got / elapsed / 1e6, 2) if elapsed else None,
    }


def measure_upload(nbytes):
    payload = b"\0" * nbytes
    start = time.perf_counter()
    with urllib.request.urlopen(_req(UP_URL, data=payload, method="POST"), timeout=TIMEOUT_S) as resp:
        resp.read()
        status = resp.status
    elapsed = time.perf_counter() - start
    return {
        "bytes": nbytes,
        "seconds": round(elapsed, 3),
        "status": status,
        "mbps": round(nbytes * 8 / elapsed / 1e6, 2) if elapsed else None,
        "mb_per_s": round(nbytes / elapsed / 1e6, 2) if elapsed else None,
    }


def measure_latency(url, samples=5):
    times = []
    status = None
    for _ in range(samples):
        start = time.perf_counter()
        try:
            with urllib.request.urlopen(_req(url), timeout=15) as resp:
                resp.read(1024)
                status = resp.status
        except urllib.error.HTTPError as e:
            status = e.code  # any HTTP answer still proves reachability
            e.read(1024)
        times.append((time.perf_counter() - start) * 1000)
    times_sorted = sorted(times)
    return {
        "url": url,
        "status": status,
        "samples_ms": [round(t, 1) for t in times],
        "min_ms": round(times_sorted[0], 1),
        "median_ms": round(times_sorted[len(times) // 2], 1),
        "max_ms": round(times_sorted[-1], 1),
    }


def run_test(down_mb, up_mb):
    result = {
        "ran_at_unix": int(time.time()),
        "down_mb_requested": down_mb,
        "up_mb_requested": up_mb,
        "note": "Raw HTTPS throughput to Cloudflare + latency to api.telegram.org. "
                "Telegram MTProto upload speed can differ; compare order of magnitude.",
    }
    for key, fn in (
        ("latency_telegram", lambda: measure_latency(TELEGRAM_URL)),
        ("latency_cloudflare", lambda: measure_latency(CLOUDFLARE_URL)),
        ("download", lambda: measure_download(int(down_mb * 1024 * 1024))),
        ("upload", lambda: measure_upload(int(up_mb * 1024 * 1024))),
    ):
        try:
            result[key] = fn()
        except Exception as e:  # report, never crash the page
            result[key] = {"error": f"{type(e).__name__}: {e}"}
    return result


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Maxlayer speed test</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px}
button{font-size:16px;padding:10px 18px;cursor:pointer}pre{background:#111;color:#eee;
padding:16px;border-radius:8px;overflow:auto;min-height:120px}</style></head>
<body><h1>Speed test</h1>
<p>Download/upload vs Cloudflare, latency to api.telegram.org. No secrets involved.</p>
<button id="b">Run test</button> <span id="s"></span>
<pre id="out">not run yet</pre>
<script>
const b=document.getElementById('b'),s=document.getElementById('s'),o=document.getElementById('out');
b.onclick=async()=>{b.disabled=true;s.textContent='running, takes a few seconds...';
try{const r=await fetch('/api/test?fresh=1');o.textContent=JSON.stringify(await r.json(),null,2);
s.textContent='done';}catch(e){o.textContent=String(e);s.textContent='failed';}
b.disabled=false;};
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    server_version = "speedtest/1.0"

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

    def _send(self, code, body, ctype):
        data = body.encode() if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/":
            return self._send(200, PAGE, "text/html; charset=utf-8")
        if u.path == "/health":
            return self._send(200, json.dumps({"ok": True}), "application/json")
        if u.path == "/api/test":
            q = parse_qs(u.query)
            def mb(name, default):
                try:
                    return max(1, min(MAX_MB, float(q.get(name, [default])[0])))
                except ValueError:
                    return default
            down_mb, up_mb = mb("down_mb", DEFAULT_DOWN_MB), mb("up_mb", DEFAULT_UP_MB)
            fresh = q.get("fresh", ["0"])[0] == "1"
            with _lock:  # one test at a time; protects tiny plans
                now = time.time()
                if (not fresh and _cache["result"] is not None
                        and now - _cache["at"] < CACHE_TTL_S):
                    result = dict(_cache["result"], cached=True)
                else:
                    result = run_test(down_mb, up_mb)
                    _cache.update(at=time.time(), result=result)
            return self._send(200, json.dumps(result, indent=2), "application/json")
        return self._send(404, json.dumps({"error": "not found"}), "application/json")


if __name__ == "__main__":
    print(f"listening on 0.0.0.0:{PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
