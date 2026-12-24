from __future__ import annotations

from pathlib import Path

from vagaxcore import pipeline
from vagaxcore.core import query_catalog
from vagaxcore.core.config import load_config, load_pack, validate_config
from vagaxcore.onboarding import wizard
from vagaxcore.onboarding.cv_parser import extract_cv_text, match_cv_against_pack

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_tech_br_pack_covers_all_eight_tracks() -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    track_keys = {t["key"] for t in pack["tracks"]}
    expected = {"backend", "frontend", "fullstack", "mobile", "cloud_devops", "data_ai", "qa", "security"}
    assert expected.issubset(track_keys)
    assert pack["synonyms"]
    assert pack["search"]["exclude_title_terms"]
    assert pack["search_shortcuts"]

    exclusions = {t.lower() for t in pack["search"]["exclude_title_terms"]}
    for tech_term in ("desenvolvedor", "backend", "frontend", "python", "dados"):
        assert tech_term not in exclusions


def test_security_synonyms_are_distinct_and_non_it_safety_is_excluded() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-estagio", packs_dir=REPO_ROOT / "packs")
    canon = pipeline._synonym_canon(cfg)
    security_groups = {canon.get(term, term) for term in ("owasp", "pentest", "siem", "iam")}
    assert len(security_groups) == 4

    dropped: list[dict[str, object]] = []
    kept = pipeline.filter_jobs(
        [
            {"id": "1", "title": "Estágio em Segurança do Trabalho", "description": "NR-10 e EPIs"},
            {"id": "2", "title": "Analista de Segurança Patrimonial", "description": "CFTV e rondas"},
            {"id": "4", "title": "Controlador de Acesso / Prevenção de Perdas", "description": "Portaria"},
            {
                "id": "3",
                "title": "Estágio em Segurança da Informação (AppSec / SOC)",
                "description": "OWASP, SIEM, Linux e Python",
                "job_type": "vacancy_type_internship",
            },
        ],
        cfg,
        dropped=dropped,
    )
    assert [job["id"] for job in kept] == ["3"]
    assert {item["id"] for item in dropped} == {"1", "2", "4"}
    assert all(item["reason"] == pipeline.DROP_OFF_TARGET for item in dropped)


def test_examples_validate_cleanly() -> None:
    jr = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    assert validate_config(jr) == []
    assert jr["search"]["exclude_internships"] is True
    assert jr["search"]["only_internships"] is False

    intern = load_config(REPO_ROOT / "examples" / "tech-estagio", packs_dir=REPO_ROOT / "packs")
    assert validate_config(intern) == []
    assert intern["search"]["only_internships"] is True
    assert intern["search"]["exclude_internships"] is False
    assert intern["sources"]["gupy"]["type_sweeps"] == ["vacancy_type_internship"]

    sec = load_config(REPO_ROOT / "examples" / "tech-seguranca", packs_dir=REPO_ROOT / "packs")
    assert validate_config(sec) == []
    assert sec["profile"]["selected_tracks"] == ["security"]
    assert sec["sources"]["gupy"]["query_tiers"] == ["security"]
    gupy_queries = [q.lower() for q in query_catalog.queries_for_source(sec, "gupy")]
    assert "analista soc" in gupy_queries
    assert "appsec" in gupy_queries
    assert "pentest" in gupy_queries
    assert "cloud security" in gupy_queries
    assert "devsecops" in gupy_queries


