import io
import os
import zipfile

import pytest
from conftest import FakeClock

from snapthyr.agent.backup import BackupAgent
from snapthyr.agent.restore import RestoreEngine, _target_path
from snapthyr.agent.scheduler import scheduled_drills, tick
from snapthyr.agent.verify import verify_job
from snapthyr.config import Config
from snapthyr.recovery import compare, download, new_identity, unlock
from snapthyr.runtime import Runtime
from snapthyr.service import initialize
from snapthyr.web import create_app


@pytest.fixture
def workspace(tmp_path):
    root = tmp_path / "files"
    root.mkdir()
    (root / "note").write_bytes(b"Hello")
    rt = Runtime(Config(home=str(tmp_path / "home")), FakeClock())
    initialize(rt)
    rt.catalog.add_source("Work", paths=[str(root)], policy_id=2)
    yield rt, root
    rt.close()


def test_preserved_timestamp_and_diff(workspace):
    rt, root = workspace
    agent = BackupAgent(rt)
    first = agent.run("Work", raise_on_error=True)
    file = root / "note"
    before = file.stat()
    file.write_bytes(b"HELLO")
    os.utime(file, ns=(before.st_atime_ns, before.st_mtime_ns))
    (root / "added").write_bytes(b"x")
    second = agent.run("Work", raise_on_error=True)
    diff = compare(rt.catalog, second.job_id)
    assert diff["previous"] == first.job_id
    assert diff["groups"]["Changed"]["paths"] == ["note"]
    assert diff["groups"]["Added"]["paths"] == ["added"]
    file.unlink()
    third = agent.run("Work", raise_on_error=True)
    assert compare(rt.catalog, third.job_id)["groups"]["Removed"]["paths"] == ["note"]


def test_mount_loss_and_deletion_guard(workspace):
    rt, root = workspace
    agent = BackupAgent(rt)
    for i in range(9):
        (root / str(i)).write_text(str(i))
    original = agent.run("Work", raise_on_error=True)
    for i in range(5):
        (root / str(i)).unlink()
    rt.clock.advance(days=9)
    assert not agent.run("Work").ok
    assert rt.catalog.last_job(1)["id"] == original.job_id
    assert agent.run("Work", "full").ok
    for child in root.iterdir():
        child.unlink()
    assert not agent.run("Work", "full").ok


def test_new_file_during_backup(workspace, monkeypatch):
    rt, root = workspace
    agent = BackupAgent(rt)
    split = agent.chunker.stream

    def changed(f):
        yield from split(f)
        (root / "late").write_bytes(b"new data")

    monkeypatch.setattr(agent.chunker, "stream", changed)
    assert not agent.run("Work").ok
    assert rt.catalog.last_job(1) is None
    assert BackupAgent(rt).run("Work").ok
    assert RestoreEngine(rt).restore("Work", root.parent / "out").files_restored == 2


def test_failure_of_catalogue_upload_keeps_data(workspace, monkeypatch):
    rt, root = workspace
    agent = BackupAgent(rt)

    def fail(*args):
        raise OSError("storage unavailable")

    monkeypatch.setattr(agent, "write_catalog_copy", fail)
    result = agent.run("Work")
    assert result.ok and rt.catalog.setting("catalog_copy_error")
    assert RestoreEngine(rt).restore("Work", root.parent / "out").verified
    assert BackupAgent(rt).run("Work").ok
    assert not rt.catalog.setting("catalog_copy_error")


def test_do_not_replace_key(tmp_path):
    cfg = Config(home=str(tmp_path / "keys"))
    rt = Runtime(cfg)
    path = rt.kms.path
    rt.close()
    path.rename(path.with_suffix(".saved"))
    with pytest.raises(RuntimeError, match="Missing local recovery key"):
        Runtime(cfg)
    assert not path.exists()
    other = Runtime(Config(home=str(tmp_path / "different")))
    path.write_bytes(other.kms.path.read_bytes())
    other.close()
    with pytest.raises(RuntimeError, match="does not match"):
        Runtime(cfg)


def test_bad_replica_does_not_get_receipt(workspace):
    rt, root = workspace
    result = BackupAgent(rt).run("Work", raise_on_error=True)
    rt.cloud.process_replication()
    assert verify_job(rt, result.job_id, replica_only=True).healthy
    store = rt.replica()
    obj = store.list_objects("chunks/")[0]
    store.b.data_path(obj.version_id).write_bytes(b"damaged")
    assert not verify_job(rt, result.job_id, replica_only=True).healthy
    assert rt.catalog.one("SELECT failed FROM receipts WHERE store='replica'")[0] == 1
    assert verify_job(rt, result.job_id).healthy


def test_wait_for_replication_and_handle_corruption(workspace):
    rt, _ = workspace
    rt.cloud.replication_enabled = False
    assert BackupAgent(rt).run("Work").ok
    assert rt.cloud.replication_status()["pending"] >= 3
    obj = rt.primary().list_objects("chunks/")[0]
    rt.primary().b.data_path(obj.version_id).write_bytes(b"damage")
    rt.cloud.replication_enabled = True
    rt.cloud.process_replication()
    assert not rt.replica().list_objects("chunks/")
    assert rt.cloud.replication_status()["pending"] == 1


