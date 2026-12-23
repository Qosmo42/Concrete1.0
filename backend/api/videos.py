"""Lesson Videos Center.

Rules enforced here, on every request:
  * students see published videos only; a teacher also sees their own drafts and pending videos;
    admins see everything and review teachers' videos (publish / reject with a note);
  * a teacher adds YouTube / Vimeo links (played with the official player, never downloaded or
    re-hosted) or uploads a video they own or may distribute;
  * the Download button exists only for uploaded files whose licence allows copies AND whose
    uploader allowed it; YouTube / Vimeo videos link to the original page instead;
  * watching progress is measured against the server clock (no completion by seeking or refreshing).
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timedelta, timezone

import pymupdf
from flask import Blueprint, abort, current_app, jsonify, request, send_from_directory
from sqlalchemy import or_

from ..extensions import db
from ..models import Chapter, Lesson, User, Video, VideoProgress, VideoSource, split_csv
from ..permissions import can_edit_content, has_permission
from ..security import audit, current_user, limiter, login_required
from ..services import notify, security_events, subjects
from ..services import videos as vs
from ..services.attachments import sniff

bp = Blueprint("videos", __name__, url_prefix="/api")

COMPLETE_RATIO = 0.85            # share of the duration actually watched to count as completed
MAX_SPEED = 2.0
THUMB_MAX = 5 * 1024 * 1024
SUB_MAX = 600 * 1024


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _iso(dt):
    return _aware(dt).isoformat() if dt else None


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _dir(*parts) -> str:
    path = os.path.join(current_app.config["UPLOAD_DIR"], "videos", *[str(p) for p in parts])
    os.makedirs(path, exist_ok=True)
    return path


def _is_admin(user) -> bool:
    return has_permission(user, "content.manage_all")


def _is_teacher(user) -> bool:
    return has_permission(user, "content.manage_own")


def _can_see(v: Video, user: User) -> bool:
    if v.status == "published":
        return True
    return _is_admin(user) or (v.created_by_id == user.id and _is_teacher(user))


def _video(video_id: int, user: User) -> Video:
    v = db.session.get(Video, video_id)
    if v is None or not _can_see(v, user):
        abort(404)
    return v


def _subs(v: Video) -> list[dict]:
    try:
        return [s for s in json.loads(v.subtitles_json or "[]") if isinstance(s, dict)]
    except ValueError:
        return []


def _thumb(v: Video) -> str | None:
    if v.thumb_name:
        return f"/api/videos/{v.id}/thumb?v={v.thumb_name[:8]}"
    if v.provider == "youtube" and v.external_id:
        return f"https://i.ytimg.com/vi/{v.external_id}/hqdefault.jpg"
    return None


def _progress_dict(p: VideoProgress | None, v: Video) -> dict | None:
    if p is None:
        return None
    pct = min(100, round(100 * p.watched_s / v.duration_s)) if v.duration_s else 0
    return {"position": round(p.position_s, 1), "watched": round(p.watched_s), "percent": pct,
            "completed": p.completed, "updated_at": _iso(p.updated_at)}


def video_dict(v: Video, me: User, full: bool = False, progress: VideoProgress | None = None) -> dict:
    lic = vs.LICENSES.get(v.license, (v.license, False))
    out = {"id": v.id, "title": v.title, "provider": v.provider, "thumb": _thumb(v), "duration": v.duration_s,
           "duration_label": vs.fmt_duration(v.duration_s), "author": v.author, "language": v.language,
           "language_label": vs.LANGUAGES.get(v.language, v.language), "level": v.level, "status": v.status,
           "lesson": {"id": v.lesson.id, "title": v.lesson.title, "slug": v.lesson.slug} if v.lesson else None,
           "chapter": {"id": v.chapter.id, "title": v.chapter.title} if v.chapter else None,
           "source": v.source.name if v.source else "", "published_at": _iso(v.published_at), "created_at": _iso(v.created_at),
           "can_edit": can_edit_content(me, v), "progress": _progress_dict(progress, v),
           "subject": v.subject_slug, "branches": split_csv(v.branches), "difficulty": v.difficulty,
           "teacher_id": v.created_by_id if v.source_id is None else None}
    if full:
        out.update(description=v.description, external_id=v.external_id if v.provider != "file" else "",
                   source_id=v.source_id, source_url=vs.safe_url(v.source_url) or vs.watch_url(v.provider, v.external_id),
                   license=v.license, license_label=lic[0], allow_download=v.allow_download,
                   downloadable=vs.downloadable(v), has_sd=bool(v.file_sd_name), has_file=bool(v.file_name),
                   media=f"/api/videos/{v.id}/media" if v.provider == "file" and v.file_name else None,
                   subtitles=[{"lang": s["lang"], "label": s.get("label") or vs.LANGUAGES.get(s["lang"], s["lang"]),
                               "url": f"/api/videos/{v.id}/subtitles/{s['lang']}.vtt"} for s in _subs(v)],
                   review_note=v.review_note if out["can_edit"] else "", file_size=v.file_size,
                   created_by=(v.created_by.full_name or v.created_by.username) if v.created_by and out["can_edit"] else None,
                   lesson_id=v.lesson_id, chapter_id=v.chapter_id, position=v.position)
    return out


# --------------------------------------------------------------------------- listing
@bp.get("/videos")
@login_required
def list_videos():
    me = current_user()
    q = Video.query
    scope = request.args.get("scope", "")
    if scope == "mine" and _is_teacher(me):
        q = q.filter(Video.created_by_id == me.id)
    elif scope == "review" and _is_admin(me):
        q = q.filter(Video.status == "pending")
    elif scope == "all" and _is_admin(me):
        pass
    else:
        q = q.filter(Video.status == "published")
    if (lid := request.args.get("lesson_id", type=int)) is not None:
        q = q.filter(Video.lesson_id == lid)
    if (cid := request.args.get("chapter_id", type=int)) is not None:
        q = q.filter(Video.chapter_id == cid)
    if (lang := request.args.get("language")) in vs.LANGUAGES:
        q = q.filter(Video.language == lang)
    # v11: academy filters (subject, branch, professor, difficulty)
    if (slug := (request.args.get("subject") or "").strip().lower()) in subjects.SUBJECT_SLUGS:
        q = q.filter(Video.subject_slug == slug)
    if (tid := request.args.get("teacher_id", type=int)) is not None:
        q = q.filter(Video.created_by_id == tid)
    if (diff := request.args.get("difficulty", type=int)) in (1, 2, 3):
        q = q.filter(Video.difficulty == diff)
    branch = subjects.effective_branch(me, (request.args.get("branch") or "").strip().lower() or None) \
        if request.args.get("branch") else None
    if text := (request.args.get("q") or "").strip()[:80]:
        like = f"%{text}%"
        q = q.filter(or_(Video.title.ilike(like), Video.description.ilike(like), Video.author.ilike(like)))
    rows = q.order_by(Video.lesson_id.is_(None), Video.position, Video.published_at.desc().nullslast(), Video.id.desc()).limit(300).all()
    if branch:
        rows = [v for v in rows if subjects.branch_ok(v.branches, branch)]
    prog = {p.video_id: p for p in VideoProgress.query.filter(VideoProgress.user_id == me.id,
                                                              VideoProgress.video_id.in_([v.id for v in rows] or [-1]))}
    chapters = [{"id": c.id, "title": c.title} for c in
                Chapter.query.join(Video, Video.chapter_id == Chapter.id).filter(Video.status == "published")
                .distinct().order_by(Chapter.position)]
    teachers = [{"id": u.id, "name": u.full_name or u.username} for u in
                User.query.join(Video, Video.created_by_id == User.id).filter(Video.status == "published",
                                                                             User.role != "student").distinct()]
    return jsonify(videos=[video_dict(v, me, progress=prog.get(v.id)) for v in rows], chapters=chapters, teachers=teachers,
                   can_add=_is_teacher(me), is_admin=_is_admin(me),
                   pending=Video.query.filter_by(status="pending").count() if _is_admin(me) else None)


@bp.get("/videos/continue")
@login_required
def continue_watching():
    """Started, not finished, most recent first: 'Reprendre' on the home of the video center."""
    me = current_user()
    rows = (VideoProgress.query.join(Video).filter(VideoProgress.user_id == me.id, VideoProgress.completed.is_(False),
                                                   VideoProgress.position_s > 5, Video.status == "published")
            .order_by(VideoProgress.updated_at.desc()).limit(12).all())
    return jsonify(videos=[video_dict(p.video, me, progress=p) for p in rows])


@bp.get("/videos/meta")
@login_required
def meta():
    me = current_user()
    lessons = []
    if _is_teacher(me):
        lessons = [{"id": l.id, "title": l.title, "chapter": l.chapter.title if l.chapter else ""}
                   for l in Lesson.query.order_by(Lesson.chapter_id, Lesson.position).limit(1000)]
    return jsonify(licenses=[{"id": k, "label": v[0], "download": v[1]} for k, v in vs.LICENSES.items()],
                   languages=[{"id": k, "label": v} for k, v in vs.LANGUAGES.items()],
                   sources=[{"id": s.id, "name": s.name, "kind": s.kind, "default_license": s.default_license, "trusted": s.trusted}
                            for s in VideoSource.query.order_by(VideoSource.name)],
                   source_kinds=vs.SOURCE_KINDS, lessons=lessons)


@bp.get("/videos/<int:video_id>")
@login_required
def get_video(video_id):
    me = current_user()
    v = _video(video_id, me)
    p = VideoProgress.query.filter_by(user_id=me.id, video_id=v.id).first()
    related = []
    if v.lesson_id or v.chapter_id:
        rq = Video.query.filter(Video.status == "published", Video.id != v.id)
        rq = rq.filter(Video.lesson_id == v.lesson_id) if v.lesson_id else rq.filter(Video.chapter_id == v.chapter_id)
        related = [video_dict(x, me) for x in rq.order_by(Video.position, Video.id).limit(12)]
    return jsonify(video=video_dict(v, me, full=True, progress=p), related=related, is_admin=_is_admin(me))


# --------------------------------------------------------------------------- create / edit
def _apply(v: Video, data: dict, me: User) -> str | None:
    """Validate and copy the editable fields. Returns an error message, or None."""
    if "title" in data:
        v.title = " ".join(str(data["title"] or "").split())[:200]
    if not v.title:
        return "Donnez un titre à la vidéo."
    if "description" in data:
        v.description = str(data["description"] or "")[:5000].strip()
    if "lesson_id" in data:
        lid = data["lesson_id"]
        if lid in (None, "", 0):
            v.lesson_id = None
        else:
            lesson = db.session.get(Lesson, int(lid)) if str(lid).isdigit() else None
            if lesson is None:
                return "Leçon introuvable."
            v.lesson_id, v.chapter_id = lesson.id, lesson.chapter_id
    if "chapter_id" in data and not v.lesson_id:
        cid = data["chapter_id"]
        ch = db.session.get(Chapter, int(cid)) if str(cid or "").isdigit() else None
        v.chapter_id = ch.id if ch else None
    if "link" in data and data["link"]:
        provider, ext = vs.parse_link(str(data["link"]))
        if provider is None:
            return "Lien non reconnu : collez l’adresse d’une vidéo YouTube ou Vimeo (ou envoyez un fichier)."
        if (provider, ext) != (v.provider, v.external_id):
            v.provider, v.external_id = provider, ext
            v.file_name = v.file_sd_name = None
            if v.license in ("youtube", "vimeo"):
                v.license = provider                   # the platform's standard licence follows the link
    if data.get("provider") == "file" and v.provider != "file":
        v.provider, v.external_id = "file", ""
    if "author" in data:
        v.author = " ".join(str(data["author"] or "").split())[:160]
    if "source_id" in data:
        sid = data["source_id"]
        src = db.session.get(VideoSource, int(sid)) if str(sid or "").isdigit() else None
        v.source_id = src.id if src else None
    if "source_url" in data:
        url = str(data["source_url"] or "").strip()
        if url and not vs.safe_url(url):
            return "Le lien vers la source doit commencer par https://"
        v.source_url = vs.safe_url(url)
    if "license" in data:
        if data["license"] not in vs.LICENSES:
            return "Licence inconnue."
        v.license = data["license"]
    if v.provider in ("youtube", "vimeo") and v.license in ("own", "permission") and not v.source_url:
        v.source_url = vs.watch_url(v.provider, v.external_id)
    if "allow_download" in data:
        v.allow_download = bool(data["allow_download"])
    if "duration" in data:
        try:
            d = int(float(data["duration"] or 0))
        except (TypeError, ValueError):
            return "Durée invalide."
        v.duration_s = d if 0 < d <= 6 * 3600 else None
    if "language" in data:
        if data["language"] not in vs.LANGUAGES:
            return "Langue inconnue."
        v.language = data["language"]
    if "level" in data:
        v.level = " ".join(str(data["level"] or "").split())[:40] or "2BAC"
    # v11: subject (follows the chapter when one is chosen), branches, difficulty
    if v.chapter_id and (ch_subject := subjects.subject_of(db.session.get(Chapter, v.chapter_id))):
        v.subject_slug = ch_subject
    elif "subject" in data:
        if data["subject"] not in subjects.SUBJECT_SLUGS:
            return "Matière inconnue."
        v.subject_slug = data["subject"]
    if not subjects.can_teach(me, v.subject_slug):
        return "Vous ne pouvez publier que dans vos matières."
    if "branches" in data:
        tags = data["branches"] if isinstance(data["branches"], list) else split_csv(str(data["branches"] or ""))
        v.branches = ",".join(b for b in tags if b in subjects.BRANCH_SLUGS)
    if "difficulty" in data and str(data["difficulty"]) in ("1", "2", "3"):
        v.difficulty = int(data["difficulty"])
    if "position" in data and str(data["position"]).lstrip("-").isdigit():
        v.position = max(0, min(999, int(data["position"])))
    if v.provider in ("youtube", "vimeo") and not v.external_id:
        return "Ajoutez le lien de la vidéo."
    if not v.author:
        src = db.session.get(VideoSource, v.source_id) if v.source_id else None
        v.author = (src.name if src else "") or (me.full_name or me.username)
    return None


def _submit_status(v: Video, me: User, wanted: str):
    """Admins publish directly. A teacher's video goes to review (or stays a draft)."""
    if wanted == "draft":
        v.status = "draft"
    elif _is_admin(me):
        if v.status != "published":
            v.published_at = _now()
        v.status = "published"
        v.reviewed_by_id = me.id
    else:
        v.status = "pending"
        v.review_note = ""
        admins = User.query.filter(User.role.in_(("admin", "super_admin")), User.is_active.is_(True)).all()
        notify.send(admins, "system", "🎬 Vidéo à vérifier", f"{v.title} · {me.full_name or me.username}",
                    "/admin/videos", group="video-review", actor_id=me.id, push=False)


