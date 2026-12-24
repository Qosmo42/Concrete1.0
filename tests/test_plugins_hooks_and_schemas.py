from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Blueprint

from vagaxcore.core import config as cfg_mod
from vagaxcore.core import plugins, schemas
from vagaxcore.core.storage import write_json
from vagaxcore.pipeline import clear_pipeline_hooks, register_pipeline_hook, run_pipeline
from vagaxcore.sources import get_sources
from vagaxcore.web.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[1]


class _FakeEntryPoint:
    def __init__(self, group: str, name: str, target) -> None:
        self.group = group
        self.name = name
        self._target = target

    def load(self):
        return self._target


def test_config_and_jobs_schemas_validate_and_default() -> None:
    cfg: dict = {}
    assert schemas.normalize_config_schema(cfg)["schema_version"] == 1
    with pytest.raises(ValueError, match="Unsupported config.yml schema_version"):
        schemas.normalize_config_schema({"schema_version": 99})
    with pytest.raises(ValueError, match="integer"):
        schemas.normalize_config_schema({"schema_version": "1"})

    envelope = schemas.wrap_jobs_envelope([{"id": "j1"}])
    assert envelope["schema_version"] == 1
    assert schemas.extract_jobs_list(envelope) == [{"id": "j1"}]
    assert schemas.extract_jobs_list([{"id": "j2"}]) == [{"id": "j2"}]
    with pytest.raises(ValueError, match="Unsupported jobs.json schema_version"):
        schemas.extract_jobs_list({"schema_version": 99, "jobs": []})


def test_entry_point_discovery_for_sources_and_packs(tmp_path: Path) -> None:
    custom_source = SimpleNamespace(fetch=lambda _cfg: [{"id": "custom_1"}])
    custom_pack_file = tmp_path / "eng-br.yml"
    custom_pack_file.write_text("name: eng-br\nkeywords:\n  civil: [autocad]\n", encoding="utf-8")

    fake_eps = [
        _FakeEntryPoint(plugins.SOURCE_ENTRY_POINT_GROUP, "custom_board", custom_source),
        _FakeEntryPoint(plugins.PACK_ENTRY_POINT_GROUP, "eng-br", lambda: custom_pack_file),
    ]

    discovered_sources = plugins.discover_sources(entry_points_fn=lambda: fake_eps)
    assert "custom_board" in discovered_sources
    assert "gupy" in get_sources(include_entry_points=False)

    packs = cfg_mod.list_packs(packs_dir=REPO_ROOT / "packs", entry_points_fn=lambda: fake_eps)
    assert "tech-br" in packs
    assert "eng-br" in packs
    loaded = cfg_mod.load_pack("eng-br", packs_dir=REPO_ROOT / "packs", entry_points_fn=lambda: fake_eps)
    assert loaded["name"] == "eng-br"


def test_pipeline_extension_hooks_run_without_forking(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    out_dir = data_dir / "output"
    out_dir.mkdir(parents=True)
    (data_dir / "config.yml").write_text(
        (REPO_ROOT / "examples" / "tech-junior" / "config.yml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    (data_dir / "candidate_profile.yml").write_text(
        (REPO_ROOT / "examples" / "tech-junior" / "candidate_profile.yml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    write_json(
        out_dir / "jobs.json",
        schemas.wrap_jobs_envelope([
            {
                "id": "hook_1",
                "source": "Gupy",
                "title": "Desenvolvedor Python Júnior",
                "company": "Empresa Exemplo",
                "location": "Remoto",
                "modality": "remoto",
                "url": "https://empresa.gupy.io/job/1",
                "description": "Python, FastAPI, PostgreSQL e Docker.",
            },
            {
                "id": "hook_2",
                "source": "Gupy",
                "title": "Desenvolvedor Python Júnior",
                "company": "Empresa Bloqueada",
                "location": "Remoto",
                "modality": "remoto",
                "url": "https://empresa.gupy.io/job/2",
                "description": "Python, FastAPI, PostgreSQL e Docker.",
            },
        ]),
    )

    events: list[str] = []

    def post_dedup(jobs, _cfg):
        events.append("post_dedup")
        return jobs

    def post_filter(jobs, _cfg, dropped):
        events.append("post_filter")
        kept = []
        for job in jobs:
            if job.get("company") == "Empresa Bloqueada":
                dropped.append({"id": job["id"], "reason": "Hook customizado"})
            else:
                kept.append(job)
        return kept

    def post_score(jobs, _cfg):
        events.append("post_score")
        for job in jobs:
            job["custom_annotation"] = "ok"
        return jobs

    clear_pipeline_hooks()
    try:
        register_pipeline_hook("post_dedup", post_dedup)
        status = run_pipeline(
            data_dir,
            rerender=True,
            open_browser=False,
            hooks={"post_filter": [post_filter], "post_score": [post_score]},
        )
    finally:
        clear_pipeline_hooks()

    assert events == ["post_dedup", "post_filter", "post_score"]
    assert status["schema_version"] == 1
    assert status["kept"] == 1
    jobs_after = schemas.extract_jobs_list(
        __import__("json").loads((out_dir / "jobs.json").read_text(encoding="utf-8"))
    )
    assert jobs_after[0]["custom_annotation"] == "ok"


def test_web_ui_extension_hooks_mount_blueprint_and_nav_tab(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    out_dir = data_dir / "output"
    out_dir.mkdir(parents=True)
    (data_dir / "config.yml").write_text(
        (REPO_ROOT / "examples" / "tech-junior" / "config.yml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    (data_dir / "candidate_profile.yml").write_text(
        (REPO_ROOT / "examples" / "tech-junior" / "candidate_profile.yml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    write_json(out_dir / "jobs.json", [])

    extra_bp = Blueprint("custom_ext", __name__)

    @extra_bp.route("/custom-panel")
    def custom_panel():
        return "Painel customizado OK"

    app = create_app(
        data_dir,
        extra_blueprints=[extra_bp],
        extra_tabs=[
            {"id": "custom", "label": "Custom", "href": "/custom-panel"},
            {"id": "evil", "label": "Evil", "href": "javascript:alert(1)"},
        ],
        include_entry_points=False,
    )
    client = app.test_client()
    assert client.get("/custom-panel").get_data(as_text=True) == "Painel customizado OK"
    home = client.get("/").get_data(as_text=True)
    assert 'href="/custom-panel"' in home
    assert "Custom" in home
    assert "javascript:alert" not in home
