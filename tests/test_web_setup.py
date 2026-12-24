from __future__ import annotations

import io
from pathlib import Path

from vagaxcore import pipeline
from vagaxcore.core.config import load_config
from vagaxcore.core.storage import write_json
from vagaxcore.scoring import fit_engine
from vagaxcore.web.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_first_run_redirects_home_to_configurar(tmp_path: Path) -> None:
    data_dir = tmp_path / "fresh_data"
    app = create_app(data_dir, include_entry_points=False)
    client = app.test_client()

    resp = client.get("/")
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/configurar")

    setup_resp = client.get("/configurar")
    assert setup_resp.status_code == 200
    body = setup_resp.get_data(as_text=True)
    assert "Configuração inicial" in body
    assert "Primeira execução detectada" in body
    assert 'id="setup-form"' in body
    assert 'class="tab tab-settings active"' in body
    assert 'aria-label="Configurar"' in body
    assert '<span>Configurar</span>' not in body
    assert 'theme-icon-sun' in body
    assert 'theme-icon-moon' in body
    assert '>Tema claro<' not in body


def test_parse_cv_upload_accepts_markdown_and_rejects_bad_files(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    app = create_app(data_dir, include_entry_points=False)
    client = app.test_client()

    sample_cv = (REPO_ROOT / "examples" / "tech-junior" / "sample_cv.md").read_bytes()
    ok = client.post(
        "/api/setup/parse-cv",
        data={"pack": "tech-br", "cv": (io.BytesIO(sample_cv), "curriculo.md")},
        content_type="multipart/form-data",
    )
    assert ok.status_code == 200
    parsed = ok.get_json()
    assert "python" in [s.lower() for s in parsed["skills"]]
    assert parsed["detected_level"] == "junior"
    assert parsed["detected_tracks"]

    bad_ext = client.post(
        "/api/setup/parse-cv",
        data={"pack": "tech-br", "cv": (io.BytesIO(b"fake"), "curriculo.png")},
        content_type="multipart/form-data",
    )
    assert bad_ext.status_code == 400
    assert "Formato não suportado" in bad_ext.get_json()["error"]

    empty_txt = client.post(
        "/api/setup/parse-cv",
        data={"pack": "tech-br", "cv": (io.BytesIO(b"   "), "vazio.txt")},
        content_type="multipart/form-data",
    )
    assert empty_txt.status_code == 400
    assert "OCR" in empty_txt.get_json()["error"]

    traversal_name = client.post(
        "/api/setup/parse-cv",
        data={"pack": "tech-br", "cv": (io.BytesIO(sample_cv), "../../nested/curriculo.md")},
        content_type="multipart/form-data",
    )
    assert traversal_name.status_code == 200
    assert "python" in [s.lower() for s in traversal_name.get_json()["skills"]]

    bad_pack = client.post(
        "/api/setup/parse-cv",
        data={"pack": "../tech-br", "cv": (io.BytesIO(sample_cv), "curriculo.md")},
        content_type="multipart/form-data",
    )
    assert bad_pack.status_code == 400


def test_web_setup_saves_preferences_preserves_applications_and_blocks_csrf(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True)
    write_json(data_dir / "applications.json", {"job_1": {"status": "interview", "title": "Vaga Salva"}})

    app = create_app(data_dir, include_entry_points=False)
    client = app.test_client()

    # Cross-site CSRF must be blocked even on first run.
    csrf = client.post(
        "/api/setup",
        json={"pack": "tech-br", "display_name": "Evil", "level": "junior", "city": "SP", "state_code": "SP"},
        headers={"Sec-Fetch-Site": "cross-site"},
    )
    assert csrf.status_code == 403

    # Valid save creates config.yml + candidate_profile.yml and unlocks GET /.
    saved = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Marina Costa",
            "level": "estagio",
            "city": "Curitiba",
            "state_code": "PR",
            "metro_cities": ["Pinhais", "Colombo"],
            "tracks": ["security", "backend"],
            "skills": ["Python", "Linux", "Docker", "OWASP", "SQL"],
            "extra_exclusions": ["suporte", "comercial"],
            "affirmative_groups": ["mulheres"],
            "enabled_sources": ["gupy", "solides", "programathor"],
        },
    )
    assert saved.status_code == 200
    payload = saved.get_json()
    assert payload["ok"] is True
    assert payload["first_run"] is True
    assert payload["skills_count"] == 5

    assert client.get("/").status_code == 200
    cfg = load_config(data_dir)
    assert cfg["schema_version"] == 1
    assert cfg["profile"]["display_name"] == "Marina Costa"
    assert cfg["search"]["only_internships"] is True
    assert cfg["sources"]["gupy"]["enabled"] is True
    assert cfg["sources"]["catho"]["enabled"] is False
    assert (data_dir / "applications.json").exists()

    # Subsequent visit to /configurar prefills saved preferences.
    revisit = client.get("/configurar").get_data(as_text=True)
    assert "Preferências locais" in revisit
    assert "Marina Costa" in revisit
    assert "Curitiba" in revisit