def test_security_persona_cv_wizard_and_subdomains() -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    cv_text = extract_cv_text(REPO_ROOT / "examples" / "tech-seguranca" / "sample_cv.md")
    match = match_cv_against_pack(cv_text, pack)
    assert match["detected_level"] == "junior"
    assert match["detected_tracks"][0] == "security"
    lowered_skills = {s.lower() for s in match["skills"]}
    assert {"soc", "siem", "owasp", "appsec", "pentest", "grc", "iam"}.issubset(lowered_skills)

    sec_cfg, _ = wizard.build_initial_files(
        pack_name="tech-br",
        pack=pack,
        display_name="Rafael Nogueira",
        level="junior",
        city="Curitiba",
        state_code="PR",
        tracks=["security"],
        cv_match=match,
    )
    assert sec_cfg["sources"]["gupy"]["query_tiers"] == ["security"]
    assert sec_cfg["sources"]["solides"]["query_tiers"] == ["security"]
    assert sec_cfg["sources"]["catho"]["query_tiers"] == ["security"]

    sec_intern_cfg, _ = wizard.build_initial_files(
        pack_name="tech-br",
        pack=pack,
        display_name="Rafael Nogueira",
        level="estagio",
        city="Curitiba",
        state_code="PR",
        tracks=["security"],
        cv_match=match,
    )
    assert sec_intern_cfg["sources"]["gupy"]["query_tiers"] == ["security_internship"]
    assert all("programação" not in role for role in sec_intern_cfg["target_roles"])

    loaded_sec = load_config(REPO_ROOT / "examples" / "tech-seguranca", packs_dir=REPO_ROOT / "packs")
    sample_jobs = [
        {"id": "s1", "title": "Analista SOC Júnior", "description": "SIEM, Wazuh, MITRE ATT&CK, resposta a incidentes", "location": "Remoto"},
        {"id": "s2", "title": "Analista de AppSec Júnior", "description": "OWASP Top 10, Burp Suite, SAST, CI/CD", "location": "Curitiba, PR"},
        {"id": "s3", "title": "Analista de Cloud Security & IAM", "description": "AWS, IAM, CSPM, Zero Trust, Linux", "location": "Remoto"},
        {"id": "s4", "title": "Analista de GRC e Privacidade Júnior", "description": "ISO 27001, LGPD, gestão de riscos", "location": "Curitiba, PR"},
        {"id": "s5", "title": "Pentester Júnior / Segurança Ofensiva", "description": "Pentest web, Nmap, Burp Suite, OWASP", "location": "Remoto"},
        {"id": "s6", "title": "Engenheiro DevSecOps Júnior", "description": "DevSecOps, SAST, DAST, Docker, Git", "location": "Remoto"},
        {"id": "s7", "title": "Analista de Gestão de Vulnerabilidades", "description": "Nessus, Qualys, CVSS, remediação", "location": "Remoto"},
        {"id": "noise", "title": "Vigilante / Segurança Privada", "description": "Escolta armada e CFTV", "location": "Curitiba, PR"},
    ]
    kept = pipeline.filter_jobs(sample_jobs, loaded_sec)
    assert [j["id"] for j in kept] == ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]
    scored = pipeline.score_all(kept, loaded_sec)
    assert all(j["track"] == "security" for j in scored)
    assert all(j["score"] >= 65 for j in scored)


def test_tech_cyber_scope_alerts_and_info_badges() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-seguranca", packs_dir=REPO_ROOT / "packs")
    job = {
        "id": "sec_drift_1",
        "source": "Gupy",
        "title": "Analista SOC Júnior",
        "company": "Empresa Exemplo",
        "location": "Remoto",
        "modality": "remoto",
        "description": (
            "Monitoramento SIEM com Wazuh e resposta a incidentes. "
            "Atividades extras: manutenção de impressoras, help desk, prospecção de clientes, "
            "social media e emissão de nota fiscal. Regime 12x36 (plantão 24x7), "
            "etapa com desafio técnico e exige CNH."
        ),
    }
    scored = pipeline.score_all([job], cfg)[0]
    alert_keys = {a["key"] for a in scored["scope_alerts"]}
    assert alert_keys == {"it_general_support", "tech_sales_marketing", "tech_admin_drift"}
    info_keys = {b["key"] for b in scored["info_badges"]}
    assert info_keys == {"oncall_shift", "technical_test", "travel_cnh"}
    lowered_gaps = {g.lower() for g in scored["gaps"]}
    for noise in ("help desk", "social media", "cnh", "plantão", "nota fiscal"):
        assert noise not in lowered_gaps
