import json

from backend.models import QuizAttempt
from conftest import H, login_as
from test_classes import _setup


def test_live_quiz_flow_scoring_and_secrecy(app):
    ids, c, chapter_id = _setup(app)
    cls = c["prof"].post("/api/classes", json={"name": "C"}, headers=H).json["classroom"]
    for n in ("ali", "sara"):
        c[n].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    assert c["ali"].post(f"/api/classes/{cls['id']}/live-quiz", json={}, headers=H).status_code == 403
    quiz = c["prof"].post(f"/api/classes/{cls['id']}/live-quiz", json={"chapter_id": chapter_id, "count": 2, "seconds": 30},
                          headers=H).json["quiz"]
    assert quiz["state"] == "lobby" and quiz["total"] == 2
    active = c["ali"].get(f"/api/classes/{cls['id']}/live-quiz/active").json["quiz"]
    assert active["id"] == quiz["id"]
    assert c["omar"].get(f"/api/live-quiz/{quiz['id']}").status_code == 404
    url = f"/api/live-quiz/{quiz['id']}"
    c["prof"].post(f"{url}/control", json={"action": "start"}, headers=H)
    st = c["ali"].get(url).json["quiz"]
    assert st["state"] == "question" and "answer" not in st["question"]          # no spoiler before reveal
    c["ali"].post(f"{url}/answer", json={"chosen": [0]}, headers=H)                 # right
    c["sara"].post(f"{url}/answer", json={"chosen": [1]}, headers=H)                # wrong
    assert c["ali"].post(f"{url}/answer", json={"chosen": [1]}, headers=H).status_code == 400   # once only
    c["prof"].post(f"{url}/control", json={"action": "reveal"}, headers=H)
    st = c["ali"].get(url).json["quiz"]
    assert st["question"]["answer"] == [0] and st["my_answer"]["correct"] and st["my_answer"]["points"] > 900
    assert st["leaderboard"][0]["me"] and st["my_rank"] == 1
    assert c["sara"].post(f"{url}/answer", json={"chosen": [0]}, headers=H).status_code == 400  # too late
    c["prof"].post(f"{url}/control", json={"action": "next"}, headers=H)
    c["prof"].post(f"{url}/control", json={"action": "reveal"}, headers=H)
    end = c["prof"].post(f"{url}/control", json={"action": "next"}, headers=H).json["quiz"]
    assert end["state"] == "finished"
    with app.app_context():
        assert QuizAttempt.query.filter_by(user_id=ids["ali"]).count() == 1     # feeds personal progress
    body = c["ali"].get(f"{url}/stream?seconds=1").get_data(as_text=True)
    assert json.loads(body.split("data: ", 1)[1].split("\n")[0])["state"] == "finished"


def test_printable_test_generator_is_staff_only(app):
    ids, c, chapter_id = _setup(app)
    assert c["ali"].post("/api/controle/generate", json={"chapter_ids": [chapter_id]}, headers=H).status_code == 403
    d = c["prof"].post("/api/controle/generate", json={"chapter_ids": [chapter_id], "questions": 4}, headers=H).json
    assert len(d["questions"]) == 4 and all("answer" in q for q in d["questions"])
