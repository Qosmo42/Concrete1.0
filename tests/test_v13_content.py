"""v13: A4 exam designer (+ AI generation, Espace BAC link), long-lesson generator, philosophy tutor."""
import json

import pytest

from backend.extensions import db
from backend.models import ContentRevision, Lesson, Philosopher, PhiloMethod, PhiloRubric, UsageLog
from tests.conftest import login_as, make_user


@pytest.fixture()
def world(app):
    for name, role in (("prof", "professor"), ("editor", "content_editor"), ("eleve", "student")):
        make_user(app, name, role)
    return {n: login_as(app, n) for n in ("prof", "editor", "eleve")}


@pytest.fixture()
def fake_ai(monkeypatch):
    """Replace the model with a queue of answers; record the prompts it received."""
    from backend.services import ai_providers
    state = {"answers": [], "prompts": []}

    def complete(messages, max_tokens=4000):
        state["prompts"].append(messages)
        if not state["answers"]:
            raise RuntimeError("no fake answer left")
        return state["answers"].pop(0), "fake/model"
    monkeypatch.setattr(ai_providers, "complete", complete)
    monkeypatch.setattr(ai_providers, "configured", lambda: True)
    return state


EXAM = {"parts": [
    {"title": "I- Restitution des connaissances (8 pts)", "exercises": [
        {"title": "Exercice 1", "intro": "", "questions": [
            {"text": "Définissez : secousse musculaire.", "points": 2, "answer": "Réponse brève d'un muscle…", "marking": "1+1"},
            {"text": "Donnez la réaction globale de la glycolyse.", "points": 2, "answer": "$C_6H_{12}O_6 → 2 pyruvate$"}]},
        {"title": "Exercice 2", "questions": [{"text": "Nommez les structures 1 à 3.", "points": 4}],
         "documents": [{"kind": "table", "caption": "Document 1", "content": "| a | b |\n|---|---|\n| 1 | 2 |"},
                       {"kind": "image", "caption": "Document 2", "image": "https://evil.example/x.png"}]}]},
    {"title": "II- Raisonnement scientifique (12 pts)", "exercises": [
        {"title": "Exercice 3", "page_break_before": True, "questions": [
            {"text": "Analysez le document 3.", "points": 5}, {"text": "Expliquez.", "points": 7}]}]}]}


def test_exam_designer_versions_publish_and_exam_room(app, world):
    c = world
    r = c["prof"].post("/api/admin/exam-papers", json={"title": "Devoir 1 — S1", "subject": "svt", "exam_type": "devoir",
                                                       "duration_minutes": 120, "branch": "svt"})
    assert r.status_code == 201
    paper = r.json["paper"]
    assert [p["title"] for p in paper["data"]["parts"]][0].startswith("I- Restitution")
    pid = paper["id"]
    assert c["prof"].put(f"/api/admin/exam-papers/{pid}", json={"data": {**paper["data"], **EXAM}}).status_code == 200
    full = c["prof"].get(f"/api/admin/exam-papers/{pid}").json
    assert full["paper"]["total_points"] == 20 and full["revisions"] == 1
    doc2 = full["paper"]["data"]["parts"][0]["exercises"][1]["documents"][1]
    assert doc2["image"] == ""                                      # only our own uploaded images are allowed
    assert full["paper"]["data"]["parts"][1]["exercises"][0]["page_break_before"] is True
    # another professor can neither read the draft nor edit it
    make_user(app, "prof2", "professor")
    p2 = login_as(app, "prof2")
    assert p2.get(f"/api/admin/exam-papers/{pid}").status_code == 404
    assert p2.put(f"/api/admin/exam-papers/{pid}", json={"title": "x"}).status_code == 403
    # students cannot see a draft
    assert c["eleve"].get(f"/api/exam-papers/{pid}").status_code == 404
    assert c["prof"].post(f"/api/admin/exam-papers/{pid}/status", json={"status": "published"}).status_code == 200
    student_view = c["eleve"].get(f"/api/exam-papers/{pid}?correction=1").json
    q = student_view["paper"]["data"]["parts"][0]["exercises"][0]["questions"][0]
    assert "answer" not in q and "marking" not in q and student_view["correction_available"] is False
    # send to Espace BAC → exam room with the paper, correction after submission
    bac_id = c["prof"].post(f"/api/admin/exam-papers/{pid}/to-bac").json["bac_exam_id"]
    exam = c["eleve"].get(f"/api/bac-exams/{bac_id}").json["exam"]
    assert exam["paper_id"] == pid and [p["points"] for p in exam["parts"]] == [8, 12]
    att = c["eleve"].post(f"/api/bac-exams/{bac_id}/attempts")
    assert att.status_code == 201, att.json
    aid = att.json["attempt"]["id"]
    assert c["eleve"].post(f"/api/exam-attempts/{aid}/submit", json={"answers": {"0": "ma réponse"}}).status_code == 200
    view = c["eleve"].get(f"/api/bac-exams/{bac_id}/paper?correction=1").json
    assert view["correction_available"] is True
    assert view["paper"]["data"]["parts"][0]["exercises"][0]["questions"][0]["answer"].startswith("Réponse brève")
    # versions: restore the first saved state
    revs = c["prof"].get(f"/api/admin/exam-papers/{pid}/revisions").json["revisions"]
    r = c["prof"].post(f"/api/admin/exam-papers/{pid}/revisions/{revs[-1]['id']}/restore")
    assert r.status_code == 200 and r.json["paper"]["total_points"] == 0
    # duplicate & delete (with confirmation, recoverable from revisions)
    dup = c["prof"].post(f"/api/admin/exam-papers/{pid}/duplicate").json["paper"]
    assert c["prof"].delete(f"/api/admin/exam-papers/{dup['id']}", json={}).status_code == 400
    assert c["prof"].delete(f"/api/admin/exam-papers/{dup['id']}", json={"confirm": "SUPPRIMER"}).status_code == 200
    with app.app_context():
        assert ContentRevision.query.filter_by(content_type="exam_paper", content_id=dup["id"]).count() == 1


