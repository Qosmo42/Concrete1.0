"""Acceptance checks for M4 (evidence vault). All evidence files are synthetic."""
import json
import os
import sqlite3
import stat

import pytest

from conftest import NOW, ROE
from pentestguard import evidence as ev
from pentestguard import sessions
from pentestguard.db import connect


@pytest.fixture
def vault(tmp_path):
    return tmp_path / "vault"


@pytest.fixture
def sample(tmp_path):
    p = tmp_path / "scan-output.txt"
    p.write_text("SYNTHETIC: 22/tcp open ssh\n", "utf-8")
    return p


def add(conn, vault, sid, src, **kw):
    args = dict(origin="manual:synthetic", collected_by="sup-1", sensitivity="internal", test_mode="synthetic")
    return ev.add_evidence(conn, vault, sid, src, **(args | kw))


def custody(conn, eid):
    return [r[0] for r in conn.execute("SELECT event_type FROM evidence_custody WHERE evidence_id = ? ORDER BY rowid", (eid,))]


def tamper(path):
    os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
    with open(path, "ab") as f:
        f.write(b"x")


def test_add_stores_read_only_original_by_hash(conn, running, vault, sample):
    eid = add(conn, vault, running, sample)
    row = conn.execute("SELECT * FROM evidence WHERE evidence_id = ?", (eid,)).fetchone()
    stored = vault / row["storage_ref"]
    assert stored.name == row["sha256"] == ev.sha256_file(sample)
    assert not os.access(stored, os.W_OK)
    assert (row["original_name"], row["session_id"], row["test_mode"]) == ("scan-output.txt", running, "synthetic")
    assert custody(conn, eid) == ["collected"]


def test_simulated_modification_is_detected(conn, running, vault, sample):
    """CDC M4 acceptance criterion."""
    eid = add(conn, vault, running, sample)
    assert ev.verify(conn, vault, "sup-1")[0]["ok"]
    tamper(vault / "originals" / ev.sha256_file(sample))
    r = ev.verify(conn, vault, "sup-1")[0]
    assert not r["ok"] and r["actual"] != r["expected"]
    assert custody(conn, eid) == ["collected", "verified", "verification_failed"]
    with pytest.raises(RuntimeError, match="fails verification"):
        ev.working_copy(conn, vault, eid, "sup-1", vault.parent / "work")
    with pytest.raises(RuntimeError, match="fails verification"):
        add(conn, vault, running, sample)  # same content again: the damaged original is not silently reused


def test_missing_original_is_detected(conn, running, vault, sample):
    add(conn, vault, running, sample)
    p = vault / "originals" / ev.sha256_file(sample)
    os.chmod(p, stat.S_IWRITE)
    p.unlink()
    r = ev.verify(conn, vault, "sup-1")[0]
    assert (r["ok"], r["actual"]) == (False, None)


def test_working_copy_leaves_original_intact(conn, running, vault, sample, tmp_path):
    eid = add(conn, vault, running, sample)
    copy = ev.working_copy(conn, vault, eid, "analyst-1", tmp_path / "work")
    copy.write_text("annotated", "utf-8")  # the copy is writable
    assert ev.verify(conn, vault, "sup-1")[0]["ok"]
    assert custody(conn, eid)[:2] == ["collected", "copied"]


def test_derived_evidence_links_to_parent(conn, running, vault, sample, tmp_path):
    parent = add(conn, vault, running, sample)
    redacted = tmp_path / "redacted.txt"
    redacted.write_text("SYNTHETIC: [redacted]\n", "utf-8")
    child = add(conn, vault, running, redacted, derived_from=parent, sensitivity="public")
    assert conn.execute("SELECT derived_from FROM evidence WHERE evidence_id = ?", (child,)).fetchone()[0] == parent


def test_collection_needs_an_active_session(conn, vault, sample):
    sessions.register_roe(conn, ROE)
    draft = sessions.create_session(conn, "T-1", "1", "sup-1")
    with pytest.raises(ValueError, match="draft"):
        add(conn, vault, draft, sample)


