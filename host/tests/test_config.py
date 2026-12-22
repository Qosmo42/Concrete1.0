from pathlib import Path

import pytest
from pydantic import ValidationError

from phone_agent import config
from phone_agent.config import Settings


def test_settings_defaults_strictness_and_env_precedence(tmp_path, monkeypatch):
    for name in list(config.os.environ):
        if name.startswith(("DEEPSEEK_", "PHONE_AGENT_")):
            monkeypatch.delenv(name)
    cwd = tmp_path / "host"
    cwd.mkdir()
    monkeypatch.chdir(cwd)
    monkeypatch.setattr(config, "_REPO", tmp_path)
    settings = Settings.from_env()
    assert settings == Settings()
    assert settings.data_dir == Path.home() / ".phone-agent"
    assert settings.deepseek_api_key is None
    assert (settings.portal_port, settings.daemon_port) == (18765, 18780)
    assert (settings.watch_debounce_s, settings.watch_max_hold_s) == (4, 15)
    (tmp_path / ".env").write_text(
        "PHONE_AGENT_PORT=8000\nPHONE_AGENT_SERIAL=device-1\n"
    )
    (cwd / ".env").write_text(
        "# local\nexport PHONE_AGENT_PORT=8001\nPHONE_AGENT_SERIAL='phone 2' # serial\n"
        "DEEPSEEK_API_KEY='test=secret#1'\nPHONE_AGENT_DATA_DIR=./data\n"
        "PHONE_AGENT_WATCH_DEBOUNCE_S=0.25\nDEEPSEEK_REASONING_EFFORT=none\n"
    )
    monkeypatch.setenv("PHONE_AGENT_PORT", "8002")
    loaded = Settings.from_env()
    assert loaded.daemon_port == 8002 and loaded.device_serial == "phone 2"
    assert loaded.deepseek_api_key == "test=secret#1"
    assert "secret" not in repr(loaded) + loaded.model_dump_json()
    assert loaded.watch_debounce_s == 0.25 and loaded.data_dir == Path("data")
    assert loaded.deepseek_reasoning_effort == "none"
    (cwd / ".env").write_text("bad line")
    with pytest.raises(ValueError, match="NAME=value"):
        Settings.from_env()
    with pytest.raises(ValidationError):
        Settings(daemon_port="18780")
    with pytest.raises(ValidationError):
        Settings(deepseek_reasoning_effort="medium")
