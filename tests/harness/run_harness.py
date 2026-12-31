#!/usr/bin/env python3
"""BINORYX unified acceptance harness.

For every fixture in fixtures/ and every variant (O0/O2/O3 with -g,
plus O2 stripped), on real compiled binaries:

  1. probe (probe.cpp, linked against the engine) classifies each
     exported fx_* function on AST construction and AST structuring;
  2. the BINORYX CLI decompiles the binary to C;
  3. that C is compiled (gcc -c) and linked (gcc -shared);
  4. the reconstruction is executed differentially against the
     original (driver.c, one isolated process per function) over a
     deterministic input set.

Every case is classified on four separate layers, each with its own
pass count and failure reasons — never collapsed into one number:

  ast_construction / ast_structuring / c_compilation / behavioral

DWARF recovery (present, typed vars/params/returns, type decls,
globals, and expected type/name tokens found in the emitted C) is
reported alongside, so debug-info type recovery is measured on the
same fixtures as behaviour. The stripped variant is the clean
fallback check: no DWARF, same four layers.

Usage (from the repository root, after building the engine):

  cmake -S . -B build && cmake --build build -j4
  python3 tests/harness/run_harness.py --build-dir build \
      --json harness.json --md harness.md

Exit code is 1 when any case fails any layer (use --no-fail for a
pure measurement run). See README.md for the full contract.

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import os
import re

import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
FIXTURES_DIR = os.path.join(HERE, "fixtures")

VARIANTS = {
    # name: (opt level, debug info, strip afterwards)
    "O0": ("0", True, False),
    "O2": ("2", True, False),
    "O3": ("3", True, False),
    "O2s": ("2", True, True),  # built with -g, then stripped: no DWARF
}

# Type/name tokens the DWARF reader should recover for each fixture.
# Counted in the emitted C (names already flow through type recovery;
# type spellings flow once the integrator wires DwarfVarInfo::type /
# DwarfInfo::c_declarations into codegen — see README.md) and, via the
# probe, in the reader's own output. Stripped cases expect none.
EXPECTED_TOKENS = {
    "01_types_basic": ["score_t", "mask_t", "struct point", "enum color",
                       "COLOR_ALPHA", "pt", "shade", "g_counter_seed"],
    "02_structs_unions": ["struct inner", "union word", "struct outer",
                          "outer_t", "flags", "payload", "samples"],
    "03_enums_typedefs": ["state_t", "STATE_RUN", "op_fn", "op_table_t",
                          "state", "chosen"],
    "04_arrays_strings": ["buffer", "values", "g_label", "g_table_copy",
                          "checksum"],
    "05_loops_control": ["steps", "peak", "acc"],
    "06_pointers": ["struct node", "node_t", "head", "count_out", "cur"],
    "07_fp_mixed": ["real_t", "ratio_t", "result", "scaled"],
    "08_recursion_callbacks": ["transform_fn", "value", "acc"],
}

LAYERS = ["ast_construction", "ast_structuring", "c_compilation", "behavioral"]


def run(cmd, timeout=60, cwd=None):
    """Run a command; return (returncode, stdout, stderr, timed_out)."""
    try:
        p = subprocess.run(cmd, capture_output=True, text=True,
                           timeout=timeout, cwd=cwd)
        return p.returncode, p.stdout, p.stderr, False
    except subprocess.TimeoutExpired as e:
        out = e.stdout.decode() if isinstance(e.stdout, bytes) else (e.stdout or "")
        err = e.stderr.decode() if isinstance(e.stderr, bytes) else (e.stderr or "")
        return None, out, err, True
    except OSError as e:
        return None, "", str(e), False


def first_error_line(stderr: str) -> str:
    for line in stderr.splitlines():
        if "error:" in line or "undefined" in line or "multiple definition" in line:
            return line.strip()[:300]
    lines = [l.strip() for l in stderr.splitlines() if l.strip()]
    return lines[0][:300] if lines else "no diagnostics"


def build_probe_and_driver(workdir, build_dir, cxx, cc):
    """Compile probe.cpp (engine-linked) and driver.c (dlopen)."""
    probe = os.path.join(workdir, "probe")
    driver = os.path.join(workdir, "driver")
    core = os.path.join(build_dir, "libbinoryx_core.a")
    if not os.path.exists(core):
        # Some generators put archives in a config subdir.
        for dirpath, _dirs, files in os.walk(build_dir):
            if "libbinoryx_core.a" in files:
                core = os.path.join(dirpath, "libbinoryx_core.a")
                break
    if not os.path.exists(core):
        raise SystemExit(
            f"libbinoryx_core.a not found under {build_dir}; build first:\n"
            "  cmake -S . -B build && cmake --build build -j4")
    # Capstone is built from the vendored third_party/capstone sources by
    # CMake as a static archive in the build tree (no prebuilt binaries).
    capstone = None
    for dirpath, _dirs, files in os.walk(build_dir):
        if "libcapstone_bundled.a" in files:
            capstone = os.path.join(dirpath, "libcapstone_bundled.a")
            break
    cmd = [cxx, "-std=c++20", "-O1", "-I", os.path.join(ROOT, "include"),
           os.path.join(HERE, "probe.cpp"), core, "-o", probe, "-pthread"]
    if capstone:
        cmd += [capstone]
    rc, _out, err, _to = run(cmd, timeout=300)
    if rc != 0:
        raise SystemExit(f"probe build failed:\n{err[-4000:]}")
    rc, _out, err, _to = run([cc, "-O1", os.path.join(HERE, "driver.c"),
                              "-o", driver, "-ldl"], timeout=120)
    if rc != 0:
        raise SystemExit(f"driver build failed:\n{err[-4000:]}")
    return probe, driver


def exported_functions(so_path):
    rc, out, _err, _to = run(["nm", "-D", "--defined-only", so_path], timeout=30)
    names = []
    if rc == 0:
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 3 and parts[1] in ("T", "W") and parts[2].startswith("fx_"):
                names.append(parts[2])
    return sorted(set(names))


def differential(driver, orig_so, recon_so, functions):
    """Return (matched, total_valid, reasons, invalid)."""
    matched = total = 0
    reasons, invalid = [], []
    for fn in functions:
        rc_o, out_o, err_o, to_o = run([driver, os.path.abspath(orig_so), fn],
                                       timeout=10)
        if to_o or rc_o != 0:
            # The original itself cannot run this pair: invalid, with
            # evidence, never counted against the reconstruction.
            invalid.append(f"{fn}: original {'timeout' if to_o else f'exit {rc_o}'}"
                           f" {first_error_line(err_o)}")
            continue
        total += 1
        # Run the reconstruction twice: a reconstruction that only
        # sometimes matches (uninitialised/garbage-pointer behaviour
        # that depends on ASLR) is not behaviourally equivalent.
        runs = [run([driver, os.path.abspath(recon_so), fn], timeout=10)
                for _ in range(2)]
        rc_r, out_r, err_r, to_r = runs[0]
        if not to_r and rc_r == 0 and out_r == out_o:
            rc2, out2, _err2, to2 = runs[1]
            if to2 or rc2 != 0 or out2 != out_o:
                reasons.append(f"{fn}: nondeterministic reconstruction "
                               f"(second run {'timeout' if to2 else f'exit {rc2}'})")
                continue
        if to_r:
            reasons.append(f"{fn}: reconstruction timeout")
        elif rc_r != 0:
            reasons.append(f"{fn}: reconstruction exit {rc_r} "
                           f"{first_error_line(err_r)}")
        elif out_r != out_o:
            got = out_r.splitlines()
            want = out_o.splitlines()
            idx = next((i for i in range(min(len(got), len(want)))
                        if got[i] != want[i]), min(len(got), len(want)))
            reasons.append(
                f"{fn}: vector {idx} want "
                f"{want[idx] if idx < len(want) else '<none>'} got "
                f"{got[idx] if idx < len(got) else '<none>'}")
        else:
            matched += 1
    return matched, total, reasons, invalid


def run_case(fixture, variant, workdir, cli, probe, driver, cc, timeout):
    opt, debug, strip = VARIANTS[variant]
    case_dir = os.path.join(workdir, f"{fixture}-{variant}")
    os.makedirs(case_dir, exist_ok=True)
    src = os.path.join(FIXTURES_DIR, fixture + ".c")
    orig_so = os.path.join(case_dir, "orig.so")
    recon_c = os.path.join(case_dir, "recon.c")
    recon_o = os.path.join(case_dir, "recon.o")
    recon_so = os.path.join(case_dir, "recon.so")

    case = {"fixture": fixture, "variant": variant, "layers": {},
            "dwarf": {}, "tokens_in_c": None, "invalid_pairs": []}

    cmd = [cc, f"-O{opt}", "-shared", "-fPIC", "-Wall", src, "-o", orig_so, "-lm"]
    if debug:
        cmd.insert(2, "-g")
    rc, _out, err, _to = run(cmd, timeout=120)
    if rc != 0:
        for layer in LAYERS:
            case["layers"][layer] = {"pass": 0, "total": 1,
                                     "reasons": [f"fixture build: {first_error_line(err)}"]}
        return case
    if strip:
        run(["strip", "--strip-all", orig_so], timeout=30)

    functions = exported_functions(orig_so)

    # Layers 1-2: probe classification + DWARF facts.
    rc, out, err, to = run([probe, orig_so], timeout=timeout)
    probe_data = {}
    if rc == 0 and out.strip():
        try:
            probe_data = json.loads(out.strip().splitlines()[-1])
        except json.JSONDecodeError:
            probe_data = {}
    case["dwarf"] = probe_data.get("dwarf", {})
    probed = {f["name"]: f for f in probe_data.get("functions", [])}
    for layer, key in (("ast_construction", "construction"),
                       ("ast_structuring", "structuring")):
        passed, reasons = 0, []
        for fn in functions:
            info = probed.get(fn)
            if info is None:
                reasons.append(f"{fn}: not probed "
                               f"({'timeout' if to else 'probe failed'})")
            elif info.get(key):
                passed += 1
            else:
                reasons.append(f"{fn}: {info.get(key + '_reason') or 'unknown'}")
        case["layers"][layer] = {"pass": passed, "total": len(functions),
                                 "reasons": reasons}

    # Decompile with the real CLI (full pipeline) for layers 3-4.
    start = time.time()
    rc, _out, err, to = run([cli, "-i", orig_so, "-o", recon_c,
                             "--no-progress"], timeout=timeout)
    case["decompile_s"] = round(time.time() - start, 3)
    if to or rc != 0 or not os.path.exists(recon_c):
        reason = "decompile timeout" if to else \
            f"decompile exit {rc}: {first_error_line(err)}"
        case["layers"]["c_compilation"] = {"pass": 0, "total": 1,
                                           "reasons": [reason]}
        case["layers"]["behavioral"] = {"pass": 0, "total": len(functions),
                                        "reasons": [reason]}
        return case

    with open(recon_c, errors="replace") as f:
        recon_text = f.read()
    case["recon_lines"] = recon_text.count("\n")
    case["goto_count"] = len(re.findall(r"\bgoto\b", recon_text))
    expected = EXPECTED_TOKENS.get(fixture, [])
    found = [t for t in expected
             if re.search(r"\b" + re.escape(t) + r"\b", recon_text)]
    case["tokens_in_c"] = {"found": found, "expected": expected,
                           "pass": len(found), "total": len(expected)}

    # Layer 3: compile, then link.
    rc, _out, err, to = run([cc, "-c", recon_c, "-o", recon_o], timeout=120)
    if to or rc != 0:
        case["layers"]["c_compilation"] = {
            "pass": 0, "total": 1,
            "reasons": [f"compile: {first_error_line(err)}"]}
        case["layers"]["behavioral"] = {
            "pass": 0, "total": len(functions),
            "reasons": ["not run: reconstruction does not compile"]}
        return case
    # -nostdlib: the reconstruction defines _init/_fini itself (they are
    # functions in the original), so the CRT objects would collide.
    # Undefined weak runtime symbols (__gmon_start__) stay unresolved
    # and the driver dlopens with RTLD_LAZY.
    rc, _out, err, to = run([cc, "-shared", "-nostdlib", recon_o,
                             "-o", recon_so, "-lm"], timeout=120)
    if to or rc != 0:
        case["layers"]["c_compilation"] = {
            "pass": 0, "total": 1,
            "reasons": [f"link: {first_error_line(err)}"]}
        case["layers"]["behavioral"] = {
            "pass": 0, "total": len(functions),
            "reasons": ["not run: reconstruction does not link"]}
        return case
    case["layers"]["c_compilation"] = {"pass": 1, "total": 1, "reasons": []}

    # Layer 4: behavioural differential.
    matched, total, reasons, invalid = differential(
        driver, orig_so, recon_so, functions)
    case["invalid_pairs"] = invalid
    case["layers"]["behavioral"] = {"pass": matched, "total": total,
                                    "reasons": reasons}
    return case


def summarise(cases):
    summary = {}
    for layer in LAYERS:
        passed = sum(c["layers"][layer]["pass"] for c in cases)
        total = sum(c["layers"][layer]["total"] for c in cases)
        summary[layer] = {"pass": passed, "total": total}
    dwarf = {"present_cases": 0, "vars": 0, "vars_typed": 0, "params": 0,
             "params_typed": 0, "returns_typed": 0, "functions": 0,
             "type_decls": 0, "globals": 0, "globals_typed": 0}
    tokens = {"pass": 0, "total": 0}
    for c in cases:
        d = c.get("dwarf") or {}
        if d.get("present"):
            dwarf["present_cases"] += 1
        for k in dwarf:
            if k != "present_cases":
                dwarf[k] += d.get(k, 0) or 0
        t = c.get("tokens_in_c")
        if t and c["variant"] != "O2s":
            tokens["pass"] += t["pass"]
            tokens["total"] += t["total"]
    summary["dwarf"] = dwarf
    summary["tokens_in_c_debug_variants"] = tokens
    return summary


def markdown(cases, summary):
    lines = ["| case | AST construction | AST structuring | "
             "C compilation | Behavioural | DWARF typed vars | tokens in C |",
             "|---|---|---|---|---|---|---|"]
    for c in cases:
        cells = [f"{c['fixture']} {c['variant']}"]
        for layer in LAYERS:
            l = c["layers"][layer]
            cells.append(f"{l['pass']}/{l['total']}")
        d = c.get("dwarf") or {}
        cells.append(f"{d.get('vars_typed', 0)}/{d.get('vars', 0)}"
                     if d.get("present") else "absent")
        t = c.get("tokens_in_c")
        cells.append(f"{t['pass']}/{t['total']}" if t else "-")
        lines.append("| " + " | ".join(cells) + " |")
    lines.append("")
    lines.append("Totals (four separate layers):")
    for layer in LAYERS:
        s = summary[layer]
        lines.append(f"- {layer}: {s['pass']}/{s['total']}")
    d = summary["dwarf"]
    lines.append(f"- dwarf: present in {d['present_cases']} cases, "
                 f"vars typed {d['vars_typed']}/{d['vars']}, "
                 f"params typed {d['params_typed']}/{d['params']}, "
                 f"returns typed {d['returns_typed']}/{d['functions']}, "
                 f"type decls {d['type_decls']}, "
                 f"globals typed {d['globals_typed']}/{d['globals']}")
    t = summary["tokens_in_c_debug_variants"]
    lines.append(f"- expected DWARF tokens in emitted C (debug variants): "
                 f"{t['pass']}/{t['total']}")
    failures = []
    for c in cases:
        for layer in LAYERS:
            for reason in c["layers"][layer]["reasons"]:
                failures.append(f"- {c['fixture']} {c['variant']} "
                                f"[{layer}] {reason}")
        for inv in c.get("invalid_pairs", []):
            failures.append(f"- {c['fixture']} {c['variant']} "
                            f"[invalid-original] {inv}")
    if failures:
        lines.append("")
        lines.append("Failure / invalid reasons:")
        lines.extend(failures)
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--build-dir", default=os.path.join(ROOT, "build"),
                    help="CMake build dir with libbinoryx_core.a and binoryx CLI")
    ap.add_argument("--cli", default=None, help="binoryx CLI path "
                    "(default: <build-dir>/binoryx)")
    ap.add_argument("--workdir", default=os.path.join(HERE, "work"),
                    help="scratch/output directory for case artefacts")
    ap.add_argument("--fixtures", default=None,
                    help="comma-separated fixture names (default: all)")
    ap.add_argument("--variants", default="O0,O2,O3,O2s",
                    help="comma-separated variants: O0,O2,O3,O2s")
    ap.add_argument("--timeout", type=int, default=60,
                    help="per-case decompile/probe timeout, seconds")
    ap.add_argument("--cc", default=os.environ.get("CC", "gcc"))
    ap.add_argument("--cxx", default=os.environ.get("CXX", "g++"))
    ap.add_argument("--json", default=None, help="write full JSON report here")
    ap.add_argument("--md", default=None, help="write Markdown report here")
    ap.add_argument("--no-fail", action="store_true",
                    help="exit 0 even when a layer fails (measurement run)")
    args = ap.parse_args(argv)

    cli = args.cli or os.path.join(args.build_dir, "binoryx")
    if not os.path.exists(cli):
        raise SystemExit(f"CLI not found at {cli}; build first or pass --cli")
    os.makedirs(args.workdir, exist_ok=True)
    probe, driver = build_probe_and_driver(args.workdir, args.build_dir,
                                           args.cxx, args.cc)

    if args.fixtures:
        fixtures = [f.strip() for f in args.fixtures.split(",") if f.strip()]
    else:
        fixtures = sorted(f[:-2] for f in os.listdir(FIXTURES_DIR)
                          if f.endswith(".c"))
    variants = [v.strip() for v in args.variants.split(",") if v.strip()]
    for v in variants:
        if v not in VARIANTS:
            raise SystemExit(f"unknown variant {v!r} (have {sorted(VARIANTS)})")

    cases = []
    for fixture in fixtures:
        for variant in variants:
            print(f"[{fixture} {variant}]", flush=True)
            cases.append(run_case(fixture, variant, args.workdir, cli,
                                  probe, driver, args.cc, args.timeout))

    summary = summarise(cases)
    report = {"summary": summary, "cases": cases}
    md = markdown(cases, summary)
    print()
    print(md)
    if args.json:
        with open(args.json, "w") as f:
            json.dump(report, f, indent=2)
    if args.md:
        with open(args.md, "w") as f:
            f.write(md)
    failed = any(c["layers"][l]["pass"] < c["layers"][l]["total"]
                 for c in cases for l in LAYERS)
    return 0 if (args.no_fail or not failed) else 1


if __name__ == "__main__":
    sys.exit(main())
