"""Run Windows cancellation and recovery checks against an extracted AHDH release."""

import argparse
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import shutil
import sqlite3
import socket
import subprocess
import sys
import tempfile
import threading
import time
import tkinter as tk
from tkinter import ttk
import urllib.request
from unittest.mock import patch

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("product", type=Path, help="Directory containing the AHDH package")
parser.add_argument("evidence", type=Path, help="Directory in which to retain the test evidence")
args = parser.parse_args()
product = args.product.resolve(strict=True)
if not (product / "ahdh.cmd").is_file():
    parser.error("Expected ahdh.cmd in the package directory")
ollama = shutil.which("ollama")
if not ollama:
    parser.error("Install Ollama and make mimo-v2.6:9b available before running this check")
args.evidence.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(product))
from ahdh.core import Journal
from ahdh.gui import launch

root = Path(tempfile.mkdtemp(prefix="validar-cancelacion-", dir=args.evidence.resolve()))
with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
runner = [sys.executable, "-m", "ahdh"]
common_env = dict(os.environ, PYTHONIOENCODING="utf-8")
k = c.WinDLL("kernel32", use_last_error=True)
k.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
k.OpenProcess.restype = w.HANDLE
k.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
k.CloseHandle.argtypes = [w.HANDLE]


def alive(pid):
    handle = k.OpenProcess(0x100000, False, pid)
    if not handle:
        return False
    try:
        return k.WaitForSingleObject(handle, 0) == 0x102
    finally:
        k.CloseHandle(handle)


def until(check, timeout=90):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        value = check()
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError("Timed out")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def scenario(name):
    folder = root / name
    repo = folder / "repo"
    repo.mkdir(parents=True)
    (repo / "shipping.py").write_bytes(
        b"def shipping(cents):\n    if cents > 5000:\n        return 0\n    return 599\n")
    (repo / "verify.py").write_text("""
import json, os, subprocess, sys, time
from pathlib import Path
from shipping import shipping

control = Path(sys.argv[1])
assert shipping(4999) == 599
assert shipping(5000) == 0
assert shipping(5001) == 0
if (control / "hold").exists():
    code = "import json,os,subprocess,sys,time; from pathlib import Path;" \\
           "leaf=subprocess.Popen([sys.executable,'-c','import time;time.sleep(120)']);" \\
           "Path(sys.argv[1]).write_text(json.dumps([os.getppid(),os.getpid(),leaf.pid]));time.sleep(120)"
    subprocess.Popen([sys.executable, "-c", code, str(control / "pids.json")])
    time.sleep(120)
""", encoding="utf-8")
    git(repo, "init", "-q", "--template=")
    git(repo, "-c", "core.autocrlf=false", "add", ".")
    git(repo, "-c", "user.name=Evaluation", "-c", "user.email=ahdh@example.invalid", "commit", "-qm", "Base")
    manifest = folder / "task.json"
    manifest.write_text(json.dumps({
        "version": 1, "repo": "repo", "files": ["shipping.py"],
        "objective": "Change only > to >= in shipping; preserve the exact value 5000 and all other behavior.",
        "verify": ["py.exe", "-3.12", "-B", "verify.py", str(folder)],
        "endpoint": f"http://127.0.0.1:{port}"}), encoding="utf-8")
    (folder / "hold").touch()
    return folder, repo, manifest, Journal(folder / "state")


def cli(journal, *args, async_=False):
    command = [*runner, "--state-dir", str(journal.root), *map(str, args)]
    if async_:
        return subprocess.Popen(command, cwd=product, env=common_env, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True, encoding="utf-8")
    return subprocess.run(command, cwd=product, env=common_env, capture_output=True,
                          text=True, encoding="utf-8", timeout=150)


def process_marker(folder):
    try:
        return json.loads((folder / "pids.json").read_text())
    except (OSError, ValueError):
        return None


def run_id(journal, ordinal=0):
    with sqlite3.connect(journal.database) as db:
        ids = db.execute("SELECT run FROM events WHERE event='queued' ORDER BY seq").fetchall()
    return ids[ordinal][0] if len(ids) > ordinal else None


def assert_unchanged(repo):
    assert not git(repo, "status", "--porcelain")
    assert b"cents > 5000" in (repo / "shipping.py").read_bytes()


def assert_children_stopped(pids, journal, run):
    until(lambda: not any(alive(pid) for pid in pids), timeout=10)
    assert not (journal.root / "scratch" / run).exists()