def test_evidence_records_are_append_only(conn, running, vault, sample):
    add(conn, vault, running, sample)
    for sql in ("UPDATE evidence SET sha256 = 'x'", "DELETE FROM evidence_custody"):
        with pytest.raises(sqlite3.DatabaseError, match="append-only"):
            conn.execute(sql)


def test_export_bundle_excludes_confidential_and_is_checkable(conn, running, vault, sample, tmp_path):
    keep = add(conn, vault, running, sample)
    secret = tmp_path / "fake-secret.txt"
    secret.write_text("SYNTHETIC CONFIDENTIAL\n", "utf-8")
    hidden = add(conn, vault, running, secret, sensitivity="confidential")

    out = tmp_path / "export"
    mpath = ev.export_bundle(conn, vault, running, out, "sup-1")
    m = json.loads(mpath.read_text("utf-8"))
    assert [i["evidence_id"] for i in m["items"]] == [keep]
    assert m["excluded"] == [{"evidence_id": hidden, "reason": "sensitivity=confidential"}]
    assert not any("CONFIDENTIAL" in p.read_text("utf-8", errors="ignore") for p in out.iterdir())
    assert (out / "SHA256SUMS").read_bytes() == f"{ev.sha256_file(sample)}  {keep}.txt\n".encode()
    mhash = ev.sha256_file(mpath)
    assert ev.verify_bundle(out, mhash) == []
    assert custody(conn, keep)[-1] == "exported" and "exported" not in custody(conn, hidden)
    with pytest.raises(FileExistsError):
        ev.export_bundle(conn, vault, running, out, "sup-1")  # never overwrite an export

    (out / f"{keep}.txt").write_text("changed", "utf-8")
    (out / "extra.bin").write_bytes(b"?")
    assert ev.verify_bundle(out) == [f"hash mismatch: {keep}.txt", "unlisted file: extra.bin"]
    m["items"][0]["file"] = "../escape.txt"
    mpath.write_text(json.dumps(m), "utf-8")
    problems = ev.verify_bundle(out, mhash)
    assert "manifest.json differs from the hash recorded at export" in problems
    assert "invalid file name: ../escape.txt" in problems


def test_export_refused_when_vault_is_damaged(conn, running, vault, sample, tmp_path):
    add(conn, vault, running, sample)
    tamper(vault / "originals" / ev.sha256_file(sample))
    with pytest.raises(RuntimeError, match="export refused"):
        ev.export_bundle(conn, vault, running, tmp_path / "export", "sup-1")
    assert not (tmp_path / "export").exists()


def test_cli_round_trip(vault, sample, tmp_path, monkeypatch, capsys):
    db = tmp_path / "pg.db"  # the CLI opens a file database, so build the running session there
    fc = connect(str(db))
    sessions.register_roe(fc, ROE)
    sid = sessions.create_session(fc, "T-1", "1", "sup-1")
    sessions.authorize(fc, sid, "sup-1", "ok")
    sessions.transition(fc, sid, "running", "sup-1", now=NOW)
    fc.close()
    monkeypatch.setenv("PG_DB", str(db))
    monkeypatch.setenv("PG_VAULT", str(vault))

    assert ev.main(["add", str(sample), "--session", sid, "--origin", "manual:synthetic", "--by", "sup-1",
                    "--sensitivity", "internal", "--mode", "synthetic"]) == 0
    assert ev.main(["verify", "--by", "sup-1"]) == 0
    assert ev.main(["export", "--session", sid, "--out", str(tmp_path / "b"), "--by", "sup-1"]) == 0
    capsys.readouterr()
    assert ev.main(["verify-bundle", str(tmp_path / "b")]) == 0
    (tmp_path / "b" / "extra").write_text("x")
    assert ev.main(["verify-bundle", str(tmp_path / "b")]) == 1
