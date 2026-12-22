"""Unit tests for SQLite audit logger and JSONL exporter."""

import json
from pathlib import Path

from agentguard.logger import AuditLogger


def test_log_query_stats_and_export(tmp_path: Path) -> None:
    db = tmp_path / "audit.db"
    logger = AuditLogger(db_path=db)

    logger.log(
        command="ls -la",
        decision="allow",
        reason="Safe",
        cwd="/tmp/project",
        user_answer="auto-allowed",
        session_id="2026-12-19",
        source="run",
    )
    logger.log(
        command="rm -rf ~",
        decision="block",
        rule_id="rm-rf-critical",
        rule_name="Recursive delete",
        reason="Blocked critical path",
        cwd="/tmp/project",
        user_answer="blocked",
        session_id="2026-12-20",
        source="check",
    )
    logger.log(
        command="git reset --hard",
        decision="ask",
        rule_id="git-reset-hard",
        rule_name="Git hard reset",
        reason="Discards changes",
        cwd="/tmp/other",
        user_answer="no",
        session_id="2026-12-19",
        source="run",
    )

    stats = logger.stats()
    assert stats == {"total": 3, "allow": 1, "ask": 1, "block": 1}

    blocked = logger.query(decision="block")
    assert len(blocked) == 1
    assert blocked[0].command == "rm -rf ~"

    searched = logger.query(search="reset")
    assert len(searched) == 1
    assert searched[0].rule_id == "git-reset-hard"

    by_session = logger.query(session_id="2026-12-19")
    assert len(by_session) == 2

    sessions = logger.sessions()
    assert len(sessions) == 2
    by_id = {session["session_id"]: session for session in sessions}
    assert by_id["2026-12-19"]["total"] == 2
    assert by_id["2026-12-20"]["blocked"] == 1

    out = tmp_path / "export.jsonl"
    count = logger.export_jsonl(out)
    assert count == 3
    lines = out.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 3
    parsed = [json.loads(line) for line in lines]
    assert {row["decision"] for row in parsed} == {"allow", "ask", "block"}
