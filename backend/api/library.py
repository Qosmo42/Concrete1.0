"""v13 learning library: PDF covers, reader state (last page, bookmarks), search inside a PDF,
view tracking, personal library (saved items), smart search across all content, and user reports.

Admin side of documents (replace with versions, extended metadata) is here too, under /api/admin.
"""
import os
import uuid

import pymupdf
from flask import Blueprint, current_app, jsonify, request, send_from_directory
from sqlalchemy import func, or_

from ..extensions import db
from ..models import (BacExam, Chapter, Chunk, ContentReport, Document, DocumentVersion, ExamPaper, Exercise, Lesson,
                      Philosopher, PhiloConcept, ReadingState, SavedItem, Term, User, Video, utcnow)
from ..permissions import can_edit_content, has_permission
from ..security import audit, client_ip, current_user, login_required, permission_required
from ..services import content_events, doc_convert, retrieval
from ..services import subjects as subj
from ..services.text import fold

bp = Blueprint("library", __name__, url_prefix="/api")

COVER_DIR = "covers"
VERSION_DIR = "versions"


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


def _upload_dir(*parts) -> str:
    path = os.path.join(current_app.config["UPLOAD_DIR"], *parts)
    os.makedirs(path, exist_ok=True)
    return path


# --------------------------------------------------------------------------- access
def doc_visible(doc: Document | None, user) -> bool:
    if doc is None or doc.status != "ready":
        return False
    if user is not None and has_permission(user, "content.manage_own"):
        return True
    if not doc.published:
        return False
    return (doc.visibility or "public") == "public" or user is not None


def make_cover(doc: Document) -> bool:
    """First page as a small JPEG (cover preview). The PDF itself is never modified."""
    src = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    if not os.path.exists(src):
        return False
    try:
        with pymupdf.open(src) as pdf:
            if pdf.page_count == 0:
                return False
            page = pdf[0]
            zoom = 360 / max(page.rect.width, 1)
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            name = f"{uuid.uuid4().hex}.jpg"
            pix.save(os.path.join(_upload_dir(COVER_DIR), name), jpg_quality=78)
    except Exception:            # a damaged PDF must not break the upload; the cover is optional
        current_app.logger.warning("cover generation failed for document %s", doc.id, exc_info=True)
        return False
    old = doc.cover_filename
    doc.cover_filename = name
    if old:
        try:
            os.remove(os.path.join(_upload_dir(COVER_DIR), old))
        except OSError:
            pass
    return True


def refresh_file_facts(doc: Document) -> None:
    path = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    if os.path.exists(path):
        doc.file_size = os.path.getsize(path)
    try:
        with pymupdf.open(path) as pdf:
            sample = "".join(pdf[i].get_text() for i in range(min(pdf.page_count, 3)))
            doc.scanned = pdf.page_count > 0 and len(sample.strip()) < 30
    except Exception:
        pass
    make_cover(doc)


@bp.get("/documents/<int:doc_id>/cover")
def document_cover(doc_id):
    doc = db.session.get(Document, doc_id)
    if not doc_visible(doc, current_user()):
        return _bad("Document introuvable.", 404)
    if not doc.cover_filename:
        if not make_cover(doc):
            return _bad("Pas d'aperçu.", 404)
        db.session.commit()
    resp = send_from_directory(_upload_dir(COVER_DIR), doc.cover_filename, mimetype="image/jpeg", max_age=86400)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.get("/documents/<int:doc_id>/info")
def document_info(doc_id):
    """Reader: metadata + my reading state. Members-only documents need a login."""
    user = current_user()
    doc = db.session.get(Document, doc_id)
    if not doc_visible(doc, user):
        return _bad("Document introuvable ou réservé aux membres.", 404)
    state = ReadingState.query.filter_by(user_id=user.id, document_id=doc.id).first() if user else None
    saved = bool(user and SavedItem.query.filter_by(user_id=user.id, item_type="document", item_id=doc.id).first())
    file_url = f"/api/documents/{doc.id}/file" if doc.published else f"/api/admin/documents/{doc.id}/file"
    from .control import platform_setting
    return jsonify(document=doc.to_dict(), reading=state.to_dict() if state else None, saved=saved, file_url=file_url,
                   allow_download=bool(platform_setting("allow_pdf_download")))


