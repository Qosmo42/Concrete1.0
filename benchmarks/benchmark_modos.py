import argparse
import hashlib
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

PRODUCT = Path("C:/dev/AHDH")
sys.path.insert(0, str(PRODUCT))
from ahdh.core import Journal
from ahdh.metrics import read_metrics

MODEL = "mimo-v2.6:9b"
PORT = 21450
BASE = f"http://127.0.0.1:{PORT}"
CONTEXT_LENGTH = 8192
CASES = {
    "umbral": {
        "objective": "In shipping.py make free shipping available starting at exactly 4317 cents, inclusive. "
                     "Preserve free shipping for premium customers, the 599-cent fee below the threshold, and the function signature.",
        "files": ["shipping.py"], "verify": "verify_shipping.py",
    },
    "reembolso": {
        "objective": "Implement two changes. In fees.py, refund_fee must return 250 cents for amounts of at least "
                     "10000 cents (inclusive), and keep 500 cents below that threshold. In refunds.py, "
                     "add the optional parameter waive_fee=False to refund_total. When True, return the full amount. "
                     "Otherwise keep subtracting refund_fee and flooring the refund at zero. Preserve existing callers.",
        "files": ["refunds.py", "fees.py"], "verify": "verify_refunds.py",
    },
}
SOURCES = {
    "shipping.py": "def shipping(cents, premium=False):\n    if premium or cents > 5000:\n        return 0\n    return 599\n",
    "fees.py": "def refund_fee(amount):\n    return 500\n",
    "refunds.py": "from fees import refund_fee\n\ndef refund_total(amount):\n    return max(0, amount - refund_fee(amount))\n",
    "verify_shipping.py": """from shipping import shipping
assert shipping(4316) == 599, "4316 must have the paid fee"
assert shipping(4317) == 0, "4317 must qualify for free shipping"
assert shipping(4318) == 0
assert shipping(0, premium=True) == 0
assert shipping(0) == 599
""",
    "verify_refunds.py": """from fees import refund_fee
from refunds import refund_total
assert refund_fee(9999) == 500, "standard fee below 10000 remains 500"
assert refund_fee(10000) == 250, "the 250-cent fee starts at 10000 inclusive"
assert refund_fee(10001) == 250
assert refund_total(10000) == 9750
assert refund_total(9999) == 9499
assert refund_total(200) == 0
assert refund_total(200, waive_fee=True) == 200
assert refund_total(10000, waive_fee=True) == 10000
assert refund_total(10000, waive_fee=False) == 9750
""",
}


def api(path, body=None, timeout=100):
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(
            BASE + path, data, {"Content-Type": "application/json"}), timeout=timeout) as response:
        return json.load(response)


def running():
    return next((model for model in api("/api/ps")["models"] if model["name"] == MODEL), None)


def command(*args, cwd, check=True, timeout=120):
    return subprocess.run(args, cwd=cwd, capture_output=True, encoding="utf-8", check=check, timeout=timeout,
                          env=dict(os.environ, PYTHONIOENCODING="utf-8"))


def create_fixture(repo):
    repo.mkdir()
    for path, content in SOURCES.items():
        (repo / path).write_bytes(content.encode())
    command("git", "init", "-q", "--template=", cwd=repo)
    command("git", "-c", "core.autocrlf=false", "add", ".", cwd=repo)
    command("git", "-c", "user.name=AHDH Evaluation", "-c", "user.email=ahdh@example.invalid",
            "commit", "-qm", "Synthetic matched task corpus", cwd=repo)
    return command("git", "rev-parse", "HEAD", cwd=repo).stdout.strip()


def condition(thermal):
    if running():
        api("/api/generate", {"model": MODEL, "keep_alive": 0, "stream": False})
    for _ in range(50):
        if running() is None:
            break
        time.sleep(0.1)
    else:
        raise RuntimeError("Could not unload MiMo before sample")
    if thermal == "warm":
        api("/api/generate", {"model": MODEL, "keep_alive": "10m", "stream": False,
                             "think": False, "prompt": "Return only the word ready.",
                             "options": {"num_ctx": CONTEXT_LENGTH, "num_predict": 8, "temperature": 0, "seed": 42}})
        if not running():
            raise RuntimeError("MiMo was not loaded before warm sample")


