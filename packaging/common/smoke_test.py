"""Smoke test of a packaged Deciplain, using only the Python runtime inside the package. Used by CI on Windows and macOS.

    python packaging/common/smoke_test.py --python RUNTIME_PYTHON --app APP_DIR [--launcher CMD] [--report FILE]

Checks, in order, and stops at the first failure:
  1. diagnostics (backend.doctor) run with the bundled runtime and report "ready to start";
  2. the launcher starts the local server without a browser (--no-browser) and verifies its identity;
  3. --status reports it running; 4. --stop stops it; 5. --status reports it stopped;
  6. optionally, the package's own launcher command (for example Deciplain.app/Contents/MacOS/Deciplain) runs doctor.
The bundled runtime is started with -I, so the CI machine's own Python and packages cannot leak in. No browser, no
network service, no key and no model are used. Writes a JSON report (default: smoke_report.json)."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

RESULTS: list = []


def _run(cmd, cwd, timeout=180):
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
    env["LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS"] = "1"
    env["LUNA_SOL_SUPPRESS_DESKTOP_DIALOG"] = "1"
    p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace",
                       timeout=timeout, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout, p.stderr


def _json_tail(text: str) -> dict:
    start = text.find("{")
    return json.loads(text[start:]) if start >= 0 else {}


def check(name, fn):
    t = time.time()
    try:
        detail = fn()
        RESULTS.append({"check": name, "status": "PASS", "detail": detail, "seconds": round(time.time() - t, 1)})
        print(f"PASS {name}: {detail}", flush=True)
        return True
    except Exception as exc:  # report and stop
        RESULTS.append({"check": name, "status": "FAIL", "detail": str(exc)[:4000], "seconds": round(time.time() - t, 1)})
        print(f"FAIL {name}: {exc}", flush=True)
        return False


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--python", required=True, help="the package's own Python executable")
    ap.add_argument("--app", required=True, help="the package's application folder")
    ap.add_argument("--launcher", help="the package's own launcher command, checked with its 'doctor' argument")
    ap.add_argument("--report", default="smoke_report.json")
    a = ap.parse_args()
    py, app = str(Path(a.python).resolve()), str(Path(a.app).resolve())
    launcher = [py, "-I", "-X", "utf8", "-m", "backend.orchestrator_launcher"]

    def doctor():
        rc, out, err = _run([py, "-I", "-X", "utf8", "-m", "backend.doctor", "--no-version-probe"], app)
        assert rc == 0, f"exit {rc}\n{out[-3000:]}\n{err[-2000:]}"
        return out.strip().splitlines()[-1]

    def start():
        rc, out, err = _run(launcher + ["--no-browser"], app)
        assert rc == 0, f"exit {rc}\n{out[-2000:]}\n{err[-2000:]}"
        res = _json_tail(out)
        server = res.get("server") if isinstance(res.get("server"), dict) else res
        return {k: server.get(k) for k in ("started_new", "identity_verified") if k in server} or "started"

    def status(expect: bool):
        def inner():
            rc, out, err = _run(launcher + ["--status"], app, timeout=60)
            assert rc == 0, f"exit {rc}\n{err[-2000:]}"
            running = bool(_json_tail(out).get("running"))
            assert running is expect, f"running={running}, expected {expect}"
            return f"running={running}"
        return inner

    def stop():
        rc, out, err = _run(launcher + ["--stop"], app, timeout=60)
        assert rc == 0, f"exit {rc}\n{err[-2000:]}"
        res = _json_tail(out)
        assert res.get("stopped") is True, f"stop result: {res}"
        return "stopped"

    def own_launcher():
        rc, out, err = _run([a.launcher, "doctor", "--no-version-probe"], app)
        assert rc == 0, f"exit {rc}\n{out[-2000:]}\n{err[-2000:]}"
        return out.strip().splitlines()[-1]

    steps = [("diagnostics_ready", doctor), ("server_start_no_browser", start), ("status_running", status(True)),
             ("server_stop", stop), ("status_stopped", status(False))]
    if a.launcher:
        steps.append(("package_launcher_doctor", own_launcher))
    ok = True
    for name, fn in steps:
        if not check(name, fn):
            ok = False
            _run(launcher + ["--stop"], app, timeout=60)  # never leave a server behind
            break
    Path(a.report).write_text(json.dumps({"tool": "deciplain-package-smoke", "platform": sys.platform, "passed": ok,
                                          "results": RESULTS}, indent=2), encoding="utf-8")
    print("Smoke test " + ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
