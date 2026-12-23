"""Administrator API: the only way curriculum content enters the platform."""
import json
import os
import uuid

from flask import Blueprint, current_app, jsonify, request, send_from_directory
from sqlalchemy import func

from ..extensions import db
from ..models import (Chapter, Chunk, Document, Exercise, FlashcardState, Lesson, LessonProgress, Question,
                      QuizAttempt, Setting, Subject, Term, Unit, UsageLog)
from ..permissions import can_delete_content, can_edit_content
from ..security import audit, current_user, permission_required
from ..services import doc_convert, retrieval
from ..services import subjects as subj
from ..services.openrouter import OpenRouterClient
from ..services.pdf_extract import ExtractionError, extract_pdf

bp = Blueprint("admin", __name__, url_prefix="/api/admin")

PUBLISH_NEEDS_VERIFIED = "Un contenu doit être vérifié avant d'être publié."
NOT_YOURS = "Vous ne pouvez modifier que vos propres contenus."
PUBLISH_NEEDS_APPROVAL = ("Votre compte ne peut pas publier directement : utilisez « Demander la publication », "
                          "un éditeur ou un administrateur validera.")


def _doc_meta(doc, data) -> str | None:
    """v13 PDF library metadata (shared by upload and edit)."""
    if "description" in data:
        doc.description = str(data["description"] or "").strip()[:4000]
    if "language" in data:
        if data["language"] not in Document.LANGUAGES:
            return "Langue invalide."
        doc.language = data["language"]
    if "level" in data:
        doc.level = str(data["level"] or "").strip()[:40]
    if "branches" in data:
        raw = data["branches"]
        items = raw if isinstance(raw, list) else str(raw or "").split(",")
        doc.branches = ",".join(b.strip() for b in items if b and b.strip())[:120]
    if "visibility" in data:
        if data["visibility"] not in Document.VISIBILITIES:
            return "Visibilité invalide."
        doc.visibility = data["visibility"]
    for field, model in (("doc_chapter_id", Chapter), ("exercise_id", Exercise), ("bac_exam_id", None)):
        if field in data:
            value = data[field]
            if value in (None, "", 0, "0"):
                setattr(doc, "chapter_id" if field == "doc_chapter_id" else field, None)
                continue
            try:
                value = int(value)
            except (TypeError, ValueError):
                return "Identifiant invalide."
            if model is not None and not db.session.get(model, value):
                return "Élément associé introuvable."
            setattr(doc, "chapter_id" if field == "doc_chapter_id" else field, value)
    return None


def _owned_or_403(obj, deleting=False):
    """Professors edit what they created (and the AI library); admins edit everything."""
    if deleting and not can_delete_content(current_user(), obj):
        return jsonify(error="Seul un administrateur peut supprimer un contenu de la bibliothèque IA. "
                             "Vous pouvez le dépublier."), 403
    if not can_edit_content(current_user(), obj):
        return jsonify(error=NOT_YOURS), 403
    return None


def _flag_audit(obj, data):
    for flag in ("verified", "published"):
        if flag in data:
            audit(f"content.{'' if data[flag] else 'un'}{'verify' if flag == 'verified' else 'publish'}", obj)


def _json():
    return request.get_json(silent=True) or {}


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _apply_flags(obj, data):
    """Shared verify/publish rules.

    Staff content must be verified before publishing, and un-verifying it unpublishes it.
    The built-in AI library (origin "ai_draft") is the exception: it may stay published while
    unverified, because students always see it labelled "rédigé par IA, non vérifié".
    Verifying records WHO verified (verified_by_id) when the model supports it.
    """
    ai_draft = getattr(obj, "origin", "staff") == "ai_draft"
    if "verified" in data:
        obj.verified = bool(data["verified"])
        if hasattr(obj, "verified_by_id"):
            user = current_user()
            obj.verified_by_id = user.id if (obj.verified and user) else None
        if not obj.verified and not ai_draft:
            obj.published = False
    if "published" in data:
        if data["published"] and not obj.verified and not ai_draft:
            return PUBLISH_NEEDS_VERIFIED
        if data["published"] and not getattr(obj, "published", False):
            from ..permissions import has_permission
            if not has_permission(current_user(), "content.publish"):   # v13: publication needs approval
                return PUBLISH_NEEDS_APPROVAL
        obj.published = bool(data["published"])
    return None


def _lesson_id(value):
    if value in (None, "", 0):
        return None
    lesson = db.session.get(Lesson, int(value))
    if not lesson:
        raise ValueError("Leçon inconnue.")
    return lesson.id


# ---- documents -------------------------------------------------------------
@bp.get("/documents")
@permission_required("content.manage_own")
def list_documents():
    docs = Document.query.order_by(Document.created_at.desc()).all()
    return jsonify(documents=[d.to_dict() for d in docs])


