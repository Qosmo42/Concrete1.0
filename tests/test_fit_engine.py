from __future__ import annotations

from pathlib import Path

from vagaxcore import pipeline
from vagaxcore.core.config import load_config
from vagaxcore.onboarding import wizard
from vagaxcore.scoring import fit_engine, scorer

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_junior_mode_scoring_and_senior_cap() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    assert fit_engine.resolve_seniority_mode(cfg) == "junior"

    jr_job = {
        "title": "Desenvolvedor Backend Python Júnior",
        "description": "FastAPI, PostgreSQL, Docker, Git, REST API e Pytest.",
        "location": "São Paulo, SP",
        "modality": "remoto",
    }
    jr_fit = fit_engine.fit(
        jr_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["backend"],
    )
    assert jr_fit["seniority"] == 15
    assert jr_fit["location_score"] == 20
    assert jr_fit["role"] == 20
    assert jr_fit["score"] >= 90
    assert "Remota" in jr_fit["location_detail"]

    jr_local_job = {**jr_job, "modality": "presencial"}
    jr_local_fit = fit_engine.fit(
        jr_local_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["backend"],
    )
    assert "São Paulo" in jr_local_fit["location_detail"]

    sr_job = {
        "title": "Desenvolvedor Backend Python Sênior",
        "description": "FastAPI, PostgreSQL, Docker, Git, REST API.",
        "location": "São Paulo, SP",
        "modality": "remoto",
    }
    sr_fit = fit_engine.fit(
        sr_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["backend"],
    )
    assert sr_fit["seniority"] == 4
    assert sr_fit["score"] <= 60


def test_internship_mode_inverts_seniority_curve() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-estagio", packs_dir=REPO_ROOT / "packs")
    assert fit_engine.resolve_seniority_mode(cfg) == "internship"

    intern_job = {
        "title": "Estágio em Desenvolvimento Python",
        "description": "Python, SQL, Git, Linux e Pandas.",
        "location": "Belo Horizonte, MG",
        "modality": "hibrido",
    }
    intern_fit = fit_engine.fit(
        intern_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["estagio"],
    )
    assert intern_fit["seniority"] == 15
    assert intern_fit["location_score"] == 20
    assert intern_fit["score"] >= 90
    assert "Belo Horizonte" in intern_fit["location_detail"]

    mid_job = {
        "title": "Desenvolvedor Python Pleno",
        "description": "Python, SQL, Git, Linux.",
        "location": "Belo Horizonte, MG",
        "modality": "remoto",
    }
    mid_fit = fit_engine.fit(
        mid_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["python"],
    )
    assert mid_fit["seniority"] == 2
    assert mid_fit["score"] <= 45

    jr_job = {
        "title": "Desenvolvedor Python Júnior",
        "description": "Python, SQL, Git.",
        "location": "Belo Horizonte, MG",
        "modality": "remoto",
    }
    jr_fit = fit_engine.fit(
        jr_job,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=["python"],
    )
    assert jr_fit["seniority"] == 6
    assert jr_fit["score"] <= 60


def test_misleading_junior_and_requirements_prior_curve() -> None:
    level, evidence = scorer.detect_seniority(
        "Desenvolvedor Júnior",
        "Requisitos: 4 anos de experiência com liderança técnica e definição de arquitetura.",
    )
    assert level == "misleading_junior"
    assert evidence

    pts_empty, _ = fit_engine.requirements_part([], [])
    pts_one, _ = fit_engine.requirements_part(["Python"], [])
    pts_two, _ = fit_engine.requirements_part(["Python", "SQL"], [])
    pts_six, _ = fit_engine.requirements_part(["a", "b", "c", "d", "e", "f"], [])
    assert pts_empty == 22
    assert pts_empty < pts_one < pts_two < pts_six == 45


def test_off_title_suppresses_generic_highlights() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    job = {
        "title": "Analista Administrativo",
        "description": "Excel avançado, comunicação e pacote office.",
        "location": "São Paulo, SP",
        "modality": "remoto",
    }
    result = fit_engine.fit(
        job,
        cfg,
        highlights=["Excel", "Pacote Office", "Comunicação"],
        canon={},
        gaps=[],
        evidence_terms=[],
    )
    assert result["role"] == 0
    assert result["covered_terms"] == []
    assert result["technical"] == fit_engine.OFF_TITLE_NO_SPECIFIC_POINTS


def test_internship_mode_rejects_non_tech_commercial_internship() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-estagio", packs_dir=REPO_ROOT / "packs")
    bare_terms = {"estágio", "estagio", "intern"}
    assert not (bare_terms & {role.casefold() for role in cfg["target_roles"]})
    assert not (bare_terms & {role.casefold() for role in wizard.INTERNSHIP_ROLES})

    commercial_intern = {
        "id": "gupy_commercial_01",
        "source": "Gupy",
        "title": "Estágio | Suporte Comercial e Operações - Correspondentes Bancários",
        "company": "Banco Exemplo",
        "description": "Apoio à equipe comercial, atendimento a clientes, planilhas Excel e pacote office.",
        "location": "Belo Horizonte, MG",
        "modality": "hibrido",
        "job_type": "vacancy_type_internship",
    }
    tech_intern = {
        "id": "gupy_tech_01",
        "source": "Gupy",
        "title": "Estágio em Desenvolvimento Python",
        "description": "Python, SQL, Git, Linux e Pandas.",
        "company": "Tech Exemplo",
        "location": "Belo Horizonte, MG",
        "modality": "hibrido",
        "job_type": "vacancy_type_internship",
    }

    commercial_fit = fit_engine.fit(
        commercial_intern,
        cfg,
        highlights=cfg["candidate"]["skills"],
        canon={},
        gaps=[],
        evidence_terms=[],
    )
    assert commercial_fit["role"] == 0
    assert commercial_fit["covered_terms"] == []
    assert commercial_fit["score"] < 60

    dropped: list[dict[str, object]] = []
    scored = pipeline.score_all([commercial_intern, tech_intern], cfg, dropped=dropped)
    assert [job["id"] for job in scored] == ["gupy_tech_01"]
    assert scored[0]["score"] >= 75
    assert len(dropped) == 1
    assert dropped[0]["id"] == "gupy_commercial_01"
    assert dropped[0]["reason"] == pipeline.DROP_NO_EVIDENCE


def test_gendered_portuguese_role_titles_match_area_and_scorer() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    titles = (
        "Desenvolvedora Backend Python Júnior",
        "Desenvolvedor(a) Backend",
        "Engenheira de Software Júnior",
    )
    for title in titles:
        job = {
            "title": title,
            "description": "Python, FastAPI, PostgreSQL e Docker.",
            "location": "São Paulo, SP",
            "modality": "remoto",
        }
        fit_result = fit_engine.fit(
            job,
            cfg,
            highlights=cfg["candidate"]["skills"],
            canon={},
            gaps=[],
            evidence_terms=[],
        )
        score_result = scorer.score_job(job, cfg)
        assert fit_result["role"] == 20, f"expected full area score for {title!r}"
        assert score_result.role > 0, f"expected scorer role match for {title!r}"
