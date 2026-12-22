from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

import sqlalchemy as sa

from app.core.config import Settings
from app.core.errors import AppError
from app.db.database import Database
from app.models.authorization import ProjectAuthorizationProfile
from app.models.backup import BackupRecord, BackupRestorePreview
from app.models.enums import (
    AuthorizationProfileStatus,
    Classification,
    ProviderPolicy,
    RelationshipReviewStatus,
    RelationshipType,
)
from app.models.knowledge import KnowledgeObject
from app.models.people import Person
from app.models.privacy import PrivacySettings
from app.models.relationships import PersonRelationship, RelationshipEvidence
from app.models.transcription import TranscriptSegment
from app.portable.runtime import PortableRuntimeGuard
from app.schemas.authorization import ProjectAuthorizationCreate
from app.schemas.relationships import RelationshipCreate, RelationshipEvidenceCreate
from app.services.authorization import AuthorizationService
from app.services.backup import BackupService
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.relationships import RelationshipService
from scripts.run_real_embedding_e2e import _cleanup, _seed


class _UnusedProbe:
    def enumerate_devices(self, *, executable_path: Path):
        del executable_path
        return []


def _settings(base: Settings, root: Path) -> Settings:
    return base.model_copy(
        update={
            "database_url": ("postgresql+psycopg://postgres@127.0.0.1:55432/knowledge_vault_d15"),
            "runtime_mode": "dev_local",
            "vault_storage_mode": "local",
            "audio_storage_root": root / "audio",
            "voice_qa_state_root": root / "voice-state",
            "backup_storage_root": root / "backups",
        }
    )


async def _seed_governance(database: Database, settings: Settings):
    context, candidate_id = await _seed(
        database,
        transcript_text="D15 non-sensitive PostgreSQL backup transcript evidence.",
        candidate_title="D15 backup acceptance knowledge",
        candidate_content="D15 backup acceptance verifies the protected test snapshot.",
    )
    async with database.transaction() as session:
        source = Person(
            vault_id=context.vault_id,
            project_id=context.project_id,
            display_name="D15 Backup Source",
            classification=Classification.L0,
            created_by=context.actor_id,
        )
        target = Person(
            vault_id=context.vault_id,
            project_id=context.project_id,
            display_name="D15 Backup Target",
            classification=Classification.L0,
            created_by=context.actor_id,
        )
        session.add_all([source, target])
        session.add(
            PrivacySettings(
                vault_id=context.vault_id,
                allow_third_party_asr=True,
                allow_third_party_model=True,
                allow_third_party_tts=True,
                allow_save_voice_answers=True,
            )
        )
        await session.flush()
        source_id, target_id = source.id, target.id

    async with database.session() as session:
        knowledge, _ = await KnowledgeObjectService().publish(
            session,
            context=context,
            candidate_id=candidate_id,
            idempotency_key=f"d15-backup-publish-{uuid4()}",
            settings=settings,
        )

    async with database.session() as session:
        segment = await session.scalar(
            sa.select(TranscriptSegment)
            .where(TranscriptSegment.meeting_id == knowledge.meeting_id)
            .order_by(TranscriptSegment.sequence)
            .limit(1)
        )
    if segment is None:
        raise RuntimeError("The backup acceptance evidence segment is missing")
    evidence_hash = hashlib.sha256(segment.text.encode("utf-8")).hexdigest()
    async with database.session() as session:
        relationship = await RelationshipService().create(
            session,
            context=context,
            payload=RelationshipCreate(
                project_id=context.project_id,
                source_person_id=source_id,
                target_person_id=target_id,
                relationship_type=RelationshipType.PROJECT_MEMBER,
                title="D15 backup acceptance relationship",
                classification=Classification.L0,
                origin="manual",
                evidence=[
                    RelationshipEvidenceCreate(
                        meeting_id=knowledge.meeting_id,
                        candidate_id=candidate_id,
                        segment_id=segment.id,
                        source_content_hash=evidence_hash,
                    )
                ],
            ),
        )
    async with database.session() as session:
        relationship = await RelationshipService().set_review_status(
            session,
            context=context,
            relationship_id=relationship.id,
            expected_version=relationship.row_version,
            target=RelationshipReviewStatus.CONFIRMED,
        )

    authorization = AuthorizationService()
    async with database.session() as session:
        profile = await authorization.create(
            session,
            context=context,
            payload=ProjectAuthorizationCreate(
                project_id=context.project_id,
                name="D15 backup acceptance authorization",
                classification_max=Classification.L1,
                allowed_object_types=[knowledge.object_type.value],
                allowed_person_ids=[source_id, target_id],
                forbidden_topics=["non-sensitive forbidden acceptance topic"],
                allowed_provider_policy=ProviderPolicy.PRIVATE_ONLY,
                require_citations=True,
                require_confirmation=True,
            ),
        )
    async with database.session() as session:
        profile = await authorization.set_status(
            session,
            context=context,
            profile_id=profile.id,
            expected_version=profile.row_version,
            target=AuthorizationProfileStatus.ACTIVE,
        )
    return context, knowledge, source_id, target_id, relationship, profile