@bp.post("/documents")
@permission_required("content.manage_own")
def upload_document():
    """PDF, Word (.docx), text/Markdown or a photo of a page. Everything is stored as ONE PDF
    (what students open), and its text is indexed for the assistant."""
    from .control import pdf_limit_mb, platform_setting
    request.max_content_length = pdf_limit_mb() * 1024 * 1024
    file = request.files.get("file")
    if not file or not file.filename:
        return _bad("Aucun fichier reçu.")
    data = file.read()
    source = doc_convert.detect(file.filename, data[:16])
    if not source:
        return _bad("Format non accepté. Envoyez un PDF, un document Word (.docx), un fichier texte (.txt, .md) "
                    "ou une photo (JPG, PNG, WEBP).")
    kind = request.form.get("kind", "cours")
    if kind not in Document.KINDS:
        return _bad("Type de document invalide.")
    try:
        lesson_id = _lesson_id(request.form.get("lesson_id"))
    except ValueError as exc:
        return _bad(str(exc))
    title = (request.form.get("title") or os.path.splitext(os.path.basename(file.filename))[0]).strip()[:255] or "Document"
    try:
        converted = doc_convert.convert(data, file.filename, source, title)
    except doc_convert.ConvertError as exc:
        return _bad(str(exc))

    os.makedirs(current_app.config["UPLOAD_DIR"], exist_ok=True)
    stored = f"{uuid.uuid4().hex}.pdf"   # never trust the client filename on disk
    path = os.path.join(current_app.config["UPLOAD_DIR"], stored)
    with open(path, "wb") as fh:
        fh.write(converted.pdf)

    # v11: the document's subject follows its lesson, else the form field, else the teacher's first subject
    me = current_user()
    lesson = db.session.get(Lesson, lesson_id) if lesson_id else None
    subject_slug = subj.subject_of(lesson) if lesson else (request.form.get("subject") or "").strip().lower()
    if subject_slug not in subj.SUBJECT_SLUGS:
        subject_slug = (subj.teacher_subjects(me) or ["svt"])[0]
    if not subj.can_teach(me, subject_slug):
        os.remove(path)
        return jsonify(error="Vous ne pouvez publier que dans vos matières."), 403
    doc = Document(title=title, original_filename=os.path.basename(file.filename)[:255], stored_filename=stored,
                   kind=kind, lesson_id=lesson_id, status="processing", created_by_id=me.id, subject_slug=subject_slug)
    meta = {k: v for k, v in request.form.items()
            if k in ("description", "language", "level", "branches", "visibility", "doc_chapter_id", "exercise_id", "bac_exam_id")}
    meta.setdefault("visibility", platform_setting("content_default_visibility"))
    if (err := _doc_meta(doc, meta)):
        os.remove(path)
        return _bad(err)
    db.session.add(doc)
    db.session.flush()
    _process_document(doc, path, converted.pages)
    from .library import refresh_file_facts
    refresh_file_facts(doc)
    audit("document.upload", doc, details={"status": doc.status, "pages": doc.page_count, "format": source})
    if request.form.get("publish") in ("1", "true", "on") and doc.status == "ready":
        if _apply_flags(doc, {"verified": True, "published": True}) is None:
            audit("content.publish", doc)
    db.session.commit()
    return jsonify(document=doc.to_dict()), 201


def _process_document(doc, path, pages=None):
    """Extract (or OCR) the text of the stored PDF and index it. Synchronous: PyMuPDF reads a
    50-page PDF in well under a second; OCR is slower and limited to 40 pages."""
    doc.error = None
    try:
        result = extract_pdf(path)
        doc.page_count = result.page_count
        text_pages = pages if pages else result.text_pages
        if not text_pages and result.looks_scanned:
            text_pages = doc_convert.ocr_pdf(path)
            if not text_pages:
                doc.status = "failed"
                doc.error = ("Aucun texte lisible : document scanné ou photo. Installez Tesseract (OCR) sur le "
                             "serveur, ou importez une version avec du texte (PDF exporté, Word).")
                retrieval.remove_document(doc)
                return
        retrieval.index_document_pages(doc, text_pages)
        doc.status = "ready"
    except ExtractionError as exc:
        doc.status, doc.error = "failed", str(exc)


@bp.post("/documents/<int:doc_id>/reextract")
@permission_required("content.manage_own")
def reextract_document(doc_id):
    """Run extraction again (e.g. after installing Tesseract). Edited passages are replaced."""
    doc = db.get_or_404(Document, doc_id)
    if (denied := _owned_or_403(doc)):
        return denied
    path = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    if not os.path.exists(path):
        return _bad("Fichier introuvable sur le serveur.", 404)
    _process_document(doc, path)
    if doc.status != "ready":
        doc.published = False
    audit("document.reextract", doc, details={"status": doc.status})
    db.session.commit()
    return jsonify(document=doc.to_dict())


@bp.get("/documents/<int:doc_id>/file")
@permission_required("content.manage_own")
def admin_document_file(doc_id):
    """Staff preview of any document, published or not."""
    doc = db.get_or_404(Document, doc_id)
    resp = send_from_directory(current_app.config["UPLOAD_DIR"], doc.stored_filename, mimetype="application/pdf",
                               as_attachment=request.args.get("download") == "1",
                               download_name=f"{os.path.splitext(doc.original_filename)[0] or doc.title}.pdf")
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, no-store"
    return resp


