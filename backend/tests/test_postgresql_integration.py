from __future__ import annotations

import asyncio
import hashlib
import os
import struct
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from starlette.datastructures import Headers, UploadFile

from app.core.config import Settings
from app.core.errors import ConflictError
from app.db.database import Database, normalize_async_database_url
from app.db.task_queue import claim_next_task, requeue_expired_tasks
from app.models.audio import AudioFile
from app.models.audit import AuditEvent
from app.models.authorization import ProjectAuthorizationProfile
from app.models.enums import (
    AnalysisCandidateReviewStatus,
    AuthorizationProfileStatus,
    CaptureState,
    Classification,
    KnowledgeIndexStatus,
    ProviderPolicy,
    SourceType,
    TaskStatus,
    TaskType,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.release import MIGRATION_REVISION
from app.schemas.authorization import ProjectAuthorizationPatch
from app.schemas.knowledge import (
    KnowledgeObjectStatePayload,
    QARequest,
    SearchFilters,
)
from app.services.access import AccessContext, ActorRole
from app.services.analysis import AnalysisCandidateService
from app.services.audio import AudioUploadService
from app.services.authorization import AuthorizationService
from app.services.dashboard import DashboardService
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.model_gateway import AnswerOutput, EmbeddingOutput
from app.services.qa import QAService
from app.services.task import ProcessingTaskService
from app.services.transcription_state import TranscriptionStateMachine
from app.workers.embedding import EmbeddingWorker
from scripts.run_real_embedding_e2e import _cleanup as cleanup_embedding_seed
from scripts.run_real_embedding_e2e import _seed as seed_embedding_candidate

pytestmark = pytest.mark.integration

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]


class _PostgresD7Gateway:
    model = "postgres-d7-embedding"

    async def embed(
        self,
        text: str,
        *,
        dimensions: int | None = None,
    ) -> EmbeddingOutput:
        del text
        assert dimensions == 1536
        return EmbeddingOutput(vector=[1.0] + [0.0] * 1535, model=self.model)

    async def answer(self, *, question: str, contexts: list[str]) -> AnswerOutput:
        assert question
        assert len(contexts) == 1
        return AnswerOutput(answer="Grounded PostgreSQL D7 answer.", model="qwen-test")


@pytest.fixture(scope="module")
def test_database_url() -> str:
    value = os.getenv("TEST_DATABASE_URL")
    if not value:
        pytest.skip("TEST_DATABASE_URL is not configured")
    normalized = str(normalize_async_database_url(value))
    if not normalized.startswith("postgresql+"):
        pytest.skip("TEST_DATABASE_URL must point to PostgreSQL")
    return value


@pytest.fixture(scope="module")
def migrated_postgres_url(test_database_url: str) -> str:
    configuration = Config(str(REPOSITORY_ROOT / "alembic.ini"))
    configuration.set_main_option(
        "script_location",
        str(REPOSITORY_ROOT / "migrations"),
    )
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = test_database_url
    try:
        command.upgrade(configuration, "head")
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous
    return test_database_url


def test_alembic_migration_entrypoint_reaches_head_and_enables_vector(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_migration_head(migrated_postgres_url))


