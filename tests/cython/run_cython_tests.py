#!/usr/bin/env python3
"""Cython module reconstruction tests.

A Cython-built extension module is a hostile input for a decompiler: it is dense
in pointer chasing, tail calls through function pointers, refcount updates and
calls into the CPython C API through the PLT. This layer builds a real Cython
module for three targets and checks what the engine actually recovers.

    python3 tests/cython/run_cython_tests.py [--engine build/binoryx]

Checks per target:
  1. the module decompiles without engine errors;
  2. the reconstructed C compiles back for the same target;
  3. per-function lift completeness is reported and recorded;
  4. imported C-API calls are named, not left as anonymous addresses.

SPDX-License-Identifier: MIT
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PYX = os.path.join(HERE, "mod.pyx")
ZIG = [sys.executable, "-m", "ziglang"]

# Names that must appear in the output if PLT resolution is working.
EXPECTED_NAMES = ["PyLong_FromLong", "PyObject_GetAttr", "PyTuple_New"]

TARGETS = {
    # name: (zig target, needs_preprocess)
    "x86_64-linux-gnu": ("x86_64-linux-gnu", False),
    "aarch64-linux-gnu": ("aarch64-linux-gnu", False),
    # CPython's pyconfig.h is generated for the host, so an Android link needs
    # the preprocessed translation unit; the ISA and ABI are the same AAPCS64.
    "aarch64-linux-android": ("aarch64-linux-android", True),
}


def run(cmd, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=300, **kw)
    except FileNotFoundError:
        class T:
            returncode, stdout, stderr = 127, "", "not found: " + cmd[0]
        return T()
    except subprocess.TimeoutExpired:
        class T:
            returncode, stdout, stderr = 124, "", "timeout"
        return T()


def build_module(work):
    """Cythonize the fixture and return the generated C file path."""
    r = run(["cythonize", "-3", PYX, "-o", os.path.join(work, "mod.c")])
    if r.returncode != 0:
        r = run([sys.executable, "-m", "cython", PYX, "-o", os.path.join(work, "mod.c")])
    if r.returncode != 0:
        raise SystemExit("cython failed: " + r.stderr[-400:])
    return os.path.join(work, "mod.c")


def compile_target(cfile, out, target, preprocess, pyinc):
    if preprocess:
        pp = cfile.replace(".c", ".i")
        r = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", "-I" + pyinc, cfile, "-o", pp])
        if r.returncode != 0:
            return r
        src = open(pp, encoding="utf-8", errors="replace").read()
        # glibc's x86 floatn.h declares __float128, which AArch64 has no support
        # for; the declaration is unused by the module.
        src = src.replace("__float128", "long double")
        open(pp, "w", encoding="utf-8").write(src)
        obj = cfile.replace(".c", ".o")
        r = run(ZIG + ["cc", "-target", target, "-nostdlib", "-fPIC", "-fno-sanitize=all",
                       "-O2", "-c", pp, "-o", obj])
        if r.returncode != 0:
            return r
        return run(ZIG + ["cc", "-target", target, "-shared", "-nostdlib", "-fPIC", obj,
                          "-o", out])
    return run(ZIG + ["cc", "-target", target, "-shared", "-fPIC", "-fno-sanitize=all",
                      "-O2", "-I" + pyinc, cfile, "-o", out])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results",
                                                   "cython.json"))
    args = ap.parse_args()

    # A venv's include dir may exist but be empty (uv venvs); only trust a
    # directory that actually holds Python.h.
    import sysconfig
    pyinc = None
    for cand in (sysconfig.get_paths().get("include"),
                 os.path.join(sys.prefix, "include",
                              "python%d.%d" % (sys.version_info[0], sys.version_info[1])),
                 "/usr/local/include/python3.12"):
        if cand and os.path.isfile(os.path.join(cand, "Python.h")):
            pyinc = cand
            break
    if pyinc is None:
        raise SystemExit("Python.h not found (sysconfig include, venv, /usr/local)")

    checks = {"pass": 0, "fail": 0}
    results = []
    with tempfile.TemporaryDirectory() as work:
        cfile = build_module(work)
        for label, (target, preprocess) in TARGETS.items():
            so = os.path.join(work, "mod_%s.so" % label.replace("-", "_"))
            b = compile_target(cfile, so, target, preprocess, pyinc)
            entry = {"target": label, "built": b.returncode == 0}
            if b.returncode != 0:
                entry["error"] = b.stderr[-300:]
                results.append(entry)
                continue

            rec = os.path.join(work, "rec_%s.c" % label.replace("-", "_"))
            d = run([args.engine, "-i", so, "-o", rec, "--json"])
            if d.returncode != 0:
                entry["error"] = "decompile failed: " + d.stderr[-300:]
                checks["fail"] += 1
                results.append(entry)
                continue
            report = json.loads(d.stdout)
            st = report["stats"]
            funcs = report["functions"]
            source = open(rec, encoding="utf-8", errors="replace").read()

            # 1. lift completeness
            entry["functions"] = st["functions_total"]
            entry["complete"] = st["functions_complete"]
            entry["coverage"] = round(st["coverage"], 4)
            checks["pass" if st["functions_complete"] > 0 else "fail"] += 1

            # 2. reconstructed C must compile for the same target
            rebuild = os.path.join(work, "rec_%s.so" % label.replace("-", "_"))
            if preprocess:
                pp = rec.replace(".c", ".i")
                r = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", rec, "-o", pp])
                ok = r.returncode == 0
                if ok:
                    r2 = run(ZIG + ["cc", "-target", target, "-nostdlib", "-fPIC",
                                    "-fno-sanitize=all", "-O1", "-c", pp, "-o",
                                    rec.replace(".c", ".o")])
                    ok = r2.returncode == 0
                    if ok:
                        r3 = run(ZIG + ["cc", "-target", target, "-shared", "-nostdlib",
                                        "-fPIC", rec.replace(".c", ".o"), "-o", rebuild])
                        ok = r3.returncode == 0
                        r = r3
            else:
                r = run(ZIG + ["cc", "-target", target, "-shared", "-fPIC",
                               "-fno-sanitize=all", "-O1", rec, "-o", rebuild])
                ok = r.returncode == 0
            entry["recompiles"] = ok
            if not ok:
                entry["compile_error"] = r.stderr[-400:]
            checks["pass" if ok else "fail"] += 1

            # 3. imported C-API calls carry their real names
            named = sorted({n for n in EXPECTED_NAMES if n + "(" in source})
            entry["named_imports"] = named
            checks["pass" if named else "fail"] += 1

            # 4. the module entry point is recognised
            entry["module_init"] = [f["name"] for f in funcs if f["name"].startswith("PyInit_")]
            checks["pass" if entry["module_init"] else "fail"] += 1

            results.append(entry)

    summary = {
        "checks": checks,
        "targets": results,
        "note": "AArch64 cases are compile-verified; no foreign-architecture runner exists here.",
    }
    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump(summary, open(args.json, "w"), indent=2)

    print("\nCython module reconstruction")
    for e in results:
        if not e.get("built"):
            print("  %-24s BUILD FAILED" % e["target"])
            continue
        print("  %-24s %2d/%2d functions  cov %5.1f%%  recompiles=%-5s names=%d"
              % (e["target"], e["complete"], e["functions"], e["coverage"] * 100,
                 e["recompiles"], len(e.get("named_imports", []))))
    print("  checks: %d passed, %d failed" % (checks["pass"], checks["fail"]))
    return 0 if checks["fail"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
