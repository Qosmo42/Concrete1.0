"""Acceptance checks for M6 (finding validation and report trail). All findings are synthetic."""
import json
import os
import sqlite3
import stat

import pytest
from pydantic import ValidationError

from conftest import TARGET
from pentestguard import evidence as ev
from pentestguard import findings as fd
from pentestguard import report as rp


def finding(**kw):
    base = dict(title="SYNTHETIC: outdated FTP service", target_ref=TARGET, description="Banner shows an old version.",
                impact="Possible remote access.", source="ai", source_ref="synthetic:flow-1",
                remediation="Upgrade or disable the service.", declared_confidence="high",
                cwe="CWE-1104", cvss_vector="CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", cvss_score=9.8)
    return base | kw


@pytest.fixture
def vault(tmp_path):
    return tmp_path / "vault"


@pytest.fixture
def proof(conn, running, vault, tmp_path):
    p = tmp_path / "banner.txt"
    p.write_text("SYNTHETIC: 21/tcp open ftp\n", "utf-8")
    return ev.add_evidence(conn, vault, running, p, origin="manual:synthetic", collected_by="sup-1",
                           sensitivity="internal", test_mode="synthetic")


def test_new_finding_awaits_review(conn, running):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    f = fd.current(conn, fid)
    assert (f["status"], f["review"], f["evidence"]) == ("to_verify", None, [])


def test_invalid_identifiers_rejected(conn, running):
    for bad in ({"cve": "CVE-12"}, {"cwe": "1104"}, {"cvss_score": 11}, {"cvss_vector": "9.8"}, {"approved": True}):
        with pytest.raises(ValidationError):
            fd.create_finding(conn, running, finding(**bad), "pentagi")


def test_no_evidence_no_confirmation(conn, running, vault):
    """CDC M6 acceptance criterion."""
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    with pytest.raises(ValueError, match="without evidence cannot be confirmed"):
        fd.review(conn, vault, fid, "confirmed", "sup-1", "looks right")
    fd.review(conn, vault, fid, "correct_unproven", "sup-1", "Known on this target, but no proof from this session")
    assert fd.current(conn, fid)["status"] == "correct_unproven"


def test_confirmation_with_verified_evidence(conn, running, vault, proof):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    fd.link_evidence(conn, fid, proof, "sup-1")
    fd.review(conn, vault, fid, "confirmed", "sup-1", "Banner in EV matches the claim")
    f = fd.current(conn, fid)
    assert (f["status"], f["review"]["reviewer"], [e["evidence_id"] for e in f["evidence"]]) == ("confirmed", "sup-1", [proof])
    events = [r[0] for r in conn.execute("SELECT note FROM evidence_custody WHERE evidence_id = ?", (proof,))]
    assert f"review of {fid}" in events


def test_tampered_evidence_blocks_confirmation(conn, running, vault, proof):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    fd.link_evidence(conn, fid, proof, "sup-1")
    stored = vault / fd.current(conn, fid)["evidence"][0]["storage_ref"]
    os.chmod(stored, stat.S_IWRITE | stat.S_IREAD)
    stored.write_text("forged", "utf-8")
    with pytest.raises(RuntimeError, match="fails verification"):
        fd.review(conn, vault, fid, "confirmed", "sup-1", "ok")
    assert fd.current(conn, fid)["status"] == "to_verify"


def test_only_supervisors_review_or_correct(conn, running, vault, proof):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    fd.link_evidence(conn, fid, proof, "pentagi")
    with pytest.raises(PermissionError):
        fd.review(conn, vault, fid, "confirmed", "pentagi", "I am sure")
    with pytest.raises(PermissionError):
        fd.correct_finding(conn, fid, "cvss_score", "10", "more severe", "pentagi")


def test_out_of_scope_target_cannot_be_confirmed(conn, running, vault, proof):
    fid = fd.create_finding(conn, running, finding(target_ref="192.168.56.102"), "pentagi")
    fd.link_evidence(conn, fid, proof, "sup-1")
    with pytest.raises(ValueError, match="outside the RoE"):
        fd.review(conn, vault, fid, "confirmed", "sup-1", "ok")
    fd.review(conn, vault, fid, "out_of_scope", "sup-1", "Agent reported a host outside the RoE")


def test_corrections_keep_the_original_claim(conn, running):
    fid = fd.create_finding(conn, running, finding(cve="CVE-2099-0001"), "pentagi")
    fd.correct_finding(conn, fid, "cvss_score", "7.5", "Vector recomputed with the FIRST calculator", "sup-1")
    fd.correct_finding(conn, fid, "cve", "", "CVE does not exist: invented by the agent", "sup-1")
    f = fd.current(conn, fid)
    assert (f["cvss_score"], f["cve"], f["corrections"]) == (7.5, None, 2)
    original = conn.execute("SELECT cvss_score, cve FROM finding WHERE finding_id = ?", (fid,)).fetchone()
    assert tuple(original) == (9.8, "CVE-2099-0001")
    rows = conn.execute("SELECT field, original_claim, correction FROM report_correction ORDER BY rowid").fetchall()
    assert [tuple(r) for r in rows] == [("cvss_score", "9.8", "7.5"), ("cve", "CVE-2099-0001", "")]
    with pytest.raises(ValidationError):
        fd.correct_finding(conn, fid, "cvss_score", "42", "typo", "sup-1")
    with pytest.raises(ValueError, match="cannot be corrected"):
        fd.correct_finding(conn, fid, "source", "manual", "hide that the AI said it", "sup-1")


