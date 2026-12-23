"""Tiny, explicit schema migrations for SQLite, with an automatic backup first.

Why not Alembic: one SQLite file, a handful of additive changes, and a non-specialist
operator on Windows. Each migration is idempotent and only ADDS tables/columns: no
existing table, column or row is ever dropped. Before any pending migration runs, the
database file is copied to database/backups/.
"""
import logging
import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy import inspect, text

from .extensions import db

log = logging.getLogger(__name__)


def _columns(table: str) -> set[str]:
    return {c["name"] for c in inspect(db.engine).get_columns(table)}


def _tables() -> set[str]:
    return set(inspect(db.engine).get_table_names())


def _add_column(table: str, ddl: str) -> None:
    name = ddl.split()[0]
    if table in _tables() and name not in _columns(table):
        db.session.execute(text(f"ALTER TABLE {table} ADD COLUMN {ddl}"))


def m1_accounts() -> None:
    """v4: unified `user` table with roles. Legacy admins become super admins (same password)."""
    from .models import User
    if "admin_user" in _tables() and User.query.count() == 0:
        rows = db.session.execute(text("SELECT username, password_hash FROM admin_user")).all()
        for username, password_hash in rows:
            db.session.add(User(username=username, password_hash=password_hash, role="super_admin",
                                full_name=username))
        if rows:
            log.info("Migrated %d legacy admin account(s) to super_admin", len(rows))


def m2_content_ownership() -> None:
    for table in ("chapter", "lesson", "document", "term"):
        _add_column(table, "created_by_id INTEGER REFERENCES user(id) ON DELETE SET NULL")


def m3_library() -> None:
    """v5: programme units, AI-draft library, exercises, QCM, progress. New tables come from
    db.create_all(); here we only add columns to existing tables (never drop anything)."""
    for ddl in ("unit_id INTEGER REFERENCES unit(id)", "title_ar VARCHAR(255) NOT NULL DEFAULT ''",
                "slug VARCHAR(80)", "origin VARCHAR(20) NOT NULL DEFAULT 'staff'"):
        _add_column("chapter", ddl)
    for ddl in ("slug VARCHAR(80)", "origin VARCHAR(20) NOT NULL DEFAULT 'staff'",
                "title_ar VARCHAR(255) NOT NULL DEFAULT ''", "key_points TEXT NOT NULL DEFAULT ''",
                "common_mistakes TEXT NOT NULL DEFAULT ''", "explanation_ar TEXT NOT NULL DEFAULT ''",
                "explanation_darija TEXT NOT NULL DEFAULT ''",
                "verified_by_id INTEGER REFERENCES user(id) ON DELETE SET NULL"):
        _add_column("lesson", ddl)
    for ddl in ("origin VARCHAR(20) NOT NULL DEFAULT 'staff'",
                "verified_by_id INTEGER REFERENCES user(id) ON DELETE SET NULL"):
        _add_column("term", ddl)
    # SQLite cannot ADD COLUMN ... UNIQUE: enforce slug uniqueness with indexes instead.
    for table in ("chapter", "lesson"):
        db.session.execute(text(f"CREATE UNIQUE INDEX IF NOT EXISTS ix_{table}_slug ON {table}(slug)"))


def m4_glossary_examples() -> None:
    """Master upgrade phase 2: an example sentence for each glossary term (additive)."""
    _add_column("term", "example TEXT NOT NULL DEFAULT ''")


def m5_messaging() -> None:
    """Messaging (direct chats, groups) lives in NEW tables (msg_room, msg_member, msg_message,
    msg_event) created by db.create_all(). Nothing existing is altered; this version bump only
    makes sure a verified backup is taken before those tables are added."""
    missing = {"msg_room", "msg_member", "msg_message", "msg_event"} - _tables()
    if missing:
        raise RuntimeError(f"Messaging tables were not created: {sorted(missing)}")


def m6_classes_calls() -> None:
    """Classes, assignments and group calls: NEW tables only (created by db.create_all()).
    The version bump makes sure a verified backup is taken before they are added."""
    wanted = {"classroom", "class_member", "class_post", "assignment", "assignment_submission",
              "call_session", "call_participant", "call_signal"}
    if missing := wanted - _tables():
        raise RuntimeError(f"Class/call tables were not created: {sorted(missing)}")


