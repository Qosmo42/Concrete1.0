"""v9.3: backups (create / download / import / verify / restore / automatic), maintenance, system."""
import io
import json
import zipfile
from datetime import datetime, timedelta, timezone

import pytest

from backend import create_app
from backend.config import TestConfig
from backend.extensions import db
from backend.models import Lesson, User
from backend.services import backups

from conftest import SvtClient, login_as, make_user

PWD = "correct-horse-battery"


@pytest.fixture()
def fapp(tmp_path):
    class Cfg(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'site.db'}"
        UPLOAD_DIR = str(tmp_path / "uploads")
        BACKUP_DIR = str(tmp_path / "backups")
    app = create_app(Cfg)
    app.test_client_class = SvtClient
    with app.app_context():
        u = User(username="admin", full_name="Super", role="super_admin", email="a@example.com")
        u.set_password(PWD)
        db.session.add(u)
        db.session.add(Lesson(title="Leçon A", content="x"))
        db.session.commit()
    (tmp_path / "uploads").mkdir(exist_ok=True)
    (tmp_path / "uploads" / "cours.pdf").write_bytes(b"%PDF-1.4 original")
    yield app
    with app.app_context():
        db.session.remove()
        db.engine.dispose()


def _admin(app):
    return login_as(app, "admin", PWD)


def test_create_list_download_verify(fapp):
    c = _admin(fapp)
    r = c.post("/api/admin/backups", json={"include_files": True, "label": "avant rentrée"})
    assert r.status_code == 201, r.json
    b = r.json["backup"]
    assert b["kind"] == "manuel" and b["files"] == 1 and b["label"] == "avant rentrée"
    st = c.get("/api/admin/backups").json
    assert st["available"] and st["backups"][0]["name"] == b["name"]
    dl = c.get(f"/api/admin/backups/{b['name']}/download")
    assert dl.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(dl.data))
    assert {"manifest.json", "svt_ai.db", "uploads/cours.pdf"} <= set(z.namelist())
    assert c.post(f"/api/admin/backups/{b['name']}/verify").json["ok"]
    assert c.get("/api/admin/backups/..%2F..%2Fetc%2Fpasswd/download").status_code == 404


def test_restore_brings_back_data_and_files(fapp, tmp_path):
    c = _admin(fapp)
    name = c.post("/api/admin/backups", json={}).json["backup"]["name"]
    with fapp.app_context():
        db.session.add(Lesson(title="Leçon B (après)"))
        Lesson.query.filter_by(title="Leçon A").one().title = "Leçon A modifiée"
        db.session.commit()
    (tmp_path / "uploads" / "cours.pdf").write_bytes(b"%PDF changed")
    assert c.post(f"/api/admin/backups/{name}/restore", json={"password": PWD}).status_code == 400       # no RESTAURER
    assert c.post(f"/api/admin/backups/{name}/restore", json={"password": "bad", "confirm": "RESTAURER"}).status_code == 403
    r = c.post(f"/api/admin/backups/{name}/restore", json={"password": PWD, "confirm": "restaurer"})
    assert r.status_code == 200, r.json
    assert r.json["restored_files"] == 1 and r.json["safety_backup"].startswith("svt-ai-avant-restauration-")
    with fapp.app_context():
        assert sorted(le.title for le in Lesson.query.all()) == ["Leçon A"]
    assert (tmp_path / "uploads" / "cours.pdf").read_bytes() == b"%PDF-1.4 original"
    kinds = {b["kind"] for b in _admin(fapp).get("/api/admin/backups").json["backups"]}
    assert {"manuel", "avant-restauration"} <= kinds


def test_import_rejects_bad_archives_and_accepts_good_one(fapp, tmp_path):
    c = _admin(fapp)

    def up(data, name="b.zip"):
        return c.post("/api/admin/backups/upload", data={"file": (io.BytesIO(data), name)}, content_type="multipart/form-data")
    assert up(b"not a zip").status_code == 400
    evil = io.BytesIO()
    with zipfile.ZipFile(evil, "w") as z:
        z.writestr("manifest.json", json.dumps({"format": "svt-ai-backup"}))
        z.writestr("svt_ai.db", b"x")
        z.writestr("../../evil.py", b"print(1)")
    r = up(evil.getvalue())
    assert r.status_code == 400 and "interdit" in r.json["error"]
    good = c.post("/api/admin/backups", json={"include_files": False}).json["backup"]["name"]
    raw = c.get(f"/api/admin/backups/{good}/download").data
    r = up(raw, "copie.zip")
    assert r.status_code == 201 and r.json["backup"]["kind"] == "importe"
    # tampered database -> SHA-256 mismatch
    src = zipfile.ZipFile(io.BytesIO(raw))
    bad = io.BytesIO()
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("manifest.json", src.read("manifest.json"))
        z.writestr("svt_ai.db", src.read("svt_ai.db") + b"tamper")
    assert "corrompue" in up(bad.getvalue()).json["error"]


def test_backups_are_super_admin_only_and_delete_needs_password(fapp):
    make_user(fapp, "adm", "admin")
    adm = login_as(fapp, "adm")
    assert adm.get("/api/admin/backups").status_code == 403
    assert adm.get("/api/admin/system").status_code == 200          # admins see system health
    c = _admin(fapp)
    name = c.post("/api/admin/backups", json={"include_files": False}).json["backup"]["name"]
    assert c.delete(f"/api/admin/backups/{name}", json={"password": "nope"}).status_code == 403
    assert c.delete(f"/api/admin/backups/{name}", json={"password": PWD}).status_code == 200
    assert not c.get("/api/admin/backups").json["backups"]


def test_automatic_backups_and_pruning(fapp):
    c = _admin(fapp)
    assert c.put("/api/admin/backups/settings", json={"auto": True, "every_hours": 1, "keep": 2, "include_files": False}).status_code == 200
    with fapp.app_context():
        t = datetime.now(timezone.utc)
        names = [backups.run_auto(t + timedelta(hours=h)) for h in (0, 0.5, 2, 4)]
        db.session.commit()
        assert names[0] and names[1] is None and names[2] and names[3]
        autos = [b for b in backups.list_backups() if b["kind"] == "auto"]
        assert len(autos) <= 2


def test_maintenance_mode_blocks_students_only(fapp):
    make_user(fapp, "eleve", "student")
    make_user(fapp, "prof", "professor")
    c = _admin(fapp)
    assert c.put("/api/admin/maintenance", json={"on": True, "message": "Mise à jour, retour à 18 h"}).status_code == 200
    s = login_as(fapp, "eleve")
    r = s.get("/api/learn/progress")
    assert r.status_code == 503 and r.json["maintenance"] and "18 h" in r.json["error"]
    assert s.get("/api/site").json["maintenance"]["on"] is True
    assert login_as(fapp, "prof").get("/api/admin/documents").status_code == 200
    c.put("/api/admin/maintenance", json={"on": False})
    assert s.get("/api/site").json["maintenance"]["on"] is False


def test_system_info_and_cleanup(fapp):
    c = _admin(fapp)
    info = c.get("/api/admin/system").json
    assert info["schema"] == info["schema_latest"] and info["db_size"] > 0 and info["services"]
    for task in ("notifications", "usage", "security", "attachments", "vacuum"):
        r = c.post("/api/admin/system/cleanup", json={"task": task})
        assert r.status_code == 200, (task, r.json)
    assert c.post("/api/admin/system/cleanup", json={"task": "rm -rf"}).status_code == 400
