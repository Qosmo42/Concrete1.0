"""v13 programme structure managed from the admin: create / safely delete subjects, units (with
semester and level), academic levels, duplicate a lesson, move a lesson to another chapter.

Moving and editing chapters and lessons already exist in api/admin.py (v5–v11).
"""
import json
import re

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import (BacBranch, BacExam, Chapter, Document, ExamPaper, Lesson, LessonRevision, Setting, Subject, Unit,
                      Video)
from ..permissions import can_edit_content
from ..security import audit, current_user, permission_required
from ..services import subjects as subj

bp = Blueprint("structure", __name__, url_prefix="/api/admin")

SLUG = re.compile(r"^[a-z][a-z0-9-]{1,19}$")
LEVELS_KEY = "academic.levels"
DEFAULT_LEVELS = ["TC", "1BAC", "2BAC"]
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


# --------------------------------------------------------------------------- levels
def levels() -> list[str]:
    try:
        value = json.loads(Setting.get(LEVELS_KEY, "") or "[]")
    except ValueError:
        value = []
    return value if isinstance(value, list) and value else DEFAULT_LEVELS


@bp.get("/levels")
@permission_required("content.manage_own")
def get_levels():
    return jsonify(levels=levels())


@bp.put("/levels")
@permission_required("content.manage_all")
def put_levels():
    items = _json().get("levels")
    if not isinstance(items, list) or not items or len(items) > 20:
        return _bad("Liste de niveaux invalide (1 à 20).")
    clean = list(dict.fromkeys(" ".join(str(i).split())[:40] for i in items if str(i).strip()))
    Setting.put(LEVELS_KEY, json.dumps(clean, ensure_ascii=False))
    audit("levels.update", target_label="Niveaux", details=clean)
    db.session.commit()
    return jsonify(levels=clean)


# --------------------------------------------------------------------------- subjects
@bp.post("/subjects")
@permission_required("content.manage_all")
def create_subject():
    data = _json()
    slug = str(data.get("slug") or "").strip().lower()
    if not SLUG.match(slug):
        return _bad("Identifiant : 2 à 20 caractères, lettres minuscules, chiffres ou tirets (ex. « histoire-geo »).")
    if Subject.query.filter_by(slug=slug).first():
        return _bad("Cette matière existe déjà.")
    name = " ".join(str(data.get("name") or "").split())[:80]
    if not name:
        return _bad("Le nom est obligatoire.")
    color = str(data.get("color") or "#4F46E5")
    if not HEX.match(color):
        return _bad("Couleur au format #rrggbb.")
    s = Subject(slug=slug, name=name, name_ar=str(data.get("name_ar") or "")[:80], short=str(data.get("short") or name)[:12],
                color=color, icon=str(data.get("icon") or "book")[:20], tagline=str(data.get("tagline") or "")[:200],
                description=str(data.get("description") or "")[:4000], active=bool(data.get("active", True)),
                levels=",".join(str(x)[:40] for x in (data.get("levels") or ["2BAC"])),
                position=(db.session.query(db.func.max(Subject.position)).scalar() or 0) + 1)
    db.session.add(s)
    for b in BacBranch.query.filter(BacBranch.slug.in_(data.get("branches") or [])):
        tags = [t for t in b.subjects.split(",") if t]
        if slug not in tags:
            b.subjects = ",".join(tags + [slug])
    db.session.flush()
    audit("subject.create", s, s.name)
    db.session.commit()
    return jsonify(subject=s.to_dict()), 201


@bp.patch("/subjects/<slug>/details")
@permission_required("content.manage_all")
def update_subject_details(slug):
    s = subj.subject(slug)
    if not s:
        return _bad("Matière inconnue.", 404)
    data = _json()
    if "description" in data:
        s.description = str(data["description"] or "")[:4000]
    if "levels" in data:
        items = data["levels"] if isinstance(data["levels"], list) else str(data["levels"]).split(",")
        s.levels = ",".join(str(x).strip()[:40] for x in items if str(x).strip())
    audit("subject.update", s, s.name, details={"keys": sorted(data)})
    db.session.commit()
    return jsonify(subject=s.to_dict())