async def _assert_migration_head(migrated_postgres_url: str) -> None:
    database = Database(migrated_postgres_url)
    try:
        async with database.engine.connect() as connection:
            revision = await connection.scalar(sa.text("SELECT version_num FROM alembic_version"))
            vector_extension = await connection.scalar(
                sa.text("SELECT extname FROM pg_extension WHERE extname = 'vector'")
            )
            task_table = await connection.scalar(sa.text("SELECT to_regclass('processing_tasks')"))
            audio_table = await connection.scalar(sa.text("SELECT to_regclass('audio_files')"))
            duration_column = await connection.scalar(
                sa.text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = current_schema() "
                    "AND table_name = 'audio_files' "
                    "AND column_name = 'duration_ms'"
                )
            )
            analysis_table = await connection.scalar(
                sa.text("SELECT to_regclass('meeting_analyses')")
            )
            candidate_table = await connection.scalar(
                sa.text("SELECT to_regclass('analysis_candidates')")
            )
            knowledge_object_table = await connection.scalar(
                sa.text("SELECT to_regclass('knowledge_objects')")
            )
            knowledge_active_column = await connection.scalar(
                sa.text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = current_schema() "
                    "AND table_name = 'knowledge_objects' "
                    "AND column_name = 'is_active'"
                )
            )
            people_table = await connection.scalar(sa.text("SELECT to_regclass('people')"))
            speaker_bindings_table = await connection.scalar(
                sa.text("SELECT to_regclass('speaker_identity_bindings')")
            )
            export_records_table = await connection.scalar(
                sa.text("SELECT to_regclass('export_records')")
            )
            delivery_tables = set(
                (
                    await connection.scalars(
                        sa.text(
                            "SELECT table_name FROM information_schema.tables "
                            "WHERE table_schema = current_schema()"
                        )
                    )
                ).all()
            )
        assert revision == MIGRATION_REVISION
        assert vector_extension == "vector"
        assert task_table == "processing_tasks"
        assert audio_table == "audio_files"
        assert duration_column == "duration_ms"
        assert analysis_table == "meeting_analyses"
        assert candidate_table == "analysis_candidates"
        assert knowledge_object_table == "knowledge_objects"
        assert knowledge_active_column == "is_active"
        assert people_table == "people"
        assert speaker_bindings_table == "speaker_identity_bindings"
        assert export_records_table == "export_records"
        assert {
            "people",
            "person_relationships",
            "relationship_evidence",
            "project_authorization_profiles",
            "authorization_decisions",
            "voice_qa_sessions",
            "voice_qa_turns",
            "backup_records",
            "backup_restore_previews",
            "export_records",
            "privacy_settings",
        } <= delivery_tables
    finally:
        await database.dispose()


def test_claim_next_task_uses_postgresql_skip_locked(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_skip_locked(migrated_postgres_url))


async def _assert_skip_locked(migrated_postgres_url: str) -> None:
    database = Database(migrated_postgres_url)
    vault_id = uuid4()
    task_ids: list[object] = []
    now = datetime.now(UTC)
    try:
        async with database.transaction() as setup:
            tasks = [
                ProcessingTask(
                    vault_id=vault_id,
                    task_type=TaskType.SUMMARIZE,
                    input_artifact_ref=f"cipher://postgres-test/{index}",
                    input_snapshot_hash=f"{index:064x}",
                    authorization_decision_id=uuid4(),
                    requested_by=uuid4(),
                    idempotency_key=f"postgres-skip-locked-{uuid4()}",
                    provider_policy=ProviderPolicy.PRIVATE_ONLY,
                    task_metadata={},
                    priority=10 - index,
                    max_attempts=3,
                    available_at=now,
                )
                for index in (1, 2)
            ]
            setup.add_all(tasks)
            await setup.flush()
            task_ids = [task.id for task in tasks]

        first_session = database.session_factory()
        second_session = database.session_factory()
        try:
            await first_session.begin()
            first = await claim_next_task(
                first_session,
                worker_id="postgres-worker-01",
                lease_seconds=60,
                vault_id=vault_id,
            )
            assert first is not None

            await second_session.begin()
            second = await claim_next_task(
                second_session,
                worker_id="postgres-worker-02",
                lease_seconds=60,
                vault_id=vault_id,
            )
            assert second is not None
            assert second.id != first.id
            assert {first.id, second.id} == set(task_ids)

            await second_session.commit()
            await first_session.commit()
        finally:
            await second_session.rollback()
            await first_session.rollback()
            await second_session.close()
            await first_session.close()
    finally:
        if task_ids:
            async with database.transaction() as cleanup:
                await cleanup.execute(
                    sa.delete(ProcessingTask).where(ProcessingTask.id.in_(task_ids))
                )
        await database.dispose()