@bp.post("/documents/bulk")
@permission_required("content.manage_own")
def bulk_documents():
    """One action on several documents. Each document is checked like a single change."""
    data = _json()
    action = data.get("action")
    ids = [int(i) for i in (data.get("ids") or []) if str(i).isdigit()][:500]
    if action not in ("verify_publish", "unpublish", "delete", "set_kind", "set_lesson") or not ids:
        return _bad("Action ou sélection invalide.")
    done, skipped = 0, []
    for doc in Document.query.filter(Document.id.in_(ids)).all():
        if not can_edit_content(current_user(), doc):
            skipped.append(f"{doc.title} : contenu d’un autre auteur")
            continue
        if action == "verify_publish":
            if doc.status != "ready":
                skipped.append(f"{doc.title} : extraction en échec")
                continue
            if (err := _apply_flags(doc, {"verified": True, "published": True})):
                skipped.append(f"{doc.title} : {err}")
                continue
            audit("content.publish", doc)
        elif action == "unpublish":
            doc.published = False
            audit("content.unpublish", doc)
        elif action == "set_kind":
            if data.get("kind") not in Document.KINDS:
                return _bad("Type de document invalide.")
            doc.kind = data["kind"]
        elif action == "set_lesson":
            try:
                doc.lesson_id = _lesson_id(data.get("lesson_id"))
            except ValueError as exc:
                return _bad(str(exc))
        elif action == "delete":
            audit("document.delete", doc)
            retrieval.remove_document(doc)
            path = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
            db.session.delete(doc)
            if os.path.exists(path):
                os.remove(path)
        done += 1
    db.session.commit()
    return jsonify(done=done, skipped=skipped)


@bp.get("/documents/<int:doc_id>")
@permission_required("content.manage_own")
def get_document(doc_id):
    doc = db.get_or_404(Document, doc_id)
    chunks = Chunk.query.filter_by(document_id=doc.id).order_by(Chunk.page, Chunk.position).all()
    return jsonify(document=doc.to_dict(),
                   chunks=[{"id": c.id, "page": c.page, "text": c.text} for c in chunks])


@bp.patch("/documents/<int:doc_id>")
@permission_required("content.manage_own")
def update_document(doc_id):
    doc = db.get_or_404(Document, doc_id)
    if (denied := _owned_or_403(doc)):
        return denied
    data = _json()
    if "title" in data:
        if not str(data["title"]).strip():
            return _bad("Le titre est obligatoire.")
        doc.title = str(data["title"]).strip()[:255]
    if "kind" in data:
        if data["kind"] not in Document.KINDS:
            return _bad("Type de document invalide.")
        doc.kind = data["kind"]
    if "lesson_id" in data:
        try:
            doc.lesson_id = _lesson_id(data["lesson_id"])
        except ValueError as exc:
            return _bad(str(exc))
    if "subject" in data:                              # v11
        if data["subject"] not in subj.SUBJECT_SLUGS:
            return _bad("Matière inconnue.")
        if not subj.can_teach(current_user(), data["subject"]):
            return jsonify(error="Vous ne pouvez publier que dans vos matières."), 403
        doc.subject_slug = data["subject"]
    if (err := _doc_meta(doc, data)):
        return _bad(err)
    if data.get("published") and doc.status != "ready":
        return _bad("Seul un document traité avec succès peut être publié.")
    if err := _apply_flags(doc, data):
        return _bad(err)
    _flag_audit(doc, data)
    db.session.commit()
    return jsonify(document=doc.to_dict())


@bp.delete("/documents/<int:doc_id>")
@permission_required("content.manage_own")
def delete_document(doc_id):
    doc = db.get_or_404(Document, doc_id)
    if (denied := _owned_or_403(doc)):
        return denied
    audit("document.delete", doc)
    retrieval.remove_document(doc)
    path = os.path.join(current_app.config["UPLOAD_DIR"], doc.stored_filename)
    from ..models import DocumentVersion
    extra = [os.path.join(current_app.config["UPLOAD_DIR"], "versions", v.stored_filename)
             for v in DocumentVersion.query.filter_by(document_id=doc.id) if v.stored_filename]
    if doc.cover_filename:
        extra.append(os.path.join(current_app.config["UPLOAD_DIR"], "covers", doc.cover_filename))
    DocumentVersion.query.filter_by(document_id=doc.id).delete()
    db.session.delete(doc)
    db.session.commit()
    for p in [path, *extra]:
        if os.path.exists(p):
            os.remove(p)
    return jsonify(ok=True)


@bp.patch("/chunks/<int:chunk_id>")
@permission_required("content.manage_own")
def edit_chunk(chunk_id):
    """Correct extracted text (bad line breaks, OCR errors) before verifying a document."""
    chunk = db.get_or_404(Chunk, chunk_id)
    owner = chunk.document or (db.session.get(Lesson, chunk.lesson_id) if chunk.lesson_id else None)
    if owner is not None and (denied := _owned_or_403(owner)):
        return denied
    text = str(_json().get("text", "")).strip()
    if not text:
        return _bad("Le texte ne peut pas être vide.")
    chunk.text = text
    retrieval._delete([chunk.id])
    retrieval._insert([chunk])
    db.session.commit()
    return jsonify(id=chunk.id, page=chunk.page, text=chunk.text)


# ---- chapters & lessons ------------------------------------------------------
@bp.get("/chapters")
@permission_required("content.manage_own")
def list_chapters():
    rows = Chapter.query.order_by(Chapter.domain, Chapter.position).all()
    if (wanted := request.args.get("subject")) and (s := subj.subject(wanted)):
        rows = [c for c in rows if (c.subject_id or subj.svt_id()) == s.id]
    orphan = Lesson.query.filter_by(chapter_id=None).all()
    chapters = [c.to_dict(include_lessons=True, only_published=False) for c in rows]
    reports = {lesson.id: retrieval.lesson_index_report(lesson) for lesson in Lesson.query.all()}
    for chapter in chapters:
        for lesson in chapter["lessons"]:
            lesson["index"] = reports[lesson["id"]]
    unassigned = [lesson.to_dict(brief=True) | {"index": reports[lesson.id]} for lesson in orphan]
    return jsonify(chapters=chapters, unassigned_lessons=unassigned)


