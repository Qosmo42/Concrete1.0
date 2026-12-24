"""Tests for design-br pack, pack-agnostic onboarding, /api/run, and starter scripts."""
from __future__ import annotations

import json
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

from vagaxcore import pipeline
from vagaxcore.core.config import load_config, load_pack
from vagaxcore.onboarding.cv_parser import extract_cv_text, match_cv_against_pack
from vagaxcore.onboarding.wizard import run_init
from vagaxcore.web import server as server_mod
from vagaxcore.web.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_design_pack_schema_and_cv_matching() -> None:
    pack = load_pack("design-br")
    assert pack["name"] == "design-br"
    assert pack["default_tracks"] == ["ux_ui", "graphic_visual"]
    assert "programathor" in pack["default_disabled_sources"]
    assert pack["sources"]["meuhome"]["areas"] == ["Design"]
    track_keys = [t["key"] for t in pack["tracks"]]
    assert set(track_keys) == {
        "ux_ui",
        "graphic_visual",
        "branding",
        "motion_3d",
        "social_content",
        "ux_research",
    }

    cv_path = REPO_ROOT / "examples" / "design-ux-ui" / "sample_cv.md"
    cv_text = extract_cv_text(cv_path)
    match = match_cv_against_pack(cv_text, pack)
    lowered = {s.lower() for s in match["skills"]}
    assert "figma" in lowered
    assert "photoshop" in lowered
    assert "illustrator" in lowered
    assert "ux_ui" in match["detected_tracks"]
    assert "graphic_visual" in match["detected_tracks"]


def test_design_pack_wizard_init_and_false_positive_exclusions(tmp_path: Path) -> None:
    data_dir = tmp_path / "design_data"
    cv_path = REPO_ROOT / "examples" / "design-ux-ui" / "sample_cv.md"
    summary = run_init(
        data_dir,
        pack_name="design-br",
        cv_path=cv_path,
        display_name="Camila Andrade",
        level="junior",
        city="Belo Horizonte",
        state_code="MG",
        non_interactive=True,
    )
    assert summary["skills_count"] >= 5

    cfg = load_config(data_dir)
    assert cfg["pack"] == "design-br"
    assert cfg["sources"]["programathor"]["enabled"] is False
    assert cfg["sources"]["meuhome"]["areas"] == ["Design"]
    assert any("designer" in r.lower() for r in cfg["target_roles"])
    assert not any("desenvolvedor" in r.lower() for r in cfg["target_roles"])

    jobs = [
        {"id": "1", "title": "Designer de Sobrancelhas", "description": "Atendimento em salão"},
        {"id": "2", "title": "Nail Designer", "description": "Alongamento de unhas"},
        {"id": "3", "title": "UX/UI Designer Júnior", "description": "Figma e Design System"},
    ]
    dropped: list[dict] = []
    kept = pipeline.filter_jobs(jobs, cfg, dropped=dropped)
    assert [j["id"] for j in kept] == ["3"]
    assert {d["id"] for d in dropped} == {"1", "2"}


def test_configurar_exposes_packs_meta_and_saves_design_pack(tmp_path: Path) -> None:
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    page = client.get("/configurar")
    assert page.status_code == 200
    body = page.get_data(as_text=True)
    assert 'id="packs-meta"' in body
    assert "design-br" in body
    assert "tech-br" in body

    saved = client.post(
        "/api/setup",
        json={
            "pack": "design-br",
            "display_name": "Camila Andrade",
            "target_levels": ["junior"],
            "city": "Belo Horizonte",
            "state_code": "MG",
            "tracks": ["ux_ui", "branding"],
            "skills": ["Figma", "Design System", "Illustrator", "Branding"],
        },
    )
    assert saved.status_code == 200
    assert saved.get_json()["ok"] is True

    cfg = load_config(tmp_path)
    assert cfg["pack"] == "design-br"
    assert cfg["profile"]["selected_tracks"] == ["ux_ui", "branding"]
    assert cfg["sources"]["programathor"]["enabled"] is False
    assert cfg["sources"]["meuhome"]["areas"] == ["Design"]

    # Parse embedded JSON from page to verify structure
    marker_start = body.index('<script id="packs-meta" type="application/json">')
    json_start = body.index(">", marker_start) + 1
    json_end = body.index("</script>", json_start)
    meta = json.loads(body[json_start:json_end])
    assert "design-br" in meta
    assert meta["design-br"]["default_tracks"] == ["ux_ui", "graphic_visual"]
    assert "programathor" in meta["design-br"]["default_disabled_sources"]