@bp.get("/documents/<int:doc_id>/search")
def document_search(doc_id):
    """Search inside the PDF from its indexed text (works for scanned PDFs once OCR ran)."""
    doc = db.session.get(Document, doc_id)
    if not doc_visible(doc, current_user()):
        return _bad("Document introuvable.", 404)
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify(results=[])
    needle = fold(q)
    out = []
    for c in Chunk.query.filter_by(document_id=doc.id).order_by(Chunk.page, Chunk.position):
        folded = fold(c.text)
        pos = folded.find(needle)
        if pos >= 0:
            start = max(0, pos - 80)
            out.append({"page": c.page, "excerpt": ("…" if start else "") + c.text[start:start + 220].strip() + "…"})
        if len(out) >= 60:
            break
    return jsonify(results=out, scanned=bool(doc.scanned))


@bp.put("/documents/<int:doc_id>/reading")
@login_required
def save_reading(doc_id):
    user = current_user()
    doc = db.session.get(Document, doc_id)
    if not doc_visible(doc, user):
        return _bad("Document introuvable.", 404)
    data = _json()
    state = ReadingState.query.filter_by(user_id=user.id, document_id=doc.id).first()
    if state is None:
        state = ReadingState(user_id=user.id, document_id=doc.id)
        db.session.add(state)
    pages = max(1, int(doc.page_count or data.get("page_count") or 1))
    try:
        state.last_page = max(1, min(pages, int(data.get("last_page", state.last_page or 1))))
    except (TypeError, ValueError):
        return _bad("Page invalide.")
    state.page_count = pages
    if "bookmarks" in data:
        marks = []
        for b in (data.get("bookmarks") or [])[:200]:
            try:
                page = int(b.get("page"))
            except (TypeError, ValueError, AttributeError):
                continue
            if 1 <= page <= pages:
                marks.append({"page": page, "label": str(b.get("label") or f"Page {page}")[:80]})
        import json
        state.bookmarks_json = json.dumps(sorted({m["page"]: m for m in marks}.values(), key=lambda m: m["page"]),
                                          ensure_ascii=False)
    db.session.commit()
    return jsonify(reading=state.to_dict())


@bp.get("/me/reading")
@login_required
def my_reading():
    user = current_user()
    rows = ReadingState.query.filter_by(user_id=user.id).order_by(ReadingState.updated_at.desc()).limit(30).all()
    out = []
    for r in rows:
        doc = db.session.get(Document, r.document_id)
        if doc_visible(doc, user):
            out.append(r.to_dict() | {"title": doc.title, "cover_url": doc.to_dict()["cover_url"], "subject": doc.subject_slug})
    return jsonify(items=out)


# --------------------------------------------------------------------------- view tracking
TRACKABLE = {"lesson": Lesson, "document": Document, "video": Video, "exercise": Exercise, "exam": BacExam,
             "exam_paper": ExamPaper}


@bp.post("/content/view")
def content_view():
    data = _json()
    kind, cid = data.get("type"), data.get("id")
    model = TRACKABLE.get(kind)
    try:
        cid = int(cid)
    except (TypeError, ValueError):
        return _bad("Contenu invalide.")
    obj = db.session.get(model, cid) if model else None
    if obj is None:
        return _bad("Contenu introuvable.", 404)
    user = current_user()
    if kind == "document" and not doc_visible(obj, user):
        return _bad("Contenu introuvable.", 404)
    counted = content_events.record(kind, cid, "view", user, subject=_subject_of(obj), visitor_key=client_ip())
    db.session.commit()
    return jsonify(counted=counted)


def _subject_of(obj) -> str:
    slug = getattr(obj, "subject_slug", None)
    if slug:
        return slug
    try:
        return subj.subject_of(obj) or ""
    except Exception:
        return ""