def test_d7_formal_knowledge_qa_uses_real_pgvector_query(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_d7_formal_knowledge_qa(migrated_postgres_url))


async def _assert_d7_formal_knowledge_qa(migrated_postgres_url: str) -> None:
    settings = Settings(
        _env_file=None,
        database_url=migrated_postgres_url,
        vector_dimensions=1536,
        model_provider="dashscope",
        model_base_url="https://example.invalid/compatible-mode/v1",
        model_api_key=SecretStr("postgres-integration-secret"),
        embedding_model=_PostgresD7Gateway.model,
        chat_model="qwen-test",
    )
    database = Database(migrated_postgres_url)
    context = None
    try:
        context, candidate_id = await seed_embedding_candidate(database)
        async with database.session() as session:
            knowledge_object, replayed = await KnowledgeObjectService().publish(
                session,
                context=context,
                candidate_id=candidate_id,
                idempotency_key=f"postgres-d7-publish-{uuid4()}",
                settings=settings,
            )
        assert replayed is False

        gateway = _PostgresD7Gateway()
        worker = EmbeddingWorker(
            database=database,
            gateway=gateway,
            settings=settings.model_copy(update={"worker_id": "postgres-d7-worker"}),
        )
        assert await worker.run_once() is True

        async with database.session() as session:
            result = await QAService(settings, gateway).answer(
                session,
                context=context,
                payload=QARequest(
                    question="What does the formal knowledge record validate?",
                    project_id=context.project_id,
                    authorization_decision_id=uuid4(),
                    provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
                    query_embedding=[1.0] + [0.0] * 1535,
                    embedding_model=gateway.model,
                    filters=SearchFilters(meeting_ids=[knowledge_object.meeting_id]),
                ),
            )
        assert result.mode == "model"
        assert result.answer == "Grounded PostgreSQL D7 answer."
        assert len(result.citations) == 1
        citation = result.citations[0]
        assert citation.knowledge_object_id == knowledge_object.id
        assert citation.meeting_id == knowledge_object.meeting_id
        assert citation.candidate_id == candidate_id
        assert citation.segment_id == citation.source_locator.segment_id
        assert citation.similarity == pytest.approx(1.0)

        async with database.session() as session:
            candidates = await AnalysisCandidateService().list(
                session,
                context=context,
                status=AnalysisCandidateReviewStatus.APPROVED,
                limit=1,
            )
            objects = await KnowledgeObjectService().list(
                session,
                context=context,
                index_status=KnowledgeIndexStatus.INDEXED,
                limit=1,
            )
            dashboard = await DashboardService().get(session, context=context)
            tasks = await ProcessingTaskService().list(
                session,
                context=context,
                limit=2,
            )
        assert [item.id for item in candidates.items] == [candidate_id]
        assert [item.id for item in objects.items] == [knowledge_object.id]
        assert dashboard.meeting_count == 1
        assert dashboard.approved_candidate_count == 1
        assert dashboard.knowledge_object_count == 1
        assert tasks.items

        async with database.session() as session:
            deactivated, replayed = await KnowledgeObjectService().set_active(
                session,
                context=context,
                knowledge_object_id=knowledge_object.id,
                payload=KnowledgeObjectStatePayload(expected_version=knowledge_object.row_version),
                active=False,
            )
        assert replayed is False
        assert deactivated.is_active is False
        async with database.session() as session:
            active_objects = await KnowledgeObjectService().list(
                session,
                context=context,
                limit=10,
            )
            inactive_objects = await KnowledgeObjectService().list(
                session,
                context=context,
                is_active=False,
                limit=10,
            )
        assert active_objects.items == []
        assert [item.id for item in inactive_objects.items] == [knowledge_object.id]

        async with database.session() as session:
            reactivated, replayed = await KnowledgeObjectService().set_active(
                session,
                context=context,
                knowledge_object_id=knowledge_object.id,
                payload=KnowledgeObjectStatePayload(expected_version=deactivated.row_version),
                active=True,
                settings=settings,
            )
        assert replayed is False
        assert reactivated.is_active is True
        assert reactivated.index_status == KnowledgeIndexStatus.QUEUED
    finally:
        if context is not None:
            await cleanup_embedding_seed(database, context.vault_id)
        await database.dispose()


