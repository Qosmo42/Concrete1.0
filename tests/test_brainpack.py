import io
import json
import shutil
import tomllib
import zipfile
from pathlib import Path

import pytest

from brainpack import cli, history
from brainpack.mcp_server import Server
from brainpack.redact import redact
from brainpack.vault import load_vault

SECRET = "ghp_" + "A1b2C3d4E5" * 3 + "X9y8Z7"  # fake, built at runtime


@pytest.fixture
def home(tmp_path, monkeypatch):
    h = tmp_path / "home"
    h.mkdir()
    monkeypatch.setenv("HOME", str(h))
    monkeypatch.setenv("USERPROFILE", str(h))  # Windows
    monkeypatch.delenv("BRAINPACK_HOME", raising=False)
    monkeypatch.chdir(tmp_path)
    return h


def run(*args):
    return cli.main([str(a) for a in args])


def existing_claude_setup(h: Path):
    (h / ".claude" / "skills" / "mine").mkdir(parents=True)
    (h / ".claude" / "CLAUDE.md").write_text("# My rules\n\n- Use pnpm.\n")
    (h / ".claude" / "skills" / "mine" / "SKILL.md").write_text("---\nname: mine\ndescription: My skill. Use when X.\n---\nDo X.\n")
    (h / ".claude.json").write_text(json.dumps({"numStartups": 3, "mcpServers": {
        "gh": {"type": "http", "url": "https://example.com/mcp", "headers": {"Authorization": f"Bearer {SECRET}"}},
        "db": {"command": "npx", "args": ["db-mcp"], "env": {"DB_PASSWORD": "hunter2hunter2", "DB_HOST": "localhost"}}}}))


def test_init_creates_valid_vault(home):
    assert run("init") == 0
    v = load_vault(home / ".brainpack")
    assert {s.name for s in v.skills} >= {"brain-curator", "skill-builder"}
    assert run("doctor") == 0


def test_import_claude_code_never_copies_secrets(home):
    existing_claude_setup(home)
    run("init", "--from", "claude-code")
    vault = home / ".brainpack"
    text = "\n".join(p.read_text() for p in vault.rglob("*") if p.is_file() and ".git" not in p.parts)
    assert SECRET not in text and "hunter2hunter2" not in text
    assert "${DB_PASSWORD}" in (vault / "mcp.yaml").read_text()
    assert "Use pnpm." in (vault / "instructions.md").read_text()
    assert (vault / "skills" / "mine" / "SKILL.md").exists()
    assert "# MCP servers synced" in (vault / "mcp.yaml").read_text()  # comments preserved


def test_sync_preserves_user_content_and_is_idempotent(home, capsys):
    existing_claude_setup(home)
    run("init", "--from", "claude-code")
    (home / ".codex").mkdir()
    (home / ".codex" / "config.toml").write_text('model = "x"\n\n[mcp_servers.gh]\ncommand = "mine"\n')
    assert run("sync", "-t", "claude", "-t", "codex", "-t", "gemini") == 0

    claude_md = (home / ".claude" / "CLAUDE.md").read_text()
    assert claude_md.startswith("# My rules") and "brainpack" in claude_md
    cfg = json.loads((home / ".claude.json").read_text())
    assert cfg["numStartups"] == 3 and cfg["mcpServers"]["gh"]["headers"]["Authorization"].endswith(SECRET)  # user's own entry untouched
    assert "brainpack" in cfg["mcpServers"]
    toml = tomllib.loads((home / ".codex" / "config.toml").read_text())
    assert toml["model"] == "x" and toml["mcp_servers"]["gh"]["command"] == "mine"  # user's server wins
    assert toml["mcp_servers"]["db"]["env_vars"] == ["DB_PASSWORD"]
    assert "brainpack" in json.loads((home / ".gemini" / "settings.json").read_text())["mcpServers"]
    assert (home / ".gemini" / "commands" / "handoff.toml").exists()

    capsys.readouterr()
    run("sync", "-t", "claude", "-t", "codex", "-t", "gemini")
    out = capsys.readouterr().out
    assert " create" not in out and " update" not in out and " remove" not in out


def test_clean_restores_everything_and_keeps_user_files(home):
    existing_claude_setup(home)
    before_json = json.loads((home / ".claude.json").read_text())
    run("init", "--from", "claude-code")
    run("sync", "-t", "claude", "-t", "codex")
    run("clean")
    assert (home / ".claude" / "CLAUDE.md").read_text().strip() == "# My rules\n\n- Use pnpm."
    assert json.loads((home / ".claude.json").read_text()) == before_json
    assert (home / ".claude" / "skills" / "mine" / "SKILL.md").exists()  # identical copy, but user-owned
    assert not (home / ".claude" / "skills" / "brain-curator").exists()
    assert not (home / ".codex" / "AGENTS.md").exists()


def test_removed_skill_is_removed_but_edited_copy_kept(home):
    run("init")
    run("sync", "-t", "claude")
    vault = home / ".brainpack"
    shutil.rmtree(vault / "skills" / "code-review")
    edited = home / ".claude" / "skills" / "research-brief" / "SKILL.md"
    edited.write_text(edited.read_text() + "\nmy local tweak\n")
    shutil.rmtree(vault / "skills" / "research-brief")
    run("sync", "-t", "claude")
    assert not (home / ".claude" / "skills" / "code-review").exists()
    assert edited.exists()


