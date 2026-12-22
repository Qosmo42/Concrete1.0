from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config
from pytest import MonkeyPatch

from app.release import MIGRATION_REVISION


def test_all_migrations_upgrade_an_empty_database(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "migration-test.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))

    command.upgrade(config, "head")

    with sqlite3.connect(database_path) as connection:
        revision = connection.execute("SELECT version_num FROM alembic_version").fetchone()
        columns = {row[1] for row in connection.execute("PRAGMA table_info('audio_files')")}
        task_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('processing_tasks')")
        }
        transcript_tables = {
            row[0]
            for row in connection.execute(
                """
                SELECT name
                FROM sqlite_master
                WHERE type = 'table' AND name LIKE 'transcript%'
                """
            )
        }
        asr_call_log_table = connection.execute(
            """
            SELECT name
            FROM sqlite_master
            WHERE type = 'table' AND name = 'asr_call_logs'
            """
        ).fetchone()
        analysis_tables = {
            row[0]
            for row in connection.execute(
                """
                SELECT name
                FROM sqlite_master
                WHERE type = 'table'
                  AND name IN (
                      'meeting_analyses',
                      'analysis_retry_requests',
                      'analysis_candidates'
                  )
                """
            )
        }
        knowledge_object_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('knowledge_objects')")
        }
        people_columns = {row[1] for row in connection.execute("PRAGMA table_info('people')")}
        binding_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('speaker_identity_bindings')")
        }
        dev_user_columns = {row[1] for row in connection.execute("PRAGMA table_info('dev_users')")}
        dev_session_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('dev_sessions')")
        }
        voice_session_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('voice_qa_sessions')")
        }
        voice_turn_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('voice_qa_turns')")
        }
        feature_freeze_tables = {
            row[0]
            for row in connection.execute(
                """
                SELECT name
                FROM sqlite_master
                WHERE type = 'table'
                  AND name IN (
                      'person_relationships',
                      'relationship_evidence',
                      'project_authorization_profiles',
                      'authorization_decisions',
                      'privacy_settings',
                      'privacy_cleanup_previews',
                      'backup_records',
                      'backup_restore_previews',
                      'export_records'
                  )
                """
            )
        }

    assert revision == (MIGRATION_REVISION,)
    assert {
        "meeting_id",
        "content_type",
        "storage_path",
        "size_bytes",
        "duration_ms",
        "sha256",
        "idempotency_key",
        "transcription_task_id",
    } <= columns
    assert {
        "audio_id",
        "attempt_count",
        "next_retry_at",
        "provider",
        "provider_job_id",
        "provider_status",
        "provider_request_id",
        "provider_duration_ms",
        "submitted_at",
    } <= task_columns
    assert transcript_tables == {"transcripts", "transcript_segments"}
    assert asr_call_log_table == ("asr_call_logs",)
    assert analysis_tables == {
        "meeting_analyses",
        "analysis_retry_requests",
        "analysis_candidates",
    }
    assert {
        "source_candidate_id",
        "object_type",
        "source_segment_ids",
        "source_candidate_version",
        "row_version",
        "index_status",
        "index_task_id",
        "embedding_model",
        "index_error_code",
        "indexed_at",
        "is_active",
    } <= knowledge_object_columns
    assert {
        "id",
        "vault_id",
        "display_name",
        "organization",
        "title",
        "notes",
        "classification",
        "project_id",
        "row_version",
        "created_by",
        "created_at",
        "updated_at",
        "deleted_at",
    } <= people_columns
    assert {
        "id",
        "vault_id",
        "meeting_id",
        "speaker_label",
        "person_id",
        "version",
        "confirmed_by",
        "confirmed_at",
        "created_at",
        "updated_at",
    } <= binding_columns
    assert {
        "id",
        "username",
        "password_hash",
        "role",
        "enabled",
        "failed_attempts",
        "locked_until",
        "created_at",
        "last_login_at",
    } <= dev_user_columns
    assert {"id", "user_id", "token_hash", "expires_at", "revoked_at"} <= dev_session_columns
    assert {
        "id",
        "vault_id",
        "project_id",
        "meeting_id",
        "created_by",
        "status",
        "provider_policy",
        "classification_max",
        "external_mode",
        "authorization_profile_id",
        "authorization_profile_version",
        "requires_confirmation",
        "ended_at",
    } <= voice_session_columns
    assert "answer_mode" not in voice_session_columns
    assert {
        "id",
        "session_id",
        "sequence",
        "status",
        "question_audio_ref",
        "question_audio_sha256",
        "question_duration_ms",
        "question_text_sha256",
        "asr_completed_at",
        "asr_provider",
        "qa_mode",
        "citation_refs",
        "recent_context_refs",
        "answer_text_sha256",
        "answer_text_ref",
        "no_reliable_knowledge",
        "qa_completed_at",
        "answer_audio_ref",
        "answer_audio_sha256",
        "tts_provider",
        "error_code",
        "retryable",
        "requires_confirmation",
    } <= voice_turn_columns
    assert feature_freeze_tables == {
        "person_relationships",
        "relationship_evidence",
        "project_authorization_profiles",
        "authorization_decisions",
        "privacy_settings",
        "privacy_cleanup_previews",
        "backup_records",
        "backup_restore_previews",
        "export_records",
    }


