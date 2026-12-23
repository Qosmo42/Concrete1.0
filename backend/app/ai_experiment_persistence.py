"""Persistence operations for verified, append-only AI research reports."""
from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import event, select
from sqlalchemy.orm import Session

from .ai_report_export import ExportedResearchReport, verify_research_report_export
from .persistence import AIResearchExperiment, AIResearchExperimentAudit


def persist_verified_experiment(
    session: Session,
    *,
    experiment_id: str,
    exported_report: ExportedResearchReport,
    recorded_by_ref: str,
    tenant_id: UUID | None = None,
) -> AIResearchExperiment:
    """Persist one verified aggregate report; caller owns transaction commit."""
    if not isinstance(session, Session):
        raise ValueError("a SQLAlchemy session is required")
    if not isinstance(experiment_id, str) or not experiment_id.strip() or len(experiment_id) > 96:
        raise ValueError("experiment_id must contain 1 to 96 characters")
    if not isinstance(recorded_by_ref, str) or not recorded_by_ref.strip() or len(recorded_by_ref) > 120:
        raise ValueError("recorded_by_ref must contain 1 to 120 characters")
    if not isinstance(exported_report, ExportedResearchReport):
        raise ValueError("a validated exported research report is required")
    if tenant_id is not None and not isinstance(tenant_id, UUID):
        raise ValueError("tenant_id must be a UUID when provided")

    verify_research_report_export(exported_report.json_text)
    import json
    envelope = json.loads(exported_report.json_text)
    if envelope["report_sha256"] != exported_report.report_sha256:
        raise ValueError("export object digest does not match its verified envelope")

    existing = session.scalar(
        select(AIResearchExperiment).where(
            (AIResearchExperiment.experiment_id == experiment_id)
            | (AIResearchExperiment.report_sha256 == exported_report.report_sha256)
        )
    )
    if existing is not None:
        raise ValueError("experiment ID or report digest is already registered")

    record = AIResearchExperiment(
        id=uuid4(),
        experiment_id=experiment_id,
        report_sha256=exported_report.report_sha256,
        report_json=exported_report.json_text,
        recorded_by_ref=recorded_by_ref,
        created_at=datetime.now(timezone.utc),
    )
    session.add(record)
    session.flush()
    session.add(
        AIResearchExperimentAudit(
            id=uuid4(),
            tenant_id=tenant_id,
            experiment_id=experiment_id,
            action="created",
            report_sha256=exported_report.report_sha256,
            actor_ref=recorded_by_ref,
            created_at=record.created_at,
        )
    )
    session.flush()
    return record


def load_verified_experiment(
    session: Session,
    *,
    experiment_id: str,
) -> tuple[AIResearchExperiment, dict]:
    """Load one record and re-verify its stored JSON and digest."""
    if not isinstance(experiment_id, str) or not experiment_id.strip():
        raise ValueError("experiment_id is required")
    record = session.scalar(
        select(AIResearchExperiment).where(
            AIResearchExperiment.experiment_id == experiment_id
        )
    )
    if record is None:
        raise ValueError("registered experiment was not found")
    envelope_report = verify_research_report_export(record.report_json)
    import json
    envelope = json.loads(record.report_json)
    if envelope.get("report_sha256") != record.report_sha256:
        raise ValueError("stored report digest does not match database metadata")
    return record, envelope_report



def list_verified_experiments(
    session: Session,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[tuple[AIResearchExperiment, dict], ...]:
    """Return a bounded, newest-first page, verifying every report before return."""
    if not isinstance(session, Session):
        raise ValueError("a SQLAlchemy session is required")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 100:
        raise ValueError("limit must be an integer from 1 to 100")
    if isinstance(offset, bool) or not isinstance(offset, int) or not 0 <= offset <= 1000000:
        raise ValueError("offset must be a non-negative integer no greater than 1000000")

    records = session.scalars(
        select(AIResearchExperiment)
        .order_by(
            AIResearchExperiment.created_at.desc(),
            AIResearchExperiment.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    ).all()

    verified: list[tuple[AIResearchExperiment, dict]] = []
    for record in records:
        report = verify_research_report_export(record.report_json)
        import json
        envelope = json.loads(record.report_json)
        if envelope.get("report_sha256") != record.report_sha256:
            raise ValueError("stored report digest does not match database metadata")
        verified.append((record, report))
    return tuple(verified)


def compare_persisted_experiments(
    session: Session,
    *,
    first_experiment_id: str,
    second_experiment_id: str,
):
    """Compare two stored reports after re-verifying both database records."""
    from .ai_experiment_registry import (
        ExperimentRecord,
        ExperimentRegistry,
        compare_experiments,
    )

    first_record, _ = load_verified_experiment(
        session, experiment_id=first_experiment_id
    )
    second_record, _ = load_verified_experiment(
        session, experiment_id=second_experiment_id
    )
    registry = ExperimentRegistry(
        records=(
            ExperimentRecord(
                experiment_id=first_record.experiment_id,
                report_sha256=first_record.report_sha256,
                report_json=first_record.report_json,
                recorded_by_ref=first_record.recorded_by_ref,
            ),
            ExperimentRecord(
                experiment_id=second_record.experiment_id,
                report_sha256=second_record.report_sha256,
                report_json=second_record.report_json,
                recorded_by_ref=second_record.recorded_by_ref,
            ),
        )
    )
    return compare_experiments(
        registry,
        first_experiment_id=first_experiment_id,
        second_experiment_id=second_experiment_id,
    )


@event.listens_for(AIResearchExperiment, "before_update", propagate=True)
def _reject_experiment_update(_mapper, _connection, _target) -> None:
    raise ValueError("AI research experiment records are append-only")


@event.listens_for(AIResearchExperiment, "before_delete", propagate=True)
def _reject_experiment_delete(_mapper, _connection, _target) -> None:
    raise ValueError("AI research experiment records are append-only")


__all__ = [
    "persist_verified_experiment",
    "load_verified_experiment",
    "list_verified_experiments",
    "compare_persisted_experiments",
]
