import io
from datetime import datetime, timedelta, timezone

from backend.extensions import db
from backend.models import Chapter, Lesson, Unit, VideoProgress
from backend.services import videos as vs
from conftest import login_as, make_user

MP4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 4000


def _setup(app):
    ids = {n: make_user(app, n, r) for n, r in [("admin1", "admin"), ("prof", "professor"), ("prof2", "professor"), ("ali", "student")]}
    c = {n: login_as(app, n) for n in ids}
    with app.app_context():
        u = Unit(slug="u", title="U", domain="biologie", position=1)
        db.session.add(u); db.session.flush()
        ch = Chapter(slug="c", title="Génétique", unit_id=u.id, domain="biologie", published=True)
        db.session.add(ch); db.session.flush()
        le = Lesson(title="La méiose", chapter_id=ch.id, published=True, slug="meiose")
        db.session.add(le); db.session.commit()
        lesson_id, chapter_id = le.id, ch.id
    return ids, c, lesson_id, chapter_id


def test_parse_links_only_known_hosts():
    assert vs.parse_link("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10") == ("youtube", "dQw4w9WgXcQ")
    assert vs.parse_link("https://youtu.be/dQw4w9WgXcQ") == ("youtube", "dQw4w9WgXcQ")
    assert vs.parse_link("https://www.youtube.com/shorts/dQw4w9WgXcQ") == ("youtube", "dQw4w9WgXcQ")
    assert vs.parse_link("https://vimeo.com/76979871") == ("vimeo", "76979871")
    assert vs.parse_link("https://evil.example/watch?v=dQw4w9WgXcQ") == (None, None)
    assert vs.parse_link("javascript:alert(1)") == (None, None)
    assert vs.parse_link("https://www.youtube.com/watch?v=<script>") == (None, None)
    assert vs.to_vtt(b"1\n00:00:01,000 --> 00:00:02,500\nBonjour\n").startswith("WEBVTT")
    assert vs.to_vtt(b"<script>alert(1)</script>") is None


