from app.config import Settings


def test_from_env_reads_prefixed_vars(tmp_path):
    env = {
        "IA_DATA": str(tmp_path / "d"),
        "IA_CONFIG": str(tmp_path / "c"),
        "IA_PORT": "9001",
        "AGENT_NAME": "Rosa",
        "NTFY_TOPIC": "abc",
        "PASSCODE_HASH": "deadbeef",
        "COOKIE_SECRET": "s",
        "ALLOWED_CIDRS": "10.0.0.0/8,127.0.0.0/8",
        "DEBUG": "1",
    }
    s = Settings.from_env(env)
    assert s.port == 9001
    assert s.agent_name == "Rosa"
    assert s.allowed_cidrs == ("10.0.0.0/8", "127.0.0.0/8")
    assert s.debug is True
    assert s.db_path == tmp_path / "d" / "app.db"
    assert s.uploads_dir == tmp_path / "d" / "uploads"
    assert s.playbooks_dir.name == "playbooks"


def test_defaults(tmp_path):
    s = Settings(data_dir=tmp_path, config_dir=tmp_path)
    assert s.model == "claude-opus-5-5"
    assert s.agent_name == "Clara"
    assert s.max_tool_calls == 40 and s.max_resumes == 3


def test_hash_and_verify_passcode():
    h = Settings.hash_passcode("1234")
    assert Settings.verify_passcode("1234", h)
    assert not Settings.verify_passcode("0000", h)
