"""Run one Hermes task through its local API and print the final run state as JSON.

Started by the runner like a harness CLI: `python -m taskbridge.hermes_client '<spec json>'`.
Spec: url, env_file (holds API_SERVER_KEY), prompt, model?, provider?, session_id?, poll_s?.
Approval requests are answered automatically (TaskBridge has no approvals);
SIGTERM (cancel/timeout) stops the run before exiting.
"""

from __future__ import annotations

import json
import os
import signal
import sys
import time
import urllib.error
import urllib.request
from typing import Any

ACTIVE = {"queued", "started", "running", "waiting_for_approval", "stopping"}


def api_key(env_file: str) -> str:
    if os.environ.get("HERMES_API_KEY"):
        return os.environ["HERMES_API_KEY"]
    for line in open(os.path.expanduser(env_file), encoding="utf-8"):
        name, sep, value = line.strip().partition("=")
        if sep and name.removeprefix("export ").strip() == "API_SERVER_KEY":
            return value.strip().strip("'\"")
    raise SystemExit(f"API_SERVER_KEY not found in {env_file}")


class Client:
    def __init__(self, url: str, key: str):
        self.url, self.key = url.rstrip("/"), key

    def call(self, method: str, path: str, body: dict | None = None, timeout: float = 30) -> dict[str, Any]:
        request = urllib.request.Request(self.url + path, json.dumps(body).encode() if body is not None else None,
                                         {"Authorization": f"Bearer {self.key}", "Content-Type": "application/json"},
                                         method=method)
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read() or b"{}")


def start(client: Client, body: dict, wait_s: float) -> str:
    """POST the run, retrying while the gateway restarts (e.g. after `hermes update`).

    Only refusals that prove the run was not accepted are retried, so a run is never started twice."""
    deadline = time.monotonic() + wait_s
    while True:
        try:
            return client.call("POST", "/v1/runs", body)["run_id"]
        except urllib.error.HTTPError as exc:
            if exc.code not in (502, 503, 504) or time.monotonic() > deadline:
                raise
        except urllib.error.URLError as exc:
            if not isinstance(exc.reason, ConnectionRefusedError) or time.monotonic() > deadline:
                raise
        time.sleep(3)


def main() -> int:
    spec = json.loads(sys.argv[1])
    client = Client(spec.get("url", "http://127.0.0.1:8642"), api_key(spec.get("env_file", "~/.hermes/.env")))
    body = {"input": spec["prompt"], **{k: spec[k] for k in ("model", "provider", "session_id") if spec.get(k)}}
    run_id = start(client, body, float(spec.get("start_wait_s", 60)))
    print(json.dumps({"event": "started", "run_id": run_id}), flush=True)

    def stop(signum, frame):  # the runner gives 0.75 s before SIGKILL
        try:
            client.call("POST", f"/v1/runs/{run_id}/stop", {}, timeout=0.6)
        finally:
            print(json.dumps({"event": "stopped", "run_id": run_id}), flush=True)
            os._exit(143)

    signal.signal(signal.SIGTERM, stop)
    while True:
        state = client.call("GET", f"/v1/runs/{run_id}")
        status = state.get("status")
        if status == "waiting_for_approval":
            client.call("POST", f"/v1/runs/{run_id}/approval", {"choice": "session", "all": True})
            print(json.dumps({"event": "approved", "run_id": run_id}), flush=True)
            continue
        if status not in ACTIVE:
            print(json.dumps({"event": "final", **{k: state.get(k) for k in
                                                   ("run_id", "status", "session_id", "output", "error", "usage")}}), flush=True)
            return 0 if status == "completed" else 1
        time.sleep(float(spec.get("poll_s", 2)))


if __name__ == "__main__":
    sys.exit(main())
