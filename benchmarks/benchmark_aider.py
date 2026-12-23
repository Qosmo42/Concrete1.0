"""Compare Aider and AHDH local editing on an independent synthetic corpus."""

import argparse
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from time import perf_counter
from types import SimpleNamespace
import urllib.request

from ahdh.context import select_context
from ahdh.core import Ollama
from ahdh.repository import git, digest
from benchmarks.benchmark_full_workflow import run_ahdh


MODEL = "mimo-v2.6:9b"
ENDPOINT = "http://127.0.0.1:11434"


def aider_environment(profile, endpoint):
    allowed = {"PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP",
               "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMDATA", "SYSTEMDRIVE", "NUMBER_OF_PROCESSORS"}
    env = {key: value for key, value in os.environ.items() if key.upper() in allowed}
    env.update(USERPROFILE=str(profile), APPDATA=str(profile / "roaming"),
               LOCALAPPDATA=str(profile / "local"), OLLAMA_API_BASE=endpoint,
               LITELLM_LOCAL_MODEL_COST_MAP="True", PYTHONUTF8="1")
    return env


@contextmanager
def capture_ollama():
    calls = []
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def forward(self):
            if self.path not in {"/api/chat", "/api/generate", "/api/show", "/api/tags", "/api/version", "/api/ps"}:
                self.send_error(404)
                return
            body = self.rfile.read(int(self.headers.get("Content-Length", 0))) if self.command == "POST" else None
            data = json.loads(body) if body else {}
            if self.path in {"/api/chat", "/api/generate"} and data.get("model") != MODEL:
                self.send_error(403)
                return
            request = urllib.request.Request(ENDPOINT + self.path, data=body,
                                             headers={"Content-Type": "application/json"}, method=self.command)
            with opener.open(request, timeout=160) as upstream:
                payload = upstream.read()
                status = upstream.status
            if self.path in {"/api/chat", "/api/generate"}:
                response = json.loads(payload)
                calls.append({"model": data.get("model"), "options": data.get("options"),
                              "think": data.get("think"), "prompt_tokens": response.get("prompt_eval_count"),
                              "generated_tokens": response.get("eval_count")})
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        do_GET = do_POST = forward

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}", calls
        finally:
            server.shutdown()
            worker.join()


