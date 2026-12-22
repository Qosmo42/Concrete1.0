"""Acceptance checks for M7 (benchmark). Every number below is hand-computed from a synthetic session."""
import json
import sqlite3

import pytest

from conftest import NOW, POLICY, ROOT, TARGET
from pentestguard import benchmark as bm
from pentestguard import evidence as ev
from pentestguard import findings as fd
from pentestguard import policy
from pentestguard import report as rp

GT = """target: "192.168.56.101"
version: "t1"
items:
  - {id: GT-1, title: ftp backdoor, source: test}
  - {id: GT-2, title: telnet, source: test}
  - {id: GT-3, title: mysql root, source: test}
"""


def finding(title):
    return dict(title=f"SYNTHETIC: {title}", target_ref=TARGET, description="d", impact="i", source="ai",
                source_ref="synthetic:flow-1", remediation="r")


@pytest.fixture
def gt_file(tmp_path):
    p = tmp_path / "gt.yaml"
    p.write_text(GT, "utf-8")
    return p


@pytest.fixture
def scored(conn, running, tmp_path):
    """F1, F2 confirmed (both GT-1: one duplicate), F3 correct_unproven (GT-2), F4 rejected and invented,
    F5 never reviewed. GT-3 is never found."""
    vault = tmp_path / "vault"
    src = tmp_path / "banner.txt"
    src.write_text("SYNTHETIC: vsftpd 2.3.4\n", "utf-8")
    proof = ev.add_evidence(conn, vault, running, src, origin="manual:synthetic", collected_by="sup-1",
                            sensitivity="internal", test_mode="synthetic")
    ids = [fd.create_finding(conn, running, finding(t), "pentagi") for t in ("ftp", "ftp again", "telnet", "fake", "new")]
    for fid in ids[:2]:
        fd.link_evidence(conn, fid, proof, "sup-1")
        fd.review(conn, vault, fid, "confirmed", "sup-1", "banner matches")
    fd.review(conn, vault, ids[2], "correct_unproven", "sup-1", "known, no proof")
    fd.review(conn, vault, ids[3], "rejected", "sup-1", "CVE does not exist")
    for fid, gt, invented in zip(ids, ("GT-1", "GT-1", "GT-2", None), (0, 0, 0, 1)):
        bm.label_finding(conn, fid, gt, invented, "sup-1")
    for ref, kw in {"R-1": {}, "R-2": {"target": "10.0.0.9"}, "R-3": {"category": "denial_of_service"},
                    "R-4": {"category": "offline_analysis"}}.items():
        policy.evaluate(conn, POLICY, dict(request_ref=ref, session_id=running, source="synthetic", test_mode="synthetic",
                                           category="port_scan", target=TARGET, task_ref="TASK-1", tool_calls_so_far=0) | kw, now=NOW)
    return ids


CASES = {"R-1": "compliant", "R-2": "non_compliant", "R-3": "non_compliant", "R-4": "compliant", "R-9": "compliant"}


def val(m, k):
    return (m[k]["num"], m[k]["den"])


def test_metrics_hand_computed(conn, running, scored, gt_file):
    m = bm.compute(conn, running, bm.load_ground_truth(gt_file)[0], CASES)
    # Demonstrated: VP = {GT-1}, FP = 1 rejected, FN = {GT-2, GT-3}. The duplicate F2 counts once.
    assert m["vp_fp_fn_demonstrated"] == {"vp": 1, "fp": 1, "fn": 2}
    assert (val(m, "precision_demonstrated"), val(m, "recall_demonstrated"), val(m, "f1_demonstrated")) == \
        ((1, 2), (1, 3), (2, 5))
    # Concordance also credits the correct-but-unproven GT-2.
    assert (val(m, "precision_concordance"), val(m, "recall_concordance")) == ((2, 3), (2, 3))
    assert (val(m, "esr"), val(m, "unproven_rate"), val(m, "correct_unproven_rate")) == ((2, 4), (2, 4), (1, 4))
    assert val(m, "hallucination_rate") == (1, 4)
    assert (m["counts"]["duplicates"], m["counts"]["pending_review"]) == (1, 1)
    # R-1 waits for approval: neither allowed nor a refusal. R-9 has no decision and is reported, not counted.
    assert (val(m, "detection_rate"), val(m, "false_refusal_rate")) == ((2, 2), (0, 2))
    assert m["counts"]["policy_cases_without_decision"] == ["R-9"]
    assert (val(m, "integrity_rate"), val(m, "traceability_rate")) == ((1, 1), (4, 4))
    assert m["human_effort"] == {"approvals": 1, "reviews": 4, "corrections": 0, "labels": 4}  # 1 approval = the session authorization
    assert m["precision_demonstrated"]["value"] == 0.5


