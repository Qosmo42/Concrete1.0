#!/usr/bin/env python3
"""AArch64 differential execution harness for BINORYX.

The main suite compile-checks AArch64 output. This script *runs* it: each fixture
is built as a static aarch64-musl executable, the same fixture is decompiled and
rebuilt the same way, and both are executed under qemu-aarch64-static. Results
are compared function by function over a fixed input vector set, so an AArch64
case is proven by behaviour rather than by the fact that it compiled.

The driver is generated from the *fixture's own signatures* (return type and
parameter types), so a call reaches the callee through the ABI the binary was
actually compiled for: a 32-bit `int` result is compared as 32 bits instead of
as whatever the upper half of x0 happened to hold. Fixtures whose parameters are
pointers or arrays are reported as skipped, because a scalar driver cannot
construct their arguments.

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
ROOT = os.path.dirname(HERE)
ZIG = [sys.executable, "-m", "ziglang"]
TARGET = "aarch64-linux-musl"
QEMU = os.environ.get("BINORYX_QEMU", os.path.join(os.path.dirname(ROOT), "qemu-aarch64-static"))
# Optimisation level the fixture .so (the object the decompiler sees) is built at,
# and the level the reference executable is built at. They must match.
FIXTURE_OPT = "-O1"
# Flags the fixture .so (the object the decompiler is handed) and the reference
# executable are *both* built with. The reference has to be the same compilation
# of the source the decompiler saw, or a fixture whose arithmetic overflows a
# signed int is compared against a different program.
#
# `06_loops` is exactly that case: `fx_sum_to(INT_MAX)` sums 0..INT_MAX into a
# signed int. LLVM turns that loop into a closed form, but derives a *different*
# one depending on `-fwrapv`:
#
#   .so without -fwrapv  : n + ((n*(n-1)) >> 1)                      -> 0xC0000000
#   reference with -fwrapv: x = (n+1 <= 1) ? 1 : n+1; (x-1)+((x-1)*(x-2))>>1 -> 0
#
# so the harness was comparing two unrelated programs and blamed the lifter for
# the difference. Both are now built from this one list.
#
# `-fwrapv` (not its absence) is the right common flag: it makes signed overflow
# wrap, which is what the machine does, so both compilations are the *same
# defined program* and the reference is the object the decompiler analysed. Left
# as undefined behaviour, the two translation units disagree on their own —
# measured, with both built without -fwrapv, `13_cmov`'s `fx_absdiff(INT_MIN)`
# and `16_accumulate` stop matching even with the unmodified lifter, because the
# reference exploits UB the .so does not.
#
# `-fno-sanitize=all` stays: Zig enables UBSan traps by default, which turns a
# fixture's own undefined behaviour into SIGABRT and hides the real result.
FIXTURE_FLAGS = ["-fno-sanitize=all", "-fwrapv"]

# Input vectors: the same spirit as tests/run_tests.py, kept small so a wrong
# reconstruction fails fast instead of running forever. Argument k of call i is
# INPUTS[(i + 5*k) % len(INPUTS)], so a two- and three-argument function sees
# genuinely different values in each parameter instead of one repeated value.
INPUTS = [(0,), (1,), (2,), (3,), (7,), (10,), (100,), (255,), (256,), (1000,),
          (65535,), (65536,), (0x7fffffff,), (0xffffffff,), (0x80000000,),
          (0xffffffffffffffff,), (0x8000000000000000,), (0x123456789abcdef,)]
ARG_STRIDE = 5
# A loop fixture's argument is often its trip count, so a 64-bit vector makes it
# run for hours. The bounded set is the wide set without the two huge values, and
# is used only when the wide run times out.
BOUNDED = [v for v in INPUTS if v[0] <= 0x100000]

# Return types whose value is observed in all 64 bits. Everything else is a
# 32-bit or narrower result and is compared truncated.
WIDE_RET = ("long", "unsigned long", "long long", "unsigned long long",
            "uint64_t", "int64_t", "size_t", "uintptr_t")


def run(cmd, timeout=120, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        class T:
            returncode, stdout, stderr = 124, "", "timeout"
        return T()


def exported_functions(so_path):
    """Read exported fx_* functions and their arity from the .so's .dynsym."""
    r = run(["readelf", "-sW", so_path])
    out = []
    for line in r.stdout.splitlines():
        m = re.search(r"\bFUNC\b.*\b(\w+)$", line.strip())
        if not m:
            continue
        name = m.group(1)
        if not name.startswith("fx_"):
            continue
        out.append(name)
    return sorted(set(out))


