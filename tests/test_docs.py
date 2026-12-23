"""Phase 5: document center (search, favorites, filters) and private personal files."""
import io
import zipfile

from conftest import H, login_as, make_pdf, make_user
from test_api import PHOTO_TEXT, upload


def _docx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml",
                   '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
                   + "".join(f"<w:p><w:r><w:t>{line}</w:t></w:r></w:p>" for line in text.split("\n"))
                   + "</w:body></w:document>")
    return buf.getvalue()


def test_document_search_and_favorites(app, admin_client, tmp_path):
    pdf = make_pdf(tmp_path / "c.pdf", [PHOTO_TEXT, "La glycolyse se déroule dans le hyaloplasme. " * 6])
    doc = upload(admin_client, pdf, title="Cours énergie").json["document"]
    admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"verified": True, "published": True}, headers=H)
    anon = app.test_client()
    found = anon.get("/api/library/documents?q=glycolyse").json["documents"]
    assert [d["id"] for d in found] == [doc["id"]] and found[0]["matches"][0]["page"] == 2
    assert "glycolyse" in found[0]["matches"][0]["excerpt"].lower()
    assert anon.get("/api/library/documents?q=tectonique").json["documents"] == []
    assert anon.post(f"/api/documents/{doc['id']}/favorite", headers=H).status_code == 401
    make_user(app, "lina", "student")
    lina = login_as(app, "lina")
    assert lina.post(f"/api/documents/{doc['id']}/favorite", headers=H).json["favorite"]
    assert [d["id"] for d in lina.get("/api/library/documents?favorites=1").json["documents"]] == [doc["id"]]
    lina.delete(f"/api/documents/{doc['id']}/favorite", headers=H)
    assert lina.get("/api/library/documents?favorites=1").json["documents"] == []


def test_personal_files_private_docx_pdf(app, tmp_path):
    make_user(app, "yo", "student")
    make_user(app, "zak", "student")
    yo, zak = login_as(app, "yo"), login_as(app, "zak")
    data = {"file": (io.BytesIO(_docx("Résumé de la méiose\nAnaphase I : homologues")), "resume.docx")}
    r = yo.post("/api/my-files", data=data, headers=H, content_type="multipart/form-data")
    assert r.status_code == 201, r.json
    f = r.json["file"]
    assert f["kind"] == "docx" and f["method"] == "docx_text" and f["text_chars"] > 20
    pdf = make_pdf(tmp_path / "p.pdf", [PHOTO_TEXT])
    with open(pdf, "rb") as fh:
        r2 = yo.post("/api/my-files", data={"file": (fh, "cours.pdf")}, headers=H, content_type="multipart/form-data")
    assert r2.status_code == 201 and r2.json["file"]["method"] == "pdf_text"
    bad = yo.post("/api/my-files", data={"file": (io.BytesIO(b"MZ\x90 not a doc"), "x.exe")}, headers=H, content_type="multipart/form-data")
    assert bad.status_code == 400
    assert len(yo.get("/api/my-files").json["files"]) == 2
    assert zak.get("/api/my-files").json["files"] == []
    for url in (f"/api/my-files/{f['id']}/file", f"/api/my-files/{f['id']}/text"):
        assert zak.get(url).status_code == 404
    assert zak.delete(f"/api/my-files/{f['id']}", headers=H).status_code == 404
    assert "méiose" in yo.get(f"/api/my-files/{f['id']}/text").json["text"]
    content = yo.get(f"/api/my-files/{r2.json['file']['id']}/file")
    assert content.status_code == 200 and content.data[:4] == b"%PDF" and "no-store" in content.headers["Cache-Control"]
    att = yo.post(f"/api/my-files/{f['id']}/ask", headers=H)
    assert att.status_code == 201 and att.json["attachment"]["text_chars"] > 20
    assert yo.delete(f"/api/my-files/{f['id']}", headers=H).status_code == 200
    assert len(yo.get("/api/my-files").json["files"]) == 1


def test_docx_rejects_entity_tricks():
    import pytest
    from backend.services.docx_text import DocxError, extract_docx
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')
    with pytest.raises(DocxError):
        extract_docx(buf.getvalue())