def test_analysis_claim_is_isolated_and_uses_postgresql_skip_locked(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_analysis_claim_isolation(migrated_postgres_url))


async def _assert_analysis_claim_isolation(
    migrated_postgres_url: str,
) -> None:
    database = Database(migrated_postgres_url)
    vault_id = uuid4()
    analysis_task_id = uuid4()
    legacy_task_id = uuid4()
    now = datetime.now(UTC)
    try:
        async with database.transaction() as setup:
            setup.add_all(
                [
                    ProcessingTask(
                        id=analysis_task_id,
                        vault_id=vault_id,
                        task_type=TaskType.COMPILE_MEETING,
                        input_artifact_ref="transcript:postgres-analysis-test",
                        input_snapshot_hash="c" * 64,
                        authorization_decision_id=uuid4(),
                        requested_by=uuid4(),
                        idempotency_key=f"meeting-analysis:{uuid4()}",
                        provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
                        task_metadata={"input_kind": "transcript"},
                        priority=10,
                        max_attempts=3,
                        available_at=now,
                    ),
                    ProcessingTask(
                        id=legacy_task_id,
                        vault_id=vault_id,
                        task_type=TaskType.COMPILE_MEETING,
                        input_artifact_ref="cipher://postgres-legacy-compile",
                        input_snapshot_hash="d" * 64,
                        authorization_decision_id=uuid4(),
                        requested_by=uuid4(),
                        idempotency_key=f"postgres-legacy-compile-{uuid4()}",
                        provider_policy=ProviderPolicy.PRIVATE_ONLY,
                        task_metadata={"input_kind": "encrypted_audio"},
                        priority=9,
                        max_attempts=3,
                        available_at=now,
                    ),
                ]
            )

        analysis_session = database.session_factory()
        generic_session = database.session_factory()
        second_analysis_session = database.session_factory()
        try:
            await analysis_session.begin()
            claimed_analysis = await claim_next_task(
                analysis_session,
                worker_id="postgres-analysis-worker-01",
                lease_seconds=60,
                vault_id=vault_id,
                task_types={TaskType.COMPILE_MEETING},
                analysis_tasks_only=True,
            )
            assert claimed_analysis is not None
            assert claimed_analysis.id == analysis_task_id

            await second_analysis_session.begin()
            duplicate_claim = await claim_next_task(
                second_analysis_session,
                worker_id="postgres-analysis-worker-02",
                lease_seconds=60,
                vault_id=vault_id,
                task_types={TaskType.COMPILE_MEETING},
                analysis_tasks_only=True,
            )
            assert duplicate_claim is None

            await generic_session.begin()
            claimed_legacy = await claim_next_task(
                generic_session,
                worker_id="postgres-generic-worker",
                lease_seconds=60,
                vault_id=vault_id,
            )
            assert claimed_legacy is not None
            assert claimed_legacy.id == legacy_task_id

            await generic_session.commit()
            await second_analysis_session.commit()
            await analysis_session.commit()
        finally:
            await generic_session.rollback()
            await second_analysis_session.rollback()
            await analysis_session.rollback()
            await generic_session.close()
            await second_analysis_session.close()
            await analysis_session.close()
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(
                sa.delete(ProcessingTask).where(
                    ProcessingTask.id.in_([analysis_task_id, legacy_task_id])
                )
            )
        await database.dispose()


def test_transcription_claim_uses_postgresql_skip_locked_and_lease(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_transcription_skip_locked(migrated_postgres_url))


