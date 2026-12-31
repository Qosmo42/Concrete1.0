#!/usr/bin/env python3
"""Measure symbol-free function discovery against ground-truth symbol addresses.

For each build variant of tests/strip/big.c and each optimisation level:

  1. build the object with symbols (ground truth);
  2. read the ground-truth function list out of it with readelf (address, size);
  3. remove every symbol from a copy and assert that no defined function symbol
     survives, so the measurement really is on a fully stripped input;
  4. decompile the stripped copy with the engine and take the recovered function
     list from its JSON report;
  5. compare: how many real functions were recovered at their exact start
     address, how many also match the real end boundary, which were missed, and
     which recovered addresses are not real functions (false positives).

Variants:
  exe  static -nostdlib executable with a hand-written _start (x86-64)
  so   shared object, all symbols hidden (x86-64)
  a64  shared object for aarch64-linux-android, all symbols hidden

Nothing here touches tests/run_tests.py: this is a measurement, not a regression
gate, and it needs a compiler plus readelf.

    python3 tests/strip/check_discovery.py                     # exe,so at -O0/-O1
    python3 tests/strip/check_discovery.py --variants exe,so,a64
    python3 tests/strip/check_discovery.py --scale 600 --scale-engine-args "--max-functions 50"

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import struct
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(HERE, "big.c")
START = os.path.join(HERE, "start.S")
TARGET_X86 = "x86_64-linux-gnu"
TARGET_A64 = "aarch64-linux-android"

SHT_SYMTAB, SHT_DYNSYM = 2, 11


def run(cmd, timeout=900, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)


# ---------------------------------------------------------------------------
# Building and stripping
# ---------------------------------------------------------------------------
def build(zig, out, variant, opt, work):
    base = zig + ["cc", "-target", TARGET_A64 if variant == "a64" else TARGET_X86,
                  "-fno-sanitize=all", "-fno-stack-protector", "-nostdlib"]
    if variant == "exe":
        cmd = base + [f"-O{opt}", "-static", "-no-pie", SRC, START, "-o", out]
    else:
        # -fvisibility=hidden keeps every function out of .dynsym and
        # --no-gc-sections keeps the unreferenced ones in .text (the -O1
        # linker would otherwise delete them), so what remains is code with no
        # symbol pointing at it.
        cmd = base + [f"-O{opt}", "-shared", "-fPIC", "-fvisibility=hidden",
                      "-Wl,--no-gc-sections", SRC, "-o", out]
    r = run(cmd, cwd=work)
    if r.returncode != 0:
        raise SystemExit("build failed (%s -O%s):\n%s" % (variant, opt, r.stderr[:2000]))


def null_symbol_sections(path):
    """Remove .symtab/.dynsym by blanking their section headers.

    `strip -s` is the normal way to do this, but the binutils installed here
    only handles x86-64, so a foreign-architecture object is stripped the same
    way a stripper would: the section headers are rewritten to SHT_NULL and the
    symbol bytes are orphaned. Returns the number of sections blanked.
    """
    with open(path, "rb") as f:
        b = bytearray(f.read())
    if b[:4] != b"\x7fELF" or b[4] != 2:
        raise SystemExit("%s: not an ELF64 file" % path)
    e_shoff, = struct.unpack_from("<Q", b, 0x28)
    e_shentsize, e_shnum = struct.unpack_from("<HH", b, 0x3A)
    blanked = 0
    for i in range(e_shnum):
        off = e_shoff + i * e_shentsize
        sh_type, = struct.unpack_from("<I", b, off + 4)
        if sh_type in (SHT_SYMTAB, SHT_DYNSYM):
            struct.pack_into("<I", b, off + 4, 0)          # sh_type = SHT_NULL
            struct.pack_into("<QQQ", b, off + 24, 0, 0, 0)  # offset, size, ...
            blanked += 1
    with open(path, "wb") as f:
        f.write(b)
    return blanked


def strip_all(path):
    """Strip every symbol, and fail loudly if any function symbol survives."""
    r = run(["strip", "-s", path])
    if r.returncode != 0 or func_symbols(path):
        null_symbol_sections(path)
    left = func_symbols(path)
    if left:
        raise SystemExit("%s: symbols survived stripping: %s"
                         % (os.path.basename(path), sorted(left.items())[:3]))


def func_symbols(path):
    """Defined function symbols with a non-zero size: {addr: (size, name)}."""
    out = {}
    for line in run(["readelf", "-sW", path]).stdout.splitlines():
        f = line.split()
        if len(f) < 8 or f[3] != "FUNC" or f[6] == "UND":
            continue
        try:
            value, size = int(f[1], 16), int(f[2])
        except ValueError:
            continue
        if value and size:
            out[value] = (size, f[7])
    return out


def section_of(path, addr):
    for line in run(["readelf", "-SW", path]).stdout.splitlines():
        f = line.split()
        if len(f) < 7 or not f[0].startswith("["):
            continue
        try:
            start, size = int(f[3], 16), int(f[5], 16)
        except (ValueError, IndexError):
            continue
        if start and size and start <= addr < start + size:
            return f[1]
    return ""


# ---------------------------------------------------------------------------
# Measurement
# ---------------------------------------------------------------------------
def summarise(tag, variant, opt, truth, rep, stripped, wall):
    got = {f["address"]: f for f in rep["functions"]}
    matched = sorted(set(got) & set(truth))
    exact = [a for a in matched if got[a]["size"] == truth[a][0]]
    boundary_off = [{"addr": hex(a), "name": truth[a][1], "symbol_size": truth[a][0],
                     "recovered_size": got[a]["size"]}
                    for a in matched if got[a]["size"] != truth[a][0]]
    extra = sorted(set(got) - set(truth))
    # A PLT stub is a thunk, not a function: it is callable, it is not in the
    # symbol table, and the pipeline already names calls to it from .rela.plt.
    thunks = [a for a in extra if section_of(stripped, a).startswith(".plt")]
    false_pos = [a for a in extra if a not in thunks]
    diag = [x["message"] for x in rep["diagnostics"] if x["code"].startswith("discovery.")]
    return {
        "case": tag,
        "variant": variant,
        "opt": opt,
        "real_functions": len(truth),
        "recovered": len(got),
        "matched_start": len(matched),
        "matched_boundary": len(exact),
        "boundary_mismatch": boundary_off,
        "missed_count": len(truth) - len(matched),
        "missed": [{"addr": hex(a), "name": truth[a][1], "size": truth[a][0]}
                   for a in sorted(set(truth) - set(got))][:8],
        "false_positive_count": len(false_pos),
        "false_positive": [{"addr": hex(a), "name": got[a]["name"], "size": got[a]["size"]}
                           for a in false_pos][:8],
        "plt_thunks": [hex(a) for a in thunks],
        "discovery_ms": rep["stats"].get("discovery_ms"),
        "deadline_hit": rep["stats"].get("discovery_deadline_hit"),
        "capped": rep["stats"].get("discovery_capped"),
        "engine_ms": rep["stats"]["elapsed_ms"],
        "wall_s": round(wall, 3),
        "instructions": rep["stats"]["instructions_total"],
        "coverage": round(rep["stats"]["coverage"], 4),
        "complete": rep["stats"]["functions_complete"],
        "discovery_message": diag[0] if diag else "",
    }


def measure(engine, zig, work, variant, opt, env):
    tag = "%s_O%s" % (variant, opt)
    d = os.path.join(work, tag)
    os.makedirs(d, exist_ok=True)
    unstripped = os.path.join(d, "big")
    stripped = os.path.join(d, "big.stripped")
    build(zig, unstripped, variant, opt, work)
    truth = func_symbols(unstripped)
    shutil.copyfile(unstripped, stripped)
    strip_all(stripped)

    t0 = time.time()
    r = run([engine, "-i", stripped, "--json"], env=env)
    wall = time.time() - t0
    if r.returncode != 0:
        raise SystemExit("%s: decompile failed: %s" % (tag, r.stderr[:600]))
    return summarise(tag, variant, opt, truth, json.loads(r.stdout), stripped, wall)


def gen_scale(path, n):
    """Write a synthetic -O0 object with n non-inlined functions.

    This is the shape that broke the first attempt at this feature: a real -O0
    binary with thousands of call targets. Every function calls its neighbour,
    so the candidate set is dense and the cap has to do its job.
    """
    out = ["/* generated: scale test for symbol-free discovery */", "#include <stdint.h>"]
    for i in range(n):
        out.append("__attribute__((noinline, used)) long f%d(long x);" % i)
    for i in range(n):
        out.append("__attribute__((noinline, used)) long f%d(long x) {" % i)
        out.append("    long a = x + %d;" % i)
        out.append("    for (long k = 0; k < 4; ++k) {")
        out.append("        a = a * 3 + k;")
        out.append("        if (a & 1) a ^= 0x5a5a; else a += 7;")
        out.append("    }")
        if i + 1 < n:
            out.append("    a += f%d(a >> 1);" % (i + 1))
        out.append("    return a;")
        out.append("}")
    out.append("int main(void) { return (int)(f0(1) & 0x7f); }")
    with open(path, "w") as f:
        f.write("\n".join(out) + "\n")


def measure_scale(engine, zig, work, n, env, extra):
    d = os.path.join(work, "scale")
    os.makedirs(d, exist_ok=True)
    src = os.path.join(d, "scale.c")
    gen_scale(src, n)
    unstripped = os.path.join(d, "scale")
    stripped = os.path.join(d, "scale.stripped")
    cmd = zig + ["cc", "-target", TARGET_X86, "-O0", "-fno-sanitize=all",
                 "-fno-stack-protector", "-nostdlib", "-shared", "-fPIC",
                 "-fvisibility=hidden", "-Wl,--no-gc-sections", src, "-o", unstripped]
    r = run(cmd, cwd=d)
    if r.returncode != 0:
        raise SystemExit("scale build failed:\n" + r.stderr[:1500])
    truth = func_symbols(unstripped)
    shutil.copyfile(unstripped, stripped)
    strip_all(stripped)

    t0 = time.time()
    r = run([engine, "-i", stripped, "--json"] + extra, env=env)
    wall = time.time() - t0
    if r.returncode != 0:
        raise SystemExit("scale: decompile failed: " + r.stderr[:600])
    tag = "scale_O0_N%d" % n + (" " + " ".join(extra) if extra else "")
    return summarise(tag, "scale", 0, truth, json.loads(r.stdout), stripped, wall)


def check_filters(engine, zig, work, env):
    """Assert that a call into the middle of a function is not a function start.

    tests/strip/filters.S contains an entry point, one real function, a call to
    an instruction boundary inside that function and a call to the middle of one
    of its instructions. The pass must recover exactly two functions.
    """
    d = os.path.join(work, "filters")
    os.makedirs(d, exist_ok=True)
    src = os.path.join(HERE, "filters.S")
    unstripped = os.path.join(d, "filters")
    stripped = os.path.join(d, "filters.stripped")
    cmd = zig + ["cc", "-target", TARGET_X86, "-fno-sanitize=all", "-nostdlib",
                 "-shared", "-fPIC", src, "-o", unstripped]
    r = run(cmd, cwd=d)
    if r.returncode != 0:
        raise SystemExit("filters build failed:\n" + r.stderr[:1500])
    truth = func_symbols(unstripped)          # _start, real_a, and the two traps
    names = {v[1]: k for k, v in truth.items()}
    shutil.copyfile(unstripped, stripped)
    strip_all(stripped)
    r = run([engine, "-i", stripped, "--json"], env=env)
    if r.returncode != 0:
        raise SystemExit("filters: decompile failed: " + r.stderr[:600])
    rep = json.loads(r.stdout)
    got = sorted(f["address"] for f in rep["functions"])
    want = sorted([names["_start"], names["real_a"]])
    msg = [x["message"] for x in rep["diagnostics"] if x["code"] == "discovery.stripped"]
    ok = (got == want
          and names["interior_label"] not in got
          and names["mid_insn"] not in got
          and "rejected 1 mid-instruction, 1 interior boundary" in (msg[0] if msg else ""))
    print("filters  %s  recovered=%s expected=%s"
          % ("PASS" if ok else "FAIL", [hex(a) for a in got], [hex(a) for a in want]))
    print("         interior label @%s and mid-instruction @%s %s"
          % (hex(names["interior_label"]), hex(names["mid_insn"]),
             "rejected" if ok else "WRONGLY ACCEPTED"))
    print("         %s" % (msg[0] if msg else "(no discovery diagnostic)"))
    return {"case": "filters", "pass": ok,
            "recovered": [hex(a) for a in got],
            "expected": [hex(a) for a in want],
            "discovery_message": msg[0] if msg else ""}


def null_symtab_only(path):
    """Blank only .symtab, keeping .dynsym: the real `strip -s` result on a
    shared library, where exports survive and internal functions do not."""
    with open(path, "rb") as f:
        b = bytearray(f.read())
    e_shoff, = struct.unpack_from("<Q", b, 0x28)
    e_shentsize, e_shnum = struct.unpack_from("<HH", b, 0x3A)
    for i in range(e_shnum):
        off = e_shoff + i * e_shentsize
        sh_type, = struct.unpack_from("<I", b, off + 4)
        if sh_type == SHT_SYMTAB:
            struct.pack_into("<I", b, off + 4, 0)
            struct.pack_into("<QQQ", b, off + 24, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b)


def check_prelude(engine, zig, work, env):
    """Dynsym-only, no .eh_frame: one function per evidence class.

    tests/strip/prelude.c: called_fn (call target), table_fn (.rodata
    function-pointer table), orphan_fn (prologue prelude only), exported_fn
    (the sole .dynsym export). Before the rizin-inspired pass this recovered
    only the export on x86-64: any dynamic symbol suppressed discovery, the
    pointer scan skipped .rodata, and nothing scanned for preludes.
    """
    rows = []
    for variant, target in (("prelude_x86_64", TARGET_X86), ("prelude_a64", TARGET_A64)):
        d = os.path.join(work, variant)
        os.makedirs(d, exist_ok=True)
        unstripped = os.path.join(d, "prelude.so")
        stripped = os.path.join(d, "prelude.stripped.so")
        cmd = zig + ["cc", "-target", target, "-O1", "-shared", "-fPIC",
                     "-fvisibility=hidden", "-fno-sanitize=all",
                     "-fno-stack-protector", "-nostdlib",
                     "-fno-asynchronous-unwind-tables", "-fno-unwind-tables",
                     "-Wl,--no-gc-sections",
                     os.path.join(HERE, "prelude.c"), "-o", unstripped]
        r = run(cmd, cwd=d)
        if r.returncode != 0:
            raise SystemExit("prelude build failed: " + r.stderr[:1500])
        truth = func_symbols(unstripped)
        shutil.copyfile(unstripped, stripped)
        null_symtab_only(stripped)
        t0 = time.time()
        r = run([engine, "-i", stripped, "--json"], env=env)
        if r.returncode != 0:
            raise SystemExit("prelude decompile failed: " + r.stderr[:600])
        row = summarise(variant, variant, 1, truth, json.loads(r.stdout),
                        stripped, time.time() - t0)
        row["pass"] = (row["matched_start"] == row["real_functions"]
                       and row["false_positive_count"] == 0)
        print("%-34s real=%-5d found=%-5d start=%-5d boundary=%-5d fp=%-3d miss=%-5d %s"
              % (variant, row["real_functions"], row["recovered"],
                 row["matched_start"], row["matched_boundary"],
                 row["false_positive_count"], row["missed_count"],
                 "PASS" if row["pass"] else "FAIL"))
        if row["missed"]:
            print("      missed: %s" % ", ".join("%s@%s" % (m["name"], m["addr"])
                                                 for m in row["missed"]))
        print("      %s" % row["discovery_message"])
        rows.append(row)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--zig", default=sys.executable + " -m ziglang")
    ap.add_argument("--work", default=os.path.join(ROOT, "build", "striptest"))
    ap.add_argument("--variants", default="exe,so")
    ap.add_argument("--opts", default="0,1")
    ap.add_argument("--scale", default="",
                    help="comma separated function counts for the synthetic scale test")
    ap.add_argument("--scale-engine-args", default="",
                    help="extra engine arguments for the scale test")
    ap.add_argument("--json", default="")
    ap.add_argument("--filters", action="store_true",
                    help="also check that a call into a function's interior is rejected")
    ap.add_argument("--prelude", action="store_true",
                    help="also check dynsym-only/no-eh_frame discovery (prelude.c)")
    args = ap.parse_args()

    zig = args.zig.split()
    os.makedirs(args.work, exist_ok=True)
    env = dict(os.environ)
    libdir = os.environ.get("CAPSTONE_LIB_DIR", "")
    if libdir:
        env["LD_LIBRARY_PATH"] = libdir + (":" + env["LD_LIBRARY_PATH"]
                                          if env.get("LD_LIBRARY_PATH") else "")

    jobs = []
    if args.scale:
        for n in [int(x) for x in args.scale.split(",") if x.strip()]:
            jobs.append(("scale", n, args.scale_engine_args.split() if args.scale_engine_args else []))
    for variant in [v for v in args.variants.split(",") if v]:
        for opt in [o for o in args.opts.split(",") if o]:
            jobs.append((variant, opt, []))

    rows = []
    if args.filters:
        rows.append(check_filters(args.engine, zig, args.work, env))
    if args.prelude:
        rows.extend(check_prelude(args.engine, zig, args.work, env))
    for variant, opt, extra in jobs:
        if variant == "scale":
            row = measure_scale(args.engine, zig, args.work, opt, env, extra)
        else:
            row = measure(args.engine, zig, args.work, variant, opt, env)
        rows.append(row)
        print("%-34s real=%-5d found=%-5d start=%-5d boundary=%-5d fp=%-3d miss=%-5d "
              "discovery=%8.1fms wall=%6.2fs%s%s"
              % (row["case"], row["real_functions"], row["recovered"],
                 row["matched_start"], row["matched_boundary"],
                 row["false_positive_count"], row["missed_count"],
                 row["discovery_ms"] or 0.0, row["wall_s"],
                 " [capped]" if row["capped"] else "",
                 " [deadline]" if row["deadline_hit"] else ""))
        if row["missed"]:
            print("      missed: %s" % ", ".join("%s@%s" % (m["name"], m["addr"])
                                                 for m in row["missed"]))
        if row["false_positive"]:
            print("      false positives: %s" % ", ".join("%s@%s" % (m["name"], m["addr"])
                                                         for m in row["false_positive"]))
        print("      %s" % row["discovery_message"])

    if args.json:
        with open(args.json, "w") as f:
            json.dump(rows, f, indent=2)
        print("\nwrote %s" % args.json)
    return 0


if __name__ == "__main__":
    sys.exit(main())
