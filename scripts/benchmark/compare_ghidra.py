#!/usr/bin/env python3
"""Measured BINORYX vs Ghidra comparison on the same binaries.

This is the harness behind docs/COMPARISON.md. It runs both tools, for real,
on each input binary and records only what it measures:

  * function discovery (count; Ghidra thunks/externals reported separately)
  * decompilation success (BINORYX complete functions; Ghidra functions the
    decompiler returns C for)
  * wall-clock time for the whole run (process start to exit)
  * output size (lines) and whether the output passes `gcc -fsyntax-only`
    as a standalone translation unit -- BINORYX aims for that, Ghidra
    pseudocode does not, and the table says so rather than scoring it as a
    defect
  * known-plaintext recovery: pass --secret TEXT (repeatable) for strings
    planted in a fixture; the harness greps both outputs for them

Nothing here is estimated. If a tool times out or fails, the row says so.

Usage:
    python3 scripts/benchmark/compare_ghidra.py \
        --binoryx build/binoryx \
        --ghidra "$GHIDRA_INSTALL_DIR/support/analyzeHeadless" \
        /bin/cat /bin/ls examples/cython_x86_64.so

    # with planted secrets:
    python3 scripts/benchmark/compare_ghidra.py --secret 'hunter2' fixture.so

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time

# GhidraScript (Java) run via analyzeHeadless -postScript. Writes key=value
# metrics to args[0], concatenated pseudocode to args[1], defined strings to
# args[2]. Kept dependency-free against the public Ghidra API.
GHIDRA_SCRIPT = r"""
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.program.model.listing.Data;
import ghidra.program.model.listing.Function;
import ghidra.program.model.listing.FunctionIterator;
import java.io.FileWriter;
import java.io.PrintWriter;

