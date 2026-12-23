import csv
import json
from io import StringIO

import pytest

from app.ai_dataset_loader import (
    CSV_COLUMNS,
    MAX_SOURCE_BYTES,
    load_governed_csv,
    load_governed_jsonl,
)


def row(sample_id="sample-001", **overrides):
    value = {
        "schema_version": "1.0",
        "sample_id": sample_id,
        "dataset_version": "research-v1",
        "scenario": "arp_identity_change",
        "label": "confirmed_benign",
        "label_evidence_ref": f"evidence-{sample_id}",
        "authorization_record_ref": "permission-reviewed",
        "environment_ref": f"env-{sample_id}",
        "time_window_ref": f"window-{sample_id}",
        "independently_reviewed": True,
        "features": {
            "deviation_score": 0.2,
            "corroborating_signal_count": 1,
            "repeated_observations": 2,
            "baseline_sample_count": 25,
        },
    }
    value.update(overrides)
    return value


def csv_text(rows):
    output = StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=CSV_COLUMNS)
    writer.writeheader()
    for item in rows:
        flattened = dict(item)
        flattened["features_json"] = json.dumps(flattened.pop("features"))
        flattened["independently_reviewed"] = "true" if flattened["independently_reviewed"] else "false"
        writer.writerow(flattened)
    return output.getvalue()


def test_jsonl_loader_validates_rows_and_returns_only_import_metadata():
    source = json.dumps(row()) + "\n" + json.dumps(row("sample-002"))
    loaded = load_governed_jsonl(source)
    assert loaded.record_count == 2
    assert loaded.dataset_version == "research-v1"
    assert loaded.source_format == "jsonl"
    assert len(loaded.source_sha256) == 64
    assert loaded.records[0].sample_id == "sample-001"
    assert not hasattr(loaded, "source_text")


def test_jsonl_loader_preserves_uncertain_labels_and_ignores_blank_lines():
    source = "\n" + json.dumps(row(label="uncertain")) + "\n"
    loaded = load_governed_jsonl(source)
    assert loaded.records[0].label == "uncertain"


def test_csv_loader_accepts_exact_allowlisted_columns():
    loaded = load_governed_csv(csv_text([row(), row("sample-002")]))
    assert loaded.record_count == 2
    assert loaded.source_format == "csv"
    assert loaded.records[1].features.baseline_sample_count == 25


@pytest.mark.parametrize("loader,source", [
    (load_governed_jsonl, json.dumps(row(sample_id="duplicate")) + "\n" + json.dumps(row(sample_id="duplicate"))),
    (load_governed_csv, csv_text([row(sample_id="duplicate"), row(sample_id="duplicate")])),
])
def test_loaders_reject_duplicate_sample_ids(loader, source):
    with pytest.raises(ValueError, match="unique"):
        loader(source)


def test_jsonl_rejects_unknown_secret_fields_and_duplicate_json_keys():
    secret = row()
    secret["password"] = "must-not-be-ingested"
    with pytest.raises(ValueError, match="invalid governed record"):
        load_governed_jsonl(json.dumps(secret))
    with pytest.raises(ValueError, match="invalid JSONL syntax"):
        load_governed_jsonl('{"sample_id":"a","sample_id":"b"}')


def test_csv_rejects_unapproved_columns_and_wrong_header_order():
    source = csv_text([row()]).replace("features_json", "payload_json")
    with pytest.raises(ValueError, match="exact governed allowlist"):
        load_governed_csv(source)


def test_loaders_reject_invalid_labels_and_mixed_dataset_versions():
    with pytest.raises(ValueError, match="invalid governed record"):
        load_governed_jsonl(json.dumps(row(label="maybe")))
    second = row("sample-002", dataset_version="research-v2")
    with pytest.raises(ValueError, match="one dataset_version"):
        load_governed_jsonl(json.dumps(row()) + "\n" + json.dumps(second))


def test_csv_rejects_invalid_boolean_and_malformed_feature_json():
    source = csv_text([row()]).replace(",true,", ",yes,")
    with pytest.raises(ValueError, match="must be true or false"):
        load_governed_csv(source)
    source = csv_text([row()]).replace('""deviation_score""', 'broken')
    with pytest.raises(ValueError, match="features_json"):
        load_governed_csv(source)


def test_loaders_enforce_source_size_and_nonempty_input():
    with pytest.raises(ValueError, match="empty"):
        load_governed_jsonl("")
    with pytest.raises(ValueError, match="5 MiB"):
        load_governed_jsonl("x" * (MAX_SOURCE_BYTES + 1))


def test_combined_admission_report_includes_import_and_quality_findings():
    from app.ai_dataset_loader import build_dataset_admission_report

    source = json.dumps(row(label="confirmed_benign")) + "\n" + json.dumps(
        row("sample-002", label="confirmed_incident")
    )
    loaded = load_governed_jsonl(source)
    report = build_dataset_admission_report(loaded)
    rendered = report.to_dict()

    assert report.ready_for_human_review
    assert rendered["dataset_version"] == "research-v1"
    assert rendered["source_format"] == "jsonl"
    assert rendered["source_sha256"] == loaded.source_sha256
    assert rendered["record_count"] == 2
    assert rendered["quality"]["label_counts"] == {
        "confirmed_benign": 1,
        "confirmed_incident": 1,
    }
    assert rendered["quality"]["warnings"] == []


def test_combined_report_fails_closed_on_unreviewed_and_uncertain_rows():
    from app.ai_dataset_loader import build_dataset_admission_report

    source = json.dumps(row(label="confirmed_benign")) + "\n" + json.dumps(
        row("sample-002", label="uncertain", independently_reviewed=False)
    )
    report = build_dataset_admission_report(load_governed_jsonl(source))
    assert not report.ready_for_human_review
    assert report.quality.unreviewed_count == 1
    assert report.quality.uncertain_count == 1
    assert len(report.quality.warnings) >= 2


def test_combined_report_rejects_unvalidated_input():
    from app.ai_dataset_loader import build_dataset_admission_report

    with pytest.raises(ValueError, match="validated"):
        build_dataset_admission_report(object())
