import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings  # noqa: E402


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        data_dir=tmp_path / "data",
        config_dir=tmp_path / "config",
        ntfy_topic="t0pic",
        passcode_hash=Settings.hash_passcode("1234"),
        cookie_secret="test-secret",
        debug=True,
    )