async def _assert_transcription_skip_locked(
    migrated_postgres_url: str,
) -> None:
    database = Database(migrated_postgres_url)
    task_id = uuid4()
    vault_id = uuid4()
    state_machine = TranscriptionStateMachine()
    try:
        async with database.transaction() as setup:
            setup.add(
                ProcessingTask(
                    id=task_id,
                    vault_id=vault_id,
                    task_type=TaskType.TRANSCRIBE,
                    input_artifact_ref="data/audio/postgres-lease.wav",
                    input_snapshot_hash="b" * 64,
                    authorization_decision_id=uuid4(),
                    requested_by=uuid4(),
                    idempotency_key=f"postgres-transcription-lease-{uuid4()}",
                    provider_policy=ProviderPolicy.PRIVATE_ONLY,
                    task_metadata={},
                    max_attempts=3,
                    available_at=datetime.now(UTC),
                )
            )

        first_session = database.session_factory()
        second_session = database.session_factory()
        try:
            await first_session.begin()
            first = await state_machine.claim_next(
                first_session,
                worker_id="transcription-worker-01",
                lease_seconds=60,
            )
            assert first is not None
            assert first.status.value == "submitting"

            await second_session.begin()
            second = await state_machine.claim_next(
                second_session,
                worker_id="transcription-worker-02",
                lease_seconds=60,
            )
            assert second is None

            await second_session.commit()
            await first_session.commit()
        finally:
            await second_session.rollback()
            await first_session.rollback()
            await second_session.close()
            await first_session.close()
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(sa.delete(ProcessingTask).where(ProcessingTask.id == task_id))
        await database.dispose()


def test_audio_upload_inserts_task_before_referencing_audio_row(
    migrated_postgres_url: str,
    tmp_path: Path,
) -> None:
    asyncio.run(
        _assert_audio_upload_foreign_key_order(
            migrated_postgres_url,
            tmp_path,
        )
    )


async def _assert_audio_upload_foreign_key_order(
    migrated_postgres_url: str,
    storage_root: Path,
) -> None:
    database = Database(migrated_postgres_url)
    meeting_id = uuid4()
    vault_id = uuid4()
    actor_id = uuid4()
    request_id = f"postgres-audio-upload-{uuid4()}"
    content = (
        b"RIFF"
        + struct.pack("<I", 52)
        + b"WAVE"
        + b"fmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, 16_000, 32_000, 2, 16)
        + b"data"
        + struct.pack("<I", 16)
        + b"\x00\x00" * 8
    )
    context = AccessContext(
        vault_id=vault_id,
        actor_id=actor_id,
        actor_role=ActorRole.OWNER,
        project_id=None,
        classification_ceiling=Classification.L3,
        request_id=request_id,
    )
    upload = UploadFile(
        BytesIO(content),
        filename="postgres-integration.wav",
        headers=Headers({"content-type": "audio/wav"}),
    )
    try:
        async with database.transaction() as setup:
            setup.add(
                Meeting(
                    id=meeting_id,
                    vault_id=vault_id,
                    project_id=None,
                    source_type=SourceType.MEETING,
                    started_at=datetime(2026, 7, 30, 1, 0, tzinfo=UTC),
                    ended_at=datetime(2026, 7, 30, 1, 1, tzinfo=UTC),
                    source_timezone="UTC",
                    classification=Classification.L2,
                    capture_device_id="postgres-integration-recorder",
                    client_version="test",
                    participant_refs=[],
                    capture_state=CaptureState.SEALED,
                )
            )

        async with database.session() as session:
            audio, task, replayed = await AudioUploadService().upload(
                session,
                context=context,
                meeting_id=meeting_id,
                upload_file=upload,
                declared_sha256=hashlib.sha256(content).hexdigest(),
                idempotency_key=f"postgres-audio-upload-{uuid4()}",
                storage_root=storage_root,
                max_upload_bytes=1024,
            )

        async with database.session() as verify:
            stored_audio = await verify.get(AudioFile, audio.id)
            stored_task = await verify.get(ProcessingTask, task.id)
            assert replayed is False
            assert stored_audio is not None
            assert stored_task is not None
            assert stored_audio.transcription_task_id == stored_task.id
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(sa.delete(AuditEvent).where(AuditEvent.request_id == request_id))
            await cleanup.execute(
                sa.update(ProcessingTask)
                .where(ProcessingTask.meeting_id == meeting_id)
                .values(audio_id=None)
            )
            await cleanup.execute(sa.delete(AudioFile).where(AudioFile.meeting_id == meeting_id))
            await cleanup.execute(
                sa.delete(ProcessingTask).where(ProcessingTask.meeting_id == meeting_id)
            )
            await cleanup.execute(sa.delete(Meeting).where(Meeting.id == meeting_id))
        await database.dispose()