@bp.post("/chapters")
@permission_required("content.manage_own")
def create_chapter():
    """v11: professors may create chapters in the subjects they teach (admins: any subject)."""
    data = _json()
    title = str(data.get("title", "")).strip()
    if not title:
        return _bad("Le titre est obligatoire.")
    unit = db.session.get(Unit, _to_int(data.get("unit_id"))) if data.get("unit_id") else None
    subject = subj.subject(data.get("subject")) or (db.session.get(Subject, unit.subject_id) if unit and unit.subject_id else None) \
        or subj.subject("svt")
    if not subj.can_teach(current_user(), subject.slug):
        return _bad("Vous ne pouvez créer des chapitres que dans vos matières.", 403)
    default_domain = "biologie" if subject.slug == "svt" else subject.slug
    if default_domain not in Chapter.DOMAINS:          # v13: subjects created by the admin
        default_domain = "general"
    domain = data.get("domain") or default_domain
    if domain not in Chapter.DOMAINS:
        return _bad("Domaine invalide.")
    chapter = Chapter(created_by_id=current_user().id, title=title[:255], domain=domain,
                      position=int(data.get("position") or 0), published=bool(data.get("published")),
                      subject_id=subject.id, unit_id=unit.id if unit else None,
                      title_ar=str(data.get("title_ar") or "")[:255], branches=_branches(data.get("branches")))
    db.session.add(chapter)
    db.session.flush()
    audit("chapter.create", chapter, chapter.title)
    db.session.commit()
    return jsonify(chapter=chapter.to_dict()), 201


def _branches(value) -> str:
    tags = value if isinstance(value, list) else str(value or "").split(",")
    return ",".join(b.strip() for b in tags if b and b.strip() in subj.BRANCH_SLUGS)


@bp.patch("/chapters/<int:chapter_id>")
@permission_required("content.manage_own")
def update_chapter(chapter_id):
    chapter = db.get_or_404(Chapter, chapter_id)
    if (denied := _owned_or_403(chapter)):
        return denied
    data = _json()
    if "title" in data and str(data["title"]).strip():
        chapter.title = str(data["title"]).strip()[:255]
    if "title_ar" in data:
        chapter.title_ar = str(data["title_ar"] or "")[:255]
    if "domain" in data:
        if data["domain"] not in Chapter.DOMAINS:
            return _bad("Domaine invalide.")
        chapter.domain = data["domain"]
    if "position" in data:
        chapter.position = int(data["position"] or 0)
    if "published" in data:
        chapter.published = bool(data["published"])
    if "branches" in data:
        chapter.branches = _branches(data["branches"])
    if "subject" in data and (s := subj.subject(data["subject"])):
        if not subj.can_teach(current_user(), s.slug):
            return _bad("Vous ne pouvez déplacer un chapitre que vers vos matières.", 403)
        chapter.subject_id = s.id
    db.session.commit()
    return jsonify(chapter=chapter.to_dict())


@bp.delete("/chapters/<int:chapter_id>")
@permission_required("content.manage_own")
def delete_chapter(chapter_id):
    chapter = db.get_or_404(Chapter, chapter_id)
    if (denied := _owned_or_403(chapter, deleting=True)):
        return denied
    linked = Exercise.query.filter_by(chapter_id=chapter.id).count() + Question.query.filter_by(chapter_id=chapter.id).count()
    if linked:
        return _bad(f"Ce chapitre contient {linked} exercice(s)/question(s). Dépubliez-le plutôt, "
                    "ou supprimez d'abord ses exercices et questions.", 409)
    for lesson in chapter.lessons:
        lesson.chapter_id = None
    QuizAttempt.query.filter_by(chapter_id=chapter.id).update({"chapter_id": None})
    audit("chapter.delete", chapter)
    db.session.delete(chapter)
    db.session.commit()
    return jsonify(ok=True)


@bp.get("/lessons/<int:lesson_id>")
@permission_required("content.manage_own")
def get_lesson(lesson_id):
    lesson = db.get_or_404(Lesson, lesson_id)
    chunks = Chunk.query.filter_by(lesson_id=lesson.id).order_by(Chunk.position).all()
    return jsonify(lesson=lesson.to_dict(), index=retrieval.lesson_index_report(lesson),
                   chunks=[{"id": c.id, "text": c.text} for c in chunks])


@bp.post("/lessons")
@permission_required("content.manage_own")
def create_lesson():
    lesson = Lesson(created_by_id=current_user().id)
    if err := _fill_lesson(lesson, _json(), creating=True):
        return _bad(err)
    db.session.add(lesson)
    db.session.flush()
    retrieval.index_lesson(lesson)
    audit("lesson.create", lesson)
    db.session.commit()
    return jsonify(lesson=lesson.to_dict()), 201


@bp.patch("/lessons/<int:lesson_id>")
@permission_required("content.manage_own")
def update_lesson(lesson_id):
    lesson = db.get_or_404(Lesson, lesson_id)
    if (denied := _owned_or_403(lesson)):
        return denied
    data = _json()
    from .admin_plus import changes_text, snapshot
    if changes_text(lesson, data):
        snapshot(lesson, current_user())          # v10.2: keep the previous text (history / restore)
    if err := _fill_lesson(lesson, data):
        return _bad(err)
    retrieval.index_lesson(lesson)
    _flag_audit(lesson, data)
    if {"title", "content", "summary"} & set(data):
        audit("lesson.update", lesson)
    db.session.commit()
    return jsonify(lesson=lesson.to_dict())