def test_scheduled_drill_does_not_repeat_until_due(workspace):
    rt, _ = workspace
    tick(rt)
    assert not rt.catalog.drills()
    rt.catalog.save_setting("drill_days_2", 7)
    assert scheduled_drills(rt) == [{"tier": 2, "ok": True}]
    assert not scheduled_drills(rt)
    rt.clock.advance(days=7)
    assert scheduled_drills(rt)[0]["ok"]
    assert any(r["kind"] == "dr_target" for r in rt.catalog.alerts())


def test_recovery_kit_no_catalogue(workspace):
    rt, root = workspace
    BackupAgent(rt).run("Work", raise_on_error=True)
    rt.cloud.process_replication()
    out = rt.cfg.home_path / "restored" / "test"
    assert RestoreEngine(rt).restore("Work", out, replica_only=True).verified
    (out / "unlisted").write_text("Never include unrelated files")
    event = rt.catalog.restore_events()[0]
    public, secret = new_identity()
    with download(rt, event, public)[0] as f:
        encrypted = f.read()
    assert encrypted.startswith(b"age-encryption.org/v1") and b"Hello" not in encrypted
    with zipfile.ZipFile(io.BytesIO(unlock(encrypted, secret))) as z:
        assert z.namelist() == ["note"] and z.read("note") == b"Hello"
    with pytest.raises(ValueError):
        unlock(encrypted[:-1], secret)
    with pytest.raises(ValueError):
        unlock(encrypted, new_identity()[1])
    (out / "note").write_bytes(b"HELLO")
    with pytest.raises(ValueError):
        download(rt, event)


def test_no_overwrite_or_partial_selection(workspace):
    rt, root = workspace
    BackupAgent(rt).run("Work", raise_on_error=True)
    with pytest.raises(ValueError):
        RestoreEngine(rt).restore("Work", root)
    assert not RestoreEngine(rt).restore("Work", root.parent / "new", paths=["note", "missing"]).ok
    assert not (root.parent / "new" / "note").exists()


@pytest.mark.parametrize(
    "relative", ["../doc", "c:/tmp/doc", "file:alternate", "/absolute", "dir\\file", ".."]
)
def test_portable_paths(tmp_path, relative):
    with pytest.raises(ValueError):
        _target_path(tmp_path, relative)


def test_session_roles_and_headers(workspace):
    rt, _ = workspace
    app = create_app(rt, scheduler=False)
    c = app.test_client()
    assert c.get("/").headers["X-Content-Type-Options"] == "nosniff"
    with c.session_transaction() as s:
        token = s["csrf"]
    assert c.post("/api/recovery-key", data={"csrf": token}).status_code == 401
    assert (
        c.post("/auth", headers={"Origin": "https://example.org"}, data={"csrf": token}).status_code
        == 403
    )
    assert c.get("/", headers={"Host": "example.org"}).status_code == 400
    app.worker.pool.shutdown()


def test_health_requires_both_current_receipts(workspace):
    from snapthyr.health import health

    rt, root = workspace
    assert "no_restore_point" in health(rt)["sources"][0]["issues"]
    job = BackupAgent(rt).run("Work", raise_on_error=True).job_id
    rt.cloud.process_replication()
    assert verify_job(rt, job).healthy
    assert "replica_unchecked" in health(rt)["sources"][0]["issues"]
    assert verify_job(rt, job, replica_only=True).healthy
    assert health(rt)["ok"], health(rt)
    rt.clock.advance(days=8)
    assert "replica_stale" in health(rt)["sources"][0]["issues"]
    (root / "note").write_bytes(b"changed")
    BackupAgent(rt).run("Work", raise_on_error=True)
    assert "primary_unchecked" in health(rt)["sources"][0]["issues"]


def test_cli_checks_latest_and_health(tmp_path, capsys):
    import json

    from snapthyr.__main__ import main

    args = ["--home", str(tmp_path / "home")]
    source = tmp_path / "work"
    source.mkdir()
    (source / "text").write_bytes(b"data")
    main(args + ["init"])
    main(args + ["add", "Work", str(source)])
    main(args + ["backup", "Work"])
    with pytest.raises(SystemExit) as exc:
        main(args + ["health"])
    assert exc.value.code == 1
    main(args + ["verify", "--latest"])
    main(args + ["verify", "--latest", "--replica"])
    capsys.readouterr()
    main(args + ["health"])
    assert json.loads(capsys.readouterr().out)["ok"]


def test_new_install_only_allows_administrator_setup(tmp_path):
    rt = Runtime(Config(home=str(tmp_path / "workspace")))
    app = create_app(rt, scheduler=False)
    try:
        client = app.test_client()
        assert b"Create administrator" in client.get("/").data
        assert client.get("/api/state").status_code == 401
        assert {r.rule for r in app.url_map.iter_rules() if r.rule.count("/") == 1} == {
            "/",
            "/auth",
            "/logout",
        }
        assert not rt.catalog.sources()
        assert not rt.catalog.jobs()
        assert not rt.catalog.drills()
        assert not rt.catalog.one("SELECT id FROM users")
    finally:
        app.worker.pool.shutdown()
        rt.close()
