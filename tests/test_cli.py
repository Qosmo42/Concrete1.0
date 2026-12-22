"""End-to-end CLI and dashboard API tests run in a temporary directory."""

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from typer.testing import CliRunner

from agentguard.cli import app
from agentguard.dashboard.server import create_app

runner = CliRunner()


def test_cli_end_to_end(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "audit.db"
    rules_file = tmp_path / "agentguard.yaml"
    export_file = tmp_path / "out.jsonl"

    monkeypatch.setenv("AGENTGUARD_DB", str(db_path))
    monkeypatch.chdir(tmp_path)

    # 1. init
    res = runner.invoke(app, ["init", "--output", str(rules_file)])
    assert res.exit_code == 0, res.output
    assert rules_file.exists()

    # 2. check dangerous command -> exit code 2 (block)
    res_block = runner.invoke(app, ["check", "rm -rf ~"])
    assert res_block.exit_code == 2
    assert "BLOCKED" in res_block.output

    # 3. check ask command -> exit code 3 (ask)
    res_ask = runner.invoke(app, ["check", "git reset --hard"])
    assert res_ask.exit_code == 3
    assert "ASK" in res_ask.output

    # 4. check safe command -> exit code 0 (allow)
    res_allow = runner.invoke(app, ["check", "ls -la"])
    assert res_allow.exit_code == 0
    assert "ALLOW" in res_allow.output

    # 5. run a harmless wrapped command
    res_run = runner.invoke(app, ["run", "--", sys.executable, "-c", "print('hello')"])
    assert res_run.exit_code == 0

    # 6. Claude Code hook config + stdin payload check
    cfg_res = runner.invoke(app, ["hook", "claude-code-config"])
    assert cfg_res.exit_code == 0
    cfg = json.loads(cfg_res.output)
    assert "PreToolUse" in cfg["hooks"]

    hook_payload = json.dumps(
        {
            "tool_name": "Bash",
            "tool_input": {"command": "git push --force origin main"},
            "cwd": str(tmp_path),
            "session_id": "test-session",
        }
    )
    hook_res = runner.invoke(app, ["hook", "claude-code"], input=hook_payload)
    assert hook_res.exit_code == 0
    hook_out = json.loads(hook_res.output)
    assert hook_out["hookSpecificOutput"]["permissionDecision"] == "deny"

    # 7. stats & export
    stats_res = runner.invoke(app, ["stats"])
    assert stats_res.exit_code == 0
    assert "Total: 5" in stats_res.output

    exp_res = runner.invoke(app, ["export", str(export_file)])
    assert exp_res.exit_code == 0
    assert export_file.exists()
    assert len(export_file.read_text(encoding="utf-8").strip().splitlines()) == 5

    # 8. Dashboard FastAPI read-only endpoints
    client = TestClient(create_app(db_path=db_path))
    assert client.get("/").status_code == 200
    assert "Agentguard" in client.get("/").text
    assert client.get("/api/stats").json()["total"] == 5
    assert client.get("/api/stats").json()["block"] == 2
    assert len(client.get("/api/entries?decision=block").json()) == 2
    assert len(client.get("/api/sessions").json()) >= 1