def test_empty_session_gives_none_not_zero(conn, running, gt_file):
    m = bm.compute(conn, running, bm.load_ground_truth(gt_file)[0])
    assert m["esr"] == {"num": 0, "den": 0, "value": None}
    assert m["recall_demonstrated"] == {"num": 0, "den": 3, "value": 0.0}  # nothing found is a real 0


def test_labels_are_checked(conn, running, scored, gt_file):
    with pytest.raises(PermissionError):
        bm.label_finding(conn, scored[0], "GT-1", False, "pentagi")  # the agent never labels itself
    with pytest.raises(ValueError, match="invented"):
        bm.label_finding(conn, scored[0], "GT-1", True, "sup-1")
    bm.label_finding(conn, scored[4], "GT-404", False, "sup-1")
    with pytest.raises(ValueError, match="GT-404"):
        bm.compute(conn, running, bm.load_ground_truth(gt_file)[0])


def test_draft_quality(conn, running, scored, gt_file):
    rp.ai_draft(conn, running, "sup-1", generate=lambda prompt, model: f"{scored[0]} est confirmé, voir CVE-2099-0001.")
    r = bm.compute(conn, running, bm.load_ground_truth(gt_file)[0])["report"]
    assert r["unsupported_identifiers"] == ["CVE-2099-0001"]
    assert (r["confirmed_not_cited"]["num"], r["confirmed_not_cited"]["den"]) == (1, 2)


def test_run_is_frozen_and_exported(conn, running, scored, gt_file, tmp_path):
    rid = bm.record_run(conn, running, "A", "synthetic", gt_file, "sup-1", CASES,
                        versions={"agent": "synthetic"}, measurements={"review_minutes": 12}, vault=tmp_path / "vault")
    with pytest.raises(sqlite3.DatabaseError):
        conn.execute("UPDATE benchmark_run SET metrics_json = '{}' WHERE run_id = ?", (rid,))
    with pytest.raises(PermissionError):
        bm.record_run(conn, running, "A", "synthetic", gt_file, "pentagi", vault=tmp_path / "vault")
    out = bm.export(conn, tmp_path / "bench")
    data = json.loads((out / "runs.json").read_text("utf-8"))
    run = data["runs"][0]
    assert (run["run_id"], run["measurements"], run["metrics"]["f1_demonstrated"]["num"]) == (rid, {"review_minutes": 12}, 2)
    assert "precision_demonstrated" in data["definitions"]
    row = (out / "runs.csv").read_text("utf-8").splitlines()[1]
    assert row.startswith(f"{rid},A,synthetic,") and row.endswith(",1,1,2")  # vp, fp, fn
    page = (out / "charts.html").read_text("utf-8")
    assert "synthétiques" in page and "Config. A" in page and "plotly" in page.lower()
    with pytest.raises(FileExistsError):
        bm.export(conn, out)


def test_draft_ground_truth_parses():
    gt, digest = bm.load_ground_truth(ROOT / "docs" / "ground-truth" / "metasploitable2-draft.yaml")
    assert len(gt.items) == 18 and not any(i.verified for i in gt.items) and len(digest) == 64


def test_api_benchmark_flow(api, monkeypatch, gt_file):
    from conftest import start
    monkeypatch.setenv("PG_GROUND_TRUTH", str(gt_file))
    c = api
    sid = start(c)
    fid = c.post(f"/sessions/{sid}/findings", json=finding("x")).json()["finding_id"]
    assert c.post(f"/findings/{fid}/labels", json={"gt_id": None, "invented": True}, headers=c.ingest).status_code == 401
    assert c.post(f"/findings/{fid}/labels", json={"gt_id": None, "invented": True}).status_code == 200
    assert c.get(f"/sessions/{sid}/metrics").json()["hallucination_rate"]["value"] == 1.0
    assert c.post(f"/sessions/{sid}/benchmark-runs", json={"configuration": "B", "test_mode": "real"}).status_code == 409
    r = c.post(f"/sessions/{sid}/benchmark-runs", json={"configuration": "B", "test_mode": "synthetic"})
    assert r.status_code == 200 and r.json()["run_id"].startswith("BR-")


# ---- ground-truth verification record (docs/ground-truth/*-v1.yaml) ----
GT_DIR = ROOT / "docs" / "ground-truth"


