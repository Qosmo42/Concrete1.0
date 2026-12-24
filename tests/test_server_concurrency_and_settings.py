from __future__ import annotations

import hashlib
import json
import os
import socket
import sys
import threading
from pathlib import Path

import pytest
import yaml

from vagaxcore.core import _finish_update, updater
from vagaxcore.onboarding import wizard
from vagaxcore.web import server

SETUP = {
    "pack": "tech-br", "display_name": "Alex Silva", "level": "junior", "target_levels": ["junior"],
    "city": "Curitiba", "state_code": "PR", "tracks": ["backend"], "skills": ["Python"],
}


@pytest.fixture
def client(tmp_path: Path):
    client = server.create_app(tmp_path, include_entry_points=False).test_client()
    assert client.post("/api/setup", json=SETUP).status_code == 200
    return client


def _config(tmp_path: Path) -> dict:
    return yaml.safe_load((tmp_path / "config.yml").read_text(encoding="utf-8"))


def test_saving_the_form_keeps_settings_written_by_hand(client, tmp_path: Path) -> None:
    config = _config(tmp_path)
    config["check_updates"] = False
    config["search"].update(max_days=3, max_detail_fetch=7, group_multicity=False, exclude_senior=True)
    config["search"]["location_priority"]["scores"]["remote"] = 12
    config["sources"]["linkedin_public"].update(max_pages=5, time_budget_minutes=4, locations=["Curitiba, PR", "Pinhais, PR"])
    (tmp_path / "config.yml").write_text(yaml.safe_dump(config, allow_unicode=True), encoding="utf-8")

    changed = {**SETUP, "preferred_modalities": ["remoto"], "enabled_sources": ["gupy"]}
    assert client.post("/api/setup", json=changed).status_code == 200
    saved = _config(tmp_path)
    assert saved["check_updates"] is False
    assert {k: saved["search"][k] for k in ("max_days", "max_detail_fetch", "group_multicity", "exclude_senior")} == {
        "max_days": 3, "max_detail_fetch": 7, "group_multicity": False, "exclude_senior": True,
    }
    assert saved["search"]["location_priority"]["scores"]["remote"] == 12
    linkedin = saved["sources"]["linkedin_public"]
    assert (linkedin["max_pages"], linkedin["time_budget_minutes"], len(linkedin["locations"])) == (5, 4, 2)
    # The form still decides what it shows.
    assert saved["search"]["preferred_modalities"] == ["remoto"]
    assert (saved["sources"]["gupy"]["enabled"], linkedin["enabled"]) == (True, False)

    assert client.post("/api/setup", json={**SETUP, "city": "Londrina"}).status_code == 200
    saved = _config(tmp_path)
    assert saved["sources"]["linkedin_public"]["locations"] == ["Londrina, PR"]
    assert saved["search"]["location_priority"]["region_cities"] == ["londrina"]


def test_suggested_values_follow_a_change_to_internships(client, tmp_path: Path) -> None:
    assert _config(tmp_path)["search"]["min_score"] == 35
    internship = {**SETUP, "level": "estagio", "target_levels": ["internship"]}
    assert client.post("/api/setup", json=internship).status_code == 200
    saved = _config(tmp_path)
    assert saved["search"]["min_score"] == 30
    assert saved["sources"]["linkedin_public"]["posted_within_days"] == 14
    assert client.post("/api/setup", json=SETUP).status_code == 200
    saved = _config(tmp_path)
    assert (saved["search"]["min_score"], saved["search"]["exclude_senior"]) == (35, False)


def test_damaged_sections_do_not_break_saving() -> None:
    config, _ = wizard.build_initial_files(
        pack_name="tech-br", pack=server.load_pack("tech-br"), display_name="A", level="junior", city="Curitiba", state_code="PR"
    )
    wizard.keep_manual_settings(config, {"search": None, "sources": ["x"], "profile": 3, "extra": 1})
    assert config["extra"] == 1


