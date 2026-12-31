#!/usr/bin/env python3
"""Regression test: x86-64 FP varargs (SysV register save area).

A variadic function that reads doubles saves xmm0-7 into the register save
area at save_base+48+16k under the `test al,al` guard, and the caller sets
AL to the number of vector registers used.  Neither side was modelled: the
callee snapshot only the integer registers (so va_arg(double) selected an
integer slot or a raw load), and the call carried only the written integer
prefix before the xmm arguments (so they landed in the wrong parameter
slots).  The reconstructed sum returned 0.  The same fixture also covers
the FP return register: the epilogue reloads xmm0 after writing rax for
the stack canary, and the return must be xmm0, not the canary.

Run with the project venv python (needs ziglang):
  venv/bin/python tests/cython/x86_fp_varargs_test.py

SPDX-License-Identifier: MIT
"""

import ctypes
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ZIG = [sys.executable, "-m", "ziglang"]

SRC = r"""
#include <stdarg.h>
static double sum_d(int n, ...) {
    va_list ap; va_start(ap, n);
    double acc = 0;
    for (int i = 0; i < n; i++) acc += va_arg(ap, double);
    va_end(ap);
    return acc;
}
/* Exported functions take integers and derive the doubles inside, the
 * project harness convention: reconstructed signatures are positional
 * uint64, so the FP data flow under test is the variadic call itself. */
long fx_sum3(int a, int b, int c) {
    return (long)(sum_d(3, a * 0.5, b * 0.25, c * 2.0) * 4.0);
}
long fx_sum_mixed(int k, int a, int b) {
    return (long)(sum_d(2, a * 0.5 * k, b * 0.25 + k) * 4.0);
}
long fx_sum8(int a, int b, int c) {
    return (long)(sum_d(8, a * 1.0, b * 1.0, c * 1.0, a * 0.5,
                        b * 0.5, c * 0.5, a * 0.25, b * 0.25) * 4.0);
}
"""


def run(cmd, timeout=300):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def main():
    engine = os.path.join(ROOT, "build", "binoryx")
    failures = 0

    def check(ok, what):
        nonlocal failures
        print("  [%s] %s" % ("ok" if ok else "FAIL", what))
        if not ok:
            failures += 1

    with tempfile.TemporaryDirectory() as work:
        src = os.path.join(work, "fpva.c")
        open(src, "w").write(SRC)
        so = os.path.join(work, "fpva.so")
        b = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                       "-fno-sanitize=all", "-O0", src, "-o", so])
        check(b.returncode == 0, "fixture builds (%s)" % b.stderr[-200:])

        rec = os.path.join(work, "rec.c")
        d = run([engine, "-i", so, "-o", rec, "--json"])
        check(d.returncode == 0, "decompiles (%s)" % d.stderr[-200:])

        rb = os.path.join(work, "rec.so")
        rr = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                        "-fno-sanitize=all", "-O0", rec, "-o", rb])
        check(rr.returncode == 0, "reconstruction recompiles (%s)" % rr.stderr[-300:])
        if rr.returncode != 0:
            print("FAILED (%d failures)" % failures)
            return 1

        orig = ctypes.CDLL(so)
        recon = ctypes.CDLL(rb)
        I = ctypes.c_int
        cases = [
            ("fx_sum3", [I, I, I],
             [(3, 10, 1), (-2, 2, 5), (0, 0, 0), (1000, -999, 7)]),
            ("fx_sum_mixed", [I, I, I],
             [(3, 3, 10), (-2, 1, 16), (0, 9, 9)]),
            ("fx_sum8", [I, I, I],
             [(1, 2, 3), (4, -8, 12), (0, 0, 0), (-5, 7, -9)]),
        ]
        for name, argtypes, inputs in cases:
            fo, fr = getattr(orig, name), getattr(recon, name)
            fo.restype = fr.restype = ctypes.c_long
            fo.argtypes = fr.argtypes = argtypes
            bad = [(i, fo(*i), fr(*i)) for i in inputs if fo(*i) != fr(*i)]
            check(not bad, "%s matches original on %d inputs %s"
                  % (name, len(inputs), bad[:3]))

    print("%s (%d failures)" % ("FAILED" if failures else "PASSED", failures))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
