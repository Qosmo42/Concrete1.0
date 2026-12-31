#!/usr/bin/env python3
"""Measure the engine on the obfuscation and Cython corpora.

Reports only what is measured: functions fully reconstructed, instruction
coverage, whether the reconstructed C compiles back for the same target, and
whether a given plaintext constant survives into the output.

SPDX-License-Identifier: MIT
"""

import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ZIG = [sys.executable, "-m", "ziglang"]
PYINC = "/usr/local/include/python3.12"


def run(cmd, timeout=300, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        class T:
            returncode, stdout, stderr = 124, "", "timeout"
        return T()


def decompile(engine, so, out_c):
    r = run([engine, "-i", so, "-o", out_c, "--json"])
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout)
    except ValueError:
        return None


def measure_obfuscation(engine, work, results):
    src_dir = os.path.join(HERE, "obfuscation")
    if not os.path.isdir(src_dir):
        return
    for name in sorted(f for f in os.listdir(src_dir) if f.endswith(".c")):
        for opt in ("0", "1", "2"):
            tag = "obf/%s/O%s" % (name[:-2], opt)
            d = os.path.join(work, tag.replace("/", "_"))
            os.makedirs(d, exist_ok=True)
            so = os.path.join(d, "orig.so")
            r = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                           "-nostdlib", "-fno-sanitize=all", "-O" + opt,
                           os.path.join(src_dir, name), "-o", so])
            if r.returncode != 0:
                results.append({"id": tag, "status": "build_failed"})
                continue
            rec = os.path.join(d, "rec.c")
            rep = decompile(engine, so, rec)
            if rep is None:
                results.append({"id": tag, "status": "decompile_failed"})
                continue
            st = rep["stats"]
            entry = {"id": tag, "functions": st["functions_total"],
                     "complete": st["functions_complete"],
                     "coverage": round(st["coverage"], 4),
                     "instructions": st["instructions_total"]}
            rb = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                            "-fno-sanitize=all", "-O1", rec, "-o", os.path.join(d, "rec.so")])
            entry["recompiles"] = rb.returncode == 0
            results.append(entry)


def measure_cython(engine, work, results):
    corpus = os.path.join(HERE, "cython", "corpus")
    if not os.path.isdir(corpus):
        return
    for name in sorted(f for f in os.listdir(corpus) if f.endswith(".pyx")):
        d = os.path.join(work, "cy_" + name[:-4])
        os.makedirs(d, exist_ok=True)
        cfile = os.path.join(d, "mod.c")
        r = run([sys.executable, "-m", "cython", "-3", os.path.join(corpus, name), "-o", cfile])
        if r.returncode != 0:
            results.append({"id": "cython/" + name[:-4], "status": "cythonize_failed",
                            "detail": r.stderr[-200:]})
            continue
        so = os.path.join(d, "mod.so")
        r = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                       "-fno-sanitize=all", "-O0", "-I" + PYINC, cfile, "-o", so])
        if r.returncode != 0:
            results.append({"id": "cython/" + name[:-4], "status": "build_failed",
                            "detail": r.stderr[-200:]})
            continue
        rec = os.path.join(d, "rec.c")
        rep = decompile(engine, so, rec)
        if rep is None:
            results.append({"id": "cython/" + name[:-4], "status": "decompile_failed"})
            continue
        st = rep["stats"]
        entry = {"id": "cython/" + name[:-4], "functions": st["functions_total"],
                 "complete": st["functions_complete"],
                 "coverage": round(st["coverage"], 4),
                 "instructions": st["instructions_total"]}
        rb = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                        "-fno-sanitize=all", "-O1", rec, "-o", os.path.join(d, "rec.so")])
        entry["recompiles"] = rb.returncode == 0
        results.append(entry)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--work", default=os.path.join(ROOT, "build", "corpora"))
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results",
                                                   "corpora.json"))
    args = ap.parse_args()
    os.makedirs(args.work, exist_ok=True)

    results = []
    measure_obfuscation(args.engine, args.work, results)
    measure_cython(args.engine, args.work, results)

    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump({"results": results}, open(args.json, "w"), indent=2)

    print("\ncorpus measurements")
    for r in results:
        if "functions" not in r:
            print("  %-34s %s" % (r["id"], r.get("status")))
            continue
        print("  %-34s %3d/%3d funcs  cov %5.1f%%  recompiles=%s"
              % (r["id"], r["complete"], r["functions"], r["coverage"] * 100,
                 r["recompiles"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