# --------------------------------------------------------------------------- personal library
def _describe(item_type: str, item_id: int, user) -> dict | None:
    """Title + link of a saved item, or None when it no longer exists / is not visible."""
    if item_type == "lesson":
        o = Lesson.query.filter_by(id=item_id, published=True).first()
        return o and {"title": o.title, "link": f"/app/cours/{o.id}", "subject": _subject_of(o)}
    if item_type == "document":
        o = db.session.get(Document, item_id)
        return doc_visible(o, user) and {"title": o.title, "link": f"/app/lecteur/{o.id}", "subject": o.subject_slug,
                                          "cover_url": o.to_dict()["cover_url"]} or None
    if item_type == "video":
        o = Video.query.filter_by(id=item_id, status="published").first()
        return o and {"title": o.title, "link": f"/app/videos/{o.id}", "subject": o.subject_slug}
    if item_type == "exercise":
        o = Exercise.query.filter_by(id=item_id, published=True).first()
        return o and {"title": o.title, "link": f"/app/exercices?id={o.id}", "subject": _subject_of(o)}
    if item_type == "exam":
        o = BacExam.query.filter_by(id=item_id, published=True).first()
        return o and {"title": o.title, "link": f"/app/bac/examen/{o.id}", "subject": o.subject_slug}
    if item_type == "exam_paper":
        o = ExamPaper.query.filter_by(id=item_id, status="published").first()
        return o and {"title": o.title, "link": f"/app/examens/{o.id}", "subject": o.subject_slug}
    if item_type == "philosopher":
        o = Philosopher.query.filter_by(id=item_id, published=True).first()
        return o and {"title": o.name_ar, "link": f"/app/philosophie/philosophes?id={o.id}", "subject": "philo"}
    return None


@bp.get("/me/saved")
@login_required
def saved_list():
    user = current_user()
    q = SavedItem.query.filter_by(user_id=user.id)
    if (t := request.args.get("type")) in SavedItem.TYPES:
        q = q.filter_by(item_type=t)
    out = []
    for s in q.order_by(SavedItem.created_at.desc()).limit(500):
        info = _describe(s.item_type, s.item_id, user)
        if info:
            out.append({"type": s.item_type, "id": s.item_id, "note": s.note,
                        "saved_at": s.created_at.isoformat()} | info)
    return jsonify(items=out)


@bp.post("/me/saved")
@login_required
def saved_add():
    user = current_user()
    data = _json()
    t = data.get("type")
    try:
        item_id = int(data.get("id"))
    except (TypeError, ValueError):
        return _bad("Élément invalide.")
    if t not in SavedItem.TYPES or not _describe(t, item_id, user):
        return _bad("Élément introuvable.", 404)
    if not SavedItem.query.filter_by(user_id=user.id, item_type=t, item_id=item_id).first():
        if SavedItem.query.filter_by(user_id=user.id).count() >= 2000:
            return _bad("Bibliothèque pleine (2000 éléments).")
        db.session.add(SavedItem(user_id=user.id, item_type=t, item_id=item_id, note=str(data.get("note") or "")[:255]))
        db.session.commit()
    return jsonify(saved=True), 201


@bp.delete("/me/saved/<item_type>/<int:item_id>")
@login_required
def saved_remove(item_type, item_id):
    user = current_user()
    SavedItem.query.filter_by(user_id=user.id, item_type=item_type, item_id=item_id).delete()
    db.session.commit()
    return jsonify(saved=False)


# --------------------------------------------------------------------------- smart search
SEARCH_TYPES = ("lesson", "document", "video", "exercise", "exam", "exam_paper", "term", "philosopher", "concept")


def _chapter_map():
    return {c.id: c for c in Chapter.query.all()}