def test_postgresql_cursor_permission_filter_and_optimistic_lock(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_cursor_permission_and_lock(migrated_postgres_url))


async def _assert_cursor_permission_and_lock(migrated_postgres_url: str) -> None:
    database = Database(migrated_postgres_url)
    vault_id = uuid4()
    owner_id = uuid4()
    member_id = uuid4()
    project_a = uuid4()
    project_b = uuid4()
    profile_ids = [uuid4(), uuid4(), uuid4()]
    owner = AccessContext(
        vault_id=vault_id,
        actor_id=owner_id,
        actor_role=ActorRole.OWNER,
        project_id=None,
        classification_ceiling=Classification.L3,
        request_id=f"postgres-owner-{uuid4()}",
    )
    member = AccessContext(
        vault_id=vault_id,
        actor_id=member_id,
        actor_role=ActorRole.PROJECT_MEMBER,
        project_id=project_a,
        classification_ceiling=Classification.L2,
        request_id=f"postgres-member-{uuid4()}",
    )
    try:
        async with database.transaction() as setup:
            setup.add_all(
                [
                    ProjectAuthorizationProfile(
                        id=profile_ids[0],
                        vault_id=vault_id,
                        project_id=project_a,
                        name="PostgreSQL cursor A1",
                        status=AuthorizationProfileStatus.ACTIVE,
                        classification_max=Classification.L1,
                        allowed_object_types=["key_point"],
                        allowed_person_ids=[],
                        forbidden_topics=[],
                        allowed_provider_policy=ProviderPolicy.PRIVATE_ONLY,
                        require_citations=True,
                        require_confirmation=False,
                        created_by=owner_id,
                    ),
                    ProjectAuthorizationProfile(
                        id=profile_ids[1],
                        vault_id=vault_id,
                        project_id=project_a,
                        name="PostgreSQL cursor A2",
                        status=AuthorizationProfileStatus.ACTIVE,
                        classification_max=Classification.L2,
                        allowed_object_types=["decision"],
                        allowed_person_ids=[],
                        forbidden_topics=[],
                        allowed_provider_policy=ProviderPolicy.PRIVATE_ONLY,
                        require_citations=True,
                        require_confirmation=False,
                        created_by=owner_id,
                    ),
                    ProjectAuthorizationProfile(
                        id=profile_ids[2],
                        vault_id=vault_id,
                        project_id=project_b,
                        name="PostgreSQL hidden project",
                        status=AuthorizationProfileStatus.ACTIVE,
                        classification_max=Classification.L3,
                        allowed_object_types=["action_item"],
                        allowed_person_ids=[],
                        forbidden_topics=[],
                        allowed_provider_policy=ProviderPolicy.PRIVATE_ONLY,
                        require_citations=True,
                        require_confirmation=False,
                        created_by=owner_id,
                    ),
                ]
            )

        service = AuthorizationService()
        async with database.session() as first_session:
            first = await service.list(
                first_session,
                context=owner,
                project_id=project_a,
                status=AuthorizationProfileStatus.ACTIVE,
                limit=1,
                cursor=None,
            )
        assert len(first.items) == 1
        assert first.next_cursor is not None
        async with database.session() as second_session:
            second = await service.list(
                second_session,
                context=owner,
                project_id=project_a,
                status=AuthorizationProfileStatus.ACTIVE,
                limit=1,
                cursor=first.next_cursor,
            )
        assert len(second.items) == 1
        assert {first.items[0].id, second.items[0].id} == set(profile_ids[:2])

        async with database.session() as member_session:
            visible = await service.list(
                member_session,
                context=member,
                project_id=None,
                status=None,
                limit=10,
                cursor=None,
            )
        assert {item.id for item in visible.items} == set(profile_ids[:2])
        assert profile_ids[2] not in {item.id for item in visible.items}

        async with database.session() as update_session:
            updated = await service.update(
                update_session,
                context=owner,
                profile_id=profile_ids[0],
                payload=ProjectAuthorizationPatch(
                    expected_version=1,
                    name="PostgreSQL updated card",
                ),
            )
        assert updated.row_version == 2
        with pytest.raises(ConflictError) as stale:
            async with database.session() as stale_session:
                await service.update(
                    stale_session,
                    context=owner,
                    profile_id=profile_ids[0],
                    payload=ProjectAuthorizationPatch(
                        expected_version=1,
                        name="PostgreSQL stale update",
                    ),
                )
        assert stale.value.code == "VERSION_CONFLICT"
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(
                sa.delete(AuditEvent).where(AuditEvent.resource_id.in_(profile_ids))
            )
            await cleanup.execute(
                sa.delete(ProjectAuthorizationProfile).where(
                    ProjectAuthorizationProfile.id.in_(profile_ids)
                )
            )
        await database.dispose()