def test_exam_generation_and_ai_correction(app, world, fake_ai):
    c = world
    fake_ai["answers"].append("```json\n" + json.dumps({"parts": [{"title": "I- Restitution", "exercises": [
        {"title": "Exercice 1", "questions": [{"text": "Q1", "points": 8}]}]},
        {"title": "II- Raisonnement", "exercises": [{"title": "Exercice 2", "documents": [{"kind": "text", "caption": "Document 1", "content": "Données"}],
                                                     "questions": [{"text": "Q2", "points": 12}]}]}]}) + "\n```")
    r = c["prof"].post("/api/admin/exam-papers/generate", json={"subject": "svt", "points": 20, "duration_minutes": 90,
                                                                "instructions": "consommation de la matière organique"})
    assert r.status_code == 201, r.json
    assert r.json["paper"]["origin"] == "ai" and r.json["paper"]["total_points"] == 20 and r.json["warning"] is None
    assert "consommation de la matière organique" in fake_ai["prompts"][0][-1]["content"]
    pid = r.json["paper"]["id"]
    fake_ai["answers"].append(json.dumps({"parts": [{"exercises": [{"questions": [{"answer": "Corrigé 1", "marking": "8 pts"}]}]},
                                                    {"exercises": [{"questions": [{"answer": "Corrigé 2", "marking": "12 pts"}]}]}]}))
    r = c["prof"].post(f"/api/admin/exam-papers/{pid}/generate-correction")
    assert r.status_code == 200 and r.json["filled"] == 2
    with app.app_context():
        assert UsageLog.query.filter_by(feature="exam_gen", status="ok").count() == 2
    # broken JSON → clean error, logged
    fake_ai["answers"].append("désolé, je ne peux pas")
    assert c["prof"].post("/api/admin/exam-papers/generate", json={"subject": "svt"}).status_code == 503
    assert c["eleve"].post("/api/admin/exam-papers/generate", json={}).status_code == 403


def test_long_lesson_generator_multi_stage(app, world, fake_ai):
    c = world
    r = c["prof"].post("/api/admin/lesson-gen", json={"title": "Consommation de la matière organique", "subject": "svt",
                                                      "outline": ["Introduction", "Glycolyse", "Cycle de Krebs", "Exercices"],
                                                      "source_text": "Séance 1 : ATP, ADP, NAD+, mitochondrie"})
    assert r.status_code == 201
    job = r.json["job"]
    keys = [o["key"] for o in job["outline"]]
    assert len(keys) == 4
    long_section = "### Glycolyse\n\n" + ("La glycolyse se déroule dans le hyaloplasme et produit du pyruvate. " * 400)
    fake_ai["answers"] += ["### Introduction\n\nL'énergie utilisée par la cellule provient de l'ATP. " * 20, long_section]
    assert c["prof"].post(f"/api/admin/lesson-gen/{job['id']}/sections/{keys[0]}/generate").status_code == 200
    r = c["prof"].post(f"/api/admin/lesson-gen/{job['id']}/sections/{keys[1]}/generate")
    assert r.status_code == 200
    second_prompt = fake_ai["prompts"][1][-1]["content"]
    assert "Introduction" in second_prompt and "L'énergie utilisée" in second_prompt   # digest of previous section
    assert "Séance 1 : ATP" in second_prompt                                            # teacher's reference
    sections = r.json["job"]["sections"]
    assert sections[keys[1]]["words"] > 4000                                            # no truncation
    issues = r.json["job"]["issues"]
    assert any(i["level"] == "error" and keys[2] in i["key"] for i in issues)           # empty sections reported
    # manual edit, then assembly refused while sections are empty unless forced
    c["prof"].put(f"/api/admin/lesson-gen/{job['id']}/sections/{keys[2]}", json={"content": "Le cycle de Krebs… " * 30})
    r = c["prof"].post(f"/api/admin/lesson-gen/{job['id']}/assemble", json={})
    assert r.status_code == 409
    r = c["prof"].post(f"/api/admin/lesson-gen/{job['id']}/assemble", json={"force": True})
    assert r.status_code == 200 and r.json["words"] > 4000
    with app.app_context():
        lesson = db.session.get(Lesson, r.json["lesson"]["id"])
        assert lesson.published is False and lesson.verified is False
        assert lesson.content.index("## Introduction") < lesson.content.index("## Glycolyse") < lesson.content.index("## Cycle de Krebs")
    # re-assembling updates the same lesson and keeps the previous text in its history
    r2 = c["prof"].post(f"/api/admin/lesson-gen/{job['id']}/assemble", json={"force": True})
    assert r2.json["lesson"]["id"] == r.json["lesson"]["id"]
    assert c["eleve"].get(f"/api/admin/lesson-gen/{job['id']}").status_code == 403


