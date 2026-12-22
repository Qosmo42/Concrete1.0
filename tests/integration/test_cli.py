import http.client
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def run_cli(*args, input_text=None, timeout=15):
    return subprocess.run(
        [sys.executable, "-m", "mini_spinnaker", *args],
        cwd=ROOT,
        input=input_text,
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def test_validate_pipeline_cli_accepts_example_and_rejects_invalid():
    result = run_cli("validate-pipeline", "examples/deploy_redblack.json")
    assert result.returncode == 0, result.stderr
    payload = json.loads(result.stdout)
    assert payload["valid"] is True and payload["name"] == "deploy-redblack"
    assert len(payload["definition"]["stages"]) == 2

    bad = run_cli(
        "validate-pipeline",
        input_text=json.dumps(
            {"name": "bad", "stages": [{"id": "x", "type": "nope", "config": {}}]}
        ),
    )
    assert bad.returncode == 1 and "error:" in bad.stderr
    not_json = run_cli("validate-pipeline", input_text="{oops")
    assert not_json.returncode == 1 and "invalid JSON" in not_json.stderr


def test_seed_demo_cli_creates_data_and_rejects_duplicate(tmp_path):
    db = str(tmp_path / "seed.db")
    first = run_cli("seed-demo", "--db", db)
    assert first.returncode == 0, first.stderr
    assert "deploy-redblack" in first.stdout and "deploy-highlander" in first.stdout
    assert "rollback-web" in first.stdout and "webhook:" in first.stdout
    second = run_cli("seed-demo", "--db", db)
    assert second.returncode == 1 and "already exists" in second.stderr


def test_server_cli_serves_health_and_exits_on_sigterm(tmp_path):
    db = str(tmp_path / "serve.db")
    proc = subprocess.Popen(
        [sys.executable, "-m", "mini_spinnaker", "server", "--db", db, "--port", "0"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        line = proc.stdout.readline()
        match = re.search(r"http://127\.0\.0\.1:(\d+)", line)
        assert match, f"no listen line: {line!r} stderr={proc.stderr.read()}"
        port = int(match.group(1))
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request("GET", "/api/v1/health")
        response = conn.getresponse()
        payload = json.loads(response.read())
        conn.close()
        assert response.status == 200 and payload["status"] == "ok"
        assert "Database:" in proc.stdout.readline()
        proc.send_signal(signal.SIGTERM)
        assert proc.wait(timeout=8) == 0
        assert proc.stderr.read() == ""
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)


def test_server_cli_refuses_non_loopback_without_override(tmp_path):
    db = tmp_path / "refused.db"
    result = run_cli("server", "--host", "0.0.0.0", "--port", "0", "--db", str(db))
    assert result.returncode == 2
    assert "non-loopback" in result.stderr
    assert not db.exists()