def test_postgresql_expired_lease_is_requeued_and_reclaimed(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_expired_lease_recovery(migrated_postgres_url))


async def _assert_expired_lease_recovery(migrated_postgres_url: str) -> None:
    database = Database(migrated_postgres_url)
    task_id = uuid4()
    vault_id = uuid4()
    now = datetime.now(UTC)
    try:
        async with database.transaction() as setup:
            setup.add(
                ProcessingTask(
                    id=task_id,
                    vault_id=vault_id,
                    task_type=TaskType.SUMMARIZE,
                    status="running",
                    input_artifact_ref="cipher://postgres-expired-lease",
                    input_snapshot_hash="e" * 64,
                    authorization_decision_id=uuid4(),
                    requested_by=uuid4(),
                    idempotency_key=f"postgres-expired-lease-{uuid4()}",
                    provider_policy=ProviderPolicy.PRIVATE_ONLY,
                    task_metadata={},
                    attempt=1,
                    max_attempts=3,
                    available_at=now - timedelta(minutes=5),
                    lease_owner="dead-worker",
                    lease_expires_at=now - timedelta(seconds=1),
                    heartbeat_at=now - timedelta(minutes=1),
                )
            )
        async with database.transaction() as recovery:
            recovered = await requeue_expired_tasks(recovery)
            assert [item.id for item in recovered] == [task_id]
        async with database.transaction() as claim:
            task = await claim_next_task(
                claim,
                worker_id="replacement-worker",
                lease_seconds=60,
                vault_id=vault_id,
            )
            assert task is not None
            assert task.id == task_id
            assert task.lease_owner == "replacement-worker"
            assert task.attempt == 2
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(sa.delete(ProcessingTask).where(ProcessingTask.id == task_id))
        await database.dispose()


def test_postgresql_unique_and_foreign_key_constraints(
    migrated_postgres_url: str,
) -> None:
    asyncio.run(_assert_unique_and_foreign_key_constraints(migrated_postgres_url))


