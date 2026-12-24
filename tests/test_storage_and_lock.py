from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest

from vagaxcore.core.applications import STATUSES, ApplicationStore
from vagaxcore.core.platform_utils import atomic_replace, atomic_write_text
from vagaxcore.core.storage import locked, read_json, write_json


def test_atomic_write_and_read_json_utf8(tmp_path: Path) -> None:
    target = tmp_path / "nested" / "sample.json"
    payload = {"cargo": "Estágio em Ciência de Dados", "cidade": "São Paulo"}
    write_json(target, payload)
    assert read_json(target) == payload
    assert "Estágio" in target.read_text(encoding="utf-8")


def test_atomic_replace_retries_permission_error(tmp_path: Path) -> None:
    src = tmp_path / "src.tmp"
    dst = tmp_path / "dst.json"
    src.write_text("ok", encoding="utf-8")

    calls = {"count": 0}
    real_replace = __import__("os").replace

    def flaky_replace(a, b):
        calls["count"] += 1
        if calls["count"] < 3:
            raise PermissionError("simulated Windows lock")
        return real_replace(a, b)

    with patch("vagaxcore.core.platform_utils.os.replace", side_effect=flaky_replace):
        atomic_replace(src, dst, retries=5, base_delay=0.001)

    assert calls["count"] == 3
    assert dst.read_text(encoding="utf-8") == "ok"


def test_atomic_write_text_cleans_up_on_error(tmp_path: Path) -> None:
    target = tmp_path / "fail.txt"
    with patch("vagaxcore.core.platform_utils.atomic_replace", side_effect=PermissionError("locked")):
        with pytest.raises(PermissionError):
            atomic_write_text(target, "hello")
    assert list(tmp_path.glob("*.tmp")) == []


def test_locked_creates_lock_and_allows_nested_io(tmp_path: Path) -> None:
    data_file = tmp_path / "state.json"
    with locked(data_file):
        write_json(data_file, {"ok": True})
        assert (tmp_path / "state.json.lock").exists()
    assert read_json(data_file) == {"ok": True}


def test_application_store_lifecycle_and_validation(tmp_path: Path) -> None:
    store = ApplicationStore(tmp_path / "applications.json")
    assert "offer" in STATUSES
    rec = store.update("job_1", {"status": "saved", "title": "Dev Jr", "company": "Acme"})
    assert rec["status"] == "saved"
    assert len(rec["history"]) == 1

    rec2 = store.update(
        "job_1",
        {
            "status": "applied",
            "note": "Enviado pelo portal",
            "deadline": "2026-12-30",
            "priority_evidence": {"score": 82, "freshness_date": "2026-12-19"},
        },
    )
    assert rec2["status"] == "applied"
    assert rec2["applied_at"]
    assert rec2["priority_evidence"]["score"] == 82
    assert len(rec2["history"]) == 2

    # Frozen evidence must not be overwritten later.
    rec3 = store.update("job_1", {"status": "interview", "priority_evidence": {"score": 10}})
    assert rec3["priority_evidence"]["score"] == 82

    with pytest.raises(ValueError, match="Invalid application status"):
        store.update("job_1", {"status": "bogus"})
