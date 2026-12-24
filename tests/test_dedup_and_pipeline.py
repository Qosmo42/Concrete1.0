from __future__ import annotations

from pathlib import Path

from vagaxcore.core.config import load_config
from vagaxcore.core.storage import write_json
from vagaxcore.pipeline import (
    _classify_track,
    _format_description,
    _truncate_summary,
    deduplicate,
    filter_jobs,
    group_multicity,
    run_pipeline,
    score_all,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_deduplicate_merges_same_gupy_posting_across_sources() -> None:
    jobs = [
        {
            "id": "gupy_555",
            "source": "Gupy",
            "title": "Desenvolvedor Backend Jr",
            "company": "Acme",
            "location": "São Paulo, SP",
            "modality": "remoto",
            "requisition_id": "555",
            "requisition_source": "Gupy",
            "url": "https://acme.gupy.io/job/555",
            "description": "Descrição completa com Python e FastAPI.",
        },
        {
            "id": "indeed_xyz",
            "source": "Indeed BR",
            "title": "Dev Backend Python",
            "company": "Acme",
            "location": "São Paulo",
            "modality": "",
            "apply_url": "https://acme.gupy.io/job/555",
            "description": "Curta.",
        },
    ]
    merged = deduplicate(jobs)
    assert len(merged) == 1
    assert merged[0]["modality"] == "remoto"
    assert "indeed_xyz" in merged[0]["also_ids"]


def test_filter_jobs_only_internships_and_exclude_internships() -> None:
    intern_cfg = load_config(REPO_ROOT / "examples" / "tech-estagio", packs_dir=REPO_ROOT / "packs")
    jr_cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")

    batch = [
        {"id": "1", "title": "Estágio em Python", "description": "Bolsa-auxílio", "source": "Gupy"},
        {"id": "2", "title": "Desenvolvedor Python Júnior", "description": "CLT", "source": "Gupy"},
        {"id": "3", "title": "Motorista de Entrega", "description": "CNH B", "source": "Catho"},
    ]
    kept_intern = filter_jobs(batch, intern_cfg)
    assert [j["id"] for j in kept_intern] == ["1"]

    kept_jr = filter_jobs(batch, jr_cfg)
    assert [j["id"] for j in kept_jr] == ["2"]


def test_offline_rerender_pipeline_generates_all_outputs(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    out_dir = data_dir / "output"
    out_dir.mkdir(parents=True)
    # Copy fictional junior config.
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
        [
            {
                "id": "gupy_101",
                "source": "Gupy",
                "title": "Desenvolvedor Backend Python Júnior",
                "company": "Acme",
                "location": "São Paulo, SP",
                "modality": "remoto",
                "url": "https://acme.gupy.io/job/101",
                "description": "Python, FastAPI, PostgreSQL, Docker, Git <script>alert(1)</script>",
                "posted_at": "2026-12-19",
            }
        ],
    )
    status = run_pipeline(data_dir, rerender=True, open_browser=False)
    assert status["kept"] == 1
    assert (out_dir / "hoje.html").exists()
    assert (out_dir / "vagas.html").exists()
    assert (out_dir / "mercado.html").exists()
    assert (out_dir / "source_health.json").exists()
    # Ensure raw script tag from job description was stripped/escaped (no XSS).
    vagas_html = (out_dir / "vagas.html").read_text(encoding="utf-8")
    assert "<script>alert(1)</script>" not in vagas_html


def test_deduplicate_merges_remote_jobs_when_one_source_has_empty_location() -> None:
    jobs = [
        {
            "id": "meuhome_1",
            "source": "MeuHome",
            "title": "Analista de Qualidade (QA/Tester) Pleno - Home Office",
            "company": "Ativa GR",
            "location": "Remoto",
            "modality": "remoto",
            "description": "Curta.",
        },
        {
            "id": "gupy_1",
            "source": "Gupy",
            "title": "Analista de Qualidade (QA/Tester) Pleno - Home Office",
            "company": "Ativa GR",
            "location": "",
            "modality": "remote",
            "description": "Descrição completa da vaga com Python, Pytest, Selenium e SQL.",
            "posted_at": "2026-12-16",
            "publication_evidence": {
                "value": "2026-12-16",
                "basis": "employer_publication",
                "confidence": "medium",
                "source": "Gupy API: publishedDate",
                "url": "https://ativagr.gupy.io/job/1",
            },
        },
    ]
    merged = deduplicate(jobs)
    assert len(merged) == 1
    assert merged[0]["posted_at"] == "2026-12-16"
    assert merged[0]["publication_evidence"]["confidence"] == "medium"
    assert "Python" in merged[0]["description"]


def test_score_all_demotes_talent_pool_below_open_roles() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    batch = [
        {
            "id": "pool_1",
            "source": "MeuHome",
            "title": "Banco de Talentos | Desenvolvedor Backend Python Júnior",
            "company": "Empresa Exemplo",
            "location": "São Paulo, SP",
            "modality": "remoto",
            "description": "Python, FastAPI, PostgreSQL, Docker, Git, Pytest, REST API.",
        },
        {
            "id": "open_1",
            "source": "Gupy",
            "title": "Desenvolvedor Backend Júnior",
            "company": "Outra Empresa",
            "location": "São Paulo, SP",
            "modality": "presencial",
            "description": "Python e SQL.",
        },
    ]
    scored = score_all(batch, cfg)
    assert [j["id"] for j in scored] == ["open_1", "pool_1"]
    assert scored[0]["talent_pool"] is False
    assert scored[1]["talent_pool"] is True


def test_classify_track_uses_word_boundaries_and_prioritizes_fullstack() -> None:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    backend_job = {
        "title": "Desenvolvedor Python Trainee",
        "description": "Ambiente colaborativo com Python, Flask, SQL, PostgreSQL e Git.",
    }
    assert _classify_track(backend_job, cfg) == "backend"

    fullstack_job = {
        "title": "Pessoa Desenvolvedora Fullstack Júnior (Python + React)",
        "description": "Atuação com Python, FastAPI, Django, APIs REST, PostgreSQL, React, TypeScript e Docker.",
    }
    assert _classify_track(fullstack_job, cfg) == "fullstack"


def test_format_description_single_pass_never_corrupts_mark_tags() -> None:
    raw = "Stack: Python, Docker Compose, Docker e <script>alert(1)</script>."
    html = _format_description(
        raw,
        covered=["Python", "Docker Compose"],
        gaps=["mark", "class", "hit", "Docker"],
    )
    assert "<script>" not in html
    assert "&lt;script&gt;" not in html
    assert '<mark class="hl-hit">Python</mark>' in html
    assert '<mark class="hl-hit">Docker Compose</mark>' in html
    assert '<mark class="hl-gap">Docker</mark>' in html
    assert '<mark class="hl-gap">mark</mark>' not in html
    assert '<mark class="hl-gap">class</mark>' not in html
    assert '<mark class="hl-gap">hit</mark>' not in html
    assert html.count("<mark ") == html.count("</mark>") == 3


def test_truncate_summary_respects_word_boundary_with_ellipsis() -> None:
    short = "Resumo curto com Python e Flask."
    assert _truncate_summary(short, limit=240) == short

    text = "Programa trainee para início de carreira com foco em código bem documentado e revisões técnicas."
    truncated = _truncate_summary(text, limit=72)
    assert truncated.endswith("…")
    assert "documentad…" not in truncated
    assert len(truncated) <= 73


def test_summary_decodes_entities_before_normalizing_and_truncating() -> None:
    raw = "<p>Python&nbsp;backend&#160;com\u00a0SQL &amp; Git.</p>"
    assert _truncate_summary(raw) == "Python backend com SQL & Git."
    long_text = "<p>" + "Tecnologia&nbsp;com&nbsp;Python&nbsp;e&nbsp;SQL.&nbsp;" * 20 + "</p>"
    summary = _truncate_summary(long_text, limit=72)
    assert "&nbsp;" not in summary
    assert "\u00a0" not in summary
    assert summary.endswith("…")
    assert len(summary) <= 73


def test_group_multicity_collapses_cities_and_keeps_protected_ids() -> None:
    jobs = [
        {
            "id": "g_sp",
            "source": "Gupy",
            "title": "Desenvolvedor Python Jr",
            "company": "NuvemSul",
            "location": "São Paulo, SP",
            "modality_label": "Híbrida",
            "url": "https://nuvemsul.gupy.io/job/1",
            "score": 92,
        },
        {
            "id": "g_cps",
            "source": "Gupy",
            "title": "Desenvolvedor Python Jr",
            "company": "NuvemSul",
            "location": "Campinas, SP",
            "modality_label": "Híbrida",
            "url": "https://nuvemsul.gupy.io/job/2",
            "score": 87,
        },
        {
            "id": "g_cwb",
            "source": "Gupy",
            "title": "Desenvolvedor Python Jr",
            "company": "NuvemSul",
            "location": "Curitiba, PR",
            "modality_label": "Híbrida",
            "url": "https://nuvemsul.gupy.io/job/3",
            "score": 80,
        },
        {
            "id": "g_conf_1",
            "source": "Catho",
            "title": "Desenvolvedor Python Jr",
            "company": "Confidencial",
            "location": "Recife, PE",
            "modality_label": "Híbrida",
            "score": 78,
        },
        {
            "id": "g_conf_2",
            "source": "Catho",
            "title": "Desenvolvedor Python Jr",
            "company": "Confidencial",
            "location": "Salvador, BA",
            "modality_label": "Híbrida",
            "score": 76,
        },
    ]

    grouped = group_multicity(jobs, protected_ids={"g_cwb"})
    ids = [j["id"] for j in grouped]
    # g_cps collapses into g_sp, g_cwb stays separate (protected), confidential listings never merge.
    assert ids == ["g_sp", "g_cwb", "g_conf_1", "g_conf_2"]
    assert grouped[0]["multi_city_locations"] == ["Campinas, SP"]
    assert grouped[0]["multi_city_variants"][0]["id"] == "g_cps"
    assert "g_cps" in grouped[0]["also_ids"]


def test_rerender_restores_filtered_jobs_and_applies_manual_modality_override(tmp_path: Path) -> None:
    import yaml

    from vagaxcore.core.storage import read_json, write_json

    data_dir = tmp_path / "data"
    out_dir = data_dir / "output"
    out_dir.mkdir(parents=True)
    base_cfg = yaml.safe_load((REPO_ROOT / "examples" / "tech-junior" / "config.yml").read_text(encoding="utf-8"))
    base_cfg["search"]["enrich_details"] = False
    (data_dir / "config.yml").write_text(yaml.safe_dump(base_cfg, allow_unicode=True, sort_keys=False), encoding="utf-8")
    (data_dir / "candidate_profile.yml").write_text(
        (REPO_ROOT / "examples" / "tech-junior" / "candidate_profile.yml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    write_json(
        out_dir / "jobs.json",
        [
            {
                "id": "job_remote",
                "source": "Gupy",
                "title": "Desenvolvedor Backend Python Júnior",
                "company": "NuvemSul",
                "location": "Remoto",
                "modality": "remoto",
                "description": "Python, FastAPI, SQL e Docker.",
                "url": "https://example.com/r1",
            },
            {
                "id": "job_onsite",
                "source": "Gupy",
                "title": "Desenvolvedor Backend Python Júnior",
                "company": "FabricaTech",
                "location": "Recife, PE",
                "modality": "presencial",
                "description": "Python, FastAPI, SQL e Docker.",
                "url": "https://example.com/p1",
            },
        ],
    )

    # 1. Restrict to remote only -> onsite job is dropped, raw_jobs.json preserves both.
    base_cfg["search"]["preferred_modalities"] = ["remoto"]
    (data_dir / "config.yml").write_text(yaml.safe_dump(base_cfg, allow_unicode=True, sort_keys=False), encoding="utf-8")
    run_pipeline(data_dir, rerender=True, open_browser=False)
    jobs_after_remote = read_json(out_dir / "jobs.json", [])
    assert [j["id"] for j in jobs_after_remote] == ["job_remote"]
    assert (out_dir / "raw_jobs.json").exists()

    # 2. Switch back to "Tanto faz" ([]) -> onsite job reappears without rescraping!
    base_cfg["search"]["preferred_modalities"] = []
    (data_dir / "config.yml").write_text(yaml.safe_dump(base_cfg, allow_unicode=True, sort_keys=False), encoding="utf-8")
    run_pipeline(data_dir, rerender=True, open_browser=False)
    jobs_after_any = read_json(out_dir / "jobs.json", [])
    assert {j["id"] for j in jobs_after_any} == {"job_remote", "job_onsite"}

    # 3. Override onsite job modality manually to "remoto" and filter remote-only -> both kept with score updated.
    write_json(data_dir / "job_modalities.json", {"job_onsite": "remoto"})
    base_cfg["search"]["preferred_modalities"] = ["remoto"]
    (data_dir / "config.yml").write_text(yaml.safe_dump(base_cfg, allow_unicode=True, sort_keys=False), encoding="utf-8")
    run_pipeline(data_dir, rerender=True, open_browser=False)
    jobs_after_override = {j["id"]: j for j in read_json(out_dir / "jobs.json", [])}
    assert set(jobs_after_override) == {"job_remote", "job_onsite"}
    assert jobs_after_override["job_onsite"]["modality"] == "remoto"
    assert jobs_after_override["job_onsite"]["modality_source"] == "manual"
    assert jobs_after_override["job_onsite"]["location_score"] == 20