class Capture(http.server.BaseHTTPRequestHandler):
    samples = []

    def log_message(self, *_):
        pass

    def forward(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0))) if self.command == "POST" else None
        generation = raw is not None and self.path == "/api/generate"
        info = {}
        if generation:
            model = running()
            info = {"loaded_before_request": model is not None,
                    "context_before_request": model.get("context_length") if model else None}
        request = urllib.request.Request(BASE + self.path, raw, {"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                data = response.read()
                if generation:
                    result = json.loads(data)
                    for key in ("load_duration", "prompt_eval_count", "prompt_eval_cached_count", "eval_count",
                                "total_duration", "done_reason"):
                        info[key] = result.get(key)
                    self.samples.append(info)
                self.send_response(response.status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as error:
            body = error.read()
            self.send_response(error.code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    do_GET = do_POST = forward


def trial(root, journal, capture, case, thermal, mode, round_no, revision):
    condition(thermal)
    export = root / "task.json"
    spec = CASES[case]
    export.write_text(json.dumps({"version": 1, "repo": "repo", "objective": spec["objective"],
                                  "files": spec["files"], "max_attempts": 2, "model": MODEL,
                                  "planner": "codex-plus" if mode == "hybrid" else "local",
                                  "endpoint": f"http://127.0.0.1:{capture.server_port}",
                                  "verify": ["py.exe", "-3.12", "-B", spec["verify"]]}), encoding="utf-8")
    Capture.samples.clear()
    response = command(sys.executable, "-m", "ahdh", "--state-dir", str(journal.root), "run", str(export),
                       cwd=PRODUCT, check=False, timeout=210)
    if not response.stdout.strip():
        raise RuntimeError(f"AHDH failed to report a run: {response.stderr}")
    run = json.loads(response.stdout)["id"]
    metrics = read_metrics(journal, run)
    assert metrics["revision"] == revision, metrics
    assert not command("git", "status", "--porcelain", cwd=root / "repo").stdout
    events = journal.events(run)
    ctx = next((e.get("files") for e in events if e["event"] == "context"), None)
    tests = [e["exit_code"] for e in events if e["event"] == "attempt_verification"]
    traces = list(Capture.samples)
    return {"record": "trial", "round": round_no, "case": case, "thermal": thermal,
            "succeeded": metrics["result"] == "review",
            "first_pass": bool(tests and tests[0] == 0),
            "valid_temperature": bool(traces and traces[0]["loaded_before_request"] == (thermal == "warm") and
                                      (thermal == "cold" or traces[0]["context_before_request"] in (None, CONTEXT_LENGTH))),
            "context": ctx, "metrics": metrics, "ollama_requests": traces,
            "error": events[-1].get("error") if metrics["result"] != "review" else None}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--fixture-repo", type=Path)
    parser.add_argument("--order", choices=("counterbalanced", "initial", "reverse"), default="counterbalanced")
    parser.add_argument("--workspace", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    root = args.workspace.resolve()
    root.mkdir(parents=True)
    if args.fixture_repo:
        command("git", "clone", "-q", "--no-local", str(args.fixture_repo.resolve(strict=True)), "repo", cwd=root)
        revision = command("git", "rev-parse", "HEAD", cwd=root / "repo").stdout.strip()
    else:
        revision = create_fixture(root / "repo")
    journal = Journal(root / "state")
    env = dict(os.environ, OLLAMA_HOST=f"127.0.0.1:{PORT}", OLLAMA_NO_CLOUD="1",
               OLLAMA_MAX_LOADED_MODELS="1", OLLAMA_NUM_PARALLEL="1",
               OLLAMA_FLASH_ATTENTION="1", OLLAMA_KV_CACHE_TYPE="q8_0")
    groups = [(case, thermal) for case in CASES for thermal in ("cold", "warm")]
    with args.output.open("x", encoding="utf-8") as results, (root / "ollama.log").open("xb") as log,          http.server.ThreadingHTTPServer(("127.0.0.1", 0), Capture) as capture:
        def save(row):
            print(json.dumps(row, ensure_ascii=False), file=results, flush=True)

        threading.Thread(target=capture.serve_forever, daemon=True).start()
        with subprocess.Popen([shutil.which("ollama"), "serve"], env=env, stdout=log, stderr=log,
                              creationflags=subprocess.CREATE_NO_WINDOW) as server:
            try:
                for _ in range(80):
                    if server.poll() is not None:
                        raise RuntimeError("Controlled Ollama exited")
                    try:
                        version = api("/api/version", timeout=1)
                        break
                    except OSError:
                        time.sleep(0.25)
                else:
                    raise RuntimeError("Ollama not reachable")
                model = next(m for m in api("/api/tags")["models"] if m["name"] == MODEL)
                save({"record": "protocol", "ollama": version["version"], "model": model["name"],
                      "digest": model["digest"], "revision": revision, "cases": CASES,
                      "source_sha256": {p: hashlib.sha256(v.encode()).hexdigest() for p, v in SOURCES.items()},
                      "environment": {k: v for k, v in env.items() if k in (
                          "OLLAMA_HOST", "OLLAMA_NO_CLOUD", "OLLAMA_MAX_LOADED_MODELS", "OLLAMA_NUM_PARALLEL",
                          "OLLAMA_FLASH_ATTENTION", "OLLAMA_KV_CACHE_TYPE")},
                      "planned_rounds": args.rounds, "context_length": CONTEXT_LENGTH, "order": args.order,
                      "product_revision": command("git", "rev-parse", "HEAD", cwd=PRODUCT).stdout.strip()})
                for turn in range(args.rounds):
                    ordered = groups[turn % len(groups):] + groups[:turn % len(groups)]
                    for index, (case, thermal) in enumerate(ordered):
                        if args.order == "counterbalanced":
                            local_first = (turn + groups.index((case, thermal))) % 2 == 0
                        else:
                            local_first = ((turn + index) % 2 == 0) == (args.order == "initial")
                        modes = ("local", "hybrid") if local_first else ("hybrid", "local")
                        for mode in modes:
                            sample = trial(root, journal, capture, case, thermal, mode, turn + 1, revision)
                            save(sample)
                            print(turn + 1, case, thermal, mode, sample["metrics"]["result"],
                                  sample["metrics"]["timing"]["execution_seconds"],
                                  f"cold/warm verified={sample['valid_temperature']}", flush=True)
            finally:
                server.terminate()
                capture.shutdown()


if __name__ == "__main__":
    main()