def test_project_scope_targets(home, tmp_path):
    run("init")
    proj = tmp_path / "proj"
    proj.mkdir()
    assert run("sync", "-p", proj, "-t", "cursor", "-t", "copilot", "-t", "codex", "-t", "agents-md") == 0
    assert (proj / ".cursor" / "rules" / "brainpack.mdc").read_text().startswith("---\ndescription:")
    assert (proj / ".github" / "skills" / "code-review" / "SKILL.md").exists()
    assert "servers" in json.loads((proj / ".vscode" / "mcp.json").read_text())
    agents = (proj / "AGENTS.md").read_text()
    assert agents.count(">>> brainpack") == 1  # shared file, one block
    run("clean", "-p", proj)
    assert proj.exists() and not list(proj.rglob("*.md")) and not list(proj.rglob("*.json"))


def test_doctor_flags_literal_secret(home):
    run("init")
    vault = home / ".brainpack"
    (vault / "mcp.yaml").write_text(f"servers:\n  x:\n    command: x\n    env:\n      API_KEY: {SECRET}\n")
    assert run("doctor") == 1
    with pytest.raises(SystemExit):
        run("sync")


def test_redaction():
    s = redact(f"key {SECRET} Authorization: Bearer abcdefghijklmnop123 mail a.b@c.de pw: password=hunter22 10.0.0.1")
    assert SECRET not in s and "abcdefghijklmnop123" not in s and "a.b@c.de" not in s and "hunter22" not in s and "10.0.0.1" not in s


def test_chatgpt_export_follows_visible_branch(tmp_path):
    conv = [{"id": "c1", "title": "T", "create_time": 1765000000, "current_node": "b", "mapping": {
        "r": {"message": None, "parent": None},
        "q": {"message": {"author": {"role": "user"}, "content": {"content_type": "text", "parts": ["question"]}}, "parent": "r"},
        "a": {"message": {"author": {"role": "assistant"}, "content": {"content_type": "text", "parts": ["old answer"]}}, "parent": "q"},
        "b": {"message": {"author": {"role": "assistant"}, "content": {"content_type": "text", "parts": ["new answer"]}}, "parent": "q"}}}]
    z = tmp_path / "e.zip"
    with zipfile.ZipFile(z, "w") as f:
        f.writestr("conversations.json", json.dumps(conv))
    [c] = history.parse_chatgpt(z)
    assert c.turns == [("user", "question"), ("assistant", "new answer")]


def test_claude_export(tmp_path):
    (tmp_path / "conversations.json").write_text(json.dumps([{"uuid": "u1", "name": "N", "created_at": "2026-01-02T00:00:00Z",
        "chat_messages": [{"sender": "human", "text": "hi"}, {"sender": "assistant", "content": [{"type": "text", "text": "hello"}]}]}]))
    [c] = history.parse_claude_export(tmp_path)
    assert c.date == "2026-01-02" and c.turns == [("user", "hi"), ("assistant", "hello")]


def test_mcp_server_protocol(home):
    run("init")
    srv = Server(home / ".brainpack")
    reqs = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "remember", "arguments": {"kind": "preference", "text": "likes tea"}}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "search", "arguments": {"query": "likes tea"}}},
        {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "read", "arguments": {"path": "../../etc/passwd"}}},
        {"jsonrpc": "2.0", "id": 6, "method": "nope"},
    ]
    out = io.StringIO()
    srv.run(io.StringIO("\n".join(json.dumps(r) for r in reqs) + "\n"), out)
    resp = {r["id"]: r for r in map(json.loads, out.getvalue().splitlines())}
    assert resp[1]["result"]["serverInfo"]["name"] == "brainpack"
    assert len(resp[2]["result"]["tools"]) == 6
    assert "memory/preferences.md" in resp[4]["result"]["content"][0]["text"]
    assert resp[5]["result"]["isError"] is True
    assert resp[6]["error"]["code"] == -32601
    assert len(resp) == 6  # the notification got no response


def test_cli_survives_legacy_windows_console(home, monkeypatch):
    out = io.TextIOWrapper(io.BytesIO(), encoding="cp1252")
    monkeypatch.setattr("sys.stdout", out)
    assert run("init") == 0  # prints ✓ — must not raise UnicodeEncodeError
    assert run("doctor") == 0


def test_mcp_server_speaks_utf8(home):
    run("init")
    srv = Server(home / ".brainpack")
    req = {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
           "params": {"name": "remember", "arguments": {"kind": "fact", "text": "يتحدث العربية · 日本語 ✓"}}}
    out = io.StringIO()
    srv.run(io.StringIO(json.dumps(req, ensure_ascii=False) + "\n"), out)
    assert json.loads(out.getvalue())["result"]["isError"] is False
    assert "日本語" in (home / ".brainpack" / "memory" / "facts.md").read_text(encoding="utf-8")