@bp.post("/videos")
@login_required
def create_video():
    me = current_user()
    if not _is_teacher(me):
        abort(403)
    if not limiter.allow(f"video-new:{me.id}", 20):
        return _bad("Trop de vidéos ajoutées d'affilée. Patientez une minute.", 429)
    data = request.get_json(silent=True) or {}
    v = Video(created_by_id=me.id, title="", provider="file" if data.get("provider") == "file" else "youtube",
              license="own" if data.get("provider") == "file" else "youtube")
    if v.provider == "youtube" and data.get("link"):
        p, _ = vs.parse_link(str(data["link"]))
        if p == "vimeo":
            v.license = "vimeo"
    err = _apply(v, data, me)
    if err:
        return _bad(err)
    db.session.add(v)
    db.session.flush()
    # a file video waits for its file before it can be reviewed or published
    _submit_status(v, me, "draft" if v.provider == "file" or data.get("status") == "draft" else "publish")
    audit("video.create", v, v.title)
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True)), 201


@bp.patch("/videos/<int:video_id>")
@login_required
def update_video(video_id):
    me = current_user()
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    data = request.get_json(silent=True) or {}
    before = (v.provider, v.external_id, v.file_name, v.license, v.allow_download)
    err = _apply(v, data, me)
    if err:
        db.session.rollback()
        return _bad(err)
    v.updated_at = _now()
    changed_media = before != (v.provider, v.external_id, v.file_name, v.license, v.allow_download)
    if "status" in data:
        if data["status"] not in ("draft", "publish"):
            return _bad("Statut invalide.")
        if data["status"] == "publish" and v.provider == "file" and not v.file_name:
            return _bad("Envoyez d’abord le fichier vidéo.")
        _submit_status(v, me, data["status"])
    elif changed_media and v.status == "published" and not _is_admin(me):
        _submit_status(v, me, "publish")            # a teacher changed what students see: review again
    audit("video.update", v, v.title)
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