def test_too_many_skills_are_refused_instead_of_cut(client) -> None:
    answer = client.post("/api/setup", json={**SETUP, "skills": [f"Skill {n}" for n in range(server.MAX_SKILLS + 1)]})
    assert answer.status_code == 400
    assert "limite" in answer.get_json()["error"]


@pytest.mark.parametrize("payload", [[1], "x", 3])
@pytest.mark.parametrize(
    ("method", "path"),
    [("PUT", "/api/applications/a"), ("PUT", "/api/notes/a"), ("PUT", "/api/dates/a"), ("PUT", "/api/modalities/a"),
     ("POST", "/api/feedback"), ("POST", "/api/jobs/manual"), ("POST", "/api/setup")],
)
def test_json_that_is_not_an_object_is_not_a_server_error(client, method: str, path: str, payload: object) -> None:
    assert client.open(path, method=method, json=payload).status_code < 500


def test_page_policy_and_requests_from_other_local_sites(client) -> None:
    policy = client.get("/health").headers["Content-Security-Policy"]
    assert "object-src 'none'" in policy and "base-uri 'self'" in policy
    assert client.post("/api/feedback", json={}, headers={"Sec-Fetch-Site": "same-site"}).status_code == 403
    assert client.post("/api/feedback", json={}, headers={"Sec-Fetch-Site": "same-origin"}).status_code == 400


