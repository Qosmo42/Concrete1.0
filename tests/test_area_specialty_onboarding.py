"""Area-wide collection and specialty preference through public onboarding APIs."""
from __future__ import annotations

from pathlib import Path

import pytest

from vagaxcore.core.areas import areas_for_pack, infer_selection
from vagaxcore.core.config import load_config, load_pack, validate_config
from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.onboarding.wizard import run_init
from vagaxcore.pipeline import filter_jobs, score_all
from vagaxcore.sources import gupy
from vagaxcore.web.server import create_app


def setup_client(tmp_path: Path):
    return create_app(tmp_path, include_entry_points=False).test_client()


def save_scope(client, *, pack="design-br", area="design", specialty="ux_ui", **extra):
    return client.post("/api/setup", json={
        "pack": pack, "area": area, "specialty": specialty,
        "display_name": "Example Candidate", "target_levels": ["junior"],
        "skills": ["Figma"], "preferred_modalities": [], "preferred_contracts": [],
        **extra,
    })


def test_design_specialty_changes_ranking_without_excluding_siblings(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client).status_code == 200
    cfg = load_config(tmp_path)
    cfg["search"]["min_score"] = 99
    jobs = [
        {"id": "ux", "title": "UX/UI Designer Júnior"},
        {"id": "graphic", "title": "Designer Gráfico Júnior"},
        {"id": "brand", "title": "Brand Designer Júnior"},
        {"id": "motion", "title": "Motion Designer Júnior"},
        {"id": "social", "title": "Social Media Designer Júnior"},
        {"id": "research", "title": "UX Researcher Júnior"},
        {"id": "backend", "title": "Desenvolvedor Backend Júnior"},
        {"id": "nails", "title": "Nail Designer"},
    ]
    # Equal requirements isolate the specialty's contribution to Fit.
    jobs = [{**job, "description": "Trabalho com Figma.", "location": "Remoto"} for job in jobs]
    jobs[-2]["description"] = "Java, Spring Boot, design patterns e domain-driven design."
    dropped = []
    scored = score_all(filter_jobs(jobs, cfg, dropped=dropped), cfg, dropped=dropped)
    by_id = {job["id"]: job for job in scored}
    assert set(by_id) == {"ux", "graphic", "brand", "motion", "social", "research"}
    assert by_id["ux"]["role"] == 20
    # Research is a separate preference, even though its title also says UX.
    assert by_id["graphic"]["role"] == 10
    assert by_id["motion"]["role"] == 10
    assert by_id["research"]["role"] == 10
    assert by_id["ux"]["score"] == by_id["graphic"]["score"] + 10
    assert "continua" in by_id["graphic"]["role_detail"].lower()
    assert {job["id"] for job in dropped} == {"backend", "nails"}
    assert cfg["candidate"]["skills"] == ["Figma"]


def test_all_sources_search_the_area_independently_of_preferred_specialty(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client).status_code == 200
    ux_cfg = load_config(tmp_path)
    assert save_scope(client, specialty="motion_3d").status_code == 200
    motion_cfg = load_config(tmp_path)
    for source in ("gupy", "solides", "catho", "linkedin_public", "trampos", "indeed"):
        ux_queries = queries_for_source(ux_cfg, source)
        assert ux_queries == queries_for_source(motion_cfg, source)
        assert {"designer", "product designer", "motion designer", "ux researcher"}.issubset(ux_queries)
        assert "backend" not in ux_queries

    calls = []

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"data": []}

    def get(_url, **kwargs):
        calls.append(kwargs["params"]["jobName"])
        return Response()

    gupy.fetch(motion_cfg, get=get, sleep=lambda _: None)
    assert {"designer", "product designer", "motion designer", "ux researcher"}.issubset(calls)


def test_no_specialty_prioritizes_all_design_and_never_invents_skills(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client, specialty="", skills=[]).status_code == 200
    cfg = load_config(tmp_path)
    assert cfg["candidate"]["skills"] == []
    scored = score_all(filter_jobs([
        {"id": "1", "title": "Motion Designer Júnior", "description": "After Effects"},
        {"id": "2", "title": "UX Designer Júnior", "description": "Figma"},
    ], cfg), cfg)
    assert len(scored) == 2
    assert {job["role"] for job in scored} == {20}


def test_specialty_does_not_bypass_contract_modality_or_user_exclusions(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client, preferred_modalities=["remoto"], extra_exclusions=["motion"]).status_code == 200
    cfg = load_config(tmp_path)
    jobs = [
        {"id": "1", "title": "Designer Gráfico Júnior", "modality": "presencial"},
        {"id": "2", "title": "Motion Designer Júnior", "modality": "remoto"},
        {"id": "3", "title": "Designer Gráfico Júnior", "modality": "remoto"},
    ]
    assert [job["id"] for job in filter_jobs(jobs, cfg)] == ["3"]


@pytest.mark.parametrize("area,specialty", [("programming", "ux_ui"), ("design", "backend"), ("", "ux_ui")])
def test_invalid_cross_area_selections_write_nothing(tmp_path: Path, area: str, specialty: str) -> None:
    response = save_scope(setup_client(tmp_path), area=area, specialty=specialty)
    assert response.status_code == 400
    assert response.get_json()["error"] == "Escolha uma área e, se quiser, uma especialidade que faça parte dela."
    assert not (tmp_path / "config.yml").exists()


