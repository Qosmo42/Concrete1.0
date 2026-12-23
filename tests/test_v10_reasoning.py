"""v10: scientific reasoning trainer — answers stay on the server, grading, progress, points."""
from backend.api.reasoning import BY_ID, _token
from backend.seed.reasoning import ITEMS, SKILLS
from conftest import login_as, make_user


def test_content_is_consistent():
    ids = [i["id"] for i in ITEMS]
    assert len(ids) == len(set(ids)) and len(ITEMS) >= 30
    skills = {s[0] for s in SKILLS}
    for i in ITEMS:
        assert i["skill"] in skills
        if i["type"] == "choice":
            assert sum(1 for o in i["options"] if o[1]) == 1, i["id"]          # exactly one right answer
        if i["type"] == "classify":
            assert all(0 <= s[1] < len(i["categories"]) for s in i["statements"])
        if i["type"] == "numeric":
            assert i["steps"] and "answer" in i


def test_list_hides_solutions(app, client):
    assert client.get("/api/reasoning").status_code == 401                     # signed-in students only
    make_user(app, "nora", role="student")
    r = login_as(app, "nora").get("/api/reasoning").json
    assert len(r["skills"]) == len(SKILLS) and len(r["items"]) == len(ITEMS)
    text = str(r["items"])
    for i in ITEMS:
        if i["type"] == "choice":
            assert all(o[2] not in text for o in i["options"])                  # no "why" before answering
        if i["type"] == "numeric":
            assert all(st not in text for st in i["steps"])
        if i["type"] == "order":
            pub = next(x for x in r["items"] if x["id"] == i["id"])
            assert [x["text"] for x in pub["items"]] != i["items"]              # never shown in the right order


def test_grading_progress_and_points(app, client):
    make_user(app, "sara", role="student")
    client = login_as(app, "sara")
    choice = next(i for i in ITEMS if i["type"] == "choice")
    good = next(n for n, o in enumerate(choice["options"]) if o[1])
    bad = (good + 1) % len(choice["options"])
    r = client.post(f"/api/reasoning/{choice['id']}/check", json={"answer": bad}).json
    assert r["correct"] is False and all("why" in o for o in r["options"]) and r["points"] == 0
    r = client.post(f"/api/reasoning/{choice['id']}/check", json={"answer": good}).json
    assert r["correct"] is True and r["points"] == 3
    assert client.post(f"/api/reasoning/{choice['id']}/check", json={"answer": good}).json["points"] == 0   # paid once

    num = BY_ID[401]
    assert client.post("/api/reasoning/401/check", json={"answer": "1,0"}).json["correct"] is True
    assert client.post("/api/reasoning/401/check", json={"answer": "6"}).json["steps"] == num["steps"]

    cls = next(i for i in ITEMS if i["type"] == "classify")
    r = client.post(f"/api/reasoning/{cls['id']}/check", json={"answer": [s[1] for s in cls["statements"]]}).json
    assert r["correct"] and r["score"] == r["total"]

    order = next(i for i in ITEMS if i["type"] == "order")
    right = [_token(order["id"], t) for t in order["items"]]
    assert client.post(f"/api/reasoning/{order['id']}/check", json={"answer": right}).json["correct"] is True
    assert client.post(f"/api/reasoning/{order['id']}/check", json={"answer": right[::-1]}).json["correct"] is False
    assert client.post(f"/api/reasoning/{order['id']}/check", json={"answer": ["x"]}).status_code == 400

    skills = {s["id"]: s for s in client.get("/api/reasoning").json["skills"]}
    assert skills[choice["skill"]]["mastered"] >= 1
    assert client.post("/api/reasoning/99999/check", json={"answer": 0}).status_code == 404
    assert client.post(f"/api/reasoning/{choice['id']}/check", json={"answer": "abc"}).status_code == 400
