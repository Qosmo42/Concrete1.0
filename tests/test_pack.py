import json
import zipfile

import pytest

from brainpack import cli, history
from brainpack.pack import pack, verify


def test_private_pack(tmp_path):
    src = tmp_path / "input"
    src.mkdir()
    original = src / "export.zip"
    chat = {"uuid": "abcdef1", "project_uuid": "p", "chat_messages": [
        {"sender": "human", "text": "Decision: " + "x" * 15000 + " final", "attachments": [{"name": "missing.pdf"}]},
        {"content": [{"type": "artifact", "content": "<script>unsafe</script>"}]}]}
    with zipfile.ZipFile(original, "w") as z:
        z.writestr("conversations.json", json.dumps([chat, chat]))
        z.writestr("conversations-2.json", json.dumps([dict(chat, uuid="abcdef2")]))
        z.writestr("projects.json", json.dumps([{"uuid": "p", "name": "Lab"}]))
        z.writestr("../outside", "ignored")
    (src / "memory.md").write_text("me@example.com", encoding="utf-8")
    dest = tmp_path / "safe"
    root = pack(src, dest)
    assert pack(src, dest) == root
    assert cli.main(["verify", str(root)]) == 0
    mapping = json.loads((root / "sources.json").read_bytes())
    assert (root / "originals" / mapping["export.zip"]).read_bytes() == original.read_bytes()
    report = json.loads((root / "report.json").read_bytes())
    assert report["conversations"] == report["embedded texts"] == report["unresolved references"] == 2
    assert report["duplicate records"] == 1
    assert len(list((root / "review/history").glob("*/*.md"))) == 2
    assert b" final" in (root / "review/research.md").read_bytes()
    assert b"Lab" in (root / "review/projects/0000.md").read_bytes()
    assert b"example.com" not in (root / "review/memory.md").read_bytes()
    assert b"<script>" not in (root / "index.html").read_bytes()
    assert not (root / "outside").exists()
    (src / "memory.md").write_text("updated")
    assert pack(src, dest) != root
    (root / "assets.json").unlink()
    with pytest.raises(ValueError):
        verify(root)


def test_refuse_bad_inputs(tmp_path):
    src = tmp_path / "conversations.json"
    src.write_text("invalid")
    assert cli.main(["pack", str(src), str(tmp_path / "safe")]) == 2
    assert not list((tmp_path / "safe").iterdir())
    with pytest.raises(ValueError):
        pack(tmp_path, tmp_path / "inside")
    (tmp_path / "brain.yaml").touch()
    with pytest.raises(ValueError):
        pack(src, tmp_path / "vault")


def test_long_text_and_paths(tmp_path):
    chat = history.Conversation("../../x", "title", "../", turns=[("assistant", "a" * 6500 + " end")])
    history.write_archive([chat], tmp_path)
    assert b" end" in next(tmp_path.glob("*/*.md")).read_bytes()


def test_self_pack(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    config = tmp_path / ".codex"
    config.mkdir()
    (config / "AGENTS.md").write_text("rules")
    (config / "auth.json").write_text("private")
    (config / "skills/demo").mkdir(parents=True)
    (config / "skills/demo/SKILL.md").write_text("demo")
    (config / "skills/demo/.env").write_text("private")
    output = tmp_path / "out"
    assert cli.main(["self-pack", "codex", str(output)]) == 0
    [root] = output.iterdir()
    assert (root / "profile/.codex/skills/demo/SKILL.md").read_text() == "demo"
    assert len(list((root / "originals").iterdir())) == 2
    assert not any(b"private" in p.read_bytes() for p in (root / "originals").iterdir())


def test_recover_originals(tmp_path):
    source = tmp_path / "input"
    source.mkdir()
    (source / "paper.pdf").write_bytes(bytes(range(256)))
    (source / "copy.pdf").write_bytes(bytes(range(256)))
    root = pack(source, tmp_path / "snapshots")
    out = tmp_path / "recovery"
    assert cli.main(["restore", str(root), str(out)]) == 0
    assert (out / "paper.pdf").read_bytes() == (out / "copy.pdf").read_bytes() == bytes(range(256))
    assert cli.main(["restore", str(root), str(out)]) == 2


def test_handoff_only(tmp_path):
    handoff = tmp_path / "HANDOFF.md"
    handoff.write_text("Decision: collect a second sample.\n", encoding="utf-8")
    root = pack(handoff, tmp_path / "snapshots")
    assert b"second sample" in (root / "review/research.md").read_bytes()
    assert b"second sample" in (root / "review/memory.md").read_bytes()
    (root / "unexpected.txt").write_text("extra")
    assert cli.main(["verify", str(root)]) == 2


def test_reject_links(tmp_path):
    link = tmp_path / "external"
    outside = tmp_path / "file"
    outside.write_bytes(b"private")
    try:
        link.symlink_to(outside)
    except OSError:
        pytest.skip("Host does not support symlinks for this user")
    with pytest.raises(ValueError, match="Linked input"):
        pack(link, tmp_path / "snapshots")
