"""v13 A4 exam designer: create / edit / version / generate with AI / publish exams in the Moroccan
devoir/BAC layout, and render three documents from one source (student paper, detailed correction,
marking scheme). PDF export is done by the browser's "Save as PDF" on the A4 print page (exact
fonts, Arabic shaping, KaTeX formulas and images), see frontend/src/pages/ExamPrint.jsx.

A published paper can be sent to Espace BAC: it becomes a BacExam (type « blanc » or « entraînement »)
whose exam room shows the paper instead of a PDF and unlocks the correction after submission.
"""
import copy
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pymupdf
from flask import Blueprint, current_app, jsonify, request, send_from_directory

from ..extensions import db
from ..models import BacExam, Chapter, ContentRevision, ExamAttempt, ExamPaper, Setting
from ..permissions import has_permission
from ..security import audit, current_user, login_required, permission_required
from ..services import ai_control
from ..services import subjects as subj

bp = Blueprint("exam_papers", __name__, url_prefix="/api")

TEMPLATE_KEY = "exam.template"
DEFAULT_TEMPLATE = {
    "institution": "Royaume du Maroc — Ministère de l’Éducation nationale",
    "institution_ar": "المملكة المغربية — وزارة التربية الوطنية",
    "academy": "", "school": "", "teacher": "",
    "show_logo": True, "footer": "", "font_size": 11, "accent": "#B91C1C", "exercise_color": "#15803D",
    "show_points_in_paper": True, "page_numbers": True, "instructions":
        "L’usage de la calculatrice non programmable est autorisé. Rédigez avec soin, les réponses doivent être justifiées.",
}
EXAM_TYPES = ("devoir", "controle", "blanc", "national", "regional", "entrainement")
DOC_KINDS = ("text", "table", "image")
MAX_PARTS, MAX_EX, MAX_Q, MAX_DOCS = 8, 12, 40, 12


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


def template() -> dict:
    try:
        stored = json.loads(Setting.get(TEMPLATE_KEY, "{}") or "{}")
    except ValueError:
        stored = {}
    return DEFAULT_TEMPLATE | {k: v for k, v in stored.items() if k in DEFAULT_TEMPLATE}


def _num(v, default=0.0):
    try:
        return max(0.0, min(200.0, round(float(v), 2)))
    except (TypeError, ValueError):
        return default


def normalize(data) -> dict:
    """Keep only the known structure, bounded sizes. Text fields are stored as Markdown/LaTeX and
    rendered as text by the browser (no HTML injection)."""
    if not isinstance(data, dict):
        data = {}
    s = lambda v, n=4000: str(v or "")[:n]  # noqa: E731
    header = data.get("header") if isinstance(data.get("header"), dict) else {}
    out = {
        "header": {k: s(header.get(k), 300) for k in ("institution", "academy", "school", "subject_label", "level_label",
                                                      "branch_label", "session_label", "year_label", "teacher",
                                                      "duration_label", "coefficient", "title", "subtitle")},
        "instructions": s(data.get("instructions"), 3000),
        "footer": s(data.get("footer"), 300),
        "settings": {"show_correction_after_submit": bool((data.get("settings") or {}).get("show_correction_after_submit", True)),
                     "rtl": bool((data.get("settings") or {}).get("rtl", False))},
        "parts": [],
    }
    for part in (data.get("parts") or [])[:MAX_PARTS]:
        if not isinstance(part, dict):
            continue
        p = {"title": s(part.get("title"), 300) or "Partie", "exercises": []}
        for ex in (part.get("exercises") or [])[:MAX_EX]:
            if not isinstance(ex, dict):
                continue
            e = {"title": s(ex.get("title"), 300) or "Exercice", "intro": s(ex.get("intro"), 12000),
                 "page_break_before": bool(ex.get("page_break_before")), "documents": [], "questions": []}
            for d in (ex.get("documents") or [])[:MAX_DOCS]:
                if not isinstance(d, dict):
                    continue
                kind = d.get("kind") if d.get("kind") in DOC_KINDS else "text"
                image = s(d.get("image"), 120)
                if image and not image.startswith("/api/exam-images/"):
                    image = ""
                e["documents"].append({"kind": kind, "caption": s(d.get("caption"), 300), "content": s(d.get("content"), 20000),
                                       "image": image, "width": max(20, min(100, int(_num(d.get("width"), 80) or 80)))})
            for q in (ex.get("questions") or [])[:MAX_Q]:
                if not isinstance(q, dict) or not str(q.get("text", "")).strip():
                    continue
                e["questions"].append({"text": s(q.get("text"), 8000), "points": _num(q.get("points")),
                                       "answer": s(q.get("answer"), 20000), "marking": s(q.get("marking"), 6000)})
            p["exercises"].append(e)
        out["parts"].append(p)
    return out


