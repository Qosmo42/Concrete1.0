"""v9.1: personal chat wallpaper image, dimming and "apply to all conversations"."""
import io

import pymupdf

from conftest import H, login_as, make_user


def _png(w=60, h=40):
    doc = pymupdf.open()
    page = doc.new_page(width=w, height=h)
    page.draw_rect(page.rect, color=(0.1, 0.5, 0.4), fill=(0.1, 0.5, 0.4))
    return page.get_pixmap().tobytes("png")


def _setup(app):
    ids = {"prof": make_user(app, "prof", "professor"),
           "ali": make_user(app, "ali", "student", class_name="2BAC 1", school="L"),
           "sara": make_user(app, "sara", "student", class_name="2BAC 1", school="L")}
    c = {n: login_as(app, n) for n in ids}
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}).json["room"]
    room2 = c["ali"].post("/api/messages/rooms", json={"user_id": ids["prof"]}).json["room"]
    return ids, c, room, room2


def _upload(client, data, name="fond.png"):
    return client.post("/api/messages/wallpaper", headers=H, content_type="multipart/form-data",
                       data={"file": (io.BytesIO(data), name)})


def test_custom_wallpaper_upload_is_private_and_reencoded(app):
    ids, c, room, _ = _setup(app)
    # "custom" cannot be chosen before an image exists
    assert c["ali"].patch(f"/api/messages/rooms/{room['id']}/prefs", json={"wallpaper": "custom"}).status_code == 400
    r = _upload(c["ali"], _png())
    assert r.status_code == 200 and r.json["wallpaper_url"].startswith("/api/messages/wallpaper")
    img = c["ali"].get("/api/messages/wallpaper")
    assert img.status_code == 200 and img.data[:3] == b"\xff\xd8\xff"            # always served as a fresh JPEG
    assert img.headers["Cache-Control"].startswith("private")
    assert c["sara"].get("/api/messages/wallpaper").status_code == 404            # nobody else sees it
    p = c["ali"].patch(f"/api/messages/rooms/{room['id']}/prefs", json={"wallpaper": "custom", "wallpaper_dim": 40}).json["prefs"]
    assert p["wallpaper"] == "custom" and p["wallpaper_dim"] == 40 and p["wallpaper_url"]
    # removing the image puts conversations back on the default background
    assert c["ali"].delete("/api/messages/wallpaper", headers=H).status_code == 200
    assert c["ali"].get(f"/api/messages/rooms/{room['id']}").json["room"]["prefs"]["wallpaper"] == "default"
    assert c["ali"].get("/api/messages/wallpaper").status_code == 404


def test_wallpaper_rejects_non_images_and_needs_login(app):
    ids, c, room, _ = _setup(app)
    for payload in (b"<svg onload=alert(1)></svg>", b"%PDF-1.4 x", b"GIF89a" + b"0" * 30):
        assert _upload(c["ali"], payload, "x.png").status_code == 400
    anon = app.test_client()
    assert anon.get("/api/messages/wallpaper").status_code == 401
    assert anon.post("/api/messages/wallpaper", headers=H).status_code in (401, 403)


def test_dim_validation_and_apply_to_all(app):
    ids, c, room, room2 = _setup(app)
    url = f"/api/messages/rooms/{room['id']}/prefs"
    for bad in (-1, 81, "30", True, 12.5):
        assert c["ali"].patch(url, json={"wallpaper_dim": bad}).status_code == 400
    p = c["ali"].patch(url, json={"wallpaper": "doodle", "wallpaper_dim": 20, "bubble_color": "#0f766e", "apply_all": True}).json["prefs"]
    assert p["wallpaper"] == "doodle"
    other = c["ali"].get(f"/api/messages/rooms/{room2['id']}").json["room"]["prefs"]
    assert other["wallpaper"] == "doodle" and other["wallpaper_dim"] == 20 and other["bubble_color"] == "#0f766e"
    # only MY settings changed: the other members keep theirs
    assert c["sara"].get(f"/api/messages/rooms/{room['id']}").json["room"]["prefs"]["wallpaper"] == "default"
    assert c["prof"].get(f"/api/messages/rooms/{room2['id']}").json["room"]["prefs"]["wallpaper"] == "default"
