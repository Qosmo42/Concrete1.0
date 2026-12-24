"""Literal skill evidence in the design-br pack and visible errors from the local collection."""
from __future__ import annotations

import time
from pathlib import Path

import pytest

from vagaxcore import pipeline
from vagaxcore.core.config import load_config, load_pack
from vagaxcore.onboarding.cv_parser import match_cv_against_pack
from vagaxcore.web import server as server_mod

REPO_ROOT = Path(__file__).resolve().parents[1]


def _cv_skills(text: str) -> set[str]:
    return set(match_cv_against_pack(text, load_pack("design-br", packs_dir=REPO_ROOT / "packs"))["skills"])


def _score(skills: list[str], description: str, tracks: list[str]) -> dict:
    cfg = load_config(REPO_ROOT / "examples" / "design-ux-ui", packs_dir=REPO_ROOT / "packs")
    cfg["candidate"]["skills"] = skills
    cfg["profile"] = {**(cfg.get("profile") or {}), "selected_tracks": tracks}
    job = {"id": "d1", "title": "UX/UI Designer Júnior", "description": description, "location": "Remoto"}
    return pipeline.score_all([job], cfg)[0]


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("Hotjar", {"hotjar"}),
        ("Maze e Dovetail", {"maze", "dovetail"}),
        ("HTML e CSS", {"html", "css"}),
        ("WordPress e Elementor", {"wordpress", "elementor"}),
        ("Webflow", {"webflow"}),
        ("Google Slides", {"google slides"}),
        ("Copywriting", {"copywriting"}),
        ("Wireframes", {"wireframe"}),
        ("Blender", {"blender"}),
        ("Adobe Illustrator e Adobe Photoshop", {"illustrator", "photoshop"}),
        ("Prototipação e protótipos no Figma", {"prototipagem", "figma"}),
        ("Acessibilidade digital com WCAG", {"acessibilidade", "wcag"}),
        ("Automação com IA e AI", set()),
        ("AI aplicada, com Photoshop", {"photoshop"}),
    ],
)
def test_resume_import_records_the_design_tool_written(written: str, expected: set[str]) -> None:
    assert _cv_skills(f"Experiência com {written}.") == expected


def test_design_tool_covers_its_umbrella_but_not_a_sibling() -> None:
    job = _score(["blender"], "Exigimos 3D e Cinema 4D.", ["motion_3d"])
    assert job["covered_terms"] == ["3d"]
    assert job["gaps"] == ["cinema 4d"]


def test_requested_research_tool_is_a_gap_when_only_another_is_known() -> None:
    job = _score(["miro"], "Pesquisa com Hotjar e Miro.", ["ux_research"])
    assert job["covered_terms"] == ["miro"]
    assert job["gaps"] == ["hotjar"]


def test_failed_collection_reports_the_reason_in_the_terminal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "config.yml").write_text("pack: design-br\n", encoding="utf-8")

    def failing_pipeline(*_args: object, **_kwargs: object) -> dict:
        raise RuntimeError("fonte indisponível")

    monkeypatch.setattr(server_mod, "run_pipeline", failing_pipeline)
    client = server_mod.create_app(tmp_path, include_entry_points=False).test_client()
    assert client.post("/api/run").status_code == 202
    status: dict = {"running": True}
    for _ in range(100):
        status = client.get("/api/run/status").get_json()
        if not status["running"]:
            break
        time.sleep(0.02)
    assert status["ok"] is False
    assert "fonte indisponível" not in status["error"]
    assert "RuntimeError: fonte indisponível" in capsys.readouterr().err