def _skeleton(paper: ExamPaper) -> dict:
    t = template()
    s = subj.subject(paper.subject_slug)
    return normalize({
        "header": {"institution": t["institution"], "academy": t["academy"], "school": t["school"], "teacher": t["teacher"],
                   "subject_label": s.name if s else paper.subject_slug, "level_label": paper.level,
                   "branch_label": paper.branch, "session_label": paper.session,
                   "year_label": str(paper.year or ""), "duration_label": f"{paper.duration_minutes} min", "title": paper.title},
        "instructions": t["instructions"], "footer": t["footer"],
        "parts": [{"title": "I- Restitution des connaissances", "exercises": [{"title": "Exercice 1", "questions": []}]},
                  {"title": "II- Raisonnement scientifique et communication écrite et graphique",
                   "exercises": [{"title": "Exercice 2", "questions": []}]}],
    })


def _new_paper(**kw) -> ExamPaper:
    """Column defaults are only applied at INSERT: set them now, the skeleton and prompts read them."""
    base = dict(subject_slug="svt", branch="", level="2BAC", session="", exam_type="devoir", language="fr",
                duration_minutes=120, status="draft", origin="staff", chapter_ids="", data_json="{}")
    return ExamPaper(**(base | kw))


def _can_edit(paper: ExamPaper) -> bool:
    me = current_user()
    return has_permission(me, "content.manage_all") or paper.created_by_id == me.id


def _fill_meta(paper: ExamPaper, data: dict) -> str | None:
    if "title" in data:
        title = " ".join(str(data["title"] or "").split())[:255]
        if not title:
            return "Le titre est obligatoire."
        paper.title = title
    if "subject" in data:
        if data["subject"] not in subj.SUBJECT_SLUGS:
            return "Matière inconnue."
        if not subj.can_teach(current_user(), data["subject"]):
            return "Vous ne pouvez créer des examens que dans vos matières."
        paper.subject_slug = data["subject"]
    for field, n in (("branch", 20), ("level", 40), ("session", 20)):
        if field in data:
            setattr(paper, field, str(data[field] or "")[:n])
    if "exam_type" in data:
        if data["exam_type"] not in EXAM_TYPES:
            return "Type d’examen invalide."
        paper.exam_type = data["exam_type"]
    if "language" in data:
        if data["language"] not in ("fr", "ar", "en"):
            return "Langue invalide."
        paper.language = data["language"]
    if "year" in data:
        y = data["year"]
        paper.year = int(y) if str(y).isdigit() and 1990 <= int(y) <= 2100 else None
    if "duration_minutes" in data:
        try:
            paper.duration_minutes = max(10, min(600, int(data["duration_minutes"])))
        except (TypeError, ValueError):
            return "Durée invalide."
    if "chapter_ids" in data:
        ids = [int(c) for c in (data["chapter_ids"] or []) if str(c).isdigit()]
        paper.chapter_ids = ",".join(str(c) for c in ids[:30])
    if "data" in data:
        paper.data_json = json.dumps(normalize(data["data"]), ensure_ascii=False)
    return None


def _revision(paper: ExamPaper, note: str) -> None:
    db.session.add(ContentRevision(content_type="exam_paper", content_id=paper.id, note=note[:255],
                                   created_by_id=current_user().id,
                                   data_json=json.dumps(paper.to_dict(full=True), ensure_ascii=False)))


# --------------------------------------------------------------------------- template
@bp.get("/admin/exam-template")
@permission_required("exams.design")
def get_template():
    return jsonify(template=template(), defaults=DEFAULT_TEMPLATE)


@bp.put("/admin/exam-template")
@permission_required("content.manage_all")
def put_template():
    data = _json()
    cur = template()
    for k, v in data.items():
        if k not in DEFAULT_TEMPLATE:
            continue
        d = DEFAULT_TEMPLATE[k]
        if isinstance(d, bool):
            cur[k] = bool(v)
        elif isinstance(d, int):
            try:
                cur[k] = max(8, min(16, int(v)))
            except (TypeError, ValueError):
                return _bad("Taille de police invalide.")
        elif k in ("accent", "exercise_color"):
            v = str(v or "")
            if len(v) != 7 or not v.startswith("#"):
                return _bad("Couleur au format #rrggbb.")
            cur[k] = v
        else:
            cur[k] = str(v or "")[:600]
    Setting.put(TEMPLATE_KEY, json.dumps(cur, ensure_ascii=False))
    audit("exam.template", target_label="Modèle d’examen")
    db.session.commit()
    return jsonify(template=cur)


