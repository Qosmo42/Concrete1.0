import json

import pytest

from app.ai_ml_training import train_logistic_baseline
from app.ai_report_export import (
    export_research_report,
    verify_research_report_export,
)
from app.ai_research_report import build_ai_research_evaluation_report
from test_ai_research_report import fixture, manifest_for


def build_report():
    split = fixture()
    model = train_logistic_baseline(split)
    return build_ai_research_evaluation_report(
        model=model, split=split, manifest=manifest_for(split)
    )


def test_export_is_deterministic_and_verifiable():
    report = build_report()
    first = export_research_report(report)
    second = export_research_report(report)
    assert first.json_text == second.json_text
    assert first.report_sha256 == second.report_sha256
    verified = verify_research_report_export(first.json_text)
    assert verified["dataset_id"] == "offline-fixture"
    assert verified["operationally_validated"] is False


def test_export_detects_report_tampering():
    exported = export_research_report(build_report())
    envelope = json.loads(exported.json_text)
    envelope["report"]["dataset_id"] = "tampered"
    with pytest.raises(ValueError, match="integrity"):
        verify_research_report_export(json.dumps(envelope))


def test_export_rejects_duplicate_keys():
    with pytest.raises(ValueError, match="duplicate"):
        verify_research_report_export(
            '{"schema_version":"1.0","schema_version":"1.0",'
            '"report_sha256":"' + "0" * 64 + '","report":{}}'
        )


def test_export_rejects_non_finite_json():
    with pytest.raises(ValueError, match="strict JSON"):
        verify_research_report_export(
            '{"schema_version":"1.0","report_sha256":"' + "0" * 64 +
            '","report":{"metric":NaN}}'
        )


def test_export_rejects_wrong_input_type():
    with pytest.raises(ValueError, match="validated"):
        export_research_report({"not": "a report"})


def test_export_rejects_malformed_digest():
    exported = export_research_report(build_report())
    envelope = json.loads(exported.json_text)
    envelope["report_sha256"] = "not-a-digest"
    with pytest.raises(ValueError, match="malformed"):
        verify_research_report_export(json.dumps(envelope))



def test_export_verifier_rejects_rehashed_invalid_report_schema():
    from hashlib import sha256

    exported = export_research_report(build_report())
    envelope = json.loads(exported.json_text)
    envelope["report"].pop("dataset_id")
    canonical = json.dumps(
        envelope["report"], sort_keys=True, separators=(",", ":"),
        ensure_ascii=True, allow_nan=False,
    )
    envelope["report_sha256"] = sha256(canonical.encode("utf-8")).hexdigest()
    with pytest.raises(ValueError, match="research-report schema"):
        verify_research_report_export(json.dumps(envelope))


def test_export_verifier_rejects_rehashed_operational_claim():
    from hashlib import sha256

    exported = export_research_report(build_report())
    envelope = json.loads(exported.json_text)
    envelope["report"]["operationally_validated"] = True
    canonical = json.dumps(
        envelope["report"], sort_keys=True, separators=(",", ":"),
        ensure_ascii=True, allow_nan=False,
    )
    envelope["report_sha256"] = sha256(canonical.encode("utf-8")).hexdigest()
    with pytest.raises(ValueError, match="research-scope safeguards"):
        verify_research_report_export(json.dumps(envelope))