def test_feature_freeze_migration_upgrades_and_rolls_back_cleanly(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "feature-freeze-migration-rollback.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0011_voice_qa")
    command.upgrade(config, "head")

    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        session_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('voice_qa_sessions')")
        }
    assert {
        "person_relationships",
        "relationship_evidence",
        "project_authorization_profiles",
        "privacy_settings",
        "backup_records",
        "export_records",
    } <= tables
    assert {
        "authorization_profile_id",
        "authorization_profile_version",
    } <= session_columns

    command.downgrade(config, "0011_voice_qa")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        session_columns = {
            row[1] for row in connection.execute("PRAGMA table_info('voice_qa_sessions')")
        }
        revision = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    assert "person_relationships" not in tables
    assert "project_authorization_profiles" not in tables
    assert "privacy_settings" not in tables
    assert "backup_records" not in tables
    assert "export_records" not in tables
    assert "authorization_profile_id" not in session_columns
    assert revision == ("0011_voice_qa",)


def test_d13_scrypt_backup_record_survives_upgrade_and_downgrade(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "d13-backup-compatibility.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0012_d13_governance")
    backup_id = uuid4()
    vault_id = uuid4()
    actor_id = uuid4()
    package_hash = "a" * 64
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            INSERT INTO encrypted_backups (
                storage_ref, sha256, size_bytes, scope, status, created_by,
                id, vault_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            (
                f"backups/{backup_id}.kvb",
                package_hash,
                128,
                "configuration",
                "ready",
                str(actor_id),
                str(backup_id),
                str(vault_id),
            ),
        )
        connection.commit()

    command.upgrade(config, "head")
    with sqlite3.connect(database_path) as connection:
        migrated = connection.execute(
            """
            SELECT filename, package_sha256, migration_revision
            FROM backup_records WHERE id = ?
            """,
            (backup_id.hex,),
        ).fetchone()
    assert migrated == (
        f"{backup_id}.kvb",
        package_hash,
        "0012_d13_governance",
    )

    command.downgrade(config, "0012_d13_governance")
    with sqlite3.connect(database_path) as connection:
        restored = connection.execute(
            """
            SELECT storage_ref, sha256 FROM encrypted_backups WHERE id = ?
            """,
            (backup_id.hex,),
        ).fetchone()
    assert restored == (f"backups/{backup_id}.kvb", package_hash)


def test_latest_d20_revision_rolls_back_one_level_and_reupgrades(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "d20-one-level-rollback.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "head")
    command.downgrade(config, "0014_d15_release")
    with sqlite3.connect(database_path) as connection:
        rolled_back = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    assert rolled_back == ("0014_d15_release",)
    command.upgrade(config, "head")
    with sqlite3.connect(database_path) as connection:
        reupgraded = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    assert reupgraded == (MIGRATION_REVISION,)


def test_voice_qa_migration_upgrades_and_rolls_back_cleanly(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "voice-qa-migration-rollback.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0010_dev_local_auth")
    command.upgrade(config, "head")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        task_schema = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'processing_tasks'"
        ).fetchone()[0]
    assert {"voice_qa_sessions", "voice_qa_turns"} <= tables
    assert "voice_qa" in task_schema

    command.downgrade(config, "0010_dev_local_auth")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        task_schema = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'processing_tasks'"
        ).fetchone()[0]
    assert "voice_qa_sessions" not in tables
    assert "voice_qa_turns" not in tables
    assert "'voice_qa'" not in task_schema


def test_dev_auth_migration_upgrades_and_rolls_back_cleanly(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "dev-auth-migration-rollback.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0009_people_speaker_bindings")
    command.upgrade(config, "head")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
    assert {"dev_users", "dev_sessions"} <= tables
    command.downgrade(config, "0009_people_speaker_bindings")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
    assert "dev_users" not in tables
    assert "dev_sessions" not in tables


