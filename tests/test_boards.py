import io
import json

import pymupdf

from backend.models import Board, BoardOp
from conftest import H, login_as, make_user


def _world(app):
    ids = {"prof": make_user(app, "prof", "professor"),
           "ali": make_user(app, "ali", "student", class_name="2BAC 1", school="L"),
           "sara": make_user(app, "sara", "student", class_name="2BAC 1", school="L"),
           "omar": make_user(app, "omar", "student", class_name="2BAC 9", school="Z")}
    c = {n: login_as(app, n) for n in ids}
    cls = c["prof"].post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    for n in ("ali", "sara"):
        c[n].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    return ids, c, cls


STROKE = {"kind": "stroke", "data": {"tool": "pen", "color": "#ff0000", "size": 4, "points": [[10, 10], [50, 60, 0.5]]}}


def test_class_board_access_and_teacher_control(app):
    ids, c, cls = _world(app)
    b = c["prof"].post("/api/boards", json={"title": "Synapse", "class_id": cls["id"]}).json["board"]
    assert b["role"] == "host" and b["settings"]["students_can_draw"] is False and len(b["pages"]) == 1
    page = b["pages"][0]["id"]
    # students of the class see it read-only; others don't even see it exists
    got = c["ali"].get(f"/api/boards/{b['id']}").json["board"]
    assert got["role"] == "member" and got["can_draw"] is False
    assert c["omar"].get(f"/api/boards/{b['id']}").status_code == 404
    assert [x["id"] for x in c["ali"].get("/api/boards").json["boards"]] == [b["id"]]
    assert c["omar"].get("/api/boards").json["boards"] == []
    assert c["ali"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]}).status_code == 403
    # a student cannot create a board in a class, nor change settings
    assert c["ali"].post("/api/boards", json={"class_id": cls["id"]}).status_code == 403
    assert c["ali"].patch(f"/api/boards/{b['id']}", json={"settings": {"students_can_draw": True}}).status_code == 403
    # the teacher allows one student to draw
    c["prof"].patch(f"/api/boards/{b['id']}", json={"settings": {"drawers": [ids["ali"]]}})
    assert c["ali"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]}).status_code == 201
    assert c["sara"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]}).status_code == 403
    # lock = nobody but the host
    c["prof"].patch(f"/api/boards/{b['id']}", json={"settings": {"locked": True, "students_can_draw": True}})
    assert c["ali"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]}).status_code == 403
    assert c["prof"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]}).status_code == 201


def test_ops_validation_undo_and_clear(app):
    ids, c, cls = _world(app)
    b = c["prof"].post("/api/boards", json={"class_id": cls["id"]}).json["board"]
    c["prof"].patch(f"/api/boards/{b['id']}", json={"settings": {"students_can_draw": True}})
    page = b["pages"][0]["id"]
    url = f"/api/boards/{b['id']}/ops"
    for bad in ({"kind": "stroke", "data": {"points": [[1e9, 0]]}}, {"kind": "stroke", "data": {"color": "red", "points": [[1, 1]]}},
                {"kind": "shape", "data": {"shape": "star", "x1": 0, "y1": 0, "x2": 1, "y2": 1}},
                {"kind": "text", "data": {"x": 1, "y": 1, "text": "  "}}, {"kind": "eval", "data": {}},
                {"kind": "stroke", "data": {"points": [[float("nan"), 1]]}}):
        assert c["ali"].post(url, data=json.dumps({"page_id": page, "ops": [bad]}).replace("NaN", "NaN"),
                             content_type="application/json").status_code == 400, bad
    r = c["ali"].post(url, json={"page_id": page, "ops": [{**STROKE, "cid": "a1"},
                                                          {"kind": "text", "cid": "a2", "data": {"x": 100, "y": 100, "text": "<b>ATP</b>", "size": 30}}]}).json["ops"]
    assert [o["cid"] for o in r] == ["a1", "a2"] and r[1]["data"]["text"] == "<b>ATP</b>"   # stored as data, drawn as text
    mine = r[0]["id"]
    prof_op = c["prof"].post(url, json={"page_id": page, "ops": [STROKE]}).json["ops"][0]["id"]
    assert c["ali"].post(url, json={"page_id": page, "ops": [{"kind": "undo", "data": {"target": prof_op}}]}).status_code == 403
    assert c["ali"].post(url, json={"page_id": page, "ops": [{"kind": "undo", "data": {"target": mine}}]}).status_code == 201
    assert c["ali"].post(url, json={"page_id": page, "ops": [{"kind": "clear", "data": {}}]}).status_code == 403
    assert c["prof"].post(url, json={"page_id": page, "ops": [{"kind": "clear", "data": {}}]}).status_code == 201
    # another board's page id is refused
    other = c["prof"].post("/api/boards", json={}).json["board"]
    assert c["prof"].post(url, json={"page_id": other["pages"][0]["id"], "ops": [STROKE]}).status_code == 404