DETECT_CASES = [
    ("هل الإنسان حر في أفعاله؟", "problematic"),
    ("إلى أي حد يمكن اعتبار الدولة غاية في ذاتها؟", "problematic"),
    ("«الحقيقة بناء عقلي وليست معطى جاهزا» أوضح مضمون القولة وبين أطروحتها وناقشها.", "quote"),
    ("ما المقصود بمفهوم الشخص؟", "conceptual"),
    ("اعرض موقف كانط من الواجب الأخلاقي.", "knowledge"),
    ("ناقش أطروحة هوبز حول أساس الدولة.", "discussion"),
    ("ركب ما توصلت إليه في التحليل والمناقشة.", "synthesis"),
    ("حلل النص وناقشه. " + "إن الإنسان كائن واع يدرك ذاته ويتحمل مسؤولية أفعاله، غير أن هذا الوعي " * 12 + "(سارتر، الوجود والعدم، ص. 45)", "text"),
]


@pytest.mark.parametrize("text,expected", DETECT_CASES)
def test_philosophy_question_type_detection(text, expected):
    from backend.services.philo import detect
    r = detect(text)
    assert r["type"] == expected, r
    assert r["reasons"]


def test_philosophy_reference_data_is_seeded_and_marked_unreviewed(app, world):
    c = world
    methods = c["eleve"].get("/api/philo/methods").json["methods"]
    assert {m["question_type"] for m in methods} == {"problematic", "text", "quote", "conceptual", "knowledge", "discussion", "synthesis"}
    text_method = next(m for m in methods if m["question_type"] == "text")
    assert [s["title_ar"] for s in text_method["steps"]] == ["المقدمة", "العرض (التحليل)", "المناقشة", "الخاتمة (التركيب)"]
    phs = c["eleve"].get("/api/philo/philosophers").json["philosophers"]
    assert len(phs) >= 20 and not any(p["reviewed"] for p in phs)
    assert all("«" not in pos["position_ar"] for p in phs for pos in p["positions"])      # no stored quotation
    rub = c["eleve"].get("/api/philo/rubric").json
    assert rub["rubric"]["total"] == 20 and "ليست علامة رسمية" in rub["disclaimer"]
    d = c["eleve"].post("/api/philo/detect", json={"text": "اعرض موقف كانط من الواجب"}).json
    assert d["detection"]["type"] == "knowledge" and any(p["name_fr"] == "Emmanuel Kant" for p in d["philosophers"])
    m = c["eleve"].get("/api/philo/map").json
    kinds = {n["kind"] for n in m["nodes"]}
    assert kinds == {"module", "concept", "philosopher"} and m["edges"]
    ids = ",".join(str(p["id"]) for p in phs[:2])
    assert c["eleve"].get(f"/api/philo/compare?ids={ids}").json["concepts"]


