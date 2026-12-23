"""v7: site customisation, student's scientific work (sci items), PDF page rendering."""
import io

from conftest import H, login_as, make_pdf, make_user


def test_site_config_public_defaults(client):
    r = client.get("/api/site")
    assert r.status_code == 200
    assert r.json["site"]["brand_name"] == "Ilmova"
    assert r.json["site"]["show_ai"] is True


def test_site_config_admin_only_and_validated(app, client, admin_client):
    make_user(app, "eleve", "student")
    st = login_as(app, "eleve")
    assert st.put("/api/admin/site", json={"brand_name": "X"}, headers=H).status_code == 403
    assert admin_client.put("/api/admin/site", json={"brand_name": "X"}, headers={"X-SVT-Request": None}).status_code == 403   # CSRF header
    bad = admin_client.put("/api/admin/site", json={"accent": "red;}body{display:none"}, headers=H)
    assert bad.status_code == 400
    assert admin_client.put("/api/admin/site", json={"brand_name": ""}, headers=H).status_code == 400
    r = admin_client.put("/api/admin/site", json={"brand_name": "SVT Pro", "accent": "#10B981", "radius": 99,
                                                   "unknown": "ignored", "show_ai": False}, headers=H)
    assert r.status_code == 200
    site = client.get("/api/site").json["site"]
    assert site["brand_name"] == "SVT Pro" and site["accent"] == "#10b981" and site["radius"] == 26
    assert site["show_ai"] is False and "unknown" not in site
    assert admin_client.post("/api/admin/site/reset", headers=H).status_code == 200
    assert client.get("/api/site").json["site"]["brand_name"] == "Ilmova"


def test_sci_items_private_crud(app):
    make_user(app, "yo", "student")
    make_user(app, "zak", "student")
    yo, zak = login_as(app, "yo"), login_as(app, "zak")
    assert yo.post("/api/sci-items", json={"kind": "virus"}, headers=H).status_code == 400
    r = yo.post("/api/sci-items", json={"kind": "graph", "title": "Courbe O2",
                                         "data": {"series": [{"name": "O2", "points": [[0, 8], [5, 6]]}]}}, headers=H)
    assert r.status_code == 201
    iid = r.json["item"]["id"]
    assert yo.get("/api/sci-items?kind=graph").json["items"][0]["title"] == "Courbe O2"
    assert "data" not in yo.get("/api/sci-items").json["items"][0]
    assert yo.get(f"/api/sci-items/{iid}").json["item"]["data"]["series"][0]["name"] == "O2"
    assert zak.get(f"/api/sci-items/{iid}").status_code == 404
    assert zak.patch(f"/api/sci-items/{iid}", json={"title": "x"}, headers=H).status_code == 404
    assert zak.delete(f"/api/sci-items/{iid}", headers=H).status_code == 404
    assert yo.patch(f"/api/sci-items/{iid}", json={"title": "Courbe O₂ v2"}, headers=H).json["item"]["title"] == "Courbe O₂ v2"
    big = {"png": "x" * 1_600_000}
    assert yo.patch(f"/api/sci-items/{iid}", json={"data": big}, headers=H).status_code == 400
    assert yo.delete(f"/api/sci-items/{iid}", headers=H).status_code == 200
    assert yo.get("/api/sci-items").json["items"] == []


def test_pdf_page_render_owner_only(app, tmp_path):
    make_user(app, "yo", "student")
    make_user(app, "zak", "student")
    yo, zak = login_as(app, "yo"), login_as(app, "zak")
    pdf = make_pdf(tmp_path / "doc.pdf", ["Page un : glycolyse", "Page deux : Krebs"])
    with open(pdf, "rb") as fh:
        r = yo.post("/api/my-files", data={"file": (io.BytesIO(fh.read()), "doc.pdf")}, headers=H,
                    content_type="multipart/form-data")
    fid = r.json["file"]["id"]
    page = yo.get(f"/api/my-files/{fid}/page/2")
    assert page.status_code == 200 and page.mimetype == "image/png" and page.data[:4] == b"\x89PNG"
    assert yo.get(f"/api/my-files/{fid}/page/3").status_code == 404
    assert zak.get(f"/api/my-files/{fid}/page/1").status_code == 404


def test_migration_9_creates_table(app):
    from backend.extensions import db
    from sqlalchemy import inspect, text
    with app.app_context():
        assert "sci_item" in inspect(db.engine).get_table_names()
        assert db.session.execute(text("SELECT value FROM schema_meta WHERE key='version'")).scalar() == str(__import__("backend.migrations", fromlist=["LATEST"]).LATEST)