def cli_path(crash=False):
    folder, repo, manifest, journal = scenario("crash" if crash else "cli")
    with cli(journal, "run", manifest, async_=True) as client:
        run = until(lambda: run_id(journal))
        pids = until(lambda: process_marker(folder))
        assert all(alive(pid) for pid in pids), pids
        assert any(e["event"] == "candidate" for e in journal.events(run))
        if crash:
            client.terminate()
            client.communicate(timeout=10)
            until(lambda: not any(alive(pid) for pid in pids), timeout=10)
        else:
            result = cli(journal, "cancel", run)
            assert result.returncode == 0, (result.stderr, journal.events(run))
            output, error = client.communicate(timeout=10)
            assert client.returncode == 130 and json.loads(output)["status"] == "cancelled", (output, error)
            assert_children_stopped(pids, journal, run)
            assert cli(journal, "review", run).returncode != 0
        assert_unchanged(repo)
        (folder / "hold").unlink()
        result = cli(journal, "recover", run)
        assert result.returncode == 0, (result.stdout, result.stderr, journal.events(run_id(journal, 1)))
        new = json.loads(result.stdout)["id"]
        assert journal.events(new)[0]["recovered_from"] == run
        assert journal.events(new)[-1]["event"] == "review"
        assert journal.events(run)[-1]["event"] == ("interrupted" if crash else "cancelled")
        assert_children_stopped(pids, journal, run)
        assert_unchanged(repo)
        print(f"{'Crash recovery' if crash else 'CLI'}: stopped verifier, child and grandchild, recovered to review.", flush=True)


def walk(widget):
    for child in widget.winfo_children():
        yield child
        yield from walk(child)


def gui_path():
    folder, repo, manifest, journal = scenario("gui")
    factory = tk.Tk
    outcomes = []

    def create_window():
        window = factory()
        window.withdraw()
        callbacks = []
        def check(criterion, then):
            result = criterion()
            if result:
                then(result)
            else:
                callbacks.append(window.after(60, lambda: check(criterion, then)))

        def drive():
            widgets = list(walk(window))
            entry = next(w for w in widgets if isinstance(w, ttk.Entry))
            entry.insert(0, str(manifest))
            buttons = {w.cget("text"): w for w in widgets if isinstance(w, ttk.Button)}
            buttons["Ejecutar"].invoke()

            def cancel(pids):
                first = run_id(journal)
                assert first and all(alive(pid) for pid in pids)
                buttons["Cancelar tarea"].invoke()

                def resume(_):
                    assert_children_stopped(pids, journal, first)
                    assert_unchanged(repo)
                    (folder / "hold").unlink()
                    buttons["Recuperar tarea…"].invoke()

                    def finish(second):
                        assert journal.events(second)[0]["recovered_from"] == first
                        assert journal.events(second)[-1]["event"] == "review"
                        assert_unchanged(repo)
                        outcomes.append(second)
                        for callback in callbacks:
                            window.after_cancel(callback)
                        window.destroy()

                    def ready():
                        second = run_id(journal, 1)
                        if second and journal.events(second)[-1]["event"] == "review" and any(
                                ">= 5000" in w.get("1.0", "end") for w in walk(window) if isinstance(w, tk.Text)):
                            return second
                    check(ready, finish)

                check(lambda: journal.events(first)[-1]["event"] == "cancelled" and
                      buttons["Recuperar tarea…"].instate(["!disabled"]), resume)

            check(lambda: process_marker(folder), cancel)

        window.after(0, drive)
        window.after(180000, window.destroy)
        return window

    with patch("ahdh.gui.tk.Tk", side_effect=create_window), \
         patch("ahdh.gui.simpledialog.askstring", side_effect=lambda *a, **k: run_id(journal)):
        launch(journal)
    assert outcomes
    print("GUI: cancelled from button, no process left, recovered via button to verified diff.", flush=True)


env = dict(os.environ, OLLAMA_HOST=f"127.0.0.1:{port}", OLLAMA_NO_CLOUD="1",
           OLLAMA_MAX_LOADED_MODELS="1", OLLAMA_NUM_PARALLEL="1")
with (root / "ollama.log").open("wb") as log:
    with subprocess.Popen([ollama, "serve"], env=env, stdout=log, stderr=log,
                          creationflags=subprocess.CREATE_NO_WINDOW) as server:
        try:
            def ready():
                if server.poll() is not None:
                    raise RuntimeError("Ollama stopped")
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/version", timeout=1):
                        return True
                except OSError:
                    return False
            until(ready, 15)
            cli_path()
            cli_path(crash=True)
            gui_path()
        finally:
            server.terminate()
            server.wait(timeout=15)
print(root)

