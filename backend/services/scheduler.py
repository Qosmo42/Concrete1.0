"""Automatic notifications, plus the notifications teachers/admins write and schedule.

run_due() does one pass and is safe to call from several processes at once:
  * scheduled notifications are claimed with an UPDATE ... WHERE sent_at IS NULL (one winner);
  * automatic reminders insert a unique ReminderLog key first (one winner).

Automatic reminders (each can be switched off in Settings → Notifications):
  * "C'est l'heure de réviser" at the student's chosen time and days, with today's plan;
  * "Ta série de N jours" in the evening when nothing was studied today;
  * homework due in 24 h, then in 1 h, for students who have not handed it in.

Runs in a background thread of the server (local use, Docker, VPS). On hosts without background
threads (PythonAnywhere free) schedule `flask reminders` every few minutes instead.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import date, datetime, timedelta, timezone

from flask import current_app
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import (Assignment, ClassMember, Classroom, PlanItem, ReminderLog, ScheduledNotification, StudyEvent,
                      Submission, User)
from ..permissions import has_permission
from . import live, notify

log = logging.getLogger(__name__)
TICK_SECONDS = 30
LATE_LIMIT = timedelta(hours=2)        # after a server stop, do not send "18:00" reminders at 23:00
STREAK_TIME = "20:30"


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# --------------------------------------------------------------------------- who may notify whom
def teacher_class_ids(user: User) -> list[int]:
    return [m.class_id for m in ClassMember.query.filter_by(user_id=user.id, role="teacher")]


def is_admin_sender(user: User) -> bool:
    return has_permission(user, "notifications.broadcast")


def resolve_audience(me: User, audience: str) -> tuple[list[User], str, str]:
    """Returns (recipients, label, kind). Raises PermissionError / ValueError / LookupError.
    Admins: everyone, a role group, any class, any person. Teachers: their own classes and the
    students of those classes. Students: nobody (they have the chat)."""
    admin = is_admin_sender(me)
    if not admin and me.role == "student":
        raise PermissionError("Réservé aux professeurs et à l'administration.")
    active = User.query.filter(User.is_active.is_(True))
    kind = "system" if admin else "class"
    if audience in ("all", "students", "staff"):
        if not admin:
            raise PermissionError("Seule l'administration peut écrire à tout le monde.")
        q = active if audience == "all" else active.filter(User.role == "student") if audience == "students" \
            else active.filter(User.role != "student")
        return q.all(), {"all": "Tout le monde", "students": "Tous les élèves", "staff": "Professeurs et administration"}[audience], kind
    prefix, _, raw = audience.partition(":")
    if not raw.isdigit():
        raise ValueError("Destinataire invalide.")
    ident = int(raw)
    mine = set(teacher_class_ids(me))
    if prefix == "class":
        c = db.session.get(Classroom, ident)
        if c is None:
            raise LookupError("Classe introuvable.")
        if not admin and c.id not in mine:
            raise PermissionError("Vous n'enseignez pas dans cette classe.")
        users = [m.user for m in c.members if m.user and m.user.is_active and m.user_id != me.id]
        return users, f"Classe {c.name}", kind
    if prefix == "user":
        u = db.session.get(User, ident)
        if u is None or not u.is_active:
            raise LookupError("Compte introuvable.")
        if not admin:
            shared = ClassMember.query.filter(ClassMember.user_id == u.id, ClassMember.role == "student",
                                              ClassMember.class_id.in_(mine or [-1])).first()
            if shared is None:
                raise PermissionError("Cette personne n'est pas élève dans une de vos classes.")
        return [u], u.full_name or u.username, kind
    raise ValueError("Destinataire invalide.")


def deliver(row: ScheduledNotification) -> int:
    author = db.session.get(User, row.author_id)
    if author is None or not author.is_active:
        return 0
    try:
        users, _, _ = resolve_audience(author, row.audience)     # permissions re-checked at send time
    except (PermissionError, ValueError, LookupError):
        return 0
    name = author.full_name or author.username
    sent = notify.send(users, row.kind, row.title, row.body, row.link,
                       data={"from": name, "scheduled_id": row.id}, actor_id=author.id)
    return len([u for u in users if u.id != author.id]) if sent is not None else 0


# --------------------------------------------------------------------------- one pass
def _claim(key: str) -> bool:
    """Insert the unique key; False if another process (or an earlier pass) already did."""
    try:
        with db.session.begin_nested():
            db.session.add(ReminderLog(key=key[:120]))
            db.session.flush()
        return True
    except IntegrityError:
        return False


def _local(now: datetime) -> datetime:
    return now.astimezone(notify._tz())


def _at(local_now: datetime, hhmm: str) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return local_now.replace(hour=h, minute=m, second=0, microsecond=0)


def run_scheduled(now: datetime) -> int:
    count = 0
    due = (ScheduledNotification.query.filter(ScheduledNotification.sent_at.is_(None),
                                             ScheduledNotification.cancelled_at.is_(None),
                                             ScheduledNotification.send_at <= now)
           .order_by(ScheduledNotification.send_at).limit(50).all())
    for row in due:
        claimed = (ScheduledNotification.query.filter_by(id=row.id, sent_at=None)
                   .update({"sent_at": now}, synchronize_session=False))
        db.session.commit()
        if not claimed:
            continue
        row = db.session.get(ScheduledNotification, row.id)
        row.recipients = deliver(row)
        db.session.commit()
        count += 1
    return count


def run_assignment_reminders(now: datetime) -> int:
    sent = 0
    soon = (Assignment.query.filter(Assignment.due_at.isnot(None), Assignment.due_at > now,
                                    Assignment.due_at <= now + timedelta(hours=24), Assignment.closed.is_(False)).all())
    for a in soon:
        left = _aware(a.due_at) - now
        stage, label = ("1h", "dans moins d'une heure") if left <= timedelta(hours=1) else ("24h", "demain")
        if stage == "24h" and left < timedelta(hours=20):
            stage, label = "today", f"à {_local(_aware(a.due_at)):%Hh%M}"
        done = {s.student_id for s in Submission.query.filter_by(assignment_id=a.id, status="submitted")}
        for m in ClassMember.query.filter_by(class_id=a.class_id, role="student"):
            if m.user_id in done or not _claim(f"due:{a.id}:{m.user_id}:{'1h' if stage == '1h' else 'day'}"):
                continue
            notify.send([m.user_id], "reminder", f"⏰ Devoir à rendre {label}", a.title, f"/app/devoirs/{a.id}",
                        data={"assignment_id": a.id}, group=f"due:{a.id}", urgency="high" if stage == "1h" else "normal")
            sent += 1
    db.session.commit()
    return sent


def _plan_text(user_id: int, day: date) -> tuple[str, int]:
    items = PlanItem.query.filter_by(user_id=user_id, day=day).all()
    todo = [i for i in items if not i.done]
    if not items:
        return "Même 20 minutes comptent : une fiche, un QCM ou quelques flashcards.", 0
    if not todo:
        return "", -1                                     # everything planned today is done: no nagging
    names = ", ".join((i.title or (i.chapter.title if i.chapter else i.kind)) for i in todo[:3])
    return f"Au programme : {names}{'…' if len(todo) > 3 else ''}", len(todo)


def run_study_reminders(now: datetime) -> int:
    local = _local(now)
    today = local.date()
    sent = 0
    for user in User.query.filter(User.is_active.is_(True), User.role == "student").all():
        p = notify.prefs(user)
        study = p["study"]
        if study["enabled"] and local.weekday() in study["days"]:
            at = _at(local, study["time"])
            if at <= local < at + LATE_LIMIT:
                text, n = _plan_text(user.id, today)
                if n >= 0 and _claim(f"study:{user.id}:{today.isoformat()}"):
                    notify.send([user], "reminder", "📚 C'est l'heure de réviser", text, "/app/planning",
                                group=f"study:{today.isoformat()}")
                    sent += 1
        if p["streak"]:
            at = _at(local, STREAK_TIME)
            if at <= local < at + LATE_LIMIT:
                start = datetime.combine(today, datetime.min.time(), tzinfo=local.tzinfo).astimezone(timezone.utc)
                if StudyEvent.query.filter(StudyEvent.user_id == user.id, StudyEvent.created_at >= start).first():
                    continue
                days = {_local(_aware(e.created_at)).date() for e in StudyEvent.query.filter(
                    StudyEvent.user_id == user.id, StudyEvent.created_at >= start - timedelta(days=60))}
                streak, d = 0, today - timedelta(days=1)
                while d in days:
                    streak, d = streak + 1, d - timedelta(days=1)
                if streak >= 2 and _claim(f"streak:{user.id}:{today.isoformat()}"):
                    notify.send([user], "reminder", f"🔥 Ta série de {streak} jours t'attend",
                                "Un petit QCM ou une fiche ce soir et elle continue demain.", "/app/qcm")
                    sent += 1
    db.session.commit()
    return sent


def run_due(now: datetime | None = None) -> dict:
    now = now or _now()
    from ..api.calls import expire_rings
    from ..api.live_class import run_live_reminders
    out = {"scheduled": run_scheduled(now), "assignments": run_assignment_reminders(now),
           "study": run_study_reminders(now), "missed_calls": expire_rings(now), "live_class": run_live_reminders(now)}
    try:                                   # v10.2 scheduled lesson publication
        from ..api.admin_plus import publish_due
        out["published"] = publish_due(now)
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception("scheduled publication failed")
    ReminderLog.query.filter(ReminderLog.created_at < now - timedelta(days=30)).delete(synchronize_session=False)
    try:                                   # v9.3 automatic backups (never breaks the reminders)
        from . import backups
        if (name := backups.run_auto(now)):
            log.info("Automatic backup: %s", name)
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception("automatic backup failed")
    db.session.commit()
    if any(out.values()):
        live.notify()
    return out


# --------------------------------------------------------------------------- background thread
_started = False


def start(app) -> None:
    """One daemon thread per server process (skipped in tests and in the reloader's parent)."""
    global _started
    if _started or app.config.get("TESTING") or not app.config.get("SCHEDULER_ENABLED", True):
        return
    if app.debug and os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        return
    _started = True

    def loop():
        time.sleep(5)
        while True:
            try:
                with app.app_context():
                    run_due()
                    db.session.remove()
            except Exception:  # noqa: BLE001 - never kill the thread; next tick retries
                log.exception("scheduler pass failed")
            time.sleep(TICK_SECONDS)

    threading.Thread(target=loop, name="svt-scheduler", daemon=True).start()