def test_api_run_security_and_background_lifecycle(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    # Proxied / non-desktop requests must be blocked with 403
    proxied_post = client.post("/api/run", headers={"X-Forwarded-For": "100.64.0.5"})
    assert proxied_post.status_code == 403
    proxied_status = client.get("/api/run/status", headers={"X-Forwarded-For": "100.64.0.5"})
    assert proxied_status.status_code == 403

    # Without config.yml, returns 400
    no_cfg = client.post("/api/run")
    assert no_cfg.status_code == 400

    # Create minimal config via setup
    setup_resp = client.post(
        "/api/setup",
        json={
            "pack": "design-br",
            "display_name": "Camila",
            "target_levels": ["junior"],
            "city": "Belo Horizonte",
            "state_code": "MG",
            "tracks": ["ux_ui"],
            "skills": ["Figma", "Design System"],
        },
    )
    assert setup_resp.status_code == 200

    started_evt = threading.Event()
    release_evt = threading.Event()

    def fake_run_pipeline(*args, **kwargs):
        started_evt.set()
        release_evt.wait(timeout=5)
        return {"kept": 12, "recommended": 4, "dropped": 3, "mode": "full"}

    monkeypatch.setattr(server_mod, "run_pipeline", fake_run_pipeline)

    start_resp = client.post("/api/run")
    assert start_resp.status_code == 202
    assert start_resp.get_json()["started"] is True
    assert started_evt.wait(timeout=2)

    # Concurrent POST /api/run returns 409
    conflict = client.post("/api/run")
    assert conflict.status_code == 409

    # Finish background run and poll status
    release_evt.set()
    status_data = {}
    for _ in range(50):
        status_data = client.get("/api/run/status").get_json()
        if not status_data["running"]:
            break
        time.sleep(0.05)

    assert status_data["running"] is False
    assert status_data["ok"] is True
    assert status_data["kept"] == 12
    assert status_data["recommended"] == 4
    assert status_data["dropped"] == 3


def test_starter_scripts_exist_and_shell_syntax_is_valid() -> None:
    win_script = REPO_ROOT / "iniciar-windows.bat"
    sh_script = REPO_ROOT / "iniciar-mac-linux.sh"
    assert win_script.is_file()
    assert sh_script.is_file()

    win_text = win_script.read_text(encoding="utf-8")
    assert "vxcore serve" in win_text
    assert '"%UV_CMD%" sync --inexact' in win_text

    sh_text = sh_script.read_bytes().decode("utf-8")
    assert "#!/usr/bin/env bash" in sh_text
    assert "vxcore serve" in sh_text
    assert "\r\n" not in sh_text

    if sys.platform != "win32":
        proc = subprocess.run(["bash", "-n", str(sh_script)], capture_output=True, text=True, check=False)  # noqa: S603,S607
        assert proc.returncode == 0, proc.stderr


def test_scope_alerts_portfolio_badge_and_track_scoped_gaps(tmp_path: Path) -> None:
    cv_path = REPO_ROOT / "examples" / "design-ux-ui" / "sample_cv.md"
    run_init(
        tmp_path,
        pack_name="design-br",
        cv_path=cv_path,
        display_name="Camila Andrade",
        level="junior",
        city="Belo Horizonte",
        state_code="MG",
        tracks=["ux_ui", "graphic_visual"],
        non_interactive=True,
    )
    cfg = load_config(tmp_path)

    job = {
        "id": "design_scope_1",
        "source": "Gupy",
        "title": "UX/UI Designer Júnior",
        "company": "Empresa Exemplo",
        "location": "Remoto",
        "modality": "remoto",
        "description": (
            "Atuação com Figma e Design System. Requisitos extras: Google Analytics (GA4), "
            "copywriting, roteiro para reels, edição de vídeo no Premiere e envio de portfólio (Behance)."
        ),
        "url": "https://example.com/vaga/1",
    }
    scored = pipeline.score_all([job], cfg)
    assert len(scored) == 1
    item = scored[0]

    # Out-of-scope and portfolio terms must NEVER appear as gaps or lower Fit
    lowered_gaps = {g.lower() for g in item["gaps"]}
    assert "copywriting" not in lowered_gaps
    assert "premiere" not in lowered_gaps
    assert "google analytics" not in lowered_gaps
    assert "portfólio" not in lowered_gaps
    assert "portfolio" not in lowered_gaps
    assert item["score"] >= 75

    alert_keys = {a["key"] for a in item["scope_alerts"]}
    assert alert_keys == {"social_media_metrics", "copy_and_script", "video_capture_edit"}
    info_keys = {b["key"] for b in item["info_badges"]}
    assert "portfolio" in info_keys
    assert any(b["label"] == "Pede portfólio" for b in item["info_badges"])

    # Motion track skips video_capture_edit alert while keeping social_media_metrics
    motion_cfg = {**cfg, "profile": {**cfg["profile"], "selected_tracks": ["motion_3d"]}}
    motion_scored = pipeline.score_all([job], motion_cfg)[0]
    motion_alert_keys = {a["key"] for a in motion_scored["scope_alerts"]}
    assert "video_capture_edit" not in motion_alert_keys
    assert "social_media_metrics" in motion_alert_keys

    # UI templates render both badges cleanly
    output_dir = tmp_path / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "jobs.json").write_text(json.dumps(scored, ensure_ascii=False), encoding="utf-8")
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    hoje_html = client.get("/").get_data(as_text=True)
    assert "Pede portfólio" in hoje_html
    assert "Possível desvio: Social Media / Métricas" in hoje_html

    vagas_html = client.get("/vagas").get_data(as_text=True)
    assert "Pede portfólio" in vagas_html
    assert "Acúmulo de função: Copy / Roteiro" in vagas_html
    assert "scope_alerts" in vagas_html