@bp.delete("/videos/<int:video_id>")
@login_required
def delete_video(video_id):
    me = current_user()
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    folder = _dir(v.id)
    audit("video.delete", v, v.title)
    db.session.delete(v)
    db.session.commit()
    import shutil
    shutil.rmtree(folder, ignore_errors=True)
    return jsonify(ok=True)


@bp.post("/videos/<int:video_id>/review")
@login_required
def review(video_id):
    me = current_user()
    if not _is_admin(me):
        abort(403)
    v = db.session.get(Video, video_id) or abort(404)
    data = request.get_json(silent=True) or {}
    decision = data.get("decision")
    if decision not in ("publish", "reject"):
        return _bad("Décision invalide.")
    if decision == "publish":
        if v.provider == "file" and not v.file_name:
            return _bad("Aucun fichier vidéo.")
        v.status, v.published_at, v.review_note = "published", v.published_at or _now(), ""
    else:
        v.status, v.review_note = "rejected", str(data.get("note") or "")[:500].strip() or "Refusée par l’administration."
    v.reviewed_by_id = me.id
    if v.created_by_id and v.created_by_id != me.id:
        notify.send([v.created_by_id], "system", "✅ Vidéo publiée" if decision == "publish" else "❌ Vidéo refusée",
                    v.title if decision == "publish" else f"{v.title} · {v.review_note}", f"/app/videos/{v.id}",
                    group=f"video:{v.id}", actor_id=me.id)
    audit(f"video.{decision}", v, v.title)
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


