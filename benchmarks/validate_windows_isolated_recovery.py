"""Exercise crash recovery with an active isolated verifier on Windows."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid
from ahdh.appcontainer import temporary_profile, verifier_profile_name
from ahdh.core import Journal
from ahdh.repository import git
from ahdh.scheduler import tasks

def validate(output):
    with tempfile.TemporaryDirectory(prefix="ahdh-isolated-crash-") as directory:
        root = Path(directory)
        repo = root / "repo"
        repo.mkdir()
        git(repo, "init", "-q")
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        marker = "probe_" + uuid.uuid4().hex[:8]
        verifier = marker + ".py"
        (repo / verifier).write_text(
            "import subprocess,sys,time\nfrom rate import RATE\n"
            "if time.time() < float(sys.argv[1]):\n"
            "    subprocess.Popen([sys.executable,'-I','-B','-S','-c','import time;time.sleep(120)',sys.argv[2]+'-child'])\n"
            "    time.sleep(120)\n"
            "assert RATE == 6\n", encoding="utf-8"
        )
        git(repo, "add", ".")
        git(repo, "-c", "user.name=AHDH", "-c", "user.email=ahdh@local.invalid", "commit", "-qm", "Fixture")
        revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
        state = root / "state"
        manifest = root / "task.json"
        manifest.write_text(json.dumps({"version": 1, "repo": str(repo), "objective": "Set RATE = 6 and change nothing else.",
            "files": ["rate.py"], "verification_isolation": "appcontainer",
            "verify": ["py.exe", "-3.12", "-B", verifier, str(time.time() + 38), marker]}))
        command = [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(state)]
        journal = Journal(state)
        def running():
            query = subprocess.run(["powershell.exe", "-NoProfile", "-Command",
                "$m=$env:AHDH_PROBE_MARKER; Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | "
                "Where-Object { $_.CommandLine -and $_.CommandLine.Contains($m) } | "
                "Select-Object -ExpandProperty ProcessId"], env={**os.environ, "AHDH_PROBE_MARKER": marker},
                capture_output=True, text=True, timeout=10, check=True)
            return {int(line) for line in query.stdout.splitlines() if line.strip().isdigit()}
        with subprocess.Popen([*command, "run", str(manifest)], stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, text=True, encoding="utf-8") as supervisor:
            try:
                deadline = time.monotonic() + 30
                pids = running()
                while len(pids) < 2:
                    if supervisor.poll() is not None or time.monotonic() >= deadline:
                        raise RuntimeError(f"Expected isolated verifier and child: {pids}; {tasks(journal)}")
                    time.sleep(0.1)
                    pids = running()
                current, = tasks(journal)
                old_run = current["id"]
                assert current["status"] == "running"
            finally:
                if supervisor.poll() is None:
                    supervisor.terminate()
                supervisor.communicate(timeout=10)
        deadline = time.monotonic() + 10
        while running() & pids:
            assert time.monotonic() < deadline, "Verifier processes survived supervisor termination"
            time.sleep(0.1)
        occupied = False
        try:
            with temporary_profile(verifier_profile_name(old_run)):
                pass
        except OSError:
            occupied = True
        assert occupied
        remaining = float(json.loads(manifest.read_text())["verify"][4]) - time.time()
        if remaining > 0:
            time.sleep(remaining + 0.1)
        recovery = subprocess.run([*command, "recover", old_run], capture_output=True, encoding="utf-8", timeout=150)
        assert recovery.returncode == 0, (recovery.stdout, recovery.stderr)
        recovered = json.loads(recovery.stdout)
        assert recovered["status"] == "review"
        with temporary_profile(verifier_profile_name(old_run)):
            pass
        assert not (state / "scratch" / old_run).exists()
        assert not git(repo, "status", "--porcelain").stdout
        assert git(repo, "rev-parse", "HEAD").stdout.decode().strip() == revision
        result = {"terminated_processes": len(pids), "original_run": old_run, "recovered": recovered,
                  "profile_removed": True, "scratch_removed": True, "repo_clean": True}
    with output.open("x", encoding="utf-8") as file:
        json.dump(result, file, indent=2)
    print(json.dumps(result))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path for a new JSON report")
    validate(parser.parse_args().output)


if __name__ == "__main__":
    main()