@bp.get("/search")
def smart_search():
    """Search across every published content type. Filters: type, subject, chapter_id, language, level."""
    user = current_user()
    q = (request.args.get("q") or "").strip()
    types = [t for t in (request.args.get("type") or "").split(",") if t in SEARCH_TYPES] or list(SEARCH_TYPES)
    subject = (request.args.get("subject") or "").strip().lower()
    chapter_id = request.args.get("chapter_id", type=int)
    language = (request.args.get("language") or "").strip().lower()
    level = (request.args.get("level") or "").strip()
    if len(q) < 2 and not (subject or chapter_id):
        return jsonify(results=[], counts={}, query=q)
    needle = fold(q) if q else ""
    chapters = _chapter_map()
    subject_chapters = set(subj.chapter_ids(subject) or []) if subject else None

    def text_ok(*parts):
        return not needle or needle in fold(" ".join(p or "" for p in parts))

    def chapter_ok(cid):
        if chapter_id and cid != chapter_id:
            return False
        if subject_chapters is not None and cid not in subject_chapters:
            return False
        return True

    results = []
    limit = 40
    if "lesson" in types:
        for o in Lesson.query.filter_by(published=True).limit(5000):
            if chapter_ok(o.chapter_id) and text_ok(o.title, o.title_ar, o.summary, o.key_points):
                ch = chapters.get(o.chapter_id)
                results.append({"type": "lesson", "id": o.id, "title": o.title, "subtitle": ch.title if ch else "",
                                "link": f"/app/cours/{o.id}", "language": "fr", "subject": subject or None})
    if "document" in types:
        query = Document.query.filter_by(published=True, status="ready")
        if subject:
            query = query.filter(Document.subject_slug == subject)
        if language:
            query = query.filter(Document.language == language)
        if level:
            query = query.filter(Document.level.ilike(f"%{level}%"))
        hit_ids = set()
        if needle:
            hit_ids = {s.ref_id for s in retrieval.search(q, top_k=40).sources if s.kind == "document"}
        for o in query.limit(5000):
            if not doc_visible(o, user):
                continue
            cid = o.chapter_id or (o.lesson.chapter_id if o.lesson else None)
            if chapter_id and cid != chapter_id:
                continue
            if o.id in hit_ids or text_ok(o.title, o.description, o.original_filename):
                results.append({"type": "document", "id": o.id, "title": o.title, "subtitle": o.description[:120],
                                "link": f"/app/lecteur/{o.id}", "language": o.language, "subject": o.subject_slug,
                                "cover_url": o.to_dict()["cover_url"]})
    if "video" in types:
        query = Video.query.filter_by(status="published")
        if subject:
            query = query.filter(Video.subject_slug == subject)
        if language:
            query = query.filter(Video.language == language)
        for o in query.limit(5000):
            if (not chapter_id or o.chapter_id == chapter_id) and text_ok(o.title, o.description, o.author):
                results.append({"type": "video", "id": o.id, "title": o.title, "subtitle": o.author,
                                "link": f"/app/videos/{o.id}", "language": o.language, "subject": o.subject_slug})
    if "exercise" in types:
        for o in Exercise.query.filter_by(published=True).limit(5000):
            if chapter_ok(o.chapter_id) and (not language or (o.language or "fr") == language) and text_ok(o.title, o.statement):
                ch = chapters.get(o.chapter_id)
                results.append({"type": "exercise", "id": o.id, "title": o.title, "subtitle": ch.title if ch else "",
                                "link": f"/app/exercices?id={o.id}", "language": o.language or "fr", "subject": subject or None})
    if "exam" in types:
        query = BacExam.query.filter_by(published=True)
        if subject:
            query = query.filter(BacExam.subject_slug == subject)
        for o in query.limit(2000):
            if text_ok(o.title, str(o.year), o.session, o.notes):
                results.append({"type": "exam", "id": o.id, "title": o.title, "subtitle": f"{o.year} · {o.session}",
                                "link": f"/app/bac/examen/{o.id}", "subject": o.subject_slug})
    if "exam_paper" in types:
        query = ExamPaper.query.filter_by(status="published")
        if subject:
            query = query.filter(ExamPaper.subject_slug == subject)
        if language:
            query = query.filter(ExamPaper.language == language)
        for o in query.limit(2000):
            if text_ok(o.title, o.session, o.exam_type):
                results.append({"type": "exam_paper", "id": o.id, "title": o.title,
                                "subtitle": f"{o.exam_type} · {o.duration_minutes} min", "link": f"/app/examens/{o.id}",
                                "language": o.language, "subject": o.subject_slug})
    if "term" in types and needle:
        for o in Term.query.filter_by(published=True).limit(5000):
            if text_ok(o.term_fr, o.term_ar, o.definition):
                results.append({"type": "term", "id": o.id, "title": o.term_fr, "subtitle": o.term_ar,
                                "link": f"/app/dictionnaire?q={o.term_fr}", "subject": None})
    if "philosopher" in types and (not subject or subject == "philo"):
        for o in Philosopher.query.filter_by(published=True):
            if text_ok(o.name_ar, o.name_fr, o.concepts, o.positions_json):
                results.append({"type": "philosopher", "id": o.id, "title": o.name_ar, "subtitle": o.name_fr,
                                "link": f"/app/philosophie/philosophes?id={o.id}", "language": "ar", "subject": "philo"})
    if "concept" in types and (not subject or subject == "philo") and needle:
        for o in PhiloConcept.query.all():
            if text_ok(o.term_ar, o.term_fr, o.definition_ar):
                results.append({"type": "concept", "id": o.id, "title": o.term_ar, "subtitle": o.term_fr,
                                "link": f"/app/philosophie/dictionnaire?q={o.term_ar}", "language": "ar", "subject": "philo"})
    # Title matches first
    if needle:
        results.sort(key=lambda r: (needle not in fold(r["title"] or ""), r["type"]))
    counts = {}
    for r in results:
        counts[r["type"]] = counts.get(r["type"], 0) + 1
    per_type, trimmed = {}, []
    for r in results:
        per_type[r["type"]] = per_type.get(r["type"], 0) + 1
        if per_type[r["type"]] <= limit:
            trimmed.append(r)
    return jsonify(results=trimmed, counts=counts, query=q)


