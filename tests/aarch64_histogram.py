#!/usr/bin/env python3
"""AArch64 unlifted-instruction histogram over a corpus (root-cause attribution).

Usage: python3 tests/aarch64_histogram.py --dir <directory of .so files> [--detail out.txt]

This is the measurement tool behind docs/ARM64D.md: it reports, per mnemonic, how
many instructions the AArch64 lifter could not model, and the engine's own
instruction coverage. Point it at a directory of aarch64 objects (for the source
fixtures, build them the way tests/run_aarch64_exec.py does).

The lifter reports each instruction it cannot model twice (once from the
instruction handler, once from the block driver) and a *third* time at a later
branch whose flags it could not derive. Counting raw diagnostics therefore
double-counts and blames branches for an earlier instruction. This script
parses the mnemonic out of the message, de-duplicates per (function, address),
and lists the flag-dependent branches separately as a consequence.
"""
import argparse, collections, json, os, re, struct, subprocess
import capstone

ROOT = os.environ.get("BINORYX_ROOT", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENGINE = os.path.join(ROOT, "build", "binoryx")
INSN_RE = re.compile(r"^(?:unsupported|unmodelled) (?:vector )?instruction '([a-z0-9.]+)'")

def sections(path):
    d = open(path, 'rb').read()
    e_shoff = struct.unpack_from('<Q', d, 0x28)[0]
    es = struct.unpack_from('<H', d, 0x3a)[0]
    n = struct.unpack_from('<H', d, 0x3c)[0]
    si = struct.unpack_from('<H', d, 0x3e)[0]
    sh = lambda i: struct.unpack_from('<IIQQQQ', d, e_shoff + i * es)
    _, _, _, _, stroff, _ = sh(si)
    out = {}
    for i in range(n):
        name, typ, flags, addr, off, size = sh(i)
        nm = d[stroff + name:d.index(b'\0', stroff + name)].decode()
        out[nm] = (addr, off, size, typ)
    return d, out

_md = capstone.Cs(capstone.CS_ARCH_ARM64, capstone.CS_MODE_ARM)
def insn_at(path, addr, cache={}):
    if path not in cache:
        cache[path] = sections(path)
    d, sec = cache[path]
    for nm, (a, o, s, t) in sec.items():
        if t == 1 and a <= addr < a + s:
            for i in _md.disasm(d[o + (addr - a):o + (addr - a) + 4], addr):
                return i.mnemonic, i.op_str
    return '?', '?'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--json-out", default="")
    ap.add_argument("--detail", default="", help="write per-site detail to this file")
    args = ap.parse_args()
    hist, detail = collections.Counter(), []
    covs, tot_insn, tot_complete = [], 0, 0
    files = sorted(f for f in os.listdir(args.dir) if f.endswith('.so'))
    for f in files:
        p = os.path.join(args.dir, f)
        r = subprocess.run([ENGINE, "-i", p, "--json"], capture_output=True, text=True, timeout=600)
        if r.returncode != 0:
            print("decompile failed:", f); continue
        rep = json.loads(r.stdout)
        st = rep["stats"]
        covs.append((f, st["coverage"], st["functions_complete"], st["functions_total"]))
        tot_insn += st["instructions_total"]
        tot_complete += round(st["coverage"] * st["instructions_total"])
        seen, flagbr = set(), 0
        for dg in rep["diagnostics"]:
            if dg.get("code") != "lift.incomplete":
                continue
            m = INSN_RE.match(dg["message"])
            if not m:
                if "flags" in dg["message"]:
                    flagbr += 1
                continue
            key = (f, dg["address"], m.group(1))
            if key in seen:
                continue
            seen.add(key)
            hist[m.group(1)] += 1
            mn, ops = insn_at(p, dg["address"])
            detail.append((f, hex(dg["address"]), m.group(1), ops, dg["message"]))
        hist["<flag-dependent branch>"] += flagbr
    print("\n== unlifted instructions, root cause (%d objects) ==" % len(files))
    for mn, c in hist.most_common(80):
        print("  %-24s %5d" % (mn, c))
    print("\n== coverage ==")
    for f, c, cc, tt in covs:
        if c < 1.0:
            print("  %-30s cov %6.2f%%  %d/%d funcs complete" % (f, c * 100, cc, tt))
    print("  TOTAL %d instrs, %d in complete functions -> %.2f%%"
          % (tot_insn, tot_complete, 100.0 * tot_complete / tot_insn if tot_insn else 0))
    if args.json_out:
        json.dump({"hist": hist, "coverage": 100.0 * tot_complete / tot_insn,
                   "per_file": covs}, open(args.json_out, "w"), indent=1)
    if args.detail:
        with open(args.detail, "w") as fh:
            for row in detail:
                fh.write("%-28s %-12s %-14s %-40s %s\n" % row)

main()
