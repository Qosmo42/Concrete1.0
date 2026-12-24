"""Update test: a running Deciplain is replaced by a newer copy, as when a user installs an update while it runs.

    python packaging/common/update_test.py --old-python PY --old-app DIR --new-python PY --new-app DIR [--report F]

Checks, in order, with a temporary state folder and port:
  1. the old copy starts its server;
  2. the new copy's launcher sees that the running server has older code, stops it and starts its own
     (restarted_stale), and the new server reports the new code fingerprint;
  3. launching the new copy again reuses that server (no needless restart);
  4. --stop stops it, and the state folder (the user's data) is still there.
No browser, no key, no model, no network beyond 127.0.0.1.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


ISOLATED = ["-I"]  # packaged runtimes; --source drops it to run from a source tree with the user's packages


def _run(py, app, args, timeout=240):
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON") or (not ISOLATED and k == "PYTHONUSERBASE")}
    env.update(LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1", LUNA_SOL_SUPPRESS_DESKTOP_DIALOG="1")
    p = subprocess.run([py, *ISOLATED, "-X", "utf8", "-m", "backend.orchestrator_launcher", *args], cwd=app, env=env,
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                       stdin=subprocess.DEVNULL)
    start = p.stdout.find("{")
    try:
        data = json.loads(p.stdout[start:]) if start >= 0 else {}
    except ValueError:
        data = {}
    return p.returncode, data, p.stdout[-2000:] + p.stderr[-2000:]


def _fingerprint(py, app):
    out = subprocess.run([py, *ISOLATED, "-c", "from backend.orchestrator_api import compute_backend_code_fingerprint as f;"
                          "print(f())"], cwd=app, capture_output=True, text=True, timeout=60)
    return out.stdout.strip()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    for k in ("old-python", "old-app", "new-python", "new-app"):
        ap.add_argument(f"--{k}", required=True)
    ap.add_argument("--port", default="8766")
    ap.add_argument("--report", default="update_report.json")
    ap.add_argument("--source", action="store_true", help="run from source trees (no -I)")
    a = ap.parse_args(argv)
    if a.source:
        ISOLATED.clear()
    state = Path(tempfile.mkdtemp(prefix="dcp_upd_")) / "state"
    common = ["--state-root", str(state), "--port", a.port]
    old, new = (a.old_python, a.old_app), (a.new_python, a.new_app)
    steps, ok = [], True

    def step(name, cond, detail):
        nonlocal ok
        steps.append({"check": name, "status": "PASS" if cond else "FAIL", "detail": detail})
        print(("PASS " if cond else "FAIL ") + name + ": " + json.dumps(detail)[:600], flush=True)
        ok = ok and bool(cond)
        return cond

    try:
        rc, d, log = _run(*old, common + ["--no-browser"])
        server = d.get("server", d) if isinstance(d.get("server", d), dict) else d
        if step("old_copy_starts", rc == 0, {"rc": rc, "started_new": server.get("started_new"), "log": "" if rc == 0 else log}):
            old_fp, new_fp = _fingerprint(*old), _fingerprint(*new)
            step("copies_differ", old_fp and new_fp and old_fp != new_fp, {"old": old_fp, "new": new_fp})
            rc, d, log = _run(*new, common + ["--no-browser"])
            server = d.get("server", d) if isinstance(d.get("server", d), dict) else d
            step("new_copy_replaces_the_old_server", rc == 0 and server.get("restarted_stale") is True,
                 {"rc": rc, "restarted_stale": server.get("restarted_stale"), "log": "" if rc == 0 else log})
            rc, d, _ = _run(*new, common + ["--status"], timeout=60)
            running_fp = (d.get("identity") or d).get("backend_code_fingerprint") if isinstance(d, dict) else None
            step("server_runs_the_new_code", d.get("running") is True and running_fp == new_fp,
                 {"running": d.get("running"), "fingerprint": running_fp})
            rc, d, _ = _run(*new, common + ["--no-browser"])
            server = d.get("server", d) if isinstance(d.get("server", d), dict) else d
            step("second_launch_reuses_it", rc == 0 and server.get("started_new") is False
                 and not server.get("restarted_stale"), {"started_new": server.get("started_new")})
            rc, d, _ = _run(*new, common + ["--stop"], timeout=60)
            step("stops", d.get("stopped") is True, {"stopped": d.get("stopped")})
            step("data_kept", state.is_dir() and any(state.iterdir()), {"state_entries": len(list(state.iterdir()))})
    finally:
        for copy in (new, old):
            _run(*copy, common + ["--stop"], timeout=60)
        shutil.rmtree(state.parent, ignore_errors=True)
    Path(a.report).write_text(json.dumps({"tool": "deciplain-update-test", "platform": sys.platform, "passed": ok,
                                          "results": steps}, indent=2), encoding="utf-8")
    print("Update test " + ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