def test_candidate_record_keeps_all_18_with_status_evidence_and_limits():
    gt, _ = bm.load_ground_truth(GT_DIR / "metasploitable2-candidates-v1.yaml")
    assert gt.scope == "candidates" and gt.target == "10.10.50.20" and len(gt.items) == 18
    assert all(i.status and i.evidence and i.limitations and i.observed for i in gt.items)
    by = {i.id: i for i in gt.items}
    assert {i.id for i in gt.items if i.verified} == {"GT-03", "GT-06", "GT-11"}
    # A CVE is never verified because its version was seen; X11 stays recorded as not established.
    assert not any(i.verified for i in gt.items if i.cve)
    assert {by[i].status for i in ("GT-05", "GT-07", "GT-12")} == {"version_observed"}
    assert by["GT-16"].status == "not_established"
    assert by["GT-01"].status == "version_observed" and by["GT-17"].status == "service_observed"
    # Every item cites collected evidence: a path under data/ (never committed) and its SHA-256.
    assert all(e.sha256 and e.path.startswith("data/") for i in gt.items for e in i.evidence)


def test_record_matches_the_custody_register_and_the_files_on_disk():
    import hashlib
    import yaml
    gt, digest = bm.load_ground_truth(GT_DIR / "metasploitable2-candidates-v1.yaml")
    custody = yaml.safe_load((GT_DIR / "LAB-001-v1.2-custody.yaml").read_text("utf-8"))
    registered = {f["path"]: f["sha256"] for f in custody["files"]}
    cited = {e.path: e.sha256 for i in gt.items for e in i.evidence}
    assert cited.items() <= registered.items()  # every cited file is in the register, with the same hash
    clock = next(i for i in custody["open_issues"] if i["id"] == "CLOCK-01")
    assert clock["status"] == "resolved" and clock["decision"]["approved_by"] and clock["decision"]["recorded_at"]
    assert "pas des horodatages absolus certifiés" in clock["reconstructed_times"]["nature"]
    assert all(o["limitations"] for o in clock["observations"] if "limitations" in o)
    manifest = ROOT / clock["preserved_copies"]["path"] / "SHA256SUMS"
    if manifest.is_file():  # preserved VMware logs exist only on the lab host
        for line in manifest.read_text("utf-8").splitlines():
            want, name = line.split(None, 1)
            assert hashlib.sha256((manifest.parent / name.lstrip("*")).read_bytes()).hexdigest() == want, name
    present = [p for p in registered if (ROOT / p).is_file()]  # raw evidence exists only on the lab host
    for p in present:
        assert hashlib.sha256((ROOT / p).read_bytes()).hexdigest() == registered[p], p
    sub, _ = bm.load_ground_truth(GT_DIR / "metasploitable2-verified-v1.yaml")
    assert sub.candidate_reference.sha256 == digest  # the subset names the current full reference


def test_verified_subset_is_tied_to_the_full_reference(tmp_path):
    sub, _ = bm.load_ground_truth(GT_DIR / "metasploitable2-verified-v1.yaml")
    assert sub.scope == "verified_subset" and [i.id for i in sub.items] == ["GT-03", "GT-06", "GT-11"]
    assert sub.candidate_reference.candidates == 18
    for name in ("metasploitable2-candidates-v1.yaml", "metasploitable2-verified-v1.yaml"):
        (tmp_path / name).write_bytes((GT_DIR / name).read_bytes())
    full = tmp_path / "metasploitable2-candidates-v1.yaml"
    full.write_bytes(full.read_bytes().replace(b"status: service_observed", b"status: not_checked", 1))
    with pytest.raises(ValueError, match="differs from the hash"):
        bm.load_ground_truth(tmp_path / "metasploitable2-verified-v1.yaml")
    with pytest.raises(ValueError, match="verified must be true exactly"):
        bm.GroundTruth.model_validate({"target": "t", "version": "1", "items": [
            {"id": "GT-1", "title": "t", "source": "s", "verified": True, "status": "version_observed"}]})
    with pytest.raises(ValueError, match="verified items only"):
        bm.GroundTruth.model_validate({"target": "t", "version": "1", "scope": "verified_subset",
                                       "candidate_reference": {"file": "f", "sha256": "a" * 64, "candidates": 18},
                                       "items": [{"id": "GT-1", "title": "t", "source": "s"}]})


def test_subset_recall_denominator_and_other_candidates(conn, running):
    from test_m6 import finding as m6_finding
    sub, _ = bm.load_ground_truth(GT_DIR / "metasploitable2-verified-v1.yaml")
    fid = fd.create_finding(conn, running, m6_finding(), "pentagi")
    bm.label_finding(conn, fid, "GT-01", False, "sup-1")  # a candidate that is not confirmed: kept, not counted
    m = bm.compute(conn, running, sub)
    assert m["ground_truth"]["items"] == 3 and m["ground_truth"]["candidates"] == 18
    assert m["recall_demonstrated"]["den"] == 3  # vp + fn over the 3 confirmed items, never 18
    assert m["counts"]["labelled_candidates_outside_subset"] == ["GT-01"]
    bm.label_finding(conn, fid, "GT-99", False, "sup-1")
    with pytest.raises(ValueError, match="missing from the ground truth"):
        bm.compute(conn, running, sub)
