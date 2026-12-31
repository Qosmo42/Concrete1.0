#!/usr/bin/env python3
"""BINORYX call-graph test.

Compiles a small fixture with a known call graph at O0 and O2 and checks
the `--call-graph` output against it:

    main -> a, b, rec, via, printf (import)
    a -> c,  b -> c,  rec -> rec (recursive), rec -> c
    sw -> a, b, c  through a switch jump table (notrack jmp at O2)
    via -> ???   indirect call through a parameter: must be reported
                 unresolved with a named reason, never an invented edge
    main -> c    indirect through a global function pointer whose slot
                 a relocation names: must resolve

Also validates the JSON (parsed) and DOT renderings, the --help entry,
rejection of a bad format, and -- when present -- that /bin/ls (stripped,
discovery path) completes well inside a timeout with a non-empty graph.
Exact /bin/ls counts are reported, not asserted: they depend on the
system binary.

Usage (from the repository root, after building the engine):

  cmake -S . -B build && cmake --build build -j4
  python3 tests/call_graph/run_call_graph.py --build-dir build

Exit code is 1 when any check fails.

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

FIXTURE = r"""
#include <stdio.h>
__attribute__((noinline)) int c(int x){ return x*3+1; }
__attribute__((noinline)) int a(int x){ return c(x)+1; }
__attribute__((noinline)) int b(int x){ return c(x+2)+2; }
__attribute__((noinline)) int rec(int n){ if(n<=0) return 0; return rec(n-1)+c(n); }
__attribute__((noinline)) int via(int (*fp)(int), int x){ return fp(x)+1; }
__attribute__((noinline)) int sw(int x){
  switch(x&15){
    case 0: return a(x); case 1: return b(x); case 2: return c(x);
    case 3: return a(x+1); case 4: return b(x+1); case 5: return c(x+1);
    case 6: return a(x+2); case 7: return b(x+2); case 8: return c(x+2);
    case 9: return a(x+3); case 10: return b(x+3); case 11: return c(x+3);
    case 12: return a(x+4); case 13: return b(x+4); case 14: return c(x+4);
    default: return a(x+5);
  }
}
int (*gfp)(int) = c;
int main(int argc, char**argv){
    int x = argc + 5;
    int r = a(x) + b(x) + rec(4) + sw(x);
    r += via(c, x);
    r += gfp(x);
    int (*lfp)(int) = c;
    r += lfp(x);
    printf("%d %s\n", r, argv[0]);
    return r & 1;
}
"""

REQUIRED_EDGES = {
    ("main", "a"), ("main", "b"), ("a", "c"), ("b", "c"),
    ("main", "rec"), ("rec", "rec"), ("rec", "c"), ("main", "via"),
    ("main", "sw"), ("sw", "a"), ("sw", "b"), ("sw", "c"),
}

FAILURES: list[str] = []


def check(cond: bool, label: str) -> None:
    print(("  ok   " if cond else "  FAIL ") + label)
    if not cond:
        FAILURES.append(label)


def run(cmd: list[str], timeout: float) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def graph_json(binoryx: str, binary: str, timeout: float = 60) -> dict:
    p = run([binoryx, "-i", binary, "--call-graph=json"], timeout)
    if p.returncode != 0:
        raise RuntimeError(f"call-graph failed on {binary}: {p.stderr.strip()}")
    return json.loads(p.stdout)


def check_fixture(binoryx: str, binary: str, opt: str) -> None:
    print(f"fixture O{opt}: {binary}")
    g = graph_json(binoryx, binary)
    st = g["stats"]
    edges = {(e["caller"], e["callee"]): e for e in g["edges"]}
    print(f"  stats: functions={st['functions']} nodes={st['nodes']} "
          f"edges={st['edges']} sites={st['call_sites']} "
          f"(direct {st['direct_sites']}, tail {st['tail_sites']}, "
          f"indirect {st['indirect_sites']}: resolved "
          f"{st['indirect_resolved_sites']}, unresolved "
          f"{st['indirect_unresolved_sites']}) external="
          f"{st['external_callees']} recursive={st['recursive_edges']}")
    missing = REQUIRED_EDGES - set(edges)
    check(not missing, f"O{opt} required edges present"
          + (f" (missing {sorted(missing)})" if missing else ""))
    check(edges.get(("rec", "rec"), {}).get("recursive") is True,
          f"O{opt} rec->rec marked recursive")
    printf = [e for (caller, callee), e in edges.items()
              if caller == "main" and callee.startswith(("printf", "__printf"))]
    check(bool(printf) and printf[0]["callee_kind"] == "external",
          f"O{opt} main->printf external edge"
          f" (found {[e['callee'] for e in printf]})")
    main_c = edges.get(("main", "c"))
    check(main_c is not None and main_c["indirect_sites"] >= 1,
          f"O{opt} main->c resolved indirect (global function pointer)")
    via_unresolved = [u for u in g["unresolved"]
                      if u["caller"] == "via" and u["kind"] == "indirect"]
    check(bool(via_unresolved) and all(u["reason"] for u in via_unresolved),
          f"O{opt} via indirect call unresolved with named reason"
          f" ({[u['reason'] for u in via_unresolved]})")
    check(not any(caller == "via" for caller, _ in edges),
          f"O{opt} no invented edge out of via")
    check(st["edges"] == len(g["edges"]) and st["nodes"] == len(g["nodes"]),
          f"O{opt} stats agree with node/edge lists")
    check(st["call_sites"] == st["direct_sites"] + st["tail_sites"]
          + st["indirect_sites"],
          f"O{opt} call sites partition by kind")

    dot = run([binoryx, "-i", binary, "--call-graph=dot"], 60).stdout
    check(dot.startswith("digraph call_graph {")
          and dot.rstrip().endswith("}") and " -> " in dot,
          f"O{opt} DOT rendering shape")
    text = run([binoryx, "-i", binary, "--call-graph"], 60).stdout
    check("main" in text and "->" in text and "unresolved" in text,
          f"O{opt} text rendering mentions edges and unresolved sites")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--build-dir", default=os.path.join(ROOT, "build"))
    ap.add_argument("--binoryx", default=None,
                    help="path to the binoryx CLI (default: <build-dir>/binoryx)")
    ap.add_argument("--cc", default=os.environ.get("CC", "gcc"))
    ap.add_argument("--skip-ls", action="store_true",
                    help="skip the /bin/ls smoke check")
    args = ap.parse_args()
    binoryx = args.binoryx or os.path.join(args.build_dir, "binoryx")
    if not os.path.isfile(binoryx):
        print(f"error: binoryx CLI not found at {binoryx}", file=sys.stderr)
        return 2

    help_out = run([binoryx, "--help"], 30).stdout
    check("--call-graph" in help_out, "--help mentions --call-graph")
    bad = run([binoryx, "-i", binoryx, "--call-graph=bogus"], 30)
    check(bad.returncode == 2, "bad --call-graph format rejected (exit 2)")

    with tempfile.TemporaryDirectory(prefix="binoryx-call-graph-") as td:
        src = os.path.join(td, "fixture.c")
        with open(src, "w") as f:
            f.write(FIXTURE)
        for opt in ("0", "2"):
            binary = os.path.join(td, f"fixture_O{opt}")
            # FORTIFY off so the import is printf itself, not __printf_chk.
            p = run([args.cc, f"-O{opt}", "-U_FORTIFY_SOURCE",
                     "-D_FORTIFY_SOURCE=0", "-o", binary, src], 60)
            if p.returncode != 0:
                print(f"error: fixture compile failed: {p.stderr}",
                      file=sys.stderr)
                return 2
            check_fixture(binoryx, binary, opt)

    if not args.skip_ls and os.path.isfile("/bin/ls"):
        print("/bin/ls (stripped; counts reported, not asserted)")
        t0 = time.monotonic()
        g = graph_json(binoryx, "/bin/ls", timeout=120)
        elapsed = time.monotonic() - t0
        st = g["stats"]
        print(f"  functions={st['functions']} nodes={st['nodes']} "
              f"edges={st['edges']} sites={st['call_sites']} "
              f"indirect unresolved={st['indirect_unresolved_sites']} "
              f"external={st['external_callees']} "
              f"recursive={st['recursive_edges']} in {elapsed:.2f}s")
        check(st["functions"] > 0 and st["edges"] > 0,
              "/bin/ls graph non-empty")
        check(elapsed < 120, "/bin/ls inside 120s timeout")

    if FAILURES:
        print(f"\n{len(FAILURES)} check(s) failed")
        return 1
    print("\nall call-graph checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