def subject_usage(s: Subject) -> dict:
    return {"units": Unit.query.filter_by(subject_id=s.id).count(),
            "chapters": Chapter.query.filter_by(subject_id=s.id).count(),
            "documents": Document.query.filter_by(subject_slug=s.slug).count(),
            "videos": Video.query.filter_by(subject_slug=s.slug).count(),
            "bac_exams": BacExam.query.filter_by(subject_slug=s.slug).count(),
            "exam_papers": ExamPaper.query.filter_by(subject_slug=s.slug).count()}


@bp.get("/subjects/<slug>/usage")
@permission_required("content.manage_all")
def get_subject_usage(slug):
    s = subj.subject(slug)
    if not s:
        return _bad("Matière inconnue.", 404)
    return jsonify(usage=subject_usage(s))


@bp.delete("/subjects/<slug>")
@permission_required("content.manage_all")
def delete_subject(slug):
    """Safe delete: only an EMPTY subject is deleted. A subject with content is hidden instead
    (active=False), so no lesson, PDF, video or exam is ever lost by this button."""
    s = subj.subject(slug)
    if not s:
        return _bad("Matière inconnue.", 404)
    if str(_json().get("confirm", "")).strip().lower() != slug:
        return _bad(f"Tapez l’identifiant « {slug} » pour confirmer.")
    usage = subject_usage(s)
    if any(usage.values()):
        s.active = False
        audit("subject.hide", s, s.name, details=usage)
        db.session.commit()
        return jsonify(deleted=False, hidden=True, usage=usage,
                       message="La matière contient du contenu : elle a été masquée (rien n’a été supprimé).")
    for b in BacBranch.query.all():
        tags = [t for t in b.subjects.split(",") if t and t != slug]
        b.subjects = ",".join(tags)
    audit("subject.delete", s, s.name)
    db.session.delete(s)
    db.session.commit()
    return jsonify(deleted=True)


@bp.put("/subjects/order")
@permission_required("content.manage_all")
def order_subjects():
    order = _json().get("order")
    if not isinstance(order, list):
        return _bad("Ordre invalide.")
    rows = {s.slug: s for s in Subject.query.all()}
    for pos, slug in enumerate(order, start=1):
        if slug in rows:
            rows[slug].position = pos
    audit("subject.order", target_label="Matières", details=order)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/branches")
@permission_required("content.manage_all")
def create_branch():
    data = _json()
    slug = str(data.get("slug") or "").strip().lower()
    if not SLUG.match(slug):
        return _bad("Identifiant de filière invalide (ex. « sm-c »).")
    if BacBranch.query.filter_by(slug=slug).first():
        return _bad("Cette filière existe déjà.")
    name = " ".join(str(data.get("name") or "").split())[:120]
    if not name:
        return _bad("Le nom est obligatoire.")
    tags = [t for t in (data.get("subjects") or []) if t in subj.SUBJECT_SLUGS]
    b = BacBranch(slug=slug, name=name, name_ar=str(data.get("name_ar") or "")[:120], track=str(data.get("track") or "")[:40],
                  subjects=",".join(tags), position=(db.session.query(db.func.max(BacBranch.position)).scalar() or 0) + 1)
    db.session.add(b)
    db.session.flush()
    audit("branch.create", b, b.name)
    db.session.commit()
    return jsonify(branch=b.to_dict()), 201


# --------------------------------------------------------------------------- units
def _fill_unit(u: Unit, data: dict, creating=False) -> str | None:
    if creating or "title" in data:
        title = " ".join(str(data.get("title") or "").split())[:255]
        if not title:
            return "Le titre est obligatoire."
        u.title = title
    if "title_ar" in data:
        u.title_ar = str(data["title_ar"] or "")[:255]
    if creating or "subject" in data:
        s = subj.subject(data.get("subject"))
        if not s:
            return "Matière inconnue."
        u.subject_id = s.id
        if creating:
            u.domain = "biologie" if s.slug == "svt" else (s.slug if s.slug in Chapter.DOMAINS else "general")
    if "semester" in data:
        sem = data["semester"]
        if sem in (None, "", 0, "0"):
            u.semester = None
        elif str(sem) in ("1", "2"):
            u.semester = int(sem)
        else:
            return "Semestre : 1, 2 ou vide."
    if "level" in data:
        u.level = str(data["level"] or "2BAC")[:40]
    if "branches" in data:
        items = data["branches"] if isinstance(data["branches"], list) else str(data["branches"] or "").split(",")
        u.branches = ",".join(b.strip() for b in items if b.strip())[:120]
    if "position" in data and str(data["position"]).isdigit():
        u.position = int(data["position"])
    if "published" in data:
        u.published = bool(data["published"])
    if "exam_weight" in data:
        w = data["exam_weight"]
        u.exam_weight = int(w) if str(w).isdigit() and int(w) <= 100 else None
    return None