def m7_live_quiz() -> None:
    """Live class quiz: NEW tables live_quiz and live_answer (db.create_all()); backup first."""
    if missing := {"live_quiz", "live_answer"} - _tables():
        raise RuntimeError(f"Live quiz tables were not created: {sorted(missing)}")


def m8_reactions() -> None:
    """Emoji reactions on chat messages: NEW table msg_reaction (db.create_all()); backup first."""
    if "msg_reaction" not in _tables():
        raise RuntimeError("Reaction table was not created: msg_reaction")


def m9_workspaces() -> None:
    """v7 workspaces: NEW table sci_item (Atelier scientifique, lab results) via db.create_all().
    Site customisation lives in the existing `setting` table. Nothing existing is altered."""
    if "sci_item" not in _tables():
        raise RuntimeError("Workspace table was not created: sci_item")


def m10_security() -> None:
    """v8 security: per-device sessions, security events, shared rate limits, notifications
    (NEW tables via db.create_all()) and a few NEW nullable/defaulted columns on `user`.
    Existing password hashes stay valid; they are upgraded to Argon2id at next login."""
    for ddl in ("email_verified_at DATETIME", "totp_secret VARCHAR(64)",
                "totp_enabled BOOLEAN NOT NULL DEFAULT 0", "totp_last_step INTEGER NOT NULL DEFAULT 0",
                "recovery_codes TEXT NOT NULL DEFAULT ''", "failed_logins INTEGER NOT NULL DEFAULT 0",
                "locked_until DATETIME", "password_changed_at DATETIME"):
        _add_column("user", ddl)
    if missing := {"user_session", "security_event", "rate_bucket", "notification"} - _tables():
        raise RuntimeError(f"Security tables were not created: {sorted(missing)}")


def m11_profiles() -> None:
    """v8 profiles: cover image, customisation (JSON, validated server-side), visibility."""
    for ddl in ("cover_filename VARCHAR(80)", "profile_json TEXT NOT NULL DEFAULT '{}'",
                "profile_visibility VARCHAR(12) NOT NULL DEFAULT 'classmates'"):
        _add_column("user", ddl)
    db.session.execute(text("UPDATE user SET profile_visibility = 'public' WHERE role != 'student'"))


def m12_messaging_plus() -> None:
    """v8 messaging: per-member conversation settings, forwarded flag, presence (additive)."""
    for ddl in ("pinned_at DATETIME", "archived_at DATETIME", "muted_until DATETIME",
                "notify VARCHAR(10) NOT NULL DEFAULT 'all'", "wallpaper VARCHAR(20) NOT NULL DEFAULT 'default'",
                "bubble_color VARCHAR(7) NOT NULL DEFAULT ''", "sound VARCHAR(20) NOT NULL DEFAULT 'default'"):
        _add_column("msg_member", ddl)
    _add_column("msg_message", "forwarded BOOLEAN NOT NULL DEFAULT 0")
    _add_column("user", "last_seen_at DATETIME")
    _add_column("user", "last_seen_visibility VARCHAR(10) NOT NULL DEFAULT 'contacts'")
    db.session.execute(text("CREATE INDEX IF NOT EXISTS ix_msg_message_room_created ON msg_message(room_id, id)"))


def m13_notifications() -> None:
    """v8 notifications: collapse key and counter on notification, per-user preferences,
    NEW table push_subscription (db.create_all())."""
    _add_column("notification", "group_key VARCHAR(60) NOT NULL DEFAULT ''")
    _add_column("notification", "count INTEGER NOT NULL DEFAULT 1")
    _add_column("user", "notify_json TEXT NOT NULL DEFAULT '{}'")
    db.session.execute(text("CREATE INDEX IF NOT EXISTS ix_notification_user_read ON notification(user_id, read_at)"))
    db.session.execute(text("CREATE INDEX IF NOT EXISTS ix_notification_group_key ON notification(group_key)"))
    if missing := {"push_subscription", "scheduled_notification", "reminder_log"} - _tables():
        raise RuntimeError(f"Notification tables were not created: {sorted(missing)}")


def m14_calls() -> None:
    """v8 calls: audio/video kind, answered time, NEW table call_invite (ringing / missed / history)."""
    _add_column("call_session", "kind VARCHAR(10) NOT NULL DEFAULT 'video'")
    _add_column("call_session", "answered_at DATETIME")
    if "call_invite" not in _tables():
        raise RuntimeError("Table call_invite was not created")


def m15_boards() -> None:
    """v8 SVT Smart Board: NEW tables board, board_page, board_op (db.create_all())."""
    if missing := {"board", "board_page", "board_op"} - _tables():
        raise RuntimeError(f"Board tables were not created: {sorted(missing)}")


def m16_live_class() -> None:
    """v8 live classroom: NEW tables live_session, live_attendee, live_message (db.create_all())."""
    if missing := {"live_session", "live_attendee", "live_message"} - _tables():
        raise RuntimeError(f"Live class tables were not created: {sorted(missing)}")


def m17_videos() -> None:
    """v8 lesson videos: NEW tables video_source, video, video_progress (db.create_all())."""
    if missing := {"video_source", "video", "video_progress"} - _tables():
        raise RuntimeError(f"Video tables were not created: {sorted(missing)}")


def m18_points() -> None:
    """v8 SVT Points: NEW tables points_ledger, points_mark, user_badge, user_reward; user.leaderboard_hidden."""
    _add_column("user", "leaderboard_hidden BOOLEAN NOT NULL DEFAULT 0")
    if missing := {"points_ledger", "points_mark", "user_badge", "user_reward"} - _tables():
        raise RuntimeError(f"Points tables were not created: {sorted(missing)}")


def m19_chat_wallpapers() -> None:
    """v9.1 chat design: custom wallpaper image per user, dimming per conversation (additive)."""
    _add_column("user", "chat_wallpaper VARCHAR(80)")
    _add_column("msg_member", "wallpaper_dim INTEGER NOT NULL DEFAULT 0")


def m20_ai_images() -> None:
    """v9.1 AI image creator: NEW table ai_image (db.create_all())."""
    if "ai_image" not in _tables():
        raise RuntimeError("Table ai_image was not created")


def m21_teacher_workspace() -> None:
    """v10.1 teacher workspace (additive): join approval, groups, rubrics, grading date; NEW table class_join_request."""
    _add_column("classroom", "join_approval BOOLEAN NOT NULL DEFAULT 0")
    _add_column("class_member", "group_name VARCHAR(40) NOT NULL DEFAULT ''")
    _add_column("assignment", "rubric_json TEXT NOT NULL DEFAULT '[]'")
    _add_column("assignment_submission", "rubric_json TEXT NOT NULL DEFAULT '{}'")
    _add_column("assignment_submission", "graded_at DATETIME")
    if "class_join_request" not in _tables():
        raise RuntimeError("Table class_join_request was not created")


def m22_admin_tools() -> None:
    """v10.2 admin tools (additive): scheduled publication; NEW tables lesson_revision, support_ticket, support_message."""
    _add_column("lesson", "publish_at DATETIME")
    for table in ("lesson_revision", "support_ticket", "support_message"):
        if table not in _tables():
            raise RuntimeError(f"Table {table} was not created")


def m23_certificates() -> None:
    """v10.3 (additive): NEW table certificate."""
    if "certificate" not in _tables():
        raise RuntimeError("Table certificate was not created")


def m24_ilmova_subjects() -> None:
    """v11 Ilmova (additive): NEW tables subject, bac_branch, api_token; subject/branch columns;
    existing content is tagged SVT; students get a branch guessed from their level; the old
    default site name "SVT AI" becomes "Ilmova" (a custom name chosen by the admin is kept)."""
    for table in ("subject", "bac_branch", "api_token"):
        if table not in _tables():
            raise RuntimeError(f"Table {table} was not created")
    _add_columns(COLUMNS[24])
    from .services import subjects
    subjects.ensure_catalog()
    subjects.backfill_svt()
    from .models import User
    for u in User.query.filter(User.branch == "").all():
        if u.role == "student":
            u.branch = subjects.guess_branch(u.level)
        elif u.role == "professor" and not u.subject_slugs:
            u.subject_slugs = subjects.guess_subjects(u.subject)
    # Site texts still equal to the old SVT AI defaults are reset so the new Ilmova defaults apply;
    # anything the admin customised (credits, their own name...) is kept as is.
    import json
    from .api.workspace import OLD_SVT_DEFAULTS, SITE_KEY
    from .models import Setting
    row = db.session.get(Setting, SITE_KEY)
    if row is not None:
        try:
            cfg = json.loads(row.value or "{}")
        except ValueError:
            cfg = {}
        cleaned = {k: v for k, v in cfg.items() if OLD_SVT_DEFAULTS.get(k) != v}
        if cleaned != cfg:
            row.value = json.dumps(cleaned, ensure_ascii=False)


def m25_exam_room() -> None:
    """v12 (additive): exam library fields on bac_exam, NEW table exam_attempt."""
    if "exam_attempt" not in _tables():
        raise RuntimeError("Table exam_attempt was not created")
    _add_columns(COLUMNS[25])


def m26_control_center() -> None:
    """v13 (additive): roles & per-account permissions, PDF library fields, multi-question exercises,
    AI request features, video chapters. NEW tables (document_version, content_event, reading_state,
    saved_item, content_report, content_revision, exam_paper, lesson_gen_job, philo_*, video_playlist)
    come from db.create_all(). Then the philosophy reference data is seeded if (and only if) empty."""
    for t in ("exam_paper", "content_report", "philo_method", "philosopher"):
        if t not in _tables():
            raise RuntimeError(f"Table {t} was not created")
    _add_columns(COLUMNS[26])
    db.session.flush()
    from .seed.philo import seed_philosophy
    seed_philosophy()
    # Commit now: on an in-memory test database the inspector used by run() shares this connection
    # and its reset would discard rows that are only flushed. (Insert-only data, safe to commit.)
    db.session.commit()


# Columns added by recent migrations, kept as data so run() can add them BEFORE older pending
# migrations execute: those use the ORM models, which already declare the newest columns (a database
# several versions behind, e.g. a v10 backup, would otherwise fail with "no such column").
COLUMNS = {
    24: [("user", "branch VARCHAR(20) NOT NULL DEFAULT ''"), ("user", "subject_slugs VARCHAR(120) NOT NULL DEFAULT ''")]
        + [(t, "subject_id INTEGER REFERENCES subject(id)") for t in ("unit", "chapter")]
        + [(t, "branches VARCHAR(120) NOT NULL DEFAULT ''") for t in ("unit", "chapter")]
        + [("msg_room", "subject_slug VARCHAR(20)")]
        + [(t, "subject_slug VARCHAR(20) NOT NULL DEFAULT 'svt'") for t in ("classroom", "bac_exam", "document", "video")]
        + [("bac_exam", "branch VARCHAR(20) NOT NULL DEFAULT ''"), ("video", "branches VARCHAR(120) NOT NULL DEFAULT ''"),
           ("video", "difficulty INTEGER NOT NULL DEFAULT 2")],
    25: [("bac_exam", "exam_type VARCHAR(20) NOT NULL DEFAULT 'national'"), ("bac_exam", "region VARCHAR(80) NOT NULL DEFAULT ''"),
         ("bac_exam", "duration_min INTEGER NOT NULL DEFAULT 0"), ("bac_exam", "parts_json TEXT NOT NULL DEFAULT '[]'")],
    26: [("user", "perm_overrides TEXT NOT NULL DEFAULT '{}'"), ("user", "suspended_until DATETIME"),
         ("user", "suspension_reason VARCHAR(255) NOT NULL DEFAULT ''")]
        + [("document", ddl) for ddl in (
            "description TEXT NOT NULL DEFAULT ''", "language VARCHAR(10) NOT NULL DEFAULT 'fr'",
            "level VARCHAR(40) NOT NULL DEFAULT '2BAC'", "branches VARCHAR(120) NOT NULL DEFAULT ''",
            "chapter_id INTEGER REFERENCES chapter(id) ON DELETE SET NULL",
            "visibility VARCHAR(10) NOT NULL DEFAULT 'public'", "file_size INTEGER NOT NULL DEFAULT 0",
            "cover_filename VARCHAR(80)", "scanned BOOLEAN NOT NULL DEFAULT 0",
            "view_count INTEGER NOT NULL DEFAULT 0", "download_count INTEGER NOT NULL DEFAULT 0",
            "exercise_id INTEGER REFERENCES exercise(id) ON DELETE SET NULL",
            "bac_exam_id INTEGER REFERENCES bac_exam(id) ON DELETE SET NULL")]
        + [("exercise", ddl) for ddl in ("hints TEXT NOT NULL DEFAULT ''", "points FLOAT NOT NULL DEFAULT 0",
                                         "parts_json TEXT NOT NULL DEFAULT '[]'", "language VARCHAR(10) NOT NULL DEFAULT 'fr'",
                                         "publish_at DATETIME")]
        + [("usage_log", "feature VARCHAR(40) NOT NULL DEFAULT 'tutor'"), ("usage_log", "user_id INTEGER"),
           ("video", "chapters_json TEXT NOT NULL DEFAULT '[]'"), ("video", "view_count INTEGER NOT NULL DEFAULT 0"),
           ("unit", "semester INTEGER"), ("unit", "level VARCHAR(40) NOT NULL DEFAULT '2BAC'"),
           ("subject", "description TEXT NOT NULL DEFAULT ''"), ("subject", "levels VARCHAR(120) NOT NULL DEFAULT '2BAC'")],
}