def test_live_stream_and_cursors(app):
    ids, c, cls = _world(app)
    b = c["prof"].post("/api/boards", json={"class_id": cls["id"]}).json["board"]
    page = b["pages"][0]["id"]
    c["prof"].post(f"/api/boards/{b['id']}/ops", json={"page_id": page, "ops": [STROKE]})
    c["prof"].post(f"/api/boards/{b['id']}/cursor", json={"x": 200, "y": 300, "page": page, "laser": True})
    body = c["ali"].get(f"/api/boards/{b['id']}/stream?seconds=0&after=0").get_data(as_text=True)
    events = [json.loads(line[6:]) for line in body.splitlines() if line.startswith("data: ")]
    kinds = {e["type"] for e in events}
    assert "ops" in kinds and "cursors" in kinds
    cur = [e for e in events if e["type"] == "cursors"][0]["cursors"]
    assert list(cur.values())[0]["laser"] is True and list(cur.values())[0]["name"] == "Prof"
    assert c["omar"].get(f"/api/boards/{b['id']}/stream?seconds=0").status_code == 404


def test_import_pdf_image_docx_and_pages(app, tmp_path):
    ids, c, cls = _world(app)
    b = c["prof"].post("/api/boards", json={"title": "Cours"}).json["board"]
    doc = pymupdf.open()
    for t in ("Page un", "Page deux"):
        doc.new_page().insert_text((72, 72), t)
    pdf = doc.tobytes()
    r = c["prof"].post(f"/api/boards/{b['id']}/import", headers=H, content_type="multipart/form-data",
                       data={"file": (io.BytesIO(pdf), "cours.pdf")})
    assert r.status_code == 201 and len(r.json["pages"]) == 3 and len(r.json["created"]) == 2
    bg = r.json["pages"][1]["bg_url"]
    img = c["prof"].get(bg)
    assert img.status_code == 200 and img.data[:3] == b"\xff\xd8\xff"         # re-encoded JPEG
    assert c["omar"].get(bg).status_code == 404
    bad = c["prof"].post(f"/api/boards/{b['id']}/import", headers=H, content_type="multipart/form-data",
                         data={"file": (io.BytesIO(b"<svg onload=alert(1)>"), "x.svg")})
    assert bad.status_code == 400
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                                         '<w:body><w:p><w:r><w:t>La mitose</w:t></w:r></w:p></w:body></w:document>')
    r = c["prof"].post(f"/api/boards/{b['id']}/import", headers=H, content_type="multipart/form-data",
                       data={"file": (io.BytesIO(buf.getvalue()), "cours.docx")})
    assert r.status_code == 201 and len(r.json["pages"]) == 4
    # pages: add, change background, delete (host)
    p = c["prof"].post(f"/api/boards/{b['id']}/pages", json={"background": "grid"}).json["page"]
    assert p["background"] == "grid"
    assert c["prof"].patch(f"/api/boards/{b['id']}/pages/{p['id']}", json={"background": "dots"}).json["page"]["background"] == "dots"
    assert len(c["prof"].delete(f"/api/boards/{b['id']}/pages/{p['id']}").json["pages"]) == 4


def test_duplicate_keeps_drawing_and_remaps_undo(app):
    ids, c, cls = _world(app)
    b = c["prof"].post("/api/boards", json={"class_id": cls["id"]}).json["board"]
    page = b["pages"][0]["id"]
    url = f"/api/boards/{b['id']}/ops"
    a = c["prof"].post(url, json={"page_id": page, "ops": [STROKE, STROKE]}).json["ops"]
    c["prof"].post(url, json={"page_id": page, "ops": [{"kind": "erase", "data": {"ids": [a[0]["id"]]}}]})
    copy = c["ali"].post(f"/api/boards/{b['id']}/duplicate").json["board"]
    got = c["ali"].get(f"/api/boards/{copy['id']}").json["board"]
    assert got["role"] == "host" and len(got["ops"]) == 3
    erase = [o for o in got["ops"] if o["kind"] == "erase"][0]
    assert erase["data"]["ids"] == [got["ops"][0]["id"]]
    assert c["prof"].get(f"/api/boards/{copy['id']}").status_code == 404           # it's ali's own copy
    assert c["ali"].delete(f"/api/boards/{b['id']}").status_code == 403
    with app.app_context():
        assert Board.query.count() == 2 and BoardOp.query.count() == 6


def test_room_board_for_calls(app):
    ids, c, cls = _world(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}).json["room"]
    assert c["ali"].get(f"/api/boards/room/{room['id']}").json["board"] is None
    b = c["ali"].post("/api/boards", json={"title": "Appel", "room_id": room["id"]}).json["board"]
    assert c["sara"].get(f"/api/boards/room/{room['id']}").json["board"]["id"] == b["id"]
    assert c["sara"].get(f"/api/boards/{b['id']}").json["board"]["can_draw"] is True        # peers draw together
    assert c["omar"].get(f"/api/boards/room/{room['id']}").status_code == 404
    assert c["omar"].post("/api/boards", json={"room_id": room["id"]}).status_code == 404
    body = c["sara"].get("/api/messages/stream?seconds=0&after=0.0").get_data(as_text=True)
    assert '"type": "board"' in body
