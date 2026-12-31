"""Command line entry point: ``python -m binoryx``.

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import threading
import time

from .decompiler import Decompiler


def _fmt_eta(seconds: float) -> str:
    seconds = max(0, int(round(seconds)))
    if seconds < 60:
        return "0:%02d" % seconds
    return "%d:%02d" % (seconds // 60, seconds % 60)


class ProgressBar:
    """pip-style progress bar on stderr.

    The engine reports (done, total) in function-passes: every candidate
    function is processed twice, so total == 2 * functions and the
    percentage is a real fraction of that work. On a terminal the bar is
    redrawn in place; forced on into a pipe it prints one line per 10%.
    """

    def __init__(self, enabled: bool):
        self.enabled = enabled
        self.tty = sys.stderr.isatty()
        self._lock = threading.Lock()
        self._start = time.monotonic()
        self._last_draw = 0.0
        self._last_bucket = -1
        self._drew = False
        self._saw_total = False

    def _bar(self, pct: int, width: int = 32) -> str:
        filled = (pct * width) // 100
        if filled >= width:
            return "━" * width
        return "━" * filled + "╸" + "─" * (width - filled - 1)

    def start(self) -> None:
        if not self.enabled:
            return
        self._start = time.monotonic()
        if self.tty:
            sys.stderr.write("\r\033[K%s   --%%  loading / discovering functions"
                             % self._bar(0))
            sys.stderr.flush()
            self._drew = True
        else:
            sys.stderr.write("progress: loading / discovering functions\n")
            sys.stderr.flush()

    def __call__(self, done: int, total: int) -> None:
        if not self.enabled or total <= 0:
            return
        with self._lock:
            self._saw_total = True
            pct = (done * 100) // total
            now = time.monotonic()
            elapsed = now - self._start
            eta = (elapsed / done * (total - done)) if done > 0 else 0.0
            functions = total // 2
            line = "%s %3d%%  %d/%d  eta %s  (%d functions)" % (
                self._bar(pct), pct, done, total, _fmt_eta(eta), functions)
            if self.tty:
                if done < total and now - self._last_draw < 0.05:
                    return
                self._last_draw = now
                cols = shutil.get_terminal_size((80, 24)).columns
                sys.stderr.write("\r\033[K" + line[: max(20, cols - 1)])
                sys.stderr.flush()
                self._drew = True
            else:
                bucket = pct // 10
                if bucket == self._last_bucket and done < total:
                    return
                self._last_bucket = bucket
                sys.stderr.write("progress: " + line + "\n")
                sys.stderr.flush()

    def finish(self, clear: bool = False) -> None:
        if not self.enabled or not self.tty or not self._drew:
            return
        with self._lock:
            sys.stderr.write("\r\033[K" if (clear or not self._saw_total) else "\n")
            sys.stderr.flush()
            self._drew = False


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="binoryx", description="BINORYX binary to C decompiler")
    ap.add_argument("-i", "--input", required=False, help="input binary")
    ap.add_argument("-o", "--output", help="write the reconstructed C here")
    ap.add_argument("--arch", default="auto")
    ap.add_argument("--format", default="c")
    ap.add_argument("--optimization", default="balanced")
    ap.add_argument("--symbols", default="auto")
    ap.add_argument("-j", "--jobs", default="1",
                    help="worker threads for the per-function passes (e.g. -j4, -j 4, --jobs 4)")
    ap.add_argument("--annotate", action="store_true",
                    help="add provenance/analysis comments (default: plain C only)")
    ap.add_argument("--progress", dest="progress", action="store_true", default=None,
                    help="show the progress bar on stderr even when it is not a terminal")
    ap.add_argument("--no-progress", dest="progress", action="store_false",
                    help="never show the progress bar")
    ap.add_argument("--info", action="store_true")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--capabilities", action="store_true")
    ap.add_argument("--version", action="store_true")
    args = ap.parse_args(argv)

    if args.version:
        print(Decompiler().version)
        return 0

    if args.capabilities:
        print(json.dumps(Decompiler().capabilities(), indent=2))
        return 0

    if not args.input:
        ap.print_help()
        return 2

    with Decompiler(
        arch=args.arch,
        format=args.format,
        optimization=args.optimization,
        symbols=args.symbols,
        jobs=args.jobs,
        annotate=args.annotate,
    ) as engine:
        # Default: bar on a terminal only, like pip; --progress forces it,
        # --no-progress hides it. Progress never goes to stdout/the output.
        show = args.progress if args.progress is not None else sys.stderr.isatty()
        bar = ProgressBar(bool(show))
        if show and not engine.set_progress(bar):
            bar.enabled = False
        bar.start()
        try:
            result = engine.decompile(args.input, args.output)
        except Exception:
            bar.finish(clear=True)
            raise
        bar.finish(clear=not result.ok)
        if not result.ok:
            print("error: %s: %s" % (result.error_code, result.error_message), file=sys.stderr)
            return 1
        if args.json:
            print(json.dumps({
                "arch": result.arch,
                "format": result.format,
                "stats": result.stats.__dict__,
                "functions": [f.__dict__ for f in result.functions],
            }, indent=2))
        elif args.info:
            print("input:      %s" % args.input)
            print("format:     %s" % result.format)
            print("arch:       %s" % result.arch)
            print("functions:  %d (%d complete)"
                  % (result.stats.functions_total, result.stats.functions_complete))
            print("instrs:     %d" % result.stats.instructions_total)
            print("coverage:   %.1f%%" % (result.stats.coverage * 100))
            print("warnings:   %d" % result.stats.warnings)
            print("time:       %.1f ms" % result.stats.elapsed_ms)
        elif not args.output:
            sys.stdout.write(result.source)
        else:
            print("wrote %s (%d functions, %.1f ms)"
                  % (args.output, result.stats.functions_total, result.stats.elapsed_ms))
    return 0


if __name__ == "__main__":
    sys.exit(main())
