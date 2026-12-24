from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from vagaxcore.core import areas
from vagaxcore.scoring import fit_engine

PACKS = Path(__file__).resolve().parents[1] / "packs"
AREAS = {
    area["key"]: area
    for name in ("tech-br", "design-br")
    for area in yaml.safe_load((PACKS / f"{name}.yml").read_text(encoding="utf-8"))["areas"]
}


@pytest.mark.parametrize(
    ("area", "title", "description", "expected"),
    [
        ("qa", "Analista de Testes Automatizados", "Execução de testes manuais.", {"automation"}),
        ("qa", "QA - Testes Automatizados", "", {"automation"}),
        ("qa", "QA Automação Pleno", "", {"automation"}),
        ("qa", "Empresa | QA (Automação)", "", {"automation"}),
        ("qa", "Analista de QA", "", {"general"}),
        ("qa", "QA Júnior", "Casos de teste e Jira.", {"general"}),
        ("qa", "QA Engineer", "", {"general"}),
        ("qa", "Analista de Testes Jr", "", {"general"}),
        ("qa", "Analista de Qualidade de Software", "", {"general"}),
        ("qa", "Analista de QA", "Automação de testes com Cypress.", {"general", "automation"}),
        ("qa", "Analista de QA", "Experiência com Playwright ou Selenium.", {"general", "automation"}),
        ("qa", "QA Manual e Automação de Testes", "", {"general", "automation"}),
        ("cloud_infra", "DBA Júnior", "", {"servers"}),
        ("cloud_infra", "Administrador(a) de Banco de Dados", "", {"servers"}),
        ("cloud_infra", "Administradora de Banco de Dados", "", {"servers"}),
        ("cloud_infra", "Administrador de Servidores", "", {"servers"}),
        ("programming", "Desenvolvedor Protheus", "", {"sap"}),
        ("programming", "Programador ADVPL", "", {"sap"}),
        ("programming", "Consultor TOTVS", "", {"sap"}),
        ("programming", "Consultora Protheus", "", {"sap"}),
        ("programming", "Analista de Sistemas Protheus", "", {"sap"}),
    ],
)
def test_specialty_of_a_posting(area: str, title: str, description: str, expected: set[str]) -> None:
    job = {"title": title, "description": description}
    assert areas.title_evidence(job, AREAS[area])
    assert areas.specialty_matches(job, AREAS[area]) == expected


@pytest.mark.parametrize(
    ("area", "title", "description"),
    [
        ("programming", "Analista Contábil", "Conhecimento em TOTVS Protheus e Excel."),
        ("programming", "Vendedor TOTVS", ""),
        ("qa", "Desenvolvedor Frontend", "Testes com Cypress, Playwright e Selenium."),
        ("qa", "Analista de Marketing", "Selenium e Cypress."),
    ],
)
def test_specialty_terms_do_not_bring_other_professions(area: str, title: str, description: str) -> None:
    assert areas.area_evidence({"title": title, "description": description}, AREAS[area]) == []


@pytest.mark.parametrize(
    ("specialty", "title", "description", "points"),
    [
        ("general", "Analista de QA", "", 20),
        ("general", "Analista de Testes Automatizados", "", 10),
        ("automation", "Analista de Testes Automatizados", "", 20),
        ("automation", "Analista de QA", "Testes com Playwright.", 20),
        ("automation", "Analista de QA", "Testes manuais.", 10),
    ],
)
def test_area_points_in_qa(specialty: str, title: str, description: str, points: int) -> None:
    config = {"areas": [AREAS["qa"]], "profile": {"selected_area": "qa", "selected_specialty": specialty}}
    got, _ = fit_engine.area_part({"title": title, "description": description}, config, [])
    assert got == points


def test_specialty_keys_saved_by_older_versions_still_exist() -> None:
    """Keys of 0.6.2: a renamed key would silently drop the choice saved in config.yml."""
    published = {
        "data_ai": {"analytics", "data_engineering", "data_science", "generative_ai", "mlops"},
        "cloud_infra": {"devops", "cloud", "sre", "networks", "servers", "devsecops"},
        "programming": {"backend", "frontend", "fullstack", "mobile", "sap"},
        "qa": {"general", "automation"},
        "security": {"appsec", "blue_team", "red_team", "grc", "identity", "devsecops"},
        "design": {"ux_ui", "graphic_visual", "branding", "motion_3d", "social_content", "ux_research"},
    }
    for area, keys in published.items():
        assert keys <= {specialty["key"] for specialty in AREAS[area]["specialties"]}, area