async def _assert_unique_and_foreign_key_constraints(
    migrated_postgres_url: str,
) -> None:
    database = Database(migrated_postgres_url)
    vault_id = uuid4()
    task_id = uuid4()
    idempotency_key = f"postgres-constraint-{uuid4()}"

    def task(*, identifier, key: str, meeting_id=None) -> ProcessingTask:
        return ProcessingTask(
            id=identifier,
            vault_id=vault_id,
            task_type=TaskType.SUMMARIZE,
            status=TaskStatus.QUEUED,
            meeting_id=meeting_id,
            input_artifact_ref="cipher://postgres-constraint-input",
            input_snapshot_hash="f" * 64,
            authorization_decision_id=uuid4(),
            requested_by=uuid4(),
            idempotency_key=key,
            provider_policy=ProviderPolicy.PRIVATE_ONLY,
            task_metadata={},
        )

    try:
        async with database.transaction() as session:
            session.add(task(identifier=task_id, key=idempotency_key))

        with pytest.raises(IntegrityError):
            async with database.transaction() as session:
                session.add(task(identifier=uuid4(), key=idempotency_key))

        with pytest.raises(IntegrityError):
            async with database.transaction() as session:
                session.add(
                    task(
                        identifier=uuid4(),
                        key=f"postgres-missing-meeting-{uuid4()}",
                        meeting_id=uuid4(),
                    )
                )
    finally:
        async with database.transaction() as cleanup:
            await cleanup.execute(
                sa.delete(ProcessingTask).where(ProcessingTask.id == task_id)
            )
        await database.dispose()


def test_postgresql_d13_database_upgrades_to_d15_and_latest_revision_replays(
    test_database_url: str,
) -> None:
    base_url = sa.engine.make_url(test_database_url)
    database_name = f"knowledge_vault_d15_{uuid4().hex}"
    admin_url = base_url.set(drivername="postgresql+psycopg", database="postgres")
    temporary_url = base_url.set(database=database_name)
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    quoted_name = admin_engine.dialect.identifier_preparer.quote(database_name)
    with admin_engine.connect() as connection:
        connection.exec_driver_sql(f"CREATE DATABASE {quoted_name}")
    try:
        configuration = Config(str(REPOSITORY_ROOT / "alembic.ini"))
        configuration.set_main_option("script_location", str(REPOSITORY_ROOT / "migrations"))
        previous = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = temporary_url.render_as_string(hide_password=False)
        try:
            command.upgrade(configuration, "0012_d13_governance")
            backup_id = uuid4()
            vault_id = uuid4()
            actor_id = uuid4()
            data_engine = create_engine(temporary_url.set(drivername="postgresql+psycopg"))
            with data_engine.begin() as connection:
                connection.execute(
                    sa.text(
                        "INSERT INTO encrypted_backups ("
                        "storage_ref, sha256, size_bytes, scope, status, created_by, "
                        "id, vault_id, created_at, updated_at"
                        ") VALUES ("
                        ":storage_ref, :sha256, 128, 'configuration', 'ready', :actor_id, "
                        ":backup_id, :vault_id, now(), now())"
                    ),
                    {
                        "storage_ref": f"backups/{backup_id}.kvb",
                        "sha256": "f" * 64,
                        "actor_id": actor_id,
                        "backup_id": backup_id,
                        "vault_id": vault_id,
                    },
                )
            command.upgrade(configuration, "head")
            with data_engine.connect() as connection:
                assert (
                    connection.scalar(sa.text("SELECT version_num FROM alembic_version"))
                    == MIGRATION_REVISION
                )
                migrated = connection.execute(
                    sa.text("SELECT filename, migration_revision FROM backup_records WHERE id=:id"),
                    {"id": backup_id},
                ).one()
                assert migrated == (f"{backup_id}.kvb", "0012_d13_governance")
            command.downgrade(configuration, "0013_secure_exports")
            command.upgrade(configuration, "head")
            with data_engine.connect() as connection:
                assert (
                    connection.scalar(sa.text("SELECT version_num FROM alembic_version"))
                    == MIGRATION_REVISION
                )
            data_engine.dispose()
        finally:
            if previous is None:
                os.environ.pop("DATABASE_URL", None)
            else:
                os.environ["DATABASE_URL"] = previous
    finally:
        with admin_engine.connect() as connection:
            connection.execute(
                sa.text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname=:database_name AND pid <> pg_backend_pid()"
                ),
                {"database_name": database_name},
            )
            connection.exec_driver_sql(f"DROP DATABASE IF EXISTS {quoted_name}")
        admin_engine.dispose()
