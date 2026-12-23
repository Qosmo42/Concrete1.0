"""Verify that independent CLI and desktop supervisors serialize real MiMo tasks."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from ahdh.core import Journal
from ahdh.repository import git


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--with-gui", action="store_true", help="Submit the first task from a Tk window")
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Choose a new report path inside an existing directory")
    bundle = args.bundle.resolve(strict=True)
    product = Path(__file__).resolve().parents[1]
    with TemporaryDirectory(prefix="ahdh-fifo-") as directory:
        root = Path(directory)
        repo = root / "repo"
        git(root, "clone", "--quiet", str(bundle), str(repo))
        revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
        cases = json.loads((repo / "cases.json").read_text(encoding="utf-8-sig"))
        case = next(case for case in cases if case["case"] == "GeneratedTestsCase")
        model = "mimo-v2.6:9b"
        manifest = root / "task.json"
        manifest.write_text(json.dumps({
            "version": 1, "repo": str(repo), "objective": case["objective"], "files": case["files"],
            "read_only": ["fulfilment/pricing.py"], "model": model,
            "verify": ["py.exe", "-3.12", "-B", "-m", "tests.check_cases", case["case"]],
        }), encoding="utf-8")
        states = [root / "first", root / "second"]
        jobs = run_gui_and_cli(product, manifest, states) if args.with_gui else run_jobs(product, manifest, states)
        first, second = sorted(jobs, key=lambda job: job["dispatched"])
        if not second["queued"] < first["finished"] <= second["dispatched"]:
            raise RuntimeError(f"Expected overlapping submissions and serialized execution: {jobs}")
        if (git(repo, "status", "--porcelain").stdout
                or git(repo, "rev-parse", "HEAD").stdout.decode().strip() != revision):
            raise RuntimeError("The evaluation repository changed")
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "repo_clean": True, "separate_journals": True,
                   "model": model, "jobs": jobs}, file, indent=2)


def run_jobs(product, manifest, states):
    results = []
    workers = []
    try:
        for state in states:
            command = [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(state), "run", str(manifest)]
            worker = subprocess.Popen(command, cwd=product, stdout=subprocess.PIPE,
                                      stderr=subprocess.PIPE, text=True, encoding="utf-8")
            workers.append((state, worker))
        for state, worker in workers:
            stdout, stderr = worker.communicate(timeout=150)
            if worker.returncode:
                raise RuntimeError(f"Evaluation task failed: {stdout}\n{stderr}")
            result = json.loads(stdout)
            if result["status"] != "review":
                raise RuntimeError(f"Evaluation task did not reach review: {result}")
            results.append(review_timing(Journal(state), result["id"], "cli"))
    finally:
        for _, worker in workers:
            if worker.poll() is None:
                worker.terminate()
            worker.communicate(timeout=15)
    return results


def review_timing(journal, run, interface):
    stamps = {entry["event"]: stamp for entry, stamp in journal.timed_events(run)}
    return {"id": run, "interface": interface, "status": "review", "queued": stamps["queued"],
            "dispatched": stamps["dispatched"], "finished": stamps["review"]}


def run_gui_and_cli(product, manifest, states):
    from concurrent.futures import ThreadPoolExecutor
    import tkinter as tk
    from tkinter import ttk
    from unittest.mock import patch

    from ahdh.gui import launch
    from ahdh.scheduler import tasks

    window = tk.Tk()
    window.withdraw()
    journal = Journal(states[0])
    reviewed = []
    errors = []

    def widgets(parent):
        for child in parent.winfo_children():
            yield child
            yield from widgets(child)

    with ThreadPoolExecutor(max_workers=1) as pool:
        def drive():
            try:
                children = list(widgets(window))
                next(w for w in children if isinstance(w, ttk.Entry)).insert(0, str(manifest))
                next(w for w in children if isinstance(w, ttk.Button) and w.cget("text") == "Ejecutar").invoke()
                cli = pool.submit(run_jobs, product, manifest, states[1:])

                def poll():
                    if cli.done():
                        if cli.exception() is not None:
                            errors.append(cli.exception())
                            window.destroy()
                            return
                        run = next((job["id"] for job in tasks(journal) if job["status"] == "review"), None)
                        if run:
                            reviewed.extend([review_timing(journal, run, "gui"), *cli.result()])
                            window.destroy()
                            return
                    window.after(100, poll)

                poll()
            except Exception as error:
                errors.append(error)
                window.destroy()

        window.after(0, drive)
        window.after(180_000, window.destroy)
        with patch("ahdh.gui.tk.Tk", return_value=window):
            launch(journal)
    if errors:
        raise RuntimeError("The desktop and CLI validation failed") from errors[0]
    if not reviewed:
        raise RuntimeError("The desktop and CLI did not both reach review")
    return reviewed


if __name__ == "__main__":
    main()