# --------------------------------------------------------------------------- CRUD
@bp.get("/admin/exam-papers")
@permission_required("exams.design")
def list_papers():
    me = current_user()
    q = ExamPaper.query
    if not has_permission(me, "content.manage_all"):
        q = q.filter(ExamPaper.created_by_id == me.id)
    if (s := request.args.get("subject")):
        q = q.filter(ExamPaper.subject_slug == s)
    if (st := request.args.get("status")) in ExamPaper.STATUSES:
        q = q.filter(ExamPaper.status == st)
    if (y := request.args.get("year", type=int)):
        q = q.filter(ExamPaper.year == y)
    return jsonify(papers=[p.to_dict() for p in q.order_by(ExamPaper.updated_at.desc()).limit(500)],
                   exam_types=EXAM_TYPES)


@bp.post("/admin/exam-papers")
@permission_required("exams.design")
def create_paper():
    data = _json()
    me = current_user()
    paper = _new_paper(title="Nouvel examen", created_by_id=me.id, subject_slug=(subj.teacher_subjects(me) or ["svt"])[0],
                       year=datetime.now().year)
    if (err := _fill_meta(paper, {k: v for k, v in data.items() if k != "data"})):
        return _bad(err)
    paper.data_json = json.dumps(normalize(data["data"]) if isinstance(data.get("data"), dict) else _skeleton(paper),
                                 ensure_ascii=False)
    db.session.add(paper)
    db.session.flush()
    audit("exam_paper.create", paper, paper.title)
    db.session.commit()
    return jsonify(paper=paper.to_dict(full=True)), 201


