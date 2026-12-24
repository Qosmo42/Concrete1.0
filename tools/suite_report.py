"""Runs the whole test suite and records every test's outcome, so failures on Windows and macOS can be classified.

Each test module runs in its own process. A test that runs longer than --test-timeout is stopped with a stack dump
(Python's faulthandler) and marked "hung"; the rest of its module then runs in a new process. Tests that never ran
because a class or module setup failed are marked "not_run"; a test during which the process ended is "crashed". Nothing here changes how a test passes or fails.

    python tools/suite_report.py --out suite-report [--jobs 3] [--test-timeout 120] [tests.test_x ...]

Writes OUT/results.jsonl (one line per test), OUT/summary.json and OUT/summary.md. Exit code is always 0 unless the
reporter itself breaks: it reports; CI jobs that must pass run the tests themselves.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import faulthandler
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import traceback
import unittest

ROOT = Path(__file__).resolve().parent.parent
STATUSES = ("pass", "fail", "error", "skip", "expected_failure", "unexpected_success", "hung", "crashed",
            "not_run")


def _flatten(suite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from _flatten(item)
        else:
            yield item


def _load(module: str):
    return list(_flatten(unittest.defaultTestLoader.loadTestsFromName(module)))


class _Recorder(unittest.TestResult):
    def __init__(self, out, timeout):
        super().__init__()
        self.out, self.timeout, self.t0 = out, timeout, 0.0

    def _write(self, test, status, err=None, reason=""):
        rec = {"id": test.id(), "status": status, "seconds": round(time.monotonic() - self.t0, 3) if self.t0 else 0.0}
        if err is not None:
            lines = "".join(traceback.format_exception(*err)).rstrip().splitlines()
            rec["message"] = (lines[-1] if lines else "")[:400]
            rec["traceback"] = "\n".join(lines[-25:])[-4000:]
        if reason:
            rec["message"] = str(reason)[:400]
        self.out.write(json.dumps(rec) + "\n")
        self.out.flush()

    def startTest(self, test):
        super().startTest(test)
        self.t0 = time.monotonic()
        self.out.write(json.dumps({"id": test.id(), "status": "started"}) + "\n")
        self.out.flush()
        faulthandler.dump_traceback_later(self.timeout, exit=True)

    def stopTest(self, test):
        faulthandler.cancel_dump_traceback_later()
        self.out.write(json.dumps({"id": test.id(), "status": "stopped"}) + "\n")
        self.out.flush()
        super().stopTest(test)

    def addSuccess(self, test):
        self._write(test, "pass")

    def addFailure(self, test, err):
        self._write(test, "fail", err)

    def addError(self, test, err):
        # setUpClass / setUpModule errors arrive as an _ErrorHolder whose id names the fixture
        self._write(test, "error", err)

    def addSkip(self, test, reason):
        self._write(test, "skip", reason=reason)

    def addExpectedFailure(self, test, err):
        self._write(test, "expected_failure", err)

    def addUnexpectedSuccess(self, test):
        self._write(test, "unexpected_success")

    def addSubTest(self, test, subtest, err):
        if err is not None:
            self._write(subtest, "fail" if issubclass(err[0], test.failureException) else "error", err)


def _child(module: str, skip_file: str, out_file: str, timeout: float) -> int:
    done = set(Path(skip_file).read_text(encoding="utf-8").split()) if skip_file else set()
    tests = [t for t in _load(module) if t.id() not in done]
    with open(out_file, "a", encoding="utf-8") as out:
        unittest.TestSuite(tests).run(_Recorder(out, timeout))
    return 0


_MODULE_SKIPPED = 3


def _list(module: str) -> int:
    try:
        for t in _load(module):
            print(t.id())
    except unittest.SkipTest as skip:  # the whole module skips itself on this system (as unittest discovery reports it)
        print(f"module skipped: {skip}")
        return _MODULE_SKIPPED
    except Exception:
        traceback.print_exc()
        return 1
    return 0


def _kill_tree(proc: subprocess.Popen) -> None:
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
    else:
        try:
            os.killpg(proc.pid, 9)
        except OSError:
            proc.kill()


def _popen(args, env, timeout):
    kw = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    proc = subprocess.Popen(args, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kw)
    try:
        out, _ = proc.communicate(timeout=timeout)
        return proc.returncode, out.decode("utf-8", "replace"), False
    except subprocess.TimeoutExpired:
        _kill_tree(proc)
        out, _ = proc.communicate()
        return proc.returncode, out.decode("utf-8", "replace"), True


def run_module(module: str, work: Path, test_timeout: float, module_timeout: float) -> list:
    work.mkdir(parents=True, exist_ok=True)
    tmp = work / "tmp"
    tmp.mkdir(exist_ok=True)
    env = dict(os.environ, TMPDIR=str(tmp), TMP=str(tmp), TEMP=str(tmp), PYTHONFAULTHANDLER="1")
    rc, listing, _ = _popen([sys.executable, str(Path(__file__).resolve()), "--list", module], env, 300)
    expected = [ln.strip() for ln in listing.splitlines() if ln.strip() and " " not in ln.strip()]
    if rc == _MODULE_SKIPPED:
        reason = next((ln.split(":", 1)[1].strip() for ln in listing.splitlines() if ln.startswith("module skipped:")), "")
        return [{"id": module, "status": "skip", "message": reason[:400]}]
    if rc != 0:
        return [{"id": module, "status": "error", "message": "the module could not be imported",
                 "traceback": listing[-4000:]}]
    out_file, skip_file, log = work / "results.jsonl", work / "done.txt", []
    deadline = time.monotonic() + module_timeout
    finished: dict = {}
    done_before = -1
    rc = 0
    for _attempt in range(len(expected) + 1):
        skip_file.write_text("\n".join(finished), encoding="utf-8")
        left = deadline - time.monotonic()
        if left <= 0:
            break
        rc, text, timed_out = _popen([sys.executable, str(Path(__file__).resolve()), "--child", module, "--skip",
                                      str(skip_file), "--results", str(out_file), "--test-timeout",
                                      str(test_timeout)], env, left)
        log.append(text)
        started = None
        for line in out_file.read_text(encoding="utf-8").splitlines() if out_file.exists() else []:
            rec = json.loads(line)
            if rec["status"] == "started":
                started = rec["id"]
            elif rec["status"] == "stopped":
                if rec["id"] not in finished:  # only subtests reported: they failed (listed separately)
                    finished[rec["id"]] = {"id": rec["id"], "status": "fail",
                                           "message": "one or more subtests failed (listed separately)"}
                started = None
            else:
                if rec["id"] not in finished or finished[rec["id"]]["status"] in ("pass",):
                    finished[rec["id"]] = rec
                if rec["id"] == started:
                    started = None
        if started is not None and started not in finished:
            if timed_out:
                finished[started] = {"id": started, "status": "hung", "message": "module time limit reached",
                                     "traceback": text[-4000:]}
            elif "Timeout (" in text:
                finished[started] = {"id": started, "status": "hung", "traceback": text[-4000:],
                                     "message": f"no result after {test_timeout:.0f}s (stack dump below)"}
            else:
                finished[started] = {"id": started, "status": "crashed", "traceback": text[-4000:],
                                     "message": f"the test process ended during this test (exit code {rc})"}
        if all(t in finished for t in expected) or timed_out:
            break
        if len(finished) == done_before:
            break  # no progress: a class or module fixture keeps failing, or the process dies at once
        done_before = len(finished)
    results = list(finished.values())
    last = log[-1] if log else ""
    for t in expected:
        if t not in finished:
            results.append({"id": t, "status": "not_run", "message": f"never started (exit code {rc}"
                            f"{', module time limit' if timed_out else ''}; a fixture failed or the process ended)",
                            "traceback": last[-3000:]})
    return results


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--jobs", type=int, default=1)
    ap.add_argument("--test-timeout", type=float, default=120)
    ap.add_argument("--module-timeout", type=float, default=900)
    ap.add_argument("--child")
    ap.add_argument("--list")
    ap.add_argument("--skip", default="")
    ap.add_argument("--results")
    ap.add_argument("modules", nargs="*")
    a = ap.parse_args(argv)
    sys.path.insert(0, str(ROOT))
    if a.list:
        return _list(a.list)
    if a.child:
        return _child(a.child, a.skip, a.results, a.test_timeout)
    out = Path(a.out or "suite-report").resolve()
    out.mkdir(parents=True, exist_ok=True)
    modules = a.modules or sorted(f"tests.{p.stem}" for p in (ROOT / "tests").glob("test_*.py"))
    t0 = time.monotonic()
    per_module: dict = {}
    results_file = out / "results.jsonl"
    results_file.write_text("", encoding="utf-8")

    def summarize() -> dict:
        allr = [r for m in per_module.values() for r in m]
        counts = {s: sum(r["status"] == s for r in allr) for s in STATUSES}
        summary = {"platform": sys.platform, "python": sys.version.split()[0],
                   "seconds": round(time.monotonic() - t0, 1), "total": len(allr), "counts": counts,
                   "modules_done": len(per_module), "modules_total": len(modules),
                   "by_module": {m: {s: sum(r["status"] == s for r in rs) for s in STATUSES
                                     if any(r["status"] == s for r in rs)} for m, rs in sorted(per_module.items())}}
        (out / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
        return summary

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
        futs = {pool.submit(run_module, m, Path(tempfile.mkdtemp(prefix="sr_")), a.test_timeout, a.module_timeout): m
                for m in modules}
        for fut in concurrent.futures.as_completed(futs):
            m = futs[fut]
            try:
                per_module[m] = fut.result()
            except Exception as exc:  # the reporter itself failed for this module
                per_module[m] = [{"id": m, "status": "error", "message": f"reporter: {exc!r}"}]
            with open(results_file, "a", encoding="utf-8") as fh:  # kept even if the job is stopped later
                for r in sorted(per_module[m], key=lambda r: r["id"]):
                    fh.write(json.dumps(dict(r, module=m)) + "\n")
            summarize()
            print(f"{m}: " + ", ".join(f"{s}={sum(r['status'] == s for r in per_module[m])}" for s in STATUSES
                                      if any(r['status'] == s for r in per_module[m])), flush=True)
    summary = summarize()
    counts = summary["counts"]
    md = [f"### Full suite on {sys.platform} (Python {summary['python']}, {summary['seconds']}s)", "",
          "| " + " | ".join(STATUSES) + " |", "|" + "---|" * len(STATUSES), "| " + " | ".join(str(counts[s]) for s in STATUSES) + " |"]
    (out / "summary.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
            fh.write("\n".join(md) + "\n")
    print("\n".join(md))
    return 0


if __name__ == "__main__":
    sys.exit(main())
