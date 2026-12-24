from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from vagaxcore.core import areas

PACKS = Path(__file__).resolve().parents[1] / "packs"


def _area(pack: str, key: str) -> dict:
    data = yaml.safe_load((PACKS / f"{pack}.yml").read_text(encoding="utf-8"))
    return next(area for area in data["areas"] if area["key"] == key)


SECURITY = _area("tech-br", "security")
DESIGN = _area("design-br", "design")


@pytest.mark.parametrize(
    "title",
    [
        "Analista de Cyber Segurança Pleno",
        "Cyber Security Engineer",
        "Consultor(a) de Segurança Ofensiva",
        "ANALISTA DE REDES E SEGURANCA JUNIOR",
        "Analista de Vulnerabilidades",
        "Analista de Segurança",
        "Analista de Segurança da Informação e Segurança do Trabalho",
    ],
)
def test_security_titles_are_found(title: str) -> None:
    assert areas.title_evidence({"title": title}, SECURITY)


@pytest.mark.parametrize(
    "kind", ["do Trabalho", "Patrimonial", "Viária", "de Alimentos", "Alimentar", "Empresarial", "do Paciente"]
)
def test_other_kinds_of_safety_are_not_information_security(kind: str) -> None:
    job = {"title": f"Analista de Segurança {kind}", "description": f"Atuar como analista de segurança {kind.lower()}."}
    assert areas.area_evidence(job, SECURITY) == []
    assert areas.specialty_matches(job, SECURITY) == set()


@pytest.mark.parametrize("title", ["Mechanical Design Engineer", "Design Engineer - Propeller Shafts", "Designer de Interiores"])
def test_engineering_and_interior_design_are_not_digital_design(title: str) -> None:
    job = {"title": title, "description": "SolidWorks, AutoCAD and mechanical drawings."}
    assert areas.area_evidence(job, DESIGN) == []
    assert areas.specialty_matches(job, DESIGN) == set()


def test_design_engineer_counts_next_to_a_digital_term() -> None:
    job = {"title": "Design Engineer", "description": "Prototype in Figma and React."}
    assert areas.title_evidence(job, DESIGN)
    assert areas.specialty_matches(job, DESIGN) == {"ux_ui"}


@pytest.mark.parametrize(
    ("title", "specialty"),
    [("Editor de Vídeos", "motion_3d"), ("Editores de Vídeo", "motion_3d"), ("Designer de Produtos", "ux_ui"), ("UX Designer", "ux_ui")],
)
def test_plurals_match_the_same_specialty(title: str, specialty: str) -> None:
    assert areas.specialty_matches({"title": title}, DESIGN) == {specialty}


def test_plural_does_not_join_unrelated_words() -> None:
    assert areas._matches("Societário e Social", ["soc"]) == []
    assert areas._matches("Marketing de designação", ["design"]) == []
