import io
import os
import sqlite3

import pyotp
import pytest
from conftest import FakeClock

from snapthyr.agent.backup import BackupAgent
from snapthyr.agent.manifest import MAGIC_CATALOG, unpack
from snapthyr.agent.restore import RestoreEngine, _target_path
from snapthyr.agent.scheduler import tick
from snapthyr.agent.verify import verify_job
from snapthyr.config import Config
from snapthyr.errors import AccessDenied, RetentionActive, SnapthyrError
from snapthyr.runtime import Runtime
from snapthyr.service import costs, exercise, initialize
from snapthyr.web import create_app


@pytest.fixture
def rt(tmp_path):
    rt = Runtime(Config(home=str(tmp_path / "state"), sim_replication_latency_s=0), FakeClock())
    initialize(rt)
    src = tmp_path / "source"
    src.mkdir()
    (src / "one.txt").write_bytes(b"version 1")
    (src / "nested").mkdir()
    (src / "nested" / "two.txt").write_bytes(b"also important")
    rt.catalog.add_source("Files", paths=[str(src)], policy_id=2)
    yield rt
    rt.close()


def test_file_folder_deletion_and_point_in_time(rt, tmp_path):
    agent = BackupAgent(rt)
    first = agent.run("Files", raise_on_error=True)
    rt.clock.advance(minutes=2)
    assert agent.run("Files").message.startswith("no changes")
    (tmp_path / "source" / "one.txt").unlink()
    rt.clock.advance(minutes=3)
    j = agent.run("Files")
    assert j.files_total == 1 and j.manifest_key
    r = RestoreEngine(rt)
    out = tmp_path / "recovered"
    assert r.restore("Files", out, at=rt.catalog.job(first.job_id)["finished_at"]).verified
    assert (out / "one.txt").read_bytes() == b"version 1"
    assert r.restore("Files", tmp_path / "folder", paths=["nested"]).files_restored == 1
    assert not r.restore("Files", tmp_path / "unknown", paths=["unknown"]).ok
    with pytest.raises(ValueError):
        _target_path(out, "../../outside")
    rt.catalog.x("UPDATE backup_jobs SET expired=1 WHERE id=?", (first.job_id,))
    with pytest.raises(SnapthyrError):
        r.restore("Files", out, job_id=first.job_id)


def test_dedup_across_sources_and_catalogue(rt, tmp_path):
    agent = BackupAgent(rt)
    rt.catalog.add_source("Mirror", paths=[str(tmp_path / "source")], policy_id=2)
    assert agent.run("Files").chunks_new == 2
    assert agent.run("Mirror").chunks_dedup == 2
    rt.cloud.process_replication()
    rt.cloud.set_region_available(rt.cfg.primary_region, False)
    assert RestoreEngine(rt).restore("Mirror", tmp_path / "dr", replica_only=True).verified
    dbdata, ctx = unpack(MAGIC_CATALOG, rt.replica().get_object("catalog/latest.cbc"), rt.kms)
    assert ctx["catalog"] == 2 and dbdata.startswith(b"SQLite")
    assert (tmp_path / "dr" / "one.txt").read_bytes() == b"version 1"
    with pytest.raises(SnapthyrError):
        RestoreEngine(rt).restore("Mirror", tmp_path / "wrong", job_id=1)


def test_scheduler_failure_and_rpo(rt, tmp_path):
    rt.cloud.replication_latency_s = 1800
    tick(rt)
    rt.clock.advance(minutes=17)
    tick(rt)
    assert any(a["kind"] == "replication_delay" for a in rt.catalog.alerts())
    rt.clock.advance(hours=30)
    (tmp_path / "source").rename(tmp_path / "moved")
    result = tick(rt)
    assert result["backups"][0]["status"] == "failed"
    assert "Files" in result["rpo_breaches"]
    assert rt.catalog.last_job(1)["id"] == 1


def test_differential_and_transfer_retry(rt, tmp_path):
    agent = BackupAgent(rt)
    rt.cloud.fail_next_puts = 2
    assert agent.run("Files").ok
    rt.cloud.corrupt_next_put = True
    (tmp_path / "source" / "one.txt").write_bytes(b"new contents")
    assert agent.run("Files", "differential").files_changed == 1
    assert agent.run("Files", "incremental").bytes_uploaded == 0
    rt.cloud.fail_next_puts = 9
    assert not agent.run("Files", "full").ok


