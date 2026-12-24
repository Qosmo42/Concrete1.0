"""One update notice per moment, and the update actions in the CLI and the local server."""
from __future__ import annotations

import json
import os
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from vagaxcore import cli
from vagaxcore.core import platform_utils, update_check, updater
from vagaxcore.web import server as server_mod


@pytest.fixture(autouse=True)
def _no_real_notifications(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "notify", lambda *_a: True)


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    cache = tmp_path / "cache"
    cache.mkdir()
    (tmp_path / "config.yml").write_text("pack: tech-br\n", encoding="utf-8")
    checked = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    (cache / "update_check.json").write_text(
        json.dumps({"latest_version": "9.9.9", "release_url": "", "checked_at": checked}), encoding="utf-8"
    )
    return tmp_path


def _run(monkeypatch: pytest.MonkeyPatch, data: Path, *extra: str) -> None:
    status = {"mode": "full", "kept": 0, "recommended": 0, "dropped": 0}
    monkeypatch.setattr(cli, "run_pipeline", lambda *_a, **_k: status)
    assert cli.main(["run", "--no-open", "--data-dir", str(data), *extra]) == 0


def test_terminal_notice_appears_once_a_day(data_dir: Path, monkeypatch, capsys) -> None:
    monkeypatch.setenv("INVOCATION_ID", "abc")  # Terminals opened by systemd inherit it.
    _run(monkeypatch, data_dir)
    assert "9.9.9" in capsys.readouterr().out
    _run(monkeypatch, data_dir)
    assert "9.9.9" not in capsys.readouterr().out


def test_serve_leaves_the_notice_to_the_page(data_dir: Path, monkeypatch, capsys) -> None:
    monkeypatch.setattr(cli, "run_server", lambda *_a, **_k: None)
    assert cli.main(["serve", "--data-dir", str(data_dir)]) == 0
    assert "9.9.9" not in capsys.readouterr().out


def test_scheduled_run_notifies_the_desktop_once_per_version(data_dir: Path, monkeypatch, capsys) -> None:
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(cli, "notify", lambda title, body: sent.append((title, body)) or True)
    _run(monkeypatch, data_dir, "--scheduled")
    _run(monkeypatch, data_dir, "--scheduled")
    assert len(sent) == 1
    assert "9.9.9" in sent[0][0]
    assert "9.9.9" not in capsys.readouterr().out


def test_schedules_from_older_versions_are_recognized_by_the_systemd_journal(tmp_path: Path, monkeypatch) -> None:
    with (tmp_path / "log").open("w", encoding="utf-8") as log:
        monkeypatch.setattr(cli.sys, "stdout", log)
        info = os.fstat(log.fileno())
        monkeypatch.setenv("JOURNAL_STREAM", f"{info.st_dev}:{info.st_ino}")
        assert cli._writes_to_journal() is True
        monkeypatch.setenv("JOURNAL_STREAM", "1:1")
        assert cli._writes_to_journal() is False


def test_update_check_command_reports_without_changing_anything(data_dir: Path, monkeypatch, capsys) -> None:
    monkeypatch.setattr(updater, "prepare_update", lambda *_a, **_k: pytest.fail("não deve atualizar"))
    monkeypatch.setattr(update_check, "_default_fetcher", lambda: {"tag_name": "v9.9.9"})
    assert cli.main(["update", "--check", "--data-dir", str(data_dir)]) == 0
    assert "9.9.9" in capsys.readouterr().out


def test_update_command_prepares_and_hands_over(data_dir: Path, monkeypatch) -> None:
    done: list[dict] = []
    monkeypatch.setattr(update_check, "_default_fetcher", lambda: {"tag_name": "v9.9.9"})
    monkeypatch.setattr(updater, "prepare_update", lambda *_a, **_k: {"version": "9.9.9"})
    monkeypatch.setattr(updater, "hand_over", lambda job, restart=None: done.append(job))
    assert cli.main(["update", "--yes", "--data-dir", str(data_dir)]) == 0
    assert done == [{"version": "9.9.9"}]


