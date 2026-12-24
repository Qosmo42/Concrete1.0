from __future__ import annotations

import time

import pytest

from vagaxcore import pipeline
from vagaxcore.scoring import fit_engine
from vagaxcore.scoring.optional_terms import split_requirements


@pytest.mark.parametrize(
    ("description", "optional"),
    [
        ("Requisitos:\nPython\nDiferenciais:\n- Docker\n- Kafka\nBenefícios:\nCurso de Java", {"Docker", "Kafka"}),
        ("Python avançado.Diferenciais:Vivência com Docker;Kafka.Informações adicionaisUsamos Java.", {"Docker", "Kafka"}),
        ("Python e Java.Será um diferencialExperiência com Kafka", {"Kafka"}),
        ("<ul><li>Python</li></ul><p>Desejáveis</p><ul><li>Docker</li></ul>", {"Docker"}),
        ("Python, Java e Docker (desejável); Kafka", {"Docker"}),
        ("Experiência com Python (Docker é diferencial) e Java", {"Docker"}),
        ("Python, sendo Kafka um diferencial.", {"Kafka"}),
        ("Python\nDesejável: Docker\nJava", {"Docker"}),
        ("- Domínio de Python e Java- Diferencial conhecimento em Docker- Experiência com Kafka", {"Docker"}),
        ("Requirements:\nPython\nNice to have:\nDocker\nBenefits:\nJava course", {"Docker"}),
        # Not clearly marked: everything stays required.
        ("Python, Docker, Java e Kafka", set()),
        ("Requisitos obrigatórios e desejáveis:\nPython\nDocker", set()),
        ("Nosso diferencial é a cultura de Python e Docker.", set()),
        ("Docker para produção.\nDiferenciais:\nDocker avançado", set()),
        ("Diferenciais:\nPython é obrigatório", set()),
    ],
)
def test_only_what_is_marked_as_a_plus_is_optional(description: str, optional: set[str]) -> None:
    job = {"title": "Pessoa desenvolvedora", "description": description}
    assert set(fit_engine.optional_terms(job, ["Python", "Docker", "Java", "Kafka"], {})) == optional


def test_title_and_synonyms_keep_a_term_required() -> None:
    canon = {"k8s": "kubernetes", "kubernetes": "kubernetes"}
    job = {"title": "DevOps Docker", "description": "Experiência com k8s.\nDiferenciais:\nKubernetes e Docker"}
    assert fit_engine.optional_terms(job, ["Kubernetes", "Docker"], canon) == []


def test_a_missing_plus_costs_half_and_is_listed_apart() -> None:
    covered, gaps = ["Python", "SQL", "Git"], ["Docker", "Kafka", "AWS"]
    before, _ = fit_engine.requirements_part(covered, gaps)
    after, text = fit_engine.requirements_part(covered, gaps, ["Docker", "Kafka", "AWS"])
    assert (before, after) == (22, 30)
    assert "Evidência no perfil: Python, SQL, Git." in text
    assert "Diferenciais sem evidência: Docker, Kafka, AWS." in text
    assert "Sem evidência registrada no perfil" not in text


def test_a_plus_does_not_make_up_for_a_missing_requirement() -> None:
    before, _ = fit_engine.requirements_part(["Docker"], ["Python"])
    after, _ = fit_engine.requirements_part(["Docker"], ["Python"], ["Docker"])
    assert after < before


@pytest.mark.parametrize("piece", ["(", "Diferenciais", "e ", " ", "- A", ", sendo ", "diferencial (", "<", "é ", "• ", "não ", "a: "])
def test_reading_a_hostile_posting_stays_fast(piece: str) -> None:
    started = time.perf_counter()
    split_requirements(piece * (50_000 // len(piece)))
    assert time.perf_counter() - started < 3


def test_market_ranks_requirements_above_a_more_frequent_plus() -> None:
    def job(number: int, gaps: list[str], optional: list[str]) -> dict[str, object]:
        return {"id": str(number), "title": "Dev", "score": 50, "gaps": gaps, "optional_gaps": optional}

    jobs = [job(1, ["docker", "sql"], ["docker"]), job(2, ["docker", "sql"], ["docker"]), job(3, ["docker"], ["docker"])]
    gaps = pipeline.build_market_context(jobs, [], {})["gaps"]
    assert [(g["term"], g["count"], g["required"], g["optional"]) for g in gaps] == [("sql", 2, 2, 0), ("docker", 3, 0, 3)]
    assert max(g["pct"] + g["optional_pct"] for g in gaps) == 100
    # Results saved by an older version have no "optional_gaps".
    assert pipeline.build_market_context([{"id": "1", "gaps": ["sql"]}], [], {})["gaps"][0]["required"] == 1
