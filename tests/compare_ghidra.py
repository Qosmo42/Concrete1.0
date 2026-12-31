#!/usr/bin/env python3
"""Measured comparison: BINORYX vs Ghidra (and Kuna) via REA, same binaries.

Builds the Cython fixture binaries (plain and XOR+AES-obfuscated, x86_64 and
aarch64-linux-android, exactly as tests/cython/*.py build them), then runs
each tool on the identical files and records, per tool and binary:

  * functions discovered / decompiled;
  * instruction coverage where the tool reports it (BINORYX stats.coverage;
    for Ghidra/Kuna the decompiled-function byte share of .text is reported
    instead and labelled as such -- the two numbers are not the same metric);
  * whether the output compiles standalone for the same target (zig cc);
  * wall time;
  * for the obfuscated binaries, whether the XOR key/plaintext and the AES
    key/plaintext appear in the output.

Ghidra and Kuna are driven through the REA CLI itself (`rea decompile-all
--provider ghidra|kuna`), not their backends directly.  REA_GHIDRA_NATIVEAOT_JAR
must be unset for ordinary native analysis (REA says so itself when it is set).

    python3 tests/compare_ghidra.py [--engine build/binoryx] [--work DIR]
                                    [--tools binoryx,ghidra,kuna]
                                    [--json benchmarks/results/compare_ghidra.json]

The table is printed even when BINORYX loses a row.  That is the point.

SPDX-License-Identifier: MIT
"""

import argparse
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ZIG = [sys.executable, "-m", "ziglang"]
AES_KEY = [43, 126, 21, 22, 40, 174, 210, 166, 171, 247, 21, 136, 9, 207, 79, 60]
XOR_PLAINTEXT = "BINORYX: obfuscated Cython module"
AES_PLAINTEXT = "BINORYX AES payload recovered"


def run(cmd, timeout=900, env=None):
    t0 = time.time()
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
        return r, time.time() - t0
    except subprocess.TimeoutExpired:
        class T:
            returncode, stdout, stderr = 124, "", "timeout"
        return T(), time.time() - t0
    except FileNotFoundError:
        class T:
            returncode, stdout, stderr = 127, "", "not found: " + cmd[0]
        return T(), time.time() - t0


def pyinc():
    import sysconfig
    for cand in (sysconfig.get_paths().get("include"),
                 os.path.join(sys.prefix, "include",
                              "python%d.%d" % (sys.version_info[0], sys.version_info[1])),
                 "/usr/local/include/python3.12"):
        if cand and os.path.isfile(os.path.join(cand, "Python.h")):
            return cand
    raise SystemExit("Python.h not found")


def build_binaries(work):
    """Plain + obfuscated Cython .so for x86_64 (-O2 plain / -O0 obf, as the
    cython scripts build them) and aarch64-linux-android (preprocess trick)."""
    spec = importlib.util.spec_from_file_location(
        "obf", os.path.join(HERE, "cython", "obfuscation_pipeline.py"))
    obf = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obf)

    mod_c = os.path.join(work, "mod.c")
    r, _ = run([sys.executable, "-m", "cython", "-3",
                os.path.join(HERE, "cython", "mod.pyx"), "-o", mod_c])
    if r.returncode != 0:
        raise SystemExit("cython failed: " + r.stderr[-400:])
    obf_c = os.path.join(work, "mod_obf.c")
    open(obf_c, "w").write(obf.obfuscate(open(mod_c).read())[0])

    inc = pyinc()
    bins = {}
    for label, cfile, opt in (("plain", mod_c, "-O2"), ("obf", obf_c, "-O0")):
        so = os.path.join(work, "%s_x86_64.so" % label)
        r, _ = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                          "-fno-sanitize=all", opt, "-I" + inc, cfile, "-o", so])
        if r.returncode != 0:
            raise SystemExit("x86_64 build failed: " + r.stderr[-400:])
        bins[label + "_x86_64"] = (so, "x86_64-linux-gnu")

        pp = os.path.join(work, "%s.i" % label)
        r, _ = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", "-I" + inc,
                          cfile, "-o", pp])
        if r.returncode != 0:
            raise SystemExit("preprocess failed: " + r.stderr[-400:])
        src = open(pp, encoding="utf-8", errors="replace").read()
        open(pp, "w").write(src.replace("__float128", "long double"))
        obj = os.path.join(work, "%s_arm.o" % label)
        r, _ = run(ZIG + ["cc", "-target", "aarch64-linux-android", "-nostdlib",
                          "-fPIC", "-fno-sanitize=all", opt, "-c", pp, "-o", obj])
        if r.returncode != 0:
            raise SystemExit("aarch64 build failed: " + r.stderr[-400:])
        so = os.path.join(work, "%s_arm64.so" % label)
        r, _ = run(ZIG + ["cc", "-target", "aarch64-linux-android", "-shared",
                          "-nostdlib", "-fPIC", obj, "-o", so])
        if r.returncode != 0:
            raise SystemExit("aarch64 link failed: " + r.stderr[-400:])
        bins[label + "_arm64"] = (so, "aarch64-linux-android")
    return bins


