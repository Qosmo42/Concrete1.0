"""Tests for cached update notifications and flexible cross-platform scheduling."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import urllib.error
import xml.etree.ElementTree as ET
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from vagaxcore.cli import build_parser
from vagaxcore.core import scheduler, update_check
from vagaxcore.web.server import create_app


def test_parse_version_and_is_newer() -> None:
    assert update_check.parse_version("v0.4.0") == (0, 4, 0)
    assert update_check.parse_version("0.3.2") == (0, 3, 2)
    assert update_check.parse_version("v1.2") == (1, 2, 0)
    assert update_check.parse_version("not-a-version") is None

    assert update_check.is_newer("v0.4.0", "0.3.2") is True
    assert update_check.is_newer("0.3.2", "0.3.2") is False
    assert update_check.is_newer("0.3.1", "0.3.2") is False
    assert update_check.is_newer("bad", "0.3.2") is False


def test_update_check_cache_hit_and_expiry(tmp_path: Path) -> None:
    calls = 0
    base_time = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)

    def fake_fetch() -> dict[str, str]:
        nonlocal calls
        calls += 1
        return {
            "tag_name": "v0.4.0",
            "html_url": "https://github.com/Taresu/vagaxcore/releases/tag/v0.4.0",
        }

    first = update_check.check_for_update(
        tmp_path, current_version="0.3.2", fetcher=fake_fetch, now=base_time
    )
    assert calls == 1
    assert first["update_available"] is True
    assert first["cached"] is False
    assert first["source"] == "network"
    assert first["latest_version"] == "0.4.0"

    # Within 24h TTL: cache hit, fetcher not called again
    second = update_check.check_for_update(
        tmp_path,
        current_version="0.3.2",
        fetcher=fake_fetch,
        now=base_time + timedelta(hours=12),
    )
    assert calls == 1
    assert second["cached"] is True
    assert second["source"] == "cache"
    assert second["update_available"] is True

    # Recomputes update_available after upgrading local version while cache is still warm
    upgraded = update_check.check_for_update(
        tmp_path,
        current_version="0.4.0",
        fetcher=fake_fetch,
        now=base_time + timedelta(hours=12),
    )
    assert calls == 1
    assert upgraded["cached"] is True
    assert upgraded["update_available"] is False

    # Past 24h TTL: refreshes from network
    third = update_check.check_for_update(
        tmp_path,
        current_version="0.3.2",
        fetcher=fake_fetch,
        now=base_time + timedelta(hours=25),
    )
    assert calls == 2
    assert third["cached"] is False
    assert third["source"] == "network"


def test_update_check_opt_out(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def boom() -> dict[str, str]:
        raise AssertionError("fetcher must not be called when opted out")

    res_cfg = update_check.check_for_update(
        tmp_path, config={"check_updates": False}, fetcher=boom
    )
    assert res_cfg["enabled"] is False
    assert res_cfg["source"] == "disabled"
    assert res_cfg["update_available"] is False

    res_nested = update_check.check_for_update(
        tmp_path, config={"updates": {"check_updates": False}}, fetcher=boom
    )
    assert res_nested["enabled"] is False

    monkeypatch.setenv("VAGAXCORE_NO_UPDATE_CHECK", "1")
    res_env = update_check.check_for_update(tmp_path, fetcher=boom)
    assert res_env["enabled"] is False


def test_update_check_untrusted_url_and_offline_fallback(tmp_path: Path) -> None:
    base_time = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)

    res = update_check.check_for_update(
        tmp_path,
        current_version="0.3.2",
        fetcher=lambda: {"tag_name": "v0.5.0", "html_url": "https://evil.example/fake"},
        now=base_time,
    )
    assert res["release_url"] == update_check.RELEASES_PAGE_URL

    def offline_fetch() -> dict[str, str]:
        raise urllib.error.URLError("offline")

    # Stale cache is reused gracefully when offline
    stale_fallback = update_check.check_for_update(
        tmp_path,
        current_version="0.3.2",
        fetcher=offline_fetch,
        now=base_time + timedelta(hours=30),
    )
    assert stale_fallback["source"] == "cache"
    assert stale_fallback["latest_version"] == "0.5.0"

    # Without cache, offline returns cleanly with update_available=False
    empty_dir = tmp_path / "empty"
    empty_dir.mkdir()
    no_cache = update_check.check_for_update(
        empty_dir, current_version="0.3.2", fetcher=offline_fetch, now=base_time
    )
    assert no_cache["source"] == "offline"
    assert no_cache["update_available"] is False
    assert no_cache["latest_version"] is None


@pytest.mark.parametrize(
    ("frequency", "weekday", "expected_systemd", "expected_xml_fragment"),
    [
        ("daily", "mon", "OnCalendar=*-*-* 08:30:00", "<DaysInterval>1</DaysInterval>"),
        ("weekdays", "mon", "OnCalendar=Mon..Fri *-*-* 08:30:00", "<Friday />"),
        ("every_12h", "mon", "OnCalendar=*-*-* 20:30:00", "<Interval>PT12H</Interval>"),
        ("every_6h", "mon", "OnCalendar=*-*-* 02:30:00", "<Interval>PT6H</Interval>"),
        ("weekly", "wed", "OnCalendar=Wed *-*-* 08:30:00", "<Wednesday />"),
    ],
)
def test_scheduler_renders_all_frequencies(
    tmp_path: Path,
    frequency: str,
    weekday: str,
    expected_systemd: str,
    expected_xml_fragment: str,
) -> None:
    service, timer = scheduler.render_systemd_units(
        "/usr/bin/python3", tmp_path, run_time="08:30", frequency=frequency, weekday=weekday
    )
    assert "ExecStart=" in service
    assert expected_systemd in timer
    assert "Persistent=true" in timer

    xml_text = scheduler.render_windows_task_xml(
        r"C:\Python\python.exe", tmp_path, run_time="08:30", frequency=frequency, weekday=weekday
    )
    assert expected_xml_fragment in xml_text
    assert "<StartWhenAvailable>true</StartWhenAvailable>" in xml_text
    # Ensure XML parses cleanly (strip UTF-16 declaration for str parsing)
    body = xml_text.split("\n", 1)[1]
    ET.fromstring(body)


def test_scheduler_rejects_invalid_inputs(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        scheduler.render_systemd_units("py", tmp_path, run_time="25:00")
    with pytest.raises(ValueError):
        scheduler.render_systemd_units("py", tmp_path, frequency="hourly")
    with pytest.raises(ValueError):
        scheduler.render_windows_task_xml("py", tmp_path, frequency="weekly", weekday="funday")


def test_scheduler_persists_meta_and_detects_container(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(scheduler.Path, "home", classmethod(lambda cls: tmp_path))
    monkeypatch.setattr(scheduler.shutil, "which", lambda name: "/usr/bin/systemctl")
    monkeypatch.setattr(scheduler.subprocess, "run", lambda *a, **kw: type("P", (), {"returncode": 0, "stdout": "enabled", "stderr": ""})())
    monkeypatch.setattr(scheduler, "_in_container", lambda: False)

    res = scheduler.install_schedule(
        tmp_path,
        run_time="09:15",
        frequency="weekly",
        weekday="fri",
        platform_override="linux",
        python_exe="/usr/bin/python3",
    )
    assert res["installed"] is True
    assert (tmp_path / scheduler.SCHEDULE_META_FILE).exists()

    status = scheduler.schedule_status(platform_override="linux", data_dir=tmp_path)
    assert status["installed"] is True
    assert status["frequency"] == "weekly"
    assert status["run_time"] == "09:15"
    assert status["weekday"] == "fri"
    assert "--weekday fri" in status["host_command"]

    scheduler.remove_schedule(platform_override="linux", data_dir=tmp_path)
    assert not (tmp_path / scheduler.SCHEDULE_META_FILE).exists()

    monkeypatch.setattr(scheduler, "_in_container", lambda: True)
    c_status = scheduler.schedule_status(platform_override="linux", data_dir=tmp_path)
    assert c_status["in_container"] is True
    assert c_status["available"] is False


def test_cli_schedule_parser_accepts_frequency_and_weekday() -> None:
    parser = build_parser()
    args = parser.parse_args(
        ["schedule", "install", "--frequency", "every_12h", "--time", "09:15", "--weekday", "fri", "--dry-run"]
    )
    assert args.frequency == "every_12h"
    assert args.time == "09:15"
    assert args.weekday == "fri"
    assert args.dry_run is True


def test_api_update_check_and_schedule_security(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        update_check,
        "check_for_update",
        lambda *a, **kw: {
            "enabled": True,
            "current_version": "0.3.2",
            "latest_version": "0.4.0",
            "update_available": True,
            "release_url": "https://github.com/Taresu/vagaxcore/releases/tag/v0.4.0",
            "update_command": "uv run vxcore update",
            "checked_at": "2026-12-21T12:00:00+00:00",
            "cached": True,
            "source": "cache",
        },
    )
    app = create_app(tmp_path, auto_reload_templates=False, include_entry_points=False)
    client = app.test_client()

    upd = client.get("/api/update-check")
    assert upd.status_code == 200
    assert upd.get_json()["latest_version"] == "0.4.0"

    # Desktop dry-run schedule succeeds
    dry = client.post(
        "/api/schedule",
        json={"frequency": "weekdays", "run_time": "08:30", "dry_run": True},
    )
    assert dry.status_code == 200
    dry_json = dry.get_json()
    assert dry_json["ok"] is True
    assert dry_json["dry_run"] is True
    assert dry_json["installed"] is False

    # Invalid frequency returns 400 with static PT-BR error
    bad = client.post("/api/schedule", json={"frequency": "invalid", "run_time": "08:30", "dry_run": True})
    assert bad.status_code == 400
    assert "error" in bad.get_json()

    # Non-desktop / proxied requests are rejected with 403
    proxied_post = client.post(
        "/api/schedule",
        headers={"X-Forwarded-For": "100.64.0.10"},
        json={"frequency": "daily", "run_time": "08:30", "dry_run": True},
    )
    assert proxied_post.status_code == 403

    proxied_del = client.delete(
        "/api/schedule",
        headers={"X-Forwarded-For": "100.64.0.10"},
    )
    assert proxied_del.status_code == 403


def test_windows_status_survives_output_that_is_not_utf8(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Portuguese Windows answers in its console code page, while Python 3.15 reads UTF-8 by default."""
    message = "ERRO: O sistema não pode encontrar o arquivo especificado."
    script = f"import sys; sys.stderr.buffer.write({message.encode('cp850')!r}); sys.exit(1)"
    real_run = scheduler.subprocess.run
    monkeypatch.setattr(
        scheduler.subprocess, "run",
        lambda _command, **kwargs: real_run([sys.executable, "-c", script], **{"encoding": "utf-8", **kwargs}),
    )
    monkeypatch.setattr(scheduler.shutil, "which", lambda name: name)
    monkeypatch.setattr(scheduler, "_in_container", lambda: False)

    status = scheduler.schedule_status(platform_override="win32", data_dir=tmp_path)

    assert status["available"] is True
    assert status["installed"] is False
    assert "arquivo especificado" in status["output"]
    assert scheduler.remove_schedule(platform_override="win32", data_dir=tmp_path)["removed"] is True


@pytest.mark.skipif(sys.platform != "win32", reason="uses the way Python reads other programs on Windows")
@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_configurar_opens_when_windows_answers_in_portuguese(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tools = tmp_path / "tools"
    tools.mkdir()
    (tools / "answer.txt").write_bytes("ERRO: O sistema não pode encontrar o arquivo especificado.\r\n".encode("cp850"))
    (tools / "schtasks.cmd").write_bytes(b'@type "%~dp0answer.txt" 1>&2\r\n@exit /b 1\r\n')
    monkeypatch.setenv("PATH", f"{tools}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setattr(scheduler, "_in_container", lambda: False)
    tool = shutil.which("schtasks")
    assert tool is not None
    assert Path(tool).parent == tools

    # The failure being guarded against: a strict read loses the whole answer.
    if sys.flags.utf8_mode:
        assert subprocess.run([tool], capture_output=True, text=True, check=False).stderr is None

    client = create_app(tmp_path / "data", include_entry_points=False).test_client()

    assert client.get("/configurar").status_code == 200
    assert client.get("/api/schedule").get_json()["installed"] is False
