import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
import uuid

from ahdh.appcontainer import remove_profile, run, temporary_profile, verifier_profile_name
from ahdh.core import Journal
from ahdh.lifecycle import cleanup


class AppContainerTests(unittest.TestCase):
    def test_removes_profile_left_by_a_terminated_worker(self):
        run_id = uuid.uuid4().hex
        name = verifier_profile_name(run_id)
        code = ("import sys,time; from ahdh.appcontainer import temporary_profile\n"
                "with temporary_profile(sys.argv[1]):\n"
                "    print('ready', flush=True)\n"
                "    time.sleep(120)\n")
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            journal.record(run_id, "queued", task={"verification_isolation": "appcontainer"})
            marker = Path(directory) / "worker.log"
            try:
                with marker.open("wb") as stream, subprocess.Popen(
                    [sys.executable, "-c", code, name], stdout=stream, stderr=subprocess.STDOUT
                ) as worker:
                    try:
                        deadline = time.monotonic() + 10
                        while b"ready" not in marker.read_bytes():
                            if worker.poll() is not None or time.monotonic() >= deadline:
                                self.fail(marker.read_bytes().decode(errors="replace"))
                            time.sleep(0.05)
                    finally:
                        worker.terminate()
                        worker.wait(timeout=10)
                with self.assertRaises(OSError):
                    with temporary_profile(name):
                        pass
                cleanup(journal, run_id)
                with temporary_profile(name):
                    pass
            finally:
                remove_profile(name)

    def test_reads_process_output_and_denies_an_unshared_file(self):
        windows = Path(os.environ["SystemRoot"])
        system = windows / "System32"
        cmd = str(system / "cmd.exe")
        environment = {key: os.environ[key] for key in ("SystemRoot", "LOCALAPPDATA", "USERPROFILE")}
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "host-only.txt"
            target.write_bytes(b"synthetic benchmark input")
            host = subprocess.run([cmd, "/d", "/c", "type", str(target)], capture_output=True, check=True)
            self.assertIn(b"synthetic benchmark input", host.stdout)
            with temporary_profile() as (sid, _), tempfile.TemporaryFile() as output:
                status = run(sid, [cmd, "/d", "/c", "type", str(target)], system, environment, output)
                self.assertNotEqual(status, 0)
                output.seek(0)
                self.assertNotIn(b"synthetic benchmark input", output.read())
                status = run(sid, [cmd, "/d", "/c", "echo", "isolated-output"], system, environment, output)
                self.assertEqual(status, 0)
                output.seek(0)
                self.assertIn(b"isolated-output", output.read())
