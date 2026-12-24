"""Pages opened by ``vxcore run`` are loaded from disk, without the local server."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from vagaxcore.core.storage import write_json
from vagaxcore.pipeline import run_pipeline

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def output_dir(tmp_path: Path) -> Path:
    data_dir = tmp_path / "data"
    (data_dir / "output").mkdir(parents=True)
    for name in ("config.yml", "candidate_profile.yml"):
        source = REPO_ROOT / "examples" / "tech-junior" / name
        (data_dir / name).write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
    write_json(
        data_dir / "output" / "jobs.json",
        [{
            "id": "1",
            "source": "Gupy",
            "title": "Desenvolvedor Backend Júnior",
            "description": "Python e Docker",
            "location": "São Paulo, SP",
            "url": "https://example.gupy.io/job/1",
        }],
    )
    run_pipeline(data_dir, rerender=True, open_browser=False)
    return data_dir / "output"


@pytest.mark.parametrize("page", ["hoje.html", "vagas.html", "mercado.html"])
def test_snapshot_has_no_root_relative_references(output_dir: Path, page: str) -> None:
    html = (output_dir / page).read_text(encoding="utf-8")
    assert re.findall(r'(?:href|src)="(/[^"]*)"', html) == []


def test_snapshot_embeds_styles_and_scripts(output_dir: Path) -> None:
    html = (output_dir / "hoje.html").read_text(encoding="utf-8")
    assert ".tabbar" in html
    assert "toggleVagaXcoreTheme = function" in html


def test_snapshot_links_between_generated_pages(output_dir: Path) -> None:
    html = (output_dir / "hoje.html").read_text(encoding="utf-8")
    assert 'href="vagas.html"' in html
    assert 'href="vagas.html#job-1"' in html
    assert 'href="http://127.0.0.1:7433/candidaturas"' in html
