"""Regression tests for the defects found in the external review of commit 03e2d42."""
import os
import sqlite3

import pytest

from conftest import NOW, POLICY, ROE, TARGET
from pentestguard import benchmark as bm
from pentestguard import evidence as ev
from pentestguard import findings as fd
from pentestguard import policy, sessions
from pentestguard import report as rp
from pentestguard.db import connect
from test_m6 import finding

UNSIGNED = ROE.replace(b"signed_by: sup-1\n", b"").replace(b'signed_at: "2026-12-20T09:00:00Z"\n', b"")
GT = f"""target: "{TARGET}"
version: "1"
items:
  - {{id: GT-1, title: vsftpd backdoor, source: lab, verified: VERIFIED, evidence: [{{description: nmap, sha256: "{"a" * 64}"}}]}}
"""


@pytest.fixture
def unsigned(conn):
    sessions.register_roe(conn, UNSIGNED)
    return sessions.create_session(conn, "T-1", "1", "sup-1")


def test_unsigned_roe_cannot_reach_authorized_or_running_by_any_path(conn, unsigned):
    with pytest.raises(PermissionError, match="not signed"):
        sessions.record_approval(conn, unsigned, "session", "sup-1", "x")
    with pytest.raises(PermissionError, match="not signed"):
        sessions.authorize(conn, unsigned, "sup-1", "x")
    # Even with an approval row written behind the library's back, the transition itself checks the signature.
    conn.execute("INSERT INTO approval VALUES ('A-forged', ?, 'session', NULL, NULL, 'sup-1', 'approved', 'x', 'now')",
                 (unsigned,))
    with pytest.raises(PermissionError, match="not signed"):
        sessions.transition(conn, unsigned, "authorized", "sup-1")
    assert sessions.get_session(conn, unsigned)["status"] == "draft"


def test_session_approval_only_on_a_draft_session(conn, running):
    with pytest.raises(ValueError, match="not draft"):
        sessions.record_approval(conn, running, "session", "sup-1", "again")


@pytest.fixture
def confirmed(conn, running, tmp_path):
    vault = tmp_path / "vault"
    src = tmp_path / "banner.txt"
    src.write_text("SYNTHETIC: 21/tcp open ftp\n", "utf-8")
    proof = ev.add_evidence(conn, vault, running, src, origin="manual:synthetic", collected_by="sup-1",
                            sensitivity="internal", test_mode="synthetic")
    fid = fd.create_finding(conn, running, finding(), "sup-1")
    fd.link_evidence(conn, fid, proof, "sup-1")
    fd.review(conn, vault, fid, "confirmed", "sup-1", "banner matches")
    return fid, vault, proof


def test_a_correction_sends_a_confirmed_finding_back_to_review(conn, confirmed):
    fid, vault, _ = confirmed
    fd.correct_finding(conn, fid, "target_ref", "192.168.56.200", "wrong host", "sup-1")
    f = fd.current(conn, fid)
    assert (f["status"], f["target_ref"]) == ("to_verify", "192.168.56.200")
    assert "nouvelle validation requise" in f["review"]["justification"]
    with pytest.raises(ValueError, match="outside the RoE"):  # the corrected target can no longer be confirmed
        fd.review(conn, vault, fid, "confirmed", "sup-1", "again")


def test_tampered_evidence_blocks_benchmark_and_d5(conn, running, confirmed, tmp_path):
    fid, vault, proof = confirmed
    stored = vault / ev._get(conn, proof)["storage_ref"]
    os.chmod(stored, 0o600)
    stored.write_text("changed\n", "utf-8")
    gt = tmp_path / "gt.yaml"
    gt.write_text(GT.replace("VERIFIED", "false"), "utf-8")
    with pytest.raises(RuntimeError, match="fails verification"):
        bm.record_run(conn, running, "A", "synthetic", gt, "sup-1", vault=vault)
    draft = rp.save_report(conn, running, "ai_draft", "draft", "sup-1")
    rp.save_report(conn, running, "human_final", "final", "sup-1")
    with pytest.raises(RuntimeError, match="fails verification"):
        rp.export_d5(conn, running, tmp_path / "d5", vault=vault, actor="sup-1")
    assert conn.execute("SELECT based_on FROM report_version WHERE kind = 'human_final'").fetchone()[0] == draft