# --------------------------------------------------------------------------- files
@bp.post("/videos/<int:video_id>/file")
@login_required
def upload_file(video_id):
    """The video itself (MP4 or WebM). `quality=sd` stores an optional lighter version."""
    me = current_user()
    limit = int(current_app.config.get("VIDEO_MAX_MB", 500)) * 1024 * 1024
    request.max_content_length = limit + 1024 * 1024
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    if v.provider != "file":
        return _bad("Cette vidéo est un lien YouTube / Vimeo.")
    if not limiter.allow(f"video-up:{me.id}", 10):
        return _bad("Trop d'envois d'affilée. Patientez une minute.", 429)
    f = request.files.get("file")
    if not f:
        return _bad("Aucun fichier reçu.")
    head = f.stream.read(16)
    kind = vs.sniff_video(head)
    if kind is None:
        security_events.record("upload_rejected", me, "video: not mp4/webm", commit=True)
        return _bad("Format accepté : MP4 (H.264) ou WebM.")
    sd = request.args.get("quality") == "sd"
    name = f"{uuid.uuid4().hex}.{kind}"
    path = os.path.join(_dir(v.id), name)
    size = len(head)
    with open(path, "wb") as out:
        out.write(head)
        while chunk := f.stream.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                out.close()
                os.remove(path)
                return _bad(f"Vidéo trop lourde ({limit // (1024 * 1024)} Mo maximum).")
            out.write(chunk)
    old = v.file_sd_name if sd else v.file_name
    if sd:
        v.file_sd_name = name
    else:
        v.file_name, v.file_size, v.mime = name, size, f"video/{kind}"
    if old:
        try:
            os.remove(os.path.join(_dir(v.id), old))
        except OSError:
            pass
    if "duration" in request.form:
        try:
            d = int(float(request.form["duration"]))
            if 0 < d <= 6 * 3600:
                v.duration_s = d
        except ValueError:
            pass
    v.updated_at = _now()
    if not sd and v.status in ("published", "rejected") and not _is_admin(me):
        _submit_status(v, me, "publish")
    audit("video.file", v, v.title)
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


