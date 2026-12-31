#!/usr/bin/env python3
"""Python API tests: ctypes bindings, Cython accelerator, error paths.

Run with:  PYTHONPATH=python python3 tests/python/test_api.py [fixture.so]

SPDX-License-Identifier: MIT
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "python"))

from binoryx import DecompileError, Decompiler, LibraryNotFound  # noqa: E402
from binoryx.bindings import NativeEngine, get_engine  # noqa: E402

PASS = FAIL = 0
CURRENT = ""


def test(name):
    global CURRENT
    CURRENT = name
    print("- %s" % name)


def check(cond, what):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        print("  FAIL [%s] %s" % (CURRENT, what))


def main():
    fixture = sys.argv[1] if len(sys.argv) > 1 else None
    if fixture is None:
        cand = os.path.join(ROOT, "build", "testrun", "01_arithmetic_x86_64_O0", "orig.so")
        fixture = cand if os.path.exists(cand) else None

    test("engine_constructs")
    engine = Decompiler()
    check(engine.version != "", "version is non-empty")
    check(engine.backend in ("CythonEngine", "NativeEngine"), "known backend: " + engine.backend)

    test("capabilities_matrix")
    caps = engine.capabilities()
    check(isinstance(caps, list) and len(caps) > 5, "capability rows present")
    check(any("aarch64" in row for row in caps), "aarch64 column present")

    test("option_validation")
    try:
        engine.set_option("bogus", "x")
        check(False, "unknown option rejected")
    except ValueError:
        check(True, "unknown option rejected")

    test("missing_input_raises")
    try:
        engine.decompile("/nonexistent/file.so")
        check(False, "FileNotFoundError raised")
    except FileNotFoundError:
        check(True, "FileNotFoundError raised")

    test("ctypes_backend_matches_cython")
    lib = os.environ.get("BINORYX_LIBRARY", os.path.join(ROOT, "build", "libbinoryx.so"))
    ctypes_engine = NativeEngine(lib)
    check(ctypes_engine.version == engine.version, "same version through both backends")
    if fixture:
        raw = ctypes_engine.decompile(fixture)      # dict from the ctypes layer
        res = engine.decompile(fixture)             # DecompileResult from the facade
        check(raw["ok"] == res.ok, "same ok flag")
        check(raw["functions_total"] == res.stats.functions_total, "same function count")
        check(raw["c_source"] == res.source, "byte-identical output")
        check(bool(raw["c_source"]), "ctypes backend produced source")

    if fixture:
        test("decompile_result_shape")
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "out.c")
            res = engine.decompile(fixture, out)
            check(res.ok, "decompile ok")
            check(os.path.exists(out), "output file written")
            check(open(out).read() == res.source, "file matches returned source")
            check("#include <stdint.h>" in res.source, "includes stdint.h")
            check(len(res.functions) > 0, "functions reported")
            check(all(f.signature for f in res.functions), "every function has a signature")
            check(res.stats.functions_total == len(res.functions), "stats agree with report")
            check(0.0 <= res.confidence <= 1.0, "confidence in range")
            check(res.arch in ("x86-64", "aarch64"), "architecture reported")

        test("json_report_is_valid")
        raw = engine._engine.decompile(fixture)["report"]
        check(isinstance(raw, dict) and "functions" in raw, "report decodes")
        json.dumps(raw)

        test("jobs_option_is_deterministic")
        one = Decompiler(jobs=1).decompile(fixture).source
        four = Decompiler(jobs=4).decompile(fixture).source
        check(one == four, "parallel and serial output identical")

    print("\n%d passed, %d failed" % (PASS, FAIL))
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