def _add_columns(items) -> None:
    for table, ddl in items:
        _add_column(table, ddl)


MIGRATIONS = [(1, m1_accounts), (2, m2_content_ownership), (3, m3_library), (4, m4_glossary_examples),
              (5, m5_messaging), (6, m6_classes_calls), (7, m7_live_quiz), (8, m8_reactions),
              (9, m9_workspaces), (10, m10_security), (11, m11_profiles), (12, m12_messaging_plus),
              (13, m13_notifications), (14, m14_calls), (15, m15_boards),
              (16, m16_live_class), (17, m17_videos), (18, m18_points),
              (19, m19_chat_wallpapers), (20, m20_ai_images), (21, m21_teacher_workspace), (22, m22_admin_tools), (23, m23_certificates), (24, m24_ilmova_subjects), (25, m25_exam_room), (26, m26_control_center)]
LATEST = MIGRATIONS[-1][0]


def _current_version() -> int:
    if "schema_meta" not in _tables():
        return 0
    row = db.session.execute(text("SELECT value FROM schema_meta WHERE key = 'version'")).first()
    return int(row[0]) if row else 0


def backup_if_needed(db_path: str | None, backup_dir: Path) -> Path | None:
    """Copy the SQLite file before migrating. Returns the backup path (or None if nothing to back up)."""
    if not db_path or not Path(db_path).exists() or Path(db_path).stat().st_size == 0:
        return None
    if _current_version() >= LATEST:
        return None
    target = backup_dir / f"{Path(db_path).stem}-before-v{LATEST}-{datetime.now():%Y%m%d-%H%M%S}.db"
    db.session.remove()
    db.engine.dispose()           # make sure nothing holds the file while copying
    return make_verified_backup(db_path, target)


def make_verified_backup(db_path: str, target: Path) -> Path:
    """Consistent copy (SQLite online-backup API), then verify it opens, passes integrity_check
    and holds the same row counts as the source. Raises if anything is off: callers must NOT
    migrate without a good backup."""
    target.parent.mkdir(parents=True, exist_ok=True)
    src = sqlite3.connect(db_path)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
    check = sqlite3.connect(f"file:{target}?mode=ro", uri=True)
    try:
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError(f"Backup {target} failed integrity_check")
        if _row_counts(src) != _row_counts(check):
            raise RuntimeError(f"Backup {target} row counts differ from the source")
    finally:
        check.close()
        src.close()
    log.info("Database backed up and verified: %s", target)
    return target


def _row_counts(con) -> dict:
    names = [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'chunk_fts%'")]
    return {n: con.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in names}


def _orm_counts() -> dict:
    return {t: db.session.execute(text(f'SELECT COUNT(*) FROM "{t}"')).scalar()
            for t in _tables() if not t.startswith("chunk_fts") and not t.startswith("sqlite_")}


def run() -> list[int]:
    db.session.execute(text("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT)"))
    current = _current_version()
    applied = []
    # Additive column pre-pass for every pending version (see COLUMNS): idempotent, no data change.
    for version, items in sorted(COLUMNS.items()):
        if version > current:
            _add_columns(items)
    for version, fn in MIGRATIONS:
        if version <= current:
            continue
        before = _orm_counts()
        fn()
        after = _orm_counts()
        lost = {t: (n, after.get(t, 0)) for t, n in before.items() if after.get(t, 0) < n}
        if lost:   # migrations are additive: a shrinking table means something is wrong
            db.session.rollback()
            raise RuntimeError(f"Migration {version} would remove rows {lost}; aborted, nothing committed.")
        db.session.execute(text("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', :v)"),
                           {"v": str(version)})
        db.session.commit()
        applied.append(version)
    return applied
