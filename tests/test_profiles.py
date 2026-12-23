import io

import pymupdf

from conftest import H, login_as, make_user


def _png(w=40, h=30, color=(0.2, 0.6, 0.9)):
    doc = pymupdf.open()
    page = doc.new_page(width=w, height=h)
    page.draw_rect(page.rect, color=color, fill=color)
    return page.get_pixmap().tobytes("png")


def _people(app):
    ids = {"amal": make_user(app, "amal", "student", class_name="2BAC 1", school="Lycée A"),
           "yous": make_user(app, "yous", "student", class_name="2BAC 1", school="Lycée A"),
           "far": make_user(app, "far", "student", class_name="2BAC 4", school="Lycée Z"),
           "prof": make_user(app, "prof", "professor")}
    return ids, {n: login_as(app, n) for n in ids}


def test_customization_is_validated_server_side(app):
    _, c = _people(app)
    a = c["amal"]
    p = a.patch("/api/profile/customization", json={"theme": "ocean", "frame": "helix", "accent": "#ff00aa",
                                                     "sections": ["badges", "stats"], "hidden_stats": ["average", "nope"],
                                                     "badge_layout": "showcase", "bio": "J'adore la génétique 🧬"}).json["profile"]
    cu = p["customization"]
    assert cu["theme"] == "ocean" and cu["frame"] == "helix" and cu["accent"] == "#ff00aa"
    assert cu["sections"][:2] == ["badges", "stats"] and len(cu["sections"]) == 5
    assert cu["hidden_stats"] == ["average"] and p["bio"].startswith("J'adore")
    for bad in ({"theme": "x"}, {"accent": "red; background:url(//evil)"}, {"frame": "<script>"},
                {"sections": ["stats", "stats"]}, {"visibility": "everyone"}):
        assert a.patch("/api/profile/customization", json=bad).status_code == 400, bad
    assert len(a.get("/api/profile/catalog").json["themes"]) >= 6


def test_visibility_rules(app):
    _, c = _people(app)
    # default "classmates": same class + school sees it, a stranger does not
    assert c["yous"].get("/api/profiles/amal").status_code == 200
    assert c["far"].get("/api/profiles/amal").status_code == 404
    assert c["prof"].get("/api/profiles/amal").status_code == 200          # teachers see students
    assert app.test_client().get("/api/profiles/amal").status_code == 401   # members only
    c["amal"].patch("/api/profile/customization", json={"visibility": "private"})
    assert c["yous"].get("/api/profiles/amal").status_code == 404
    c["amal"].patch("/api/profile/customization", json={"visibility": "public"})
    assert c["far"].get("/api/profiles/amal").status_code == 200
    assert c["far"].get("/api/profiles/prof").status_code == 200           # staff profiles are open to members
    assert c["far"].get("/api/profiles/ghost").status_code == 404


def test_hidden_stats_are_hidden_from_others_but_not_owner(app):
    _, c = _people(app)
    c["amal"].patch("/api/profile/customization", json={"hidden_stats": ["average", "streak"], "visibility": "public"})
    other = c["far"].get("/api/profiles/amal").json["profile"]["stats"]
    assert other["average"] is None and other["streak"] is None and other["lessons"] == 0
    mine = c["amal"].get("/api/profile/me").json["profile"]["stats"]
    assert mine["streak"] == 0


def test_photo_and_cover_upload_reencoded_and_private(app):
    ids, c = _people(app)
    a = c["amal"]
    r = a.post("/api/profile/photo", headers=H, content_type="multipart/form-data",
               data={"file": (io.BytesIO(_png()), "moi.png")})
    assert r.status_code == 200
    url = r.json["profile"]["photo_url"]
    img = c["yous"].get(url)
    assert img.status_code == 200 and img.data[:3] == b"\xff\xd8\xff"       # JPEG (re-encoded)
    assert c["far"].get(url).status_code == 404                            # not allowed to see amal
    assert app.test_client().get(url).status_code == 404
    cov = a.post("/api/profile/cover", headers=H, content_type="multipart/form-data",
                 data={"file": (io.BytesIO(_png(400, 120)), "c.png")}).json["profile"]["cover_url"]
    assert c["yous"].get(cov).status_code == 200 and c["far"].get(cov).status_code == 404
    for payload in (b'<svg onload="alert(1)"/>', b"GIF89a....", b"%PDF-1.4"):
        assert a.post("/api/profile/photo", headers=H, content_type="multipart/form-data",
                      data={"file": (io.BytesIO(payload), "x.png")}).status_code == 400
    assert a.delete("/api/profile/photo").json["profile"]["photo_url"] is None


def test_profile_cannot_be_used_to_escalate(app):
    _, c = _people(app)
    c["amal"].patch("/api/profile/customization", json={"role": "admin", "is_active": False, "username": "root"})
    me = c["amal"].get("/api/auth/me").json["user"]
    assert me["role"] == "student" and me["username"] == "amal" and me["is_active"]
