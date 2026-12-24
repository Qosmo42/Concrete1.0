from __future__ import annotations

from pathlib import Path

from vagaxcore import pipeline
from vagaxcore.core.platform_utils import build_respawn_command
from vagaxcore.core.storage import write_json
from vagaxcore.web.server import _new_access_key, create_app

REPO_ROOT = Path(__file__).resolve().parents[1]


def _seed_data_dir(tmp_path: Path) -> Path:
    data_dir = tmp_path / "data"
    out_dir = data_dir / "output"
    out_dir.mkdir(parents=True)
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
                "id": "gupy_1",
                "source": "Gupy",
                "title": "Dev Python Jr",
                "company": "Acme",
                "location": "São Paulo, SP",
                "modality": "remoto",
                "modality_label": "Remota",
                "track": "backend",
                "track_label": "Backend",
                "score": 88,
                "technical": 36,
                "role": 20,
                "location_score": 20,
                "seniority": 15,
                "technical_detail": "ok",
                "role_detail": "ok",
                "location_detail": "ok",
                "seniority_detail": "ok",
                "covered_terms": ["Python"],
                "gaps": ["Kubernetes"],
                "freshness_date": "2026-12-19",
                "publication_confidence": "medium",
                "is_recommended": True,
                "is_internship": False,
                "role_html": "Python e Docker",
            }
        ],
    )
    write_json(out_dir / "job_details.json", {"gupy_1": "Python e Docker"})
    write_json(out_dir / "dropped.json", [])
    return data_dir