public class BinoryxCompare extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] args = getScriptArgs();
        PrintWriter metrics = new PrintWriter(new FileWriter(args[0]));
        PrintWriter pseudo = new PrintWriter(new FileWriter(args[1]));
        PrintWriter strings = new PrintWriter(new FileWriter(args[2]));

        int total = 0, external = 0, thunk = 0, decompiled = 0, failed = 0;
        long pseudoLines = 0;
        DecompInterface decomp = new DecompInterface();
        decomp.openProgram(currentProgram);
        FunctionIterator it = currentProgram.getFunctionManager().getFunctions(true);
        while (it.hasNext()) {
            if (monitor.isCancelled()) break;
            Function fn = it.next();
            total++;
            if (fn.isExternal()) { external++; continue; }
            if (fn.isThunk()) { thunk++; continue; }
            DecompileResults res = decomp.decompileFunction(fn, 10, monitor);
            if (res != null && res.decompileCompleted()
                    && res.getDecompiledFunction() != null) {
                String c = res.getDecompiledFunction().getC();
                decompiled++;
                pseudoLines += c.lines().count();
                pseudo.println(c);
            } else {
                failed++;
            }
        }
        decomp.dispose();

        int definedStrings = 0;
        for (Data data : currentProgram.getListing().getDefinedData(true)) {
            Object value = data.getValue();
            if (value instanceof String) {
                definedStrings++;
                strings.println((String) value);
            }
        }

        metrics.println("functions_total=" + total);
        metrics.println("functions_external=" + external);
        metrics.println("functions_thunk=" + thunk);
        metrics.println("functions_decompiled=" + decompiled);
        metrics.println("functions_failed=" + failed);
        metrics.println("pseudocode_lines=" + pseudoLines);
        metrics.println("defined_strings=" + definedStrings);
        metrics.close();
        pseudo.close();
        strings.close();
    }
}
"""


def run_timed(cmd, timeout, env=None):
    start = time.monotonic()
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True,
                              timeout=timeout, env=env)
        return proc, time.monotonic() - start, None
    except subprocess.TimeoutExpired as exc:
        return exc, time.monotonic() - start, "timeout after %ds" % timeout


def syntax_check(path):
    """gcc -fsyntax-only; returns (ok, first error line or '')."""
    proc = subprocess.run(["gcc", "-fsyntax-only", "-std=c11", path],
                          capture_output=True, text=True)
    if proc.returncode == 0:
        return True, ""
    first = ""
    for line in proc.stderr.splitlines():
        if "error:" in line:
            first = line.strip()
            break
    return False, first


def count_secrets(paths, secrets):
    found = []
    blob = ""
    for path in paths:
        try:
            with open(path, errors="replace") as fh:
                blob += fh.read()
        except OSError:
            pass
    for secret in secrets:
        if secret and secret in blob:
            found.append(secret)
    return found


def measure_binoryx(binary, binoryx, workdir, secrets, timeout):
    out_c = os.path.join(workdir, "binoryx.c")
    proc, elapsed, err = run_timed(
        [binoryx, "-i", binary, "-o", out_c, "--json", "-j", "4"], timeout)
    row = {"tool": "BINORYX", "seconds": round(elapsed, 2), "error": err}
    if err:
        return row
    try:
        report = json.loads(proc.stdout)
        stats = report.get("stats", {})
        row["functions_total"] = stats.get("functions_total")
        row["functions_complete"] = stats.get("functions_complete")
        row["coverage"] = stats.get("coverage")
        row["instructions_total"] = stats.get("instructions_total")
    except (ValueError, AttributeError):
        row["error"] = "no JSON report (rc=%s): %s" % (
            proc.returncode, proc.stderr.strip()[-300:])
    if os.path.exists(out_c):
        with open(out_c, errors="replace") as fh:
            text = fh.read()
        row["output_lines"] = text.count("\n")
        row["goto_count"] = text.count("goto ")
        # unique decrypted_* definitions, not every use of the name
        row["decrypted_claims"] = len(set(re.findall(r"decrypted_[0-9a-f]+", text)))
        ok, first_err = syntax_check(out_c)
        row["gcc_syntax_only"] = ok
        row["gcc_first_error"] = first_err
        row["secrets_found"] = count_secrets([out_c], secrets)
    return row


def measure_ghidra(binary, analyze_headless, workdir, secrets, timeout):
    script_dir = os.path.join(workdir, "ghidra-scripts")
    project_dir = os.path.join(workdir, "ghidra-project")
    os.makedirs(script_dir, exist_ok=True)
    os.makedirs(project_dir, exist_ok=True)
    with open(os.path.join(script_dir, "BinoryxCompare.java"), "w") as fh:
        fh.write(GHIDRA_SCRIPT)
    metrics = os.path.join(workdir, "ghidra-metrics.txt")
    pseudo = os.path.join(workdir, "ghidra.c")
    strings = os.path.join(workdir, "ghidra-strings.txt")
    proc, elapsed, err = run_timed(
        [analyze_headless, project_dir, "compare", "-import", binary,
         "-scriptPath", script_dir,
         "-postScript", "BinoryxCompare.java", metrics, pseudo, strings,
         "-deleteProject"],
        timeout)
    row = {"tool": "Ghidra", "seconds": round(elapsed, 2), "error": err}
    if err:
        return row
    if not os.path.exists(metrics):
        tail = (proc.stdout + proc.stderr).strip()[-500:]
        row["error"] = "no metrics file (rc=%s): %s" % (proc.returncode, tail)
        return row
    with open(metrics) as fh:
        for line in fh:
            key, _, value = line.strip().partition("=")
            try:
                row[key] = int(value)
            except ValueError:
                row[key] = value
    if os.path.exists(pseudo):
        ok, first_err = syntax_check(pseudo)
        row["gcc_syntax_only"] = ok
        row["gcc_first_error"] = first_err
        row["secrets_found"] = count_secrets([pseudo, strings], secrets)
    return row


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("binaries", nargs="+", help="binaries to compare on")
    ap.add_argument("--binoryx", default="build/binoryx",
                    help="path to the binoryx CLI (default: build/binoryx)")
    ap.add_argument("--ghidra", default=os.environ.get("ANALYZE_HEADLESS", ""),
                    help="path to Ghidra's analyzeHeadless")
    ap.add_argument("--secret", action="append", default=[],
                    help="known plaintext planted in a fixture (repeatable)")
    ap.add_argument("--binoryx-timeout", type=int, default=600)
    ap.add_argument("--ghidra-timeout", type=int, default=1200)
    ap.add_argument("--json-out", help="also write raw rows as JSON here")
    args = ap.parse_args(argv)

    if not args.ghidra:
        print("error: --ghidra /path/to/analyzeHeadless is required",
              file=sys.stderr)
        return 2

    rows = []
    for binary in args.binaries:
        binary = os.path.abspath(binary)
        print("== %s (%d bytes)" % (binary, os.path.getsize(binary)),
              file=sys.stderr)
        with tempfile.TemporaryDirectory(prefix="binoryx-compare-") as workdir:
            for measure, tool_args in (
                (measure_binoryx, (args.binoryx, args.binoryx_timeout)),
                (measure_ghidra, (args.ghidra, args.ghidra_timeout)),
            ):
                exe, timeout = tool_args
                row = measure(binary, exe, workdir, args.secret, timeout)
                row["binary"] = binary
                row["binary_bytes"] = os.path.getsize(binary)
                rows.append(row)
                print(json.dumps(row, indent=2))
    if args.json_out:
        with open(args.json_out, "w") as fh:
            json.dump(rows, fh, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