def test_design_2026_tools_skill_families_and_disambiguation(tmp_path: Path) -> None:
    pack = load_pack("design-br", packs_dir=REPO_ROOT / "packs")
    skills = set(
        match_cv_against_pack(
            "Experiência com Figma, Sketch, Adobe XD, Prototipação, Design Engineer, "
            "IA generativa, Adobe Firefly, Rive e Lottie.",
            pack,
        )["skills"]
    )
    assert {
        "figma",
        "sketch",
        "adobe xd",
        "prototipagem",
        "ia generativa",
        "adobe firefly",
        "rive",
        "lottie",
    }.issubset(skills)
    assert "sketch" not in match_cv_against_pack("A quick sketch on paper.", pack)["skills"]

    run_init(
        tmp_path,
        pack_name="design-br",
        display_name="Camila",
        level="junior",
        city="Belo Horizonte",
        state_code="MG",
        tracks=["graphic_visual"],
        non_interactive=True,
    )
    cfg = load_config(tmp_path)
    cfg["candidate"]["skills"] = ["photoshop"]
    scored = pipeline.score_all(
        [
            {
                "id": "d_cc",
                "title": "Designer Gráfico Júnior",
                "description": "Exigimos Adobe Creative Cloud.",
                "location": "Remoto",
            }
        ],
        cfg,
    )[0]
    assert "adobe creative cloud" in scored["covered_terms"]
    assert scored["gaps"] == []