@bp.post("/videos/<int:video_id>/thumbnail")
@login_required
def upload_thumb(video_id):
    me = current_user()
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    f = request.files.get("file")
    data = f.read(THUMB_MAX + 1) if f else b""
    fmt = sniff(data[:16])
    if fmt not in ("png", "jpeg", "webp") or len(data) > THUMB_MAX:
        return _bad("Miniature : image JPG, PNG ou WEBP, 5 Mo maximum.")
    try:
        with pymupdf.open(stream=data, filetype=fmt) as doc:
            page = doc[0]
            zoom = min(1.0, 960 / max(page.rect.width, page.rect.height, 1))
            jpeg = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("jpeg", jpg_quality=85)
    except Exception:  # noqa: BLE001 - unreadable image
        return _bad("Impossible de lire cette image.")
    name = f"thumb-{uuid.uuid4().hex}.jpg"
    with open(os.path.join(_dir(v.id), name), "wb") as fh:
        fh.write(jpeg)
    if v.thumb_name:
        try:
            os.remove(os.path.join(_dir(v.id), v.thumb_name))
        except OSError:
            pass
    v.thumb_name = name
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


@bp.post("/videos/<int:video_id>/subtitles")
@login_required
def upload_subtitles(video_id):
    me = current_user()
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    lang = request.form.get("lang", "fr")
    if lang not in vs.LANGUAGES:
        return _bad("Langue inconnue.")
    f = request.files.get("file")
    raw = f.read(SUB_MAX + 1) if f else b""
    if not raw or len(raw) > SUB_MAX:
        return _bad("Sous-titres : fichier .vtt ou .srt, 600 Ko maximum.")
    text = vs.to_vtt(raw)
    if text is None:
        return _bad("Fichier de sous-titres illisible (WebVTT ou SRT attendu).")
    name = f"sub-{lang}.vtt"
    with open(os.path.join(_dir(v.id), name), "w", encoding="utf-8") as fh:
        fh.write(text)
    subs = [s for s in _subs(v) if s.get("lang") != lang] + [{"lang": lang, "label": vs.LANGUAGES[lang], "file": name}]
    v.subtitles_json = json.dumps(subs)
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


