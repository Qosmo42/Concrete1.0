#!/usr/bin/env python3
"""Run one generated converter together with its target server, data source and checker.

Usage:
    python run_demo.py M2U-B            # 100 update rounds
    python run_demo.py U2S-B --rounds 200
    python run_demo.py M2U-B --suite DIR   # programs from DIR instead of the recorded versions

For the chosen task the script
  1. checks that the two generated programs in example_m2u_b/6_run/suite or example_u2s_b/6_run/suite
     are byte-identical to the versions listed in demo_inputs.json (skipped with --suite),
  2. checks that the task ports are free,
  3. calls runtime/.../continuous_run.py, which starts the source endpoint, the target server
     and the converter once, then changes source values every round and checks every target
     value against the expected result, in blocks of 50 rounds,
  4. prints the outcome, the update latency and the CPU and memory use of the converter.

With --suite DIR, DIR must hold converter.py and storage_server.py, for example the programs written
by ../4_llm/call_llm.py. They are run as they are and are not compared with the recorded versions,
so the result is not a result of the recorded programs.

All processes are started by continuous_run.py and stopped by it at the end; nothing else on
the machine is touched. Results are written to results/<task>_<time>/ next to this script.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import socket
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
FE = REPO / "runtime/metamodel/experiments/zinc_smelting_expanded_v2/formal_experiment"
RUNS = FE / "batches/pilot_20260921T082948Z/runs"
SUITES = {"M2U-B": REPO / "example_m2u_b/6_run/suite", "U2S-B": REPO / "example_u2s_b/6_run/suite"}
TASKS = ("M2U-B", "U2S-B")
PORTS = (15512, 14851, 14852, 10112)
BLOCK = 50


def sha_file(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def port_in_use(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def fmt(x, nd=3):
    if x is None:
        return "-"
    return f"{x:.{nd}f}" if isinstance(x, float) else str(x)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("task", choices=TASKS)
    ap.add_argument("--rounds", type=int, default=100, help="number of update rounds, a multiple of 50")
    ap.add_argument("--suite", help="folder with converter.py and storage_server.py to run instead of the recorded versions")
    ap.add_argument("--out", default=str(HERE / "results"))
    a = ap.parse_args()
    if a.rounds <= 0 or a.rounds % BLOCK:
        sys.exit(f"--rounds must be a positive multiple of {BLOCK}")
    if sys.version_info[:2] != (3, 9):
        print(f"note: tested with Python 3.9.23, running {sys.version.split()[0]}", flush=True)

    info = json.loads((HERE / "demo_inputs.json").read_text(encoding="utf-8"))["tasks"][a.task]
    roles = ("converter", "storage_server")
    if a.suite:
        suite = Path(a.suite).resolve()
        missing = [f"{r}.py" for r in roles if not (suite / f"{r}.py").is_file()]
        if missing:
            sys.exit(f"{suite} has no {', '.join(missing)}")
        what = f"programs from {suite}; not compared with the recorded version {info['version']}"
        print(f"note: --suite given; this run is not a run of the recorded version {info['version']}", flush=True)
    else:
        suite = SUITES[a.task]
        now_sha = {r: sha_file(suite / f"{r}.py") for r in roles}
        if now_sha != info["sha256"]:
            sys.exit(f"{suite.relative_to(REPO)} differs from the generated version listed in demo_inputs.json")
        what = f"recorded version {info['version']} of trial {info['run_id']}"
    busy = [p for p in PORTS if port_in_use(p)]
    if busy:
        sys.exit(f"ports in use: {busy}; free them and run again")

    out = Path(a.out).resolve() / f"{a.task}_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
    out.mkdir(parents=True, exist_ok=False)
    note = f"DEMO_{a.rounds}" + ("_SUITE_NOT_RECORDED_VERSION" if a.suite else "")
    cmd = [sys.executable, str(FE / "continuous_run.py"), "--task", a.task, "--suite", str(suite),
           "--from-run", str(RUNS / a.task / info["run_id"]), "--out", str(out),
           "--rounds", str(a.rounds), "--block", str(BLOCK), "--seed", info["seed"],
           "--note", note, "--label", f"DEMO_{a.task}"]
    print(f"running {a.task}: {a.rounds} rounds, {what}, results in {out}", flush=True)
    with open(out / "run.log", "w", encoding="utf-8") as fh:
        rc = subprocess.run(cmd, stdout=fh, stderr=subprocess.STDOUT).returncode
    rep_f = out / "continuous_report.json"
    if not rep_f.exists():
        sys.exit(f"no report written (exit {rc}); see {out / 'run.log'}")
    rep = json.loads(rep_f.read_text(encoding="utf-8"))
    s = rep["summary"]
    lat = s.get("latency_s") or {}
    conv = ((rep.get("resource") or {}).get("processes") or {}).get("converter") or {}
    cpu, rss = conv.get("cpu_percent") or {}, conv.get("rss_mb") or {}
    rows = [
        ("programs", what),
        ("outcome", rep.get("outcome")),
        ("rounds run", s.get("rounds_run")),
        ("rounds updated in time", s.get("within_limit")),
        ("rounds with a wrong value", s.get("mismatched")),
        ("rounds over the time limit", s.get("over_time")),
        ("update latency median / max (s)", f"{fmt(lat.get('median'))} / {fmt(lat.get('max'))}"),
        ("converter CPU mean / max (% of one core)", f"{fmt(cpu.get('mean'), 2)} / {fmt(cpu.get('max'), 2)}"),
        ("converter memory mean / max (MB)", f"{fmt(rss.get('mean'), 1)} / {fmt(rss.get('max'), 1)}"),
        ("passed", s.get("passed")),
    ]
    w = max(len(k) for k, _ in rows)
    print("\n".join(f"{k.ljust(w)}  {v}" for k, v in rows))
    return 0 if rep.get("outcome") == "completed" and s.get("passed") else 1


if __name__ == "__main__":
    sys.exit(main())
