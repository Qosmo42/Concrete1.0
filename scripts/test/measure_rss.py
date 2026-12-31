#!/usr/bin/env python3
"""Run a command and report its peak memory, split into anonymous and
file-backed resident pages.

    python3 scripts/test/measure_rss.py -- ./build/binoryx -i big.so -o out.c

Peak RSS alone does not distinguish "we copied the file into the heap" from
"we mapped it and the pages are reclaimable page cache", so both are reported:

  ru_maxrss     what the kernel charged the process (getrusage, KiB)
  peak_vmrss    highest VmRSS sampled from /proc/<pid>/status
  peak_rssanon  highest RssAnon: private anonymous memory (heap, stacks)
  peak_rssfile  highest RssFile: file-backed resident pages (mmap)

`peak_rssanon` is the number that decides whether a multi-gigabyte input can
be loaded at all in a small container: file-backed pages are evictable, heap is
not.  Sampling is every 5 ms, so very short runs are also caught at exit.
SPDX-License-Identifier: MIT
"""
from __future__ import annotations

import argparse
import os
import resource
import signal
import subprocess
import sys
import time


def read_status(pid):
    out = {}
    try:
        with open(f"/proc/{pid}/status", "r") as f:
            for line in f:
                k, _, v = line.partition(":")
                if k in ("VmRSS", "RssAnon", "RssFile", "VmHWM"):
                    out[k] = int(v.split()[0])
    except (FileNotFoundError, ProcessLookupError, ValueError):
        return None
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", default="")
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    args = ap.parse_args(argv)
    cmd = args.cmd[1:] if args.cmd and args.cmd[0] == "--" else args.cmd
    if not cmd:
        ap.error("no command")

    t0 = time.monotonic()
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    peak = {"VmRSS": 0, "RssAnon": 0, "RssFile": 0, "VmHWM": 0}
    while p.poll() is None:
        st = read_status(p.pid)
        if st:
            for k in peak:
                peak[k] = max(peak[k], st.get(k, 0))
        time.sleep(0.005)
    out, err = p.communicate()
    wall = time.monotonic() - t0
    # ru_maxrss is the kernel's own high-water mark for the waited-for child.
    ru_maxrss = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss

    if p.returncode < 0:
        how = f"killed by signal {signal.Signals(-p.returncode).name}"
    else:
        how = f"exit {p.returncode}"
    label = (args.label + " ") if args.label else ""
    print(f"{label}{how}; wall {wall:.2f}s; "
          f"ru_maxrss {ru_maxrss/1024:.1f} MiB; "
          f"peak_vmrss {peak['VmRSS']/1024:.1f} MiB "
          f"(anon {peak['RssAnon']/1024:.1f} MiB, file {peak['RssFile']/1024:.1f} MiB)")
    if err.strip():
        tail = err.strip().splitlines()[-1]
        print(f"  stderr: {tail[:160]}")
    if out.strip() and os.environ.get("BINORYX_SHOW_STDOUT"):
        print(out.strip()[:2000])
    return 0 if p.returncode == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