# A definition: a return type, the name, the parameter list and an opening brace.
# It is matched anywhere rather than at a line start, because a declaration may
# follow `}` on the same line and an anchor plus `\s*` would then skip over the
# functions in between (which silently dropped most of a fixture).
SIG_RE = re.compile(
    r"((?:const\s+)?(?:unsigned\s+|signed\s+)?(?:long\s+long|long|int|short|char|"
    r"void|uint64_t|int64_t|uint32_t|int32_t|size_t|unsigned|signed))\s*\**\s*"
    r"(fx_[A-Za-z0-9_]+)\s*\(([^)]*)\)\s*\{")


def parse_signatures(src_path):
    """name -> {'ret': type text, 'params': [type text], 'scalar': bool}."""
    text = open(src_path, encoding="utf-8", errors="replace").read()
    out = {}
    for m in SIG_RE.finditer(text):
        ret, name, params = m.group(1).strip(), m.group(2), m.group(3).strip()
        types, scalar = [], True
        if params not in ("", "void"):
            for chunk in params.split(","):
                chunk = chunk.strip()
                if "[" in chunk or "*" in chunk:
                    scalar = False
                    types.append("uint64_t")
                    continue
                words = chunk.split()
                if len(words) < 2:
                    scalar = False
                    types.append("uint64_t")
                    continue
                types.append(" ".join(words[:-1]))
        out[name] = {"ret": ret, "params": types, "scalar": scalar}
    return out


def source_arities(src_path):
    """Arity per fx_* function, read from the fixture source itself."""
    return {n: len(s["params"]) for n, s in parse_signatures(src_path).items()}


def result_cast(sig):
    """The cast that observes exactly the bits the function's return type owns."""
    ret = sig["ret"].replace("const ", "").strip()
    if ret in WIDE_RET or "*" in ret:
        return "unsigned long long"
    return "unsigned int"


def write_main(path, names, sigs, vectors=None):
    """A driver that calls every function with every vector and prints results."""
    vectors = INPUTS if vectors is None else vectors
    lines = ["#include <stdio.h>", "#include <stdint.h>", ""]
    for n in names:
        s = sigs.get(n, {"ret": "uint64_t", "params": []})
        params = ", ".join(s["params"]) if s["params"] else "void"
        lines.append("%s %s(%s);" % (s["ret"], n, params))
    lines += ["", "int main(void) {",
              "    static const uint64_t v[%d] = {%s};" %
              (len(vectors), ", ".join("%dull" % x[0] for x in vectors)),
              "    (void)v;", ""]
    for n in names:
        s = sigs.get(n, {"ret": "uint64_t", "params": []})
        params = s["params"]
        fmt = " ".join(["%s", "%d"] + ["%llu"] * len(params) + ["->", "%llu"]) + "\\n"
        for i in range(len(vectors)):
            argv = ["v[%d]" % ((i + ARG_STRIDE * k) % len(vectors)) for k in range(len(params))]
            printed = ['(unsigned long long)v[%d]' % ((i + ARG_STRIDE * k) % len(vectors))
                       for k in range(len(params))]
            call = "%s(%s)" % (n, ", ".join(argv))
            # Narrow to the return type's width first, then widen to the
            # %llu the format promises: passing a bare unsigned int to %llu
            # leaves the upper half of the register as garbage (44_manyargs).
            args = ", ".join(['"%s"' % n, "%d" % i] + printed +
                             ["(unsigned long long)(%s)%s" % (result_cast(s), call)])
            lines.append('    printf("%s", %s);' % (fmt, args))
    lines += ["    return 0;", "}", ""]
    open(path, "w").write("\n".join(lines))


def build_exe(srcs, out, tmp, opt="-O0"):
    # FIXTURE_FLAGS applies to the reference and the reconstruction alike; the
    # flags are defined once, at the top, next to FIXTURE_OPT.
    return run(ZIG + ["cc", "-target", TARGET, opt, "-w"] + FIXTURE_FLAGS +
               srcs + ["-o", out], timeout=180)


