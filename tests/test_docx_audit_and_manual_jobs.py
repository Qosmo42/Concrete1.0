"""Tests for .docx CV extraction, local readability audit, and manual job analyzer."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest

from vagaxcore import pipeline
from vagaxcore.core.config import load_pack
from vagaxcore.core.storage import read_json
from vagaxcore.onboarding.cv_parser import audit_cv_readability, extract_cv_text, inspect_cv_file
from vagaxcore.web.server import create_app


def _make_docx_bytes(xml_body: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", xml_body.encode("utf-8"))
    return buf.getvalue()


def _wrap_paragraphs(lines: list[str], *, with_table: bool = False, with_textbox: bool = False) -> str:
    paras = "".join(f"<w:p><w:r><w:t>{line}</w:t></w:r></w:p>" for line in lines)
    extra = ""
    if with_table:
        extra += "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Tabela</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"
    if with_textbox:
        extra += "<w:txbxContent><w:p><w:r><w:t>Caixa</w:t></w:r></w:p></w:txbxContent>"
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{paras}{extra}</w:body></w:document>"
    )


def test_docx_extraction_clean_table_corrupt_and_xxe(tmp_path: Path) -> None:
    lines = [
        "Camila Andrade",
        "camila@example.com | linkedin.com/in/camila | behance.net/camila",
        "Experiência Profissional",
        "Designer UX/UI Júnior na Empresa Exemplo durante 2 anos.",
        "Criou interfaces no Figma, manteve Design System e aumentou em 30% a conclusão de fluxos.",
        "Conduziu testes de usabilidade e entregou protótipos interativos para times de produto.",
        "Formação",
        "Bacharelado em Design Gráfico (2025).",
        "Competências",
        "Figma, Design System, Illustrator, Photoshop, InDesign, Tipografia, Grid, Prototipagem.",
        "Projetos extras com identidade visual, editorial, wireframes e acessibilidade digital.",
    ]
    clean_docx = tmp_path / "clean.docx"
    clean_docx.write_bytes(_make_docx_bytes(_wrap_paragraphs(lines)))

    pack = load_pack("design-br")
    inspected = inspect_cv_file(clean_docx, pack)
    assert "figma" in {s.lower() for s in inspected["match"]["skills"]}
    audit = inspected["audit"]
    assert audit["has_tables"] is False
    assert audit["has_textboxes"] is False
    by_key = {c["key"]: c["status"] for c in audit["checks"]}
    assert by_key["sections"] == "ok"
    assert by_key["contact_links"] == "ok"
    assert by_key["formatting"] == "ok"
    assert by_key["concrete_evidence"] == "ok"

    # Table and textbox warnings
    table_docx = tmp_path / "table.docx"
    table_docx.write_bytes(_make_docx_bytes(_wrap_paragraphs(lines, with_table=True, with_textbox=True)))
    table_audit = inspect_cv_file(table_docx, pack)["audit"]
    assert table_audit["has_tables"] is True
    assert table_audit["has_textboxes"] is True
    table_by_key = {c["key"]: c["status"] for c in table_audit["checks"]}
    assert table_by_key["formatting"] == "warn"

    # Corrupt zip
    bad_docx = tmp_path / "bad.docx"
    bad_docx.write_bytes(b"not a zip archive")
    with pytest.raises(ValueError):
        extract_cv_text(bad_docx)

    # XXE DOCTYPE rejection
    xxe_docx = tmp_path / "xxe.docx"
    xxe_xml = '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe "bad">]><w:document/>'
    xxe_docx.write_bytes(_make_docx_bytes(xxe_xml))
    with pytest.raises(ValueError):
        extract_cv_text(xxe_docx)


def test_parse_cv_endpoint_accepts_docx_and_returns_audit(tmp_path: Path) -> None:
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    docx_bytes = _make_docx_bytes(
        _wrap_paragraphs(
            [
                "Alex Silva",
                "alex@example.com | github.com/alex",
                "Experiência",
                "Desenvolvedor Python com FastAPI, PostgreSQL e Docker.",
                "Formação",
                "Ciência da Computação.",
                "Competências",
                "Python, FastAPI, SQL, PostgreSQL, Docker, Git.",
            ]
        )
    )
    resp = client.post(
        "/api/setup/parse-cv",
        data={"pack": "tech-br", "cv": (io.BytesIO(docx_bytes), "curriculo.docx")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    payload = resp.get_json()
    assert "python" in {s.lower() for s in payload["skills"]}
    assert "audit" in payload
    assert payload["audit"]["total_count"] == 5

    # Readability audit warns when text is tiny
    tiny_audit = audit_cv_readability("Currículo curto", pack=load_pack("tech-br"))
    assert {c["key"]: c["status"] for c in tiny_audit["checks"]}["text_extraction"] == "warn"


def test_manual_job_analyze_and_save_persists_across_rerender(tmp_path: Path) -> None:
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    # Before config.yml exists -> 400
    missing_cfg = client.post(
        "/api/jobs/analyze",
        json={"title": "UX/UI Designer Júnior", "description": "Figma e Design System"},
    )
    assert missing_cfg.status_code == 400

    # Configure Design persona
    setup = client.post(
        "/api/setup",
        json={
            "pack": "design-br",
            "display_name": "Camila Andrade",
            "target_levels": ["junior"],
            "city": "Belo Horizonte",
            "state_code": "MG",
            "tracks": ["ux_ui"],
            "skills": ["Figma", "Design System", "Prototipagem"],
        },
    )
    assert setup.status_code == 200

    # Analyze without saving
    bad_payload = client.post("/api/jobs/analyze", json={"title": "", "description": ""})
    assert bad_payload.status_code == 400

    preview = client.post(
        "/api/jobs/analyze",
        json={
            "title": "UX/UI Designer Júnior",
            "company": "Estúdio Exemplo",
            "location": "Remoto",
            "modality": "remoto",
            "url": "https://example.com/vaga/ux",
            "description": (
                "Buscamos pessoa para atuar com Figma e Design System. "
                "Diferencial: Google Analytics, copywriting e envio de portfólio (Behance)."
            ),
        },
    )
    assert preview.status_code == 200
    p_job = preview.get_json()["job"]
    assert p_job["score"] >= 75
    assert "portfolio" in {b["key"] for b in p_job["info_badges"]}
    assert "social_media_metrics" in {a["key"] for a in p_job["scope_alerts"]}
    assert not (tmp_path / pipeline.MANUAL_JOBS_FILE).exists()

    # Save manual job and add to Kanban
    saved = client.post(
        "/api/jobs/manual",
        json={
            "title": "UX/UI Designer Júnior",
            "company": "Estúdio Exemplo",
            "location": "Remoto",
            "modality": "remoto",
            "url": "https://example.com/vaga/ux",
            "description": "Atuação com Figma, Design System e portfólio.",
            "add_to_kanban": True,
        },
    )
    assert saved.status_code == 201
    s_job = saved.get_json()["job"]
    assert s_job["id"].startswith("manual_")
    assert (tmp_path / pipeline.MANUAL_JOBS_FILE).exists()

    apps = read_json(tmp_path / "applications.json", {})
    assert apps[s_job["id"]]["status"] == "saved"

    # Survives rerender and appears on /vagas
    pipeline.run_pipeline(tmp_path, rerender=True, open_browser=False)
    vagas_html = client.get("/vagas").get_data(as_text=True)
    assert "UX/UI Designer Júnior" in vagas_html
    assert "Estúdio Exemplo" in vagas_html
    assert "btn-open-manual-job" in vagas_html

    hoje_html = client.get("/").get_data(as_text=True)
    assert "+ Analisar vaga" in hoje_html


_W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


@pytest.mark.parametrize("encoding", ["utf-8", "utf-16"])
def test_docx_with_doctype_is_refused_in_any_encoding(tmp_path: Path, encoding: str) -> None:
    xml = (
        f'<?xml version="1.0" encoding="{encoding}"?><!DOCTYPE d [<!ENTITY a "x">]>'
        f"<w:document {_W}><w:body><w:p><w:r><w:t>&a;</w:t></w:r></w:p></w:body></w:document>"
    )
    path = tmp_path / "cv.docx"
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("word/document.xml", xml.encode(encoding))
    with pytest.raises(ValueError, match="não permitidas"):
        extract_cv_text(path)


def test_docx_text_box_is_read_once_and_tabs_and_breaks_split_words(tmp_path: Path) -> None:
    mc = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'
    box = "<w:txbxContent><w:p><w:r><w:t>Figma</w:t></w:r></w:p></w:txbxContent>"
    xml = (
        f"<w:document {_W} {mc}><w:body>"
        "<w:p><w:r><w:t>Python</w:t><w:tab/><w:t>Java</w:t><w:br/><w:t>SQL</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>Antes</w:t></w:r><w:r><mc:AlternateContent>"
        f"<mc:Choice>{box}</mc:Choice><mc:Fallback>{box}</mc:Fallback>"
        "</mc:AlternateContent></w:r></w:p></w:body></w:document>"
    )
    path = tmp_path / "cv.docx"
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("word/document.xml", xml)
    assert extract_cv_text(path).split() == ["Python", "Java", "SQL", "Antes", "Figma"]


def test_kanban_origin_and_referred_by_persistence(tmp_path: Path) -> None:
    app = create_app(tmp_path, include_entry_points=False)
    client = app.test_client()

    setup = client.post(
        "/api/setup",
        json={
            "pack": "tech-br",
            "display_name": "Alex Silva",
            "target_levels": ["junior"],
            "city": "São Paulo",
            "state_code": "SP",
            "tracks": ["backend"],
            "skills": ["Python", "SQL"],
        },
    )
    assert setup.status_code == 200

    saved = client.post(
        "/api/jobs/manual",
        json={
            "title": "Desenvolvedor Python Júnior",
            "company": "Empresa Exemplo",
            "location": "Remoto",
            "modality": "remoto",
            "url": "https://example.com/vaga/1",
            "description": "Python, SQL e APIs REST.",
            "origin": "indicacao",
            "referred_by": "Ana (time de Dados)",
            "add_to_kanban": True,
        },
    )
    assert saved.status_code == 201
    job_id = saved.get_json()["job"]["id"]

    apps = client.get("/api/applications").get_json()
    assert apps[job_id]["origin"] == "indicacao"
    assert apps[job_id]["referred_by"] == "Ana (time de Dados)"

    updated = client.put(
        f"/api/applications/{job_id}",
        json={
            "status": "interview",
            "origin": "networking",
            "referred_by": "Bruno (comunidade)",
        },
    )
    assert updated.status_code == 200
    assert updated.get_json()["origin"] == "networking"
    assert updated.get_json()["referred_by"] == "Bruno (comunidade)"

    # Saving the job again without these fields must not erase them.
    again = client.post(
        "/api/jobs/manual",
        json={
            "title": "Desenvolvedor Python Júnior",
            "company": "Empresa Exemplo",
            "location": "Remoto",
            "modality": "remoto",
            "url": "https://example.com/vaga/1",
            "description": "Python, SQL, APIs REST e Docker.",
            "origin": "",
            "referred_by": "",
            "add_to_kanban": True,
        },
    )
    assert again.get_json()["job"]["id"] == job_id
    kept = client.get("/api/applications").get_json()[job_id]
    assert kept["origin"] == "networking"
    assert kept["referred_by"] == "Bruno (comunidade)"

    cand_html = client.get("/candidaturas").get_data(as_text=True)
    assert "Origem / canal" in cand_html
    assert "Quem indicou / contato" in cand_html
    assert "origin-summary" in cand_html

    vagas_html = client.get("/vagas").get_data(as_text=True)
    assert 'id="mj-origin"' in vagas_html
    assert 'id="mj-referred-by"' in vagas_html
