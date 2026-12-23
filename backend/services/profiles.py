"""Profile service: who may see a profile, what it shows, and safe image processing."""
import os
import uuid

import pymupdf
from flask import current_app

from ..extensions import db
from ..models import ROLE_RANK, ClassMember, Classroom, LessonProgress, QuizAttempt, StudyEvent, User
from . import profile_catalog
from .attachments import sniff

PHOTO_MAX = 3 * 1024 * 1024
COVER_MAX = 6 * 1024 * 1024


def is_staff(user) -> bool:
    return user is not None and ROLE_RANK.get(user.role, 0) >= ROLE_RANK["professor"]


def share_class(a_id: int, b_id: int) -> bool:
    mine = db.session.query(ClassMember.class_id).filter_by(user_id=a_id)
    return db.session.query(ClassMember.id).filter(ClassMember.user_id == b_id,
                                                   ClassMember.class_id.in_(mine)).first() is not None


def can_view(viewer, target) -> bool:
    """Profiles are for signed-in members only. Staff profiles are visible to every member;
    a student's profile follows its owner's choice; staff can see students (teaching context)."""
    if viewer is None or target is None or not target.is_active or target.password_hash is None:
        return False
    if viewer.id == target.id or is_staff(viewer) or is_staff(target):
        return True
    if target.profile_visibility == "public":
        return True
    if target.profile_visibility == "classmates":
        from ..api.messages import can_contact
        return share_class(viewer.id, target.id) or can_contact(viewer, target)
    return False


def stats(user) -> dict:
    from ..api.learn import BADGES, _aware, _chapter_mastery, _streak
    from ..models import Chapter, FlashcardState
    attempts = QuizAttempt.query.filter_by(user_id=user.id).all()
    events = StudyEvent.query.filter_by(user_id=user.id).all()
    current, best = _streak({_aware(e.created_at).date() for e in events})
    lessons = LessonProgress.query.filter_by(user_id=user.id).count()
    cards = FlashcardState.query.filter_by(user_id=user.id).all()
    raw = {"lessons_done": lessons, "attempts": len(attempts),
           "perfect": sum(bool(a.total) and a.score == a.total for a in attempts), "best_streak": best,
           "card_reviews": sum(c.reviews for c in cards),
           "exams": sum(a.mode == "exam" and a.chapter_id is None for a in attempts)}
    mastery = _chapter_mastery(user)
    top = sorted(mastery.items(), key=lambda kv: (-kv[1]["answered"], -kv[1]["percent"]))[:3]
    subjects = []
    for cid, m in top:
        ch = db.session.get(Chapter, cid)
        if ch:
            subjects.append({"chapter_id": cid, "title": ch.title, "percent": m["percent"], "answered": m["answered"]})
    return {
        "streak": current, "best_streak": best, "lessons": lessons,
        "exercises": sum(e.kind == "exercise" for e in events), "quizzes": len(attempts),
        "average": round(sum(100 * a.score / a.total for a in attempts if a.total) / len(attempts)) if attempts else None,
        # Only time that is actually measured (timed QCM/exams). Lessons/videos are added when tracked.
        "hours": round(sum(a.duration_s or 0 for a in attempts) / 3600, 1),
        "badges": [{"id": b, "label": label, "earned": bool(test(raw))} for b, label, test in BADGES] + _points_badges(user),
        "subjects": subjects,
    }


def _points_badges(user) -> list[dict]:
    """SVT Points badges (phase 9), shown with the learning badges."""
    if user.role != "student":
        return []
    from ..models import UserBadge
    from .points import BADGES as PB
    have = {b.badge for b in UserBadge.query.filter_by(user_id=user.id)}
    return [{"id": f"pts:{bid}", "label": name, "icon": icon, "earned": bid in have, "description": desc}
            for bid, (name, desc, icon) in PB.items()]


def view(viewer, user) -> dict:
    custom = profile_catalog.load(user.profile_json)
    own = viewer is not None and viewer.id == user.id
    data = user.to_dict() | {"level": user.level, "class_name": user.class_name if user.role == "student" else "",
                             "joined_at": user.created_at.isoformat() if user.created_at else None,
                             "customization": custom, "is_me": own, "visibility": user.profile_visibility}
    s = stats(user) if user.role == "student" or own else None
    if s is not None:
        hidden = set(custom["hidden_stats"]) if not own else set()
        for key in hidden:
            if key in s:
                s[key] = None
        data["stats"] = s
        data["hidden_stats"] = custom["hidden_stats"]
    rows = (Classroom.query.join(ClassMember).filter(ClassMember.user_id == user.id, Classroom.archived.is_(False)).all())
    data["classes"] = [{"id": c.id, "name": c.name, "school": c.school} for c in rows]
    try:
        from .points import public_summary          # phase 9
        data["points"] = None if (not own and "points" in custom["hidden_stats"]) else public_summary(user, viewer)
    except ImportError:
        pass
    return data


def _dir(kind: str) -> str:
    path = os.path.join(current_app.config["UPLOAD_DIR"], kind)
    os.makedirs(path, exist_ok=True)
    return path


def store_image(data: bytes, kind: str, max_side: int) -> tuple[str | None, str | None]:
    """Check the bytes, re-encode as JPEG (drops EXIF/GPS and any hidden payload). Returns (filename, error)."""
    limit = PHOTO_MAX if kind == "photos" else COVER_MAX
    fmt = sniff(data[:16])
    if fmt not in ("png", "jpeg", "webp") or len(data) > limit:
        return None, f"Image invalide : JPG, PNG ou WEBP, {limit // (1024 * 1024)} Mo maximum."
    try:
        with pymupdf.open(stream=data, filetype=fmt) as doc:
            page = doc[0]
            zoom = min(1.0, max_side / max(page.rect.width, page.rect.height, 1))
            jpeg = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("jpeg", jpg_quality=85)
    except Exception:
        return None, "Impossible de lire cette image."
    name = f"{uuid.uuid4().hex}.jpg"
    with open(os.path.join(_dir(kind), name), "wb") as fh:
        fh.write(jpeg)
    return name, None


def remove_image(kind: str, name: str | None) -> None:
    if name:
        try:
            os.remove(os.path.join(_dir(kind), os.path.basename(name)))
        except OSError:
            pass


def path_of(kind: str) -> str:
    return _dir(kind)
