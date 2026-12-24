"""Measures Deciplain's startup time, memory use and responsiveness on this computer. Report only; nothing is sent.

    python tools/perf_measure.py [--python PY [--isolated]] [--app DIR] [--port 8765] [--requests 300] [--report F]

With a fresh, temporary state folder it measures:
  - doctor: how long the diagnostics take;
  - cold start: launcher --no-browser until the server's identity is verified (first start of a new installation);
  - warm start: the same after a stop (the state folder already exists);
  - memory: resident memory of the server process after start, after the request load, and its peak (where the
    system reports one);
  - responsiveness: latency of the interface page, a static asset and the identity endpoint, one request at a time
    and with 8 concurrent clients;
  - stop: launcher --stop until the server is gone.
Uses no network beyond 127.0.0.1, no key and no model. The state folder is deleted afterwards.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import platform
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parent.parent


def _env() -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON") or k == "PYTHONUSERBASE"}
    env.update(LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1", LUNA_SOL_SUPPRESS_DESKTOP_DIALOG="1",
               PYTHONDONTWRITEBYTECODE="1")
    return env


def _run(cmd, cwd, timeout=240):
    t = time.perf_counter()
    p = subprocess.run(cmd, cwd=cwd, env=_env(), capture_output=True, text=True, encoding="utf-8", errors="replace",
                       timeout=timeout, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout, p.stderr, time.perf_counter() - t


def _json_tail(text: str) -> dict:
    start = text.find("{")
    try:
        return json.loads(text[start:]) if start >= 0 else {}
    except ValueError:
        return {}


def rss_bytes(pid: int) -> dict:
    """Resident and peak memory of a process, in bytes, as the system reports them."""
    if sys.platform.startswith("linux"):
        out = {}
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith(("VmRSS:", "VmHWM:")):
                out["rss" if line.startswith("VmRSS") else "peak"] = int(line.split()[1]) * 1024
        return out
    if sys.platform == "darwin":
        txt = subprocess.run(["ps", "-o", "rss=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()
        return {"rss": int(txt) * 1024} if txt else {}
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        class PMC(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
                (n, ctypes.c_size_t) for n in ("PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                                               "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage",
                                               "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage")]
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.OpenProcess.restype = wintypes.HANDLE
        h = k32.OpenProcess(0x1000 | 0x0010, False, pid)  # query limited information, VM read
        if not h:
            return {}
        try:
            pmc = PMC()
            pmc.cb = ctypes.sizeof(pmc)
            if ctypes.WinDLL("psapi").GetProcessMemoryInfo(h, ctypes.byref(pmc), pmc.cb):
                return {"rss": pmc.WorkingSetSize, "peak": pmc.PeakWorkingSetSize}
        finally:
            k32.CloseHandle(h)
    return {}


def _latencies(url: str, n: int, workers: int) -> dict:
    def one(_i):
        t = time.perf_counter()
        with urllib.request.urlopen(url, timeout=30) as r:
            r.read()
            code = r.status
        return (time.perf_counter() - t) * 1000, code

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        res = list(pool.map(one, range(n)))
    ms = sorted(r[0] for r in res)
    return {"requests": n, "concurrency": workers, "errors": sum(1 for r in res if r[1] >= 400),
            "p50_ms": round(statistics.median(ms), 2), "p95_ms": round(ms[int(0.95 * (len(ms) - 1))], 2),
            "max_ms": round(ms[-1], 2)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--python", default=sys.executable)
    ap.add_argument("--app", default=str(ROOT))
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--requests", type=int, default=300)
    ap.add_argument("--report", default="perf_report.json")
    ap.add_argument("--isolated", action="store_true", help="start Python with -I (a packaged runtime)")
    a = ap.parse_args(argv)
    py, app = str(Path(a.python).resolve()), str(Path(a.app).resolve())
    state = Path(tempfile.mkdtemp(prefix="dcp_perf_")) / "state"
    iso = ["-I"] if a.isolated else []
    launcher = [py, *iso, "-X", "utf8", "-m", "backend.orchestrator_launcher", "--state-root", str(state),
                "--port", str(a.port)]
    rep: dict = {"tool": "deciplain-perf", "platform": sys.platform, "machine": platform.machine(),
                 "os": platform.platform(terse=True), "python": platform.python_version(),
                 "cpus": os.cpu_count(), "measured": {}}
    m = rep["measured"]
    base = f"http://127.0.0.1:{a.port}"
    try:
        rc, out, err, secs = _run([py, *iso, "-X", "utf8", "-m", "backend.doctor", "--no-version-probe",
                                   "--state-root", str(state)], app)
        m["doctor_seconds"] = round(secs, 2)
        rc, out, err, secs = _run(launcher + ["--no-browser"], app)
        if rc != 0:
            raise RuntimeError(f"start failed ({rc}): {(out + err)[-1500:]}")
        m["cold_start_seconds"] = round(secs, 2)
        rc, out, err, _ = _run(launcher + ["--status"], app, timeout=60)
        st = _json_tail(out)
        pid = int((st.get("identity") or {}).get("pid") or (state / "server.pid").read_text().split()[0])
        time.sleep(1.0)
        m["memory_after_start"] = rss_bytes(pid)
        index = urllib.request.urlopen(base + "/", timeout=30).read().decode("utf-8", "replace")
        asset = re.search(r'src="(/assets/[^"]+\.js)"', index)
        targets = {"page": base + "/", "identity": base + "/api/orchestrator/server-identity"}
        if asset:
            targets["asset"] = base + asset.group(1)
        m["latency_sequential"] = {k: _latencies(u, a.requests // 3, 1) for k, u in targets.items()}
        m["latency_concurrent"] = {k: _latencies(u, a.requests, 8) for k, u in targets.items()}
        m["memory_after_load"] = rss_bytes(pid)
        rc, out, err, secs = _run(launcher + ["--stop"], app, timeout=60)
        m["stop_seconds"] = round(secs, 2)
        m["stopped"] = bool(_json_tail(out).get("stopped"))
        rc, out, err, secs = _run(launcher + ["--no-browser"], app)
        m["warm_start_seconds"] = round(secs, 2) if rc == 0 else None
        rep["passed"] = True
    except Exception as exc:
        rep["passed"] = False
        rep["error"] = f"{type(exc).__name__}: {exc}"[:3000]
    finally:
        _run(launcher + ["--stop"], app, timeout=60)
        shutil.rmtree(state.parent, ignore_errors=True)
    Path(a.report).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(json.dumps(rep, indent=2))
    return 0 if rep["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
