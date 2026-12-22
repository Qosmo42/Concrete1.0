"""Unit and integration tests for Nexus Local AI Assistant."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Dict

from fastapi.testclient import TestClient

from assistant.agent import LocalAIAgent
from assistant.config import load_config
from assistant.safety import RiskLevel, SafetyGuard
from assistant.tools import ToolRegistry
from assistant.web.server import app


class FakeOllamaClient:
    """Mock Ollama client that simulates a tool call followed by a final answer."""

    def __init__(self, target_dir: str):
        self.calls = 0
        self.target_dir = target_dir

    def chat(self, model: str, messages: list, tools: list, options: dict) -> Dict[str, Any]:
        self.calls += 1
        if self.calls == 1:
            return {
                "message": {
                    "role": "assistant",
                    "content": "",
                    "tool_calls": [
                        {
                            "function": {
                                "name": "list_directory",
                                "arguments": {"path": self.target_dir},
                            }
                        }
                    ],
                }
            }
        return {
            "message": {
                "role": "assistant",
                "content": "Listed the directory successfully.",
            }
        }


def test_config_and_registry():
    cfg = load_config()
    reg = ToolRegistry(cfg)
    tools = reg.get_ollama_tools()
    names = {t["function"]["name"] for t in tools}
    assert "list_directory" in names
    assert "run_powershell" in names
    assert "open_application" in names
    assert "web_navigate_and_extract" in names
    assert "git_status_and_diff" in names
    assert "send_email" in names


def test_safety_guard():
    cfg = load_config()
    guard = SafetyGuard(cfg.safety)

    safe_dec = guard.evaluate("list_directory", {"path": "~"})
    assert safe_dec.risk == RiskLevel.SAFE
    assert not safe_dec.requires_confirmation

    sens_dec = guard.evaluate("run_powershell", {"command": "Get-Process"})
    assert sens_dec.risk == RiskLevel.SENSITIVE
    assert sens_dec.requires_confirmation

    blk_dec = guard.evaluate("run_powershell", {"command": "format C:"})
    assert blk_dec.risk == RiskLevel.BLOCKED


def test_file_tools_and_organize(tmp_path: Path):
    (tmp_path / "report.pdf").write_text("pdf", encoding="utf-8")
    (tmp_path / "photo.png").write_text("png", encoding="utf-8")
    (tmp_path / "script.py").write_text("print(1)", encoding="utf-8")

    cfg = load_config()
    reg = ToolRegistry(cfg)

    dry = asyncio.run(reg.execute("organize_folder_by_type", {"directory": str(tmp_path), "dry_run": True}))
    assert "[DRY RUN]" in dry
    assert (tmp_path / "report.pdf").exists()

    real = asyncio.run(reg.execute("organize_folder_by_type", {"directory": str(tmp_path), "dry_run": False}))
    assert "Organized 3 file(s)" in real
    assert (tmp_path / "Documents" / "report.pdf").exists()
    assert (tmp_path / "Images" / "photo.png").exists()
    assert (tmp_path / "Code" / "script.py").exists()


def test_agent_loop_with_mock_ollama(tmp_path: Path):
    (tmp_path / "hello.txt").write_text("world", encoding="utf-8")
    cfg = load_config()
    agent = LocalAIAgent(cfg, client=FakeOllamaClient(str(tmp_path)))

    events = []

    async def on_ev(ev: Dict[str, Any]) -> None:
        events.append(ev)

    reply = asyncio.run(agent.run_turn("List my temp folder", on_event=on_ev))
    assert "Listed the directory successfully" in reply
    assert any(e["type"] == "tool_call" and e["tool"] == "list_directory" for e in events)
    assert any(e["type"] == "tool_result" and "hello.txt" in e["result"] for e in events)


def test_web_dashboard_api():
    client = TestClient(app)
    res = client.get("/")
    assert res.status_code == 200
    assert "J.A.R.V.I.S." in res.text

    status = client.get("/api/status")
    assert status.status_code == 200
    data = status.json()
    assert data["model"] == "qwen2.5:7b"
    assert len(data["tools"]) >= 25