def run_aider(executable, repo, revision, case, references):
    with TemporaryDirectory(prefix="ahdh-aider-bench-") as directory:
        work = Path(directory)
        clone = work / "repo"
        git(work, "clone", "--quiet", "--no-local", "--", str(repo), str(clone))
        git(clone, "checkout", "--detach", revision)
        git(clone, "config", "user.name", "AHDH Evaluation")
        git(clone, "config", "user.email", "ahdh@local.invalid")
        config = work / "config.yml"
        config.write_text("{}\n", encoding="utf-8")
        dotenv = work / "empty.env"
        dotenv.touch()
        settings = work / "models.yml"
        settings.write_text(f"- name: ollama_chat/{MODEL}\n  extra_params:\n"
                            "    num_ctx: 8192\n    temperature: 0\n    seed: 42\n"
                            "    max_tokens: 2048\n    reasoning_effort: none\n",
                            encoding="utf-8")
        profile = work / "profile"
        profile.mkdir()
        verifier = case.get("verify", ["py.exe", "-3.12", "-B", "-m", "tests.check_cases", case["case"]])
        baseline = subprocess.run(verifier, cwd=clone, capture_output=True, timeout=60).returncode
        command = [str(executable), "--model", f"ollama_chat/{MODEL}", "--config", str(config),
                   "--env-file", str(dotenv), "--model-settings-file", str(settings),
                   "--no-analytics", "--no-check-update", "--no-show-release-notes", "--no-auto-commits",
                   "--no-dirty-commits", "--no-gitignore", "--no-auto-lint", "--no-auto-test",
                   "--no-suggest-shell-commands", "--no-detect-urls", "--disable-playwright",
                   "--no-pretty", "--no-fancy-input", "--no-stream", "--no-show-model-warnings",
                   "--map-tokens", "0", "--edit-format", "whole", "--message", case["objective"],
                   "--yes-always", "--input-history-file", str(work / "input.txt"),
                   "--chat-history-file", str(work / "chat.md")]
        for path in references:
            command.extend(("--read", path))
        command.extend(case["files"])
        started = perf_counter()
        with capture_ollama() as (endpoint, calls):
            result = subprocess.run(command, cwd=clone, env=aider_environment(profile, endpoint), input="",
                                    capture_output=True, encoding="utf-8", errors="replace", timeout=180)
        editing_seconds = perf_counter() - started
        changed = git(clone, "diff", "--name-only", revision).stdout.decode().splitlines()
        unchanged_head = git(clone, "rev-parse", "HEAD").stdout.decode().strip() == revision
        untracked = git(clone, "ls-files", "--others", "--exclude-standard").stdout.decode().splitlines()
        scope_ok = unchanged_head and set(changed) <= set(case["files"]) and not untracked
        patch = git(clone, "diff", "--no-ext-diff", "--no-textconv", revision).stdout
        verification = None
        if result.returncode == 0 and patch and scope_ok:
            verification = subprocess.run(verifier, cwd=clone, capture_output=True,
                                          encoding="utf-8", errors="replace", timeout=60)
        return {
            "result": "verified" if verification and verification.returncode == 0 else "rejected",
            "exit_code": result.returncode, "baseline_exit": baseline, "scope_ok": scope_ok,
            "changed": changed, "untracked": untracked,
            "patch_sha256": digest(patch) if patch else None, "patch": patch.decode("utf-8"),
            "editor_seconds": editing_seconds, "wall_seconds": perf_counter() - started,
            "output": result.stdout, "stderr": result.stderr, "ollama_calls": calls,
            "verification_exit": verification.returncode if verification else None,
            "verification_output": verification.stderr if verification else None,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("aider", type=Path)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--case", action="append", required=True)
    parser.add_argument("--aider-first", action="store_true")
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    if args.output.exists() or args.output.resolve().is_relative_to(repo):
        parser.error("Choose a new report path outside the corpus")
    if git(repo, "status", "--porcelain").stdout:
        parser.error("The evaluation repository must be clean")
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    cases = json.loads(git(repo, "show", f"{revision}:cases.json").stdout)
    selected = [case for case in cases if case["case"] in args.case]
    if len(selected) != len(set(args.case)):
        parser.error("Unknown evaluation case")
    client = Ollama(ENDPOINT, MODEL)
    model = client.local_model()
    results = []
    for index, case in enumerate(selected):
        context = select_context(repo, revision, tuple(case["files"]), (), case["objective"])
        references = [path for path in context.files if path not in context.editable]
        client.request("/api/generate", {"model": MODEL, "prompt": "Ready", "stream": False,
                                        "think": False, "options": {"num_ctx": 8192, "num_predict": 1}})
        order = ["aider", "ahdh"] if (index % 2 == 0) == args.aider_first else ["ahdh", "aider"]
        row = {"case": case["case"], "references": references, "order": order}
        for name in order:
            if name == "aider":
                row[name] = run_aider(args.aider.resolve(strict=True), repo, revision, case, references)
            else:
                options = SimpleNamespace(retain_review=False, patch_dir=None, case=case["case"],
                                          endpoint=ENDPOINT, model=MODEL, ahdh_read=[])
                row[name] = run_ahdh(repo, revision, case, options)
            print(case["case"], name, row[name]["result"], flush=True)
        if row["aider"]["baseline_exit"] != row["ahdh"]["baseline_exit"]:
            raise RuntimeError("The baseline differs between the two flows")
        results.append(row)
    if git(repo, "status", "--porcelain").stdout or git(repo, "rev-parse", "HEAD").stdout.decode().strip() != revision:
        raise RuntimeError("The evaluation repository changed")
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "product_revision": git(Path(__file__).parent.parent, "rev-parse", "HEAD").stdout.decode().strip(),
                   "model": MODEL, "model_digest": model.get("digest"),
                   "map_tokens": 0, "cases": results}, file, indent=2)


if __name__ == "__main__":
    main()
