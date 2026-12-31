#!/usr/bin/env python3
"""Regression test: x86-64 cbw/cwde/cdqe (accumulator sign-extension).

cdqe (RAX <- sext32(EAX)) is what a compiler emits when an int return value
is widened to long.  It was unsupported, so every function containing it was
marked incomplete: in the Cython module that was 123 of 248 functions and
21.3% instruction coverage, and the undefined RAX was declared twice in the
output, which then did not recompile.

This builds a small x86-64 module whose functions force cdqe/cwde/cbw,
decompiles it, and checks: no function is incomplete for these mnemonics,
the reconstruction recompiles, and it behaves identically (sign included)
to the original over negative and boundary inputs.

Run with the project venv python (needs ziglang):
  venv/bin/python tests/cython/x86_sign_extend_test.py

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
/* int return widened to long: call, then cdqe. */
__attribute__((noinline)) int fx_inner(int a) { return a * 3 - 7; }
long fx_widen(int a) { return (long)fx_inner(a); }
long fx_widen_add(int a, int b) { return (long)fx_inner(a) + (long)fx_inner(b); }
/* short/char widening through the accumulator: cwde / cbw shapes. */
__attribute__((noinline)) short fx_short(int a) { return (short)(a * 257); }
int fx_widen_short(int a) { return (int)fx_short(a); }
__attribute__((noinline)) signed char fx_char(int a) { return (signed char)(a * 37); }
int fx_widen_char(int a) { return (int)fx_char(a); }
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
        src = os.path.join(work, "sext.c")
        open(src, "w").write(SRC)
        so = os.path.join(work, "sext.so")
        b = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                       "-fno-sanitize=all", "-O0", src, "-o", so])
        check(b.returncode == 0, "fixture builds (%s)" % b.stderr[-200:])

        # The fixture must actually contain the instruction under test,
        # otherwise this test proves nothing.
        import shutil
        if shutil.which("objdump"):
            dis = run(["objdump", "-d", so])
            # AT&T spelling of cdqe is cltq.
            check("cdqe" in dis.stdout or "cltq" in dis.stdout,
                  "fixture contains cdqe")
        else:
            check(b"\x48\x98" in open(so, "rb").read(),
                  "fixture contains cdqe (48 98)")

        rec = os.path.join(work, "rec.c")
        d = run([engine, "-i", so, "-o", rec, "--json"])
        check(d.returncode == 0, "decompiles (%s)" % d.stderr[-200:])
        text = open(rec).read()
        for mn in ("cdqe", "cwde", "cbw"):
            check("unsupported instruction '%s'" % mn not in text,
                  "no function incomplete for %s" % mn)

        rb = os.path.join(work, "rec.so")
        rr = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-shared", "-fPIC",
                        "-fno-sanitize=all", "-O0", rec, "-o", rb])
        check(rr.returncode == 0, "reconstruction recompiles (%s)" % rr.stderr[-300:])
        if rr.returncode != 0:
            print("FAILED (%d failures)" % failures)
            return 1

        orig = ctypes.CDLL(so)
        recon = ctypes.CDLL(rb)
        cases = [
            ("fx_widen", ctypes.c_long, [ctypes.c_int],
             [(0,), (1,), (-1,), (1000000,), (-1000000,), (2**31 - 1,), (-2**31,)]),
            ("fx_widen_add", ctypes.c_long, [ctypes.c_int, ctypes.c_int],
             [(0, 0), (-5, 9), (123456, -654321), (-2**31, 2**31 - 1)]),
            ("fx_widen_short", ctypes.c_int, [ctypes.c_int],
             [(0,), (1,), (-1,), (1000,), (-1000,), (32767,), (-32768,)]),
            ("fx_widen_char", ctypes.c_int, [ctypes.c_int],
             [(0,), (1,), (-1,), (100,), (-100,), (127,), (-128,)]),
        ]
        for name, restype, argtypes, inputs in cases:
            fo, fr = getattr(orig, name), getattr(recon, name)
            fo.restype = fr.restype = restype
            fo.argtypes = fr.argtypes = argtypes
            bad = [(i, fo(*i), fr(*i)) for i in inputs if fo(*i) != fr(*i)]
            check(not bad, "%s matches original on %d inputs %s"
                  % (name, len(inputs), bad[:3]))

    print("%s (%d failures)" % ("FAILED" if failures else "PASSED", failures))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