def test_a_collection_and_an_update_never_start_together(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    monkeypatch.setattr(server, "run_pipeline", lambda *_a, **_k: release.wait(10) and {"kept": 0})
    monkeypatch.setattr(updater, "prepare_update", lambda *_a, **_k: release.wait(10) and {})
    monkeypatch.setattr(updater, "hand_over", lambda *_a, **_k: None)
    monkeypatch.setattr(updater, "detect_install", lambda *_a, **_k: updater.Install("package"))
    (tmp_path / "config.yml").write_text("pack: tech-br\n", encoding="utf-8")
    try:
        for _ in range(15):
            app = server.create_app(tmp_path, include_entry_points=False, restart_args=["serve"])
            barrier = threading.Barrier(2)
            codes: list[int] = []

            def call(path: str, app=app, barrier=barrier, codes=codes) -> None:
                client = app.test_client()
                barrier.wait()
                codes.append(client.post(path).status_code)

            threads = [threading.Thread(target=call, args=(path,)) for path in ("/api/run", "/api/update")]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            assert sum(code == 202 for code in codes) == 1, codes
    finally:
        release.set()


def test_recalculation_waits_for_the_collection_and_runs_once(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[bool] = []
    monkeypatch.setattr(server, "run_pipeline", lambda *_a, rerender=False, **_k: calls.append(rerender))
    (tmp_path / "config.yml").write_text("a: 1\n", encoding="utf-8")
    (tmp_path / "output").mkdir()
    (tmp_path / "output" / "raw_jobs.json").write_text("[]", encoding="utf-8")
    recalculation = server._Recalculation(tmp_path)
    with recalculation.collection():
        assert recalculation.run() is False
        assert recalculation.run() is False
        assert calls == []
    assert calls == [True]
    # Saving the form already recalculated: the file watcher has nothing left to do.
    (tmp_path / "config.yml").write_text("a: 22\n", encoding="utf-8")
    os.utime(tmp_path / "config.yml", (1_700_000_000, 1_700_000_000))
    assert recalculation.run() is True
    assert recalculation.run(only_if_changed=True) is False
    os.utime(tmp_path / "config.yml", (1_800_000_000, 1_800_000_000))
    assert recalculation.run(only_if_changed=True) is True
    assert len(calls) == 3


def test_saving_before_the_first_collection_does_not_look_like_a_collection(tmp_path: Path) -> None:
    client = server.create_app(tmp_path).test_client()
    recalculation = server._Recalculation(tmp_path)
    saved = client.post("/api/setup", json={"pack": "tech-br", "area": "programming", "skills": ["Python"]})
    assert saved.status_code == 200
    assert recalculation.run(only_if_changed=True) is False
    assert not (tmp_path / "output" / "search_status.json").exists()
    assert "aguardando coleta" in client.get("/vagas").get_data(as_text=True)
    # A change made during the first collection still waits for its end.
    with recalculation.collection():
        os.utime(tmp_path / "config.yml", (1_800_000_000, 1_800_000_000))
        assert recalculation.run(only_if_changed=True) is False
        assert recalculation._pending is True
    assert (tmp_path / "output" / "search_status.json").exists()


def test_empty_jobs_page_starts_a_collection_only_on_this_computer(tmp_path: Path) -> None:
    client = server.create_app(tmp_path).test_client()
    client.post("/api/setup", json={"pack": "tech-br", "area": "programming", "skills": ["Python"]})
    local = client.get("/vagas").get_data(as_text=True)
    assert 'id="btn-run-empty"' in local
    assert 'id="run-status-msg"' in local
    assert "/static/collect.js" in local
    assert "/static/collect.js" in client.get("/configurar").get_data(as_text=True)
    remote = client.get("/vagas", headers={"X-Forwarded-For": "100.64.0.5"}).get_data(as_text=True)
    assert 'id="btn-run-empty"' not in remote


def test_browser_opens_on_the_real_port_only_when_ready(monkeypatch: pytest.MonkeyPatch) -> None:
    opened: list[str] = []
    monkeypatch.setattr(server.webbrowser, "open", opened.append)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server._open_browser_when_ready("127.0.0.1", port, timeout=0.5)
        assert opened == []
        listener.listen()
        server._open_browser_when_ready("0.0.0.0", port, timeout=5)  # noqa: S104
    assert opened == [f"http://127.0.0.1:{port}"]


def _package_release(version: str, payload: bytes) -> dict:
    name = f"vagaxcore-{version}-py3-none-any.whl"
    return {"version": version, "assets": {name: {"url": name, "sha256": hashlib.sha256(payload).hexdigest()}}}


def test_package_update_keeps_the_previous_version_at_hand(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(updater, "__version__", "0.6.2")
    monkeypatch.setattr(updater, "fetch_release", lambda version=None: _package_release(version or "0.7.0", b"wheel"))
    job = updater.prepare_update(tmp_path, install=updater.Install("package"), download=lambda _url: b"wheel")
    assert job["commands"][0][-1].endswith("vagaxcore-0.7.0-py3-none-any.whl")
    assert Path(job["undo"][0][-1]).read_bytes() == b"wheel"
    assert job["undo"][0][-1].endswith("vagaxcore-0.6.2-py3-none-any.whl")


@pytest.mark.parametrize("version", ["0.6.2", "0.6.1", "0.5.9"])
def test_the_same_or_an_older_version_is_not_installed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, version: str) -> None:
    monkeypatch.setattr(updater, "__version__", "0.6.2")
    with pytest.raises(updater.UpdateError, match="mais recente"):
        updater.prepare_update(
            tmp_path, install=updater.Install("package"), release=_package_release(version, b""), download=lambda _u: b""
        )
    assert not (tmp_path / ".update").exists()


def test_restored_files_are_reported_when_dependencies_fail(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, staged = tmp_path / "app", tmp_path / "new" / "vagaxcore"
    for folder, text in ((root, "old"), (staged, "new")):
        folder.mkdir(parents=True)
        (folder / "a.txt").write_text(text, encoding="utf-8")
    fail = [[sys.executable, "-c", "raise SystemExit(1)"]]
    job = {
        "kind": "zip", "version": "2", "previous_version": "1", "root": str(root), "cwd": str(root), "staged": str(staged),
        "previous": str(tmp_path / "previous"), "commands": fail, "undo": fail, "check": [], "result": str(tmp_path / "r.json"),
    }
    (tmp_path / "job.json").write_text(json.dumps(job), encoding="utf-8")
    assert _finish_update.main([str(tmp_path / "job.json")]) == 1
    result = json.loads((tmp_path / "r.json").read_text(encoding="utf-8"))
    assert (result["restored"], result["files_restored"]) == (False, True)
    assert (root / "a.txt").read_text(encoding="utf-8") == "old"
    assert "Os arquivos da v1 voltaram" in capsys.readouterr().out
