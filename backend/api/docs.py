"""Document center: published course documents (search, filters, favorites) and each
student's private file space (PDF, Word, images) that can be sent to the assistant."""
import os
import uuid

from flask import Blueprint, current_app, jsonify, request, send_from_directory

from ..extensions import db
from ..models import Chapter, DocFavorite, Document, Lesson, PersonalFile
from ..security import current_user, login_required, rate_limited
from ..services import attachments as att_store
from ..services import retrieval
from ..services.docx_text import DocxError, extract_docx, is_docx
from ..services.text import fold

bp = Blueprint("docs", __name__, url_prefix="/api")
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_FILES = 60
MAX_TOTAL_BYTES = 200 * 1024 * 1024
MIMES = {"pdf": "application/pdf", "png": "image/png", "jpeg": "image/jpeg", "webp": "image/webp",
         "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}


def _snippet(text: str, needle: str, width: int = 260) -> str:
    """A short excerpt centred on the first word of the query found in the text."""
    folded = fold(text)
    words = [w for w in needle.split() if len(w) > 2] or [needle]
    pos = next((folded.find(w) for w in words if folded.find(w) >= 0), 0)
    start = max(0, pos - width // 3)
    return ("…" if start else "") + text[start:start + width].strip() + ("…" if start + width < len(text) else "")


# --------------------------------------------------------------------------- course documents
@bp.get("/library/documents")
def library_documents():
    user = current_user()
    query = Document.query.filter_by(published=True, status="ready")
    if user is None:                                         # v13: members-only documents
        query = query.filter(Document.visibility == "public")
    if (lang := request.args.get("language")) in Document.LANGUAGES:
        query = query.filter(Document.language == lang)
    if (level := (request.args.get("level") or "").strip()):
        query = query.filter(Document.level.ilike(f"%{level}%"))
    if (kind := request.args.get("kind")) in Document.KINDS:
        query = query.filter_by(kind=kind)
    if (cid := request.args.get("chapter_id", type=int)):
        lesson_ids = [i for (i,) in db.session.query(Lesson.id).filter_by(chapter_id=cid)]
        query = query.filter(Document.lesson_id.in_(lesson_ids or [0]) | (Document.chapter_id == cid))
    if (slug := (request.args.get("subject") or "").strip().lower()):    # v12: old documents are SVT
        query = query.filter(Document.subject_slug == slug) if slug != "svt" else \
            query.filter((Document.subject_slug == "svt") | (Document.subject_slug.is_(None)) | (Document.subject_slug == ""))
    docs = query.order_by(Document.created_at.desc()).all()
    favs = {f.document_id for f in DocFavorite.query.filter_by(user_id=user.id)} if user else set()
    if request.args.get("favorites") == "1":
        docs = [d for d in docs if d.id in favs]
    matches = {}
    if (q := request.args.get("q", "").strip()):
        needle = fold(q)
        hits = retrieval.search(q, top_k=30).sources
        for s in hits:
            if s.kind == "document":
                matches.setdefault(s.ref_id, []).append({"page": s.page, "excerpt": _snippet(s.excerpt, needle)})
        docs = [d for d in docs if d.id in matches or needle in fold(d.title)]
        docs.sort(key=lambda d: (needle not in fold(d.title), -len(matches.get(d.id, []))))

    def row(d):
        chapter = d.lesson.chapter if d.lesson and d.lesson.chapter else d.chapter
        return d.to_dict() | {"favorite": d.id in favs, "matches": matches.get(d.id, [])[:3],
                              "chapter_id": chapter.id if chapter else None, "chapter": chapter.title if chapter else None}
    return jsonify(documents=[row(d) for d in docs])


@bp.post("/documents/<int:doc_id>/favorite")
@login_required
def add_favorite(doc_id):
    Document.query.filter_by(id=doc_id, published=True).first_or_404()
    user = current_user()
    if not DocFavorite.query.filter_by(user_id=user.id, document_id=doc_id).first():
        db.session.add(DocFavorite(user_id=user.id, document_id=doc_id))
        db.session.commit()
    return jsonify(favorite=True)


@bp.delete("/documents/<int:doc_id>/favorite")
@login_required
def remove_favorite(doc_id):
    DocFavorite.query.filter_by(user_id=current_user().id, document_id=doc_id).delete()
    db.session.commit()
    return jsonify(favorite=False)


# --------------------------------------------------------------------------- personal files
def _personal_dir(user_id: int) -> str:
    path = os.path.join(current_app.config["UPLOAD_DIR"], "personal", str(int(user_id)))
    os.makedirs(path, exist_ok=True)
    return path


def _own_file(file_id):
    return PersonalFile.query.filter_by(id=file_id, user_id=current_user().id).first_or_404()


@bp.get("/my-files")
@login_required
def my_files():
    files = PersonalFile.query.filter_by(user_id=current_user().id).order_by(PersonalFile.created_at.desc()).all()
    used = sum(f.size for f in files)
    return jsonify(files=[f.to_dict() for f in files], used_bytes=used, quota_bytes=MAX_TOTAL_BYTES, max_files=MAX_FILES,
                   ocr_available=att_store.tesseract_available())


@bp.post("/my-files")
@login_required
@rate_limited("myfiles", default=20)
def upload_my_file():
    user = current_user()
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify(error="Aucun fichier reçu."), 400
    data = file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        return jsonify(error="Fichier trop volumineux (10 Mo maximum)."), 400
    existing = PersonalFile.query.filter_by(user_id=user.id)
    if existing.count() >= MAX_FILES or sum(f.size for f in existing) + len(data) > MAX_TOTAL_BYTES:
        return jsonify(error="Espace personnel plein : supprimez d'anciens fichiers."), 400
    kind = att_store.sniff(data[:16])
    text, pages, method = "", 0, "none"
    try:
        if kind is None and is_docx(data):
            kind, ext = "docx", "docx"
            text, method = extract_docx(data), "docx_text"
        elif kind is None:
            return jsonify(error="Format non pris en charge : PDF, Word (.docx), JPG, PNG ou WEBP."), 400
        else:
            att = att_store.process(data, file.filename)       # same reader as chat attachments
            ext = "pdf" if kind == "pdf" else kind
            pages = att.pages
            text = att.text or att.ocr_text
            method = "pdf_text" if att.text else ("ocr" if att.ocr_text else "none")
    except (att_store.AttachmentError, DocxError) as exc:
        return jsonify(error=str(exc)), 400
    stored = f"{uuid.uuid4().hex}.{ext}"
    with open(os.path.join(_personal_dir(user.id), stored), "wb") as fh:
        fh.write(data)
    chapter_id = request.form.get("chapter_id", type=int)
    pf = PersonalFile(user_id=user.id, filename=os.path.basename(file.filename)[:255], stored_filename=stored,
                      kind="image" if kind in ("png", "jpeg", "webp") else kind, mimetype=MIMES[ext], size=len(data),
                      pages=pages, text=text, method=method,
                      chapter_id=chapter_id if chapter_id and db.session.get(Chapter, chapter_id) else None)
    db.session.add(pf)
    db.session.commit()
    return jsonify(file=pf.to_dict()), 201


@bp.get("/my-files/<int:file_id>/file")
@login_required
def my_file_content(file_id):
    pf = _own_file(file_id)
    resp = send_from_directory(_personal_dir(pf.user_id), pf.stored_filename, mimetype=pf.mimetype,
                               as_attachment=request.args.get("download") == "1" or pf.kind == "docx",
                               download_name=pf.filename, max_age=0)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, no-store"
    return resp


@bp.get("/my-files/<int:file_id>/text")
@login_required
def my_file_text(file_id):
    pf = _own_file(file_id)
    return jsonify(text=pf.text, method=pf.method)


@bp.delete("/my-files/<int:file_id>")
@login_required
def delete_my_file(file_id):
    pf = _own_file(file_id)
    path = os.path.join(_personal_dir(pf.user_id), pf.stored_filename)
    db.session.delete(pf)
    db.session.commit()
    if os.path.exists(path):
        os.remove(path)                 # the student asked to delete their own file
    return jsonify(ok=True)


@bp.post("/my-files/<int:file_id>/ask")
@login_required
def ask_about_file(file_id):
    """Turn a personal file into a one-question chat attachment (same rules as a direct upload)."""
    pf = _own_file(file_id)
    with open(os.path.join(_personal_dir(pf.user_id), pf.stored_filename), "rb") as fh:
        data = fh.read()
    try:
        if pf.kind == "docx":
            att = att_store.Attachment(id=uuid.uuid4().hex, filename=pf.filename, kind="docx", pages=0,
                                       text=pf.text[:att_store.MAX_TEXT_CHARS], method="pdf_text")
            if not att.text:
                return jsonify(error="Ce document Word ne contient pas de texte."), 400
        else:
            att = att_store.process(data, pf.filename)
    except att_store.AttachmentError as exc:
        return jsonify(error=str(exc)), 400
    att_store.save(att, current_app.config["UPLOAD_DIR"])
    return jsonify(attachment=att.public()), 201
