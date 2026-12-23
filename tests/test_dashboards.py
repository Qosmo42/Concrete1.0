"""Phase 10: teacher dashboard, admin control centre, Excel / PDF exports."""
import io
import json
from datetime import timedelta

import pymupdf
from openpyxl import load_workbook

from backend.extensions import db
from backend.models import Assignment, AuditLog, Chapter, Question, QuizAttempt, Submission, Unit, utcnow
from conftest import login_as, make_user


def _world(app):
    ids = {n: make_user(app, n, r) for n, r in [("admin1", "admin"), ("prof", "professor"), ("prof2", "professor"),
                                                 ("ali", "student"), ("sara", "student"), ("omar", "student")]}
    with app.app_context():
        from backend.models import User
        db.session.get(User, ids["ali"]).full_name = '=HYPERLINK("http://x")'
        db.session.get(User, ids["sara"]).full_name = "سلمى العلوي"
        db.session.commit()
    c = {n: login_as(app, n) for n in ids}
    cls = c["prof"].post("/api/classes", json={"name": "2BAC SVT 1"}).json["classroom"]
    for s in ("ali", "sara"):
        c[s].post("/api/classes/join", json={"code": cls["code"]})
    with app.app_context():
        u = Unit(slug="u5", title="Immunologie", domain="biologie", position=1)
        db.session.add(u); db.session.flush()
        ch = Chapter(slug="imm", title="Réponse immunitaire", unit_id=u.id, domain="biologie", published=True)
        db.session.add(ch); db.session.flush()
        qs = []
        for i in range(6):
            q = Question(chapter_id=ch.id, prompt=f"Q{i}", choices_json='["a","b"]', answer_json="[0]", published=True)
            db.session.add(q); db.session.flush(); qs.append(q.id)
        # sara: 6 answers, 1 right -> 17 % ; two homework past due, none handed in
        db.session.add(QuizAttempt(user_id=ids["sara"], mode="practice", score=1, total=6,
                                   details_json=json.dumps([{"question_id": q, "chosen": [0], "correct": i == 0} for i, q in enumerate(qs)])))
        for k in range(2):
            db.session.add(Assignment(class_id=cls["id"], teacher_id=ids["prof"], kind="task", title=f"Devoir {k}",
                                      due_at=utcnow() - timedelta(days=1)))
        a = Assignment(class_id=cls["id"], teacher_id=ids["prof"], kind="task", title="Exposé", due_at=utcnow() + timedelta(days=3))
        db.session.add(a); db.session.flush()
        db.session.add(Submission(assignment_id=a.id, student_id=ids["ali"], status="submitted", submitted_at=utcnow(), text="ok"))
        db.session.commit()
    return ids, c, cls


def test_teacher_dashboard_scoped_and_flags_students(app):
    ids, c, cls = _world(app)
    assert c["ali"].get("/api/teacher/dashboard").status_code == 403
    d = c["prof"].get("/api/teacher/dashboard").json
    assert d["kpis"]["classes"] == 1 and d["kpis"]["students"] == 2 and d["kpis"]["to_grade"] == 1
    row = d["classes"][0]
    assert row["name"] == "2BAC SVT 1" and row["students"] == 2 and row["assignments"] == 3
    risk = {r["username"]: r["reasons"] for r in d["at_risk"]}
    assert any("QCM" in x for x in risk["sara"]) and any("non rendus" in x for x in risk["sara"])
    assert d["to_grade"][0]["title"] == "Exposé" and d["deadlines"][0]["handed"] == 1
    assert d["weak_chapters"][0]["title"] == "Réponse immunitaire"
    assert len(d["days"]) == 14 and len(d["activity"]["events"]) == 14
    # another teacher sees nothing of this class
    other = c["prof2"].get("/api/teacher/dashboard").json
    assert other["kpis"]["students"] == 0 and other["at_risk"] == []
    assert c["prof2"].get(f"/api/classes/{cls['id']}/report?format=pdf").status_code == 404
    assert c["sara"].get(f"/api/classes/{cls['id']}/report?format=pdf").status_code == 403


def test_class_report_excel_and_pdf(app):
    ids, c, cls = _world(app)
    r = c["prof"].get(f"/api/classes/{cls['id']}/report?format=xlsx")
    assert r.status_code == 200 and r.mimetype.endswith("spreadsheetml.sheet")
    assert "attachment" in r.headers["Content-Disposition"]
    wb = load_workbook(io.BytesIO(r.data))
    assert wb.sheetnames[:3] == ["Résumé", "Élèves", "Devoirs"]
    sheet = wb["Élèves"]
    names = [sheet.cell(row=i, column=1).value for i in range(2, sheet.max_row + 1)]
    assert "سلمى العلوي" in names
    cell = next(sheet.cell(row=i, column=1) for i in range(2, sheet.max_row + 1) if str(sheet.cell(row=i, column=1).value).startswith("="))
    assert cell.data_type == "s"                       # a name is never run as a formula
    r = c["prof"].get(f"/api/classes/{cls['id']}/report?format=pdf")
    assert r.status_code == 200 and r.data[:5] == b"%PDF-"
    text = "".join(p.get_text() for p in pymupdf.open("pdf", r.data))
    assert "Rapport de classe" in text and "Devoir 0" in text
    assert c["prof"].get(f"/api/classes/{cls['id']}/report?format=exe").status_code == 400
    with app.app_context():
        assert AuditLog.query.filter_by(action="report.class").count() == 2


def test_admin_control_centre(app):
    ids, c, _ = _world(app)
    assert c["prof"].get("/api/admin/dashboard").status_code == 403
    assert c["prof"].get("/api/admin/report?format=pdf").status_code == 403
    d = c["admin1"].get("/api/admin/dashboard").json
    assert d["users"]["roles"]["student"] == 3 and d["users"]["total"] == sum(d["users"]["roles"].values())
    assert d["content"]["questions"] == 6 and d["content"]["questions_unverified"] == 6
    assert d["teaching"]["classes"] == 1 and len(d["series"]["study"]) == 30
    assert {x["label"] for x in d["review"]} >= {"Vidéos à vérifier"}
    assert "security" in d and "system" in d
    body = json.dumps(d, ensure_ascii=False)
    assert "سلمى" not in body and "sara" not in body       # aggregated: no names in the control centre
    x = c["admin1"].get("/api/admin/report?format=xlsx")
    wb = load_workbook(io.BytesIO(x.data))
    assert "Contenu" in wb.sheetnames and "Activité (30 jours)" in wb.sheetnames
    p = c["admin1"].get("/api/admin/report?format=pdf")
    assert p.data[:5] == b"%PDF-" and "Centre de contrôle" in pymupdf.open("pdf", p.data)[0].get_text()
