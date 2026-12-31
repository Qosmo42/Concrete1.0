#!/usr/bin/env python3
"""Benchmark the engine over a corpus of binaries.

Measures wall time, throughput and peak RSS per input, and records the
reconstruction coverage reported by the engine. Results are appended to
benchmarks/results/ as JSON so runs stay comparable.

SPDX-License-Identifier: MIT
"""

import argparse
import json
import os
import resource
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))


def peak_rss_kb():
    return resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--corpus", default=os.path.join(ROOT, "benchmarks", "datasets"))
    ap.add_argument("--out", default=os.path.join(ROOT, "benchmarks", "results", "bench.json"))
    ap.add_argument("--jobs", default="1")
    args = ap.parse_args()

    files = []
    for base, _dirs, names in os.walk(args.corpus):
        for n in sorted(names):
            if n.endswith((".so", ".o", "")):
                p = os.path.join(base, n)
                if os.path.getsize(p) > 0:
                    files.append(p)
    if not files:
        print("no corpus files found in %s" % args.corpus)
        return 1

    rows = []
    for f in files:
        size = os.path.getsize(f)
        t0 = time.time()
        r = subprocess.run([args.engine, "-i", f, "--json", "--jobs", args.jobs],
                           capture_output=True, text=True)
        dt = (time.time() - t0) * 1000.0
        if r.returncode != 0:
            rows.append({"file": os.path.basename(f), "ok": False, "stderr": r.stderr[:200]})
            continue
        try:
            data = json.loads(r.stdout)
        except ValueError:
            rows.append({"file": os.path.basename(f), "ok": False, "stderr": "bad json"})
            continue
        st = data["stats"]
        rows.append({
            "file": os.path.basename(f),
            "ok": True,
            "bytes": size,
            "wall_ms": round(dt, 2),
            "engine_ms": st["elapsed_ms"],
            "functions": st["functions_total"],
            "complete": st["functions_complete"],
            "instructions": st["instructions_total"],
            "coverage": round(st["coverage"], 4),
            "bytes_per_ms": round(size / max(dt, 0.001), 1),
        })

    peak = peak_rss_kb()
    summary = {
        "engine": args.engine,
        "jobs": args.jobs,
        "inputs": len(rows),
        "total_bytes": sum(r.get("bytes", 0) for r in rows),
        "total_instructions": sum(r.get("instructions", 0) for r in rows),
        "mean_coverage": round(
            sum(r.get("coverage", 0) for r in rows) / max(1, len(rows)), 4),
        "peak_child_rss_kb": peak,
        "rows": rows,
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    json.dump(summary, open(args.out, "w"), indent=2)

    print("inputs: %d, bytes: %d, instrs: %d" %
          (summary["inputs"], summary["total_bytes"], summary["total_instructions"]))
    print("mean coverage: %.1f%%, peak child RSS: %d KiB" %
          (summary["mean_coverage"] * 100, peak))
    for r in rows[:10]:
        if r.get("ok"):
            print("  %-32s %7d B  %6.2f ms  %6.1f B/ms  cov %.0f%%" %
                  (r["file"], r["bytes"], r["wall_ms"], r["bytes_per_ms"],
                   r["coverage"] * 100))
    return 0


if __name__ == "__main__":
    sys.exit(main())