def test_opt_out_still_allows_an_explicit_check(data_dir: Path, monkeypatch, capsys) -> None:
    monkeypatch.setenv("VAGAXCORE_NO_UPDATE_CHECK", "1")
    monkeypatch.setattr(update_check, "_default_fetcher", lambda: {"tag_name": "v9.9.9"})
    assert cli.main(["update", "--check", "--data-dir", str(data_dir)]) == 0
    assert "9.9.9" in capsys.readouterr().out


def _client(data: Path, restart: list[str] | None = None):
    return server_mod.create_app(data, include_entry_points=False, restart_args=restart).test_client()


def test_page_banner_only_on_hoje_and_badge_elsewhere(data_dir: Path) -> None:
    client = _client(data_dir)
    pages = {path: client.get(path).get_data(as_text=True) for path in ("/", "/vagas", "/candidaturas", "/mercado", "/configurar")}
    assert [path for path, html in pages.items() if 'id="update-banner"' in html] == ["/"]
    assert all('id="update-badge"' in html and "/static/update.js" in html for html in pages.values())
    assert 'id="atualizacoes"' in pages["/configurar"]


def test_update_api_is_desktop_only_and_reports_the_install(data_dir: Path) -> None:
    client = _client(data_dir, ["python"])
    assert client.get("/api/update-check").get_json()["can_update"] is True
    outside = {"X-Forwarded-For": "192.168.0.9"}
    assert client.post("/api/update", headers=outside).status_code == 403
    assert client.post("/api/update", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403


def test_docker_shows_the_command_instead_of_the_button(data_dir: Path, monkeypatch) -> None:
    monkeypatch.setattr(updater, "detect_install", lambda *_a, **_k: updater.Install("docker"))
    info = _client(data_dir, ["python"]).get("/api/update-check").get_json()
    assert info["can_update"] is False
    assert "docker compose" in info["update_command"]


def test_update_api_reports_expected_errors_and_success(data_dir: Path, monkeypatch) -> None:
    client = _client(data_dir, ["python", "serve"])
    handed: list[tuple] = []
    monkeypatch.setattr(server_mod, "RESTART_DELAY", 0)
    monkeypatch.setattr(updater, "hand_over", lambda job, restart=None: handed.append((job, restart)))

    def refuse(*_a, **_k):
        raise updater.UpdateError("Sem espaço.")

    def wait() -> dict:
        for _ in range(100):
            state = client.get("/api/update/status").get_json()
            if state["state"] not in ("preparing",):
                return state
            time.sleep(0.02)
        return {}

    monkeypatch.setattr(updater, "prepare_update", refuse)
    assert client.post("/api/update").status_code == 202
    assert (wait()["state"], wait()["error"]) == ("error", "Sem espaço.")

    monkeypatch.setattr(updater, "prepare_update", lambda *_a, **_k: {"version": "9.9.9"})
    assert client.post("/api/update").status_code == 202
    assert wait()["state"] == "restarting"
    time.sleep(0.1)
    assert handed == [({"version": "9.9.9"}, ["python", "serve"])]


@pytest.mark.parametrize(("platform", "binary"), [("linux", "notify-send"), ("darwin", "osascript"), ("win32", "powershell")])
def test_desktop_notification_on_each_system(platform: str, binary: str, monkeypatch) -> None:
    calls: list[tuple[list[str], dict]] = []
    monkeypatch.setattr(platform_utils.sys, "platform", platform)
    monkeypatch.setattr(platform_utils.shutil, "which", lambda name: f"/bin/{name}")
    monkeypatch.setattr(platform_utils.subprocess, "run", lambda cmd, **kw: calls.append((cmd, kw)))
    assert platform_utils.notify("Título", 'texto "com aspas"; $(x)') is True
    command, options = calls[0]
    assert command[0].endswith(binary)
    # The text travels as an argument or variable, never inside a script.
    scripts = [part for part in command if "display notification" in part or "ToastNotification" in part]
    assert all("$(x)" not in script for script in scripts)
    assert 'texto "com aspas"; $(x)' in [*command, *(options.get("env") or {}).values()]