# --------------------------------------------------------------------------- reports
CATEGORY_LABELS = {"wrong_answer": "Réponse incorrecte", "broken_pdf": "PDF défectueux", "broken_video": "Vidéo défectueuse",
                   "scientific_error": "Erreur scientifique", "translation_error": "Erreur de traduction",
                   "other": "Autre", "publication_request": "Demande de publication"}
REPORT_TARGETS = ("lesson", "document", "video", "exercise", "question", "exam", "exam_paper", "term", "philosopher",
                  "concept", "other")


def _staff_to_notify():
    from ..permissions import effective_permissions
    return [u for u in User.query.filter(User.is_active.is_(True), User.role != "student").all()
            if "reports.manage" in effective_permissions(u)]


@bp.post("/reports")
@login_required
def create_report():
    user = current_user()
    data = _json()
    category = data.get("category")
    target_type = data.get("target_type")
    if category not in ContentReport.CATEGORIES or category == "publication_request" or target_type not in REPORT_TARGETS:
        return _bad("Type de signalement invalide.")
    message = str(data.get("message") or "").strip()
    if len(message) < 5:
        return _bad("Décrivez le problème (5 caractères au moins).")
    from ..security import limiter
    if not limiter.allow(f"report:{user.id}", 10, 3600):
        return _bad("Trop de signalements en une heure. Réessayez plus tard.", 429)
    try:
        target_id = int(data["target_id"]) if data.get("target_id") not in (None, "") else None
    except (TypeError, ValueError):
        return _bad("Contenu invalide.")
    r = ContentReport(reporter_id=user.id, target_type=target_type, target_id=target_id, category=category,
                      target_label=str(data.get("target_label") or "")[:255], message=message[:4000])
    db.session.add(r)
    db.session.flush()
    from ..services import notify
    staff = _staff_to_notify()
    if staff:
        notify.send(staff, "system", f"Signalement : {CATEGORY_LABELS[category]}", r.target_label or target_type,
                    link="/admin/signalements", group="reports", push=False)
    db.session.commit()
    return jsonify(report=r.to_dict()), 201


@bp.get("/me/reports")
@login_required
def my_reports():
    rows = ContentReport.query.filter_by(reporter_id=current_user().id).order_by(ContentReport.created_at.desc()).limit(100)
    return jsonify(reports=[r.to_dict() for r in rows])


