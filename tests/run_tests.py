#!/usr/bin/env python3
"""BINORYX differential test runner.

For every fixture, optimisation level and architecture:

  1. compile the known source into a real shared object (ground truth)
  2. decompile that object with the BINORYX CLI
  3. compile the reconstructed C back into a shared object
  4. for x86-64, load both and compare the observable result of every exported
     function over a deterministic input set (differential execution)
  5. for aarch64, verify the reconstructed C compiles for the target (no
     foreign-architecture runner is available in this environment)

Results are written as machine readable JSON and summarised on stdout.

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

FIXTURES = os.path.join(HERE, "source_fixtures")
OPTS = ["0", "1", "2", "3"]

TARGETS = {
    "x86_64": "x86_64-linux-gnu",
    "aarch64": "aarch64-linux-android",
}

SIGNATURE_RE = re.compile(
    r"^(?:static\s+)?(unsigned\s+long|long|unsigned|int|short|char|void)\s+"
    r"(fx_[A-Za-z0-9_]+)\s*\(([^)]*)\)",
    re.MULTILINE,
)

# Deterministic input tuples. Every function is called with each tuple,
# truncated to its arity, so the same vector covers 1, 2 and 3 argument cases.
INPUTS = [
    (0, 0, 0),
    (1, 1, 1),
    (2, 3, 4),
    (7, 7, 7),
    (10, 20, 30),
    (-1, 2, -3),
    (-100, 100, 5),
    (1000, 3, 7),
    (123456, 654321, 9),
    (0x7FFFFFFF, 2, 31),
    (0x80000000, 1, 1),
    (0xFFFFFFFF, 0xFFFFFFFF, 0),
    (255, 256, 8),
    (65535, 65536, 16),
    (-2147483647, 2147483647, 0),
]


# Isolated per-(function, vector) fallback, used only when the bulk validity
# gate fails: the original binary is run alone for every (function, vector)
# pair so one vector it cannot survive (INT_MAX into a recursive or counting
# fixture) invalidates only that pair, with the evidence recorded, instead of
# skipping the whole case. The reconstruction is then compared on the valid
# pairs only, each call in its own process so mutable globals cannot leak
# between calls. A case passes only if every valid pair matches AND enough
# pairs are valid to mean something: at least half overall and at least a
# third for every single function (otherwise it stays a skip, with counts).
ISO_ORIG_TIMEOUT = 1.0  # s; a pair the original cannot finish in this is invalid
# (every valid pair in the core corpus finishes in milliseconds; 1 s is two
# orders of magnitude of headroom, and a pair excluded only by contention is
# still recorded with its timeout evidence rather than silently dropped)
ISO_MIN_VALID_FRACTION = 0.5
ISO_MIN_VALID_PER_FUNCTION = 1.0 / 3.0


def run(cmd, timeout=120, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        class _T:
            returncode = 124
            stdout = ""
            stderr = "timed out"
        return _T()


def parse_fixture(path):
    """Return [(name, arity, is_64bit)] for the exported functions."""
    src = open(path).read()
    out = []
    for m in SIGNATURE_RE.finditer(src):
        ret, name, args = m.group(1), m.group(2), m.group(3).strip()
        if args in ("", "void"):
            arity = 0
        else:
            arity = len([a for a in args.split(",") if a.strip()])
        out.append((name, arity, ret in ("long", "unsigned long")))
    # Deduplicate while keeping order (forward declarations repeat).
    seen, uniq = set(), []
    for f in out:
        if f[0] in seen:
            continue
        seen.add(f[0])
        uniq.append(f)
    return uniq


def write_driver(path, funcs):
    """Generate a C driver that calls every exported function in both objects."""
    typedefs, blocks = [], []
    for arity in sorted({a for _, a, _ in funcs}):
        params = ", ".join(["uint64_t"] * arity) if arity else "void"
        typedefs.append(f"typedef uint64_t (*fn{arity})({params});")
    for name, arity, is64 in funcs:
        t = f"fn{arity}"
        lines = [f'    {{ const char* n = "{name}";',
                 f"      {t} a = ({t})dlsym(h1, n);",
                 f"      {t} b = ({t})dlsym(h2, n);",
                 '      if (!a) { printf("ABSENT %s\\n", n); }'
                 ' else if (!b) { printf("LOST %s\\n", n); bad++; } else {']
        # All original calls run first, then all reconstruction calls. Interleaving
        # them lets a reconstructed function with an empty body return the value
        # the original just left in rax — a false pass.
        lines.append("        uint64_t ra[%d], rb[%d];" % (len(INPUTS), len(INPUTS)))
        for i, vec in enumerate(INPUTS):
            argv = [vec[k % len(vec)] for k in range(arity)] if arity else []
            args = ", ".join(str(x) for x in argv)
            lines.append("        ra[%d] = (uint64_t)a(%s);" % (i, args))
        for i, vec in enumerate(INPUTS):
            argv = [vec[k % len(vec)] for k in range(arity)] if arity else []
            args = ", ".join(str(x) for x in argv)
            lines.append("        rb[%d] = (uint64_t)b(%s);" % (i, args))
        cmp_expr = "ra[i] != rb[i]" if is64 else "(uint32_t)ra[i] != (uint32_t)rb[i]"
        lines.append("        for (int i = 0; i < %d; ++i) {" % len(INPUTS))
        lines.append(f"          if ({cmp_expr}) {{")
        lines.append('            printf("MISMATCH %s idx=%d orig=%llu rec=%llu\\n", '
                     'n, i, (unsigned long long)ra[i], (unsigned long long)rb[i]); bad++;')
        lines.append("          } else good++;")
        lines.append("        }")
        lines.append("      }")
        lines.append("    }")
        blocks.append("\n".join(lines))
    src = ("/* generated differential driver */\n"
           "#include <dlfcn.h>\n#include <stdint.h>\n#include <stdio.h>\n\n"
           + "\n".join(typedefs) + "\n\n"
           "int main(int argc, char** argv) {\n"
           "    if (argc < 3) return 2;\n"
           "    void* h1 = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);\n"
           "    void* h2 = dlopen(argv[2], RTLD_NOW | RTLD_LOCAL);\n"
           '    if (!h1) { printf("LOAD1 %s\\n", dlerror()); return 3; }\n'
           '    if (!h2) { printf("LOAD2 %s\\n", dlerror()); return 3; }\n'
           "    int good = 0, bad = 0, missing = 0;\n"
           + "\n".join(blocks) + "\n"
           '    printf("RESULT %d %d\\n", good, bad);\n'
           "    return bad == 0 ? 0 : 1;\n"
           "}\n")
    open(path, "w").write(src)


def write_iso_driver(path):
    """Generate a driver that calls ONE exported function once and prints it.

    Usage: iso_driver <so> <function> [arg ...]  ->  "VALUE <uint64>"
    Exit codes: 3 = load failed, 4 = symbol absent, 2 = bad usage.
    """
    cases = []
    for arity in range(9):
        params = ", ".join(["uint64_t"] * arity) if arity else "void"
        argv = ", ".join(f"a[{k}]" for k in range(arity))
        cases.append(f"        case {arity}: r = ((uint64_t (*)({params}))fn)({argv}); break;")
    src = ("/* generated isolated-call driver */\n"
           "#include <dlfcn.h>\n#include <stdint.h>\n#include <stdio.h>\n"
           "#include <stdlib.h>\n\n"
           "int main(int argc, char** argv) {\n"
           "    if (argc < 3) return 2;\n"
           "    void* h = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);\n"
           '    if (!h) { printf("LOAD %s\\n", dlerror()); return 3; }\n'
           "    void* fn = dlsym(h, argv[2]);\n"
           '    if (!fn) { printf("ABSENT %s\\n", argv[2]); return 4; }\n'
           "    uint64_t a[8] = {0};\n"
           "    for (int i = 3; i < argc && i < 11; ++i)\n"
           "        a[i - 3] = strtoull(argv[i], 0, 10);\n"
           "    uint64_t r = 0;\n"
           "    switch (argc - 3) {\n"
           + "\n".join(cases) + "\n"
           "        default: return 2;\n"
           "    }\n"
           '    printf("VALUE %llu\\n", (unsigned long long)r);\n'
           "    return 0;\n"
           "}\n")
    open(path, "w").write(src)


def _rc_reason(rc, timeout):
    if rc == 124:
        return f"timeout>{timeout:.1f}s"
    if rc < 0:
        try:
            return f"rc={rc} ({signal.Signals(-rc).name})"
        except ValueError:
            return f"rc={rc}"
    return f"rc={rc}"


def run_iso(drv, so, name, argv, timeout, env):
    """One isolated call. Returns (value_or_None, rc, elapsed_s, stdout)."""
    t0 = time.monotonic()
    r = run([drv, so, name] + [str(x) for x in argv], timeout=timeout, env=env)
    elapsed = time.monotonic() - t0
    m = re.search(r"VALUE (\d+)", r.stdout or "")
    if r.returncode == 0 and m:
        return int(m.group(1)), 0, elapsed, r.stdout
    return None, r.returncode, elapsed, r.stdout or ""


def isolated_differential(drv, obj, recso, funcs, env, bulk_rc):
    """Per-(function, vector) validity isolation + comparison on valid pairs.

    Returns a result dict (without "id") with status pass/fail/skip.
    """
    total = len(funcs) * len(INPUTS)
    valid = []      # (name, index, argv, is64, orig_value, orig_elapsed)
    invalid = []    # evidence dicts for pairs the ORIGINAL cannot survive
    valid_by_function = {}
    for name, arity, is64 in funcs:
        n_valid = 0
        for i, vec in enumerate(INPUTS):
            argv = [vec[k % len(vec)] for k in range(arity)] if arity else []
            value, rc, elapsed, out = run_iso(drv, obj, name, argv,
                                              ISO_ORIG_TIMEOUT, env)
            if value is None:
                reason = _rc_reason(rc, ISO_ORIG_TIMEOUT)
                if rc == 4:
                    reason = "absent in original (rc=4)"
                elif rc == 3:
                    reason = "original failed to load (rc=3): " + out.strip()[:120]
                invalid.append({"function": name, "index": i, "args": argv,
                                "reason": reason, "rc": rc})
            else:
                valid.append((name, i, argv, is64, value, elapsed))
                n_valid += 1
        valid_by_function[name] = n_valid

    base = {
        "mode": "execute-isolated",
        "valid_vectors": len(valid),
        "total_vectors": total,
        "valid_by_function": valid_by_function,
        "invalid_vectors": invalid,
    }
    invalid_summary = ", ".join(
        f"{v['function']}[{v['index']}] {v['reason']}" for v in invalid[:8])
    if len(invalid) > 8:
        invalid_summary += f", +{len(invalid) - 8} more in json"
    head = (f"isolated per-vector fallback (bulk self-run rc={bulk_rc}): "
            f"{len(valid)}/{total} (function,vector) pairs valid in original")

    min_per_function = max(1, int(len(INPUTS) * ISO_MIN_VALID_PER_FUNCTION + 0.999))
    thin = [f"{n} {c}/{len(INPUTS)}" for n, c in valid_by_function.items()
            if c < min_per_function]
    if len(valid) < total * ISO_MIN_VALID_FRACTION or thin:
        detail = (f"{head}; too few valid pairs to judge "
                  f"(need >={ISO_MIN_VALID_FRACTION:.0%} overall and "
                  f">={min_per_function}/{len(INPUTS)} per function"
                  + (f"; thin: {', '.join(thin)}" if thin else "")
                  + f"); invalid: {invalid_summary}")
        return {**base, "status": "skip", "assertions_pass": 0,
                "assertions_fail": 0, "detail": detail[:900]}

    good = bad = 0
    problems = []
    for name, i, argv, is64, orig_value, orig_elapsed in valid:
        # The original finished within ISO_ORIG_TIMEOUT; give the
        # reconstruction generous-but-bounded slack over its measured time.
        # Crashing or hanging here, on a pair proven valid, is a plain fail.
        rec_timeout = min(10.0, max(ISO_ORIG_TIMEOUT, 3 * orig_elapsed + 0.5))
        value, rc, _elapsed, out = run_iso(drv, recso, name, argv,
                                           rec_timeout, env)
        if value is None:
            bad += 1
            if rc == 4:
                problems.append(f"LOST {name}[{i}] absent in reconstruction")
            elif rc == 3:
                problems.append(f"LOAD2 {name}[{i}] reconstruction failed to "
                                f"load: {out.strip()[:120]}")
            else:
                problems.append(f"RECFAIL {name}[{i}] reconstruction "
                                f"{_rc_reason(rc, rec_timeout)} on a valid vector")
            continue
        mask = (1 << 64) - 1 if is64 else (1 << 32) - 1
        if (value & mask) != (orig_value & mask):
            bad += 1
            problems.append(f"MISMATCH {name} idx={i} orig={orig_value & mask} "
                            f"rec={value & mask}")
        else:
            good += 1

    detail = (f"{head}, {good} match, {bad} mismatch/failure; "
              f"{len(invalid)} invalid in original: {invalid_summary}")
    if problems:
        detail = "; ".join(problems[:4]) + " | " + detail
    return {**base, "status": "pass" if bad == 0 else "fail",
            "assertions_pass": good, "assertions_fail": bad,
            "detail": detail[:900]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--work", default=os.path.join(ROOT, "build", "testrun"))
    ap.add_argument("--zig", default=sys.executable + " -m ziglang")
    ap.add_argument("--jobs", default="1")
    ap.add_argument("--only", default="", help="comma separated fixture prefixes")
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results", "latest.json"))
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()

    zig = args.zig.split()
    os.makedirs(args.work, exist_ok=True)
    fixtures = sorted(f for f in os.listdir(FIXTURES) if f.endswith(".c"))
    if args.only:
        needles = [n.strip() for n in args.only.split(",") if n.strip()]
        fixtures = [f for f in fixtures if any(n in f for n in needles)]

    results = []
    t0 = time.time()
    totals = {"pass": 0, "fail": 0, "skip": 0}

    for fixture in fixtures:
        fpath = os.path.join(FIXTURES, fixture)
        funcs = parse_fixture(fpath)
        if not funcs:
            continue
        stem = fixture[:-2]
        for arch, target in TARGETS.items():
            for opt in OPTS:
                tag = f"{stem}_{arch}_O{opt}"
                d = os.path.join(args.work, tag)
                os.makedirs(d, exist_ok=True)
                obj = os.path.join(d, "orig.so")
                r = run(zig + ["cc", "-target", target, "-shared", "-fPIC", "-nostdlib",
                               "-fno-sanitize=all", f"-O{opt}", fpath, "-o", obj])
                if r.returncode != 0:
                    results.append({"id": tag, "status": "skip",
                                    "detail": "fixture build failed: " + r.stderr.strip()[:200]})
                    totals["skip"] += 1
                    continue

                rec = os.path.join(d, "rec.c")
                dr = run([args.engine, "-i", obj, "-o", rec, "--jobs", args.jobs])
                if dr.returncode != 0:
                    results.append({"id": tag, "status": "fail",
                                    "detail": "decompile failed: " + dr.stderr.strip()[:200]})
                    totals["fail"] += 1
                    continue
                source = open(rec).read()

                # Reconstructed source must compile for the same target.
                recso = os.path.join(d, "rec.so")
                cr = run(zig + ["cc", "-target", target, "-shared", "-fPIC", "-nostdlib",
                                "-fno-sanitize=all", "-O1", rec, "-o", recso])
                if cr.returncode != 0:
                    results.append({"id": tag, "status": "fail",
                                    "detail": "reconstructed C does not compile: " +
                                              cr.stderr.strip()[:300]})
                    totals["fail"] += 1
                    continue

                if arch != "x86_64":
                    # No aarch64 runner in this environment: compile-verified only.
                    n = len(funcs)
                    results.append({"id": tag, "status": "pass", "mode": "compile",
                                    "functions": n,
                                    "detail": "reconstructed C compiles for " + target})
                    totals["pass"] += n
                    continue

                drv_c = os.path.join(d, "driver.c")
                drv = os.path.join(d, "driver")
                write_driver(drv_c, funcs)
                br = run(zig + ["cc", "-target", target, drv_c, "-o", drv, "-ldl"])
                if br.returncode != 0:
                    results.append({"id": tag, "status": "skip",
                                    "detail": "driver build failed: " + br.stderr.strip()[:200]})
                    totals["skip"] += 1
                    continue
                # The driver must load two *distinct* files: dlopen of the same
                # path returns the same module, so a fixture with mutable globals
                # would be compared against its own state.
                obj2 = os.path.join(d, "orig_copy.so")
                rec2 = os.path.join(d, "rec_copy.so")
                shutil.copyfile(obj, obj2)
                shutil.copyfile(recso, rec2)
                obj3 = os.path.join(d, "orig_copy2.so")
                shutil.copyfile(obj, obj3)
                # Validity gate: if the ORIGINAL binary cannot survive this input
                # set (a recursive fixture fed INT_MAX recurses 2^31 times), the
                # case measures the harness, not the decompiler.
                selfrun = run([drv, obj2, obj3], timeout=20,
                              env={**os.environ, "LD_LIBRARY_PATH": d})
                if selfrun.returncode != 0:
                    # Bulk gate failed: isolate per (function, vector) instead
                    # of skipping the case. Only the pairs the original itself
                    # cannot survive are excluded, each with recorded evidence;
                    # the reconstruction must match on every remaining pair.
                    iso_c = os.path.join(d, "iso_driver.c")
                    iso_drv = os.path.join(d, "iso_driver")
                    write_iso_driver(iso_c)
                    ibr = run(zig + ["cc", "-target", target, iso_c, "-o", iso_drv, "-ldl"])
                    if ibr.returncode != 0:
                        results.append({"id": tag, "status": "skip",
                                        "detail": "input set invalid for this fixture: the "
                                                  "original binary fails on it too (rc=%d); "
                                                  "isolated driver build failed: %s"
                                                  % (selfrun.returncode,
                                                     ibr.stderr.strip()[:200])})
                        totals["skip"] += 1
                        continue
                    result = isolated_differential(
                        iso_drv, obj2, rec2, funcs,
                        {**os.environ, "LD_LIBRARY_PATH": d}, selfrun.returncode)
                    result["id"] = tag
                    results.append(result)
                    totals[result["status"]] += 1
                    continue
                # The driver must load two *distinct* files: dlopen of the same
                # path returns the same module, so a fixture with mutable globals
                # would be compared against its own state.
                rr = run([drv, obj2, rec2], timeout=20, env={**os.environ, "LD_LIBRARY_PATH": d})
                out = rr.stdout
                m = re.search(r"RESULT (\d+) (\d+)", out)
                good, bad = (int(m.group(1)), int(m.group(2))) if m else (0, 1)
                detail = ""
                if bad:
                    lines = [l for l in out.splitlines()
                     if l.startswith(("MISMATCH", "LOST", "ABSENT"))]
                    detail = "; ".join(lines[:4])[:600]
                if rr.returncode == 124:
                    detail = "differential driver timed out (non-terminating on an input vector)"
                elif rr.returncode not in (0, 1) and not detail:
                    detail = ("differential driver crashed on a valid input set "
                              f"({_rc_reason(rr.returncode, 20)})")
                results.append({
                    "id": tag, "status": "pass" if bad == 0 else "fail", "mode": "execute",
                    "assertions_pass": good, "assertions_fail": bad, "detail": detail,
                })
                totals["pass" if bad == 0 else "fail"] += 1
                if not args.keep:
                    pass

    elapsed = time.time() - t0
    diff_cases = [r for r in results
                  if r.get("mode") in ("execute", "execute-isolated")]
    comp_cases = [r for r in results if r.get("mode") == "compile"]
    passed = [r for r in results if r["status"] == "pass"]
    failed = [r for r in results if r["status"] == "fail"]
    skipped = [r for r in results if r["status"] == "skip"]
    assertions = sum(r.get("assertions_pass", 0) for r in diff_cases)

    summary = {
        "engine": args.engine,
        "elapsed_s": round(elapsed, 2),
        "cases_total": len(results),
        "cases_pass": len(passed),
        "cases_fail": len(failed),
        "cases_skip": len(skipped),
        "differential_executed": len(diff_cases),
        "differential_assertions": assertions,
        "cross_compile_verified": len(comp_cases),
        "pass_rate": round(len(passed) / max(1, len(passed) + len(failed)), 4),
        "results": results,
    }
    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump(summary, open(args.json, "w"), indent=2)

    print(f"\nBINORYX differential suite — {elapsed:.1f}s")
    print(f"  cases:        {len(results)} ({len(passed)} pass, {len(failed)} fail, "
          f"{len(skipped)} skip)")
    print(f"  executed:     {len(diff_cases)} differential cases, {assertions} assertions")
    print(f"  cross-check:  {len(comp_cases)} compile-verified cases")
    print(f"  pass rate:    {summary['pass_rate'] * 100:.1f}%")
    if failed:
        print("\n  failures:")
        for r in failed[:20]:
            print(f"    - {r['id']}: {r['detail'][:160]}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