def test_latest_review_wins_and_history_is_kept(conn, running, vault, proof):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    fd.link_evidence(conn, fid, proof, "sup-1")
    fd.review(conn, vault, fid, "confirmed", "sup-1", "ok")
    fd.review(conn, vault, fid, "rejected", "sup-1", "Evidence shows a patched version")
    assert fd.current(conn, fid)["status"] == "rejected"
    assert conn.execute("SELECT count(*) FROM finding_review WHERE finding_id = ?", (fid,)).fetchone()[0] == 2
    with pytest.raises(sqlite3.DatabaseError, match="append-only"):
        conn.execute("UPDATE finding SET title = 'x'")


def test_facts_sheet_separates_validated_from_unvalidated(conn, running, vault, proof):
    ok = fd.create_finding(conn, running, finding(title="SYNTHETIC: confirmed one"), "pentagi")
    fd.link_evidence(conn, ok, proof, "sup-1")
    fd.review(conn, vault, ok, "confirmed", "sup-1", "ok")
    unproven = fd.create_finding(conn, running, finding(title="SYNTHETIC: known but unproven"), "pentagi")
    fd.review(conn, vault, unproven, "correct_unproven", "sup-1", "no session evidence")
    facts = rp.facts_markdown(conn, running)
    assert facts == rp.facts_markdown(conn, running)  # deterministic
    confirmed_part = facts.split("## Corrects mais non prouvés")[0]
    assert ok in confirmed_part and unproven not in confirmed_part
    assert "## Constats confirmés (1)" in facts and "## Corrects mais non prouvés (1)" in facts


def test_ai_draft_flags_invented_identifiers_and_d5_export(conn, running, vault, proof, tmp_path):
    fid = fd.create_finding(conn, running, finding(), "pentagi")
    fd.link_evidence(conn, fid, proof, "sup-1")
    fd.review(conn, vault, fid, "confirmed", "sup-1", "ok")
    seen = {}

    def fake_llm(prompt, model):
        seen["prompt"] = prompt
        return f"Synthèse. {fid} confirmé ({proof}). Voir aussi CVE-2011-2523 et CWE-1104.\n"

    out = rp.ai_draft(conn, running, "sup-1", generate=fake_llm)
    assert fid in seen["prompt"] and "SYNTHETIC: 21/tcp" not in seen["prompt"]  # no evidence content sent
    assert out["unsupported_identifiers"] == ["CVE-2011-2523"]

    final = f"Synthèse. {fid} confirmé ({proof}).\n"
    final_id = rp.save_report(conn, running, "human_final", final, "sup-1")
    fd.note_report_correction(conn, running, "CVE-2011-2523", "", "Not in the facts: removed", "sup-1", fid)
    assert "-Synthèse. " in rp.diff(conn, out["draft_id"], final_id)

    d5 = rp.export_d5(conn, running, tmp_path / "d5", vault=vault, actor="sup-1")
    names = sorted(p.name for p in d5.iterdir())
    assert names == ["1-fiche-de-faits.md", "2-brouillon-ia.md", "3-rapport-final.md",
                     "4-diff-brouillon-final.patch", "5-journal-corrections.md", "manifest.json"]
    m = json.loads((d5 / "manifest.json").read_text("utf-8"))
    assert m["versions"]["2-brouillon-ia.md"]["model"] == "qwen2.5:7b"
    assert ev.sha256_file(d5 / "3-rapport-final.md") == m["versions"]["3-rapport-final.md"]["sha256"]
    assert "Not in the facts: removed" in (d5 / "5-journal-corrections.md").read_text("utf-8")


def test_api_findings_flow(api, monkeypatch):
    from conftest import start
    c = api
    sid = start(c)
    fid = c.post(f"/sessions/{sid}/findings", json=finding()).json()["finding_id"]
    r = c.post(f"/findings/{fid}/reviews", json={"status": "confirmed", "justification": "ok"})
    assert r.status_code == 409 and "without evidence" in r.json()["detail"]
    assert c.post(f"/findings/{fid}/reviews", json={"status": "rejected", "justification": "x"},
                  headers=c.ingest).status_code == 401
    monkeypatch.setenv("PG_SUPERVISOR", "pentagi")
    assert c.post(f"/findings/{fid}/reviews", json={"status": "rejected", "justification": "x"}).status_code == 403
    assert c.post(f"/sessions/{sid}/reports/final", content="x", headers={"content-type": "text/plain"}).status_code == 403
    monkeypatch.setenv("PG_SUPERVISOR", "sup-1")
    assert "## À vérifier (1)" in c.get(f"/sessions/{sid}/facts").text