@bp.post("/admin/publication-requests")
@permission_required("content.manage_own")
def publication_request():
    """A teacher without the "publish" permission asks an editor/admin to publish an item."""
    user = current_user()
    data = _json()
    target_type = data.get("target_type")
    if target_type not in REPORT_TARGETS:
        return _bad("Contenu invalide.")
    try:
        target_id = int(data.get("target_id"))
    except (TypeError, ValueError):
        return _bad("Contenu invalide.")
    if ContentReport.query.filter_by(category="publication_request", target_type=target_type, target_id=target_id,
                                     status="open").first():
        return jsonify(ok=True, already=True)
    r = ContentReport(reporter_id=user.id, target_type=target_type, target_id=target_id, category="publication_request",
                      target_label=str(data.get("target_label") or "")[:255],
                      message=str(data.get("message") or "Merci de relire et publier ce contenu.")[:2000])
    db.session.add(r)
    db.session.commit()
    return jsonify(report=r.to_dict()), 201


@bp.get("/admin/reports")
@permission_required("reports.manage")
def admin_reports():
    q = ContentReport.query
    if (st := request.args.get("status")) in ContentReport.STATUSES:
        q = q.filter_by(status=st)
    if (cat := request.args.get("category")) in ContentReport.CATEGORIES:
        q = q.filter_by(category=cat)
    rows = q.order_by(ContentReport.created_at.desc()).limit(500).all()
    counts = dict(db.session.query(ContentReport.status, func.count(ContentReport.id)).group_by(ContentReport.status).all())
    return jsonify(reports=[r.to_dict(staff=True) for r in rows], counts=counts, categories=CATEGORY_LABELS)


@bp.patch("/admin/reports/<int:report_id>")
@permission_required("reports.manage")
def update_report(report_id):
    r = db.get_or_404(ContentReport, report_id)
    data = _json()
    if "status" in data:
        if data["status"] not in ContentReport.STATUSES:
            return _bad("Statut invalide.")
        r.status = data["status"]
    if "resolution" in data:
        r.resolution = str(data["resolution"] or "")[:4000]
    r.handled_by_id = current_user().id
    audit("report.update", r, target_label=f"{r.category} #{r.id}", details={"status": r.status})
    if r.reporter_id and r.status in ("resolved", "rejected"):
        from ..services import notify
        reporter = db.session.get(User, r.reporter_id)
        if reporter:
            notify.send([reporter], "system", "Votre signalement a été traité" if r.status == "resolved" else "Signalement examiné",
                        (r.resolution or CATEGORY_LABELS.get(r.category, ""))[:300], link="/app/aide", push=False)
    db.session.commit()
    return jsonify(report=r.to_dict(staff=True))


# --------------------------------------------------------------------------- admin: document versions & metadata
def _doc_or_403(doc_id):
    doc = db.get_or_404(Document, doc_id)
    if not can_edit_content(current_user(), doc):
        return doc, (jsonify(error="Vous ne pouvez modifier que vos propres contenus."), 403)
    return doc, None