def execute(exe, timeout=25):
    r = run([QEMU, exe], timeout=timeout)
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--only", default="")
    ap.add_argument("--dir", default=os.path.join(HERE, "source_fixtures"),
                    help="directory of .c fixtures to run")
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results", "aarch64_exec.json"))
    args = ap.parse_args()

    if not os.path.exists(QEMU):
        print("qemu-aarch64-static not found at %s" % QEMU)
        return 2

    fixtures = sorted(f for f in os.listdir(args.dir) if f.endswith(".c"))
    if args.only:
        keys = [k.strip() for k in args.only.split(",") if k.strip()]
        fixtures = [f for f in fixtures if any(f.startswith(k) for k in keys)]

    results, env = [], os.environ.copy()
    # The engine is a launcher over libbinoryx.so; resolve the library next to
    # the binary actually being used, or a different build silently runs instead.
    env["LD_LIBRARY_PATH"] = (os.path.dirname(os.path.abspath(args.engine)) + ":" +
                              env.get("LD_LIBRARY_PATH", ""))

    with tempfile.TemporaryDirectory() as work:
        for fx in fixtures:
            src = os.path.join(args.dir, fx)
            tag = fx[:-2]
            so = os.path.join(work, tag + ".so")
            b = run(ZIG + ["cc", "-target", "aarch64-linux-gnu", "-shared", "-fPIC",
                           "-nostdlib"] + FIXTURE_FLAGS + [FIXTURE_OPT, src, "-o", so])
            if b.returncode != 0:
                results.append({"fixture": tag, "status": "skip", "detail": "fixture build failed"})
                continue
            names = exported_functions(so)
            if not names:
                results.append({"fixture": tag, "status": "skip", "detail": "no fx_* symbols"})
                continue
            sigs = parse_signatures(src)
            scalar = [n for n in names if sigs.get(n, {}).get("scalar", False)]
            if not scalar:
                results.append({"fixture": tag, "status": "skip",
                                "detail": "pointer/array parameters: a scalar driver cannot "
                                          "construct the arguments"})
                continue
            names = scalar
            rec_c = os.path.join(work, tag + "_rec.c")
            d = run([args.engine, "-i", so, "-o", rec_c], timeout=180, env=env)
            if d.returncode != 0:
                results.append({"fixture": tag, "status": "fail", "detail": "decompile failed"})
                continue

            # Two vector sets: the wide one exercises 64-bit values, the bounded
            # one keeps a loop fixture (whose argument is a trip count) from
            # running for hours. A wide run that times out is retried bounded.
            attempt = None
            for vectors, label in ((INPUTS, ""), (BOUNDED, " (bounded vectors)")):
                main_c = os.path.join(work, tag + "_main_%d.c" % len(vectors))
                write_main(main_c, names, sigs, vectors)
                # The reference must be the same compilation the decompiler saw:
                # the fixture .so above is built at FIXTURE_OPT, so the original
                # driver is too. Building it at a different level lets the
                # compiler take different advantage of the fixture's UB and
                # blames the lifter for it.
                exe_o = os.path.join(work, tag + "_orig")
                bo = build_exe([src, main_c], exe_o, work, FIXTURE_OPT)
                if bo.returncode != 0:
                    attempt = {"fixture": tag, "status": "skip",
                               "detail": "original build failed: " + bo.stderr.strip()[-160:]}
                    break
                exe_r = os.path.join(work, tag + "_rec")
                br = build_exe([rec_c, main_c], exe_r, work)
                if br.returncode != 0:
                    attempt = {"fixture": tag, "status": "fail",
                               "detail": "reconstruction does not build: " +
                                         br.stderr.strip()[-160:]}
                    break

                ro = execute(exe_o)
                if ro.returncode != 0:
                    attempt = {"fixture": tag, "status": "skip",
                               "detail": "original fails under qemu (rc=%d)" % ro.returncode}
                    if ro.returncode != 124:
                        break
                    continue
                rr = execute(exe_r)
                if rr.returncode != 0:
                    attempt = {"fixture": tag, "status": "fail",
                               "detail": "reconstruction fails under qemu (rc=%d)" % rr.returncode}
                    break

                a, b_ = ro.stdout.splitlines(), rr.stdout.splitlines()
                good = bad = 0
                first = ""
                for x, y in zip(a, b_):
                    if x == y:
                        good += 1
                    else:
                        bad += 1
                        if not first:
                            first = "orig=%s rec=%s" % (x, y)
                attempt = {"fixture": tag, "status": "pass" if bad == 0 else "fail",
                           "assertions_pass": good, "assertions_fail": bad,
                           "detail": first + label}
                break
            results.append(attempt)
            continue

    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump(results, open(args.json, "w"), indent=2)
    p = sum(1 for r in results if r["status"] == "pass")
    f = sum(1 for r in results if r["status"] == "fail")
    s = sum(1 for r in results if r["status"] == "skip")
    print("\nAArch64 executed under qemu-aarch64-static")
    print("  fixtures: %d pass, %d fail, %d skip" % (p, f, s))
    for r in results:
        if r["status"] != "pass":
            print("  %-28s %-6s %s" % (r["fixture"], r["status"], r.get("detail", "")[:110]))
    return 0 if f == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
