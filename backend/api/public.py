"""Read-only student endpoints. Only published content is ever returned."""
from flask import Blueprint, current_app, jsonify, request, send_from_directory

from ..models import Chapter, Document, Lesson, Term
from ..services.text import fold

bp = Blueprint("public", __name__, url_prefix="/api")


def _publish_due():
    """v10.2: scheduled lessons also go live on the first visit after their time (the scheduler
    does it too, but it may be switched off)."""
    from .admin_plus import publish_due
    publish_due()


@bp.get("/health")
def health():
    return jsonify(status="ok")


@bp.get("/stats")
def stats():
    """Real counts only. The landing page hides the stats block when everything is 0."""
    return jsonify(
        lessons=Lesson.query.filter_by(published=True).count(),
        documents=Document.query.filter_by(published=True, status="ready").count(),
        terms=Term.query.filter_by(published=True).count(),
        chapters=Chapter.query.filter_by(published=True).count(),
    )


@bp.get("/curriculum")
def curriculum():
    _publish_due()
    chapters = Chapter.query.filter_by(published=True).order_by(Chapter.domain, Chapter.position).all()
    return jsonify(chapters=[c.to_dict(include_lessons=True) for c in chapters])


def _subject_chapters():
    """v11: ?subject=<slug>[&branch=<slug>] → allowed chapter ids (None = no filter)."""
    from ..security import current_user
    from ..services import subjects as subj
    slug = (request.args.get("subject") or "").strip().lower()
    if slug not in subj.SUBJECT_SLUGS:
        return None
    branch = subj.effective_branch(current_user(), (request.args.get("branch") or "").strip().lower() or None)
    return subj.chapter_ids(slug, branch) or [-1]


@bp.get("/lessons")
def lessons():
    _publish_due()
    query = Lesson.query.filter_by(published=True)
    if (ids := _subject_chapters()) is not None:
        query = query.filter(Lesson.chapter_id.in_(ids))
    rows = query.order_by(Lesson.updated_at.desc()).limit(50).all()
    return jsonify(lessons=[lesson.to_dict(brief=True) | {"chapter": lesson.chapter.title if lesson.chapter else None}
                            for lesson in rows])


@bp.get("/lessons/<int:lesson_id>")
def lesson_detail(lesson_id):
    _publish_due()
    lesson = Lesson.query.filter_by(id=lesson_id, published=True).first()
    if not lesson:
        return jsonify(error="Leçon introuvable."), 404
    docs = Document.query.filter_by(lesson_id=lesson.id, published=True, status="ready").all()
    terms = Term.query.filter_by(lesson_id=lesson.id, published=True).all()
    from ..models import LessonProgress
    from ..security import current_user
    user = current_user()
    completed = bool(user and LessonProgress.query.filter_by(user_id=user.id, lesson_id=lesson.id).first())
    from ..security import client_ip
    from ..services import content_events
    from ..services import subjects as _subj
    from ..extensions import db as _db
    if content_events.record("lesson", lesson.id, "view", user, subject=_subj.subject_of(lesson) or "",
                             visitor_key=client_ip()):
        _db.session.commit()
    if user is not None:                               # SVT Points: a lesson pays only some time after opening
        from ..extensions import db
        from ..services import points
        if points.mark(user, f"open:lesson:{lesson.id}"):
            db.session.commit()
    from ..resources import lesson_documents_for
    return jsonify(lesson=lesson.to_dict(), documents=[d.to_dict() for d in docs],
                   terms=[t.to_dict() for t in terms], completed=completed,
                   external_documents=lesson_documents_for(lesson.chapter.slug if lesson.chapter else None))


@bp.get("/documents")
def documents():
    from ..security import current_user
    query = Document.query.filter_by(published=True, status="ready")
    if current_user() is None:                              # v13: members-only documents
        query = query.filter(Document.visibility == "public")
    slug = (request.args.get("subject") or "").strip().lower()
    if slug:          # v11: documents carry their subject (old documents are SVT)
        query = query.filter(Document.subject_slug == slug) if slug != "svt" else \
            query.filter((Document.subject_slug == "svt") | (Document.subject_slug.is_(None)) | (Document.subject_slug == ""))
    docs = query.order_by(Document.created_at.desc()).all()
    return jsonify(documents=[d.to_dict() for d in docs])


@bp.get("/terms")
def terms():
    q = request.args.get("q", "").strip()
    query = Term.query.filter_by(published=True)
    chapter_id = request.args.get("chapter_id", type=int)
    unit_id = request.args.get("unit_id", type=int)
    if chapter_id or unit_id:
        lessons = Lesson.query.join(Chapter)
        lessons = lessons.filter(Chapter.id == chapter_id) if chapter_id else lessons.filter(Chapter.unit_id == unit_id)
        query = query.filter(Term.lesson_id.in_([lesson.id for lesson in lessons]))
    elif (ids := _subject_chapters()) is not None:      # v11: one subject's vocabulary
        lesson_ids = [lid for (lid,) in Lesson.query.with_entities(Lesson.id).filter(Lesson.chapter_id.in_(ids))]
        query = query.filter(Term.lesson_id.in_(lesson_ids or [-1]))
    rows = query.order_by(Term.term_fr).all()
    if q:
        # Accent/diacritic-insensitive match in Python: the dictionary is small (hundreds of rows).
        needle = fold(q)
        rows = [t for t in rows if needle in fold(f"{t.term_fr} {t.term_ar} {t.related} {t.definition}")]
    return jsonify(terms=[t.to_dict() for t in rows])


@bp.get("/documents/<int:doc_id>/file")
def document_file(doc_id):
    """The PDF itself, for published and processed documents only (preview, print, download)."""
    doc = Document.query.filter_by(id=doc_id, published=True, status="ready").first_or_404()
    from ..security import client_ip, current_user
    user = current_user()
    if (doc.visibility or "public") != "public" and user is None:
        return jsonify(error="Document réservé aux membres : connectez-vous."), 401
    download = request.args.get("download") == "1"
    if download:                                             # v13: real download count
        from ..extensions import db
        from ..services import content_events
        content_events.record("document", doc.id, "download", user, subject=doc.subject_slug, visitor_key=client_ip())
        db.session.commit()
    name = doc.original_filename if doc.original_filename.lower().endswith(".pdf") else f"{doc.title}.pdf"
    resp = send_from_directory(current_app.config["UPLOAD_DIR"], doc.stored_filename, mimetype="application/pdf",
                               as_attachment=download, download_name=name, max_age=3600)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp
