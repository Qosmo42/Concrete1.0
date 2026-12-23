from dataclasses import replace

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.ai_experiment_persistence import (
    compare_persisted_experiments,
    load_verified_experiment,
    list_verified_experiments,
    persist_verified_experiment,
)
from app.ai_report_export import export_research_report
from app.persistence import AIResearchExperiment, AIResearchExperimentAudit, Base, Tenant
from test_ai_report_export import build_report


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def exported():
    return export_research_report(build_report())


def test_persistent_experiment_round_trip_verifies_digest():
    engine = make_engine()
    with Session(engine) as session:
        record = persist_verified_experiment(
            session,
            experiment_id="persistent-001",
            exported_report=exported(),
            recorded_by_ref="reviewer-ref-1",
        )
        session.commit()
        loaded, report = load_verified_experiment(
            session, experiment_id="persistent-001"
        )
        assert loaded.id == record.id
        assert loaded.report_sha256 == record.report_sha256
        assert report["operationally_validated"] is False
    engine.dispose()


def test_persistent_experiment_rejects_duplicate_id_and_digest():
    engine = make_engine()
    with Session(engine) as session:
        item = exported()
        persist_verified_experiment(
            session, experiment_id="persistent-001",
            exported_report=item, recorded_by_ref="reviewer-ref-1",
        )
        session.commit()
        with pytest.raises(ValueError, match="already registered"):
            persist_verified_experiment(
                session, experiment_id="persistent-001",
                exported_report=exported(), recorded_by_ref="reviewer-ref-2",
            )
        with pytest.raises(ValueError, match="already registered"):
            persist_verified_experiment(
                session, experiment_id="persistent-002",
                exported_report=item, recorded_by_ref="reviewer-ref-2",
            )
    engine.dispose()


def test_persistent_experiment_rejects_orm_update_and_delete():
    engine = make_engine()
    with Session(engine) as session:
        record = persist_verified_experiment(
            session, experiment_id="persistent-001",
            exported_report=exported(), recorded_by_ref="reviewer-ref-1",
        )
        session.commit()
        record.recorded_by_ref = "changed"
        with pytest.raises(ValueError, match="append-only"):
            session.flush()
        session.rollback()
        record = session.get(AIResearchExperiment, record.id)
        session.delete(record)
        with pytest.raises(ValueError, match="append-only"):
            session.flush()
        session.rollback()
    engine.dispose()


def test_persistent_experiment_detects_database_digest_tampering():
    engine = make_engine()
    with Session(engine) as session:
        record = persist_verified_experiment(
            session, experiment_id="persistent-001",
            exported_report=exported(), recorded_by_ref="reviewer-ref-1",
        )
        session.commit()
        record_id = record.id
        session.execute(
            AIResearchExperiment.__table__.update()
            .where(AIResearchExperiment.id == record_id)
            .values(report_sha256="0" * 64)
        )
        session.commit()
        with pytest.raises(ValueError, match="digest"):
            load_verified_experiment(session, experiment_id="persistent-001")
    engine.dispose()


def test_persistent_experiment_rejects_invalid_actor_and_id():
    engine = make_engine()
    with Session(engine) as session:
        with pytest.raises(ValueError, match="experiment_id"):
            persist_verified_experiment(
                session, experiment_id=" " , exported_report=exported(),
                recorded_by_ref="reviewer-ref-1",
            )
        with pytest.raises(ValueError, match="recorded_by_ref"):
            persist_verified_experiment(
                session, experiment_id="persistent-001", exported_report=exported(),
                recorded_by_ref=" ",
            )
    engine.dispose()



def test_persisted_experiment_comparison_uses_verified_shared_holdout():
    engine = make_engine()
    with Session(engine) as session:
        first_report = build_report()
        second_report = replace(first_report, algorithm_id="logistic-baseline-v2")
        persist_verified_experiment(
            session, experiment_id="persistent-a",
            exported_report=export_research_report(first_report),
            recorded_by_ref="reviewer-a",
        )
        persist_verified_experiment(
            session, experiment_id="persistent-b",
            exported_report=export_research_report(second_report),
            recorded_by_ref="reviewer-b",
        )
        session.commit()
        comparison = compare_persisted_experiments(
            session,
            first_experiment_id="persistent-a",
            second_experiment_id="persistent-b",
        )
        assert comparison.dataset_id == first_report.dataset_id
        assert comparison.shared_split_fingerprint == first_report.split_fingerprint
        assert len(comparison.metric_deltas) == 10
        assert all(delta == 0.0 for _metric, delta in comparison.metric_deltas)
    engine.dispose()


def test_persisted_experiment_comparison_rejects_different_dataset():
    engine = make_engine()
    with Session(engine) as session:
        first_report = build_report()
        second_report = replace(first_report, dataset_id="different-dataset")
        persist_verified_experiment(
            session, experiment_id="persistent-a",
            exported_report=export_research_report(first_report),
            recorded_by_ref="reviewer-a",
        )
        persist_verified_experiment(
            session, experiment_id="persistent-b",
            exported_report=export_research_report(second_report),
            recorded_by_ref="reviewer-b",
        )
        session.commit()
        with pytest.raises(ValueError, match="holdout context"):
            compare_persisted_experiments(
                session,
                first_experiment_id="persistent-a",
                second_experiment_id="persistent-b",
            )
    engine.dispose()



def test_persisted_experiment_listing_is_bounded_newest_first_and_verified():
    engine = make_engine()
    with Session(engine) as session:
        for index in range(3):
            persist_verified_experiment(
                session,
                experiment_id=f"persistent-{index}",
                exported_report=export_research_report(
                    replace(build_report(), algorithm_id=f"baseline-{index}")
                ),
                recorded_by_ref="reviewer-ref",
            )
            session.commit()
        page = list_verified_experiments(session, limit=2, offset=0)
        assert len(page) == 2
        assert page[0][0].created_at >= page[1][0].created_at
        assert all(report["operationally_validated"] is False for _, report in page)
        next_page = list_verified_experiments(session, limit=2, offset=2)
        assert len(next_page) == 1
        assert next_page[0][0].experiment_id not in {
            item[0].experiment_id for item in page
        }
    engine.dispose()


@pytest.mark.parametrize(
    ("limit", "offset"),
    [(0, 0), (101, 0), (True, 0), (1, -1), (1, True), (1, 1000001)],
)
def test_persisted_experiment_listing_rejects_invalid_pagination(limit, offset):
    engine = make_engine()
    with Session(engine) as session:
        with pytest.raises(ValueError):
            list_verified_experiments(session, limit=limit, offset=offset)
    engine.dispose()


def test_persisted_experiment_listing_fails_closed_on_tampered_row():
    engine = make_engine()
    with Session(engine) as session:
        record = persist_verified_experiment(
            session,
            experiment_id="persistent-tampered",
            exported_report=exported(),
            recorded_by_ref="reviewer-ref",
        )
        session.commit()
        session.execute(
            AIResearchExperiment.__table__.update()
            .where(AIResearchExperiment.id == record.id)
            .values(report_sha256="f" * 64)
        )
        session.commit()
        with pytest.raises(ValueError, match="digest"):
            list_verified_experiments(session)
    engine.dispose()



def test_experiment_creation_writes_audit_event_with_expected_provenance():
    engine = make_engine()
    with Session(engine) as session:
        tenant = Tenant(name="research audit tenant")
        session.add(tenant)
        session.flush()
        record = persist_verified_experiment(
            session,
            experiment_id="audited-experiment",
            exported_report=exported(),
            recorded_by_ref="reviewer-ref-a",
            tenant_id=tenant.id,
        )
        session.commit()
        events = session.query(AIResearchExperimentAudit).all()
        assert len(events) == 1
        audit = events[0]
        assert audit.experiment_id == record.experiment_id
        assert audit.action == "created"
        assert audit.report_sha256 == record.report_sha256
        assert audit.actor_ref == "reviewer-ref-a"
        assert audit.tenant_id == tenant.id
        # Database immutability is exercised against the actual Alembic
        # migration in the dedicated CI migration-trigger job.
    engine.dispose()


def test_experiment_and_audit_event_share_transaction_rollback():
    engine = make_engine()
    with Session(engine) as session:
        persist_verified_experiment(
            session,
            experiment_id="rolled-back-experiment",
            exported_report=exported(),
            recorded_by_ref="reviewer-ref",
        )
        session.rollback()
        assert session.query(AIResearchExperiment).count() == 0
        assert session.query(AIResearchExperimentAudit).count() == 0
    engine.dispose()