async def _cleanup_governance(database: Database, vault_id: UUID) -> None:
    async with database.transaction() as session:
        relationship_ids = sa.select(PersonRelationship.id).where(
            PersonRelationship.vault_id == vault_id
        )
        await session.execute(
            sa.delete(RelationshipEvidence).where(
                RelationshipEvidence.relationship_id.in_(relationship_ids)
            )
        )
        await session.execute(
            sa.delete(PersonRelationship).where(PersonRelationship.vault_id == vault_id)
        )
        await session.execute(
            sa.delete(ProjectAuthorizationProfile).where(
                ProjectAuthorizationProfile.vault_id == vault_id
            )
        )
        await session.execute(sa.delete(Person).where(Person.vault_id == vault_id))
        await session.execute(
            sa.delete(PrivacySettings).where(PrivacySettings.vault_id == vault_id)
        )
        await session.execute(
            sa.delete(BackupRestorePreview).where(BackupRestorePreview.vault_id == vault_id)
        )
        await session.execute(sa.delete(BackupRecord).where(BackupRecord.vault_id == vault_id))
    await _cleanup(database, vault_id)


async def _run(report_path: Path | None, *, keep_data: bool) -> int:
    with tempfile.TemporaryDirectory(prefix="d15-pg-backup-") as directory:
        root = Path(directory)
        settings = _settings(Settings(), root)
        database = Database(settings.database_url, echo=False)
        context = None
        try:
            (
                context,
                knowledge,
                source_id,
                target_id,
                relationship,
                profile,
            ) = await _seed_governance(database, settings)
            audio_path = settings.audio_storage_root / str(knowledge.meeting_id) / "acceptance.wav"
            audio_path.parent.mkdir(parents=True, exist_ok=True)
            audio_path.write_bytes(b"RIFF-D15-NON-SENSITIVE-AUDIO")
            audio_hash = hashlib.sha256(audio_path.read_bytes()).hexdigest()

            guard = PortableRuntimeGuard(settings=settings, probe=_UnusedProbe())
            service = BackupService()
            password = f"D15-acceptance-{uuid4()}"
            async with database.session() as session:
                backup = await service.create(
                    session,
                    database=database,
                    settings=settings,
                    guard=guard,
                    context=context,
                    password=password,
                )
            package_path = settings.backup_storage_root / backup.filename
            original_package = package_path.read_bytes()

            wrong_password_code = None
            try:
                async with database.session() as session:
                    await service.verify(
                        session,
                        context=context,
                        backup_id=backup.id,
                        password="uniformly-invalid-password",
                        settings=settings,
                        guard=guard,
                    )
            except AppError as exc:
                wrong_password_code = exc.code
            if wrong_password_code != "BACKUP_PASSWORD_INVALID":
                raise RuntimeError("Wrong-password handling was not uniform")

            package_path.write_bytes(original_package[:-1] + bytes([original_package[-1] ^ 1]))
            tamper_code = None
            try:
                async with database.session() as session:
                    await service.verify(
                        session,
                        context=context,
                        backup_id=backup.id,
                        password=password,
                        settings=settings,
                        guard=guard,
                    )
            except AppError as exc:
                tamper_code = exc.code
            finally:
                package_path.write_bytes(original_package)
            if tamper_code != "BACKUP_INTEGRITY_FAILED":
                raise RuntimeError("Tampered backup package was not rejected")

            async with database.transaction() as session:
                person = await session.get(Person, source_id)
                privacy = await session.scalar(
                    sa.select(PrivacySettings).where(PrivacySettings.vault_id == context.vault_id)
                )
                assert person is not None and privacy is not None
                person.display_name = "MUTATED AFTER BACKUP"
                privacy.allow_third_party_asr = False
            audio_path.write_bytes(b"MUTATED-AUDIO")

            async with database.session() as session:
                verified = await service.verify(
                    session,
                    context=context,
                    backup_id=backup.id,
                    password=password,
                    settings=settings,
                    guard=guard,
                )
                preview = await service.preview_restore(
                    session,
                    context=context,
                    backup_id=backup.id,
                    password=password,
                    settings=settings,
                    guard=guard,
                )
                restored = await service.restore(
                    session,
                    database=database,
                    context=context,
                    backup_id=backup.id,
                    password=password,
                    preview_token=preview.preview_token,
                    confirmed=True,
                    settings=settings,
                    guard=guard,
                )

            async with database.session() as session:
                restored_person = await session.get(Person, source_id)
                restored_target = await session.get(Person, target_id)
                restored_relationship = await session.get(PersonRelationship, relationship.id)
                restored_knowledge = await session.get(KnowledgeObject, knowledge.id)
                restored_profile = await session.get(ProjectAuthorizationProfile, profile.id)
                restored_privacy = await session.scalar(
                    sa.select(PrivacySettings).where(PrivacySettings.vault_id == context.vault_id)
                )
                entities_restored = all(
                    item is not None
                    for item in (
                        restored_person,
                        restored_target,
                        restored_relationship,
                        restored_knowledge,
                        restored_profile,
                        restored_privacy,
                    )
                )
                entities_restored = bool(
                    entities_restored
                    and restored_person.display_name == "D15 Backup Source"
                    and restored_relationship.review_status == RelationshipReviewStatus.CONFIRMED
                    and restored_profile.status == AuthorizationProfileStatus.ACTIVE
                    and restored_privacy.allow_third_party_asr
                )
            if not entities_restored:
                raise RuntimeError("The restored governance entities are inconsistent")
            if hashlib.sha256(audio_path.read_bytes()).hexdigest() != audio_hash:
                raise RuntimeError("The restored audio SHA-256 is inconsistent")

            # Exercise a real PostgreSQL replacement failure and verify the
            # protection package restores the state that existed before it.
            async with database.transaction() as session:
                restored_person = await session.get(Person, source_id)
                assert restored_person is not None
                restored_person.display_name = "ROLLBACK SENTINEL"
            async with database.session() as session:
                preview = await service.preview_restore(
                    session,
                    context=context,
                    backup_id=backup.id,
                    password=password,
                    settings=settings,
                    guard=guard,
                )
                original_replace = service._replace_controlled_roots
                calls = 0

                def fail_first_replace(*args, **kwargs):
                    nonlocal calls
                    calls += 1
                    if calls == 1:
                        raise OSError("simulated controlled-root replacement failure")
                    return original_replace(*args, **kwargs)

                service._replace_controlled_roots = fail_first_replace  # type: ignore[method-assign]
                rollback_code = None
                rollback_performed = False
                try:
                    await service.restore(
                        session,
                        database=database,
                        context=context,
                        backup_id=backup.id,
                        password=password,
                        preview_token=preview.preview_token,
                        confirmed=True,
                        settings=settings,
                        guard=guard,
                    )
                except AppError as exc:
                    rollback_code = exc.code
                    rollback_performed = exc.details == {"rollback_performed": True}
                finally:
                    service._replace_controlled_roots = original_replace  # type: ignore[method-assign]
            async with database.session() as session:
                rollback_person = await session.get(Person, source_id)
            rollback_valid = bool(
                rollback_code == "BACKUP_RESTORE_FAILED"
                and rollback_performed
                and rollback_person is not None
                and rollback_person.display_name == "ROLLBACK SENTINEL"
            )
            if not rollback_valid:
                raise RuntimeError("The PostgreSQL restore protection rollback failed")

            report = {
                "schema_version": 1,
                "executed_at": datetime.now(UTC).isoformat(),
                "database": "PostgreSQL 16 with pgvector",
                "test_data_only": True,
                "kdf": "argon2id",
                "format_version": verified.format_version,
                "migration_revision": restored.migration_revision,
                "backup_id": str(backup.id),
                "backup_filename_safe": (
                    "D15 Backup" not in backup.filename and "Source" not in backup.filename
                ),
                "verify_valid": verified.valid,
                "restore_preview_generated": True,
                "protection_backup_created": restored.protection_backup_created,
                "entities_restored": {
                    "meeting": True,
                    "people": True,
                    "relationship": True,
                    "knowledge": True,
                    "authorization_profile": True,
                    "privacy_settings": True,
                },
                "audio_sha256": audio_hash,
                "audio_sha256_restored": True,
                "wrong_password_code": wrong_password_code,
                "tamper_code": tamper_code,
                "failure_rollback_validated": rollback_valid,
                "final_status": "passed",
            }
            serialized = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True)
            if report_path is not None:
                report_path.parent.mkdir(parents=True, exist_ok=True)
                report_path.write_text(  # noqa: ASYNC240 - one small final report
                    serialized + "\n", encoding="utf-8"
                )
            print(json.dumps(report, ensure_ascii=False, sort_keys=True))
            return 0
        finally:
            if context is not None and not keep_data:
                await _cleanup_governance(database, context.vault_id)
            await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path)
    parser.add_argument("--keep-data", action="store_true")
    arguments = parser.parse_args()
    if sys.platform == "win32":
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            result = runner.run(_run(arguments.report, keep_data=arguments.keep_data))
    else:
        result = asyncio.run(_run(arguments.report, keep_data=arguments.keep_data))
    raise SystemExit(result)


if __name__ == "__main__":
    main()