def test_lifecycle_thaw_and_policy(rt, tmp_path):
    agent = BackupAgent(rt)
    j = agent.run("Files")
    rt.cloud.process_replication()
    for days, storage in [(30, "STANDARD_IA"), (60, "GLACIER"), (275, "DEEP_ARCHIVE")]:
        rt.clock.advance(days=days)
        rt.cloud.run_lifecycle()
        assert rt.primary().list_objects("chunks/")[0].storage_class == storage
    engine = RestoreEngine(rt)
    assert engine.restore("Files", tmp_path / "out").status == "pending_thaw"
    rt.clock.advance(hours=13)
    assert engine.restore("Files", tmp_path / "out").verified
    rt.catalog.x("UPDATE policies SET retention_days=100 WHERE id=2")
    assert agent.run("Files").ok
    assert rt.catalog.job(j.job_id)["expired"]
    assert rt.kms.describe()["versions"] == 2


def test_database_and_drill(rt, tmp_path):
    db = tmp_path / "live.sqlite"
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE x(a)").execute("INSERT INTO x VALUES (123)")
    con.commit()
    rt.catalog.add_source("Portal", "sqlite", db_config={"path": str(db)}, policy_id=1)
    assert BackupAgent(rt).run("Portal", raise_on_error=True).ok
    con.close()
    assert "Verified" in exercise(rt, 1, "tests")
    drill = rt.catalog.drills()[0]
    assert drill["status"] == "success" and drill["observed_rto_min"] >= 0
    rr = RestoreEngine(rt).restore_database("Portal", tmp_path / "db")
    con = sqlite3.connect(rr.restored[0])
    assert con.execute("SELECT a FROM x").fetchone()[0] == 123
    con.close()


def test_security_st1_st2_st3_st4_st7_st9(rt):
    s = rt.primary()
    with pytest.raises(AccessDenied):
        s.put_object("x", b"data", sse=None)
    with pytest.raises(AccessDenied):
        s.bind(s.principal.insecure()).get_object("x")
    obj = s.put_object("x", b"data")
    with pytest.raises(AccessDenied):
        s.delete_object("x")
    with pytest.raises(RetentionActive):
        rt.primary("admin").delete_object("x", obj.version_id)
    rt.clock.advance(days=31)
    with pytest.raises(AccessDenied):
        rt.primary("admin", False).delete_object("x", obj.version_id)
    audit = rt.cloud.cloudtrail()
    assert len(audit) >= 6 and sum(not a["allowed"] for a in audit) >= 4


def test_st5_changed_original_and_st8_key_disabled(rt, tmp_path):
    job = BackupAgent(rt).run("Files")
    src = tmp_path / "source" / "one.txt"
    src.write_bytes(os.urandom(160))
    assert BackupAgent(rt).run("Files").ok
    rt.kms.disable()
    engine = RestoreEngine(rt)
    assert not engine.restore("Files", tmp_path / "blocked", job_id=job.job_id).ok
    rt.kms.enable()
    assert engine.restore("Files", tmp_path / "safe", job_id=job.job_id).verified
    assert (tmp_path / "safe" / "one.txt").read_bytes() == b"version 1"
    assert len(src.read_bytes()) == 160


def test_st6_corruption_and_repair(rt, tmp_path):
    job = BackupAgent(rt).run("Files")
    rt.cloud.process_replication()
    store = rt.primary()
    obj = store.list_objects("chunks/")[0]
    p = store.b.data_path(obj.version_id)
    data = bytearray(p.read_bytes())
    data[-1] ^= 1
    p.write_bytes(data)
    assert not RestoreEngine(rt).restore("Files", tmp_path / "bad").verified
    assert verify_job(rt, job.job_id).repaired
    assert verify_job(rt, job.job_id).healthy
    assert RestoreEngine(rt).restore("Files", tmp_path / "good").verified