def test_teacher_video_review_flow_and_visibility(app):
    ids, c, lesson_id, chapter_id = _setup(app)
    assert c["ali"].post("/api/videos", json={"title": "x", "link": "https://youtu.be/dQw4w9WgXcQ"}).status_code == 403
    r = c["prof"].post("/api/videos", json={"title": "Méiose en 5 min", "link": "https://youtu.be/dQw4w9WgXcQ",
                                            "lesson_id": lesson_id, "duration": 300, "language": "fr"})
    assert r.status_code == 201
    v = r.json["video"]
    assert v["status"] == "pending" and v["provider"] == "youtube" and v["chapter_id"] == chapter_id
    assert v["thumb"].startswith("https://i.ytimg.com/") and not v["downloadable"]
    # students and other teachers do not see a pending video
    assert c["ali"].get(f"/api/videos/{v['id']}").status_code == 404
    assert c["prof2"].get(f"/api/videos/{v['id']}").status_code == 404
    assert c["prof2"].patch(f"/api/videos/{v['id']}", json={"title": "hack"}).status_code == 404
    assert c["ali"].get("/api/videos").json["videos"] == []
    # admin review queue
    assert c["prof"].post(f"/api/videos/{v['id']}/review", json={"decision": "publish"}).status_code == 403
    q = c["admin1"].get("/api/videos?scope=review").json
    assert q["pending"] == 1 and q["videos"][0]["id"] == v["id"]
    c["admin1"].post(f"/api/videos/{v['id']}/review", json={"decision": "publish"})
    lst = c["ali"].get(f"/api/videos?lesson_id={lesson_id}").json["videos"]
    assert [x["id"] for x in lst] == [v["id"]]
    full = c["ali"].get(f"/api/videos/{v['id']}").json["video"]
    assert full["source_url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ" and full["license"] == "youtube"
    assert not full["can_edit"]
    # YouTube is never downloadable, even if someone asks
    c["prof"].patch(f"/api/videos/{v['id']}", json={"allow_download": True})
    assert c["ali"].get(f"/api/videos/{v['id']}/download").status_code in (403, 404)
    # the teacher changed the link of a published video: back to review
    assert c["ali"].get(f"/api/videos/{v['id']}").status_code == 404
    # bad inputs
    assert c["prof"].post("/api/videos", json={"title": "x", "link": "https://evil.example/v.mp4"}).status_code == 400
    assert c["prof"].post("/api/videos", json={"title": "x", "link": "https://youtu.be/dQw4w9WgXcQ", "source_url": "javascript:alert(1)"}).status_code == 400


def test_uploaded_file_range_download_licence_and_subtitles(app):
    ids, c, lesson_id, _ = _setup(app)
    v = c["admin1"].post("/api/videos", json={"title": "TP microscope", "provider": "file", "license": "own",
                                              "allow_download": True, "lesson_id": lesson_id}).json["video"]
    assert v["status"] == "draft"
    vid = v["id"]
    assert c["admin1"].patch(f"/api/videos/{vid}", json={"status": "publish"}).status_code == 400    # no file yet
    bad = c["admin1"].post(f"/api/videos/{vid}/file", data={"file": (io.BytesIO(b"<html>not a video"), "x.mp4")})
    assert bad.status_code == 400
    ok = c["admin1"].post(f"/api/videos/{vid}/file", data={"file": (io.BytesIO(MP4), "tp.mp4"), "duration": "120"})
    assert ok.status_code == 200 and ok.json["video"]["has_file"] and ok.json["video"]["duration"] == 120
    c["admin1"].patch(f"/api/videos/{vid}", json={"status": "publish"})
    # streaming with Range
    r = c["ali"].get(f"/api/videos/{vid}/media", headers={"Range": "bytes=0-99"})
    assert r.status_code == 206 and len(r.data) == 100 and r.headers["Content-Range"].startswith("bytes 0-99/")
    assert c["ali"].get(f"/api/videos/{vid}").json["video"]["downloadable"]
    d = c["ali"].get(f"/api/videos/{vid}/download")
    assert d.status_code == 200 and "attachment" in d.headers["Content-Disposition"]
    # licence that does not allow copies: no download
    c["admin1"].patch(f"/api/videos/{vid}", json={"license": "youtube"})
    assert c["ali"].get(f"/api/videos/{vid}/download").status_code == 403
    # subtitles (SRT converted to WebVTT)
    srt = b"1\n00:00:01,000 --> 00:00:03,000\nLa cellule\n"
    s = c["admin1"].post(f"/api/videos/{vid}/subtitles", data={"lang": "fr", "file": (io.BytesIO(srt), "fr.srt")})
    assert s.json["video"]["subtitles"][0]["lang"] == "fr"
    t = c["ali"].get(f"/api/videos/{vid}/subtitles/fr.vtt")
    assert t.mimetype == "text/vtt" and b"00:00:01.000" in t.data
    assert c["ali"].post(f"/api/videos/{vid}/subtitles", data={"lang": "fr", "file": (io.BytesIO(srt), "fr.srt")}).status_code == 403
    # deletion: owner/admin only
    assert c["ali"].delete(f"/api/videos/{vid}").status_code == 403
    assert c["admin1"].delete(f"/api/videos/{vid}").status_code == 200
    assert c["ali"].get(f"/api/videos/{vid}/media").status_code == 404


def test_progress_cannot_be_faked(app):
    ids, c, lesson_id, _ = _setup(app)
    v = c["admin1"].post("/api/videos", json={"title": "Méiose", "link": "https://youtu.be/dQw4w9WgXcQ", "duration": 600}).json["video"]
    vid = v["id"]
    # one beat claiming the whole video was played: credited only what the clock allows
    p = c["ali"].post(f"/api/videos/{vid}/progress", json={"position": 600, "played": 600}).json
    assert not p["completed_now"] and p["progress"]["watched"] <= 2
    p = c["ali"].post(f"/api/videos/{vid}/progress", json={"position": 590, "played": 590}).json
    assert not p["progress"]["completed"] and p["progress"]["watched"] < 10
    # real watching: simulate the clock moving on between beats
    for _ in range(6):
        with app.app_context():
            row = VideoProgress.query.filter_by(user_id=ids["ali"], video_id=vid).first()
            row.last_beat_at = datetime.now(timezone.utc) - timedelta(seconds=100)
            db.session.commit()
        p = c["ali"].post(f"/api/videos/{vid}/progress", json={"position": 300, "played": 100}).json
    assert p["progress"]["completed"] and p["progress"]["position"] == 300
    cont = c["ali"].get("/api/videos/continue").json["videos"]
    assert cont == []                                     # completed: no longer in "continue watching"


def test_sources_admin_only(app):
    ids, c, _, _ = _setup(app)
    assert c["prof"].post("/api/video-sources", json={"name": "Chaîne SVT"}).status_code == 403
    s = c["admin1"].post("/api/video-sources", json={"name": "Chaîne SVT", "kind": "youtube", "website": "https://youtube.com/@svt",
                                                     "default_license": "youtube"}).json["source"]
    assert c["admin1"].post("/api/video-sources", json={"name": "Chaîne SVT"}).status_code == 400
    assert c["admin1"].patch(f"/api/video-sources/{s['id']}", json={"website": "javascript:x"}).status_code == 400
    assert [x["name"] for x in c["prof"].get("/api/video-sources").json["sources"]] == ["Chaîne SVT"]
    assert c["ali"].get("/api/video-sources").status_code == 403
    v = c["prof"].post("/api/videos", json={"title": "x", "link": "https://youtu.be/dQw4w9WgXcQ", "source_id": s["id"]}).json["video"]
    assert v["source"] == "Chaîne SVT" and v["author"] == "Chaîne SVT"
    assert c["admin1"].delete(f"/api/video-sources/{s['id']}").status_code == 200