@bp.delete("/lessons/<int:lesson_id>")
@permission_required("content.manage_own")
def delete_lesson(lesson_id):
    lesson = db.get_or_404(Lesson, lesson_id)
    if (denied := _owned_or_403(lesson, deleting=True)):
        return denied
    audit("lesson.delete", lesson)
    Exercise.query.filter_by(lesson_id=lesson.id).update({"lesson_id": None})
    Question.query.filter_by(lesson_id=lesson.id).update({"lesson_id": None})
    LessonProgress.query.filter_by(lesson_id=lesson.id).delete()
    retrieval.remove_lesson(lesson)
    Document.query.filter_by(lesson_id=lesson.id).update({"lesson_id": None})
    Term.query.filter_by(lesson_id=lesson.id).update({"lesson_id": None})
    db.session.delete(lesson)
    db.session.commit()
    return jsonify(ok=True)


def _fill_lesson(lesson, data, creating=False):
    if creating or "title" in data:
        title = str(data.get("title", "")).strip()
        if not title:
            return "Le titre est obligatoire."
        lesson.title = title[:255]
    for field in ("content", "summary", "source_note", "explanation_ar", "explanation_darija"):
        if field in data:
            setattr(lesson, field, str(data[field] or ""))
    if "title_ar" in data:
        lesson.title_ar = str(data["title_ar"] or "")[:255]
    for field in ("key_points", "common_mistakes"):
        if field in data:
            value = data[field]
            setattr(lesson, field, "\n".join(map(str, value)) if isinstance(value, list) else str(value or ""))
    if "position" in data:
        lesson.position = int(data["position"] or 0)
    if "chapter_id" in data:
        cid = data["chapter_id"]
        if cid and not db.session.get(Chapter, int(cid)):
            return "Chapitre inconnu."
        if cid and not subj.can_teach(current_user(), subj.subject_of(db.session.get(Chapter, int(cid)))):
            return "Vous ne pouvez publier que dans vos matières."
        lesson.chapter_id = int(cid) if cid else None
    if "publish_at" in data:                       # v10.2 scheduled publication
        from .admin_plus import parse_publish_at
        when, err = parse_publish_at(data["publish_at"])
        if err:
            return err
        lesson.publish_at = when
    # Editing the body of a verified lesson resets verification: a human must re-check it.
    if not creating and ({"content", "summary", "key_points", "explanation_ar", "explanation_darija"} & set(data)) \
            and "verified" not in data:
        data = {**data, "verified": False}
    return _apply_flags(lesson, data)


# ---- dictionary ---------------------------------------------------------------
@bp.get("/terms")
@permission_required("content.manage_own")
def list_terms():
    return jsonify(terms=[t.to_dict() for t in Term.query.order_by(Term.term_fr).all()])


@bp.post("/terms")
@permission_required("content.manage_own")
def create_term():
    term = Term(created_by_id=current_user().id)
    if err := _fill_term(term, _json(), creating=True):
        return _bad(err)
    db.session.add(term)
    db.session.commit()
    return jsonify(term=term.to_dict()), 201


@bp.patch("/terms/<int:term_id>")
@permission_required("content.manage_own")
def update_term(term_id):
    term = db.get_or_404(Term, term_id)
    if (denied := _owned_or_403(term)):
        return denied
    data = _json()
    if err := _fill_term(term, data):
        return _bad(err)
    _flag_audit(term, data)
    db.session.commit()
    return jsonify(term=term.to_dict())


@bp.delete("/terms/<int:term_id>")
@permission_required("content.manage_own")
def delete_term(term_id):
    term = db.get_or_404(Term, term_id)
    if (denied := _owned_or_403(term, deleting=True)):
        return denied
    audit("term.delete", term, target_label=term.term_fr)
    FlashcardState.query.filter_by(term_id=term.id).delete()
    db.session.delete(term)
    db.session.commit()
    return jsonify(ok=True)


def _fill_term(term, data, creating=False):
    if creating or "term_fr" in data:
        if not str(data.get("term_fr", "")).strip():
            return "Le terme en français est obligatoire."
        term.term_fr = str(data["term_fr"]).strip()[:255]
    for field in ("term_ar", "definition", "simple_explanation", "related", "example"):
        if field in data:
            setattr(term, field, str(data[field] or "").strip())
    if "lesson_id" in data:
        try:
            term.lesson_id = _lesson_id(data["lesson_id"])
        except ValueError as exc:
            return str(exc)
    return _apply_flags(term, data)


# ---- AI configuration & monitoring --------------------------------------------
@bp.get("/ai")
@permission_required("ai.configure")
def ai_config():
    client = OpenRouterClient.from_config(current_app.config)
    models = client.free_models(force=request.args.get("refresh") == "1") if client.configured else []
    return jsonify(
        configured=client.configured,
        discovery_error=client.discovery_error() if client.configured else None,
        preferred_models=[m for m in Setting.get("preferred_models").split(",") if m],
        env_models=current_app.config["OPENROUTER_MODELS"],
        free_models=[m.to_dict() for m in models],
    )


@bp.put("/ai")
@permission_required("ai.configure")
def update_ai_config():
    models = _json().get("preferred_models", [])
    if not isinstance(models, list) or not all(isinstance(m, str) for m in models):
        return _bad("preferred_models doit être une liste d'identifiants.")
    Setting.put("preferred_models", ",".join(m.strip() for m in models if m.strip()))
    audit("ai.preferred_models", details=models)
    db.session.commit()
    return jsonify(preferred_models=models)