@bp.get("/units")
@permission_required("content.manage_own")
def list_units():
    q = Unit.query
    if (s := subj.subject(request.args.get("subject"))):
        q = q.filter(Unit.subject_id == s.id)
    return jsonify(units=[u.to_dict() | {"chapter_count": len(u.chapters)} for u in q.order_by(Unit.subject_id, Unit.position)])


@bp.post("/units")
@permission_required("content.manage_all")
def create_unit():
    data = _json()
    u = Unit(slug="", title="")
    if (err := _fill_unit(u, data, creating=True)):
        return _bad(err)
    import uuid
    u.slug = f"u-{uuid.uuid4().hex[:10]}"
    if not u.position:
        u.position = (db.session.query(db.func.max(Unit.position)).filter(Unit.subject_id == u.subject_id).scalar() or 0) + 1
    db.session.add(u)
    db.session.flush()
    audit("unit.create", u, u.title)
    db.session.commit()
    return jsonify(unit=u.to_dict()), 201


@bp.patch("/units/<int:unit_id>")
@permission_required("content.manage_all")
def update_unit(unit_id):
    u = db.get_or_404(Unit, unit_id)
    if (err := _fill_unit(u, _json())):
        return _bad(err)
    audit("unit.update", u, u.title)
    db.session.commit()
    return jsonify(unit=u.to_dict())


@bp.delete("/units/<int:unit_id>")
@permission_required("content.manage_all")
def delete_unit(unit_id):
    u = db.get_or_404(Unit, unit_id)
    if u.chapters:
        return _bad("Cette unité contient des chapitres : déplacez-les ou supprimez-les d’abord.", 409)
    audit("unit.delete", u, u.title)
    db.session.delete(u)
    db.session.commit()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- lessons: duplicate & move
@bp.post("/lessons/<int:lesson_id>/duplicate")
@permission_required("content.manage_own")
def duplicate_lesson(lesson_id):
    src = db.get_or_404(Lesson, lesson_id)
    me = current_user()
    target_chapter = _json().get("chapter_id", src.chapter_id)
    if target_chapter and not db.session.get(Chapter, int(target_chapter)):
        return _bad("Chapitre inconnu.")
    copy = Lesson(chapter_id=int(target_chapter) if target_chapter else None, title=f"{src.title} (copie)"[:255],
                  content=src.content, summary=src.summary, title_ar=src.title_ar, key_points=src.key_points,
                  common_mistakes=src.common_mistakes, explanation_ar=src.explanation_ar,
                  explanation_darija=src.explanation_darija, source_note=src.source_note, origin="staff",
                  verified=False, published=False, created_by_id=me.id,
                  position=(db.session.query(db.func.max(Lesson.position)).filter(Lesson.chapter_id == src.chapter_id).scalar() or 0) + 1)
    db.session.add(copy)
    db.session.flush()
    from ..services import retrieval
    try:
        retrieval.index_lesson(copy)
    except Exception:  # noqa: BLE001 - indexing is best effort, the copy itself is saved
        pass
    audit("lesson.duplicate", copy, copy.title, details={"from": src.id})
    db.session.commit()
    return jsonify(lesson=copy.to_dict()), 201


@bp.post("/lessons/<int:lesson_id>/move")
@permission_required("content.manage_own")
def move_lesson(lesson_id):
    lesson = db.get_or_404(Lesson, lesson_id)
    if not can_edit_content(current_user(), lesson):
        return _bad("Vous ne pouvez modifier que vos propres contenus.", 403)
    cid = _json().get("chapter_id")
    chapter = db.session.get(Chapter, int(cid)) if str(cid or "").isdigit() else None
    if not chapter:
        return _bad("Chapitre de destination inconnu.")
    old = lesson.chapter_id
    lesson.chapter_id = chapter.id
    lesson.position = (db.session.query(db.func.max(Lesson.position)).filter(Lesson.chapter_id == chapter.id).scalar() or 0) + 1
    audit("lesson.move", lesson, lesson.title, details={"from": old, "to": chapter.id})
    db.session.commit()
    return jsonify(lesson=lesson.to_dict())