def test_people_migration_upgrades_and_rolls_back_cleanly(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "people-migration-rollback.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))

    command.upgrade(config, "0008_knowledge_object_active")
    command.upgrade(config, "head")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
    assert {"people", "speaker_identity_bindings"} <= tables

    command.downgrade(config, "0008_knowledge_object_active")
    with sqlite3.connect(database_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        revision = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    assert "people" not in tables
    assert "speaker_identity_bindings" not in tables
    assert revision == ("0008_knowledge_object_active",)


def test_audio_migration_preserves_historical_meeting_and_upload_rows(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "historical-migration-test.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0001_initial_schema")

    meeting_id = str(uuid4())
    vault_id = str(uuid4())
    upload_id = str(uuid4())
    actor_id = str(uuid4())
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            INSERT INTO meetings (
                source_type, started_at, ended_at, source_timezone,
                classification, capture_device_id, client_version,
                participant_refs, capture_state, sync_state, ingest_status,
                id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "meeting",
                "2026-07-29 09:00:00",
                "2026-07-29 10:00:00",
                "Asia/Shanghai",
                "L2",
                "historical-recorder",
                "1.0.0",
                "[]",
                "sealed",
                "frozen",
                "captured",
                meeting_id,
                vault_id,
            ),
        )
        connection.execute(
            """
            INSERT INTO upload_sessions (
                meeting_id, asset_kind, status, expected_part_count,
                expected_size_bytes, expected_ciphertext_sha256, object_key,
                idempotency_key, created_by, id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                meeting_id,
                "audio",
                "open",
                1,
                128,
                "a" * 64,
                "historical/audio/object",
                "historical-upload-0001",
                actor_id,
                upload_id,
                vault_id,
            ),
        )
        connection.commit()

    command.upgrade(config, "head")

    with sqlite3.connect(database_path) as connection:
        meeting = connection.execute(
            "SELECT capture_device_id FROM meetings WHERE id = ?",
            (meeting_id,),
        ).fetchone()
        upload = connection.execute(
            "SELECT object_key FROM upload_sessions WHERE id = ?",
            (upload_id,),
        ).fetchone()
        audio_count = connection.execute("SELECT COUNT(*) FROM audio_files").fetchone()

    assert meeting == ("historical-recorder",)
    assert upload == ("historical/audio/object",)
    assert audio_count == (0,)


def test_d3_migration_backfills_audio_and_attempt_associations(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "d3-backfill-migration-test.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0002_direct_audio_uploads")

    meeting_id = str(uuid4())
    audio_id = str(uuid4())
    job_id = str(uuid4())
    vault_id = str(uuid4())
    actor_id = str(uuid4())
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            INSERT INTO meetings (
                source_type, started_at, ended_at, source_timezone,
                classification, capture_device_id, client_version,
                participant_refs, capture_state, sync_state, ingest_status,
                id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "meeting",
                "2026-07-31 09:00:00",
                "2026-07-31 09:01:00",
                "Asia/Shanghai",
                "L2",
                "d3-backfill-recorder",
                "1.0.0",
                "[]",
                "sealed",
                "frozen",
                "queued",
                meeting_id,
                vault_id,
            ),
        )
        connection.execute(
            """
            INSERT INTO processing_tasks (
                task_type, status, meeting_id, input_artifact_ref,
                input_snapshot_hash, authorization_decision_id, requested_by,
                idempotency_key, provider_policy, task_metadata, attempt,
                max_attempts, id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "transcribe",
                "queued",
                meeting_id,
                "data/audio/historical.wav",
                "a" * 64,
                str(uuid4()),
                actor_id,
                "d3-backfill-task-0001",
                "private_only",
                "{}",
                2,
                3,
                job_id,
                vault_id,
            ),
        )
        connection.execute(
            """
            INSERT INTO audio_files (
                meeting_id, original_filename, stored_filename, storage_path,
                content_type, size_bytes, sha256, idempotency_key, created_by,
                transcription_task_id, id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                meeting_id,
                "historical.wav",
                f"{audio_id}.wav",
                f"data/audio/{meeting_id}/{audio_id}.wav",
                "audio/wav",
                128,
                "a" * 64,
                "d3-backfill-audio-0001",
                actor_id,
                job_id,
                audio_id,
                vault_id,
            ),
        )
        connection.commit()

    command.upgrade(config, "head")

    with sqlite3.connect(database_path) as connection:
        migrated_job = connection.execute(
            """
            SELECT audio_id, attempt_count
            FROM processing_tasks
            WHERE id = ?
            """,
            (job_id,),
        ).fetchone()

    assert migrated_job == (audio_id, 2)


def test_d4_candidate_json_is_completely_migrated_to_structured_rows(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    backend_root = Path(__file__).resolve().parents[1]
    database_path = tmp_path / "d4-candidate-backfill-test.db"
    monkeypatch.setenv(
        "DATABASE_URL",
        f"sqlite+aiosqlite:///{database_path.as_posix()}",
    )
    config = Config(str(backend_root / "alembic.ini"))
    command.upgrade(config, "0004_meeting_analysis")

    analysis_id = str(uuid4())
    vault_id = str(uuid4())
    source_ids = [str(uuid4()), str(uuid4()), str(uuid4())]
    candidate_ids = [str(uuid4()) for _ in range(4)]
    key_points = [
        {
            "candidate_id": candidate_ids[0],
            "title": "历史关键点一",
            "content": "历史关键点内容一",
            "owner": None,
            "due_at": None,
            "confidence": 0.91,
            "source_segment_ids": [source_ids[0]],
        },
        {
            "candidate_id": candidate_ids[1],
            "title": "历史关键点二",
            "content": "历史关键点内容二",
            "owner": "甲",
            "due_at": "2026-08-05T09:00:00+08:00",
            "confidence": 0.82,
            "source_segment_ids": [source_ids[1], source_ids[2]],
        },
    ]
    decisions = [
        {
            "candidate_id": candidate_ids[2],
            "title": "历史决策",
            "content": "历史决策内容",
            "owner": None,
            "due_at": None,
            "confidence": 0.88,
            "source_segment_ids": [source_ids[1]],
        }
    ]
    action_items = [
        {
            "candidate_id": candidate_ids[3],
            "title": "历史待办",
            "content": "历史待办内容",
            "owner": "乙",
            "due_at": "2026-08-06T18:00:00+08:00",
            "confidence": 0.79,
            "source_segment_ids": [source_ids[2]],
        }
    ]
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            INSERT INTO meeting_analyses (
                meeting_id, audio_id, transcript_id, job_id,
                transcript_hash, prompt_version, model_provider, model_name,
                model_duration_ms, review_status, summary_title,
                summary_overview, key_points, decisions, action_items,
                id, vault_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                str(uuid4()),
                str(uuid4()),
                str(uuid4()),
                "a" * 64,
                "meeting-analysis-v4",
                "dashscope",
                "qwen-plus",
                321,
                "needs_review",
                "历史分析",
                "历史分析概览",
                json.dumps(key_points, ensure_ascii=False),
                json.dumps(decisions, ensure_ascii=False),
                json.dumps(action_items, ensure_ascii=False),
                analysis_id,
                vault_id,
            ),
        )
        connection.commit()

    command.upgrade(config, "head")

    with sqlite3.connect(database_path) as connection:
        rows = connection.execute(
            """
            SELECT id, category, position,
                   original_title, original_content, original_owner, original_due_at,
                   title, content, owner, due_at, confidence,
                   source_segment_ids, review_status, reviewer_id, reviewed_at,
                   row_version, analysis_id, vault_id
            FROM analysis_candidates
            ORDER BY category, position
            """
        ).fetchall()
        original_json = connection.execute(
            """
            SELECT key_points, decisions, action_items
            FROM meeting_analyses
            WHERE id = ?
            """,
            (analysis_id,),
        ).fetchone()

    expected = {
        candidate["candidate_id"]: (category, position, candidate)
        for category, candidates in (
            ("key_point", key_points),
            ("decision", decisions),
            ("action_item", action_items),
        )
        for position, candidate in enumerate(candidates)
    }
    assert len(rows) == 4
    for row in rows:
        row_id = str(UUID(row[0]))
        category, position, source = expected[row_id]
        assert row[1] == category
        assert row[2] == position
        assert row[3] == row[7] == source["title"]
        assert row[4] == row[8] == source["content"]
        assert row[5] == row[9] == source["owner"]
        assert row[6] == row[10]
        assert row[11] == source["confidence"]
        assert json.loads(row[12]) == source["source_segment_ids"]
        assert row[13:17] == ("needs_review", None, None, 1)
        assert str(UUID(row[17])) == analysis_id
        assert str(UUID(row[18])) == vault_id

    assert original_json is not None
    assert json.loads(original_json[0]) == key_points
    assert json.loads(original_json[1]) == decisions
    assert json.loads(original_json[2]) == action_items