def test_philosophy_correction_generation_and_practice(app, world, fake_ai):
    c = world
    fake_ai["answers"].append(json.dumps({"criteria": {"comprehension": {"score": 3.6, "comment": "تأطير جيد"},
                                                       "analysis": {"score": 9, "comment": "خارج السلم"},
                                                       "discussion": {"score": "x"}},
                                          "strengths": ["مقدمة واضحة"], "weaknesses": ["مناقشة ضعيفة"], "missing": ["التركيب"],
                                          "improvements": ["أضف موقفا معارضا"], "summary": "جواب متوسط"}, ensure_ascii=False))
    answer = "يندرج هذا السؤال ضمن مجزوءة الوضع البشري ومفهوم الشخص، ويطرح إشكال الحرية والضرورة. " * 3
    r = c["eleve"].post("/api/philo/correct", json={"question": "هل الإنسان حر؟", "answer": answer})
    assert r.status_code == 200, r.json
    fb = r.json["feedback"]
    by = {x["key"]: x for x in fb["criteria"]}
    assert by["comprehension"]["score"] == 3.5 and by["analysis"]["score"] == 5 and by["discussion"]["score"] == 0
    assert fb["proposed_mark"] == 8.5 and fb["out_of"] == 20 and "ليست علامة رسمية" in fb["disclaimer"]
    system = fake_ai["prompts"][0][0]["content"]
    assert "لا تخترع أي قولة" in system
    user = fake_ai["prompts"][0][1]["content"]
    assert "منهجية السؤال الإشكالي" in user and "شبكة التصحيح" in user
    # generation: introduction only, with the database positions as the allowed references
    fake_ai["answers"].append("المقدمة: ...")
    r = c["eleve"].post("/api/philo/generate", json={"text": "اعرض موقف كانط من الواجب الأخلاقي", "mode": "intro_only"})
    assert r.status_code == 200 and r.json["text"].startswith("المقدمة")
    assert "كانط" in fake_ai["prompts"][1][1]["content"] and "غير مراجع بعد" in fake_ai["prompts"][1][1]["content"]
    # argument map is parsed to JSON
    fake_ai["answers"].append(json.dumps({"thesis": "ط", "arguments": [{"claim": "ح", "type": "مثال"}]}, ensure_ascii=False))
    r = c["eleve"].post("/api/philo/generate", json={"text": "حلل النص وناقشه: " + "نص " * 100, "mode": "argument_map"})
    assert r.json["map"]["thesis"] == "ط"
    assert c["eleve"].post("/api/philo/correct", json={"question": "هل؟", "answer": "قصير"}).status_code == 400
    assert len(c["eleve"].get("/api/philo/history").json["attempts"]) == 3


def test_philosophy_admin_rules(app, world):
    c = world
    assert c["prof"].get("/api/admin/philo/overview").status_code == 403
    ov = c["editor"].get("/api/admin/philo/overview").json
    mid = ov["methods"][0]["id"]
    r = c["editor"].put(f"/api/admin/philo/methods/{mid}", json={"steps": [{"title_ar": "خطوة", "guidance_ar": "..."}],
                                                                  "cues": ["أوضح"], "reviewed": True, "ai_instructions": "ركز على المفارقة"})
    assert r.status_code == 200 and r.json["method"]["reviewed"] is True and len(r.json["method"]["steps"]) == 1
    # a quotation needs its exact source
    assert c["editor"].post("/api/admin/philo/texts", json={"kind": "quote", "content": "قولة"}).status_code == 400
    t = c["editor"].post("/api/admin/philo/texts", json={"kind": "text", "content": "نص للتدريب " * 30, "source": "امتحان 2019",
                                                         "thesis_ar": "الإنسان مشروع حر ومسؤول", "published": True}).json["text"]
    r = c["eleve"].post(f"/api/philo/texts/{t['id']}/thesis", json={"thesis": "الإنسان حر ومسؤول عن مشروعه"})
    assert r.json["expected"] == "الإنسان مشروع حر ومسؤول" and r.json["overlap"] > 0.5
    assert "thesis_ar" not in c["eleve"].get("/api/philo/texts").json["texts"][0]
    # rubric validation
    assert c["editor"].post("/api/admin/philo/rubrics", json={"name": "x", "criteria": [{"key": "a", "points": 30}]}).status_code == 400
    r = c["editor"].post("/api/admin/philo/rubrics", json={"name": "Grille texte", "criteria": [{"key": "a", "label_ar": "أ", "points": 10},
                                                                                                {"key": "b", "label_ar": "ب", "points": 10}],
                                                         "question_types": ["text"], "is_default": True})
    assert r.status_code == 201 and r.json["rubric"]["total"] == 20
    with app.app_context():
        assert PhiloRubric.query.filter_by(is_default=True).count() == 1
    p = c["editor"].post("/api/admin/philo/philosophers", json={"name_ar": "ابن رشد", "name_fr": "Averroès",
                                                                "positions": [{"concept": "الحقيقة", "position_ar": "..."}]}).json["philosopher"]
    assert p["reviewed"] is False and p["origin"] == "staff"
    assert c["editor"].put(f"/api/admin/philo/philosophers/{p['id']}", json={"reviewed": True}).json["philosopher"]["reviewed_by"] == "Editor"
    with app.app_context():
        assert Philosopher.query.count() >= 27 and PhiloMethod.query.count() == 7
