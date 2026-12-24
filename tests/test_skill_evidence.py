"""Skill evidence must be literal: related tools are never treated as the same skill."""
from __future__ import annotations

from pathlib import Path

import pytest

from vagaxcore import pipeline
from vagaxcore.core.config import load_config, load_pack
from vagaxcore.onboarding.cv_parser import match_cv_against_pack

REPO_ROOT = Path(__file__).resolve().parents[1]


def _score(skills: list[str], description: str) -> dict:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    cfg["candidate"]["skills"] = skills
    job = {
        "id": "j1",
        "title": "Desenvolvedor Backend Júnior",
        "description": description,
        "location": "São Paulo, SP",
    }
    return pipeline.score_all([job], cfg)[0]


@pytest.mark.parametrize(
    ("cv_text", "expected"),
    [
        ("Experiência com Pytest.", ["pytest"]),
        ("Experiência com PostgreSQL.", ["postgresql"]),
        ("Experiência com Postgres.", ["postgresql"]),
        ("Experiência com Wireshark.", ["wireshark"]),
        ("Experiência com Jenkins.", ["jenkins"]),
        ("Experiência com JS.", ["javascript"]),
    ],
)
def test_cv_import_records_only_what_the_cv_mentions(cv_text: str, expected: list[str]) -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    assert match_cv_against_pack(cv_text, pack)["skills"] == expected


@pytest.mark.parametrize(
    ("skill", "requested"),
    [
        ("pandas", "tensorflow"),
        ("pytest", "cypress"),
        ("mysql", "postgresql"),
        ("splunk", "qradar"),
        ("siem", "qradar"),
    ],
)
def test_related_tool_is_reported_as_gap(skill: str, requested: str) -> None:
    job = _score([skill], f"Exigimos {requested}.")
    assert job["covered_terms"] == []
    assert requested in job["gaps"]


@pytest.mark.parametrize(
    ("skill", "requested"),
    [("wazuh", "siem"), ("postgresql", "sql"), ("github actions", "ci/cd")],
)
def test_specific_tool_covers_its_umbrella_skill(skill: str, requested: str) -> None:
    job = _score([skill], f"Exigimos {requested}.")
    assert job["covered_terms"] == [requested]
    assert job["gaps"] == []


@pytest.mark.parametrize(("skill", "requested"), [("javascript", "JS"), ("kubernetes", "k8s")])
def test_true_alias_is_still_covered(skill: str, requested: str) -> None:
    job = _score([skill], f"Exigimos {requested}.")
    assert job["covered_terms"] == [skill]
    assert job["gaps"] == []


@pytest.mark.parametrize("title", ["Analista de Sistemas, IA e Automação Júnior", "Analista de Sistemas IA"])
def test_related_area_terms_keep_the_job_in_triage(title: str) -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    job = {"id": "j1", "title": title, "description": "Atuação com IA.", "location": "São Paulo, SP"}
    assert [item["id"] for item in pipeline.score_all([job], cfg)] == ["j1"]


def test_related_area_terms_are_not_skill_evidence() -> None:
    job = _score(["nmap"], "Exigimos pentest.")
    assert job["covered_terms"] == []
    assert job["gaps"] == ["pentest"]