@bp.get("/usage")
@permission_required("usage.view")
def usage():
    totals = db.session.query(
        func.count(UsageLog.id), func.coalesce(func.sum(UsageLog.prompt_tokens), 0),
        func.coalesce(func.sum(UsageLog.completion_tokens), 0),
    ).one()
    by_status = dict(db.session.query(UsageLog.status, func.count(UsageLog.id)).group_by(UsageLog.status).all())
    by_model = [{"model": m or "—", "requests": n, "tokens": int(t or 0)} for m, n, t in db.session.query(
        UsageLog.model, func.count(UsageLog.id),
        func.sum(UsageLog.prompt_tokens + UsageLog.completion_tokens),
    ).group_by(UsageLog.model).all()]
    recent = UsageLog.query.order_by(UsageLog.created_at.desc()).limit(50).all()
    return jsonify(requests=totals[0], prompt_tokens=int(totals[1]), completion_tokens=int(totals[2]),
                   by_status=by_status, by_model=by_model, recent=[r.to_dict() for r in recent])


# ---- built-in library, exercises & QCM ------------------------------------------
@bp.get("/library")
@permission_required("content.manage_own")
def library_status():
    """What the built-in AI library contains, and how much a professor has verified."""
    from ..seed import SOURCE_REF, counts

    def stat(model):
        q = model.query.filter_by(origin="ai_draft")
        return {"total": q.count(), "verified": q.filter_by(verified=True).count(),
                "published": q.filter_by(published=True).count()}
    return jsonify(available=counts(), source=SOURCE_REF,
                   loaded={"lessons": stat(Lesson), "questions": stat(Question),
                           "exercises": stat(Exercise), "terms": stat(Term)},
                   units=[u.to_dict() for u in Unit.query.order_by(Unit.position)])


@bp.post("/library/import")
@permission_required("content.manage_all")
def library_import():
    from ..seed import load_library
    created = load_library()
    audit("library.import", target_label="bibliothèque 2BAC SVT", details=created)
    db.session.commit()
    return jsonify(created=created)


def _chapter_id(value):
    """A chapter the current user may publish in (v11: professors are limited to their subjects)."""
    chapter = db.session.get(Chapter, _to_int(value)) if value not in (None, "") else None
    if chapter is None or not subj.can_teach(current_user(), subj.subject_of(chapter)):
        return None
    return chapter.id


def _to_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


@bp.get("/exercises")
@permission_required("content.manage_own")
def admin_exercises():
    query = Exercise.query
    if (cid := _to_int(request.args.get("chapter_id"))):
        query = query.filter_by(chapter_id=cid)
    rows = query.join(Chapter).order_by(Chapter.position, Exercise.position).all()
    user = current_user()
    return jsonify(exercises=[e.to_dict() | {"can_edit": can_edit_content(user, e)} for e in rows])


def _fill_exercise(ex, data, creating=False):
    if creating or "title" in data:
        title = str(data.get("title", "")).strip()
        if not title:
            return "Le titre est obligatoire."
        ex.title = title[:255]
    if creating or "chapter_id" in data:
        if not (cid := _chapter_id(data.get("chapter_id"))):
            return "Choisissez un chapitre."
        ex.chapter_id = cid
    for field in ("statement", "correction"):
        if field in data:
            setattr(ex, field, str(data[field] or ""))
    if creating and not ex.statement.strip():
        return "L'énoncé est obligatoire."
    if "kind" in data:
        if data["kind"] not in Exercise.KINDS:
            return "Type invalide."
        ex.kind = data["kind"]
    if "difficulty" in data:
        ex.difficulty = min(max(_to_int(data["difficulty"], 2), 1), 3)
    if "duration_min" in data:
        ex.duration_min = min(max(_to_int(data["duration_min"], 20), 1), 240)
    # v13: hints, points, sub-questions, language, scheduled publication
    if "hints" in data:
        raw = data["hints"]
        ex.hints = "\n".join(str(h).strip() for h in (raw if isinstance(raw, list) else str(raw or "").splitlines()) if str(h).strip())[:8000]
    if "points" in data:
        try:
            ex.points = max(0.0, min(100.0, float(data["points"] or 0)))
        except (TypeError, ValueError):
            return "Barème invalide."
    if "language" in data:
        if data["language"] not in ("fr", "ar", "en"):
            return "Langue invalide."
        ex.language = data["language"]
    if "parts" in data:
        parts = data["parts"]
        if not isinstance(parts, list) or len(parts) > 60:
            return "Questions invalides (60 au maximum)."
        clean = []
        for p in parts:
            if not isinstance(p, dict) or not str(p.get("text", "")).strip():
                return "Chaque question doit avoir un énoncé."
            try:
                pts = max(0.0, float(p.get("points") or 0))
            except (TypeError, ValueError):
                return "Points invalides."
            kind = p.get("kind") if p.get("kind") in ("open", "qcm", "vf", "numeric", "schema") else "open"
            clean.append({"text": str(p["text"])[:6000], "points": pts, "answer": str(p.get("answer") or "")[:12000],
                          "hint": str(p.get("hint") or "")[:2000], "kind": kind})
        import json as _json_mod
        ex.parts_json = _json_mod.dumps(clean, ensure_ascii=False)
        if clean and "points" not in data:
            ex.points = round(sum(p["points"] for p in clean), 2)
    if "publish_at" in data:
        from datetime import datetime as _dt
        value = data["publish_at"]
        if not value:
            ex.publish_at = None
        else:
            try:
                ex.publish_at = _dt.fromisoformat(str(value).replace("Z", "+00:00"))
            except ValueError:
                return "Date de publication invalide."
    if not creating and {"statement", "correction", "parts"} & set(data) and "verified" not in data:
        data = {**data, "verified": False}
    return _apply_flags(ex, data)


