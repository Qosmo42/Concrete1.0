"""SVT Points: points, badges, rankings and rewards, decided on the server only.

Fairness rules (the browser never says "give me points"; the server checks what happened):
  * every achievement has a unique key (one lesson, one video, one question...) and pays once;
  * a lesson or an exercise pays only if it was opened on the server some time before;
  * a QCM question pays only if the FIRST answer ever given to it was right (answers are shown
    after a quiz, so retrying the same questions does not farm points);
  * a video pays only when really watched (time checked against the server clock, see api/videos);
  * a live class pays only after 10 minutes in the class call;
  * per-kind and per-day caps; points go to students (staff test the content, they don't compete).
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone

from flask import current_app
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import (ClassMember, Lesson, LessonProgress, PointsLedger, PointsMark, QuizAttempt, StudyEvent, User,
                      UserBadge, UserReward)
from . import profile_catalog

RULES = {   # kind: (points, label, max per day or None)
    "lesson": (10, "Leçon terminée", 8),
    "exercise": (8, "Exercice résolu", 10),
    "quiz_question": (2, "Bonne réponse du premier coup", 60),
    "quiz_pass": (10, "QCM réussi (70 % et plus)", 3),
    "exam": (30, "Simulation BAC terminée (50 % et plus)", 1),
    "daily_challenge": (15, "Défi du jour", 1),
    "study_day": (5, "Journée d’étude", 1),
    "streak7": (30, "Série de 7 jours", 1),
    "streak30": (100, "Série de 30 jours", 1),
    "video": (10, "Vidéo regardée en entier", 8),
    "live_class": (20, "Classe en direct suivie", 3),
    "assignment": (15, "Devoir rendu à temps", 5),
    "flashcard": (1, "Révision de flashcard", 20),
    "reasoning": (3, "Raisonnement scientifique réussi", 20),
    "badge": (50, "Nouveau badge", None),
}
DAILY_CAP = 300                         # badges and admin adjustments excluded
MIN_OPEN = {"lesson": 45, "exercise": 20}

# id: (name, description, icon)
BADGES = {
    "first_lesson": ("First Lesson", "Terminer une première leçon.", "📘"),
    "first_quiz": ("First Quiz", "Terminer un premier QCM.", "✅"),
    "biology_explorer": ("Biology Explorer", "Terminer 5 leçons de biologie.", "🧬"),
    "chemistry_master": ("Chemistry Master", "Chimie du vivant : 80 % de bonnes réponses sur 20 questions de l’unité « matière organique et énergie » (respiration, fermentation, ATP).", "⚗️"),
    "physics_explorer": ("Physics Explorer", "Physique du globe : terminer 2 leçons de géologie ou réussir 15 questions de géologie (tectonique, métamorphisme).", "🌍"),
    "consistency_champion": ("Consistency Champion", "Étudier 14 jours d’affilée.", "🔥"),
    "weekly_learner": ("Weekly Learner", "Étudier 5 jours différents sur les 7 derniers jours.", "📅"),
    "svt_expert": ("SVT Expert", "Gagner 2 000 points et réussir une simulation BAC à 70 % ou plus.", "🏆"),
}


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _local_day(dt: datetime | None = None) -> date:
    from zoneinfo import ZoneInfo
    try:
        tz = ZoneInfo(current_app.config.get("APP_TIMEZONE") or "Africa/Casablanca")
    except Exception:  # noqa: BLE001
        tz = timezone.utc
    return (dt or _now()).astimezone(tz).date()


def _day_start(day: date) -> datetime:
    from zoneinfo import ZoneInfo
    try:
        tz = ZoneInfo(current_app.config.get("APP_TIMEZONE") or "Africa/Casablanca")
    except Exception:  # noqa: BLE001
        tz = timezone.utc
    return datetime(day.year, day.month, day.day, tzinfo=tz).astimezone(timezone.utc)


def eligible(user: User | None) -> bool:
    return user is not None and user.is_active and user.role == "student"


# --------------------------------------------------------------------------- marks
def mark(user: User | None, key: str) -> bool:
    """Record a fact once (e.g. 'open:lesson:5'). True if it is new."""
    if user is None:
        return False
    if PointsMark.query.filter_by(user_id=user.id, key=key[:120]).first():
        return False
    try:
        with db.session.begin_nested():
            db.session.add(PointsMark(user_id=user.id, key=key[:120]))
            db.session.flush()
        return True
    except IntegrityError:
        return False


def opened_for(user: User, key: str) -> float | None:
    m = PointsMark.query.filter_by(user_id=user.id, key=key).first()
    return (_now() - _aware(m.created_at)).total_seconds() if m else None


# --------------------------------------------------------------------------- awarding
def _earned_today(user_id: int, kind: str | None = None) -> tuple[int, int]:
    start = _day_start(_local_day())
    q = PointsLedger.query.filter(PointsLedger.user_id == user_id, PointsLedger.created_at >= start, PointsLedger.amount > 0)
    total = q.filter(PointsLedger.kind.notin_(("badge", "admin"))).with_entities(func.coalesce(func.sum(PointsLedger.amount), 0)).scalar()
    count = q.filter(PointsLedger.kind == kind).count() if kind else 0
    return int(total or 0), count


def award(user: User | None, kind: str, key: str, ref: str = "", amount: int | None = None,
          require_open: tuple[str, int] | None = None, _badges: bool = True) -> PointsLedger | None:
    """Give points once for `key`. Returns the new row, or None (already paid, capped, not eligible)."""
    if not eligible(user) or kind not in RULES:
        return None
    pts, _label, per_day = RULES[kind]
    pts = pts if amount is None else amount
    key = key[:120]
    if PointsLedger.query.filter_by(user_id=user.id, key=key).first():
        return None
    if require_open is not None:
        age = opened_for(user, require_open[0])
        if age is None or age < require_open[1]:
            return None
    if kind != "badge":
        today, count = _earned_today(user.id, kind)
        if per_day is not None and count >= per_day:
            return None
        pts = min(pts, max(0, DAILY_CAP - today))
        if pts <= 0:
            return None
    row = PointsLedger(user_id=user.id, amount=pts, kind=kind, key=key, ref=(ref or "")[:200])
    try:
        with db.session.begin_nested():
            db.session.add(row)
            db.session.flush()
    except IntegrityError:
        return None
    if kind not in ("study_day", "streak7", "streak30", "badge"):
        _study_day(user)
    if _badges:
        check_badges(user)
    return row


def _study_days(user: User) -> set[date]:
    return {_local_day(_aware(e.created_at)) for e in StudyEvent.query.filter_by(user_id=user.id)} | \
           {_local_day(_aware(r.created_at)) for r in PointsLedger.query.filter(PointsLedger.user_id == user.id, PointsLedger.amount > 0)}


def _streak(days: set[date]) -> int:
    d = _local_day()
    if d not in days:
        d -= timedelta(days=1)
    n = 0
    while d in days:
        n += 1
        d -= timedelta(days=1)
    return n


def _study_day(user: User):
    today = _local_day()
    award(user, "study_day", f"day:{today.isoformat()}", ref=today.isoformat(), _badges=False)
    streak = _streak(_study_days(user))
    if streak >= 7 and streak % 7 == 0:
        award(user, "streak7", f"streak7:{today.isoformat()}", ref=f"{streak} jours", _badges=False)
    if streak >= 30 and streak % 30 == 0:
        award(user, "streak30", f"streak30:{today.isoformat()}", ref=f"{streak} jours", _badges=False)


# --------------------------------------------------------------------------- badges
def _answers_in_unit(user: User, unit_slug: str = "", domain: str = "") -> tuple[int, int]:
    from ..models import Chapter, Question, Unit
    q = db.session.query(Question.id).join(Chapter, Chapter.id == Question.chapter_id)
    if unit_slug:
        q = q.join(Unit, Unit.id == Chapter.unit_id).filter(Unit.slug == unit_slug)
    if domain:
        q = q.filter(Chapter.domain == domain)
    ids = {i for (i,) in q}
    total = right = 0
    for a in QuizAttempt.query.filter_by(user_id=user.id):
        for d in a.details:
            if d.get("question_id") in ids:
                total += 1
                right += bool(d.get("correct"))
    return total, right


def badge_progress(user: User) -> dict[str, dict]:
    """Current value / goal for each badge (shown as progress bars)."""
    from ..models import Chapter
    lessons = (db.session.query(Chapter.domain, func.count()).join(Lesson, Lesson.chapter_id == Chapter.id)
               .join(LessonProgress, LessonProgress.lesson_id == Lesson.id).filter(LessonProgress.user_id == user.id)
               .group_by(Chapter.domain).all())
    per_domain = dict(lessons)
    lesson_total = LessonProgress.query.filter_by(user_id=user.id).count()
    attempts = QuizAttempt.query.filter_by(user_id=user.id).all()
    chem_total, chem_right = _answers_in_unit(user, unit_slug="u1-energie")
    geo_total, geo_right = _answers_in_unit(user, domain="geologie")
    days = _study_days(user)
    week = {_local_day() - timedelta(days=i) for i in range(7)}
    best = 0
    run, prev = 0, None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best, prev = max(best, run), d
    earned = earned_total(user.id)
    best_exam = max((100 * a.score / a.total for a in attempts if a.mode == "exam" and a.total), default=0)
    chem_pct = round(100 * chem_right / chem_total) if chem_total else 0
    return {
        "first_lesson": {"value": min(lesson_total, 1), "goal": 1},
        "first_quiz": {"value": min(len(attempts), 1), "goal": 1},
        "biology_explorer": {"value": min(per_domain.get("biologie", 0), 5), "goal": 5},
        "chemistry_master": {"value": min(chem_total, 20) if chem_pct >= 80 or chem_total < 20 else 19, "goal": 20,
                             "note": f"{chem_pct} % de réussite sur {chem_total} réponses" if chem_total else ""},
        "physics_explorer": {"value": 1 if per_domain.get("geologie", 0) >= 2 or geo_right >= 15 else 0, "goal": 1,
                             "note": f"{per_domain.get('geologie', 0)} leçon(s) · {geo_right} bonne(s) réponse(s) de géologie"},
        "consistency_champion": {"value": min(best, 14), "goal": 14},
        "weekly_learner": {"value": min(len(days & week), 5), "goal": 5},
        "svt_expert": {"value": 1 if earned >= 2000 and best_exam >= 70 else 0, "goal": 1,
                       "note": f"{earned} / 2000 points · meilleure simulation BAC {round(best_exam)} %"},
    }


def check_badges(user: User) -> list[str]:
    if not eligible(user):
        return []
    have = {b.badge for b in UserBadge.query.filter_by(user_id=user.id)}
    new = []
    for bid, p in badge_progress(user).items():
        if bid in have or p["value"] < p["goal"]:
            continue
        try:
            with db.session.begin_nested():
                db.session.add(UserBadge(user_id=user.id, badge=bid))
                db.session.flush()
        except IntegrityError:
            continue
        new.append(bid)
        award(user, "badge", f"badge:{bid}", ref=BADGES[bid][0], _badges=False)
        from . import notify
        notify.send([user.id], "points", f"{BADGES[bid][2]} Nouveau badge : {BADGES[bid][0]}", BADGES[bid][1],
                    "/app/points", group=f"badge:{bid}")
    return new


# --------------------------------------------------------------------------- totals, levels, rankings
def balance(user_id: int) -> int:
    return int(db.session.query(func.coalesce(func.sum(PointsLedger.amount), 0)).filter(PointsLedger.user_id == user_id).scalar() or 0)


def earned_total(user_id: int) -> int:
    return int(db.session.query(func.coalesce(func.sum(PointsLedger.amount), 0))
               .filter(PointsLedger.user_id == user_id, PointsLedger.amount > 0).scalar() or 0)


def level_of(earned: int) -> dict:
    """Level n needs 50 * n * (n - 1) points (0, 100, 300, 600, 1000...)."""
    n = int((1 + math.sqrt(1 + 8 * earned / 100)) / 2)
    floor_pts, next_pts = 50 * n * (n - 1), 50 * (n + 1) * n
    return {"level": n, "floor": floor_pts, "next": next_pts, "progress": round(100 * (earned - floor_pts) / (next_pts - floor_pts))}


PERIODS = {"day": 1, "week": 7, "month": 30, "all": None}


def period_start(period: str) -> datetime | None:
    days = PERIODS.get(period)
    if days is None:
        return None
    return _day_start(_local_day() - timedelta(days=days - 1))


def ranking(period: str = "week", class_id: int | None = None, limit: int = 50, viewer: User | None = None,
            include_hidden: bool = False) -> list[dict]:
    q = (db.session.query(PointsLedger.user_id, func.sum(PointsLedger.amount).label("pts"))
         .filter(PointsLedger.amount > 0).join(User, User.id == PointsLedger.user_id)
         .filter(User.role == "student", User.is_active.is_(True)))
    if (start := period_start(period)) is not None:
        q = q.filter(PointsLedger.created_at >= start)
    if class_id:
        members = db.session.query(ClassMember.user_id).filter_by(class_id=class_id, role="student")
        q = q.filter(PointsLedger.user_id.in_(members))
    if not include_hidden:
        q = q.filter((User.leaderboard_hidden.is_(False)) | (User.id == (viewer.id if viewer else -1)))
    rows = q.group_by(PointsLedger.user_id).order_by(func.sum(PointsLedger.amount).desc(), PointsLedger.user_id).all()
    out = []
    for i, (uid, pts) in enumerate(rows, start=1):
        if i > limit and not (viewer and uid == viewer.id):
            continue
        u = db.session.get(User, uid)
        out.append({"rank": i, "user_id": uid, "name": u.full_name or u.username, "username": u.username,
                    "photo": f"/api/users/{u.id}/photo?v={u.photo_filename[:8]}" if u.photo_filename else None,
                    "class_name": u.class_name or "", "points": int(pts), "me": bool(viewer and uid == viewer.id),
                    "hidden": bool(u.leaderboard_hidden)})
    return out


# --------------------------------------------------------------------------- rewards
def unlocked_items(user: User) -> dict:
    """Ids this user may pick in the profile editor: free ones + bought ones (profiles hook)."""
    allowed = profile_catalog.free_items()
    for r in UserReward.query.filter_by(user_id=user.id):
        if r.item_kind in allowed:
            allowed[r.item_kind] = allowed[r.item_kind] | {r.item_id}
    if user.role != "student":                       # staff are not in the game: everything is open
        allowed = profile_catalog.all_items()
    return allowed


def owned(user: User) -> dict:
    out: dict[str, set] = {}
    for r in UserReward.query.filter_by(user_id=user.id):
        out.setdefault(r.item_kind, set()).add(r.item_id)
    return out


def buy(user: User, kind: str, item_id: str) -> tuple[bool, str]:
    item = profile_catalog.PREMIUM.get(kind, {}).get(item_id)
    if item is None:
        return False, "Récompense inconnue."
    if user.role != "student":
        return False, "Les récompenses sont réservées aux élèves (tout est déjà ouvert pour vous)."
    if UserReward.query.filter_by(user_id=user.id, item_kind=kind, item_id=item_id).first():
        return False, "Vous l’avez déjà."
    cost = item[1]
    if balance(user.id) < cost:
        return False, f"Il vous manque {cost - balance(user.id)} points."
    try:
        with db.session.begin_nested():
            db.session.add(PointsLedger(user_id=user.id, amount=-cost, kind="reward", key=f"buy:{kind}:{item_id}", ref=item[0]))
            db.session.add(UserReward(user_id=user.id, item_kind=kind, item_id=item_id, cost=cost))
            db.session.flush()
    except IntegrityError:
        return False, "Achat déjà enregistré."
    if balance(user.id) < 0:                         # two purchases at once: never go below zero
        db.session.rollback()
        return False, "Solde insuffisant."
    return True, ""


# --------------------------------------------------------------------------- profile summary
def public_summary(user: User, viewer: User | None) -> dict | None:
    if user.role != "student":
        return None
    earned = earned_total(user.id)
    badges = [{"id": b.badge, "name": BADGES[b.badge][0], "icon": BADGES[b.badge][2], "description": BADGES[b.badge][1]}
              for b in UserBadge.query.filter_by(user_id=user.id).order_by(UserBadge.earned_at) if b.badge in BADGES]
    return {"earned": earned, "level": level_of(earned)["level"], "badges": badges}