def test_mysql_mirror_and_cost(rt, tmp_path):
    from snapthyr.sqlsync import sync_to_sql

    rt.cfg.database_url = "sqlite:///" + (tmp_path / "mirror.db").as_posix()
    BackupAgent(rt).run("Files", raise_on_error=True)
    counts = sync_to_sql(rt.catalog, rt.cfg.database_url)
    assert counts["backup_jobs"] == 1 and counts["chunks"] == 2 and "users" not in counts
    assert costs(10000)["cloud"] == 7848 and costs(10000)["tape"] == 22200


def test_mfa_and_upload_download(rt):
    import re

    app = create_app(rt, scheduler=False)
    app.testing = True
    c = app.test_client()
    assert c.get("/api/state").status_code == 401
    assert c.post("/api/tick").status_code == 403
    page = c.get("/?setup=1").text
    secret = re.search(r"<code>([A-Z2-7]+)</code>", page)[1]
    with c.session_transaction() as s:
        token = s["csrf"]
    form = {"username": "admin", "password": "a long test password", "csrf": token, "otp": "123"}
    assert c.post("/auth", data=form).status_code == 302
    assert c.get("/api/state").status_code == 401
    form["otp"] = pyotp.TOTP(secret).now()
    c.post("/auth", data=form, follow_redirects=True)
    with c.session_transaction() as s:
        headers = {"X-CSRF-Token": s["csrf"]}
    assert c.get("/api/state").status_code == 200
    for action in ("advance", "failover", "failback"):
        assert c.post("/api/" + action, headers=headers).status_code == 404
    payload = b"test content"

    def post(action, data):
        r = c.post("/api/" + action, headers=headers, data=data)
        assert r.status_code == 200, r.data
        app.worker.pool.submit(lambda: None).result(timeout=12)
        assert app.worker.last["ok"], app.worker.last

    post("upload", {"name": "Project", "files": (io.BytesIO(payload), "hello.txt")})
    post("restore", {"job": 1, "region": "replica"})
    r = c.get("/download/1")
    assert r.data == payload
    r.close()
    c.post("/logout", headers=headers)
    assert c.get("/api/state").status_code == 401
    app.worker.pool.shutdown()


def test_boundaries_and_multipart(rt):
    import io
    import os

    from snapthyr.chunking import Chunker

    content = os.urandom(240000)
    fast = Chunker(1024, 4096, 16384)
    slow = Chunker(1024, 4096, 16384, use_numpy=False)
    parts = list(fast.stream(io.BytesIO(content)))
    assert parts == slow.split_bytes(content)
    assert b"".join(parts) == content
    assert all(1024 <= len(c) <= 16384 for c in parts[:-1])
    data = os.urandom(9 * 1024**2)
    obj = BackupAgent(rt).upload_verified(rt.primary(), "multipart", data)
    assert obj.checksum_sha256.endswith("-2")
    rt.cloud.process_replication()
    assert rt.replica().get_object("multipart") == data


def test_archive_retention_and_three_tiers(rt, tmp_path):
    rt.catalog.add_source("Archive", paths=[str(tmp_path / "source")], policy_id=3)
    BackupAgent(rt).run("Archive", raise_on_error=True)
    assert "Verified" in exercise(rt, 3, "test")
    obj = rt.primary().list_objects("archive/chunks/")[0]
    assert obj.lock_mode == "COMPLIANCE"
    rt.clock.advance(days=120)
    with pytest.raises(RetentionActive):
        rt.primary("admin").delete_object(obj.key, obj.version_id)
    rt.cloud.run_lifecycle()
    assert rt.primary().head_object(obj.key).storage_class == "GLACIER"


def test_secondary_verification_independent_of_primary(rt):
    job = BackupAgent(rt).run("Files", raise_on_error=True)
    rt.cloud.process_replication()
    rt.cloud.set_region_available(rt.cfg.primary_region, False)
    assert verify_job(rt, job.job_id, replica_only=True).ok == 2
    rt.clock.advance(days=91)
    rt.cloud.run_lifecycle()
    assert RestoreEngine(rt).thaw("Files", job.job_id, replica_only=True)["objects_requested"] == 2
