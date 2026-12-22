from pathlib import Path

from backend.app.core.config import (
    BASE_DIR,
    get_settings,
    settings,
)


def test_application_configuration():

    assert settings.app_name == "DataPilot AI"
    assert settings.app_version == "0.1.0"


def test_settings_cache():

    assert get_settings() is get_settings()


def test_database_url():

    url = settings.database_url

    assert url.drivername == "postgresql+psycopg"
    assert url.database == settings.db_name
    assert url.username == settings.db_user


def test_database_password_masking():

    assert "***" in str(settings.database_url)


def test_upload_size():

    assert settings.max_upload_size_bytes == (settings.max_upload_size_mb * 1024 * 1024)


def test_project_directories():

    assert settings.upload_dir == (BASE_DIR / "data" / "uploads")

    assert settings.processed_dir == (BASE_DIR / "data" / "processed")

    assert settings.reports_dir == BASE_DIR / "reports"


def test_analytics_database_path():

    assert isinstance(
        settings.analytics_database_path,
        Path,
    )

    assert settings.analytics_database_path.is_absolute()