@bp.delete("/videos/<int:video_id>/subtitles/<lang>")
@login_required
def delete_subtitles(video_id, lang):
    me = current_user()
    v = _video(video_id, me)
    if not can_edit_content(me, v):
        abort(403)
    v.subtitles_json = json.dumps([s for s in _subs(v) if s.get("lang") != lang])
    try:
        os.remove(os.path.join(_dir(v.id), f"sub-{os.path.basename(lang)}.vtt"))
    except OSError:
        pass
    db.session.commit()
    return jsonify(video=video_dict(v, me, full=True))


@bp.get("/videos/<int:video_id>/media")
@login_required
def media(video_id):
    """Streams the file (HTTP Range: seeking works, nothing is loaded whole in memory)."""
    me = current_user()
    v = _video(video_id, me)
    name = v.file_sd_name if request.args.get("q") == "sd" and v.file_sd_name else v.file_name
    if v.provider != "file" or not name:
        abort(404)
    resp = send_from_directory(_dir(v.id), name, mimetype=v.mime or "video/mp4", conditional=True, max_age=0)
    resp.headers["Cache-Control"] = "private, no-transform"
    resp.headers["Content-Disposition"] = "inline"
    return resp


@bp.get("/videos/<int:video_id>/download")
@login_required
def download(video_id):
    me = current_user()
    v = _video(video_id, me)
    if not vs.downloadable(v) and not can_edit_content(me, v):
        abort(403)
    ext = os.path.splitext(v.file_name or "")[1] or ".mp4"
    safe = "".join(ch for ch in v.title if ch.isalnum() or ch in " -_")[:80].strip() or "video"
    return send_from_directory(_dir(v.id), v.file_name, mimetype=v.mime or "video/mp4", as_attachment=True,
                               download_name=f"{safe}{ext}", conditional=True)


@bp.get("/videos/<int:video_id>/thumb")
@login_required
def thumb(video_id):
    v = _video(video_id, current_user())
    if not v.thumb_name:
        abort(404)
    return send_from_directory(_dir(v.id), v.thumb_name, mimetype="image/jpeg", max_age=86400)


@bp.get("/videos/<int:video_id>/subtitles/<lang>.vtt")
@login_required
def subtitles(video_id, lang):
    v = _video(video_id, current_user())
    sub = next((s for s in _subs(v) if s.get("lang") == lang), None)
    if sub is None:
        abort(404)
    return send_from_directory(_dir(v.id), os.path.basename(sub["file"]), mimetype="text/vtt")