@pytest.mark.parametrize("area", ["data_ai", "cloud_infra", "programming", "qa", "security"])
def test_technology_area_queries_are_nonempty_and_include_all_specialties(tmp_path: Path, area: str) -> None:
    client = setup_client(tmp_path)
    pack = load_pack("tech-br")
    definition = next(item for item in areas_for_pack(pack) if item["key"] == area)
    first = definition["specialties"][0]["key"]
    assert save_scope(client, pack="tech-br", area=area, specialty=first).status_code == 200
    cfg = load_config(tmp_path)
    for source in ("gupy", "solides", "linkedin_public"):
        assert queries_for_source(cfg, source)
    page = client.get("/configurar").get_data(as_text=True)
    assert f'value="tech-br:{area}" selected' in page
    assert f'value="{first}" selected' in page


def test_cli_area_survives_reload_and_internship_queries_stay_in_design(tmp_path: Path) -> None:
    run_init(tmp_path, pack_name="design-br", area="design", specialty="ux_ui",
             level="estagio", non_interactive=True)
    cfg = load_config(tmp_path)
    assert cfg["profile"]["selected_area"] == "design"
    assert cfg["profile"]["selected_specialty"] == "ux_ui"
    queries = queries_for_source(cfg, "solides")
    assert "estágio motion designer" in queries
    assert "estágio ux researcher" in queries
    assert all(query.startswith("estágio ") for query in queries)


def test_legacy_multiarea_selection_is_not_silently_narrowed(tmp_path: Path) -> None:
    pack = load_pack("tech-br")
    assert infer_selection(pack, ["security", "backend"]) == ("", "")
    client = setup_client(tmp_path)
    response = client.post("/api/setup", json={
        "pack": "tech-br", "tracks": ["security", "backend"], "skills": ["Python"],
    })
    assert response.status_code == 200
    assert load_config(tmp_path)["profile"]["selected_tracks"] == ["security", "backend"]
    page = client.get("/configurar").get_data(as_text=True)
    assert "Manter áreas da configuração anterior" in page
    assert 'id="s-area"' in page and 'id="s-specialty"' in page


def test_invalid_saved_specialty_is_reported_by_config_validation(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client).status_code == 200
    cfg = load_config(tmp_path)
    cfg["profile"]["selected_specialty"] = "backend"
    assert any("selected_specialty" in error for error in validate_config(cfg))


@pytest.mark.parametrize("pack,area,title,description,kept", [
    ("tech-br", "programming", "Programador PHP", "Laravel e MySQL", True),
    ("tech-br", "programming", "Dev Java Pleno", "Spring", True),
    ("tech-br", "programming", "Engenheiro(a) de Software", "Go", True),
    ("tech-br", "programming", "Analista de Sistemas Jr", "C# e SQL Server", True),
    ("tech-br", "programming", "Analista Contábil", "Conciliação no SAP", False),
    ("tech-br", "security", "Desenvolvedor Java", "Integração com IAM, SOC e SIEM", False),
    ("tech-br", "security", "Analista de Segurança do Trabalho", "Normas e EPIs", False),
    ("design-br", "design", "Desenvolvedor Frontend Júnior", "Telas do Figma, UX e UI", False),
    ("design-br", "design", "Analista de Produto", "Noções de UX/UI", False),
    ("design-br", "design", "Analista de Marketing", "Photoshop e social media", True),
    ("design-br", "design", "Diretora de Arte", "Campanhas", True),
    ("design-br", "design", "Diretor(a) de Arte", "Campanhas", True),
    ("design-br", "design", "Diretor de Design", "Campanhas", False),
])
def test_title_decides_the_area_and_one_incidental_mention_is_not_enough(
    tmp_path: Path, pack: str, area: str, title: str, description: str, kept: bool,
) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client, pack=pack, area=area, specialty="").status_code == 200
    jobs = [{"id": "1", "title": title, "description": description}]
    assert bool(filter_jobs(jobs, load_config(tmp_path))) is kept


def test_description_only_match_scores_low_and_respects_min_score(tmp_path: Path) -> None:
    client = setup_client(tmp_path)
    assert save_scope(client, specialty="", skills=["Photoshop"]).status_code == 200
    cfg = load_config(tmp_path)
    cfg["search"]["min_score"] = 0
    jobs = [
        {"id": "body", "title": "Analista de Marketing", "description": "Photoshop e social media"},
        {"id": "title", "title": "Designer Gráfico", "description": "Photoshop e social media"},
    ]
    by_id = {job["id"]: job for job in score_all(jobs, cfg)}
    assert (by_id["body"]["role"], by_id["title"]["role"]) == (5, 20)
    cfg["search"]["min_score"] = 99
    assert [job["id"] for job in score_all(jobs, cfg)] == ["title"]


def test_specialty_is_presented_as_interest_not_mastery(tmp_path: Path) -> None:
    page = setup_client(tmp_path).get("/configurar").get_data(as_text=True)
    assert "Não precisa ter experiência nem dominar o assunto" in page
