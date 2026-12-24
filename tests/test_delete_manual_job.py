"""Tests for deleting manually added jobs."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from vagaxcore import pipeline
from vagaxcore.core.storage import read_json, write_json
from vagaxcore.web import server
from vagaxcore.web.server import create_app

JOB = {
    "title": "Desenvolvedor Python Júnior",
    "company": "Empresa Fictícia",
    "location": "Remoto",
    "modality": "remoto",
    "url": "https://example.com/vaga/python",
    "description": "Python, SQL e Git.",
}


@pytest.fixture
def client(tmp_path: Path) -> Any:
    client = create_app(tmp_path, include_entry_points=False).test_client()
    setup = {
        "pack": "tech-br", "display_name": "Alex Silva", "target_levels": ["junior"], "city": "São Paulo",
        "state_code": "SP", "tracks": ["backend"], "skills": ["Python", "SQL"],
    }
    assert client.post("/api/setup", json=setup).status_code == 200
    return client


def _save(client: Any, **extra: Any) -> str:
    response = client.post("/api/jobs/manual", json={**JOB, **extra})
    assert response.status_code == 201
    return response.get_json()["job"]["id"]


def _ids(path: Path) -> set[str]:
    return {job["id"] for job in read_json(path, [])}


def _collected(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Run a collection, which also stores the manual job in raw_jobs.json."""
    monkeypatch.setattr(pipeline, "collect_sources", lambda *args, **kwargs: [])
    pipeline.run_pipeline(tmp_path, open_browser=False)


def test_deleted_job_does_not_return_after_a_collection(client: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    job_id = _save(client)
    other = _save(client, title="Analista de Dados Júnior", url="https://example.com/vaga/dados")
    _collected(tmp_path, monkeypatch)
    raw = tmp_path / "output" / "raw_jobs.json"
    assert _ids(raw) == {job_id, other}

    response = client.delete(f"/api/jobs/manual/{job_id}")

    assert response.status_code == 200
    assert response.get_json() == {"deleted": job_id, "application_removed": False, "rerendered": True}
    pipeline.run_pipeline(tmp_path, rerender=True, open_browser=False)
    for path in (tmp_path / pipeline.MANUAL_JOBS_FILE, tmp_path / "output" / "jobs.json"):
        assert _ids(path) == {other}, path.name
    assert job_id not in raw.read_text(encoding="utf-8")


@pytest.mark.parametrize("remove", [False, True])
def test_application_is_removed_only_when_asked(client: Any, tmp_path: Path, remove: bool) -> None:
    job_id = _save(client, add_to_kanban=True)
    client.put("/api/applications/outra", json={"status": "applied", "title": "Outra"})

    response = client.delete(f"/api/jobs/manual/{job_id}", json={"remove_application": remove})

    assert response.get_json()["application_removed"] is remove
    assert set(client.get("/api/applications").get_json()) == ({"outra"} if remove else {"outra", job_id})
    assert _ids(tmp_path / "output" / "jobs.json") == set()


def test_only_manual_jobs_can_be_deleted(client: Any, tmp_path: Path) -> None:
    _save(client)
    client.put("/api/applications/gupy_1", json={"status": "applied", "title": "Coletada"})
    before = (tmp_path / pipeline.MANUAL_JOBS_FILE).read_bytes()

    for job_id in ("gupy_1", "manual_inexistente"):
        response = client.delete(f"/api/jobs/manual/{job_id}", json={"remove_application": True})
        assert response.status_code == 404

    assert (tmp_path / pipeline.MANUAL_JOBS_FILE).read_bytes() == before
    assert "gupy_1" in client.get("/api/applications").get_json()
    crossed = client.delete("/api/jobs/manual/gupy_1", headers={"Origin": "https://evil.example"})
    assert crossed.status_code == 403


def test_deletion_waits_for_a_running_collection(client: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    job_id = _save(client)
    answers: list[int] = []

    def running(*args: Any, **kwargs: Any) -> dict[str, Any]:
        answers.append(client.application.test_client().delete(f"/api/jobs/manual/{job_id}").status_code)
        return {"kept": 0, "recommended": 0, "dropped": 0}

    class InlineThread:
        def __init__(self, target: Any, **kwargs: Any) -> None:
            self.start = target

    monkeypatch.setattr(server, "run_pipeline", running)
    monkeypatch.setattr(server.threading, "Thread", InlineThread)
    client.post("/api/run", json={})
    assert answers == [409]
    assert _ids(tmp_path / pipeline.MANUAL_JOBS_FILE) == {job_id}


def test_deletion_is_kept_when_the_list_cannot_be_updated(client: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    job_id = _save(client)

    def broken(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError("disco cheio")

    monkeypatch.setattr(server, "run_pipeline", broken)
    assert client.delete(f"/api/jobs/manual/{job_id}").get_json()["rerendered"] is False
    assert _ids(tmp_path / pipeline.MANUAL_JOBS_FILE) == set()


def test_saving_again_updates_a_job_that_was_already_collected(client: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    job_id = _save(client)
    _collected(tmp_path, monkeypatch)
    assert _save(client, description="Python, SQL e Kubernetes.") == job_id
    assert "Kubernetes" in read_json(tmp_path / "output" / "job_details.json", {})[job_id]


def test_only_manual_jobs_show_the_delete_button(client: Any, tmp_path: Path) -> None:
    job_id = _save(client)
    jobs_path = tmp_path / "output" / "jobs.json"
    jobs = read_json(jobs_path, [])
    write_json(jobs_path, [*jobs, {**jobs[0], "id": "gupy_1", "source": "Gupy"}])
    html = client.get("/vagas").get_data(as_text=True)
    assert html.count("data-delete-job=") == 1
    assert f'data-delete-job="{job_id}"' in html