# --------------------------------------------------------------------------- progress
@bp.post("/videos/<int:video_id>/progress")
@login_required
def progress(video_id):
    """Heartbeat from the player every ~10 s while playing (and on pause / leave).
    {position, played}: `played` = seconds of playback since the last beat, as the player saw it.
    The server only credits what the clock allows (at most MAX_SPEED x the real time elapsed)."""
    me = current_user()
    v = _video(video_id, me)
    if v.status != "published" and not can_edit_content(me, v):
        abort(404)
    if not limiter.allow(f"vbeat:{me.id}", 60):
        return _bad("Trop de mises à jour.", 429)
    data = request.get_json(silent=True) or {}
    try:
        position = max(0.0, float(data.get("position") or 0))
        played = max(0.0, float(data.get("played") or 0))
        reported = float(data.get("duration") or 0)
    except (TypeError, ValueError):
        return _bad("Valeurs invalides.")
    if not v.duration_s and 0 < reported <= 6 * 3600 and can_edit_content(me, v):
        v.duration_s = int(reported)                 # the uploader's own player fills a missing duration
    if v.duration_s:
        position = min(position, float(v.duration_s))
    now = _now()
    p = VideoProgress.query.filter_by(user_id=me.id, video_id=v.id).first()
    if p is None:
        p = VideoProgress(user_id=me.id, video_id=v.id)
        db.session.add(p)
        credit = min(played, 2.0)                    # first beat: nothing elapsed on our clock yet
    else:
        elapsed = (now - _aware(p.last_beat_at)).total_seconds() if p.last_beat_at else 0
        credit = min(played, max(0.0, elapsed) * MAX_SPEED + 1.0)
    cap = (v.duration_s or 6 * 3600) * 3                # rewatching counts, but not forever
    p.watched_s = min(cap, (p.watched_s or 0) + credit)
    p.position_s = position
    p.last_beat_at = now
    p.updated_at = now
    just_completed, earned = False, 0
    if not p.completed and v.duration_s and p.watched_s >= COMPLETE_RATIO * v.duration_s:
        p.completed, p.completed_at, just_completed = True, now, True
    if just_completed:
        from ..services import points               # phase 9: points for a really watched video
        before = points.earned_total(me.id)
        points.award(me, "video", f"video:{v.id}", ref=v.title)
        earned = points.earned_total(me.id) - before
    db.session.commit()
    return jsonify(progress=_progress_dict(p, v), completed_now=just_completed, points=earned)


# --------------------------------------------------------------------------- sources (admin)
def _source_dict(s: VideoSource) -> dict:
    return {"id": s.id, "name": s.name, "kind": s.kind, "website": s.website, "default_license": s.default_license,
            "trusted": s.trusted, "notes": s.notes, "videos": Video.query.filter_by(source_id=s.id).count()}


@bp.get("/video-sources")
@login_required
def list_sources():
    me = current_user()
    if not _is_teacher(me):
        abort(403)
    return jsonify(sources=[_source_dict(s) for s in VideoSource.query.order_by(VideoSource.name)])


def _apply_source(s: VideoSource, data: dict) -> str | None:
    if "name" in data:
        s.name = " ".join(str(data["name"] or "").split())[:120]
    if not s.name:
        return "Nom de la source obligatoire."
    if "kind" in data:
        if data["kind"] not in vs.SOURCE_KINDS:
            return "Type de source inconnu."
        s.kind = data["kind"]
    if "website" in data:
        url = str(data["website"] or "").strip()
        if url and not vs.safe_url(url):
            return "Le site doit commencer par https://"
        s.website = vs.safe_url(url)
    if "default_license" in data:
        if data["default_license"] not in vs.LICENSES:
            return "Licence inconnue."
        s.default_license = data["default_license"]
    if "trusted" in data:
        s.trusted = bool(data["trusted"])
    if "notes" in data:
        s.notes = str(data["notes"] or "")[:500].strip()
    return None


@bp.post("/video-sources")
@login_required
def create_source():
    me = current_user()
    if not _is_admin(me):
        abort(403)
    data = request.get_json(silent=True) or {}
    s = VideoSource(created_by_id=me.id, name="")
    err = _apply_source(s, data)
    if err:
        return _bad(err)
    if VideoSource.query.filter(VideoSource.name == s.name).first():
        return _bad("Une source porte déjà ce nom.")
    db.session.add(s)
    audit("video_source.create", None, s.name)
    db.session.commit()
    return jsonify(source=_source_dict(s)), 201


@bp.patch("/video-sources/<int:source_id>")
@login_required
def update_source(source_id):
    me = current_user()
    if not _is_admin(me):
        abort(403)
    s = db.session.get(VideoSource, source_id) or abort(404)
    err = _apply_source(s, request.get_json(silent=True) or {})
    if err:
        db.session.rollback()
        return _bad(err)
    audit("video_source.update", None, s.name)
    db.session.commit()
    return jsonify(source=_source_dict(s))


@bp.delete("/video-sources/<int:source_id>")
@login_required
def delete_source(source_id):
    me = current_user()
    if not _is_admin(me):
        abort(403)
    s = db.session.get(VideoSource, source_id) or abort(404)
    Video.query.filter_by(source_id=s.id).update({"source_id": None})
    audit("video_source.delete", None, s.name)
    db.session.delete(s)
    db.session.commit()
    return jsonify(ok=True)
