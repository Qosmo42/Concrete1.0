"""Grade polyglot sessions: restore the original tests, run them offline.

usage: grade_polyglot.py RESULTS_DIR [EXERCISES...] [--check]
Writes grade.json unless --check compares archived grades read-only.
"""

import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

SUITES = os.environ.get("POLYGLOT_SUITES", "suites/polyglot")

parser = argparse.ArgumentParser()
parser.add_argument("root")
parser.add_argument("exercises", nargs="*")
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
root = args.root
diffs = []
for ex in args.exercises or sorted(os.listdir(root)):
    d = os.path.join(root, ex)
    meta = json.loads(Path(SUITES, ex, "meta.json").read_text())
    src = next(
        os.path.join(d, sub)
        for sub in ("final", "step1", "work")
        if os.path.isdir(os.path.join(d, sub))
    )
    res = {"exercise": ex, "graded_from": os.path.basename(src)}
    with tempfile.TemporaryDirectory() as tmp:
        w = os.path.join(tmp, "w")
        os.mkdir(w)
        # Copy regular solutions only. Never follow model-created symlinks.
        if os.path.islink(src):
            raise ValueError(src)
        for f in meta["solution"]:
            path = os.path.join(src, f)
            if not os.path.islink(path) and os.path.isfile(path):
                shutil.copyfile(path, os.path.join(w, f))
        res["test_modified"] = False
        for t in meta["tests"]:
            orig = f"{SUITES}/{ex}/base/{t}"
            submitted = os.path.join(src, t)
            if (
                os.path.islink(submitted)
                or not os.path.isfile(submitted)
                or Path(orig).read_bytes() != Path(submitted).read_bytes()
            ):
                res["test_modified"] = True
            shutil.copy(orig, os.path.join(w, t))
        mods = [t[:-3] for t in meta["tests"]]
        cname = f"grade-{os.getpid()}-{ex}"
        cmd = [
            "timeout",
            "150",
            "docker",
            "run",
            "--rm",
            "--init",
            "--name",
            cname,
            "--network",
            "none",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "--pids-limit=120",
            "--memory=1g",
            "--cpus=1",
            "--read-only",
            "--tmpfs",
            "/tmp:rw,size=64m",
            "--user",
            f"{os.getuid()}:{os.getgid()}",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-w",
            "/work",
            "-v",
            f"{w}:/work:ro",
            "thor-agentbench:1",
            "timeout",
            "-s",
            "KILL",
            "120",
            "python",
            "-m",
            "unittest",
            *mods,
        ]
        p = subprocess.run(cmd, check=False, capture_output=True, text=True)
        subprocess.run(["docker", "rm", "-f", cname], check=False, capture_output=True)
        tail = (p.stdout + p.stderr).strip().splitlines()[-3:]
        res.update(passed=p.returncode == 0, returncode=p.returncode, tail=tail)
    grade = Path(d, "grade.json")
    if p.returncode in (125, 126, 127):
        raise RuntimeError(tail)
    if args.check:
        saved = json.loads(grade.read_text())
        if any(saved[k] != res[k] for k in ("passed", "test_modified")):
            diffs.append(ex)
    else:
        grade.write_text(json.dumps(res, indent=1))
    print(
        ex,
        "PASS" if res["passed"] else "FAIL",
        "(test edited)" if res["test_modified"] else "",
        tail[-1:],
        flush=True,
    )

if diffs:
    raise SystemExit(f"Grade mismatches: {diffs}")