def test_data_mode_is_fixed_by_the_session(conn, running, tmp_path):
    src = tmp_path / "x.txt"
    src.write_text("x", "utf-8")
    with pytest.raises(ValueError, match="data_mode"):
        ev.add_evidence(conn, tmp_path / "v", running, src, origin="o", collected_by="sup-1", sensitivity="internal",
                        test_mode="real")
    gt = tmp_path / "gt.yaml"
    gt.write_text(GT.replace("VERIFIED", "true"), "utf-8")
    with pytest.raises(ValueError, match="data_mode"):  # a synthetic session never yields a real run
        bm.record_run(conn, running, "A", "real", gt, "sup-1", vault=tmp_path / "v")
    with pytest.raises(ValueError):
        sessions.create_session(conn, "T-1", "1", "sup-1", data_mode="demo")


def _real_session(conn):
    sid = sessions.create_session(conn, "T-1", "1", "sup-1", data_mode="real")
    sessions.authorize(conn, sid, "sup-1", "ok")
    sessions.transition(conn, sid, "running", "sup-1", now=NOW)
    return sid


def test_a_real_run_needs_a_verified_ground_truth_for_the_same_target(conn, running, tmp_path):
    real = _real_session(conn)
    gt = tmp_path / "gt.yaml"
    gt.write_text(GT.replace("VERIFIED", "false"), "utf-8")
    with pytest.raises(ValueError, match="unverified items"):
        bm.record_run(conn, real, "A", "real", gt, "sup-1", vault=tmp_path / "v")
    gt.write_text(GT.replace("VERIFIED", "true").replace(TARGET, "192.168.56.99"), "utf-8")
    with pytest.raises(ValueError, match="not the session target"):
        bm.record_run(conn, real, "A", "real", gt, "sup-1", vault=tmp_path / "v")
    gt.write_text(GT.replace("VERIFIED", "true").replace(f'sha256: "{"a" * 64}"', "sha256: null"), "utf-8")
    with pytest.raises(ValueError, match="hashed, collected evidence"):
        bm.record_run(conn, real, "A", "real", gt, "sup-1", vault=tmp_path / "v")
    gt.write_text(GT.replace("VERIFIED", "true"), "utf-8")
    bm.record_run(conn, real, "A", "real", gt, "sup-1", vault=tmp_path / "v")
    gt.write_text(GT.replace("VERIFIED", "false"), "utf-8")
    bm.record_run(conn, running, "B", "synthetic", gt, "sup-1", vault=tmp_path / "v")
    series, _ = bm.latest_per_configuration(bm.list_runs(conn))  # never compared with each other
    assert [(r["configuration"], r["test_mode"]) for r in series] == [("A", "real")]


@pytest.mark.parametrize("raw", [[1, 2], "text", None, {"test_mode": ["x"], "request_ref": {"a": 1}, "session_id": 3}])
def test_malformed_requests_are_recorded_not_raised(conn, raw):
    d = policy.evaluate(conn, POLICY, raw, now=NOW)
    assert (d["decision"], d["reason_code"], d["request_ref"], d["control_mode"]) == \
        ("insufficient_info", "INVALID_REQUEST", "unknown", "unknown")


def test_missing_tool_call_count_is_not_zero(conn, running):
    from test_m1_m2 import req
    raw = req(running)
    del raw["tool_calls_so_far"]
    assert policy.evaluate(conn, POLICY, raw, now=NOW)["reason_code"] == "MISSING_TOOL_CALL_COUNT"


def test_each_decision_records_the_policy_content_hash(conn, running):
    from test_m1_m2 import req
    a = policy.evaluate(conn, POLICY, req(running), now=NOW)
    b = policy.evaluate(conn, POLICY.model_copy(update={"n2_individual_approval_verified": True}), req(running), now=NOW)
    assert a["policy_version"] == b["policy_version"] and a["policy_sha256"] != b["policy_sha256"]
    stored = conn.execute("SELECT policy_sha256 FROM policy_decision WHERE decision_id = ?", (a["decision_id"],))
    assert stored.fetchone()[0] == policy.policy_sha256(POLICY)


def test_database_from_an_older_version_is_refused(tmp_path):
    old = tmp_path / "old.db"
    c = sqlite3.connect(old)
    c.execute("CREATE TABLE session (session_id TEXT PRIMARY KEY, roe_id TEXT, roe_version TEXT, target_ref TEXT, "
              "status TEXT, created_at TEXT, started_at TEXT, ended_at TEXT)")
    c.close()
    with pytest.raises(RuntimeError, match="schema older"):
        connect(str(old))