@bp.get("/lessons/<int:lesson_id>/preview")
@permission_required("content.manage_own")
def preview_lesson(lesson_id):
    """Staff preview of a draft exactly as students will see it."""
    lesson = db.get_or_404(Lesson, lesson_id)
    docs = Document.query.filter_by(lesson_id=lesson.id).all()
    revisions = LessonRevision.query.filter_by(lesson_id=lesson.id).count()
    return jsonify(lesson=lesson.to_dict(), documents=[d.to_dict() for d in docs], revisions=revisions)


# --------------------------------------------------------------------------- unified content studio
@bp.get("/studio/items")
@permission_required("content.manage_own")
def studio_items():
    """One list of every content type (lessons, PDFs, videos, exercises, exam papers, BAC papers) with
    its real status, so editors find what needs work in one place. Editing opens each type's editor."""
    from ..models import Exercise
    me = current_user()
    want = set((request.args.get("type") or "lesson,document,video,exercise,exam_paper,bac_exam").split(","))
    subject = (request.args.get("subject") or "").strip().lower()
    status = request.args.get("status") or ""
    q = (request.args.get("q") or "").strip().lower()
    mine = request.args.get("mine") == "1"
    chapters = {c.id: c for c in Chapter.query.all()}
    subjects_by_id = {s.id: s.slug for s in Subject.query.all()}

    def chap_subject(cid):
        c = chapters.get(cid)
        return subjects_by_id.get(c.subject_id) if c is not None and c.subject_id else ("svt" if c is not None else "")

    items = []

    def add(kind, o, title, subj_slug, st, link, chapter_id=None):
        if subject and subj_slug != subject:
            return
        if status and st != status:
            return
        if q and q not in (title or "").lower():
            return
        if mine and getattr(o, "created_by_id", None) != me.id:
            return
        updated = getattr(o, "updated_at", None) or getattr(o, "created_at", None)
        items.append({"type": kind, "id": o.id, "title": title, "subject": subj_slug, "status": st, "link": link,
                      "chapter": chapters[chapter_id].title if chapter_id in chapters else None,
                      "origin": getattr(o, "origin", "staff"), "mine": getattr(o, "created_by_id", None) == me.id,
                      "updated_at": updated.isoformat() if updated else None})

    def rev_status(o):
        return "published" if o.published else ("review" if getattr(o, "verified", False) else "draft")

    if "lesson" in want:
        for o in Lesson.query.all():
            add("lesson", o, o.title, chap_subject(o.chapter_id) if o.chapter_id else "", rev_status(o), "/admin/programme", o.chapter_id)
    if "document" in want:
        for o in Document.query.all():
            add("document", o, o.title, o.subject_slug or "svt", "error" if o.status == "error" else rev_status(o),
                f"/admin/bibliotheque-pdf", o.chapter_id)
    if "video" in want:
        for o in Video.query.all():
            add("video", o, o.title, o.subject_slug, {"published": "published", "review": "review"}.get(o.status, "draft"),
                "/admin/videos", o.chapter_id)
    if "exercise" in want:
        for o in Exercise.query.all():
            add("exercise", o, o.title, chap_subject(o.chapter_id), rev_status(o), "/admin/bibliotheque", o.chapter_id)
    if "exam_paper" in want:
        for o in ExamPaper.query.all():
            add("exam_paper", o, o.title, o.subject_slug, {"published": "published", "review": "review", "archived": "archived"}.get(o.status, "draft"),
                f"/admin/examens?id={o.id}")
    if "bac_exam" in want:
        for o in BacExam.query.all():
            add("bac_exam", o, o.title, o.subject_slug, "published" if o.published else "draft", "/admin/archive-bac")
    items.sort(key=lambda i: i["updated_at"] or "", reverse=True)
    counts = {}
    for i in items:
        counts[i["status"]] = counts.get(i["status"], 0) + 1
    return jsonify(items=items[:1000], total=len(items), counts=counts)