@bp.post("/exercises")
@permission_required("content.manage_own")
def create_exercise():
    ex = Exercise(created_by_id=current_user().id, origin="staff", statement="", correction="")
    if err := _fill_exercise(ex, _json(), creating=True):
        return _bad(err)
    db.session.add(ex)
    db.session.flush()
    audit("exercise.create", ex, target_label=ex.title)
    db.session.commit()
    return jsonify(exercise=ex.to_dict()), 201


@bp.patch("/exercises/<int:exercise_id>")
@permission_required("content.manage_own")
def update_exercise(exercise_id):
    ex = db.get_or_404(Exercise, exercise_id)
    if (denied := _owned_or_403(ex)):
        return denied
    data = _json()
    if err := _fill_exercise(ex, data):
        return _bad(err)
    _flag_audit(ex, data)
    db.session.commit()
    return jsonify(exercise=ex.to_dict())


@bp.delete("/exercises/<int:exercise_id>")
@permission_required("content.manage_own")
def delete_exercise(exercise_id):
    ex = db.get_or_404(Exercise, exercise_id)
    if (denied := _owned_or_403(ex, deleting=True)):
        return denied
    audit("exercise.delete", ex, target_label=ex.title)
    db.session.delete(ex)
    db.session.commit()
    return jsonify(ok=True)


@bp.get("/questions")
@permission_required("content.manage_own")
def admin_questions():
    query = Question.query
    if (cid := _to_int(request.args.get("chapter_id"))):
        query = query.filter_by(chapter_id=cid)
    rows = query.join(Chapter).order_by(Chapter.position, Question.id).all()
    user = current_user()
    return jsonify(questions=[q.to_dict(reveal=True) | {"can_edit": can_edit_content(user, q)} for q in rows])


def _fill_question(q, data, creating=False):
    if creating or "chapter_id" in data:
        if not (cid := _chapter_id(data.get("chapter_id"))):
            return "Choisissez un chapitre."
        q.chapter_id = cid
    if creating or "prompt" in data:
        prompt = str(data.get("prompt", "")).strip()
        if not prompt:
            return "L'énoncé de la question est obligatoire."
        q.prompt = prompt
    if creating or "kind" in data:
        q.kind = data.get("kind", "qcm")
        if q.kind not in Question.KINDS:
            return "Type invalide."
    if q.kind == "vf":
        data = {**data, "choices": ["Vrai", "Faux"]}
    if creating or "choices" in data:
        choices = [str(c).strip() for c in (data.get("choices") or []) if str(c).strip()]
        if not 2 <= len(choices) <= 6:
            return "Une question doit avoir entre 2 et 6 propositions."
        q.choices_json = json.dumps(choices, ensure_ascii=False)
    if creating or "answer" in data:
        answer = sorted({_to_int(a, -1) for a in (data.get("answer") or [])})
        if not answer or any(a < 0 or a >= len(q.choices) for a in answer):
            return "Indiquez au moins une bonne réponse valide."
        if q.kind == "vf" and len(answer) != 1:
            return "Une question vrai/faux a une seule bonne réponse."
        q.answer_json = json.dumps(answer)
    if "explanation" in data:
        q.explanation = str(data["explanation"] or "")
    if not creating and {"prompt", "choices", "answer", "explanation"} & set(data) and "verified" not in data:
        data = {**data, "verified": False}
    return _apply_flags(q, data)


@bp.post("/questions")
@permission_required("content.manage_own")
def create_question():
    q = Question(created_by_id=current_user().id, origin="staff")
    if err := _fill_question(q, _json(), creating=True):
        return _bad(err)
    db.session.add(q)
    db.session.flush()
    audit("question.create", q, target_label=q.prompt[:80])
    db.session.commit()
    return jsonify(question=q.to_dict(reveal=True)), 201


@bp.patch("/questions/<int:question_id>")
@permission_required("content.manage_own")
def update_question(question_id):
    q = db.get_or_404(Question, question_id)
    if (denied := _owned_or_403(q)):
        return denied
    data = _json()
    if err := _fill_question(q, data):
        return _bad(err)
    _flag_audit(q, data)
    db.session.commit()
    return jsonify(question=q.to_dict(reveal=True))


@bp.delete("/questions/<int:question_id>")
@permission_required("content.manage_own")
def delete_question(question_id):
    q = db.get_or_404(Question, question_id)
    if (denied := _owned_or_403(q, deleting=True)):
        return denied
    audit("question.delete", q, target_label=q.prompt[:80])
    db.session.delete(q)
    db.session.commit()
    return jsonify(ok=True)


# ---- BAC exam archive -----------------------------------------------------------
@bp.get("/bac-exams")
@permission_required("content.manage_own")
def list_bac_exams():
    from ..models import BacExam
    return jsonify(exams=[e.to_dict() for e in BacExam.query.order_by(BacExam.year.desc()).all()],
                   official_domains=current_app.config.get("BAC_OFFICIAL_DOMAINS", []))