@bp.get("/admin/exam-papers/<int:paper_id>")
@permission_required("exams.design")
def get_paper(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if not _can_edit(paper) and paper.status != "published":
        return _bad("Examen introuvable.", 404)
    revisions = ContentRevision.query.filter_by(content_type="exam_paper", content_id=paper.id).count()
    return jsonify(paper=paper.to_dict(full=True), template=template(), revisions=revisions, can_edit=_can_edit(paper))


@bp.put("/admin/exam-papers/<int:paper_id>")
@permission_required("exams.design")
def update_paper(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if not _can_edit(paper):
        return _bad("Vous ne pouvez modifier que vos propres examens.", 403)
    data = _json()
    before = paper.data_json
    if "data" in data:
        _revision(paper, str(data.get("note") or "Enregistrement"))
    if (err := _fill_meta(paper, data)):
        db.session.rollback()
        return _bad(err)
    if paper.status == "published" and before != paper.data_json:
        paper.status = "review" if not has_permission(current_user(), "content.publish") else paper.status
    paper.updated_at = datetime.now(timezone.utc)
    audit("exam_paper.update", paper, paper.title)
    db.session.commit()
    return jsonify(paper=paper.to_dict(full=True))


@bp.delete("/admin/exam-papers/<int:paper_id>")
@permission_required("exams.design")
def delete_paper(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if not _can_edit(paper):
        return _bad("Vous ne pouvez supprimer que vos propres examens.", 403)
    if str(_json().get("confirm", "")).strip().upper() != "SUPPRIMER":
        return _bad("Tapez SUPPRIMER pour confirmer.")
    _revision(paper, "Avant suppression")         # the content stays recoverable in the revision table
    audit("exam_paper.delete", paper, paper.title)
    db.session.delete(paper)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/admin/exam-papers/<int:paper_id>/duplicate")
@permission_required("exams.design")
def duplicate_paper(paper_id):
    src = db.get_or_404(ExamPaper, paper_id)
    me = current_user()
    p = ExamPaper(title=f"{src.title} (copie)"[:255], subject_slug=src.subject_slug, branch=src.branch, level=src.level,
                  year=src.year, session=src.session, exam_type=src.exam_type, language=src.language,
                  duration_minutes=src.duration_minutes, data_json=src.data_json, chapter_ids=src.chapter_ids,
                  created_by_id=me.id, origin=src.origin)
    db.session.add(p)
    db.session.flush()
    audit("exam_paper.duplicate", p, p.title, details={"from": src.id})
    db.session.commit()
    return jsonify(paper=p.to_dict()), 201


@bp.post("/admin/exam-papers/<int:paper_id>/status")
@permission_required("exams.design")
def set_status(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if not _can_edit(paper):
        return _bad("Accès refusé.", 403)
    status = _json().get("status")
    if status not in ExamPaper.STATUSES:
        return _bad("Statut invalide.")
    if status == "published":
        if not has_permission(current_user(), "content.publish"):
            return _bad("Votre compte ne peut pas publier : passez l’examen « en relecture », un éditeur le publiera.", 403)
        if not paper.total_points():
            return _bad("Ajoutez au moins une question notée avant de publier.")
        paper.published_at = datetime.now(timezone.utc)
    paper.status = status
    audit(f"exam_paper.{status}", paper, paper.title)
    db.session.commit()
    return jsonify(paper=paper.to_dict())


@bp.get("/admin/exam-papers/<int:paper_id>/revisions")
@permission_required("exams.design")
def paper_revisions(paper_id):
    db.get_or_404(ExamPaper, paper_id)
    rows = ContentRevision.query.filter_by(content_type="exam_paper", content_id=paper_id) \
        .order_by(ContentRevision.created_at.desc()).limit(100).all()
    return jsonify(revisions=[r.to_dict() for r in rows])


@bp.post("/admin/exam-papers/<int:paper_id>/revisions/<int:rev_id>/restore")
@permission_required("exams.design")
def restore_paper(paper_id, rev_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if not _can_edit(paper):
        return _bad("Accès refusé.", 403)
    rev = ContentRevision.query.filter_by(id=rev_id, content_type="exam_paper", content_id=paper_id).first_or_404()
    snap = json.loads(rev.data_json or "{}")
    _revision(paper, "Avant restauration")
    paper.data_json = json.dumps(normalize(snap.get("data") or {}), ensure_ascii=False)
    audit("exam_paper.restore", paper, paper.title, details={"revision": rev_id})
    db.session.commit()
    return jsonify(paper=paper.to_dict(full=True))


@bp.post("/admin/exam-papers/import")
@permission_required("exams.design")
def import_paper():
    """Import a paper exported from Ilmova (JSON). Official PDFs go through Documents + Archive BAC."""
    data = _json()
    src = data.get("paper") if isinstance(data.get("paper"), dict) else data
    if not isinstance(src, dict) or not isinstance(src.get("data"), dict):
        return _bad("Fichier invalide : exportez d’abord un examen depuis Ilmova (format JSON).")
    me = current_user()
    p = _new_paper(title="Examen importé", created_by_id=me.id, year=datetime.now().year)
    meta = {k: src[k] for k in ("title", "subject", "branch", "level", "session", "exam_type", "language", "year",
                                "duration_minutes") if k in src}
    if (err := _fill_meta(p, meta | {"data": src["data"]})):
        return _bad(err)
    db.session.add(p)
    db.session.flush()
    audit("exam_paper.import", p, p.title)
    db.session.commit()
    return jsonify(paper=p.to_dict()), 201


# --------------------------------------------------------------------------- images
@bp.post("/admin/exam-images")
@permission_required("exams.design")
def upload_exam_image():
    f = request.files.get("file")
    if not f:
        return _bad("Aucune image reçue.")
    raw = f.read(8 * 1024 * 1024 + 1)
    if len(raw) > 8 * 1024 * 1024:
        return _bad("Image trop lourde (8 Mo max).")
    if not (raw[:8] == b"\x89PNG\r\n\x1a\n" or raw[:3] == b"\xff\xd8\xff" or (raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")):
        return _bad("Formats acceptés : PNG, JPEG, WEBP.")
    try:
        pix = pymupdf.Pixmap(raw)
        if max(pix.width, pix.height) > 2000:
            k = 2000 / max(pix.width, pix.height)
            pix = pymupdf.Pixmap(pix, int(pix.width * k), int(pix.height * k), None)
        if pix.alpha:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        png = pix.tobytes("png")
    except Exception:  # noqa: BLE001
        return _bad("Image illisible.")
    folder = Path(current_app.config["UPLOAD_DIR"]) / "exam-images"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.png"
    (folder / name).write_bytes(png)
    return jsonify(url=f"/api/exam-images/{name}"), 201


@bp.get("/exam-images/<name>")
def exam_image(name):
    if not (len(name) == 36 and name.endswith(".png") and all(c in "0123456789abcdef" for c in name[:32])):
        return _bad("Introuvable.", 404)
    resp = send_from_directory(Path(current_app.config["UPLOAD_DIR"]) / "exam-images", name, mimetype="image/png", max_age=86400)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


# --------------------------------------------------------------------------- AI
def _ai_error(exc) -> tuple:
    return _bad(str(exc) if str(exc) else "L’IA n’a pas pu répondre.", 503)


@bp.post("/admin/exam-papers/generate")
@permission_required("ai.generate")
def generate_paper():
    me = current_user()
    if (blocked := ai_control.quota_error(me, "exam_gen")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    data = _json()
    paper = _new_paper(title=str(data.get("title") or "Examen généré")[:255], created_by_id=me.id, origin="ai",
                       year=datetime.now().year, subject_slug=(subj.teacher_subjects(me) or ["svt"])[0])
    if (err := _fill_meta(paper, {k: v for k, v in data.items() if k in ("subject", "branch", "level", "session", "exam_type",
                                                                         "language", "duration_minutes", "chapter_ids", "year")})):
        return _bad(err)
    cfg = ai_control.control()["exam_gen"]
    points = _num(data.get("points"), cfg["default_points"]) or 20
    ids = [int(c) for c in paper.chapter_ids.split(",") if c]
    chapters = ", ".join(c.title for c in Chapter.query.filter(Chapter.id.in_(ids or [0]))) or "programme de l’année"
    s = subj.subject(paper.subject_slug)
    lang = {"fr": "français", "ar": "arabe", "en": "anglais"}[paper.language]
    prompt = ai_control.fill("exam_generate", subject=s.name if s else paper.subject_slug, level=paper.level,
                             branch=paper.branch or "toutes", exam_type=paper.exam_type, duration=paper.duration_minutes,
                             points=points, language=lang, chapters=chapters,
                             instructions=str(data.get("instructions") or "")[:3000])
    try:
        text, model = ai_control.complete_logged(
            [{"role": "system", "content": ai_control.system_addendum(paper.subject_slug) or "Tu conçois des examens."},
             {"role": "user", "content": prompt}], "exam_gen", me, max_tokens=cfg["max_tokens"])
        raw = ai_control.parse_json(text)
    except Exception as exc:  # noqa: BLE001
        return _ai_error(exc)
    base = _skeleton(paper)
    base["parts"] = (raw.get("parts") if isinstance(raw, dict) else None) or []
    paper.data_json = json.dumps(normalize(base), ensure_ascii=False)
    if not paper.total_points():
        return _bad("L’IA a renvoyé un examen sans question exploitable. Réessayez ou précisez la consigne.", 502)
    db.session.add(paper)
    db.session.flush()
    _revision(paper, f"Généré par IA ({model})")
    audit("exam_paper.generate", paper, paper.title, details={"model": model})
    db.session.commit()
    return jsonify(paper=paper.to_dict(full=True), model=model,
                   warning=None if abs(paper.total_points() - points) < 0.01 else
                   f"Total obtenu {paper.total_points()} pts au lieu de {points} : ajustez le barème."), 201


@bp.post("/admin/exam-papers/<int:paper_id>/generate-correction")
@permission_required("ai.generate")
def generate_correction(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    me = current_user()
    if not _can_edit(paper):
        return _bad("Accès refusé.", 403)
    if (blocked := ai_control.quota_error(me, "exam_gen")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    data = paper.data
    shell = {"parts": [{"title": p["title"], "exercises": [{"title": e["title"], "intro": e["intro"],
                                                             "documents": [{"caption": d["caption"], "content": d["content"][:3000]} for d in e["documents"]],
                                                             "questions": [{"text": q["text"], "points": q["points"]} for q in e["questions"]]}
                                                            for e in p["exercises"]]} for p in data.get("parts", [])]}
    try:
        text, model = ai_control.complete_logged(
            [{"role": "user", "content": ai_control.fill("exam_correction", exam_json=json.dumps(shell, ensure_ascii=False))}],
            "exam_gen", me, max_tokens=ai_control.control()["exam_gen"]["max_tokens"])
        raw = ai_control.parse_json(text)
    except Exception as exc:  # noqa: BLE001
        return _ai_error(exc)
    _revision(paper, "Avant corrigé IA")
    filled = 0
    new = copy.deepcopy(data)
    for pi, part in enumerate(new.get("parts", [])):
        rp = (raw.get("parts") or [])[pi] if isinstance(raw, dict) and pi < len(raw.get("parts") or []) else {}
        for ei, ex in enumerate(part["exercises"]):
            re_ = (rp.get("exercises") or [])[ei] if ei < len(rp.get("exercises") or []) else {}
            for qi, q in enumerate(ex["questions"]):
                rq = (re_.get("questions") or [])[qi] if qi < len(re_.get("questions") or []) else {}
                if rq.get("answer"):
                    q["answer"] = str(rq["answer"])[:20000]
                    filled += 1
                if rq.get("marking"):
                    q["marking"] = str(rq["marking"])[:6000]
    paper.data_json = json.dumps(normalize(new), ensure_ascii=False)
    audit("exam_paper.ai_correction", paper, paper.title, details={"model": model, "filled": filled})
    db.session.commit()
    return jsonify(paper=paper.to_dict(full=True), filled=filled, model=model)


# --------------------------------------------------------------------------- Espace BAC link
@bp.post("/admin/exam-papers/<int:paper_id>/to-bac")
@permission_required("exams.design")
def send_to_bac(paper_id):
    paper = db.get_or_404(ExamPaper, paper_id)
    if paper.status != "published":
        return _bad("Publiez d’abord l’examen.")
    if not has_permission(current_user(), "content.publish"):
        return _bad("Accès refusé.", 403)
    parts = []
    for p in paper.data.get("parts", []):
        pts = sum(q["points"] for e in p["exercises"] for q in e["questions"])
        parts.append({"title": p["title"][:120], "points": pts})
    exam = db.session.get(BacExam, paper.bac_exam_id) if paper.bac_exam_id else None
    if exam is None:
        exam = BacExam(year=paper.year or datetime.now().year, title=paper.title, created_by_id=current_user().id)
        db.session.add(exam)
    exam.title = paper.title
    exam.session = "normale" if paper.session not in BacExam.SESSIONS else paper.session
    exam.exam_type = "blanc" if paper.exam_type in ("blanc", "national", "regional") else "entrainement"
    exam.subject_slug, exam.branch = paper.subject_slug, paper.branch
    exam.duration_min = paper.duration_minutes
    exam.parts_json = json.dumps(parts, ensure_ascii=False)
    exam.chapters = paper.chapter_ids
    exam.notes = "Sujet conçu sur Ilmova (pas un sujet officiel)."
    exam.official = False
    exam.published = True
    db.session.flush()
    paper.bac_exam_id = exam.id
    audit("exam_paper.to_bac", paper, paper.title, details={"bac_exam": exam.id})
    db.session.commit()
    return jsonify(bac_exam_id=exam.id)


# --------------------------------------------------------------------------- students
@bp.get("/exam-papers")
def public_papers():
    q = ExamPaper.query.filter_by(status="published")
    if (s := request.args.get("subject")):
        q = q.filter(ExamPaper.subject_slug == s)
    return jsonify(papers=[p.to_dict() for p in q.order_by(ExamPaper.published_at.desc()).limit(300)])


@bp.get("/exam-papers/<int:paper_id>")
def public_paper(paper_id):
    """The student paper. The correction is included only for staff, or for a student who has
    submitted the linked Espace BAC exam (when the paper allows it)."""
    paper = db.get_or_404(ExamPaper, paper_id)
    me = current_user()
    staff = me is not None and has_permission(me, "exams.design")
    if paper.status != "published" and not staff:
        return _bad("Examen introuvable.", 404)
    unlocked = staff
    if not unlocked and me is not None and paper.bac_exam_id and paper.data.get("settings", {}).get("show_correction_after_submit", True):
        unlocked = ExamAttempt.query.filter_by(user_id=me.id, exam_id=paper.bac_exam_id, status="submitted").first() is not None
    want = request.args.get("correction") == "1"
    return jsonify(paper=paper.to_dict(full=True, with_answers=unlocked and want), template=template(),
                   correction_available=unlocked)


@bp.get("/bac-exams/<int:exam_id>/paper")
def bac_exam_paper(exam_id):
    paper = ExamPaper.query.filter_by(bac_exam_id=exam_id, status="published").first()
    if paper is None:
        return _bad("Aucun sujet conçu sur Ilmova pour cet examen.", 404)
    return public_paper(paper.id)


@bp.post("/exam-papers/<int:paper_id>/attempt")
@login_required
def mark_attempt(paper_id):
    """Count a simulation start (analytics: most attempted)."""
    from ..services import content_events
    paper = ExamPaper.query.filter_by(id=paper_id, status="published").first_or_404()
    content_events.record("exam_paper", paper.id, "attempt", current_user(), subject=paper.subject_slug)
    db.session.commit()
    return jsonify(ok=True)
