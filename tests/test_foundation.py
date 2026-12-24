"""Phase 2 foundation tests: configuration, secret redaction, and independent data copy checks."""

from __future__ import annotations

import logging
import sqlite3

import pytest
from pydantic import ValidationError

from hr_assistant.config import PROJECT_ROOT, SecretRedactingFilter, Settings, configure_logging


def test_settings_defaults_and_redacted_summary() -> None:
    cfg = Settings(_env_file=None, openai_api_key="sk-test-secret-1234567890")
    assert cfg.app_env == "development"
    assert cfg.demo_auth_enabled is True
    assert cfg.resolved_database_path == (PROJECT_ROOT / "data/database/deccan_hr.sqlite").resolve()
    assert cfg.resolved_handbook_pdf_path == (PROJECT_ROOT / "data/source/handbook.pdf").resolve()
    assert cfg.resolved_vectorstore_path == (PROJECT_ROOT / "data/vectorstore/chroma").resolve()

    summary = cfg.redacted_summary()
    assert summary["openai_api_key_configured"] is True
    assert "sk-test-secret" not in repr(cfg)
    assert "sk-test-secret" not in str(summary)


def test_production_forbids_demo_auth() -> None:
    with pytest.raises(ValidationError, match="DEMO_AUTH_ENABLED must be false"):
        Settings(_env_file=None, app_env="production", demo_auth_enabled=True)


def test_empty_required_paths_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_path="   ")


def test_secret_redacting_filter_masks_sensitive_values() -> None:
    logger = configure_logging()
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Failed auth with Bearer eyJhbGciOiJIUzI1NiJ9.payload and key sk-abcdefghijklmnop",
        args=(),
        exc_info=None,
    )
    SecretRedactingFilter().filter(record)
    assert "eyJhbGciOiJIUzI1NiJ9" not in record.msg
    assert "sk-abcdefghijklmnop" not in record.msg
    assert "[REDACTED_TOKEN]" in record.msg
    assert "[REDACTED_API_KEY]" in record.msg
    assert logger.name == "hr_assistant"


def test_independent_source_data_present_and_sqlite_readable() -> None:
    cfg = Settings(_env_file=None)
    db_path = cfg.resolved_database_path
    pdf_path = cfg.resolved_handbook_pdf_path
    schema_path = PROJECT_ROOT / "data/source/schema.sql"
    readme_path = PROJECT_ROOT / "data/source/database_README.md"

    assert db_path.is_file()
    assert pdf_path.is_file()
    assert schema_path.is_file()
    assert readme_path.is_file()

    conn = sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True)
    try:
        assert conn.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute("SELECT COUNT(*) FROM employees").fetchone()[0] == 100
        assert conn.execute("SELECT COUNT(*) FROM handbook_sections").fetchone()[0] == 203
    finally:
        conn.close()
