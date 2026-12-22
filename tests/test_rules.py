"""Unit tests for Agentguard YAML rule loading and validation."""

from pathlib import Path

import pytest

from agentguard.rules import default_rules_path, load_rules


def test_default_rules_load_cleanly() -> None:
    rules = load_rules()
    assert len(rules) >= 10
    ids = {r.id for r in rules}
    expected = {
        "rm-rf-critical",
        "git-force-push",
        "disk-format",
        "curl-pipe-shell",
        "read-secret-env",
        "read-ssh-keys",
        "read-cloud-creds",
        "chmod-broad",
        "drop-database",
        "git-reset-hard",
        "env-dump",
    }
    assert expected.issubset(ids)
    assert default_rules_path().exists()


def test_disabled_rule_is_skipped(tmp_path: Path) -> None:
    cfg = tmp_path / "rules.yaml"
    cfg.write_text(
        """
version: 1
rules:
  - id: active-rule
    name: Active
    level: block
    pattern: "danger"
    reason: "Blocked"
  - id: off-rule
    name: Off
    level: block
    pattern: "nope"
    reason: "Disabled"
    enabled: false
""",
        encoding="utf-8",
    )
    rules = load_rules(cfg)
    assert [r.id for r in rules] == ["active-rule"]


def test_invalid_level_raises(tmp_path: Path) -> None:
    cfg = tmp_path / "bad.yaml"
    cfg.write_text(
        """
rules:
  - id: bad-level
    level: panic
    pattern: "abc"
    reason: "nope"
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Invalid level"):
        load_rules(cfg)


def test_invalid_regex_raises(tmp_path: Path) -> None:
    cfg = tmp_path / "bad_regex.yaml"
    cfg.write_text(
        """
rules:
  - id: broken
    level: block
    pattern: "[unclosed"
    reason: "broken regex"
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Invalid regex"):
        load_rules(cfg)


def test_duplicate_rule_id_raises(tmp_path: Path) -> None:
    cfg = tmp_path / "dup.yaml"
    cfg.write_text(
        """
rules:
  - id: same
    level: block
    pattern: "a"
    reason: "first"
  - id: same
    level: ask
    pattern: "b"
    reason: "second"
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Duplicate rule id"):
        load_rules(cfg)


def test_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_rules(tmp_path / "does_not_exist.yaml")