def _fill_bac(exam, data, creating=False):
    from ..models import BacExam
    from ..permissions import has_permission
    from .study import official_domain_ok
    if creating or "year" in data:
        try:
            year = int(data.get("year"))
        except (TypeError, ValueError):
            return "Année invalide."
        if not 1990 <= year <= 2100:
            return "Année invalide."
        exam.year = year
    if creating or "title" in data:
        if not str(data.get("title", "")).strip():
            return "Le titre est obligatoire."
        exam.title = str(data["title"]).strip()[:255]
    if "session" in data:
        if data["session"] not in BacExam.SESSIONS:
            return "Session invalide."
        exam.session = data["session"]
    if "source_url" in data:
        url = str(data.get("source_url") or "").strip()[:500]
        if url and not url.startswith(("https://", "http://")):
            return "Lien source invalide."
        exam.source_url = url
    if "notes" in data:
        exam.notes = str(data.get("notes") or "").strip()
    if "subject" in data:   # v11
        if data["subject"] not in subj.SUBJECT_SLUGS:
            return "Matière inconnue."
        if not subj.can_teach(current_user(), data["subject"]):
            return "Vous ne pouvez publier que dans vos matières."
        exam.subject_slug = data["subject"]
    elif creating:          # no subject given: the professor's first subject (SVT for unrestricted staff)
        exam.subject_slug = (subj.teacher_subjects(current_user()) or ["svt"])[0]
    if "branch" in data:
        exam.branch = data["branch"] if data["branch"] in subj.BRANCH_SLUGS else ""
    # v12 exam library fields
    if "exam_type" in data:
        if data["exam_type"] not in BacExam.EXAM_TYPES:
            return "Type d'examen invalide."
        exam.exam_type = data["exam_type"]
    if "region" in data:
        exam.region = " ".join(str(data.get("region") or "").split())[:80]
    if "duration_min" in data:
        try:
            minutes = int(data.get("duration_min") or 0)
        except (TypeError, ValueError):
            return "Durée invalide."
        if not 0 <= minutes <= 600:
            return "Durée invalide (0 à 600 minutes)."
        exam.duration_min = minutes
    if "parts" in data:
        rows = data.get("parts") or []
        if not isinstance(rows, list) or len(rows) > 20:
            return "Parties invalides (20 au maximum)."
        clean = []
        for r in rows:
            title = " ".join(str((r or {}).get("title", "")).split())[:120]
            if not title:
                continue
            try:
                pts = float(r.get("points")) if r.get("points") not in (None, "") else None
            except (TypeError, ValueError):
                return "Barème invalide."
            clean.append({"title": title, "points": pts})
        exam.parts_json = json.dumps(clean, ensure_ascii=False)
    if "chapter_ids" in data:
        ids = [int(i) for i in (data.get("chapter_ids") or []) if str(i).isdigit()]
        exam.chapters = ",".join(str(i) for i in ids if db.session.get(Chapter, i))
    for field in ("subject_document_id", "correction_document_id"):
        if field in data:
            value = data.get(field)
            if value in (None, "", 0):
                setattr(exam, field, None)
            elif not str(value).isdigit() or not (doc := db.session.get(Document, int(value))):
                return "Document introuvable (téléversez d'abord le PDF dans Documents)."
            else:
                setattr(exam, field, doc.id)
    if "published" in data:
        exam.published = bool(data["published"])
    if "official" in data:
        wants = bool(data["official"])
        if wants and not has_permission(current_user(), "content.manage_all"):
            return "Seul un administrateur peut marquer un sujet comme officiel."
        if wants and not official_domain_ok(exam.source_url):
            domains = ", ".join(current_app.config.get("BAC_OFFICIAL_DOMAINS", []))
            return f"Un sujet « officiel » exige un lien https vers une source officielle ({domains})."
        exam.official = wants
        exam.verified_by_id = current_user().id if wants else None
    elif "source_url" in data and exam.official and not official_domain_ok(exam.source_url):
        exam.official = False
        exam.verified_by_id = None
    return None


@bp.post("/bac-exams")
@permission_required("content.manage_own")
def create_bac_exam():
    from ..models import BacExam
    exam = BacExam(created_by_id=current_user().id)
    if (err := _fill_bac(exam, _json(), creating=True)):
        return _bad(err)
    db.session.add(exam)
    db.session.flush()
    audit("bac_exam.create", exam, target_label=exam.title)
    db.session.commit()
    return jsonify(exam=exam.to_dict()), 201


@bp.patch("/bac-exams/<int:exam_id>")
@permission_required("content.manage_own")
def update_bac_exam(exam_id):
    from ..models import BacExam
    exam = db.get_or_404(BacExam, exam_id)
    if (denied := _owned_or_403(exam)):
        return denied
    data = _json()
    if (err := _fill_bac(exam, data)):
        db.session.rollback()
        return _bad(err)
    if "official" in data:
        audit("bac_exam.official" if exam.official else "bac_exam.unofficial", exam, target_label=exam.title)
    db.session.commit()
    return jsonify(exam=exam.to_dict())


@bp.delete("/bac-exams/<int:exam_id>")
@permission_required("content.manage_all")
def delete_bac_exam(exam_id):
    from ..models import BacExam
    exam = db.get_or_404(BacExam, exam_id)
    audit("bac_exam.delete", exam, target_label=exam.title)
    db.session.delete(exam)
    db.session.commit()
    return jsonify(ok=True)