def test_web_setup_preferences_levels_modalities_and_contracts(tmp_path: Path) -> None:
    data_dir = tmp_path / "prefs_data"
    app = create_app(data_dir, include_entry_points=False)
    client = app.test_client()

    # Multi-level (junior + mid), remote/hybrid only, CLT only.
    resp = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Diego Ferreira",
            "target_levels": ["junior", "mid"],
            "preferred_modalities": ["remoto", "hibrido"],
            "preferred_contracts": ["clt"],
            "city": "Curitiba",
            "state_code": "PR",
            "tracks": ["backend"],
            "skills": ["Python", "SQL", "Docker", "Git"],
        },
    )
    assert resp.status_code == 200
    cfg = load_config(data_dir)
    assert cfg["profile"]["target_levels"] == ["junior", "mid"]
    assert cfg["search"]["preferred_modalities"] == ["remoto", "hibrido"]
    assert cfg["search"]["preferred_contracts"] == ["clt"]

    # Pipeline filters explicit mismatches while preserving unknown modality/contract.
    dropped: list[dict[str, object]] = []
    kept = pipeline.filter_jobs(
        [
            {"id": "ok_remoto_clt", "title": "Desenvolvedor Python Júnior", "modality": "Remoto", "job_type": "vacancy_type_effective"},
            {"id": "ok_unknown", "title": "Desenvolvedor Python Pleno", "modality": "", "job_type": ""},
            {"id": "drop_presencial", "title": "Desenvolvedor Python Júnior", "modality": "Presencial", "job_type": "vacancy_type_effective"},
            {"id": "drop_pj", "title": "Desenvolvedor Python Pleno", "modality": "Remoto", "job_type": "vacancy_legal_entity"},
        ],
        cfg,
        dropped=dropped,
    )
    assert [j["id"] for j in kept] == ["ok_remoto_clt", "ok_unknown"]
    reasons = {item["id"]: item["reason"] for item in dropped}
    assert reasons["drop_presencial"] == pipeline.DROP_MODALITY_MISMATCH
    assert reasons["drop_pj"] == pipeline.DROP_CONTRACT_MISMATCH

    # Both junior and mid earn full 15/15 seniority points when both are selected.
    jr_pts, jr_cap, _ = fit_engine.level_part({"title": "Desenvolvedor Python Júnior"}, cfg)
    mid_pts, mid_cap, _ = fit_engine.level_part({"title": "Desenvolvedor Python Pleno"}, cfg)
    assert (jr_pts, jr_cap) == (15, None)
    assert (mid_pts, mid_cap) == (15, None)

    # Switching preferences to senior-only activates senior Fit mode and resets to "Tanto faz" ([]).
    resp_sr = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Diego Ferreira",
            "target_levels": ["senior"],
            "preferred_modalities": [],
            "preferred_contracts": [],
            "city": "Curitiba",
            "state_code": "PR",
            "tracks": ["backend"],
            "skills": ["Python", "SQL", "Docker", "Git"],
        },
    )
    assert resp_sr.status_code == 200
    cfg_sr = load_config(data_dir)
    assert fit_engine.resolve_seniority_mode(cfg_sr) == "senior"
    assert cfg_sr["search"]["exclude_senior"] is False
    sr_pts, sr_cap, _ = fit_engine.level_part({"title": "Desenvolvedor Python Sênior"}, cfg_sr)
    jr_sr_pts, jr_sr_cap, _ = fit_engine.level_part({"title": "Desenvolvedor Python Júnior"}, cfg_sr)
    assert (sr_pts, sr_cap) == (15, None)
    assert jr_sr_pts < 10 and jr_sr_cap == 60

    html = client.get("/configurar").get_data(as_text=True)
    assert 'id="mod-any"' in html
    assert 'id="contract-any"' in html
    assert 'value="senior" checked' in html


def test_setup_rejects_unknown_track_and_preserves_existing_files_on_validation_error(tmp_path: Path, monkeypatch) -> None:
    data_dir = tmp_path / "strict_data"
    app = create_app(data_dir, include_entry_points=False)
    client = app.test_client()

    bad_track = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Ana Lima",
            "target_levels": ["junior"],
            "tracks": ["trilha_fantasma"],
            "skills": ["Python", "SQL"],
        },
    )
    assert bad_track.status_code == 400
    assert not (data_dir / "config.yml").exists()
    assert not (data_dir / "candidate_profile.yml").exists()

    bad_mod = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Ana Lima",
            "target_levels": ["junior"],
            "preferred_modalities": ["telepatia"],
            "tracks": ["backend"],
            "skills": ["Python", "SQL"],
        },
    )
    assert bad_mod.status_code == 400
    assert not (data_dir / "config.yml").exists()

    bad_contract = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Ana Lima",
            "target_levels": ["junior"],
            "preferred_contracts": ["permuta"],
            "tracks": ["backend"],
            "skills": ["Python", "SQL"],
        },
    )
    assert bad_contract.status_code == 400
    assert not (data_dir / "config.yml").exists()

    # Seed a valid config, then force validate_config failure and verify disk files stay untouched.
    ok = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Ana Lima",
            "target_levels": ["junior"],
            "tracks": ["backend"],
            "skills": ["Python", "SQL", "Docker"],
        },
    )
    assert ok.status_code == 200
    cfg_before = (data_dir / "config.yml").read_text(encoding="utf-8")
    prof_before = (data_dir / "candidate_profile.yml").read_text(encoding="utf-8")

    monkeypatch.setattr("vagaxcore.web.server.validate_config", lambda _cfg: ["forced failure"])
    failed = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Nome Alterado",
            "target_levels": ["senior"],
            "tracks": ["security"],
            "skills": ["OWASP"],
        },
    )
    assert failed.status_code == 400
    assert (data_dir / "config.yml").read_text(encoding="utf-8") == cfg_before
    assert (data_dir / "candidate_profile.yml").read_text(encoding="utf-8") == prof_before
