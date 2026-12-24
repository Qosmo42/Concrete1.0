import base64
import json
import shutil

import pytest

from brainpack import cli, storage


def run(root, *args):
    return cli.main(["--vault", str(root), *map(str, args)])


@pytest.fixture
def pair(tmp_path):
    a, b, cloud = (tmp_path / name for name in ("a", "b", "cloud"))
    assert run(a, "setup", "--folder", cloud, "--device", "Alice", "--yes") == 0
    assert run(b, "connect", "--folder", cloud, "--device", "Bob", "--yes") == 0
    return a, b, cloud


def test_incremental(pair, capsys):
    a, b, cloud = pair
    assert (b / "identity.md").read_bytes() == (a / "identity.md").read_bytes()
    before = set(cloud.iterdir())
    (a / "memory/a.md").write_text("local decision")
    (b / "knowledge/b.md").write_text("other decision")
    (b / "history").mkdir()
    (b / "history/private.md").write_text("unshared")
    (b / "mcp.yaml").write_text("unshared")
    for root in (a, b, a, b):
        assert run(root, "exchange") == 0
    assert (b / "memory/a.md").read_text() == "local decision"
    assert (a / "knowledge/b.md").read_text() == "other decision"
    assert len(set(cloud.iterdir()) - before) == 2
    assert all(b"unshared" not in p.read_bytes() for p in cloud.iterdir())
    assert run(a, "devices") == 0
    assert "Bob" in capsys.readouterr().out
    (a / "memory/a.md").unlink()
    assert run(a, "exchange") == run(b, "exchange") == 0
    assert not (b / "memory/a.md").exists()


def test_conflict(pair):
    a, b, cloud = pair
    for root, value in ((a, "left"), (b, "right")):
        (root / "instructions.md").write_text(value)
    assert run(a, "exchange") == 0
    assert run(b, "exchange") == run(a, "exchange") == 1
    assert (a / "instructions.md").read_text() == "left"
    assert (b / "instructions.md").read_text() == "right"
    assert len(list((a / ".brainpack/devices/review").glob("*/instructions.md.txt"))) == 2
    (a / "instructions.md").write_text("combined")
    assert run(a, "resolve", "instructions.md", "--use", "local") == 0
    assert run(b, "exchange") == 0
    assert (b / "instructions.md").read_text() == "combined"


def test_disconnected_replicas(pair, tmp_path):
    a, b, cloud = pair
    assert run(a, "exchange") == 0
    other = tmp_path / "replica"
    shutil.copytree(cloud, other)
    config = b / ".brainpack/devices/device.json"
    config.write_text(json.dumps({**json.loads(config.read_bytes()), "folder": str(other)}))
    for root in (a, b):
        (root / "identity.md").write_text(root.name)
        assert run(root, "exchange") == 0
    shutil.copytree(other, cloud, dirs_exist_ok=True)
    shutil.copytree(cloud, other, dirs_exist_ok=True)
    assert run(a, "exchange") == run(b, "exchange") == 1
    chosen = next(p.parent.name for p in (a / ".brainpack/devices/review").glob("*/identity.md.txt") if p.read_text() == "b")
    assert run(a, "resolve", "identity.md", "--use", chosen) == 0
    assert (a / "identity.md").read_text() == "b"


def test_missing_records_and_secrets(pair):
    a, b, cloud = pair
    (a / "memory/new.md").write_text("password: " + "x" * 20)
    assert run(a, "exchange") == 2
    (a / "memory/new.md").unlink()
    next(p for p in cloud.iterdir() if p.name != storage.MARKER).unlink()
    assert run(b, "exchange") == 2
    assert run(a, "connect", "--folder", cloud, "--yes", "--device", "again") == 2


def test_github(tmp_path, monkeypatch):
    objects = {}
    info = {"private": True, "visibility": "private", "fork": False, "full_name": "me/personal", "default_branch": "main"}

    def fake(endpoint, payload=None):
        if endpoint == "user":
            return {"login": "me"}
        if endpoint == "user/repos":
            assert not info.get("created")
            assert payload == {"name": "personal", "private": True, "auto_init": True}
            info["created"] = True
            return info
        if endpoint == "repos/me/personal":
            if not info.get("created"):
                raise storage.MissingRepository("not created")
            return info
        if endpoint.endswith("/git/trees/HEAD?recursive=1"):
            return {"tree": [{"path": p, "mode": "100644"} for p in objects]}
        path = endpoint.split("/contents/")[1]
        if payload:
            assert path not in objects
            objects[path] = payload["content"]
            return {}
        return {"encoding": "base64", "size": len(base64.b64decode(objects[path])), "content": objects[path]}

    monkeypatch.setattr(storage, "api", fake)
    a, b = tmp_path / "a", tmp_path / "b"
    assert run(a, "setup", "--github", "personal", "--device", "first", "--yes") == 0
    assert run(b, "setup", "--github", "personal", "--device", "second", "--yes") == 0
    assert (a / "instructions.md").read_bytes() == (b / "instructions.md").read_bytes()
    info["private"] = False
    assert run(b, "exchange") == 2


def test_decline(tmp_path, monkeypatch):
    monkeypatch.setattr("builtins.input", lambda _: "n")
    assert run(tmp_path / "a", "setup", "--folder", tmp_path / "cloud", "--device", "new") == 0
    assert not list(tmp_path.iterdir())


def test_setup_joins_and_creates_new_paths(pair, tmp_path):
    a, _, cloud = pair
    c = tmp_path / "third"
    note = "knowledge/deep/project.md"
    (a / note).parent.mkdir()
    (a / note).write_text("new project")
    assert run(a, "exchange") == 0
    assert run(c, "setup", "--folder", cloud, "--device", "mobile", "--yes") == 0
    assert (c / note).read_text() == "new project"
    state = c / ".brainpack/devices/device.json"
    initial = json.loads(state.read_bytes())
    assert len(initial["devices"]) == 3
    (c / "memory/new.md").write_text("new note")
    assert run(c, "setup") == run(a, "exchange") == 0
    assert json.loads(state.read_bytes())["device"] == initial["device"]
    assert (a / "memory/new.md").read_text() == "new note"
    assert run(c, "setup", "--folder", tmp_path / "other") == 2


def test_unrelated_folder(tmp_path):
    folder = tmp_path / "unrelated"
    folder.mkdir()
    (folder / "test.txt").write_text("existing work")
    assert run(tmp_path / "vault", "setup", "--folder", folder, "--device", "new", "--yes") == 2
    assert [p.name for p in folder.iterdir()] == ["test.txt"]
