"""A small "victim" world used by the security tests: every kind of private object, owned by
someone else than the attacker. Shared by tests/test_security.py and backend/cli security-audit."""
import io
import re

from conftest import H, login_as, make_user, make_pdf  # noqa: F401

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n" + b"0" * 64


def build(app, tmp_path):
    ids = {n: make_user(app, n, r) for n, r in [("prof", "professor"), ("victim", "student"),
                                                 ("attacker", "student"), ("prof2", "professor")]}
    c = {n: login_as(app, n) for n in ids}
    from backend.extensions import db
    from backend.models import Chapter, Question, Unit
    with app.app_context():
        u = Unit(slug="u", title="U", domain="biologie", position=1)
        db.session.add(u); db.session.flush()
        ch = Chapter(slug="c", title="Chapitre", unit_id=u.id, domain="biologie", published=True)
        db.session.add(ch); db.session.flush()
        for i in range(4):
            db.session.add(Question(chapter_id=ch.id, prompt=f"Q{i}", choices_json='["a","b"]', answer_json="[0]", published=True))
        db.session.commit()
        chapter_id = ch.id
    v, p = c["victim"], c["prof"]
    obj = {}
    cls = p.post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    v.post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    obj["class"], obj["class_room"] = cls["id"], cls["room_id"]
    post = p.post(f"/api/classes/{cls['id']}/posts", headers=H, content_type="multipart/form-data",
                  data={"kind": "resource", "title": "R", "file": (io.BytesIO(PDF), "r.pdf")}).json["post"]
    obj["post"] = post["id"]
    a = p.post(f"/api/classes/{cls['id']}/assignments", headers=H,
               json={"kind": "task", "title": "Devoir"}).json["assignment"]
    obj["assignment"] = a["id"]
    sub = v.post(f"/api/assignments/{a['id']}/submit", headers=H, content_type="multipart/form-data",
                 data={"text": "ma copie", "file": (io.BytesIO(PDF), "copie.pdf")}).json
    obj["submission"] = (sub.get("submission") or sub.get("assignment", {}).get("mine") or {}).get("id")
    room = v.post("/api/messages/rooms", json={"user_id": ids["prof"]}, headers=H).json["room"]
    obj["room"] = room["id"]
    m = v.post(f"/api/messages/rooms/{room['id']}/messages", headers=H, content_type="multipart/form-data",
               data={"body": "secret", "file": (io.BytesIO(PDF), "s.pdf")}).json["message"]
    obj["message"] = m["id"]
    obj["note"] = v.post("/api/notes", json={"title": "note privée", "body": "x"}, headers=H).json["note"]["id"]
    item = v.post("/api/plan/items", json={"title": "réviser", "day": "2026-12-10"}, headers=H).json
    obj["plan_item"] = (item.get("item") or {}).get("id")
    obj["sci_item"] = v.post("/api/sci-items", json={"kind": "drawing", "title": "dessin", "data": {"x": 1}},
                             headers=H).json["item"]["id"]
    pdf = make_pdf(tmp_path / "f.pdf", ["méiose et brassage " * 20])
    with open(pdf, "rb") as fh:
        obj["my_file"] = v.post("/api/my-files", data={"file": (fh, "f.pdf")}, headers=H,
                                content_type="multipart/form-data").json["file"]["id"]
    obj["live_quiz"] = (p.post(f"/api/classes/{cls['id']}/live-quiz", headers=H,
                               json={"chapter_id": chapter_id, "count": 2}).json.get("quiz") or {}).get("id")
    sess = v.get("/api/auth/sessions").json["sessions"]
    obj["session"] = sess[0]["id"]
    obj["user_victim"], obj["user_prof"] = ids["victim"], ids["prof"]
    return ids, c, obj


def concrete_urls(app, obj):
    """Every API rule, with each int parameter replaced by every victim object id."""
    values = sorted({v for v in obj.values() if isinstance(v, int)})
    out = []
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith("/api/"):
            continue
        methods = sorted(rule.methods - {"HEAD", "OPTIONS"})
        params = re.findall(r"<(?:(\w+):)?(\w+)>", rule.rule)
        if not params:
            out.append((rule.rule, rule.rule, methods))
            continue
        # one URL per value, same value for every param (enough to hit each object table)
        for val in values:
            url = rule.rule
            for conv, name in params:
                url = re.sub(r"<(?:\w+:)?" + name + ">", str(val) if conv == "int" else "x", url)
            out.append((rule.rule, url, methods))
    return out
