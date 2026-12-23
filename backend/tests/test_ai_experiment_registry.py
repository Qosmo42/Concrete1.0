import pytest

from app.ai_report_export import export_research_report
from app.ai_experiment_registry import (
    ExperimentRegistry,
    compare_experiments,
    record_experiment,
)
from test_ai_report_export import build_report


def _export():
    return export_research_report(build_report())


def test_registry_records_verified_aggregate_report_immutably():
    exported = _export()
    registry, record = record_experiment(
        ExperimentRegistry(), experiment_id="exp-001",
        exported_report=exported, recorded_by_ref="researcher-1",
    )
    assert len(registry.records) == 1
    assert record.report_sha256 == exported.report_sha256
    assert registry.records == (record,)


def test_registry_rejects_duplicate_experiment_and_report():
    exported = _export()
    registry, _ = record_experiment(
        ExperimentRegistry(), experiment_id="exp-001",
        exported_report=exported, recorded_by_ref="researcher-1",
    )
    with pytest.raises(ValueError, match="unique"):
        record_experiment(
            registry, experiment_id="exp-001",
            exported_report=export_research_report(build_report()),
            recorded_by_ref="researcher-2",
        )
    with pytest.raises(ValueError, match="already registered"):
        record_experiment(
            registry, experiment_id="exp-002",
            exported_report=exported, recorded_by_ref="researcher-2",
        )


def test_registry_rejects_tampered_export_object():
    exported = _export()
    object.__setattr__(exported, "json_text", exported.json_text.replace(
        '"operationally_validated":false', '"operationally_validated":true'
    ))
    with pytest.raises(ValueError):
        record_experiment(
            ExperimentRegistry(), experiment_id="exp-tampered",
            exported_report=exported, recorded_by_ref="researcher-1",
        )


def test_comparison_requires_distinct_experiments():
    exported = _export()
    registry, _ = record_experiment(
        ExperimentRegistry(), experiment_id="exp-001",
        exported_report=exported, recorded_by_ref="researcher-1",
    )
    with pytest.raises(ValueError, match="distinct"):
        compare_experiments(
            registry, first_experiment_id="exp-001",
            second_experiment_id="exp-001",
        )


def test_comparison_rejects_different_holdout_context():
    exported = _export()
    # Change only the dataset identity to prove cross-dataset comparisons fail.
    from dataclasses import replace
    other = export_research_report(replace(build_report(), dataset_id="other-dataset"))
    registry, _ = record_experiment(
        ExperimentRegistry(), experiment_id="exp-001",
        exported_report=exported, recorded_by_ref="researcher-1",
    )
    registry, _ = record_experiment(
        registry, experiment_id="exp-002",
        exported_report=other, recorded_by_ref="researcher-2",
    )
    with pytest.raises(ValueError, match="holdout context"):
        compare_experiments(
            registry, first_experiment_id="exp-001",
            second_experiment_id="exp-002",
        )