def test_pages_apis_and_security_headers(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    app = create_app(data_dir)
    client = app.test_client()

    for route in ("/", "/vagas", "/candidaturas", "/mercado", "/health"):
        resp = client.get(route)
        assert resp.status_code == 200
        assert resp.headers["X-Robots-Tag"] == "noindex, nofollow, noarchive"
        assert resp.headers["X-Frame-Options"] == "SAMEORIGIN"
        assert resp.headers["Content-Security-Policy"] == "frame-ancestors 'self'; object-src 'none'; base-uri 'self'"

    hoje_html = client.get("/").get_data(as_text=True)
    assert "favicon.svg" in hoje_html
    assert 'class="nav-icon"' in hoje_html
    assert "#facc15" not in hoje_html
    assert client.get("/static/favicon.svg").status_code == 200
    assert client.get("/static/theme.js").status_code == 200

    # API CRUD cycle
    put_resp = client.put(
        "/api/applications/gupy_1",
        json={"status": "applied", "title": "Dev Python Jr", "company": "Acme", "note": "Enviado"},
    )
    assert put_resp.status_code == 200
    assert put_resp.headers["Cache-Control"] == "no-store"
    assert put_resp.get_json()["priority_evidence"]["score"] == 88

    fb_resp = client.post("/api/feedback", json={"job_id": "gupy_1", "outcome": "interview", "feedback": "Avançou"})
    assert fb_resp.status_code == 201

    assert client.put("/api/notes/gupy_1", json={"note": "Preparar FastAPI"}).status_code == 200
    assert client.put("/api/modalities/gupy_1", json={"modality": "remoto"}).status_code == 200
    assert client.delete("/api/modalities/gupy_1").status_code == 200
    assert client.get("/api/funnel-calibration").get_json()["with_frozen_evidence"] == 1


def test_public_proxy_requires_hmac_key_and_blocks_csrf(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    key = _new_access_key(data_dir / ".access_key")
    app = create_app(data_dir)
    client = app.test_client()

    proxy_headers = {"Cf-Connecting-Ip": "203.0.113.10"}
    assert client.get("/", headers=proxy_headers).status_code == 403
    assert client.get("/api/jobs", headers=proxy_headers).status_code == 401

    # Desktop-only endpoint blocked over proxy even with valid session.
    exchange = client.get(f"/?k={key}", headers=proxy_headers)
    assert exchange.status_code == 302
    assert "vagaxcore_access=" in exchange.headers["Set-Cookie"]
    assert client.post("/api/open-config", headers=proxy_headers).status_code == 403

    # Cross-site mutation blocked.
    csrf = client.put(
        "/api/applications/gupy_1",
        json={"status": "saved"},
        headers={**proxy_headers, "Sec-Fetch-Site": "cross-site"},
    )
    assert csrf.status_code == 403


def test_pure_python_respawn_command_has_no_shell() -> None:
    cmd_win, kwargs_win = build_respawn_command(["python.exe", "-m", "vagaxcore.cli", "serve"], platform_override="win32")
    assert "sh" not in cmd_win[0].lower()
    assert "-c" not in cmd_win
    assert "creationflags" in kwargs_win

    cmd_linux, kwargs_linux = build_respawn_command(["python3", "-m", "vagaxcore.cli", "serve"], platform_override="linux")
    assert "sh" not in cmd_linux[0].lower()
    assert "-c" not in cmd_linux
    assert kwargs_linux.get("start_new_session") is True


def test_safe_http_url_and_application_url_sanitization(tmp_path: Path) -> None:
    assert pipeline.safe_http_url("https://empresa.gupy.io/job/123") == "https://empresa.gupy.io/job/123"
    assert pipeline.safe_http_url("http://example.com/vaga") == "http://example.com/vaga"
    assert pipeline.safe_http_url("javascript:alert(1)") == ""
    assert pipeline.safe_http_url("data:text/html,<script>alert(1)</script>") == ""

    data_dir = _seed_data_dir(tmp_path)
    app = create_app(data_dir)
    client = app.test_client()
    resp = client.put(
        "/api/applications/gupy_1",
        json={"status": "saved", "title": "Teste", "url": "javascript:alert(1)"},
    )
    assert resp.status_code == 200
    assert resp.get_json()["url"] == ""


def test_local_desktop_blocks_cross_site_csrf(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    app = create_app(data_dir)
    client = app.test_client()

    # Cross-site browser signals blocked even on local loopback.
    assert (
        client.post("/api/open-config", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    )
    assert (
        client.put(
            "/api/applications/gupy_1",
            json={"status": "saved"},
            headers={"Origin": "https://evil.example"},
        ).status_code
        == 403
    )

    # Same-origin local requests keep working.
    same_origin = client.put(
        "/api/applications/gupy_1",
        json={"status": "saved"},
        headers={"Origin": "http://localhost", "Sec-Fetch-Site": "same-origin"},
    )
    assert same_origin.status_code == 200


def test_template_auto_reload_respects_flag(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    app_default = create_app(data_dir)
    assert app_default.config["TEMPLATES_AUTO_RELOAD"] is True
    assert app_default.jinja_env.auto_reload is True

    app_disabled = create_app(data_dir, auto_reload_templates=False)
    assert app_disabled.config["TEMPLATES_AUTO_RELOAD"] is False
    assert app_disabled.jinja_env.auto_reload is False


def test_application_update_validation_error_uses_static_message(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    app = create_app(data_dir)
    client = app.test_client()
    resp = client.put(
        "/api/applications/gupy_1",
        json={"status": "saved", "note": 12345},
    )
    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Dados de candidatura inválidos."}


def test_vagas_renders_priority_sort_controls_and_multicity_badge(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    out_dir = data_dir / "output"
    write_json(
        out_dir / "jobs.json",
        [
            {
                "id": "gupy_1",
                "source": "Gupy",
                "title": "Dev Python Jr",
                "company": "Acme",
                "location": "São Paulo, SP",
                "modality": "hibrido",
                "modality_label": "Híbrida",
                "track": "backend",
                "track_label": "Backend",
                "score": 88,
                "technical": 36,
                "role": 20,
                "location_score": 20,
                "seniority": 15,
                "covered_terms": ["Python"],
                "gaps": [],
                "freshness_date": "2026-12-19",
                "deadline_days": 5,
                "multi_city_locations": ["Campinas, SP", "Curitiba, PR"],
                "is_recommended": True,
                "is_internship": False,
                "role_html": "Python e Docker",
            }
        ],
    )
    app = create_app(data_dir)
    html = app.test_client().get("/vagas").get_data(as_text=True)
    assert 'id="f-sort"' in html
    assert 'value="priority"' in html
    assert "/static/job_priority.js" in html
    assert "+2 cidade(s)" in html
    assert "Campinas, SP" in html


def test_dns_rebinding_host_header_blocked_by_default(tmp_path: Path) -> None:
    data_dir = _seed_data_dir(tmp_path)
    app = create_app(data_dir)
    client = app.test_client()

    # Unknown Host headers are blocked by default on both reads and mutations.
    for bad_host in ("evil.attacker.example:7433", "127.0.0.1.nip.io:7433"):
        assert client.get("/", headers={"Host": bad_host}).status_code == 403
        assert client.get("/api/jobs", headers={"Host": bad_host}).status_code == 403
        assert (
            client.put(
                "/api/applications/gupy_1",
                json={"status": "saved"},
                headers={"Host": bad_host},
            ).status_code
            == 403
        )

    # Loopback hosts remain allowed.
    for good_host in ("localhost:7433", "127.0.0.1:7433", "[::1]:7433"):
        assert client.get("/api/jobs", headers={"Host": good_host}).status_code == 200

    # Numeric private LAN IPs are allowed only when allow_lan_ips=True, while DNS names stay blocked.
    lan_app = create_app(data_dir, allow_lan_ips=True)
    lan_client = lan_app.test_client()
    assert lan_client.get("/api/jobs", headers={"Host": "192.168.1.50:7435"}).status_code == 200
    assert lan_client.get("/api/jobs", headers={"Host": "evil.attacker.example:7435"}).status_code == 403
    assert (
        lan_client.get(
            "/api/jobs",
            headers={"Host": "192.168.1.50:7435", "Cf-Connecting-Ip": "203.0.113.10"},
        ).status_code
        == 403
    )

    # Explicit server.allowed_hosts allows that exact hostname and blocks others.
    cfg_path = data_dir / "config.yml"
    cfg_text = cfg_path.read_text(encoding="utf-8")
    cfg_path.write_text(
        cfg_text.replace("  allow_lan: false", '  allow_lan: false\n  allowed_hosts:\n    - "mybox.tailnet.ts.net"'),
        encoding="utf-8",
    )
    tail_app = create_app(data_dir)
    tail_client = tail_app.test_client()
    assert (
        tail_client.get("/health", headers={"Host": "mybox.tailnet.ts.net"}).status_code == 200
    )
    assert (
        tail_client.get("/health", headers={"Host": "other.tailnet.ts.net"}).status_code == 403
    )