@bp.post("/admin/documents/<int:doc_id>/replace")
@permission_required("content.manage_own")
def replace_document(doc_id):
    """Upload a new file for a document. The previous file is KEPT as a version (never deleted)."""
    doc, denied = _doc_or_403(doc_id)
    if denied:
        return denied
    from .control import pdf_limit_mb
    request.max_content_length = pdf_limit_mb() * 1024 * 1024
    file = request.files.get("file")
    if not file or not file.filename:
        return _bad("Aucun fichier reçu.")
    data = file.read()
    source = doc_convert.detect(file.filename, data[:16])
    if not source:
        return _bad("Format non accepté (PDF, Word, texte ou photo).")
    try:
        converted = doc_convert.convert(data, file.filename, source, doc.title)
    except doc_convert.ConvertError as exc:
        return _bad(str(exc))
    old_path = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    version_name = None
    if os.path.exists(old_path):
        version_name = f"{uuid.uuid4().hex}.pdf"
        os.replace(old_path, os.path.join(_upload_dir(VERSION_DIR), version_name))
    db.session.add(DocumentVersion(document_id=doc.id, stored_filename=version_name or "",
                                   original_filename=doc.original_filename, page_count=doc.page_count,
                                   file_size=doc.file_size or 0, note=str(request.form.get("note") or "")[:255],
                                   created_by_id=current_user().id))
    stored = f"{uuid.uuid4().hex}.pdf"
    with open(os.path.join(current_app.config["UPLOAD_DIR"], stored), "wb") as fh:
        fh.write(converted.pdf)
    doc.stored_filename = stored
    doc.original_filename = os.path.basename(file.filename)[:255]
    from .admin import _process_document
    _process_document(doc, os.path.join(current_app.config["UPLOAD_DIR"], stored), converted.pages)
    refresh_file_facts(doc)
    if doc.status != "ready":
        doc.published = False
    doc.updated_at = utcnow()
    audit("document.replace", doc, details={"pages": doc.page_count, "kept_version": version_name})
    db.session.commit()
    return jsonify(document=doc.to_dict())


@bp.get("/admin/documents/<int:doc_id>/versions")
@permission_required("content.manage_own")
def document_versions(doc_id):
    db.get_or_404(Document, doc_id)
    rows = DocumentVersion.query.filter_by(document_id=doc_id).order_by(DocumentVersion.created_at.desc()).all()
    return jsonify(versions=[v.to_dict() for v in rows])


@bp.get("/admin/documents/<int:doc_id>/versions/<int:vid>/file")
@permission_required("content.manage_own")
def document_version_file(doc_id, vid):
    v = DocumentVersion.query.filter_by(id=vid, document_id=doc_id).first_or_404()
    if not v.stored_filename:
        return _bad("Fichier de cette version introuvable.", 404)
    resp = send_from_directory(_upload_dir(VERSION_DIR), v.stored_filename, mimetype="application/pdf",
                               as_attachment=True, download_name=v.original_filename or "version.pdf")
    resp.headers["Cache-Control"] = "private, no-store"
    return resp


@bp.post("/admin/documents/<int:doc_id>/versions/<int:vid>/restore")
@permission_required("content.manage_own")
def restore_document_version(doc_id, vid):
    """Swap: the chosen version becomes current, the current file becomes a new version."""
    doc, denied = _doc_or_403(doc_id)
    if denied:
        return denied
    v = DocumentVersion.query.filter_by(id=vid, document_id=doc_id).first_or_404()
    src = os.path.join(_upload_dir(VERSION_DIR), v.stored_filename) if v.stored_filename else ""
    if not src or not os.path.exists(src):
        return _bad("Fichier de cette version introuvable.", 404)
    cur = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    keep = f"{uuid.uuid4().hex}.pdf"
    if os.path.exists(cur):
        os.replace(cur, os.path.join(_upload_dir(VERSION_DIR), keep))
    db.session.add(DocumentVersion(document_id=doc.id, stored_filename=keep, original_filename=doc.original_filename,
                                   page_count=doc.page_count, file_size=doc.file_size or 0,
                                   note=f"Remplacé par la version du {v.created_at:%d/%m/%Y}", created_by_id=current_user().id))
    new_name = f"{uuid.uuid4().hex}.pdf"
    os.replace(src, os.path.join(current_app.config["UPLOAD_DIR"], new_name))
    doc.stored_filename, doc.original_filename = new_name, v.original_filename or doc.original_filename
    db.session.delete(v)
    from .admin import _process_document
    _process_document(doc, os.path.join(current_app.config["UPLOAD_DIR"], new_name))
    refresh_file_facts(doc)
    audit("document.restore_version", doc, details={"version": vid})
    db.session.commit()
    return jsonify(document=doc.to_dict())


@bp.post("/admin/documents/covers")
@permission_required("content.manage_all")
def generate_missing_covers():
    done = 0
    for doc in Document.query.filter(or_(Document.cover_filename.is_(None), Document.file_size == 0)).limit(300):
        refresh_file_facts(doc)
        done += 1
    db.session.commit()
    return jsonify(done=done)