def text_size(so):
    r, _ = run(["size", "-A", so], timeout=60)
    for line in r.stdout.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0] == ".text":
            return int(parts[1])
    return None


def defined_text_symbols(so):
    r, _ = run(["nm", "--defined-only", so], timeout=60)
    return sum(1 for line in r.stdout.splitlines()
               if len(line.split()) == 3 and line.split()[1] in ("T", "t"))


def compiles_standalone(cfile, target, work, tag):
    out = os.path.join(work, "standalone_%s.so" % tag)
    if target.startswith("aarch64"):
        pp = cfile + ".i"
        r, _ = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", cfile, "-o", pp],
                   timeout=300)
        if r.returncode != 0:
            return False, r.stderr[-300:]
        obj = cfile + ".o"
        r, _ = run(ZIG + ["cc", "-target", target, "-nostdlib", "-fPIC",
                          "-fno-sanitize=all", "-O1", "-c", pp, "-o", obj], timeout=300)
        if r.returncode != 0:
            return False, r.stderr[-300:]
        r, _ = run(ZIG + ["cc", "-target", target, "-shared", "-nostdlib", "-fPIC",
                          obj, "-o", out], timeout=300)
        return r.returncode == 0, r.stderr[-300:]
    r, _ = run(ZIG + ["cc", "-target", target, "-shared", "-fPIC",
                      "-fno-sanitize=all", "-O1", cfile, "-o", out], timeout=300)
    return r.returncode == 0, r.stderr[-300:]


def pwntools_probe(so):
    """ELF facts from pwntools (checksec fields + symbol/function counts).

    pwntools' ELF parser is ELF-only: on a PE image it raises ELFError
    ("Magic number does not match"), measured on a PE32 DLL, so PE
    coverage here is recorded as unavailable rather than guessed.
    Returns None when pwntools is not importable in this interpreter.
    """
    try:
        from pwn import ELF, context
    except Exception:
        return None
    context.log_level = "error"
    try:
        e = ELF(so, checksec=False)
    except Exception as ex:
        return {"ok": False, "error": "%s: %s" % (type(ex).__name__, ex)}
    return {
        "ok": True,
        "arch": e.arch,
        "bits": e.bits,
        "symbols": len(e.symbols),
        "functions": len(e.functions),
        "nx": bool(e.nx),
        "pie": bool(e.pie),
        "canary": bool(e.canary),
        "relro": str(e.relro),
    }


def recovery_flags(text):
    cands = [[int(x) for x in re.findall(r"\d+", body)]
             for body in re.findall(r"aes_key_[0-9a-f]+\[\d+\] = \{([^}]*)\}", text)]
    return {
        "xor_plaintext": XOR_PLAINTEXT in text,
        "xor_key_0x5a": bool(re.search(r"XOR 0x5a", text, re.I)),
        "aes_candidates": len(cands),
        "aes_key_exact": AES_KEY in cands,
        "aes_plaintext": AES_PLAINTEXT in text,
    }


def run_binoryx(engine, so, target, work, tag):
    rec = os.path.join(work, "rec_%s.c" % tag)
    r, wall = run([engine, "-i", so, "-o", rec, "--json"], timeout=600)
    entry = {"tool": "binoryx", "wall_s": round(wall, 2), "ok": r.returncode == 0}
    if r.returncode != 0:
        entry["error"] = r.stderr[-300:]
        return entry
    stats = json.loads(r.stdout)["stats"]
    entry["functions"] = stats["functions_total"]
    entry["decompiled"] = stats["functions_complete"]
    entry["coverage"] = round(stats["coverage"], 4)
    entry["coverage_kind"] = "instructions lifted / instructions total"
    text = open(rec, encoding="utf-8", errors="replace").read()
    entry.update(recovery_flags(text))
    ok, err = compiles_standalone(rec, target, work, tag)
    entry["standalone_compiles"] = ok
    if not ok:
        entry["compile_error_tail"] = err
    return entry


def run_rea(provider, so, target, work, tag):
    """Ghidra/Kuna through the REA CLI itself."""
    outdir = os.path.join(work, "%s_%s" % (provider, tag))
    env = dict(os.environ)
    env.pop("REA_GHIDRA_NATIVEAOT_JAR", None)  # REA: omit for ordinary analysis
    r, wall = run(["rea", "decompile-all", so, "--provider", provider,
                   "--output", outdir, "--json"], timeout=1800, env=env)
    entry = {"tool": provider, "wall_s": round(wall, 2), "ok": r.returncode == 0}
    if r.returncode != 0:
        entry["error"] = (r.stdout + r.stderr)[-500:]
        return entry
    try:
        manifest = json.loads(r.stdout)
    except json.JSONDecodeError:
        manifest = {}
    nr = manifest.get("normalized_result", {})
    counts = nr.get("counts", {})
    entry["functions"] = counts.get("selected")
    entry["decompiled"] = counts.get("written")
    entry["external"] = counts.get("external")
    entry["failed"] = counts.get("failed")
    # Coverage proxy from the index: bytes inside written function bodies
    # over .text size.  Labelled, because it is not instruction coverage.
    index_path = nr.get("index_path") or os.path.join(outdir, "decompile-index.json")
    covered = 0
    if os.path.isfile(index_path):
        idx = json.load(open(index_path))
        for fn in idx.get("functions", []):
            if fn.get("status") != "written":
                continue
            for rng in (fn.get("body") or {}).get("ranges", []):
                try:
                    covered += int(rng["end"], 16) - int(rng["start"], 16) + 1
                except (KeyError, ValueError):
                    pass
    ts = text_size(so)
    if ts and covered:
        entry["coverage"] = round(min(covered, ts) / ts, 4)
        entry["coverage_kind"] = "written function-body bytes / .text bytes"
        entry["covered_bytes"] = covered
    files = []
    fdir = os.path.join(outdir, "functions")
    if os.path.isdir(fdir):
        files = [os.path.join(fdir, n) for n in sorted(os.listdir(fdir))
                 if os.path.isfile(os.path.join(fdir, n))]
    entry["decompiled_files"] = len(files)
    text = ""
    for path in files:
        text += open(path, encoding="utf-8", errors="replace").read() + "\n"
    entry.update(recovery_flags(text))
    # Standalone compile of the concatenated pseudocode: expected to fail for
    # Ghidra/Kuna (undefined types/helpers), measured rather than assumed.
    cat = os.path.join(work, "cat_%s.c" % tag)
    open(cat, "w").write(text)
    ok, err = compiles_standalone(cat, target, work, tag)
    entry["standalone_compiles"] = ok
    if not ok:
        entry["compile_error_tail"] = err
    return entry


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--work", default=None, help="keep binaries/outputs here")
    ap.add_argument("--tools", default="binoryx,ghidra,kuna")
    ap.add_argument("--binaries", default="plain_x86_64,plain_arm64,obf_x86_64,obf_arm64")
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results",
                                                   "compare_ghidra.json"))
    args = ap.parse_args()

    work = args.work or tempfile.mkdtemp(prefix="compare_ghidra_")
    os.makedirs(work, exist_ok=True)
    bins = build_binaries(work)
    report = {"binaries": {}, "results": []}
    for label in args.binaries.split(","):
        so, target = bins[label]
        report["binaries"][label] = {
            "path": so, "target": target, "size": os.path.getsize(so),
            "text_size": text_size(so),
            "defined_text_symbols": defined_text_symbols(so),
            "pwntools": pwntools_probe(so),
        }
        for tool in args.tools.split(","):
            tag = "%s_%s" % (tool, label)
            print("running %s on %s ..." % (tool, label), flush=True)
            if tool == "binoryx":
                entry = run_binoryx(args.engine, so, target, work, tag)
            else:
                entry = run_rea(tool, so, target, work, tag)
            entry["binary"] = label
            report["results"].append(entry)
            print("  ->", json.dumps({k: v for k, v in entry.items()
                                      if k != "compile_error_tail"}),
                  flush=True)

    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump(report, open(args.json, "w"), indent=2)

    print("\n| binary | tool | functions | decompiled | coverage | standalone | wall s |")
    print("|---|---|---|---|---|---|---|")
    for e in report["results"]:
        cov = e.get("coverage")
        print("| %s | %s | %s | %s | %s | %s | %s |" % (
            e["binary"], e["tool"], e.get("functions", "-"),
            e.get("decompiled", e.get("decompiled_files", "-")),
            ("%.1f%%" % (cov * 100)) if cov is not None else "-",
            e.get("standalone_compiles", "-"), e.get("wall_s", "-")))
    print("\nwork dir:", work)
    return 0


if __name__ == "__main__":
    sys.exit(main())
